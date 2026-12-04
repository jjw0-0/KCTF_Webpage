# 운영 가이드

이 가이드는 현재 `scripts/`의 스크립트와 `docker-compose.prod.yml`을 기준으로 합니다. 대상 호스트의 저장소 루트에서 명령을 실행하세요.

## 최초 설치

도메인이 호스트를 가리키도록 설정하고, Docker Engine, Docker Compose, OpenSSL을 설치합니다. 배포 사용자는 Docker를 실행할 수 있어야 합니다. 함께 제공되는 Caddy를 위해 `80/tcp`, `443/tcp`, `443/udp` 포트를 사용할 수 있도록 한 뒤 실행하세요.

```bash
./scripts/install.sh ctf.example.com
```

설치 프로그램은 `.env.prod.local`이 없으면 소유자만 접근할 수 있는 권한으로 생성하고, 이미지를 빌드하고, Prisma 마이그레이션과 시드를 실행한 뒤 PostgreSQL, instancer, 앱, Caddy 순서로 시작합니다. 새 환경 파일은 `AUTH_PROVIDER=kgu`를 사용하고 `MASTER_USERNAME`/`MASTER_PASSWORD`를 비워둡니다. [README](../README.md#마스터-계정)에 따라 두 값을 채운 뒤 앱 컨테이너를 다시 생성하면 마스터 로그인이 활성화됩니다. 최초 마스터 로그인 성공 시 전용 관리자 계정을 생성하며, 설치 프로그램과 시드는 기존 계정을 승격하지 않습니다. 이후 실행에서는 기존 파일을 재사용합니다. 파일을 직접 만들었다면 권한을 직접 확인하세요. `.env.prod.local`을 백업하세요. 이 파일의 비밀값을 잃으면 세션이 무효화되거나 인스턴스 접근에 영향을 줄 수 있습니다.

시드는 `KCTF 2026` 대회가 아직 없을 때만 초기 대회와 기본 카테고리를 생성합니다. 회원가입이나 문제를 공개하기 전에 관리자 UI에서 일정과 대회 모드를 확인하세요.

`arm64` 호스트에서는 `INSTANCER_INSTALL_AMD64_EMULATION=true`(기본값)가 최초 시작 시 `tonistiigi/binfmt`를 통해 QEMU `amd64` 에뮬레이션을 등록해 x86_64 문제 이미지를 실행할 수 있도록 합니다. 초기 실행 시 Docker Hub 접근이 필요합니다. `x86_64`(`amd64`) 호스트에서는 이 단계를 자동으로 건너뜁니다.

## 설정 및 네트워크

[`.env.example`](../.env.example)을 참고하세요. 운영 환경에서는 `.env.prod.local`을 읽으며, 이 파일을 버전 관리에 포함하지 마세요. 주요 값은 다음과 같습니다.

| 설정 | 용도 |
| --- | --- |
| `DOMAIN` | 앱의 공개 호스트 이름 |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | 데이터베이스 인증 정보 |
| `NEXTAUTH_SECRET` | 세션 서명 비밀값 |
| `DYNAMIC_FLAG_SECRET` | 소유자별 동적 플래그 비밀값 |
| `KCTF_INSTANCER_TOKEN` | 앱과 instancer 사이의 인증 정보 |
| `INSTANCER_PUBLIC_HOST` | 인스턴스의 공개 호스트 이름 |
| `DISCORD_SOLVE_WEBHOOK_URL` | 풀이 알림 웹훅(선택) |
| `KCTF_HOST_PORT` | 앱의 루프백 포트, 기본값 `3333` |
| `KCTF_ACCESS_LOG_DIR` | 앱 컨테이너의 `/var/log/kctf`에 읽기 전용으로 마운트할 호스트 디렉터리, 기본값 `./data/logs` |
| `INSTANCER_INSTALL_AMD64_EMULATION` | `arm64` 호스트에 `amd64` binfmt 에뮬레이션을 등록할지 여부, 기본값 `true` |

인스턴스 포트는 [`config/instancer.env`](../config/instancer.env)에서 설정하며, 현재 범위는 `10021`–`10030`입니다. 호스트 방화벽과 제공 업체의 방화벽에서 같은 범위를 열어두세요. [Cloudflare의 기본 프록시 포트](https://developers.cloudflare.com/fundamentals/reference/network-ports/)에는 이 범위가 포함되지 않습니다. 별도로 설정한 서비스가 처리하는 경우가 아니라면 인스턴스 호스트 이름은 DNS Only로 설정하세요. instancer 서비스와 Docker 소켓 접근은 호스트 내부로 제한하세요.

인스턴스 문제의 배포 ZIP 루트에는 `Dockerfile` 또는 `docker-compose.yml`이 있어야 합니다. 외부 포트는 instancer가 배정하므로 Compose에 공개 포트를 지정하지 마세요. 검증 과정에서 privileged 모드, Docker 소켓 및 장치 접근, 호스트 네임스페이스, 추가 capability, 절대 경로 호스트 마운트, 외부 네트워크와 볼륨을 거부합니다. 실행 시 CPU, 메모리, PID, capability 제한을 적용합니다. 운영 환경에 업로드하기 전에 비공개 배포 파일을 검토하세요.

## 기존 리버스 프록시 사용

호스트에서 관리하는 프록시를 사용하려면 배포 스크립트를 실행하기 전에 `.env.prod.local`을 직접 만드세요. `DOMAIN`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `NEXTAUTH_SECRET`, `DYNAMIC_FLAG_SECRET`, `KCTF_INSTANCER_TOKEN`, `INSTANCER_PUBLIC_HOST`를 운영용 값으로 설정합니다. 인증 기본값은 `kgu`이며 이메일/비밀번호 계정을 사용하려면 `AUTH_PROVIDER=local`을 명시합니다. 기존 `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_INITIAL_PASSWORD` 설정은 더 이상 사용하지 않습니다. `openssl rand -hex 32`로 서로 다른 비밀값을 생성하고, 파일 접근 권한을 배포 사용자로 제한한 뒤(`chmod 600 .env.prod.local`), 안전한 복사본을 보관하세요. `.env.example`의 개발용 비밀번호를 복사하지 마세요. 그다음 실행합니다.

```bash
./scripts/deploy-prod.sh
```

앱은 `127.0.0.1:${KCTF_HOST_PORT:-3333}`에 바인딩됩니다. [호스트 Caddy](../examples/reverse-proxy/Caddyfile) 또는 [호스트 Nginx](../examples/reverse-proxy/nginx.conf)가 이 주소로 전달하도록 설정하세요. `examples/`의 파일은 템플릿이며 자동으로 불러오지 않습니다. 도메인과 인증서 경로를 바꾸고, 프록시 설정을 검사한 뒤 다시 불러오세요. 접근 로그를 사용하려면 `/var/log/kctf`를 만들고, 선택한 프록시에는 쓰기 권한을, 앱 컨테이너의 `nextjs` 사용자(UID 1001)에는 `access.jsonl`을 읽을 수 있는 읽기·디렉터리 탐색 권한을 부여하세요(디렉터리 `chmod 755 /var/log/kctf`, 로그 파일 `0644`). `.env.prod.local`에는 `KCTF_ACCESS_LOG_DIR=/var/log/kctf`를 설정합니다. [프록시 예제](../examples/reverse-proxy/README.md)를 참고하세요. 이 방식은 함께 제공되는 Caddy 컨테이너를 시작하지 않습니다. 호스트 프록시는 별도로 관리하세요.

## 운영 환경 업데이트 및 확인

변경 사항과 데이터베이스 마이그레이션을 검토하고, 현재 PostgreSQL을 백업한 뒤 승인된 리비전에서 `./scripts/deploy-prod.sh`를 실행합니다. 이 스크립트는 앱, instancer, 마이그레이션 이미지를 빌드하고, `prisma migrate deploy`와 `prisma db seed`를 실행한 다음 PostgreSQL, instancer, 앱을 시작합니다. 함께 제공되는 Caddy 컨테이너는 생성하거나 업데이트하지 **않습니다**. 이후 서비스 상태와 상태 점검 엔드포인트를 확인하세요.

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:3333/api/health
```

`KCTF_HOST_PORT`가 다르면 해당 포트로 확인하세요. 마이그레이션 이전의 데이터베이스 백업을 보관하세요. 앱 코드만 되돌려서는 스키마 마이그레이션이 되돌아가지 않을 수 있습니다. 운영 데이터는 Docker 볼륨에 있고, 인스턴스 상태는 `/var/lib/kctf-instancer`에 있습니다. 호스트 복구 계획에 두 가지를 모두 포함하세요.

## 검토를 거친 운영 배포

수동으로 실행하는 [운영 배포 워크플로](../.github/workflows/deploy.yml)는 먼저 정확히 같은 `Master` 리비전에 성공한 push CI 실행이 있는지 확인합니다. 전체 테스트를 다시 실행하지 않아 Actions 사용량이 중복되지 않습니다. GitHub는 `production` 환경에 필수 검토자가 설정된 경우에만 SSH 작업을 승인 대기 상태로 둡니다. CI 증거와 설정된 환경 보호 조건을 통과하면, SSH 단계에서 `Master`에서 실행한 요청인지 확인합니다. 이어서 호스트가 가져온 `Master`의 최신 커밋이 워크플로를 실행한 커밋과 같고, 호스트 작업 디렉터리에 변경 사항이 없어야 합니다. 원격 스크립트는 해당 커밋을 체크아웃하고 `deploy-prod.sh`를 실행하며 앱의 공개된 루프백 포트를 확인하기 전에, 배포 사용자의 `~/kctf-backups`(호스트에 `KCTF_BACKUP_DIR`가 설정되었다면 해당 경로)에 PostgreSQL custom-format 덤프를 비공개로 저장합니다. 복구를 위해 이전 리비전과 백업 경로를 출력합니다. 백업에 실패하면 배포를 중단합니다. 마이그레이션이나 상태 확인에 실패하면 운영자가 평가하고 복구할 수 있도록 백업을 남기며, 데이터베이스를 자동으로 롤백하지 않습니다.

워크플로로 운영 배포를 수행하기 전에 저장소 작업 디렉터리와 Docker에 접근할 수 있는 전용 배포 사용자를 준비하고, 해당 사용자의 `origin`이 같은 저장소를 가져오도록 설정하세요. 최초 설치를 마치고 `.env.prod.local`과 데이터베이스가 있는지 확인합니다. GitHub의 **Settings → Environments → production**에서 필수 검토자를 설정하고, 필요하면 본인 승인을 차단하며, 배포 브랜치를 `Master`로 제한하세요. 다음 **환경 비밀값**을 추가합니다.

| 비밀값 | 값 |
| --- | --- |
| `DEPLOY_HOST` | 운영 SSH 서버의 호스트 이름 또는 IP 주소 |
| `DEPLOY_USER` | 전용 SSH 배포 사용자 |
| `DEPLOY_SSH_KEY` | 해당 사용자에게 허용된 개인 SSH 키 |
| `DEPLOY_KNOWN_HOSTS` | `DEPLOY_HOST`에 대해 검증된 SSH 호스트 키 항목 |
| `DEPLOY_PATH` | 호스트 작업 디렉터리의 절대 경로. 문자, 숫자, `_`, `.`, `/`, `-`를 사용하세요. |

`DEPLOY_KNOWN_HOSTS`를 추가하기 전에 별도의 경로로 호스트 키를 검증하고, SSH 호스트 키 검사를 끄지 마세요. 배포 키를 보호하고 워크플로를 실행할 수 있는 사용자를 제한하세요. **환경 이름만으로는 승인이 강제되지 않습니다.** 실행을 승인하기 전에 정확한 SHA, 마이그레이션, 백업 용량, 유지보수 시간을 검토하세요. 워크플로 파일이 GitHub에 있으면 수동 실행할 수 있지만, 배포가 성공하려면 호스트 인증 정보가 필요하고 승인을 강제하려면 필수 검토자를 별도로 설정해야 합니다. 워크플로 파일을 추가하는 것만으로는 어떤 서비스도 배포되지 않습니다.

별도의 [이미지 릴리스 워크플로](../.github/workflows/release.yml)는 정확히 같은 `Master` 리비전의 push CI 성공을 요구하며, SHA 태그가 붙은 다중 플랫폼(`linux/amd64`, `linux/arm64`) 웹·instancer 이미지를 GHCR에 게시합니다. 다중 플랫폼 게시는 수동 실행 시에만 수행되며, 단일 아키텍처 빌드보다 오래 걸릴 수 있습니다. 이 이미지를 호스트에 배포하지는 않습니다. 호스트 배포는 기존 스크립트로 승인된 체크아웃에서 이미지를 빌드합니다. `release` 환경도 승인 게이트로 동작하려면 [명시적인 검토자 설정](policy-setup.md)이 필요합니다. CI 성공이나 AI가 작성한 커밋을 배포 허가로 간주하지 마세요.

## 인증 및 가입 관리

`git submodule update --init --recursive`로 지정된 커밋의 학교 API 서브모듈을 초기화하세요. 개발·운영 Compose 파일은 이 서브모듈에서 `kgu-auth`를 빌드합니다. `deploy-prod.sh`도 이를 초기화하고 서비스를 빌드·시작합니다. 서브모듈 소스를 변경할 필요는 없습니다. 업데이트한 앱을 시작하기 전에 포함된 Prisma 마이그레이션을 적용하세요. 마이그레이션은 가입 설정과 신청, 수동 등록 학번, 유효 기간이 짧은 해시 티켓을 추가합니다. 기존 계정에는 가입 신청이 없으며 기존 접근 권한을 유지합니다. 기존 계정 ID, 비밀번호 해시, 대회 기록은 보존됩니다.

`AUTH_PROVIDER=local` 또는 `AUTH_PROVIDER=kgu`를 설정한 뒤 앱 컨테이너를 다시 생성하세요(`docker compose up -d app`, 운영 환경에서는 운영용 환경 파일과 Compose 파일 인자를 추가). Compose는 항상 `KGU_API_URL=http://kgu-auth:8000`을 설정합니다. Docker 밖에서 웹 서버를 실행한다면 `KGU_API_URL`은 비공개로 접근할 수 있는 학교 API를 가리켜야 합니다. 공개 엔드포인트나 문제 컨테이너가 접근할 수 있는 엔드포인트로 공개하지 마세요. 저장소의 Compose 설정은 의도적으로 이를 호스트에 노출하지 않습니다. 학교 연동 테스트에는 전체 Compose 구성을 사용하세요.

전용 `kctf-auth` 브리지는 앱과 학교 API만 연결합니다. 외부 학교 HTTPS 요청이 가능해야 하므로 `internal: true`로 설정하지 않습니다. 공개 포트는 없으며, instancer와 문제 네트워크는 이 브리지에 참여하지 않습니다. 학교 컨테이너는 비루트 사용자로 실행되고, capability가 없으며, 루트 파일시스템은 읽기 전용입니다. 임시 `/tmp`를 사용하고, Docker 소켓과 접근 로그는 없습니다. 이 네트워크에 문제 서비스, 프록시, 공개 포트를 연결하지 마세요.

**가입 관리**에서 가입 일시(비워두면 제한 없음), 활성화 여부, 없음/수동/자동 승인, BARUN 프로그램 ID를 설정합니다. UI에서 입력한 일시는 운영자 기기의 로컬 시간대를 사용하고 타임스탬프로 저장합니다. 자동 가입 승인은 `{ applied: true, status: "참여승인" }`만 허용합니다. 알 수 없음, 대기, 거절, 이수 완료 상태는 자동 접근 권한을 부여하지 않습니다. 외부 서비스를 사용할 수 없으면 가입을 허용하지 않습니다. 수동 등록 학번은 BARUN만 면제하며 학생 본인 인증, 가입 일시, 수동 승인은 면제하지 않습니다. 학번을 삭제해도 이미 승인된 계정은 취소되지 않으며, 취소하려면 **승인 취소**를 사용해야 합니다. 승인 취소는 세션을 즉시 차단하고 실행 중인 인스턴스 종료를 시도합니다. 인스턴스 정리 경고가 나오면 운영자가 원격 인스턴스를 점검하거나 종료해야 합니다.

학교 비밀번호는 요청 메모리에만 남습니다. 앱은 전화번호·학과 등 다른 학교 프로필 필드를 버리고 학번·이름만 저장하며, 최초 사용자에게 유효 기간이 10분인 HttpOnly·SameSite 가입 진행 쿠키를 발급합니다. 로그인 티켓은 해시로 저장하고 한 번만 사용할 수 있습니다. 거절되거나 승인이 취소된 신청은 다시 로그인해도 스스로 승인 상태가 될 수 없습니다. 닉네임을 제출할 때도 승인과 정책을 다시 검사하며, 관리자가 동시에 설정을 변경하는 경우도 포함합니다. 자동화 테스트에는 실제 학교 인증 정보가 필요하지 않습니다.

앱과 Compose 모두 `AUTH_PROVIDER`가 없으면 기본값 `kgu`를 사용합니다. 일반 관리자와 참가자는 가입 승인 확인까지 같은 가입·로그인 절차를 사용하며, 권한은 `role`로 구분합니다. KGU 계정에는 로컬 비밀번호나 임의로 만든 이메일 주소가 없습니다. 마스터를 포함한 모든 계정은 `/login`의 공통 폼을 사용하며 쿼리 매개변수로 인증 모드를 선택하지 않습니다. 서버는 학교 인증 검증 전에 설정된 마스터 아이디를 판별하고, 비밀번호가 틀려도 학교 API로 전달하지 않습니다. 마스터 로그인은 학교 서비스 상태·가입 정책과 독립적으로 동작합니다. `MASTER_USERNAME`과 직접 생성한 12~256자의 `MASTER_PASSWORD`를 설정하고 앱 컨테이너를 다시 생성하세요. 유효하지 않거나 불완전한 설정은 마스터 로그인을 비활성화합니다. 인증 정보 변경·제거 후 재시작하면 이전 마스터 세션은 무효화됩니다. 전용 DB 계정은 보존되며 관리자 API에서 삭제·권한 강등할 수 없고, 기존 사용자명·이메일 계정과 병합하지 않습니다. 아이디 규칙과 충돌 처리는 [마스터 계정 설정](../README.md#마스터-계정)을 참고하세요.

인증 방식을 바꿔도 기존 계정, 권한, 비밀번호 해시, 대회 데이터를 삭제하거나 병합하지 않습니다. 관리자도 포함해 기존 로컬 계정은 KGU 모드에서 이메일/비밀번호로 로그인할 수 없으며, `AUTH_PROVIDER=local`을 명시하면 기존 인증 정보를 계속 사용할 수 있습니다. 학교 계정 연결이나 권한 이전은 이번 변경에 포함하지 않습니다. 저장된 AUTO 정책을 자체 인증으로 전환하면 기존 사용자는 접근 권한을 유지하지만, 운영자가 가입 관리에서 NONE 또는 MANUAL을 저장하기 전까지 신규 가입은 차단됩니다.

프로필의 닉네임 우측 연필 아이콘을 누르면 입력란으로 바뀌고 자동으로 포커스됩니다. 체크 아이콘·Enter로 저장하고 취소 아이콘·Escape로 취소합니다. 저장 요청 중에는 새 이름을 먼저 표시하고, 실패하면 이전 이름으로 복원한 뒤 오류를 안내합니다. 저장 성공 시 기존 닉네임 API로 세션·상단 메뉴를 갱신하고 점수판 캐시를 무효화합니다. 최초 학교 로그인 시 닉네임 설정 화면은 유지하며, 이후 변경 위치는 프로필로 안내합니다.

CONTRIBUTING에 설명된 격리 테스트 DB를 대상으로 브라우저 테스트를 실행하세요.

```sh
npm run test:auth
AUTH_TEST_PROVIDER=kgu npm run test:auth
```

PowerShell에서는 두 번째 명령 전에 `$env:AUTH_TEST_PROVIDER='kgu'`를 설정하세요. 테스트 설정은 localhost에서만 접근할 수 있는 기존 학교 API의 명세 검증용 테스트 서비스와 포트 3101의 웹 서버를 시작합니다. `.env`의 데이터베이스나 실제 학교 엔드포인트는 사용하지 않습니다. 스크린샷은 `output/playwright/`에 저장합니다. CI는 기존 브라우저 테스트가 끝난 뒤 두 인증 모드를 모두 실행합니다.

## 인스턴스 동작 확인

참가자 문제 대화상자의 `Instance 종료`와 `이 문제로 교체`는 실행 중인 문제 VM 내부의 작업을 버릴 수 있습니다. 두 동작 모두 API 요청을 보내기 전에 해당 작업을 확인하는 절차가 필요합니다. 확인창을 취소하면 현재 Instance를 유지하고 변경 엔드포인트를 호출하지 않습니다.
