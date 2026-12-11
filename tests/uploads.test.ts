import assert from 'node:assert/strict';
import test from 'node:test';
import { challengeFileLimitMiB, challengeImageMimeType, downloadContentDisposition, decodeAvatarDataUrl, isValidAvatar, isZipArchive, MAX_AVATAR_BYTES, safeDownloadName } from '../src/lib/uploads.ts';

test('avatar validation checks MIME, signature and size', () => {
  assert.equal(MAX_AVATAR_BYTES, 10 * 1024 * 1024);
  assert.equal(isValidAvatar(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), 'image/png'), true);
  assert.equal(isValidAvatar(new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg'), true);
  assert.equal(isValidAvatar(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'image/jpeg'), false);
  assert.equal(isValidAvatar(new Uint8Array([1, 2, 3]), 'image/svg+xml'), false);
});

test('download names cannot inject paths or headers', () => {
  assert.equal(safeDownloadName('../payload\r\n.zip'), '.._payload__.zip');
  assert.equal(safeDownloadName(''), 'challenge-file');
});

test('instance deployment bundles must be ZIP files by extension and signature', () => {
  assert.equal(isZipArchive(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), 'player.zip'), true);
  assert.equal(isZipArchive(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), 'player.tar'), false);
  assert.equal(isZipArchive(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]), 'player.zip'), false);
});

test('stored avatar data URLs decode only supported image payloads', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]).toString('base64');
  assert.deepEqual(decodeAvatarDataUrl(`data:image/png;base64,${png}`), {
    contentType: 'image/png',
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]),
  });
  assert.equal(decodeAvatarDataUrl('data:image/svg+xml;base64,PHN2Zy8+'), null);
  assert.equal(decodeAvatarDataUrl('data:image/png;base64,bm90LXBuZw=='), null);
});

test('public attachment limit defaults to 100 MiB and is bounded', () => {
  assert.equal(challengeFileLimitMiB(''), 100);
  assert.equal(challengeFileLimitMiB('64'), 64);
  assert.equal(challengeFileLimitMiB('256'), 256);
  assert.equal(challengeFileLimitMiB('257'), 100);
  assert.equal(challengeFileLimitMiB('NaN'), 100);
});

test('downloads use an ASCII fallback and RFC 5987 UTF-8 filename', () => {
  const header = downloadContentDisposition('문제"파일.exe');
  assert.ok(header.includes("filename*=UTF-8''"));
  assert.ok(header.includes('%22') || header.includes('_'));
  assert.match(header, /^[\x20-\x7e]+$/);
  assert.ok(header.includes('.exe'));
});

test('inline image MIME type is derived from supported signatures', () => {
  assert.equal(challengeImageMimeType(new Uint8Array([137,80,78,71,13,10,26,10])), 'image/png');
  assert.equal(challengeImageMimeType(Buffer.from('GIF89a')), 'image/gif');
  assert.equal(challengeImageMimeType(Buffer.from('<svg></svg>')), undefined);
  assert.equal(challengeImageMimeType(new Uint8Array([137,80,78,71,0,0,0,0])), undefined);
});
