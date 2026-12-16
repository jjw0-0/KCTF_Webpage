import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

function fixture(t: TestContext, overrides: Record<string, string> = {}, active = 'blue') {
  const root = mkdtempSync(join(tmpdir(), 'kctf-blue-green-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, '.deploy'));
  copyFileSync(new URL('../scripts/deploy-prod.sh', import.meta.url), join(root, 'scripts/deploy-prod.sh'));
  const upstream = join(root, 'upstream.conf');
  const original = `# kctf-active: ${active}\nupstream kctf_backend { server 127.0.0.1:3333; }\n`;
  writeFileSync(upstream, original);
  writeFileSync(join(root, '.env.prod.local'), `KCTF_NGINX_UPSTREAM=${upstream}\n`);
  writeFileSync(join(root, 'docker-compose.server.yml'), 'services: {}\n');
  writeFileSync(join(root, '.deploy/images.env'), 'export KCTF_BLUE_IMAGE=kctf-app:retained-blue\nexport KCTF_GREEN_IMAGE=kctf-app:retained-green\n');
  function mock(name: string, body: string) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  }
  mock('git', 'echo fixture');
  mock('sleep', 'exit 0');
  mock('flock', 'exit "${LOCK_STATUS:-0}"');
  mock('docker', `
echo "docker:$*" >> "$EVENTS"
case " $* " in
  *' build '*) exit "\${BUILD_STATUS:-0}";;
  *' exec -T postgres '*) cat >/dev/null; echo "\${LEGACY_COLUMNS:-0}";;
  *' run --rm --no-deps migrate '*) exit "\${MIGRATE_STATUS:-0}";;
  *' port blue 3000 '*) echo "\${MOCK_ADDRESS:-127.0.0.1:3333}";;
  *' port green 3000 '*) echo "\${MOCK_ADDRESS:-127.0.0.1:3334}";;
  *' up -d --no-build --no-deps blue '*) echo "image:$KCTF_BLUE_IMAGE" >> "$EVENTS";;
  *' up -d --no-build --no-deps green '*) echo "image:$KCTF_GREEN_IMAGE" >> "$EVENTS";;
  *' up -d --no-build --wait --wait-timeout 60 postgres '*|*' stop --timeout 30 '*) :;;
  *) echo "Unexpected Docker command: $*" >&2; exit 90;;
esac`);
  mock('curl', 'echo "health:$*" >> "$EVENTS"\nexit "${HEALTH_STATUS:-0}"');
  mock('nginx', `
color=$(awk '$2=="kctf-active:" {print $3}' "$UPSTREAM")
echo "nginx:$*:active=$color" >> "$EVENTS"
if [ "$color" = green ]; then
  case "$*" in
    -t) exit "\${NGINX_TEST_STATUS:-0}";;
    '-s reload') exit "\${NGINX_RELOAD_STATUS:-0}";;
  esac
fi`);
  const eventsFile = join(root, 'events');
  function run(args: string[] = [], env: Record<string, string> = {}) {
    writeFileSync(eventsFile, '');
    const result = spawnSync('sh', [join(root, 'scripts/deploy-prod.sh'), ...args], {
      encoding: 'utf8', timeout: 5000,
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, KCTF_NGINX_UPSTREAM: upstream, EVENTS: eventsFile, UPSTREAM: upstream, ...overrides, ...env },
    });
    assert.ifError(result.error);
    return { result, events: readFileSync(eventsFile, 'utf8').trim().split('\n').filter(Boolean), upstream: readFileSync(upstream, 'utf8') };
  }
  return { root, original, run };
}

test('deploy checks the inactive app before switching traffic and stopping the active app', (t) => {
  const { root, run } = fixture(t);
  const { result, events, upstream } = run();
  assert.equal(result.status, 0, result.stderr);
  const index = (part: string) => {
    const value = events.findIndex((event) => event.includes(part));
    assert.ok(value >= 0, `Missing event: ${part}`);
    return value;
  };
  const sequence = ['build green migrate', 'up -d --no-build --wait --wait-timeout 60 postgres', 'exec -T postgres', 'run --rm --no-deps migrate', 'up -d --no-build --no-deps green', 'health:', 'nginx:-t:active=green', 'nginx:-s reload:active=green', 'stop --timeout 30 blue'];
  for (let i = 1; i < sequence.length; i++) assert.ok(index(sequence[i - 1]) < index(sequence[i]));
  assert.match(events[index('health:')], /127\.0\.0\.1:3334\/api\/health/);
  assert.match(upstream, /kctf-active: green/);
  assert.equal(readFileSync(join(root, '.deploy/previous'), 'utf8'), 'blue\n');
  assert.match(readFileSync(join(root, '.deploy/images.env'), 'utf8'), /KCTF_BLUE_IMAGE=kctf-app:retained-blue/);
});

