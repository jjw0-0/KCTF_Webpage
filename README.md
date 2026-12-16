# K.knock CTF Platform

[English](README.en.md) · [운영 가이드](docs/operations.ko.md) · [기여 안내](CONTRIBUTING.ko.md) · [파일 저장소 이전·복구](docs/filesystem-migration.ko.md)

경기대학교 정보보안 동아리 K.knock에서 운영하는 CTF 플랫폼입니다.  
문제 관리, 개인전/팀전 점수판, 참가자별 Docker 인스턴스 배포를 지원합니다.

## 설치 및 실행

### 운영 서버

Docker Engine, Docker Compose, OpenSSL과 서버에 연결된 도메인이 필요합니다. 기본 프록시는 함께 제공되는 Caddy이며, Nginx는 기존 서버에서 사용하는 경우의 선택 사항입니다.
방화벽에서 80/443 포트와 `config/instancer.env`에 지정한 인스턴스 포트 범위를 열어둡니다.

```bash
git clone --recurse-submodules https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com 202312345
```

기존 DB 바이너리는 자동 마이그레이션되지 않습니다. 최초 전환 전에 [파일 저장소 이전·복구](docs/filesystem-migration.ko.md)의 백업, Expand, 일회성 복사·검증, Contract를 완료하세요. 일반 설치·배포 명령만으로 이전을 대신하지 마세요.
기존 호스트 프록시를 사용한다면 `./scripts/deploy-prod.sh`로 앱만 배포합니다. 프록시 설정이나 reload는 수행하지 않습니다. 서버별 포트와 수동 Blue-Green 후보 준비는 [배포 예제](docs/blue-green-deploy.ko.md)를 참고하세요.

일반 참가자는 경기대학교 학교 계정으로 인증하며, 두 번째 인자(또는 `ADMIN_STUDENT_IDS` 환경변수, 쉼표로 복수 지정 가능)로 전달한 학번이 최초 관리자로 등록됩니다. 학번과 독립적인 고정 아이디·비밀번호는 [마스터 계정](#마스터-계정) 설정을 사용합니다.

설치 후 아래 순서대로 초기 설정을 진행합니다.

1. `ADMIN_STUDENT_IDS`에 등록한 학번으로 학교 계정 로그인 후 `/admin` 접근
2. 대회 이름, 일정, 모드(개인전/팀전) 설정 (첫 시즌 생성 시 자동 활성화)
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

Node.js 24 LTS, npm 11+, PostgreSQL이 필요합니다. `.nvmrc`도 24를 지정합니다.
`.env.example`을 `.env`로 복사해 DB 정보와 `ADMIN_STUDENT_IDS`를 맞춘 뒤 실행합니다. 학교 인증 연동은 아래 Compose 구성을 사용합니다.

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

기본 주소는 `http://localhost:3000`입니다.  
instancer를 띄우기 위해서는 `.env`에서 instancer 주소 설정 후 `docker compose up --build`를 실행합니다.

## 인증 및 가입 관리

일반 참가자는 경기대학교 학교 계정으로 로그인합니다. 최초 승인 시 학교 이름으로 닉네임을 자동 설정하며, 중복 이름에는 구분자를 붙입니다. 이메일 회원가입과 로컬 이메일 로그인은 지원하지 않습니다. NextAuth는 학교 인증과 관리자 로그인의 공통 세션을 관리합니다.

프로필 닉네임 우측 연필 아이콘으로 수정합니다. 체크 아이콘 또는 Enter로 저장하고, 취소 아이콘 또는 Escape로 취소합니다. 저장 중에는 입력창을 유지하고 조작을 잠급니다. 실패하면 입력 내용을 유지하고 오류를 표시합니다. 저장 성공 시 세션·상단 메뉴·점수판에도 반영됩니다.

학교 관리자는 `.env`(운영은 `.env.prod.local`)의 `ADMIN_STUDENT_IDS`에 학번을 지정해 등록합니다. 학교 본인 인증은 필요하며 가입 기간과 승인 조건은 면제됩니다. 학번 등록에 독립적인 환경변수 마스터 로그인도 같은 폼을 사용하며, 기존 `AdminAccount` 인증은 제거되었습니다. **관리자 → 가입 관리**에서 가입 기간·활성화 여부, 승인 방식, 신청 승인·거절·승인 취소를 관리합니다. 자동 승인은 BARUN 프로그램 ID와 정확한 `참여승인` 상태가 필요합니다.

가입 기간 종료·비활성화는 기존 승인 사용자의 로그인에 영향을 주지 않습니다. 승인 취소는 기존 세션의 대회 접근도 차단합니다.

개발·운영 Compose는 `kgu-openapi/`의 인증 서비스를 전용 네트워크에서 실행합니다. 인증 서비스에 호스트 포트를 공개하지 마세요. 학교 비밀번호는 요청 중 본인 인증·BARUN 확인에만 사용하며 DB·세션·로그에 저장하지 않습니다. 학교 조회 정보는 학번·이름만 저장합니다. 자세한 실행 및 검증 절차는 [운영 가이드](docs/operations.md#authentication-and-registration)를 참고하세요.

### 마스터 계정

`.env`(운영은 `.env.prod.local`)에 아래 두 값을 채우세요. 비밀번호는 직접 생성한 12~256자를 사용하고, 아이디는 이메일 주소를 포함해 1~254자를 입력합니다. 앞뒤 공백은 제거합니다.

```dotenv
MASTER_USERNAME=master
MASTER_PASSWORD=
```

앱을 시작하면 `loginId=__master__`, 닉네임 `관리자`, `ADMIN` 권한의 User를 생성하며 기존 계정은 유지합니다. 실제 로그인 아이디와 비밀번호는 환경변수에만 보관합니다. `/login`의 공통 폼에 입력하며 학교 인증·가입 정책의 영향을 받지 않습니다. 마스터 아이디가 일치한 요청은 비밀번호가 틀려도 학교 인증으로 전달하지 않습니다.

앱을 재시작하면 환경변수 변경이 반영됩니다. 아이디·비밀번호 변경 또는 제거 시 이전 마스터 세션은 무효화됩니다. 마스터 닉네임은 프로필에서 수정할 수 있으며 탈퇴·삭제·권한 강등은 차단됩니다. 기존 master User.id의 보존은 파일 저장소 이전과 함께 적용합니다.

## 문제 공개 설정

**관리자 → 문제 관리**에서 **숨기기** 또는 **공개하기**를 누르면 즉시 저장됩니다. 새 문제는 기본으로 공개되므로 미리 등록할 때는 편집 화면에서 **숨김**으로 바꾼 뒤 저장하세요. 참가자에게 보이려면 카테고리도 공개되어 있어야 합니다.

숨긴 문제는 참가자 목록, 아카이브, 개인·팀 풀이 내역에서 빠집니다. 참가자는 첨부파일을 받거나 정답을 제출하거나 새 인스턴스를 생성할 수 없습니다. 기존 점수와 풀이 기록은 유지되며 실행 중인 인스턴스는 강제로 종료되지 않습니다. 숨긴 선행 문제를 이미 푼 참가자는 후속 문제를 계속 풀 수 있습니다.

## 문제 인스턴스 배포 규격

참가자용 Public File은 형식 제한 없이 업로드하고 `application/octet-stream` 첨부파일로 제공합니다. 서버 배포용 비공개 파일은 ZIP을 사용합니다. 기본 상한은 각각 100MB/500MB이며 환경변수로 설정합니다.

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
