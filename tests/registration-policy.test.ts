import test from 'node:test';
import assert from 'node:assert/strict';
import { assertRegistrationOpen, isBarunApproved, isRegistrationApproved, resolveNickname, type RegistrationPolicy } from '../src/lib/registration-policy.ts';
import { KguAuthenticationAdapter } from '../src/lib/auth-adapters.ts';
import { getAdminStudentIds, getAuthProvider, isConfiguredAdminStudentId } from '../src/lib/auth-provider.ts';

const policy: RegistrationPolicy = { enabled: true, startsAt: new Date('2026-12-01T00:00:00Z'), endsAt: new Date('2026-12-10T00:00:00Z'), approval: 'NONE', programId: null };
test('registration accepts the start boundary and rejects the end boundary and disabled policy', () => {
  assert.doesNotThrow(() => assertRegistrationOpen(policy, 'local', policy.startsAt!));
  assert.throws(() => assertRegistrationOpen(policy, 'local', policy.endsAt!), /종료/);
  assert.throws(() => assertRegistrationOpen(policy, 'local', new Date('2026-11-30')), /시작 전/);
  assert.throws(() => assertRegistrationOpen({ ...policy, enabled: false }, 'local'), /비활성화/);
});
test('automatic approval fails closed without KGU or a configured program', () => {
  const auto = { ...policy, startsAt: null, endsAt: null, approval: 'AUTO' as const, programId: 15269 };
  assert.throws(() => assertRegistrationOpen(auto, 'local'), /관리자/);
  assert.throws(() => assertRegistrationOpen({ ...auto, programId: null }, 'kgu'), /관리자/);
  assert.doesNotThrow(() => assertRegistrationOpen(auto, 'kgu'));
});
test('only the exact participation approval grants automatic admission', () => {
  for (const status of ['승인대기', '이수완료', '참여거절', '참여승인 취소', null, undefined]) {
    assert.equal(isBarunApproved({ applied: true, status }), false);
  }
  assert.equal(isBarunApproved({ applied: false, status: '참여승인' }), false);
  assert.equal(isBarunApproved({ applied: true, status: '참여승인' }), true);
});
test('pending, rejected and revoked accounts are blocked regardless of role while legacy access is retained', () => {
  for (const status of ['PENDING', 'REJECTED', 'REVOKED'] as const) {
    assert.equal(isRegistrationApproved({ role: 'USER', registration: { status } }), false);
    assert.equal(isRegistrationApproved({ role: 'ADMIN', registration: { status } }), false);
  }
  assert.equal(isRegistrationApproved({ role: 'USER' }), true);
  assert.equal(isRegistrationApproved({ role: 'ADMIN' }), true);
});

test('KGU is the default and email/password authentication requires explicit local configuration', () => {
  const previous = process.env.AUTH_PROVIDER;
  try {
    delete process.env.AUTH_PROVIDER;
    assert.equal(getAuthProvider(), 'kgu');
    process.env.AUTH_PROVIDER = 'local'; assert.equal(getAuthProvider(), 'local');
    process.env.AUTH_PROVIDER = 'kgu'; assert.equal(getAuthProvider(), 'kgu');
    process.env.AUTH_PROVIDER = 'invalid'; assert.throws(getAuthProvider, /AUTH_PROVIDER/);
  } finally {
    if (previous === undefined) delete process.env.AUTH_PROVIDER;
    else process.env.AUTH_PROVIDER = previous;
  }
});
test('blank nicknames use the verified name, Korean is normalized and custom input is validated', () => {
  assert.equal(resolveNickname('  ', '홍길동'), '홍길동');
  assert.equal(resolveNickname('  한글 닉네임  '), '한글 닉네임');
  assert.equal(resolveNickname('한글'), '한글');
  assert.equal(resolveNickname('', 'A verified name longer than 24 characters'), 'A verified name longer than 24 characters');
  for (const invalid of ['', '<script>', 'a'.repeat(25), '../user']) assert.throws(() => resolveNickname(invalid));
});
test('school adapter discards unrelated profile data and reports safe upstream errors', async () => {
  const credentials = { studentId: '202600001', password: 'private-school-password' };
  const transport: typeof fetch = async (url, init) => {
    assert.equal(new URL(String(url)).pathname, '/v1/students/info');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.redirect, 'error');
    return Response.json({ name: '홍길동', phonenumber: 'sensitive', department: 'sensitive' });
  };
  const identity = await new KguAuthenticationAdapter('http://fixture.invalid', transport).authenticate(credentials);
  assert.deepEqual(identity, { provider: 'kgu', studentId: '202600001', realName: '홍길동' });
  const failure: typeof fetch = async () => { throw new Error(JSON.stringify(credentials)); };
  await assert.rejects(() => new KguAuthenticationAdapter('http://fixture.invalid', failure).authenticate(credentials), (error: Error) => !error.message.includes(credentials.password) && /연결/.test(error.message));
  const unrecognized: typeof fetch = async () => Response.json({ phonenumber: 'sensitive' });
  await assert.rejects(() => new KguAuthenticationAdapter('http://fixture.invalid', unrecognized).authenticate(credentials), /이름/);
});
test('configured admin student IDs are parsed and validated strictly', () => {
  const raw = ' 202312345 , 202456789, invalid, 1234567, 1234567890123 ';
  assert.deepEqual([...getAdminStudentIds(raw)], ['202312345', '202456789']);
  assert.equal(isConfiguredAdminStudentId('202312345', raw), true);
  assert.equal(isConfiguredAdminStudentId('202456789', raw), true);
  assert.equal(isConfiguredAdminStudentId('202500001', raw), false);
  assert.equal(isConfiguredAdminStudentId('202312345', ''), false);
});
