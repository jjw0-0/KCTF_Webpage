#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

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

compose='docker compose --env-file .env.prod.local -f docker-compose.prod.yml'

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

run_step 'Submodules' git submodule update --init --recursive

# Both image builds must succeed before any database change or service restart.
run_step 'Gateway image' docker build --pull -t kctf/instance-gateway:1 services/instancer/gateway &
gateway_pid=$!
if run_step 'Service images' $compose --profile tools build app instancer kgu-auth migrate; then
  wait "$gateway_pid"
else
  build_status=$?
  wait "$gateway_pid" || :
  exit "$build_status"
fi

run_step 'Migrations and seed' $compose --profile tools run --rm migrate sh -c 'npx prisma migrate deploy && npx prisma db seed'
run_step 'Services' $compose up -d --no-build postgres instancer kgu-auth app
