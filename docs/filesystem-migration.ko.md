# 파일 저장소 이전 및 복구

최초 전환은 기존 DB 바이너리의 파일 복사와 검증이 필요하다. 일반 `prisma migrate deploy`만으로 데이터가 이전되지 않는다. 앱과 모든 writer를 멈추고 같은 시점의 DB·파일을 백업한 뒤 Expand → 복사 → 검증 → Contract 순서로 진행한다. 실제 운영 이전은 아직 실행하지 않았다. PostgreSQL volume과 Compose project 이름을 유지한다.

## 구성과 사전 준비

- 공통 설정: `docker-compose.prod.yml`
- 업로드 호스트 경로: `.env.prod.local`의 `UPLOAD_DIR`. 상대 경로는 프로젝트 루트 기준이다. 앱과 migrate가 같은 경로를 `/app/uploads`로 마운트한다.
- 파일 쓰기 UID/GID: 앱과 마이그레이션 모두 `1001:1001`이다. 호스트 경로를 해당 UID/GID가 쓸 수 있도록 준비한다.
- `MAX_AVATAR_MB=10`, `MAX_CHALLENGE_FILE_MB=100`, `MAX_DEPLOYMENT_FILE_MB=500`, `MAX_MEDIA_FILE_MB=10`. 양의 정수 MB이며 빈 값은 기본값이다. 변경값은 컨테이너를 재생성할 때 적용된다.
- PostgreSQL에 직접 접속한다. session advisory lock을 사용하므로 transaction pooling을 사이에 두지 않는다.
- 일회성 스크립트는 로컬 `local/migrate-legacy-files.once.mts`다. Git에 추가하거나 `.gitignore`에 등록하지 않는다. 운영 서버에는 별도 복사한다. 이 파일은 Docker 이미지에도 포함되지 않는다.

아래 명령은 root 권한 셸에서 실행한다. 먼저 새 코드를 서버에 준비하되 아직 새 앱을 시작하지 않는다.

```sh
cd /srv/kctf  # 실제 프로젝트 경로로 변경
# .env.prod.local에 실제 업로드 경로와 용량 설정을 반영한다.

# 실제 호스트 업로드 경로와 일치시킨다. .env.prod.local에도 같은 값을 설정한다.
export UPLOAD_DIR=/srv/kctf/uploads
install -d -o 1001 -g 1001 -m 750 "$UPLOAD_DIR"

dc() {
  if [ -f docker-compose.server.yml ]; then
    docker compose --env-file .env.prod.local -f docker-compose.prod.yml -f docker-compose.server.yml "$@"
  else
    docker compose --env-file .env.prod.local -f docker-compose.prod.yml "$@"
  fi
}
stop_writers() {
  if [ -f docker-compose.server.yml ]; then
    dc --profile legacy --profile blue --profile green stop --timeout 30 app blue green
  else
    dc stop --timeout 30 app
  fi
}
dc --profile tools config --quiet
docker inspect kctf-db --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}'
```

출력된 기존 DB volume을 기록하고 유지한다. `docker compose down -v`는 사용하지 않는다. 업로드 디렉터리는 static 웹 루트로 공개하지 않는다.

## 데이터가 전혀 없는 새 서버

기존 운영 DB가 있으면 이 절을 건너뛰고 아래 백업·이전 절차를 따른다. 완전히 빈 DB는 최초 CREATE부터 전체 migration을 적용할 수 있다. 기존 DB에 파일 복사 없이 Contract까지 적용하는 절차와 혼동하지 않는다.

```sh
dc up -d --no-build --wait --wait-timeout 60 postgres
# public 테이블 수가 0인 새 DB인지 확인한다.
table_count=$(dc exec -T postgres sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<'SQL'
SELECT count(*) FROM pg_tables WHERE schemaname='public';
SQL
)
[ "$table_count" = 0 ] || { echo '기존 DB에는 빈 DB 초기화를 적용하지 않습니다.' >&2; exit 1; }
dc --profile tools build migrate
dc --profile tools run --rm --no-deps migrate npx prisma migrate deploy
dc --profile tools run --rm --no-deps migrate npx prisma db seed
```

새 DB에는 기존 바이너리 이전이 필요 없다. 사용하는 배포 구성의 최초 시작 절차를 진행한다.

## 최초 이전: 중지와 백업

