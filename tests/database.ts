export const testDatabaseUrl = process.env.DATABASE_URL
  ?? 'postgresql://kctf_test:kctf_test@127.0.0.1:5433/kctf_test';

const parsed = new URL(testDatabaseUrl);
if (parsed.hostname !== '127.0.0.1' || parsed.port !== '5433'
  || !/^\/kctf_test(?:_[a-z0-9_]+)?$/.test(parsed.pathname)) {
  throw new Error('Tests require an isolated local kctf_test database on port 5433');
}

// A separate database must never reconcile another test run's physical files.
export const testUploadDirectory = `./uploads/e2e/${parsed.pathname.slice(1)}`;
