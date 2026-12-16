import { Readable } from 'node:stream';
import type { Prisma } from '@/generated/prisma/client';
import { fileTransaction, withStorage } from '@/lib/storage-db';
import { storage } from '@/lib/stored-files';
import { HttpError } from '@/lib/storage-errors';

export async function fileResponse(request: Request, fileId: string,
  authorize: (tx: Prisma.TransactionClient) => Promise<void>) {
  let opened: Awaited<ReturnType<typeof storage.open>> | undefined;
  try {
    const result = await withStorage(() => fileTransaction(async (tx) => {
      await authorize(tx);
      const file = await tx.storedFile.findUnique({ where: { id: fileId }, include: { blob: true } });
      if (!file) throw new HttpError(404, '파일을 찾을 수 없습니다.');
      opened = await storage.open(file.blob.storagePath);
      if ((await opened.stat({ bigint: true })).size !== file.blob.size) throw new Error('Stored file size mismatch');
      return file;
    }));
    if (!result || !opened) throw new Error('Storage unavailable');
    const handle = opened;
    const size = result.blob.size;
    const etag = `"blake3-${result.blob.blake3}"`;
    const name = Array.from(result.originalName.toWellFormed().replace(/[\r\n\0/\\]/g, '_')).slice(0, 180).join('') || 'file';
    const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    const attachment = ['CHALLENGE_ATTACHMENT', 'CHALLENGE_DEPLOYMENT'].includes(result.purpose);
    const headers = new Headers({ 'Accept-Ranges': 'bytes', ETag: etag, 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store', 'Content-Type': result.purpose === 'CHALLENGE_ATTACHMENT' ? 'application/octet-stream' : result.mimeType,
      'Content-Disposition': `${attachment ? 'attachment' : 'inline'}; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encoded}` });
    let start = 0n;
    let end = size - 1n;
    let status = 200;
    const range = request.method !== 'HEAD' && (!request.headers.has('if-range') || request.headers.get('if-range') === etag)
      ? request.headers.get('range') : null;
    const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
    if (match && (match[1] || match[2])) {
      if (!match[1]) { const suffix = BigInt(match[2]); start = suffix >= size ? 0n : size - suffix; }
      else { start = BigInt(match[1]); if (match[2]) end = BigInt(match[2]); }
      if (!size || start >= size || start > end) {
        headers.set('Content-Range', `bytes */${size}`); headers.set('Content-Length', '0');
        await handle.close(); opened = undefined;
        return new Response(null, { status: 416, headers });
      }
      if (end >= size) end = size - 1n;
      status = 206; headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
    }
    if (end > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('File exceeds stream offset limit');
    headers.set('Content-Length', String(end - start + 1n));
    if (request.method === 'HEAD') { await handle.close(); opened = undefined; return new Response(null, { status, headers }); }
    const stream = handle.createReadStream({ start: Number(start), end: Number(end), autoClose: true });
    opened = undefined;
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status, headers });
  } catch (error) { await opened?.close(); throw error; }
}
