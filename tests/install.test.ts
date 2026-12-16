import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('default installer deploys the app then starts bundled Caddy without touching a host proxy', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'kctf-install-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  mkdirSync(join(root, 'scripts'));
  copyFileSync(new URL('../scripts/install.sh', import.meta.url), join(root, 'scripts/install.sh'));
  writeFileSync(join(root, '.env.prod.local'), 'DOMAIN=fixture.example\n');
  writeFileSync(join(root, 'scripts/deploy-prod.sh'), '#!/bin/sh\necho deploy >> "$EVENTS"\nexit "${DEPLOY_STATUS:-0}"\n', { mode: 0o755 });
  writeFileSync(join(bin, 'docker'), '#!/bin/sh\necho "docker:$*" >> "$EVENTS"\n', { mode: 0o755 });
  writeFileSync(join(bin, 'openssl'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  for (const name of ['nginx', 'systemctl', 'service']) {
    writeFileSync(join(bin, name), '#!/bin/sh\necho host-proxy >> "$EVENTS"\nexit 99\n', { mode: 0o755 });
  }
  const events = join(root, 'events');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, EVENTS: events };
  const result = spawnSync('sh', [join(root, 'scripts/install.sh'), 'fixture.example'], { encoding: 'utf8', timeout: 5000, env });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readFileSync(events, 'utf8').trim().split('\n'), [
    'docker:compose version',
    'deploy',
    'docker:compose --env-file .env.prod.local -f docker-compose.prod.yml --profile bundled-proxy up -d caddy',
  ]);
  assert.equal(readFileSync(join(root, '.env.prod.local'), 'utf8'), 'DOMAIN=fixture.example\n');
  assert.equal(existsSync(join(root, 'docker-compose.server.yml')), false);

  writeFileSync(events, '');
  const failed = spawnSync('sh', [join(root, 'scripts/install.sh'), 'fixture.example'], {
    encoding: 'utf8', timeout: 5000, env: { ...env, DEPLOY_STATUS: '17' },
  });
  assert.ifError(failed.error);
  assert.equal(failed.status, 17);
  assert.deepEqual(readFileSync(events, 'utf8').trim().split('\n'), ['docker:compose version', 'deploy']);
});
