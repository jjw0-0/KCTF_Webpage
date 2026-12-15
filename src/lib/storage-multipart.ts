import busboy from 'busboy';
import type { Readable } from 'node:stream';
import type { StorageProvider, StagedFile } from '@/lib/storage';
import { HttpError } from '@/lib/storage-errors';

export type ReceivedFile = { staged: StagedFile; originalName: string; mimeType: string };

/** Called inside withStorage, so another process cannot reclaim active temporary files. */
export async function receiveForm(source: Readable, headers: Record<string, string | string[] | undefined>,
  storage: StorageProvider, maximumBytes: number, maximumFiles = 1) {
  let parser: ReturnType<typeof busboy>;
  try {
    parser = busboy({ headers, defParamCharset: 'utf8', limits: {
      files: maximumFiles, fields: 4, parts: maximumFiles + 4,
      fieldSize: 64 * 1024, fileSize: maximumBytes + 1,
    } });
  } catch { throw new HttpError(400, 'Expected multipart/form-data'); }
  const fields = new Map<string, string>();
  const files = new Map<string, ReceivedFile>();
  const names = new Set<string>();
  const pending: Promise<void>[] = [];
  let failure: Error | undefined;
  let total = 0;
  const fail = (error: Error) => { failure ??= error; parser.destroy(error); };
  const count = (chunk: Buffer) => {
    total += chunk.length;
    if (total > maximumBytes * maximumFiles + 128 * 1024) fail(new HttpError(413, 'Multipart body too large'));
  };
  const inputError = () => fail(new HttpError(400, 'Upload interrupted'));
  source.on('data', count);
  source.on('error', inputError);
  source.on('aborted', inputError);
  parser.on('field', (name, value, info) => {
    if (info.valueTruncated || fields.has(name)) return fail(new HttpError(400, 'Invalid or duplicate form field'));
    fields.set(name, value);
  });
  parser.on('file', (name, stream, info) => {
    if (names.has(name)) { stream.resume(); fail(new HttpError(400, 'Duplicate file field')); return; }
    names.add(name);
    pending.push(storage.stage(stream, maximumBytes).then(async (staged) => {
      if (stream.truncated) { await storage.discard(staged); throw new HttpError(413, 'File too large'); }
      files.set(name, { staged, originalName: info.filename ?? 'file', mimeType: info.mimeType });
    }).catch((error: Error) => fail(error)));
  });
  for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit'] as const) {
    parser.on(event, () => fail(new HttpError(413, 'Too many multipart parts')));
  }
  try {
    await new Promise<void>((resolve, reject) => {
      parser.once('close', resolve);
      parser.once('error', reject);
      source.pipe(parser);
    });
  } catch (error) { failure ??= error as Error; }
  finally {
    source.unpipe(parser);
    source.off('data', count);
    source.off('error', inputError);
    source.off('aborted', inputError);
    if (failure) source.resume();
    await Promise.all(pending);
  }
  if (failure) {
    for (const file of files.values()) await storage.discard(file.staged);
    throw failure;
  }
  return { fields, files };
}
