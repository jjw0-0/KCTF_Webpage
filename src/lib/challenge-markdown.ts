import { toMarkdown } from 'mdast-util-to-markdown';
import type { Prisma } from '@/generated/prisma/client';
import { parseMarkdownImages, walkMarkdown } from '@/lib/markdown-images';
import { persistFile, withUploadForm } from '@/lib/stored-files';
import type { ReceivedFile } from '@/lib/storage-multipart';
import { HttpError, fileErrorResponse } from '@/lib/storage-errors';
import { fileTransaction } from '@/lib/storage-db';

export async function saveChallengeMarkdown(tx: Prisma.TransactionClient, challengeId: string, description: string,
  uploads: Map<string, ReceivedFile>, userId: string) {
  const { tree, images } = parseMarkdownImages(description);
  const linked = await tx.challengeImage.findMany({ where: { challengeId }, select: { fileId: true } });
  const existing = new Set(linked.map((image) => image.fileId));
  const final = new Set<string>();
  const replacements = new Map<string, string>();
  for (const image of images) {
    if (image.url.startsWith('draft-image:')) {
      const draftId = image.url.slice('draft-image:'.length);
      let fileId = replacements.get(draftId);
      if (!fileId) {
        const upload = uploads.get(`image:${draftId}`);
        if (!upload) throw new HttpError(400, '첨부 이미지를 찾을 수 없습니다. 다시 첨부해 주세요.');
        const file = await persistFile(tx, upload, 'MARKDOWN_IMAGE', userId);
        fileId = file.id; replacements.set(draftId, fileId);
      }
      image.url = `/api/images/${fileId}`; final.add(fileId);
    } else if (image.url.startsWith('/api/images/')) {
      const fileId = image.url.slice('/api/images/'.length);
      if (!existing.has(fileId)) throw new HttpError(400, '이 문제에 연결된 이미지만 사용할 수 있습니다.');
      final.add(fileId);
    } else if (image.url.startsWith('blob:')) throw new HttpError(400, '이미지를 다시 첨부해 주세요.');
  }
  walkMarkdown(tree, (node) => {
    if (node.type !== 'definition' || !node.url.startsWith('draft-image:')) return;
    const replacement = replacements.get(node.url.slice('draft-image:'.length));
    if (replacement) node.url = `/api/images/${replacement}`;
  });
  const body = toMarkdown(tree);
  await tx.challenge.update({ where: { id: challengeId }, data: { description: body } });
  await tx.challengeImage.deleteMany({ where: { challengeId } });
  if (final.size) await tx.challengeImage.createMany({ data: [...final].map((fileId) => ({ challengeId, fileId })) });
  return body;
}

export async function withChallengeInput(request: Request, userId: string,
  work: (input: unknown, save: (tx: Prisma.TransactionClient, challengeId: string, description: string) => Promise<string>) => Promise<Response>) {
  try {
    if (request.headers.get('content-type')?.includes('multipart/form-data')) {
      return await withUploadForm(request, 'MARKDOWN_IMAGE', async (form) => {
        let input: unknown;
        try { input = JSON.parse(form.fields.get('payload') ?? ''); }
        catch { throw new HttpError(400, '입력값을 확인해 주세요.'); }
        return work(input, (tx, id, description) => saveChallengeMarkdown(tx, id, description, form.files, userId));
      }, 16);
    }
    const input = await request.json().catch(() => null);
    return await work(input, (tx, id, description) => saveChallengeMarkdown(tx, id, description, new Map(), userId));
  } catch (error) { return fileErrorResponse(error); }
}

export { fileTransaction };
