# syntax=docker/dockerfile:1

# Docker 이미지 빌드 명세서
# Next.js 애플리케이션을 컨테이너로 패키징
# Multi-stage 빌드로 개발/프로덕션 환경을 분리하고 최종 이미지 크기를 최소화합니다.

# Base stage - 공통 베이스 이미지
FROM node:24-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat

# Dependencies stage
FROM base AS deps
COPY package.json package-lock.json* ./
ARG TARGETARCH
RUN --mount=type=cache,id=kctf-npm-web-${TARGETARCH},target=/root/.npm,sharing=locked \
    npm ci --no-audit --no-fund

# Client generation depends on the schema, not on every application source edit.
FROM deps AS generated
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma7.config.ts ./
RUN npx prisma generate

# Development stage
FROM generated AS development
COPY . .
EXPOSE 3000
ENV PORT=3000
CMD ["npm", "run", "dev"]

# Optional Linux verification target; not part of production image builds.
FROM generated AS checks
# Match the GNU tooling used by the Ubuntu CI runner's deployment tests.
RUN apk add --no-cache coreutils
COPY . .
CMD ["npm", "test"]

# Migration tools have their own dependency graph; no Next.js build is needed.
FROM base AS migrate-deps
COPY services/migrate/package.json services/migrate/package-lock.json ./
ARG TARGETARCH
RUN --mount=type=cache,id=kctf-npm-migrate-${TARGETARCH},target=/root/.npm,sharing=locked \
    npm ci --omit=dev --no-audit --no-fund
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma7.config.ts ./
RUN npx prisma generate

FROM base AS migrate
ENV NODE_ENV=production
COPY --from=migrate-deps /app/package.json /app/package-lock.json ./
COPY --from=migrate-deps /app/node_modules ./node_modules
COPY --from=migrate-deps /app/src/generated/prisma ./src/generated/prisma
COPY prisma ./prisma
COPY prisma7.config.ts tsconfig.json ./
COPY src/lib ./src/lib
USER 1001:1001
CMD ["npx", "prisma", "migrate", "deploy"]

# Builder stage
FROM generated AS builder
ENV NEXT_TELEMETRY_DISABLED=1
COPY next.config.ts postcss.config.mjs tailwind.config.ts tsconfig.json prisma7.config.ts ./
COPY playwright.config.ts playwright.auth.config.ts ./
COPY prisma ./prisma
COPY src ./src
COPY public ./public
# Retain the full existing TypeScript validation scope.
COPY tests ./tests
# Reuse compiler caches across source changes on the same BuildKit builder.
# Keep architectures separate and serialize concurrent web builds.
ARG TARGETARCH
ARG KCTF_BUILD_WORKERS
RUN --mount=type=cache,id=kctf-next-node24-build-${TARGETARCH},target=/app/.next/cache,sharing=locked \
    npm run build

# Production stage
FROM base AS production
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs
RUN mkdir -p /app/uploads && chown nextjs:nodejs /app/uploads

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]
