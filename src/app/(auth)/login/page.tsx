import { redirect } from 'next/navigation';
import PageLayout from '@/components/PageLayout';
import { auth } from '@/auth';
import LoginForm from './LoginForm';
import { getAuthProvider, getBarunProgramUrl } from '@/lib/auth-provider';
import { getRegistrationSettings } from '@/lib/registration';

type LoginPageProps = { searchParams: Promise<{ callbackUrl?: string; admin?: string; registered?: string }> };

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
  const { callbackUrl, admin, registered } = await searchParams;
  const provider = getAuthProvider();
  const settings = await getRegistrationSettings();
  const adminLogin = provider === 'kgu' && admin === '1';
  const destination = safeCallbackUrl(callbackUrl);
  if (session?.user) redirect(session.user.registrationStatus === 'APPROVED' ? destination : '/registration-status');

  const redirectNotice = callbackUrl
    ? destination.startsWith('/challenges') || destination.startsWith('/ctf')
      ? '문제를 확인하려면 로그인해 주세요.'
      : '계속하려면 로그인해 주세요.'
    : null;

  return (
    <PageLayout>
      <main id="main-content" className="auth-main" tabIndex={-1}>
        <section className="auth-panel">
          <header className="auth-heading">
            <p className="eyebrow">KCTF 2026 / LOGIN</p>
            <h1>{adminLogin ? '관리자 로그인' : '로그인'}</h1>
            {redirectNotice && <p>{redirectNotice}</p>}
          </header>
          <LoginForm callbackUrl={destination} provider={provider} adminLogin={adminLogin} />
          {registered === 'pending' && <p className="auth-notice" role="status">가입 신청이 접수되었습니다. 관리자 승인 후 로그인해 주세요.</p>}
          {provider === 'kgu' && !adminLogin && <div className="auth-guidance">
            {settings.approval === 'AUTO' && settings.programId && <p>해당 비교과 프로그램에 참가 신청 후 참여승인을 받아야 가입할 수 있습니다. <a href={getBarunProgramUrl(settings.programId)} target="_blank" rel="noreferrer">비교과 프로그램 확인</a></p>}
            <p>입력하신 비밀번호는 학생 본인 인증 및 비교과 프로그램 신청 여부 확인에 사용되며 저장하지 않습니다. 학교에서 조회한 개인정보 중 학번과 이름만 저장합니다.</p>
          </div>}
        </section>
      </main>
    </PageLayout>
  );
}
