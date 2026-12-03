export type AuthProvider = 'local' | 'kgu';

export function getAuthProvider(): AuthProvider {
  const provider = process.env.AUTH_PROVIDER ?? 'local';
  if (provider !== 'local' && provider !== 'kgu') throw new Error('AUTH_PROVIDER must be local or kgu.');
  return provider;
}

export function getBarunProgramUrl(programId: number) {
  return `https://barun.kyonggi.ac.kr/ko/job/program/program/list/view/${programId}`;
}
