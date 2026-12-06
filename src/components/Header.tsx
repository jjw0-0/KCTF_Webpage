import Image from 'next/image';
import Link from 'next/link';
import { auth } from '@/auth';
import AuthMenu from '@/components/AuthMenu';
import SeasonSwitcher from '@/components/SeasonSwitcher';
import ThemeToggle from '@/components/ThemeToggle';
import { getActiveCtfId, listCtfs } from '@/lib/ctf-season';

export default async function Header() {
  const [session, activeId, allSeasons] = await Promise.all([auth(), getActiveCtfId(), listCtfs()]);
  const seasons = allSeasons
    .filter((s) => s.status !== 'DRAFT' || s.isActive)
    .map((s) => ({ id: s.id, name: s.name, isActive: s.isActive }));

  return (
    <header className="site-header">
      <div className="header-left">
        <Link href="/" className="header-brand" aria-label="KCTF 홈으로">
          <Image
            src="/kknock_logo.png"
            alt="K.knock"
            width={1751}
            height={358}
            priority
            className="brand-logo"
          />
        </Link>
        {seasons.length > 0 && (
          <>
            <span className="header-brand-divider" aria-hidden="true">/</span>
            <SeasonSwitcher seasons={seasons} activeId={activeId} />
          </>
        )}
      </div>
      <nav className="header-primary" aria-label="주요 메뉴">
        <Link href="/challenges" className="header-link">
          Challenges
        </Link>
        <Link href="/scoreboard" className="header-link">
          Scoreboard
        </Link>
      </nav>
      <nav className="header-actions" aria-label="계정 및 화면 설정">
        <ThemeToggle />
        <AuthMenu username={session?.user?.username} isAdmin={session?.user?.role === 'ADMIN'} />
      </nav>
    </header>
  );
}