```sh
backup_dir=/var/backups/kctf/$(date -u +%Y%m%dT%H%M%SZ)
install -d -m 700 "$backup_dir"
git rev-parse HEAD > "$backup_dir/revision.txt"
docker inspect kctf-platform --format '{{.Image}}' > "$backup_dir/legacy-image.txt"
cp .env.prod.local "$backup_dir/env.prod.local"
if [ -f docker-compose.server.yml ]; then cp docker-compose.server.yml "$backup_dir/server.yml"; fi
# 기존 Nginx site/upstream 설정도 이 디렉터리에 복사한다.

# 점검 페이지/접근 차단을 적용한 뒤 모든 writer와 진행 중 SSE·다운로드를 종료한다.
stop_writers
dc exec -T postgres sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup_dir/database.dump"
test -s "$backup_dir/database.dump"
tar -C "$UPLOAD_DIR" -cpf "$backup_dir/uploads.tar" .
sha256sum "$backup_dir/database.dump" "$backup_dir/uploads.tar" > "$backup_dir/SHA256SUMS"
```

기존 컨테이너 이름이 다르면 `docker inspect` 대상을 현재 app 컨테이너로 바꾼다. backup은 앱을 정지한 같은 시점의 DB와 파일을 한 쌍으로 보관한다. 이미지 prune은 하지 않는다.

## Expand, 파일 복사, 검증, Contract

마스터 인증 PR의 `master_user_identity`가 먼저 User.loginId를 추가하고 기존 environment master의 `kctf-env-master` User.id를 보존한다. 파일 저장소 Expand는 avatarFileId와 파일 테이블·참조만 추가한다. 이전 AdminAccount가 master를 나타내는 경우 실제 User.id를 먼저 조회한다.

```sh
dc exec -T postgres sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT u.id,u.username,u.role,a."loginId"
FROM users u LEFT JOIN admin_accounts a ON a."userId"=u.id
WHERE u.id='kctf-env-master' OR a.id IS NOT NULL;
SQL
dc --profile tools build migrate
# 아래 master migration이 이미 적용되어 있으면 상태를 확인하고 이 두 명령은 생략한다.
dc --profile tools run --rm --no-deps migrate npx prisma db execute --file prisma/migrations/20261215120000_master_user_identity/migration.sql
dc --profile tools run --rm --no-deps migrate npx prisma migrate resolve --applied 20261215120000_master_user_identity
dc --profile tools run --rm --no-deps migrate npx prisma db execute --file prisma/migrations/20261215130000_filesystem_expand/migration.sql
dc --profile tools run --rm --no-deps migrate npx prisma migrate resolve --applied 20261215130000_filesystem_expand
```

Expand가 이미 적용되었다면 DDL을 다시 실행하지 않는다. `prisma migrate status`로 적용 여부를 확인한다. 명령 중단이 DDL 도중 발생했다면 DB 백업으로 돌아가거나, 해당 SQL의 완료 여부를 확인한 뒤 `resolve`한다.

이전 `migrate deploy` 실행에서 Contract가 차단되어 실패 이력이 남았다면, `migrate status`로 해당 상태를 확인한 후 다음 명령으로 재시도 가능 상태로 돌린다. 두 migration은 SQL 트랜잭션으로 감싸므로 실패한 Contract의 DDL은 롤백된다.

```sh
dc --profile tools run --rm --no-deps migrate npx prisma migrate status
# 실패 이력이 있는 경우에만 실행한다.
dc --profile tools run --rm --no-deps migrate npx prisma migrate resolve --rolled-back 20261215140000_filesystem_contract
```

스크립트를 프로젝트의 `local/`에 복사한다. 기존 master의 ID를 명시하는 방법이 가장 확실하다. 새 서버처럼 기존 master가 전혀 없는 경우에만 빈 값을 허용한다. 여러 후보를 임의 병합하지 않는다.

```sh
export MIGRATION_MASTER_USER_ID='위 조회 결과의 기존 master User.id'
dc --profile tools run --rm --no-deps \
  -v "$PWD/local:/app/local:ro" \
  -e CONFIRM_OFFLINE_MIGRATION=yes -e MIGRATION_MASTER_USER_ID \
  migrate npx tsx local/migrate-legacy-files.once.mts

# 재실행 시 기존 참조를 해시/크기/소유권으로 검증하며 중복 StoredFile을 만들지 않는다.
dc --profile tools run --rm --no-deps \
  -v "$PWD/local:/app/local:ro" \
  -e CONFIRM_OFFLINE_MIGRATION=yes -e MIGRATION_MASTER_USER_ID \
  migrate npx tsx local/migrate-legacy-files.once.mts --verify-only
```

