// Checked
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import PageLayout from '@/components/PageLayout';
import { registrationStatusCopy } from '@/lib/registration-policy';

export default async function RegistrationStatusPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  if (session.user.registrationStatus === 'APPROVED') redirect('/challenges');
  return <PageLayout><main id="main-content" className="auth-main" tabIndex={-1}><section className="auth-panel">
    <header className="auth-heading"><h1>가입 상태</h1><p>{registrationStatusCopy[session.user.registrationStatus]}</p></header>
    <p className="auth-switch"><Link href="/">홈으로</Link></p>
  </section></main></PageLayout>;
}
