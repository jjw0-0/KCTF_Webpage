#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

domain=${1:-}
admin_student_ids=${2:-${ADMIN_STUDENT_IDS:-}}
if [ -z "$domain" ] || ! printf '%s' "$domain" | grep -Eq '^[A-Za-z0-9.-]+$'; then
  printf 'Usage: %s ctf.example.com [admin_student_ids]\n' "$0" >&2
  exit 1
fi
if [ -n "$admin_student_ids" ] && ! printf '%s' "$admin_student_ids" | grep -Eq '^[0-9, ]+$'; then
  printf 'ADMIN_STUDENT_IDS must be comma-separated student IDs.\n' >&2
  exit 1
fi

command -v docker >/dev/null 2>&1 || { printf 'Docker is required.\n' >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { printf 'Docker Compose is required.\n' >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { printf 'OpenSSL is required.\n' >&2; exit 1; }

env_file=.env.prod.local
if [ ! -e "$env_file" ]; then
  umask 077
  postgres_password=$(openssl rand -hex 24)
  nextauth_secret=$(openssl rand -hex 48)
  instancer_token=$(openssl rand -hex 32)
  dynamic_flag_secret=$(openssl rand -hex 32)

  printf '%s\n' \
    "DOMAIN=$domain" \
    'MASTER_USERNAME=' \
    'MASTER_PASSWORD=' \
    "ADMIN_STUDENT_IDS=$admin_student_ids" \
    'POSTGRES_USER=kctf' \
    "POSTGRES_PASSWORD=$postgres_password" \
    'POSTGRES_DB=kctf' \
    "NEXTAUTH_SECRET=$nextauth_secret" \
    "KCTF_INSTANCER_TOKEN=$instancer_token" \
    "DYNAMIC_FLAG_SECRET=$dynamic_flag_secret" \
    'DISCORD_SOLVE_WEBHOOK_URL=' \
    "INSTANCER_PUBLIC_HOST=$domain" \
    'INSTANCER_TTL_MS=3600000' \
    'INSTANCER_ENV_FILE=./config/instancer.env' \
    'INSTANCER_MAX_MEMORY_MB=1024' \
    'INSTANCER_MAX_CPU=2' \
    'INSTANCER_MAX_PIDS=256' \
    'MAX_AVATAR_MB=10' \
    'MAX_CHALLENGE_FILE_MB=100' \
    'MAX_DEPLOYMENT_FILE_MB=500' \
    'MAX_MEDIA_FILE_MB=10' \
    'UPLOAD_DIR=./uploads' \
    'KCTF_BLUE_PORT=3333' \
    'KCTF_GREEN_PORT=3334' \
    'KCTF_HOST_PORT=3333' > "$env_file"
fi

umask 022
mkdir -p data/logs
chmod 755 data data/logs
touch data/logs/access.jsonl
chmod 644 data/logs/access.jsonl

if [ ! -f docker-compose.server.yml ]; then
  cp docker-compose.server.example.yml docker-compose.server.yml
fi
mkdir -p uploads
printf '\nProduction configuration prepared for https://%s\n' "$domain"
printf 'Follow docs/filesystem-migration.ko.md to prepare the shared upload directory, Nginx, and initial schema.\n'
printf 'Then run ./scripts/deploy-prod.sh; later rollback uses --rollback.\n'
printf 'Generated secrets are stored in %s with owner-only permissions.\n' "$env_file"
