import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

// A dedicated identity prevents a matching participant nickname from being promoted.
export const MASTER_USER_ID = 'kctf-env-master';

type Environment = Record<string, string | undefined>;

export function getMasterConfig(env: Environment = process.env) {
  const username = env.MASTER_USERNAME?.trim().normalize('NFC');
  const password = env.MASTER_PASSWORD;
  const secret = env.AUTH_SECRET ?? env.NEXTAUTH_SECRET;
  if (!username || username.length > 254
    || !password || password.length < 12 || password.length > 256 || !secret) return null;

  // Key the version so it cannot serve as an unkeyed password verifier.
  const version = createHmac('sha256', secret).update(JSON.stringify([username, password])).digest('hex');
  return { username, password, version };
}

function equalSecret(left: string, right: string) {
  return timingSafeEqual(createHash('sha256').update(left).digest(), createHash('sha256').update(right).digest());
}

export function isMasterUsername(value: unknown, env: Environment = process.env) {
  const config = getMasterConfig(env);
  return !!config && typeof value === 'string' && value.length <= 254
    && equalSecret(value.trim().normalize('NFC'), config.username);
}

export function verifyMasterCredentials(credentials: Record<string, unknown>, env: Environment = process.env) {
  const config = getMasterConfig(env);
  if (!config || typeof credentials.username !== 'string' || credentials.username.length > 254
    || typeof credentials.password !== 'string' || credentials.password.length > 256) return null;
  const usernameMatches = equalSecret(credentials.username.trim().normalize('NFC'), config.username);
  const passwordMatches = equalSecret(credentials.password, config.password);
  return usernameMatches && passwordMatches ? config : null;
}

export function isMasterSessionValid(token: { id?: unknown; masterCredentialVersion?: unknown }, env: Environment = process.env) {
  if (token.id !== MASTER_USER_ID) return token.masterCredentialVersion === undefined;
  const config = getMasterConfig(env);
  return !!config && typeof token.masterCredentialVersion === 'string'
    && equalSecret(token.masterCredentialVersion, config.version);
}
