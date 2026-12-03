import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import PageLayout from '@/components/PageLayout';
import RegisterForm from './RegisterForm';
import { getAuthProvider } from '@/lib/auth-provider';

export default async function RegisterPage() {
  if (getAuthProvider() === 'kgu') redirect('/login');
  if ((await auth())?.user) redirect('/challenges');

  return (
    <PageLayout>
      <main id="main-content" className="auth-main" tabIndex={-1}>
        <section className="auth-panel">
          <header className="auth-heading">
            <p className="eyebrow">KCTF 2026 / REGISTER</p>
            <h1>회원가입</h1>
          </header>
          <RegisterForm />
        </section>
      </main>
    </PageLayout>
  );
}
