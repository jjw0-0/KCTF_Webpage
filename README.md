# K.knock CTF Platform

[English](README.en.md) · [운영 가이드](docs/operations.md) · [기여 안내](CONTRIBUTING.md)

경기대학교 정보보안 동아리 K.knock에서 운영하는 CTF 플랫폼입니다.  
문제 관리, 개인전/팀전 점수판, 참가자별 Docker 인스턴스 배포를 제공합니다.

## 설치 및 실행

### 운영 서버

Docker Engine, Docker Compose, OpenSSL과 서버를 가리키는 도메인이 필요합니다.  
방화벽에서 80/443 포트와 `config/instancer.env`에 설정한 인스턴스 포트 범위를 열어둡니다.

```bash
git clone https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

처음 실행하면 `.env.prod.local`에 비밀값을 생성하고 DB 마이그레이션과 시드를 적용한 뒤 서비스와 Caddy를 띄웁니다.  
초기 관리자 계정은 `.env.prod.local`을 새로 만들 때 한 번만 출력되니 따로 보관해 두세요.

설치가 끝나면 아래 순서대로 세팅하면 됩니다.

1. 출력된 관리자 계정으로 `/admin` 로그인
2. 대회 이름, 일정, 모드(개인전/팀전) 설정
3. 카테고리 및 문제 등록

이미 호스트에 Caddy나 Nginx가 떠 있다면 [운영 가이드](docs/operations.md#existing-reverse-proxy)의 수동 배포 절차를 쓰면 됩니다.

### Discord 풀이 알림 (선택)

풀이 알림을 Discord로 보내려면 `.env.prod.local`(로컬 개발은 `.env`)에 웹훅 URL을 넣고 앱을 재시작합니다.

```bash
DISCORD_SOLVE_WEBHOOK_URL=https://discord.com/api/webhooks/...
```

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml up -d app
```

### 로컬 개발

Node.js 22 LTS(22.12 이상), npm 10+, PostgreSQL이 필요합니다.  
`.env.example`을 `.env`로 복사해 DB 정보를 맞춘 뒤 실행합니다.

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

기본 주소는 `http://localhost:3000`입니다. instancer까지 같이 띄우려면 `.env` 설정 후 `docker compose up --build`를 실행합니다. (Docker 소켓을 마운트하므로 신뢰할 수 있는 로컬 환경에서만 사용하세요.)

## 문제 인스턴스 배포 규격

참가자용 공개 ZIP과 서버 배포용 비공개 ZIP을 따로 올릴 수 있습니다.

- 배포 ZIP 루트에 `Dockerfile` 또는 `docker-compose.yml` 배치
- 관리자 화면에서 컨테이너 내부 접속 포트 지정
- Compose 문제라면 `Docker Compose 사용` 체크
- 외부 포트는 instancer가 자동 배정하므로 Compose 파일에 호스트 포트를 직접 적지 않음

## 참고 / 트러블슈팅

- 인스턴스에 접속이 안 되면 호스트·클라우드 방화벽에서 `config/instancer.env` 포트 범위가 열려 있는지 확인하세요. Cloudflare를 쓴다면 인스턴스 도메인(`INSTANCER_PUBLIC_HOST`)은 DNS Only로 두어야 합니다.
- 80/443 포트가 이미 사용 중이면 `install.sh` 대신 [운영 가이드](docs/operations.md#existing-reverse-proxy)를 따르세요.
- ARM64 서버에서는 기본값(`INSTANCER_INSTALL_AMD64_EMULATION=true`)으로 x86_64 문제 실행용 QEMU 에뮬레이션이 자동 등록됩니다.

## 스택

Next.js · TypeScript · PostgreSQL 16 · Prisma · Docker · Caddy

## 라이선스

[MIT](LICENSE) © 2026 K.knock
