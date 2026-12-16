import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import type { Prisma, FilePurpose } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { LocalStorage, type StagedFile, type StorageProvider } from '@/lib/storage';
import { receiveForm, type ReceivedFile } from '@/lib/storage-multipart';
import { fileTransaction, withStorage } from '@/lib/storage-db';
import { HttpError } from '@/lib/storage-errors';
import { MAX_AVATAR_BYTES, MAX_CHALLENGE_FILE_BYTES, MAX_DEPLOYMENT_FILE_BYTES, MAX_MEDIA_FILE_BYTES, isZipArchive } from '@/lib/uploads';

export const storage: StorageProvider = new LocalStorage(process.env.NODE_ENV === 'production'
  ? '/app/uploads' : resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads'));
export const purposeLimits: Record<FilePurpose, number> = { AVATAR: MAX_AVATAR_BYTES,
  CHALLENGE_ATTACHMENT: MAX_CHALLENGE_FILE_BYTES, CHALLENGE_DEPLOYMENT: MAX_DEPLOYMENT_FILE_BYTES, MARKDOWN_IMAGE: MAX_MEDIA_FILE_BYTES };

export async function withUploadForm<T>(request: Request, purpose: FilePurpose,
  work: (form: { fields: Map<string, string>; files: Map<string, ReceivedFile> }) => Promise<T>, maximumFiles = 1) {
  const origin = request.headers.get('origin');
  const publicUrl = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL;
  if (origin && ![new URL(request.url).origin, ...(publicUrl ? [new URL(publicUrl).origin] : [])].includes(origin)) {
    throw new HttpError(403, '유효하지 않은 요청입니다.');
  }
  if (!request.body) throw new HttpError(400, '업로드할 파일을 선택해 주세요.');
  const result = await withStorage(async () => {
    const source = Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>);
    const form = await receiveForm(source, Object.fromEntries(request.headers), storage, purposeLimits[purpose], maximumFiles);
    try { return await work(form); }
    finally {
      for (const file of form.files.values()) await storage.discard(file.staged)
        .catch((error) => console.error('Temporary file cleanup deferred', error));
    }
  });
  return result as T;
}

export function validateStoredUpload(file: ReceivedFile, purpose: FilePurpose) {
  const p = file.staged.prefix;
  if (purpose === 'CHALLENGE_ATTACHMENT') return;
  if (purpose === 'CHALLENGE_DEPLOYMENT') {
    if (!isZipArchive(p, file.originalName)) throw new HttpError(400, '유효한 ZIP 파일만 업로드할 수 있습니다.');
    return;
  }
  const valid = (file.mimeType === 'image/png' && p.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
    || (file.mimeType === 'image/jpeg' && p.subarray(0, 3).toString('hex') === 'ffd8ff')
    || (file.mimeType === 'image/webp' && p.subarray(0, 4).toString() === 'RIFF' && p.subarray(8, 12).toString() === 'WEBP');
  if (!valid) throw new HttpError(400, 'PNG, JPG, WEBP 이미지만 사용할 수 있습니다.');
}

export async function persistFile(tx: Prisma.TransactionClient, file: ReceivedFile, purpose: FilePurpose, uploadedByUserId: string) {
  validateStoredUpload(file, purpose);
  let blob = await tx.fileBlob.findUnique({ where: { blake3: file.staged.blake3 } });
  if (blob && blob.size !== file.staged.size) throw new Error('BLAKE3 size mismatch');
  if (blob) {
    try {
      const handle = await storage.open(blob.storagePath);
      try {
        if ((await handle.stat({ bigint: true })).size !== blob.size) throw new Error('Stored blob size mismatch');
      } finally { await handle.close(); }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      // A prior cleanup can unlink successfully and then lose its DB commit.
      // Restore from the identical staged bytes before reviving that queued blob.
      await storage.publish(file.staged);
      blob = await tx.fileBlob.update({ where: { id: blob.id }, data: { storagePath: file.staged.storagePath } });
    }
  }
  if (!blob) {
    await storage.publish(file.staged);
    blob = await tx.fileBlob.create({ data: { id: file.staged.id, blake3: file.staged.blake3,
      storagePath: file.staged.storagePath, size: file.staged.size } });
  }
  return tx.storedFile.create({ data: { originalName: file.originalName,
    mimeType: purpose === 'CHALLENGE_ATTACHMENT' ? 'application/octet-stream' : purpose === 'CHALLENGE_DEPLOYMENT' ? 'application/zip' : file.mimeType,
    purpose, blobId: blob.id, uploadedByUserId } });
}

export const unreferencedFiles: Prisma.StoredFileWhereInput = { avatarOf: null, attachmentOf: null,
  deploymentOf: null, challengeImages: { none: {} } };

export async function reconcileStorage(full = false) {
  return withStorage(async () => {
    // Keep transactions bounded; no independent worker can enter while this lease is held.
    await fileTransaction((tx) => tx.storedFile.deleteMany({ where: unreferencedFiles }));
    let cursor: string | undefined;
    do {
      const blobs = await prisma.fileBlob.findMany({ orderBy: { id: 'asc' }, take: 100,
        ...(cursor ? { where: { id: { gt: cursor } } } : {}), include: { _count: { select: { files: true } } } });
      if (!blobs.length) break;
      for (const blob of blobs) {
        if (!blob._count.files) {
          await fileTransaction(async (tx) => {
            if (await tx.storedFile.count({ where: { blobId: blob.id } })) return;
            await storage.remove(blob.storagePath);
            await tx.fileBlob.delete({ where: { id: blob.id } });
          });
        } else if (full) {
          const actual = await storage.verify(blob.storagePath);
          if (actual.blake3 !== blob.blake3 || actual.size !== blob.size) throw new Error(`File integrity failure: ${blob.id}`);
        }
      }
      cursor = blobs.at(-1)!.id;
    } while (cursor);
    for await (const path of storage.entries('blobs')) {
      if (!(await prisma.fileBlob.findUnique({ where: { storagePath: path }, select: { id: true } }))) await storage.remove(path);
    }
    for await (const path of storage.entries('tmp')) await storage.remove(path);
    return true;
  }, true);
}

export function stagedMetadata(staged: StagedFile, originalName: string, mimeType: string): ReceivedFile {
  return { staged, originalName, mimeType };
}
