# K.knock CTF 플랫폼

[한국어](README.md) · [운영 가이드](docs/operations.md) · [기여 안내](CONTRIBUTING.md)

경기대학교 정보보안 동아리 K.knock에서 개발하고 운영하는 CTF 플랫폼입니다.
문제 관리, 개인전/팀전 점수판, 참가자별로 격리된 Docker 인스턴스 배포를 지원합니다.

## 설치 및 실행

### 운영 서버

Docker Engine, Docker Compose, OpenSSL과 호스트를 가리키는 도메인이 필요합니다.
방화벽에서 80/443 포트와 `config/instancer.env`에 지정된 인스턴스 포트 범위를 열어둡니다.

```bash
git clone --recurse-submodules https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

최초 실행 시 `.env.prod.local`에 비밀값을 생성하고, DB 마이그레이션과 시드 데이터를 적용한 뒤 서비스와 Caddy를 실행합니다.
기본 인증 방식은 학교 계정(`kgu`)입니다. 별도 관리자 계정은 생성하지 않으며, 최초 관리자 지정·승격 절차는 추후 결정합니다.

설치 후 아래 순서대로 초기 설정을 진행합니다.

1. 관리자 권한(`role=ADMIN`)을 가진 기존 계정으로 일반 로그인 후 `/admin` 접근
2. 대회 이름, 일정, 모드(개인전/팀전) 설정
3. 카테고리와 문제 추가

호스트에서 이미 Caddy나 Nginx를 실행하고 있다면 [운영 가이드](docs/operations.md#existing-reverse-proxy)의 수동 배포 절차를 따릅니다.

### Discord 풀이 알림(선택)

Discord로 풀이 알림을 받으려면 `.env.prod.local`(로컬 개발은 `.env`)에 웹훅 URL을 추가하고 앱을 재시작합니다.

```bash
DISCORD_SOLVE_WEBHOOK_URL=https://discord.com/api/webhooks/...
```

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml up -d app
```

### 로컬 개발

Node.js 22 LTS(22.12 이상), npm 10+, PostgreSQL이 필요합니다.
`.env.example`을 `.env`로 복사하고 DB 설정을 맞춘 뒤 실행합니다. 이메일/비밀번호로 개발하려면 `AUTH_PROVIDER=local`을 명시하세요. 기본 학교 인증은 아래 Compose 구성을 사용합니다.

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

기본 주소는 `http://localhost:3000`입니다.
instancer도 실행하려면 `.env`에 instancer 주소를 설정한 뒤 `docker compose up --build`를 실행합니다.

## 인증 및 가입 관리

`.env`(운영은 `.env.prod.local`)에 `AUTH_PROVIDER=local|kgu`를 설정하고 앱을 재시작합니다. 미설정 시 기본값은 `kgu`이며, 학번과 학교 계정 비밀번호로 로그인하고 최초 승인 후 닉네임을 설정합니다. 공란이면 학교에서 확인한 이름을 사용하고 중복이면 다른 닉네임을 입력해야 합니다. 이메일/비밀번호 회원가입·로그인은 `AUTH_PROVIDER=local`일 때만 사용할 수 있습니다.

프로필 닉네임 우측 연필 아이콘으로 수정합니다. 체크 아이콘 또는 Enter로 저장하고, 취소 아이콘 또는 Escape로 취소합니다. 저장 중에는 새 닉네임을 먼저 표시하고, 실패하면 기존 값으로 복원한 뒤 오류를 안내합니다. 저장 성공 시 세션·상단 메뉴·점수판에도 반영됩니다.

관리자와 일반 사용자는 같은 인증·가입 절차를 사용하며 권한은 `role`로 구분합니다. 관리자 전용 로그인과 계정 자동 생성은 제공하지 않습니다. 기존 계정과 권한은 보존하지만, `kgu` 모드에서는 기존 로컬 관리자도 이메일/비밀번호로 로그인할 수 없습니다. 최초 관리자 지정·승격 방식은 별도로 결정합니다. **관리자 → 가입 관리**에서는 가입 일시, 활성화 여부, 승인 정책, 가입 신청, 승인·거절·승인 취소, 수동 등록 학번을 관리합니다. 자동 승인은 학교 인증 모드에서만 사용할 수 있으며, BARUN 프로그램 ID와 정확히 `참여승인`인 참여 상태가 필요합니다. 학번 수동 등록은 BARUN 확인만 면제합니다. 본인 인증, 가입 기간, 수동 승인은 그대로 적용됩니다.

가입을 종료해도 이미 승인된 사용자는 로그인할 수 있습니다. 승인 취소는 기존 세션의 대회 접근도 차단합니다. 인증 방식을 바꿔도 계정, 대회, 풀이 데이터는 유지됩니다. KGU 자동 승인에서 자체 인증 모드로 전환한 뒤에는 신규 가입을 받기 전에 없음/수동 승인 방식을 선택하고 저장하세요.

두 Compose 설정 모두 호스트 포트를 공개하지 않고 문제·instancer 컨테이너와 연결되지 않은 전용 네트워크에서 `kgu-openapi/`를 실행합니다. 학교 비밀번호는 본인 인증과 BARUN 요청 중에만 사용하며 DB, 로그, 세션에 저장하지 않습니다. 학교 프로필 정보 중 학번과 이름만 보관합니다. 설정과 검증 절차는 [운영 가이드](docs/operations.md#authentication-and-registration)를 참고하세요.

## 문제 배포 파일 규격

참가자용 공개 ZIP과 서버 배포용 비공개 ZIP을 나누어 업로드할 수 있습니다.

- 배포 ZIP 루트에 `Dockerfile` 또는 `docker-compose.yml` 배치
- 관리자 UI에서 컨테이너 내부 포트 지정
- Compose 기반 문제라면 `Docker Compose 사용` 체크
- instancer가 외부 포트를 자동 배정하므로 Compose에서 호스트 포트를 지정하지 않음

## 참고 및 문제 해결

- 인스턴스에 접속할 수 없다면 호스트와 클라우드 방화벽에서 `config/instancer.env`의 인스턴스 포트 범위가 열려 있는지 확인하세요.
  Cloudflare를 사용한다면 인스턴스 도메인(`INSTANCER_PUBLIC_HOST`)을 DNS Only로 설정하세요.
- 80/443 포트를 이미 사용 중이라면 `install.sh` 대신 [운영 가이드](docs/operations.md#existing-reverse-proxy)를 따르세요.
- ARM64 서버에서는 `INSTANCER_INSTALL_AMD64_EMULATION=true`(기본값)가 x86_64 문제 실행을 위한 QEMU 에뮬레이션을 자동 등록합니다.

## 스택

Next.js · TypeScript · PostgreSQL 16 · Prisma · Docker · Caddy

## 라이선스

[MIT](LICENSE) © 2026 K.knock
