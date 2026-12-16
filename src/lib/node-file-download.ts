import type { NextApiRequest, NextApiResponse } from 'next';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { fileResponse } from '@/lib/file-download';
import { assertChallengeFileAccess } from '@/lib/file-access';
import { HttpError } from '@/lib/storage-errors';
import { recordServerLog, formatActor } from '@/lib/admin-logs';

// Next 16.4's App Route sendResponse strips Content-Length unconditionally.
// Pages' native Node response preserves the exact byte framing for file streams.
export async function nodeFileDownload(req: NextApiRequest, res: NextApiResponse,
  kind: 'challenge' | 'image' | 'avatar' | 'file') {
  if (!['GET', 'HEAD'].includes(req.method ?? '')) { res.setHeader('Allow', 'GET, HEAD'); res.status(405).end(); return; }
  let actor = 'anonymous';
  let actorId: string | undefined;
  try {
    const id = req.query.id;
    if (typeof id !== 'string') throw new HttpError(404, '파일을 찾을 수 없습니다.');
    const session = await auth(req, res);
    if (session?.user) { actor = formatActor(session.user); actorId = session.user.id; }
    let fileId = id;
    if (kind === 'challenge') {
      const challenge = await assertChallengeFileAccess(session, id);
      if (!challenge.attachmentFileId) throw new HttpError(404, '파일을 찾을 수 없습니다.');
      fileId = challenge.attachmentFileId;
    } else if (kind === 'avatar') {
      const user = await prisma.user.findFirst({ where: { id, role: 'USER' }, select: { avatarFileId: true } });
      if (!user?.avatarFileId) throw new HttpError(404, '이미지를 찾을 수 없습니다.');
      fileId = user.avatarFileId;
    }
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(',') : value);
    }
    const request = new Request(new URL(req.url ?? '/', 'http://localhost'), { method: req.method, headers });
    const response = await fileResponse(request, fileId, async (tx) => {
      const file = await tx.storedFile.findUnique({ where: { id: fileId } });
      if (!file || kind === 'image' && file.purpose !== 'MARKDOWN_IMAGE') throw new HttpError(404, '파일을 찾을 수 없습니다.');
      if (file.purpose === 'AVATAR') {
        if (kind !== 'avatar' && kind !== 'file') throw new HttpError(404, '파일을 찾을 수 없습니다.');
        const linked = await tx.user.findFirst({ where: { avatarFileId: fileId,
          ...(kind === 'avatar' ? { id, role: 'USER' } : { OR: [{ role: 'USER' }, ...(session?.user?.id ? [{ id: session.user.id }] : []),
            ...(session?.user?.role === 'ADMIN' ? [{ role: 'ADMIN' as const }, { role: 'GHOST' as const }] : [])] }) } });
        if (!linked) throw new HttpError(404, '이미지를 찾을 수 없습니다.');
      } else {
        const linked = await tx.challenge.findFirst({ where: file.purpose === 'CHALLENGE_ATTACHMENT'
          ? { attachmentFileId: fileId } : file.purpose === 'CHALLENGE_DEPLOYMENT'
            ? { deploymentFileId: fileId } : { images: { some: { fileId } } }, select: { id: true } });
        if (!linked || kind === 'avatar' || kind === 'challenge' && (linked.id !== id || file.purpose !== 'CHALLENGE_ATTACHMENT')) throw new HttpError(404, '파일을 찾을 수 없습니다.');
        if (file.purpose === 'CHALLENGE_DEPLOYMENT' && session?.user?.role !== 'ADMIN') throw new HttpError(404, '파일을 찾을 수 없습니다.');
        await assertChallengeFileAccess(session, linked.id, tx);
      }
    });
    response.headers.forEach((value, name) => res.setHeader(name, value));
    if (kind === 'challenge') recordServerLog({ source: 'FILE', level: 'INFO', action: 'FILE_DOWNLOAD',
      actor, actorId, request, statusCode: response.status, message: '문제 첨부파일 다운로드',
      params: { challengeId: id, fileId, fileSize: response.headers.get('content-length') } });
    res.statusCode = response.status;
    if (!response.body || req.method === 'HEAD') { await response.body?.cancel(); res.end(); return; }
    await pipeline(Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>), res);
  } catch (error) {
    if (res.headersSent) { res.destroy(error instanceof Error ? error : undefined); return; }
    if (!(error instanceof HttpError)) console.error('File download failed', error);
    if (kind === 'challenge') {
      const status = error instanceof HttpError ? error.status : 500;
      recordServerLog({ source: 'FILE', level: 'WARN', actor, actorId, method: req.method, path: req.url,
        action: status === 401 ? 'FILE_DOWNLOAD_UNAUTHORIZED' : status === 403 ? 'FILE_DOWNLOAD_DENIED' : 'FILE_DOWNLOAD_NOT_FOUND',
        statusCode: status, message: '문제 첨부파일 다운로드 실패', params: { challengeId: req.query.id } });
    }
    res.status(error instanceof HttpError ? error.status : 500).json({ error: error instanceof HttpError ? error.message : '파일을 처리하지 못했습니다.' });
  }
}
