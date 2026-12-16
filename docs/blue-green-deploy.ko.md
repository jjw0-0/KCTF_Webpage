# 기존 프록시를 유지하는 Blue-Green 배포 예제

기본 설치는 `./scripts/install.sh <domain>`으로 앱과 함께 제공되는 Caddy를 시작한다. 호스트에 이미 Nginx나 Caddy가 있으면 `./scripts/deploy-prod.sh`로 앱만 배포한다. 이 스크립트는 프록시를 설치·시작·정지하지 않고, 설정 파일을 변경하거나 검사·reload하지 않는다.

Blue-Green은 기존 프록시를 운영자가 관리하는 서버를 위한 선택 구성이다. 스크립트는 지정한 후보 앱을 빌드하고 migration·seed와 health 확인까지 수행한다. **트래픽 전환, 이전 앱 종료, 롤백은 운영자가 직접 수행한다.** 자동 전환이나 무중단 배포를 보장하는 기능이 아니다.

## 서버별 Compose

`docker-compose.prod.yml`의 기본 `app`과 Caddy 구성은 유지한다. 기존 프록시에서 다른 포트나 Blue/Green 두 앱을 사용할 때만 예제를 복사한다. 이미 있는 서버 설정을 덮어쓰지 않는다.

```sh
cp docker-compose.server.example.yml docker-compose.server.yml
```

`deploy-prod.sh`는 이 파일이 있으면 공통 Compose에 추가로 적용한다. 예제 파일은 Git에 포함되며 실제 서버 파일은 Git과 Docker build context에서 제외한다. `ports: !override`를 지원하는 Docker Compose 2.24.4 이상이 필요하다. Blue/Green이 기본 app의 3333 포트까지 상속해 충돌하는 것을 막기 위한 설정이다.

- `app`: 일반 배포, 기본 `127.0.0.1:3333`
- `blue`: 선택 profile, `KCTF_BLUE_PORT` 기본값 3333
- `green`: 선택 profile, `KCTF_GREEN_PORT` 기본값 3334

Blue와 app의 기본 포트는 같다. 둘을 동시에 실행하려면 서버 Compose에서 서로 다른 포트를 지정한다. 기존 단일 app을 유지하면서 첫 Blue를 준비하는 경우에도 이 점을 먼저 확인한다.

```sh
dc() { docker compose --env-file .env.prod.local -f docker-compose.prod.yml -f docker-compose.server.yml "$@"; }
dc --profile blue --profile green --profile tools config --quiet
```

프록시 설정은 [examples/reverse-proxy](../examples/reverse-proxy/)를 참고해 운영자가 적용한다. 예제는 자동으로 로드되지 않는다. 기존 Nginx의 도메인·인증서·다른 사이트·upstream을 배포 스크립트가 관리하지 않는다. 외부 프록시 서버에서는 기본 설치기를 실행해 bundled Caddy를 추가 기동하지 않는다.

## 최초 준비와 DB 호환성

기존 DB의 파일 저장소 전환은 [파일 이전·복구 문서](filesystem-migration.ko.md)를 먼저 따른다. `users.avatarData` 컬럼이 남아 있으면 배포 스크립트는 데이터 유무와 관계없이 중단한다. 기존 마스터 User.id 보존과 파일 복사·검증을 일반 migration 실행으로 대신하지 않는다.

DB volume과 Compose project 이름, UPLOAD_DIR를 유지한다. 앱과 migrate의 UID/GID 1001이 공유 업로드 디렉터리에 쓸 수 있어야 한다. 두 앱은 같은 DB 스키마와 파일 잠금 규약을 지원해야 한다. 모든 migration이 실행 중인 이전 앱과 호환되는지도 배포 전에 확인한다. 호환되지 않는 변경은 writer를 중지한 점검 절차로 적용한다.

Blue/Green 후보를 만들기 전에 공통 서비스를 준비한다. 다음 명령도 운영자가 필요할 때 직접 실행하며, 프록시에는 영향을 주지 않는다.

