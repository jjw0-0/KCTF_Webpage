# Blue-Green 배포와 롤백

CI에서 선택한 리비전과 백업을 확인한 다음, CD 단계에서 비활성 앱을 빌드·실행·검사하고 Nginx 트래픽을 전환한다. `.github/workflows`의 트리거나 검증 작업은 변경하지 않는다. 실제 운영 서버 전환은 아직 실행하지 않았다.

파일 저장소의 최초 DB 전환은 자동화하지 않는다. 기존 `avatarData` 컬럼이 있으면 배포 스크립트가 중단되므로 먼저 [파일 저장소 이전·복구](filesystem-migration.ko.md)를 끝낸다. 기존 바이너리 컬럼이 비어 있어도 같은 절차를 적용한다.

## 공통 구성과 서버 설정

- `docker-compose.prod.yml`: 공통 앱·DB·의존 서비스·migrate 설정
- `docker-compose.server.example.yml`: Blue/Green 이미지와 서버별 포트 예제
- `docker-compose.server.yml`: 서버에 복사해 수정하며 Git과 Docker context에서 제외
- `.env.prod.local`: 실제 환경변수. `KCTF_BLUE_PORT=3333`, `KCTF_GREEN_PORT=3334`, `KCTF_NGINX_UPSTREAM=/etc/nginx/kctf-upstream.conf` 기본값을 서버에 맞춘다.
- Blue·Green·migrate는 같은 PostgreSQL과 UPLOAD_DIR를 공유한다. DB volume과 Compose project 이름은 유지한다.

root 권한 셸에서 실제 프로젝트 경로·도메인·인증서 경로를 사용한다. 이미 만든 서버 설정을 덮어쓰지 않는다.

```sh
cd /srv/kctf
# 최초 한 번만 복사한 뒤 서버별 포트를 설정한다.
cp docker-compose.server.example.yml docker-compose.server.yml
dc() { docker compose --env-file .env.prod.local -f docker-compose.prod.yml -f docker-compose.server.yml "$@"; }
dc --profile blue --profile green --profile tools config --quiet
```

## Nginx와 최초 Blue-Green 시작

```sh
install -m 644 examples/reverse-proxy/kctf-upstream.conf /etc/nginx/kctf-upstream.conf
# 기존 site를 examples/reverse-proxy/nginx.conf에 맞춰 수정한다.
# 도메인/인증서 경로를 실제 값으로 바꾸고 upstream include가 중복되지 않게 한다.
# nginx.conf MAIN 문맥에 worker_shutdown_timeout 30s; 를 설정한다.
nginx -t
nginx -s reload

# 최초 한 번 공통 의존 서비스를 준비한다. 이후 앱 배포에서 이 서비스들을 재생성하지 않는다.
git submodule update --init --recursive
docker build -t kctf/instance-gateway:1 services/instancer/gateway
dc build instancer kgu-auth
dc up -d --no-build --wait --wait-timeout 120 postgres instancer kgu-auth
./scripts/deploy-prod.sh
```

Nginx의 `proxy_request_buffering off`, `proxy_buffering off`와 유한 worker 종료 시간을 유지한다. 예제의 `client_max_body_size 1024m`는 기본 업로드 상한을 수용한다. 용량 환경변수를 더 크게 올릴 때에는 최대 multipart 요청 크기도 수용하도록 Nginx 제한을 같이 조정한다.

배포 스크립트는 활성 upstream의 `# kctf-active:` 마커로 색상을 확인한다. 비활성 이미지 빌드 → migration → 비활성 컨테이너 실행 → health 확인 → `nginx -t`와 reload → 이전 색상 정지 순서다. Health가 실패하거나 Nginx 설정 검사가 실패하면 기존 트래픽을 유지한다. `/api/health`는 bootstrap과 전체 파일 검사 완료, DB 연결 성공 이후에만 200이다.

자동 배포는 기존 `avatarData` 컬럼이 있으면 데이터 유무와 관계없이 중단한다. 데이터가 비어 있어도 최초 Contract를 실행 중인 구버전 앱에 적용하지 않도록 하는 검사다. 위 점검 절차로 최초 이전을 끝낸 뒤에만 일반 Blue-Green 배포를 사용한다.

첫 전환 직후 운영자가 로그인·프로필 이미지·문제 첨부파일·설명 이미지·배포 ZIP을 확인한 뒤 점검 모드를 해제한다.

## 이후 배포와 일반 롤백

```sh
./scripts/deploy-prod.sh
# 이전 컨테이너를 재시작하고 health 확인 후 트래픽을 되돌린다.
./scripts/deploy-prod.sh --rollback
```

이전 컨테이너와 이미지가 유지되며 `.deploy/images.env`에 색상별 release 태그가 보관된다. 정지 시 30초 뒤 남은 SSE·다운로드 연결을 종료한다. 클라이언트는 SSE 재연결이나 Range 재요청으로 새 서버에 접근한다. `If-Range`가 변경된 파일을 가리키면 전체 응답을 받는다.

롤백에서도 현재 `.env.prod.local`을 적용한다. 설정이 같으면 기존 정지 컨테이너를 재시작하고, 인증 환경변수 등이 달라졌으면 보관한 이전 이미지와 현재 설정으로 컨테이너를 재생성한다. 이전 master 비밀번호나 삭제한 환경변수를 되살리지 않기 위한 동작이다.

동시 실행될 두 버전은 같은 스키마와 파일 잠금 규약을 지원해야 한다. **최초 파일 이전 전의 구버전 앱은 Contract 이후 DB에서 실행할 수 없다.** 그 경우 아래 백업 복원 절차를 사용한다.

## CI/CD 연결과 운영 영향

`scripts/ci-deploy.sh`는 깨끗한 checkout·요청한 Master 리비전 확인 → DB 백업 → checkout → `deploy-prod.sh` 호출을 담당한다. 별도의 단일 app health 확인은 제거하고 실제 후보 색상을 아는 `deploy-prod.sh`가 검사한다. 일회성 이전 스크립트는 실행 완료 후 checkout 밖으로 치워야 한다.

호스트에는 Nginx·curl·flock이 필요하며 두 loopback 포트를 사용한다. 최초 설치기는 설정과 비밀값만 준비하고 Caddy/앱을 즉시 시작하지 않는다. 공통 의존 서비스는 최초 한 번 준비하며 일반 앱 배포에서 재생성하지 않는다.

health는 최대 60회 확인하고 각 curl은 3초, 시도 간 대기는 2초다. PostgreSQL 준비는 60초로 제한한다. 후보 실패 시 기존 트래픽을 유지한다. 이전 앱 종료 유예 30초는 이번 구현에서 선택한 값이며 긴 다운로드·SSE는 종료될 수 있어 재연결이 필요하다. Nginx의 worker 종료 유예도 예제대로 적용한다.

롤백은 호환 가능한 DB 스키마와 저장소 잠금 규약을 쓰는 두 버전 사이에서만 수행한다. 최초 Contract 전의 구버전으로 돌아가려면 [DB·파일 백업 복원](filesystem-migration.ko.md#최초-이전-실패-시-백업으로-복원)을 사용한다. `.deploy/` 상태와 이전 이미지·컨테이너를 임의로 지우지 않는다.
