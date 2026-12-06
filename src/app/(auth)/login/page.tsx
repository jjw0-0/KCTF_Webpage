// Checked
import { redirect } from 'next/navigation';
import PageLayout from '@/components/PageLayout';
import { auth } from '@/auth';
import LoginForm from './LoginForm';
import { getBarunProgramUrl } from '@/lib/auth-provider';
import { getRegistrationSettings } from '@/lib/registration';

type LoginPageProps = { searchParams: Promise<{ callbackUrl?: string }> };

function safeCallbackUrl(value?: string) {
  if (!value) return '/challenges';
  try {
    const base = 'https://kctf.invalid';
    const parsed = new URL(value, base);
    if (parsed.origin !== base) return '/challenges';
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/challenges';
  }
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const session = await auth();
  const { callbackUrl } = await searchParams;
  const settings = await getRegistrationSettings();
  const destination = safeCallbackUrl(callbackUrl);
  if (session?.user) redirect(session.user.registrationStatus === 'APPROVED' ? destination : '/registration-status');

  const redirectNotice = callbackUrl
    ? destination.startsWith('/challenges') || destination.startsWith('/ctf')
      ? '문제를 확인하려면 로그인해 주세요.'
      : '계속하려면 로그인해 주세요.'
    : null;
  const barunProgramUrl = settings.approval === 'AUTO' && settings.programId
    ? getBarunProgramUrl(settings.programId)
    : null;

  return (
    <PageLayout>
      <main id="main-content" className="auth-main" tabIndex={-1}>
        <section className="auth-panel">
          <header className="auth-heading">
            <p className="eyebrow">KCTF 2026 / LOGIN</p>
            <h1>로그인</h1>
            {redirectNotice && <p>{redirectNotice}</p>}
          </header>
          <LoginForm callbackUrl={destination} barunProgramUrl={barunProgramUrl} />
          <div className="auth-guidance">
            {barunProgramUrl && (
              <p>
                해당 비교과 프로그램에 참가 신청 후 참여승인을 받아야 가입할 수 있습니다.{' '}
                <a href={barunProgramUrl} target="_blank" rel="noreferrer">비교과 프로그램 확인</a>
              </p>
            )}
            <p>학교 계정으로 로그인할 때 비밀번호는 학생 본인 인증 및 비교과 프로그램 신청 여부 확인에 사용되며 저장하지 않습니다.</p>
          </div>
        </section>
      </main>
    </PageLayout>
  );
}
