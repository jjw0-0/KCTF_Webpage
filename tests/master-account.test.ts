import test from 'node:test';
import assert from 'node:assert/strict';
import { getMasterConfig, isMasterSessionValid, isMasterUsername, MASTER_USER_ID, verifyMasterCredentials } from '../src/lib/master-account.ts';

const env = { MASTER_USERNAME: '운영_master', MASTER_PASSWORD: 'master-test-password-123', AUTH_SECRET: 'master-test-only-session-secret' };

test('master login accepts email identifiers independently of nickname rules', () => {
  for (const username of ['operator@example.test', 'operator.with-a-long-name@example.test', 'a'.repeat(254)]) {
    const configured = { ...env, MASTER_USERNAME: username };
    assert.ok(getMasterConfig(configured));
    assert.equal(isMasterUsername(username, configured), true);
    assert.ok(verifyMasterCredentials({ username, password: env.MASTER_PASSWORD }, configured));
  }
});

test('shared login recognizes the reserved identity before password verification and fails closed when disabled', () => {
  assert.equal(isMasterUsername(' 운영_master ', env), true);
  assert.equal(isMasterUsername('202600001', env), false);
  assert.equal(isMasterUsername('ordinary@example.test', env), false);
  assert.equal(isMasterUsername(null, env), false);
  for (const MASTER_PASSWORD of ['', undefined, 'short']) {
    const disabled = { ...env, MASTER_PASSWORD };
    assert.equal(isMasterUsername(env.MASTER_USERNAME, disabled), true);
    assert.equal(verifyMasterCredentials({ username: env.MASTER_USERNAME, password: env.MASTER_PASSWORD }, disabled), null);
  }
  const numeric = { ...env, MASTER_USERNAME: '202600001' };
  assert.equal(isMasterUsername('202600001', numeric), true);
  assert.equal(verifyMasterCredentials({ username: '202600001', password: 'incorrect' }, numeric), null);
});

test('master credentials are independent of configured administrator student IDs', () => {
  for (const ADMIN_STUDENT_IDS of ['', '202600001,202600099']) {
    const config = { ...env, ADMIN_STUDENT_IDS };
    assert.ok(verifyMasterCredentials({ username: env.MASTER_USERNAME, password: env.MASTER_PASSWORD }, config));
    for (const credentials of [
      {}, { email: env.MASTER_USERNAME, password: env.MASTER_PASSWORD },
      { username: 'other-user', password: env.MASTER_PASSWORD },
      { username: env.MASTER_USERNAME, password: `${env.MASTER_PASSWORD} ` },
      { username: env.MASTER_USERNAME, password: ['master-test-password-123'] },
      { username: env.MASTER_USERNAME, password: 'x'.repeat(257) },
    ]) assert.equal(verifyMasterCredentials(credentials, config), null);
  }
  for (const overrides of [
    { MASTER_USERNAME: '' }, { MASTER_PASSWORD: '' }, { MASTER_PASSWORD: 'short' },
    { MASTER_PASSWORD: 'x'.repeat(257) }, { MASTER_USERNAME: '   ' },
    { MASTER_USERNAME: 'x'.repeat(255) }, { AUTH_SECRET: '' },
  ]) assert.equal(getMasterConfig({ ...env, ...overrides }), null);
  assert.equal(getMasterConfig({}), null);
  assert.ok(getMasterConfig({ ...env, AUTH_SECRET: undefined, NEXTAUTH_SECRET: env.AUTH_SECRET }));
});

test('credential rotation or removal revokes only master sessions', () => {
  const version = getMasterConfig(env)!.version;
  const master = { id: MASTER_USER_ID, masterCredentialVersion: version };
  const participant = { id: 'participant' };
  assert.equal(isMasterSessionValid(master, env), true);
  for (const overrides of [
    { MASTER_USERNAME: 'new_master' }, { MASTER_PASSWORD: 'new-master-password-456' },
    { MASTER_USERNAME: '' }, { MASTER_PASSWORD: '' }, { AUTH_SECRET: 'new-session-secret' },
  ]) {
    const changed = { ...env, ...overrides };
    assert.equal(isMasterSessionValid(master, changed), false);
    assert.equal(isMasterSessionValid(participant, changed), true);
  }
  assert.equal(isMasterSessionValid({ id: MASTER_USER_ID }, env), false);
  assert.equal(isMasterSessionValid({ ...master, masterCredentialVersion: 'forged' }, env), false);
  assert.equal(isMasterSessionValid({ ...master, id: 'participant' }, env), false);
  assert.equal(isMasterSessionValid({ master: true, id: 'preserved-master-id', masterCredentialVersion: version }, env), true);
  assert.equal(isMasterSessionValid({ master: true, id: 'preserved-master-id' }, env), false);
  assert.equal(isMasterSessionValid({ master: true, masterCredentialVersion: version }, { ...env, MASTER_PASSWORD: '' }), false);
});
