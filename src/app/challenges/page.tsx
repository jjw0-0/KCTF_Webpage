// Checked
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import PageLayout from '@/components/PageLayout';
import { auth } from '@/auth';
import { extractHeadersMeta, recordServerLog } from '@/lib/admin-logs';
import { getCategories, resolveLegacyCategoryId } from '@/lib/categories';
import { getCategoryAddressValue } from '@/lib/category-address';
import { getChallenges } from '@/lib/challenges';
import { getCtfSchedule } from '@/lib/ctf-schedule';
import ChallengeBoard from '@/app/ctf/ChallengeBoard';

export const dynamic = 'force-dynamic';

type ChallengesPageProps = {
  searchParams: Promise<{ category?: string; challenge?: string }>;
};

export default async function ChallengesPage({ searchParams }: ChallengesPageProps) {
  const { category, challenge } = await searchParams;
  const [session, categories, schedule, hdrs] = await Promise.all([
    auth(),
    getCategories(),
    getCtfSchedule(),
    headers(),
  ]);
  if (!session?.user?.id) {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (challenge) params.set('challenge', challenge);
    const callbackUrl = params.size ? `/challenges?${params.toString()}` : '/challenges';
    const meta = extractHeadersMeta(hdrs, 'GET', callbackUrl);
    recordServerLog({
      level: 'WARN',
      source: 'HTTP',
      action: 'CTF_ACCESS_UNAUTHORIZED',
      actor: 'anonymous',
      ip: meta.ip,
      userAgent: meta.userAgent,
      method: 'GET',
      path: callbackUrl,
      statusCode: 307,
      message: `비로그인 사용자의 문제 페이지(${callbackUrl}) 접근 시도 차단 → /login 리다이렉트`,
      params: {
        targetPath: callbackUrl,
        redirectedTo: `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`,
        ...(meta.referer ? { referer: meta.referer } : {}),
      },
    });
    redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  }

  if (session.user.registrationStatus !== 'APPROVED') redirect('/registration-status');
  if (category && category !== 'all') {
    let selected = categories.find((item) => item.id === category || item.internalValue === category);
    if (!selected) {
      const legacyId = await resolveLegacyCategoryId(category);
      selected = categories.find((item) => item.id === legacyId);
    }
    if (selected && getCategoryAddressValue(selected) !== category) {
      const params = new URLSearchParams({ category: getCategoryAddressValue(selected) });
      if (challenge) params.set('challenge', challenge);
      redirect(`/challenges?${params.toString()}`);
    }
  }
  const challenges = await getChallenges(session.user.id);

  return (
    <PageLayout>
      <ChallengeBoard
        initialChallengeId={challenge}
        schedule={schedule}
        isAuthenticated
        categories={categories}
        challenges={challenges}
      />
    </PageLayout>
  );
}
