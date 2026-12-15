import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Blake3Hasher } from '@napi-rs/blake-hash';
import { HttpError } from '@/lib/storage-errors';

export type StagedFile = { id: string; temporaryPath: string; storagePath: string; blake3: string; size: bigint; prefix: Buffer };

/** Only relative, server-generated paths enter this interface. DB coordination belongs to Files. */
export interface StorageProvider {
  stage(source: Readable, maximumBytes: number): Promise<StagedFile>;
  publish(file: StagedFile): Promise<void>;
  discard(file: StagedFile): Promise<void>;
  open(path: string): Promise<FileHandle>;
  remove(path: string): Promise<void>;
  entries(area: 'blobs' | 'tmp'): AsyncIterable<string>;
  verify(path: string): Promise<{ blake3: string; size: bigint }>;
}

export class LocalStorage implements StorageProvider {
  readonly root: string;
  constructor(root: string) { this.root = root; }

  private absolute(path: string) {
    if (!/^(?:tmp\/[0-9a-f-]{36}|blobs\/[0-9a-f]{2}\/[0-9a-f-]{36})$/.test(path)) {
      throw new Error('Invalid storage path');
    }
    return join(this.root, path);
  }

  async stage(source: Readable, maximumBytes: number): Promise<StagedFile> {
    const id = randomUUID();
    const temporaryPath = `tmp/${id}`;
    const path = this.absolute(temporaryPath);
    await mkdir(dirname(path), { recursive: true });
    const hasher = new Blake3Hasher();
    let size = 0;
    let prefix = Buffer.alloc(0);
    const meter = new Transform({ transform(chunk: Buffer, _encoding, next) {
      size += chunk.byteLength;
      if (size > maximumBytes) return next(new HttpError(413, `파일은 ${maximumBytes / 1024 ** 2}MB 이하여야 합니다.`));
      hasher.update(chunk);
      if (prefix.length < 16) prefix = Buffer.concat([prefix, chunk.subarray(0, 16 - prefix.length)]);
      next(null, chunk);
    } });
    try {
      await pipeline(source, meter, createWriteStream(path, { flags: 'wx', mode: 0o600, flush: true }));
      if (!size) throw new HttpError(400, 'Empty file');
      return { id, temporaryPath, storagePath: `blobs/${id.slice(0, 2)}/${id}`, blake3: hasher.digest('hex'), size: BigInt(size), prefix };
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
  }

  async publish(file: StagedFile) {
    const destination = this.absolute(file.storagePath);
    await mkdir(dirname(destination), { recursive: true });
    await rename(this.absolute(file.temporaryPath), destination);
    // fsync file + containing directories before the database commit.
    for (const path of [destination, dirname(destination), join(this.root, 'blobs'), join(this.root, 'tmp'), this.root]) {
      const handle = await open(path, 'r');
      try { await handle.sync(); } finally { await handle.close(); }
    }
  }

  async discard(file: StagedFile) { await this.remove(file.temporaryPath); }
  async open(path: string) { return open(this.absolute(path), 'r'); }
  async remove(path: string) { await rm(this.absolute(path), { force: true }); }

  async *entries(area: 'blobs' | 'tmp'): AsyncIterable<string> {
    await mkdir(join(this.root, area), { recursive: true });
    const entries = await readdir(join(this.root, area), { withFileTypes: true, recursive: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const path = join(entry.parentPath, entry.name).slice(this.root.length + 1);
      // Reject unexpected paths rather than delete arbitrary files.
      this.absolute(path);
      yield path;
    }
  }

  async verify(path: string) {
    const hasher = new Blake3Hasher();
    const absolute = this.absolute(path);
    for await (const chunk of createReadStream(absolute)) hasher.update(chunk);
    return { blake3: hasher.digest('hex'), size: (await stat(absolute, { bigint: true })).size };
  }
}
