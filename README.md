# K.knock CTF Platform

[English](README.en.md) · [운영 가이드](docs/operations.md) · [기여 안내](CONTRIBUTING.md)

경기대학교 정보보안 동아리 K.knock에서 운영하는 CTF 플랫폼입니다.  
문제 관리, 개인전/팀전 점수판, 참가자별 Docker 인스턴스 배포를 지원합니다.

## 설치 및 실행

### 운영 서버

Docker Engine, Docker Compose, OpenSSL과 서버에 연결된 도메인이 필요합니다.  
방화벽에서 80/443 포트와 `config/instancer.env`에 지정한 인스턴스 포트 범위를 열어둡니다.

```bash
git clone --recurse-submodules https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

최초 실행 시 `.env.prod.local`에 비밀값을 생성하고 DB 마이그레이션 및 시드를 적용한 뒤 서비스와 Caddy를 실행합니다.  
기본 인증 방식은 학교 계정(`kgu`)입니다. `.env.prod.local`에 `MASTER_USERNAME`, `MASTER_PASSWORD`를 설정하면 학교 인증과 별개로 마스터 계정을 사용할 수 있습니다. 설정하지 않으면 마스터 로그인은 비활성화됩니다.

설치 후 아래 순서대로 초기 설정을 진행합니다.

1. 아래 마스터 계정 또는 기존 `ADMIN` 계정으로 `/login`에서 로그인 후 `/admin` 접근
2. 대회 이름, 일정, 모드(개인전/팀전) 설정
3. 카테고리 및 문제 등록

이미 호스트에 Caddy나 Nginx가 실행 중이라면 [운영 가이드](docs/operations.md#existing-reverse-proxy)의 수동 배포 절차를 참고합니다.

### Discord 풀이 알림 (선택)

풀이 알림을 Discord로 받으려면 `.env.prod.local`(로컬 개발은 `.env`)에 웹훅 URL을 추가한 뒤 앱을 재시작합니다.

```bash
DISCORD_SOLVE_WEBHOOK_URL=https://discord.com/api/webhooks/...
```

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml up -d app
```

### 로컬 개발

Node.js 22 LTS(22.12 이상), npm 10+, PostgreSQL이 필요합니다.  
`.env.example`을 `.env`로 복사해 DB 정보를 맞춘 뒤 실행합니다. 이메일/비밀번호로 개발하려면 `AUTH_PROVIDER=local`을 명시하세요. 기본 학교 인증은 아래 Compose 구성을 사용합니다.

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

기본 주소는 `http://localhost:3000`입니다.  
instancer를 띄우기 위해서는 `.env`에서 instancer 주소 설정 후 `docker compose up --build`를 실행합니다.

## 인증 및 가입 관리

`.env`(운영은 `.env.prod.local`)의 `AUTH_PROVIDER=local|kgu`로 인증 방식을 선택하고 앱을 재시작합니다. 미설정 시 기본값은 `kgu`이며, 학번과 학교 계정 비밀번호로 로그인하고 최초 승인 후 닉네임을 설정합니다. 공란이면 학교에서 확인한 이름을 사용하고 중복이면 다른 닉네임을 입력해야 합니다. 이메일/비밀번호 회원가입·로그인은 `AUTH_PROVIDER=local`일 때만 사용할 수 있습니다.

프로필 닉네임 우측 연필 아이콘으로 수정합니다. 체크 아이콘 또는 Enter로 저장하고, 취소 아이콘 또는 Escape로 취소합니다. 저장 중에는 새 닉네임을 먼저 표시하고, 실패하면 기존 값으로 복원한 뒤 오류를 안내합니다. 저장 성공 시 세션·상단 메뉴·점수판에도 반영됩니다.

일반 관리자와 참가자는 같은 인증·가입 절차를 사용하며 권한은 `role`로 구분합니다. 기존 계정과 권한은 보존하지만, `kgu` 모드에서는 기존 로컬 관리자도 이메일/비밀번호로 로그인할 수 없습니다. 마스터 계정도 같은 로그인 폼에 아이디·비밀번호를 입력하며, 서버에서 자동으로 판별합니다. **관리자 → 가입 관리**에서 가입 기간·활성화 여부, 승인 방식, 신청 승인·거절·승인 취소, 학번 수동 등록·삭제를 관리합니다. 자동 승인은 학교 모드에서만 가능하며 BARUN 프로그램 ID와 정확한 `참여승인` 상태가 필요합니다. 수동 등록 학번은 BARUN 확인만 면제하며 본인 인증과 가입 기간은 적용됩니다. 수동 승인 모드의 신청은 별도 관리자 승인이 필요합니다.

