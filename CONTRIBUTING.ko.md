# K.knock CTF 플랫폼 기여 안내

이슈와 풀 리퀘스트를 환영합니다. 바꾸려는 동작, 변경 이유, 확인 방법을 설명해 주세요. UI를 변경할 때는 가능하면 데스크톱과 모바일 너비의 스크린샷을 포함해 주세요. 문제 플래그, 비공개 배포 ZIP, 인증 정보, 참가자 데이터는 커밋과 스크린샷에 포함하지 마세요.

## 개발 확인

Node.js 24 LTS와 npm 11+를 사용합니다. CI는 `.nvmrc`를 읽으며 Docker 이미지와 패키지 요구 버전도 Node.js 24로 맞춥니다. `npm ci`를 실행한 뒤 변경 사항에 해당하는 검사를 수행하세요.

```bash
npm run prisma:generate
npm run lint
npm run type-check
npm test
npm run build
npm audit --omit=dev --audit-level=moderate
npm --prefix services/migrate ci --omit=dev
npm --prefix services/migrate audit --omit=dev --audit-level=moderate
npm --prefix services/instancer ci
npm --prefix services/instancer test
npm --prefix services/instancer audit --omit=dev --audit-level=moderate
```

운영 빌드에는 `AUTH_SECRET`과 `DATABASE_URL`이 필요하며, 로컬 개발용 값을 사용합니다. 브라우저 테스트는 격리된 PostgreSQL 데이터베이스와 시드 계정을 사용합니다.

```bash
docker run --rm -d --name kctf-e2e-db -e POSTGRES_USER=kctf_test -e POSTGRES_PASSWORD=kctf_test -e POSTGRES_DB=kctf_test -p 127.0.0.1:5433:5432 postgres:16-alpine
export DATABASE_URL=postgresql://kctf_test:kctf_test@127.0.0.1:5433/kctf_test
npm run prisma:generate
npx prisma migrate deploy
npm run test:e2e:seed
npx playwright install chromium
npx playwright test tests/e2e/auth-api.spec.ts tests/e2e/category-names.spec.ts tests/e2e/challenge-hover.spec.ts --project=chromium
npm run test:auth
docker stop kctf-e2e-db
```

시드는 다른 데이터베이스 호스트·포트·이름을 거부합니다. 테스트 관리자는 `e2e_admin`과 `e2e-password-123`으로 로그인합니다. KGU 가입 테스트는 실제 학교 계정 대신 학교 API 대체 서비스를 사용합니다. 이메일 로그인은 지원하지 않습니다. API 테스트는 3100 포트, 가입 테스트는 3101 포트를 사용합니다. CI는 Chromium에서 인증·hover·가입 테스트를 실행합니다. 이메일 로그인을 가정하는 이전 브라우저 테스트는 현재 CI 대상에서 제외되어 있습니다. 스키마 변경 시 마이그레이션을 포함하고 공개 설정·동작 변경 시 두 README를 갱신하세요.

`school-api` CI 작업은 고정된 서브모듈을 초기화하고 Python 서비스를 격리 컨테이너에서 빌드·테스트하며, 운영 권한 조건으로 실행 패키지를 확인합니다. 상류 운영 소스는 수정하지 않습니다. 테스트 전용 호환 보정은 [운영 문서](docs/operations.ko.md)를 참고하세요.

[CI 워크플로](.github/workflows/ci.yml)는 풀 리퀘스트와 `Master` 푸시에서 린트, 타입 검사, 단위 테스트, 의존성 취약점 검사, instancer 테스트, Next.js 운영 빌드, 인증 API 및 KGU·마스터 Chromium 브라우저 테스트를 실행합니다. API 테스트는 빌드된 standalone 서버를 사용하고 가입 테스트는 격리된 개발 서버를 시작합니다. 별도의 [이미지 릴리스 워크플로](.github/workflows/release.yml)는 수동으로 실행하며, 정확히 같은 리비전의 `Master` 푸시 CI 성공을 확인한 뒤 리비전 태그가 붙은 amd64/arm64 웹·instancer 이미지를 GHCR에 게시합니다. [운영 배포 워크플로](.github/workflows/deploy.yml)도 수동으로 실행하며, 같은 CI 성공 증거를 요구한 뒤 전체 테스트를 반복하지 않고 검토된 SSH 배포를 수행합니다. 이 단계들이 승인을 기다리게 하려면 유지관리자가 `release`와 `production` 환경 모두에 필수 검토자를 설정해야 합니다. [정책 설정](docs/policy-setup.md)과 [운영 가이드](docs/operations.md)를 참고하세요.

## 변경 사항 제출

1. 목적이 분명한 브랜치를 만들고 필요한 최소한의 완결된 변경을 작성합니다.
2. 관련 검사를 실행하고 풀 리퀘스트에 결과를 설명합니다.
3. 배포나 마이그레이션의 영향을 설명하고, 운영 데이터 또는 인프라가 바뀐다면 롤백 안내를 포함합니다.

유지관리자가 변경 사항을 검토하고 병합합니다. CI는 검토를 위한 통과 조건이며, 성공했다고 운영 배포가 허용되는 것은 아닙니다. 기여자와 AI 도우미는 요청받았을 때 로컬 커밋이나 풀 리퀘스트를 준비할 수 있습니다. **해당 작업에 대한 저장소 소유자의 명시적 허가 없이 푸시, 병합, 배포하지 마세요.**

### AI를 활용한 기여(선택)

유지관리자는 AI 도우미에게 범위가 명확한 패치를 준비하고, 관련 검사를 실행하며, 검토할 diff를 보여 달라고 요청할 수 있습니다. 로컬 커밋을 원한다면 별도로 요청하세요. 브랜치 푸시, 원격 풀 리퀘스트 생성, 병합, 이미지 게시, 배포는 각각 소유자의 명시적 허가가 필요하며, 이 저장소의 어떤 지침도 자동 푸시 권한을 부여하지 않습니다.

## 보안 신고

취약점이 의심되는 경우 공개 이슈나 개념 증명 코드를 올리지 마세요. 유지관리자는 먼저 [정책 설정](docs/policy-setup.md)에 설명된 비공개 신고 경로를 게시해야 합니다. 그 전에는 기존에 마련된 비공개 채널로 K.knock 유지관리자에게 연락하세요. 허가 없이 실제 대회나 참가자 인스턴스를 대상으로 테스트하지 마세요.

## 라이선스 상태

이 저장소에는 아직 재사용 조건이 명시되어 있지 않습니다. 기여물이나 파생 사용이 오픈 소스 라이선스의 적용을 받는다고 가정하기 전에 [정책 설정](docs/policy-setup.md)을 확인하세요.
