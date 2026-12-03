<div align="center">

# K.knock CTF Platform

**경기대학교 정보보안 동아리 K.knock의 CTF 대회 운영 플랫폼**

문제 게시·제출, 개인전·팀전 실시간 점수판, 관리자 콘솔, 참가자/팀별 격리 Docker 인스턴스를 통합 제공합니다.

[English](README.en.md) · [운영 가이드](docs/operations.md) · [기여 안내](CONTRIBUTING.md) · [UI 결정 기록](docs/ui-polish.md) · [공개 정책 준비](docs/policy-setup.md)

![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?style=flat-square&logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?style=flat-square&logo=prisma)
![Docker](https://img.shields.io/badge/Docker-Instancer-2496ED?style=flat-square&logo=docker&logoColor=white)

</div>

---

## 주요 기능

- **문제 및 제출 관리**: 카테고리별 문제 보드(**PTS**, **SOLVERS**, **Author**, **INSTANCE**), 동적 플래그 발급, 참가자 배포 파일(ZIP) 다운로드
- **개인전 · 팀전 점수판**: 대회 일정 및 모드 설정, 실시간 스코어보드 및 풀이 이력 추적, Discord 풀이 알림 웹훅
- **격리된 동적 인스턴스 (`instancer`)**: 참가자/팀별 독립 Docker 컨테이너·Compose 인스턴스 생성, 자동 포트 배정, 수명(TTL) 및 리소스 제한 관리 (`arm64` 호스트에서 `amd64` 에뮬레이션 자동 지원)
- **관리자 운영 콘솔**: 대회·카테고리·문제·사용자 관리, 프록시 접속 로그 및 인스턴스 상태 모니터링

## 빠른 시작

### 1. 운영 서버 배포 (권장)

**사전 요구사항**: Docker Engine, Docker Compose, OpenSSL(배포 계정에 Docker 실행 권한 필요), 서버를 가리키는 도메인

호스트 및 클라우드 방화벽에서 다음 포트를 개방하세요.
- 번들 Caddy 사용 시: `80/tcp`, `443/tcp`, `443/udp`
- 인스턴스 포트 범위: [`config/instancer.env`](config/instancer.env) 기준 `10021`–`10030/tcp`

```bash
git clone https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

최초 실행 시 설치 스크립트가 `.env.prod.local`에 비밀값을 생성하고 PostgreSQL 마이그레이션 및 시드를 수행한 뒤 앱, instancer, Caddy를 시작합니다.

> [!IMPORTANT]
> 최초 관리자 자격 증명은 `.env.prod.local`을 새로 생성할 때만 출력됩니다. 출력된 계정 정보와 `.env.prod.local` 파일을 안전하게 보관하세요.

이미 호스트에 Caddy 또는 Nginx 리버스 프록시가 운영 중이라면 [운영 가이드](docs/operations.md#existing-reverse-proxy)의 수동 배포 절차를 따르세요.

### 2. 로컬 개발 환경

**사전 요구사항**: Node.js 22 LTS(`22.12` 이상), npm 10+, PostgreSQL

```bash
cp .env.example .env
# .env 파일의 로컬 DB 및 비밀값을 환경에 맞게 수정

npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

기본 접속 주소는 `http://localhost:3000`입니다.

### 3. Docker Compose 개발 환경

`.env`를 설정한 뒤 아래 명령으로 PostgreSQL, 앱, instancer를 함께 실행할 수 있습니다.

```bash
docker compose up --build
```

> [!WARNING]
> 이 구성은 호스트의 Docker 소켓(`/var/run/docker.sock`)을 instancer에 마운트하므로 신뢰할 수 있는 개발 호스트에서만 사용하세요.

## 문제 인스턴스 패키징

관리자는 참가자용 공개 ZIP과 서버 배포용 비공개 ZIP을 분리해 등록할 수 있습니다.

- 배포 ZIP 최상위에 `Dockerfile` 또는 `docker-compose.yml`을 배치합니다.
- 관리자 화면에서 컨테이너 내부 접속 포트를 지정합니다.
- Compose 기반 문제는 관리자 화면에서 **`Docker Compose 사용`** 옵션을 활성화합니다.
- 외부 공개 포트는 instancer가 자동으로 배정하므로 `docker-compose.yml`에 호스트 포트를 직접 바인딩하지 않습니다.

## 기술 스택

| 구성 | 기술 | 역할 |
| --- | --- | --- |
| **Web / API** | Next.js · React · TypeScript | 참가자·관리자 UI 및 API 서버 |
| **Database** | PostgreSQL 16 · Prisma | 계정, 대회, 문제, 제출, 점수 데이터 |
| **Instancer** | Node.js · Docker CLI / Compose | 격리된 문제 인스턴스 빌드·실행·수명 관리 |
| **Reverse Proxy** | Caddy 2 (번들) / Nginx (호스트 템플릿) | HTTPS 종단 및 JSON 접속 로그 수집 |

## 문서

| 문서 | 설명 |
| --- | --- |
| [운영 가이드](docs/operations.md) | 환경변수, 방화벽/포트, 기존 리버스 프록시 연동, 업데이트 및 CI 배포 |
| [리버스 프록시 예시](examples/reverse-proxy/README.md) | 호스트 Caddy / Nginx 설정 템플릿 및 로그 권한 설정 |
| [기여 안내](CONTRIBUTING.md) | 개발 검증 명령 및 변경 제안 방법 |
| [UI 결정 기록](docs/ui-polish.md) | 문제 보드의 접근성, 인터랙션, 모션 기준 |
| [공개 정책 준비](docs/policy-setup.md) | 라이선스 결정, 보안 신고 채널, 배포 승인 설정 |

## 라이선스

**라이선스는 아직 선택되지 않았습니다.** `Copyright © 2026 K.knock`이며, 유지관리자가 라이선스를 결정해 `LICENSE` 파일로 공개하기 전까지 별도의 재사용 조건은 부여되지 않습니다.
