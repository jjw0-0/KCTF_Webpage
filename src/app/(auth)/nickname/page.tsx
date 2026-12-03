import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import PageLayout from '@/components/PageLayout';
import NicknameForm from '@/components/NicknameForm';
import { getOnboardingIdentity, onboardingCookie } from '@/lib/registration';

export default async function NicknamePage() {
  const token = (await cookies()).get(onboardingCookie)?.value ?? '';
  const identity = await getOnboardingIdentity(token);
  if (!identity) redirect('/login');
  return <PageLayout><main id="main-content" className="auth-main" tabIndex={-1}>
    <section className="auth-panel"><header className="auth-heading"><h1>닉네임 설정</h1><p>대회에서 사용할 이름을 정해 주세요.</p></header>
      <NicknameForm realName={identity.realName} onboarding />
    </section>
  </main></PageLayout>;
}
