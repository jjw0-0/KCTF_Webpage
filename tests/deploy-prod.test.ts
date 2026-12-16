import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

function run(t: TestContext, env: Record<string, string> = {}, service?: string) {
  const root = mkdtempSync(join(tmpdir(), 'kctf-prod-build-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin'); mkdirSync(bin);
  mkdirSync(join(root, 'scripts'));
  copyFileSync(new URL('../scripts/deploy-prod.sh', import.meta.url), join(root, 'scripts/deploy-prod.sh'));
  writeFileSync(join(root, '.env.prod.local'), 'KCTF_INSTANCER_TOKEN=fixture\nDYNAMIC_FLAG_SECRET=fixture\nDISCORD_SOLVE_WEBHOOK_URL=\n');
  if (service) writeFileSync(join(root, 'docker-compose.server.yml'), 'services: {}\n');
  for (const proxy of ['nginx', 'caddy', 'systemctl', 'service']) {
    writeFileSync(join(bin, proxy), '#!/bin/sh\necho proxy-mutated >> "$EVENTS"\nexit 99\n', { mode: 0o755 });
  }
  writeFileSync(join(bin, 'openssl'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  writeFileSync(join(bin, 'git'), '#!/bin/sh\necho submodule >> "$EVENTS"\n', { mode: 0o755 });
  writeFileSync(join(bin, 'docker'), `#!/bin/sh
case "$*" in
  'build --pull '*)
    echo gateway-start >> "$EVENTS"
    while ! grep -q '^images-start$' "$EVENTS"; do sleep .01; done
    echo gateway-end >> "$EVENTS"
    exit "\${GATEWAY_STATUS:-0}";;
  *' build app instancer kgu-auth migrate')
    echo images-start >> "$EVENTS"
    while ! grep -q '^gateway-start$' "$EVENTS"; do sleep .01; done
    echo images-end >> "$EVENTS"
    exit "\${BUILD_STATUS:-0}";;
  *' build blue migrate'|*' build green migrate')
    echo candidate-build >> "$EVENTS"
    exit "\${BUILD_STATUS:-0}";;
  *' up -d --no-build --wait --wait-timeout 60 postgres')
    echo database-ready >> "$EVENTS";;
  *' exec -T postgres '*)
    cat >/dev/null
    echo "\${LEGACY_COLUMNS:-0}";;
  *' run --rm --no-deps migrate sh -c npx prisma migrate deploy && npx prisma db seed')
    echo migrate-seed >> "$EVENTS"
    exit "\${MIGRATE_STATUS:-0}";;
  *' up -d --no-build --wait --wait-timeout 300 postgres instancer kgu-auth app')
    echo start >> "$EVENTS";;
  *' up -d --no-build --no-deps --wait --wait-timeout 300 blue'|*' up -d --no-build --no-deps --wait --wait-timeout 300 green')
    echo candidate-health >> "$EVENTS"
    exit "\${HEALTH_STATUS:-0}";;
  *) echo "Unexpected docker command: $*" >&2; exit 90;;
esac
`, { mode: 0o755 });
  const eventsFile = join(root, 'events');
  const result = spawnSync('sh', [join(root, 'scripts/deploy-prod.sh'), ...(service ? [service] : [])], {
    encoding: 'utf8', timeout: 5000,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, EVENTS: eventsFile, ...env },
  });
  let events: string[] = [];
  try { events = readFileSync(eventsFile, 'utf8').trim().split('\n'); } catch { /* No events before startup. */ }
  return { result, events };
}

test('production deploy builds gateway concurrently and waits before migrating and starting', (t) => {
  const { result, events } = run(t);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(events[0], 'submodule');
  for (const end of ['gateway-end', 'images-end']) {
    assert.ok(events.indexOf('gateway-start') < events.indexOf(end));
    assert.ok(events.indexOf('images-start') < events.indexOf(end));
    assert.ok(events.indexOf(end) < events.indexOf('migrate-seed'));
  }
  assert.ok(events.indexOf('migrate-seed') < events.indexOf('start'));
  assert.match(result.stdout, /\[deploy\] Migrations and seed completed in \d+s/);
  assert.ok(!events.includes('proxy-mutated'));
  assert.ok(events.indexOf('database-ready') < events.indexOf('migrate-seed'));
});

for (const [variable, status] of [['GATEWAY_STATUS', '17'], ['BUILD_STATUS', '23'], ['MIGRATE_STATUS', '31']]) {
  test(`production deploy stops before service changes on ${variable}`, (t) => {
    const { result, events } = run(t, { [variable]: status });
    assert.equal(result.status, Number(status), result.stderr);
    assert.ok(!events.includes('start'));
    if (variable !== 'MIGRATE_STATUS') assert.ok(!events.includes('migrate-seed'));
  });
}

for (const color of ['blue', 'green']) {
  test(`preparing ${color} waits for candidate health without modifying any proxy or other app`, (t) => {
    const { result, events } = run(t, {}, color);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(events, ['candidate-build', 'database-ready', 'migrate-seed', 'candidate-health']);
    assert.match(result.stdout, /Routing and previous-instance shutdown remain manual/);
  });
}

test('failed candidate health reports failure without touching proxy configuration', (t) => {
  const { result, events } = run(t, { HEALTH_STATUS: '19' }, 'green');
  assert.equal(result.status, 19, result.stderr);
  assert.deepEqual(events, ['candidate-build', 'database-ready', 'migrate-seed', 'candidate-health']);
});

test('legacy database blocks migrations and app startup', (t) => {
  const { result, events } = run(t, { LEGACY_COLUMNS: '1' }, 'green');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Initial filesystem migration requires/);
  assert.deepEqual(events, ['candidate-build', 'database-ready']);
});