파일 바이너리는 64KiB 단위로 DB에서 읽는다. avatar는 본인에게, 문제 첨부·배포는 master에게 귀속한다. 물리 blob은 BLAKE3로 중복 제거한다. 모든 원본과 새 메타데이터 및 물리 파일을 검사한 후 성공 메시지를 출력한다. 실패하면 원본 컬럼을 남기므로 원인을 수정하고 재실행한다. 부분적으로 게시된 고아 파일은 앱 시작 시 exclusive 저장소 검사에서 정리된다.

두 실행이 모두 성공한 뒤에만 다음 명령을 실행한다.

```sh
dc --profile tools run --rm --no-deps migrate npx prisma migrate deploy
dc --profile tools run --rm --no-deps migrate npx prisma db seed
dc exec -T postgres sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT purpose,count(*) FROM stored_files GROUP BY purpose;
SELECT count(*),sum(size) FROM file_blobs;
SELECT id,username,role FROM users WHERE "loginId"='__master__';
SQL
```

Contract는 새 참조가 없는 바이너리 데이터가 남으면 실패한다. 이 단계에서만 AdminAccount와 기존 바이너리·파일 메타데이터 컬럼을 제거한다. master의 환경변수 비밀번호나 credential version은 DB에 저장하지 않는다. 운영자가 설정한 `MASTER_USERNAME`과 `MASTER_PASSWORD`는 앱 컨테이너에만 전달한다.

## 일회성 스크립트 사용 후 정리

`local/migrate-legacy-files.once.mts`는 이 커밋에 포함되지 않은 로컬 파일이다. 운영 서버의 같은 `local/` 경로에 별도로 복사하고, 위 복사 실행과 `--verify-only`를 모두 성공시킨 뒤 Contract를 적용한다. Contract로 원본 컬럼을 없앤 다음에는 이 스크립트를 다시 실행하지 않는다. 실패하면 원본과 스크립트를 남겨 재실행한다.

Contract·seed와 실제 로그인·아바타·첨부·설명 이미지·배포 ZIP 확인까지 끝난 뒤 checkout에서 스크립트를 치운다. CI 배포는 미추적 파일도 거부하므로 파일을 남겨 두면 이후 자동 배포가 막힌다. `.gitignore`에 추가하지 않는다.

```sh
# 위 백업 단계에서 만든 backup_dir를 같은 셸에서 사용한다.
# 재실행/복구 가능 기간에는 checkout 밖에 보관한다.
mv local/migrate-legacy-files.once.mts "$backup_dir/migrate-legacy-files.once.mts"
```

DB·파일 백업의 보존 기간을 마치고 이전을 다시 실행할 필요가 없어진 뒤 보관한 스크립트도 삭제한다. DB dump와 uploads 백업은 별도 보존 정책에 따른다.

```sh
# 실제 이전과 서비스 확인이 끝난 서버에서만 실행한다.
rm -- "$backup_dir/migrate-legacy-files.once.mts"
```

이 명령은 운영자가 이전을 완료한 뒤 실행하는 정리 절차이며 현재 로컬 스크립트는 삭제하지 않는다.

## 최초 이전 실패 시 백업으로 복원

앱과 모든 writer가 정지한 상태에서, 위에서 만든 실제 backup 디렉터리를 지정한다. 아래 명령은 현재 DB의 public 스키마를 교체한다.

```sh
backup_dir=/var/backups/kctf/실제-백업시각
sha256sum -c "$backup_dir/SHA256SUMS"
stop_writers
dc exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"'
dc exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$backup_dir/database.dump"

# 실패 시점의 파일은 분석/재시도를 위해 이동해 보존한다.
mv "$UPLOAD_DIR" "${UPLOAD_DIR}.failed-$(date -u +%Y%m%dT%H%M%SZ)"
install -d -o 1001 -g 1001 -m 750 "$UPLOAD_DIR"
tar -C "$UPLOAD_DIR" -xpf "$backup_dir/uploads.tar"
export KCTF_APP_IMAGE=$(cat "$backup_dir/legacy-image.txt")
if [ -f docker-compose.server.yml ]; then
  dc --profile legacy up -d --no-build --no-deps app
else
  dc up -d --no-build --no-deps app
fi
curl --fail http://127.0.0.1:3333/api/health
# 백업한 Nginx site/upstream을 복원한 뒤 검사/reload하고 점검 모드를 해제한다.
nginx -t
nginx -s reload
```