가입 기간 종료·비활성화는 기존 승인 사용자의 로그인에 영향을 주지 않습니다. 승인 취소는 기존 세션의 대회 접근도 차단합니다. 인증 모드를 전환해도 계정·대회·풀이 데이터는 유지됩니다. `kgu`의 자동 승인에서 `local`로 변경할 경우 관리자가 없음/수동 승인으로 저장하기 전까지 신규 가입은 차단됩니다.

개발·운영 Compose는 `kgu-openapi/`의 인증 서비스를 전용 네트워크에서 실행합니다. 인증 서비스에 호스트 포트를 공개하지 마세요. 학교 비밀번호는 요청 중 본인 인증·BARUN 확인에만 사용하며 DB·세션·로그에 저장하지 않습니다. 학교 조회 정보는 학번·이름만 저장합니다. 자세한 실행 및 검증 절차는 [운영 가이드](docs/operations.md#authentication-and-registration)를 참고하세요.

### 마스터 계정

`.env`(운영은 `.env.prod.local`)에 아래 두 값을 채우세요. 비밀번호는 직접 생성한 12~256자를 사용하고, 아이디는 이메일 주소를 포함해 1~254자를 입력합니다. 앞뒤 공백은 제거합니다.

```dotenv
MASTER_USERNAME=master
MASTER_PASSWORD=
```

앱을 재시작한 뒤 `/login`의 공통 로그인 폼에 마스터 아이디·비밀번호를 입력합니다. 별도 페이지나 로그인 모드 선택은 없습니다. Compose에서는 `docker compose up -d app`으로 컨테이너를 다시 생성하세요. 운영은 `docker compose --env-file .env.prod.local -f docker-compose.prod.yml up -d app`을 사용합니다. 두 값과 인증 비밀키가 유효할 때만 활성화되며, 최초 로그인 성공 시 DB에 전용 `ADMIN` 계정 하나를 생성합니다. 학교 인증·가입 기간·가입 승인의 영향을 받지 않으며, 마스터 비밀번호는 학교 API로 전달하지 않습니다. 로그인 후 이동 경로는 일반 계정과 같고 관리자 기능은 `/admin`에서 사용합니다.

최초 아이디는 기존 닉네임과 겹치지 않게 정하세요. 충돌 시 기존 계정을 승격하지 않고 로그인을 거부합니다. 이후 아이디를 바꿔도 같은 DB 계정과 표시 닉네임을 유지하며, 표시 닉네임은 프로필에서 수정할 수 있습니다. 아이디·비밀번호 변경 또는 제거 후 앱을 다시 시작하면 이전 마스터 세션이 무효화됩니다. 관리자 화면에서 마스터 계정의 삭제·권한 강등은 차단됩니다. 비밀번호는 DB·로그·브라우저 세션 응답에 저장하지 않으며, 실제 환경 파일은 Git에 커밋하지 마세요.

## 문제 인스턴스 배포 규격

참가자용 공개 ZIP과 서버 배포용 비공개 ZIP을 분리해 업로드할 수 있습니다.

- 배포 ZIP 루트에 `Dockerfile` 또는 `docker-compose.yml` 배치
- 관리자 화면에서 컨테이너 내부 접속 포트 지정
- Compose 기반 문제라면 `Docker Compose 사용` 체크
- 외부 포트는 instancer가 자동 배정하므로 Compose 파일에 호스트 포트를 직접 적지 않음

## 참고 / 트러블슈팅

- 인스턴스 접속이 안 될 경우, 호스트·클라우드 방화벽에서 `config/instancer.env` 포트 범위가 열려 있는지 확인하세요.
  Cloudflare를 사용한다면 인스턴스 도메인(`INSTANCER_PUBLIC_HOST`)은 DNS Only로 설정해야 합니다.
- 80/443 포트가 이미 사용 중이라면 `install.sh` 대신 [운영 가이드](docs/operations.md#existing-reverse-proxy)를 따르세요.
- ARM64 서버에서는 기본값(`INSTANCER_INSTALL_AMD64_EMULATION=true`)으로 x86_64 문제 실행용 QEMU 에뮬레이션이 자동 등록됩니다.

## 스택

Next.js · TypeScript · PostgreSQL 16 · Prisma · Docker · Caddy

## 라이선스

[MIT](LICENSE) © 2026 K.knock
