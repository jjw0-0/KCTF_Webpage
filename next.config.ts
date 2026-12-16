/**
 * Next.js 프레임워크 설정 파일
 * Next.js의 동작 방식, 빌드 옵션, 최적화 설정을 정의
 */
import type { NextConfig } from 'next';
import { availableParallelism } from 'node:os';

const requestedWorkers = Number(process.env.KCTF_BUILD_WORKERS);
// This app has a small static-page set; avoid spawning a process per host CPU.
const buildWorkers = Number.isInteger(requestedWorkers) && requestedWorkers > 0
  ? requestedWorkers
  : Math.max(1, Math.min(4, availableParallelism() - 1));

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  experimental: { cpus: buildWorkers },
  output: 'standalone', // Docker 프로덕션 빌드용
  serverExternalPackages: ['@napi-rs/blake-hash'],
  bundlePagesRouterDependencies: true,
  images: {
    formats: ['image/avif', 'image/webp'],
  },
  async rewrites() {
    // Keep unmatched-page logging behind both router families, including Node file APIs.
    return { beforeFiles: [], afterFiles: [], fallback: [
      { source: '/:unmatched*', destination: '/route-not-found?requestedPath=/:unmatched*' },
    ] };
  },
  async headers() {
    return [
      {
        source: '/fonts/:family/:file(.*\\.woff2)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
