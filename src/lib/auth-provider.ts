export type AuthProvider = 'local' | 'kgu';

export function getAuthProvider(): AuthProvider {
  const provider = process.env.AUTH_PROVIDER ?? 'kgu';
  if (provider !== 'local' && provider !== 'kgu') throw new Error('AUTH_PROVIDER must be local or kgu.');
  return provider;
}

export function getBarunProgramUrl(programId: number) {
  return `https://barun.kyonggi.ac.kr/ko/job/program/program/list/view/${programId}`;
}

export function getAdminStudentIds(raw = process.env.ADMIN_STUDENT_IDS): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => /^\d{8,12}$/.test(id)),
  );
}

export function isConfiguredAdminStudentId(studentId: string, raw = process.env.ADMIN_STUDENT_IDS): boolean {
  return getAdminStudentIds(raw).has(studentId);
}
