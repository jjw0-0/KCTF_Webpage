import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../public/fonts/', import.meta.url);
const css = readFileSync(new URL('../src/app/korean-fonts.css', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8')) as {
  fontFaceCount: number;
  files: Record<string, { sha256: string; bytes: number }>;
};

test('self-hosted Korean font subsets have complete, unmodified local assets', () => {
  const faces = css.match(/@font-face\s*\{[^}]+\}/g) ?? [];
  assert.equal(faces.length, manifest.fontFaceCount);
  const urls = [...css.matchAll(/url\('([^']+)'\)/g)].map((match) => match[1]);
  assert.equal(new Set(urls).size, Object.keys(manifest.files).length);
  assert.ok(urls.length > 0);
  for (const url of urls) {
    assert.match(url, /^\/fonts\/(?:noto-sans-kr|nanum-gothic-coding)\/[a-z0-9-]+\.woff2$/);
    const name = url.slice('/fonts/'.length);
    const bytes = readFileSync(new URL(name, root));
    assert.ok(name.endsWith(`-${manifest.files[name].sha256.slice(0, 16)}.woff2`));
    assert.equal(bytes.length, manifest.files[name].bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.files[name].sha256);
  }
  for (const file of ['noto-sans-kr/OFL-NotoSansKR.txt', 'nanum-gothic-coding/OFL-NanumGothicCoding.txt']) {
    assert.match(readFileSync(new URL(file, root), 'utf8'), /SIL OPEN FONT LICENSE/);
  }
});