```sh
git submodule update --init --recursive
docker build -t kctf/instance-gateway:1 services/instancer/gateway
dc build instancer kgu-auth
dc up -d --no-build --wait --wait-timeout 120 postgres instancer kgu-auth
```

## 후보 준비와 수동 전환

현재 Blue가 트래픽을 처리한다면 Green을 준비한다. 이미지 태그는 배포마다 고유하게 지정하고 이전 앱의 이미지 태그를 보관한다.

```sh
KCTF_GREEN_IMAGE=kctf-app:release-20261216-green ./scripts/deploy-prod.sh green
```

후보 경로는 공통 instancer·학교 인증 서비스를 재생성하지 않는다. 후보 이미지와 migrate 빌드 → DB 준비 → 최초 이전 필요 여부 확인 → migration·seed → 후보 실행·health 확인 순서다. DB 준비는 60초, 컨테이너 준비 확인은 300초로 제한한다. 후보 실패 시 오류를 반환하며 기존 앱이나 프록시를 정지·변경하지 않는다.

후보가 정상이어도 트래픽은 자동으로 바뀌지 않는다. 운영자가 다음 순서로 진행한다.

1. 후보 포트에서 로그인·아바타·첨부파일·설명 이미지·배포 ZIP을 확인한다.
2. 기존 프록시의 대상 주소를 후보의 loopback 포트로 직접 변경한다. 해당 서버의 설정 검사·적용 절차를 따른다.
3. 공개 도메인을 통한 실제 요청이 정상인지 확인한다.
4. 기존 요청이 끝날 시간을 확보한 뒤 이전 앱을 직접 정지한다. 이전 이미지와 설정 기록은 보관한다.

```sh
# 운영자가 전환과 공개 도메인 확인을 마친 뒤 실행한다.
dc --profile blue stop --timeout 30 blue
```

다음 Blue 배포는 `KCTF_BLUE_IMAGE=<고유 태그> ./scripts/deploy-prod.sh blue`로 준비한다. 매번 현재 비활성 색상을 운영자가 선택한다. 스크립트는 활성 색상을 추측하거나 이전 앱을 자동 정지하지 않는다.

## 수동 롤백

이전 이미지 태그와 현재 환경변수로 이전 앱을 다시 준비하고 health를 확인한다. `up`은 설정이 바뀌었으면 컨테이너를 재생성하므로 폐기한 인증 정보를 저장된 옛 컨테이너에서 되살리지 않는다.

```sh
KCTF_BLUE_IMAGE=kctf-app:previous-blue dc --profile blue up -d --no-build --no-deps --wait --wait-timeout 300 blue
```

이전 앱이 정상인 것을 확인한 뒤 운영자가 프록시 대상을 되돌리고 공개 요청을 확인한다. 그다음 실패한 색상을 정지한다. `deploy-prod.sh --rollback` 같은 프록시 자동 제어 명령은 제공하지 않는다.

최초 파일 저장소 Contract 이전의 앱은 이미지 교체만으로 복귀할 수 없다. 같은 시점에 백업한 DB와 파일을 함께 복원한다. 긴 다운로드·SSE는 컨테이너 종료 시 끊길 수 있으므로 종료 유예와 재연결 정책도 해당 서버에서 정한다.

## 일반 배포와 CI/CD

인자 없는 `./scripts/deploy-prod.sh`는 기존처럼 `app`과 공통 서비스들을 빌드·배포하고 health 준비를 기다린다. Caddy는 기본 설치기가 시작하며, 앱 업데이트 스크립트에서는 Caddy도 제어하지 않는다.

`scripts/ci-deploy.sh`는 깨끗한 checkout과 요청한 Master 리비전 확인 → DB 백업 → checkout → 기본 app 배포를 수행한다. workflow의 트리거나 검증 작업은 변경하지 않는다. 수동 Blue-Green 전환은 이 workflow에 자동 연결하지 않는다.

실제 운영 서버의 프록시 전환이나 DB 이전은 이 변경에서 실행하지 않았다.
