// Checked
/**
 * 루트 레이아웃
 * 모든 페이지에 공통으로 적용되는 HTML 구조와 메타데이터를 정의
 */
import type { Metadata } from 'next';
import Script from 'next/script';
import { Nanum_Gothic_Coding, Noto_Sans_KR } from 'next/font/google';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import NetworkBackground from '@/components/NetworkBackground';
import ScrollToTop from '@/components/ScrollToTop';
import './globals.css';

const themeScript = `
  try {
    const saved = localStorage.getItem('theme');
    document.documentElement.dataset.theme = saved === 'light' || saved === 'dark'
      ? saved
      : matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
`;

const korean = Noto_Sans_KR({
  display: 'swap',
  variable: '--font-korean',
  preload: false,
});

const koreanMono = Nanum_Gothic_Coding({
  weight: ['400', '700'],
  display: 'swap',
  variable: '--font-korean-mono',
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: 'KCTF 2026 — K.knock',
    template: '%s — KCTF',
  },
  description: '경기대학교 정보보안 동아리 K.knock의 CTF 플랫폼',
  icons: {
    icon: '/kknock_favicon.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <body className={`${GeistSans.variable} ${GeistMono.variable} ${korean.variable} ${koreanMono.variable} antialiased`}>
        <div className="app-shell">
          <ScrollToTop />
          <NetworkBackground />
          <div className="relative z-10 flex flex-1 flex-col">
            {children}
          </div>
        </div>
        <Script id="theme" strategy="beforeInteractive">{themeScript}</Script>
      </body>
    </html>
  );
}
