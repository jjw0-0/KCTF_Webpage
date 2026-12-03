import { redirect } from 'next/navigation';
import PageLayout from '@/components/PageLayout';
import { auth } from '@/auth';
import LoginForm from './LoginForm';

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
  const destination = safeCallbackUrl(callbackUrl);
  if (session?.user) redirect(destination);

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
            <h1>로그인</h1>
            {redirectNotice && <p>{redirectNotice}</p>}
          </header>
          <LoginForm callbackUrl={destination} />
        </section>
      </main>
    </PageLayout>
  );
}