이전 앱이 사용하는 호스트 포트가 3333과 다르면 해당 값을 사용한다. DB 복구와 파일 복구를 서로 다른 백업 시점에서 섞지 않는다. 이전 소스 리비전도 보관한 revision으로 되돌릴 수 있지만, 재검토 없이 새 migration을 다시 실행하지 않는다.

## Next.js 16.4 다운로드 호환

이 버전의 App Route `sendResponse`는 Content-Length를 제거한다. 실제 다운로드는 `src/pages/api/`의 Node 응답으로 전송하고, 동일한 인증 및 엔티티 참조 검사와 Range 처리기를 재사용한다. 기존 API URL은 유지한다. Pages Router 의존성 번들은 NextAuth의 ESM import가 Node에서 올바르게 해석되도록 활성화한다. 기존 미일치 경로 로그와 404 화면은 fallback rewrite 뒤에 두어 다운로드 API를 가로채지 않게 한다.

업로드 경로는 Next.js proxy matcher에서 제외한다. 이 버전의 proxy는 본문을 메모리에 복제하며 기본 10MB에서 잘라낸다. 제한을 500MB로 올려 버퍼링하는 대신 각 업로드 API가 직접 인증·가입 승인·Origin을 확인하고 스트리밍 수신한다.

## 로컬 검증 결과

실제 운영 서버에는 접속하거나 배포하지 않았다. 별도의 테스트 코드를 추가하지 않고 로컬 HTTP/Chrome E2E와 분리된 PostgreSQL에서 확인했다.

- Next.js 16.4.6 / Node.js 24 Alpine 프로덕션 이미지 빌드 및 네이티브 BLAKE3 로딩
- 실제 GET·HEAD의 Content-Length, 206·416, suffix/open range, If-Range, Unicode 파일명
- 일반 첨부파일 허용과 배포 ZIP 제한, 실제 1MB 설정의 경계/+1byte 거부
- 환경변수 변경 시 master cookie 무효화, master 실패의 학교 인증 미전달, 모의 학교 로그인
- 계정 삭제 시 개인 파일 참조 제거와 문제 배포 파일의 master 귀속 유지
- 구 스키마/바이너리의 실제 이전, 기존 master User.id 유지, 논리 파일 3개/blob 2개 중복 제거, 재실행 검증, 미이전 데이터가 있으면 Contract 차단
- 타입 검사·린트·셸 구문·Compose 구성 검사. 린트는 기존 ScoreHistoryChart 이미지 경고 2개만 남는다.

로컬 Docker에는 BuildKit이 없어 캐시 마운트만 제거한 임시 Dockerfile로 같은 Node 24 프로덕션 빌드를 검증했다. 제품 Dockerfile의 BuildKit 캐시 설정은 유지한다. 운영 Nginx 트래픽 전환과 실제 운영 데이터 이전은 위 절차에 따라 별도로 수행한다.

추가 복구 검증에서는 실제 제품 처리기의 물리 삭제 실패 시 메타데이터 유지와 재시작 후 고아·임시 파일 정리를 확인했다. 물리 unlink 뒤 DB 커밋 실패로 남은 미참조 blob에 같은 파일을 재업로드하면, staged bytes로 물리 파일을 복원한 뒤 참조를 연결한다. 이 경계도 실제 HTTP로 확인했다. PostgreSQL session lock 연결이 유실되면 프로세스를 종료해 잠금 없이 파일 IO를 계속하지 않는다.

기본 nextjs UID 1001의 컨테이너에서 잘못된 master 권한은 Fatal Error와 종료 코드 1로 중단되고, 정상 권한으로 복원하면 readiness가 200이 되는 것도 확인했다.

## 이후 앱 배포

기본 Caddy 설치와 기존 프록시 사용 방식은 [운영 가이드](operations.ko.md)를 따른다. 기존 프록시에서 두 앱을 수동으로 교대할 때에는 [Blue-Green 예제](blue-green-deploy.ko.md)를 참고한다. 배포 스크립트는 프록시 설정·프로세스를 제어하지 않는다.