for (const [variable, status] of [['BUILD_STATUS', '23'], ['MIGRATE_STATUS', '31'], ['LOCK_STATUS', '1']]) {
  test(`${variable} failure preserves traffic and does not start a candidate`, (t) => {
    const { original, run } = fixture(t, { [variable]: status });
    const { result, events, upstream } = run();
    assert.notEqual(result.status, 0);
    assert.equal(upstream, original);
    assert.ok(!events.some((event) => /nginx:|up -d --no-build --no-deps|stop --timeout/.test(event)));
  });
}

test('legacy columns block migration and traffic changes even when no files need copying', (t) => {
  const { original, run } = fixture(t, { LEGACY_COLUMNS: '1' });
  const { result, events, upstream } = run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Initial filesystem migration requires/);
  assert.equal(upstream, original);
  assert.ok(!events.some((event) => /run --rm|nginx:|up -d --no-build --no-deps/.test(event)));
});

test('failed candidate health preserves traffic and stops only the candidate', (t) => {
  const { original, run } = fixture(t, { HEALTH_STATUS: '1' });
  const { result, events, upstream } = run();
  assert.notEqual(result.status, 0);
  assert.equal(upstream, original);
  assert.equal(events.filter((event) => event.startsWith('health:')).length, 60);
  assert.ok(events.some((event) => event.includes('stop --timeout 30 green')));
  assert.ok(!events.some((event) => /nginx:|stop --timeout 30 blue/.test(event)));
});

test('non-loopback candidate address cannot pass health checks or receive traffic', (t) => {
  const { original, run } = fixture(t, { MOCK_ADDRESS: '0.0.0.0:3334' });
  const { result, events, upstream } = run();
  assert.notEqual(result.status, 0);
  assert.equal(upstream, original);
  assert.ok(!events.some((event) => /health:|nginx:|stop --timeout 30 blue/.test(event)));
});

for (const variable of ['NGINX_TEST_STATUS', 'NGINX_RELOAD_STATUS']) {
  test(`${variable} failure restores the old upstream and keeps the active app`, (t) => {
    const { original, run } = fixture(t, { [variable]: '1' });
    const { result, events, upstream } = run();
    assert.notEqual(result.status, 0);
    assert.equal(upstream, original);
    assert.ok(events.includes('nginx:-s reload:active=blue'));
    assert.ok(events.some((event) => event.includes('stop --timeout 30 green')));
    assert.ok(!events.some((event) => event.includes('stop --timeout 30 blue')));
  });
}

test('initial deployment selects blue without stopping a nonexistent previous app', (t) => {
  const { run } = fixture(t, {}, 'none');
  const { result, events, upstream } = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(upstream, /kctf-active: blue/);
  assert.ok(!events.some((event) => event.includes('stop --timeout')));
});

test('rollback uses the retained image, checks health and switches back without a migration', (t) => {
  const { run } = fixture(t);
  assert.equal(run().result.status, 0);
  const { result, events, upstream } = run(['--rollback']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(upstream, /kctf-active: blue/);
  assert.ok(events.includes('image:kctf-app:retained-blue'));
  const health = events.findIndex((event) => event.startsWith('health:'));
  assert.ok(health >= 0 && health < events.indexOf('nginx:-t:active=blue'));
  assert.ok(events.some((event) => event.includes('stop --timeout 30 green')));
  assert.ok(!events.some((event) => / build |run --rm/.test(event)));
});

test('unhealthy rollback target leaves the current traffic and app untouched', (t) => {
  const { run } = fixture(t);
  assert.equal(run().result.status, 0);
  const { result, events, upstream } = run(['--rollback'], { HEALTH_STATUS: '1' });
  assert.notEqual(result.status, 0);
  assert.match(upstream, /kctf-active: green/);
  assert.ok(!events.some((event) => /nginx:|stop --timeout/.test(event)));
});
