#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

service=${1:-app}
case "$service" in app|blue|green) ;; *) echo "Usage: $0 [app|blue|green]" >&2; exit 1;; esac

env_file=.env.prod.local
if [ ! -f "$env_file" ]; then
  printf '%s is missing. Run ./scripts/install.sh <domain> on a new server.\n' "$env_file" >&2
  exit 1
fi
command -v openssl >/dev/null 2>&1 || { printf 'OpenSSL is required.\n' >&2; exit 1; }
umask 077
if ! grep -Eq '^KCTF_INSTANCER_TOKEN=.+$' "$env_file"; then
  printf '\nKCTF_INSTANCER_TOKEN=%s\n' "$(openssl rand -hex 32)" >> "$env_file"
fi
if ! grep -Eq '^DYNAMIC_FLAG_SECRET=.+$' "$env_file"; then
  printf 'DYNAMIC_FLAG_SECRET=%s\n' "$(openssl rand -hex 32)" >> "$env_file"
fi
if ! grep -Eq '^DISCORD_SOLVE_WEBHOOK_URL=' "$env_file"; then
  printf 'DISCORD_SOLVE_WEBHOOK_URL=\n' >> "$env_file"
fi

compose() {
  if [ -f docker-compose.server.yml ]; then
    docker compose --env-file .env.prod.local -f docker-compose.prod.yml -f docker-compose.server.yml "$@"
  else
    docker compose --env-file .env.prod.local -f docker-compose.prod.yml "$@"
  fi
}
if [ "$service" != app ] && [ ! -f docker-compose.server.yml ]; then
  echo 'Copy and configure docker-compose.server.example.yml before preparing a color.' >&2
  exit 1
fi

run_step() {
  step_label=$1
  shift
  step_started=$(date +%s)
  printf '\n[deploy] %s started\n' "$step_label"
  if "$@"; then
    printf '[deploy] %s completed in %ss\n' "$step_label" "$(($(date +%s) - step_started))"
  else
    step_status=$?
    printf '[deploy] %s failed after %ss (exit %s)\n' "$step_label" "$(($(date +%s) - step_started))" "$step_status" >&2
    return "$step_status"
  fi
}

if [ "$service" = app ]; then
  run_step 'Submodules' git submodule update --init --recursive
  # Both image builds must succeed before any database change or service restart.
  run_step 'Gateway image' docker build --pull -t kctf/instance-gateway:1 services/instancer/gateway &
  gateway_pid=$!
  if run_step 'Service images' compose --profile tools build app instancer kgu-auth migrate; then
    wait "$gateway_pid"
  else
    build_status=$?
    wait "$gateway_pid" || :
    exit "$build_status"
  fi
else
  # A candidate uses the already prepared common services. The operator owns routing.
  run_step 'Candidate images' compose --profile "$service" --profile tools build "$service" migrate
fi

run_step 'Database readiness' compose up -d --no-build --wait --wait-timeout 60 postgres
legacy_columns=$(compose exec -T postgres sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -v ON_ERROR_STOP=1' <<'SQL'
SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='avatarData';
SQL
)
if [ "$legacy_columns" != 0 ]; then
  echo 'Initial filesystem migration requires docs/filesystem-migration.ko.md; application services were not changed.' >&2
  exit 1
fi
run_step 'Migrations and seed' compose --profile tools run --rm --no-deps migrate sh -c 'npx prisma migrate deploy && npx prisma db seed'
if [ "$service" = app ]; then
  run_step 'Services' compose up -d --no-build --wait --wait-timeout 300 postgres instancer kgu-auth app
else
  run_step 'Candidate readiness' compose --profile "$service" up -d --no-build --no-deps --wait --wait-timeout 300 "$service"
  printf 'Candidate %s is healthy. Routing and previous-instance shutdown remain manual.\n' "$service"
fi
