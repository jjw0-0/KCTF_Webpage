// Checked
import Link from 'next/link';
import { auth } from '@/auth';
import ElectricLogo from '@/components/ElectricLogo';
import PageLayout from '@/components/PageLayout';
import { getCategories } from '@/lib/categories';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [session, allCategories] = await Promise.all([
    auth(),
    getCategories({ fallback: false }).catch((error) => {
      console.error('Unable to load homepage categories from PostgreSQL.', error);
      return [];
    }),
  ]);
  const categories = allCategories.filter((category) => category.visible);
  const isAuthenticated = Boolean(session?.user?.id);

  return (
    <PageLayout>
      <main id="main-content" className="landing-main" tabIndex={-1}>
        <section className="landing-stage" aria-labelledby="landing-title">
          <div className="landing-grid">
            <div className="landing-mark">
              <h1 id="landing-title">
                <span className="sr-only">KCTF</span>
                <ElectricLogo
                  className="landing-electric-logo"
                  color="#7fdcaf"
                  glowColor="#138d62"
                  scale={0.76}
                  intensity={0.72}
                  glow={0.62}
                  thickness={2.15}
                  strands={4}
                  bend={0.48}
                  crackle={1.25}
                  arcs={1.0}
                  flicker={0.4}
                  fill={0.14}
                  speed={2.1}
                  interactive
                  cursorIntensity={0.75}
                  cursorRadius={120}
                />
              </h1>
            </div>

            <div className="landing-categories" aria-label="문제 카테고리">
              <h2>category</h2>
              <div>
                {categories.map((category) => (
                  <span key={category.id} title={category.name}>
                    {category.name}
                  </span>
                ))}
                {categories.length === 0 && <p>등록된 카테고리가 없습니다.</p>}
              </div>
            </div>
          </div>

          <div className="landing-actions">
            {isAuthenticated ? (
              <Link href="/challenges">참가하기 <span aria-hidden="true">→</span></Link>
            ) : (
              <Link href="/login">로그인 <span aria-hidden="true">→</span></Link>
            )}
          </div>
        </section>
      </main>
    </PageLayout>
  );
}
