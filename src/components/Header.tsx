// Checked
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
      <nav className="header-primary" aria-label="주요 메뉴">
        {seasons.length > 0 && <SeasonSwitcher seasons={seasons} activeId={activeId} />}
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
