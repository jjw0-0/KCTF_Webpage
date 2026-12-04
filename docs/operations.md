# Operations

This guide reflects the current scripts in `scripts/` and `docker-compose.prod.yml`. Run commands from the repository root on the intended host.

## First install

Point a domain at the host, install Docker Engine, Docker Compose, and OpenSSL (with the deploy user allowed to run Docker), and make ports `80/tcp`, `443/tcp`, and `443/udp` available for bundled Caddy. Then run:

```bash
./scripts/install.sh ctf.example.com
```

The installer creates `.env.prod.local` with owner-only permissions if absent, builds the images, runs Prisma migrations and seed, starts PostgreSQL, instancer and app, then starts Caddy. New environment files use `AUTH_PROVIDER=kgu` and leave `MASTER_USERNAME`/`MASTER_PASSWORD` blank. Fill in both values to enable master login as described in the [README](../README.en.md#master-account), then recreate the app container. The first successful master login creates a dedicated administrator; the installer and seed do not promote existing accounts. On later runs the installer reuses the existing file; check its permissions yourself if it was created manually. Back up `.env.prod.local`; losing its secrets can invalidate sessions and affect instance access.

The seed creates the initial `KCTF 2026` event and default categories only when that event does not exist. Confirm its schedule and competition mode in the administrator UI before opening registration or challenges.

On `arm64` hosts, `INSTANCER_INSTALL_AMD64_EMULATION=true` (the default) registers QEMU `amd64` emulation via `tonistiigi/binfmt` on first startup so x86_64 challenge images can run; this requires Docker Hub access on initial boot. On `x86_64` (`amd64`) hosts, this step is skipped automatically.

## Configuration and network

Use [`.env.example`](../.env.example) as a reference. Production reads `.env.prod.local`; keep it out of version control. The key values are:

| Setting | Purpose |
| --- | --- |
| `DOMAIN` | Public application hostname |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Database credentials |
| `NEXTAUTH_SECRET` | Session signing secret |
| `DYNAMIC_FLAG_SECRET` | Per-owner dynamic flag secret |
| `KCTF_INSTANCER_TOKEN` | App to instancer credential |
| `INSTANCER_PUBLIC_HOST` | Public hostname for instances |
| `DISCORD_SOLVE_WEBHOOK_URL` | Optional solve notification webhook |
| `KCTF_HOST_PORT` | Loopback port for the app, default `3333` |
| `KCTF_ACCESS_LOG_DIR` | Host directory mounted read-only to `/var/log/kctf` in the app container, default `./data/logs` |
| `INSTANCER_INSTALL_AMD64_EMULATION` | Register `amd64` binfmt emulation on `arm64` hosts, default `true` |

Instance ports are configured in [`config/instancer.env`](../config/instancer.env), currently `10021`–`10030`. Open the same range in the host and provider firewalls. [Cloudflare's default proxy ports](https://developers.cloudflare.com/fundamentals/reference/network-ports/) do not include this range; use DNS Only for the instance hostname unless a separately configured service handles it. Keep the instancer service and Docker socket access restricted to the host.

For instance challenges, the deployment ZIP must contain a root `Dockerfile` or `docker-compose.yml`. The instancer assigns the public port, so do not publish one in Compose. Its validation rejects privileged mode, Docker socket and device access, host namespaces, added capabilities, absolute host mounts, and external networks or volumes. CPU, memory, PID, and capability limits apply at runtime. Review private bundles before uploading them to production.

## Existing reverse proxy

To use a host-managed proxy, create `.env.prod.local` yourself before running the deploy script. Set `DOMAIN`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `NEXTAUTH_SECRET`, `DYNAMIC_FLAG_SECRET`, `KCTF_INSTANCER_TOKEN`, and `INSTANCER_PUBLIC_HOST` to production values. Authentication defaults to `kgu`; set `AUTH_PROVIDER=local` explicitly for email/password accounts. The former `ADMIN_EMAIL`, `ADMIN_USERNAME`, and `ADMIN_INITIAL_PASSWORD` settings are no longer used. Generate distinct secrets with `openssl rand -hex 32`, restrict the file to the deploy user (`chmod 600 .env.prod.local`), and keep a secure copy. Do not copy the development passwords from `.env.example`. Then run:

```bash
./scripts/deploy-prod.sh
```

The app binds to `127.0.0.1:${KCTF_HOST_PORT:-3333}`. Configure either [host Caddy](../examples/reverse-proxy/Caddyfile) or [host Nginx](../examples/reverse-proxy/nginx.conf) to forward to it. The files under `examples/` are templates and are not loaded automatically. Replace domain and certificate paths, test the proxy configuration, then reload it. For access logs, create `/var/log/kctf`, grant write access to the selected proxy and read/traverse access (`chmod 755 /var/log/kctf`, log file `0644`) so the app container's `nextjs` user (UID 1001) can read `access.jsonl`, and set `KCTF_ACCESS_LOG_DIR=/var/log/kctf` in `.env.prod.local`; see the [proxy examples](../examples/reverse-proxy/README.md). This path does not start bundled Caddy; keep the host proxy's lifecycle separate.

## Updating and checking production

Review changes and database migrations, take a current PostgreSQL backup, then run `./scripts/deploy-prod.sh` on the approved revision. That script builds the app, instancer and migration image; runs `prisma migrate deploy` and `prisma db seed`; and starts PostgreSQL, instancer and app. It does **not** create or update the bundled Caddy container. Check the service state and health endpoint afterward:

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:3333/api/health
```

If `KCTF_HOST_PORT` differs, use that port in the check. Keep a database backup from before migrations: reverting application code alone may not reverse a schema migration. Production data lives in Docker volumes, while instance state uses `/var/lib/kctf-instancer`; account for both in host recovery planning.

## Reviewed production deployment

The manually dispatched [Deploy production workflow](../.github/workflows/deploy.yml) first verifies that the exact `Master` revision already has a successful push CI run; it does not repeat the full suite and therefore avoids duplicate Actions usage. GitHub pauses the SSH job for approval only when required reviewers are configured for the `production` environment. After CI evidence and any configured environment protections pass, the SSH step checks that the dispatch came from `Master`. It then requires the host's fetched `Master` tip to match the triggering commit, and the host checkout must be clean. The remote script saves a private PostgreSQL custom-format dump under the deploy user's `~/kctf-backups` (or `KCTF_BACKUP_DIR` if set on the host) before checking out that commit, running `deploy-prod.sh`, and probing the app's published loopback port. It prints the previous revision and backup path for recovery. A failed backup stops deployment. A failed migration or health check leaves the backup available for an operator to assess and recover; no automatic database rollback occurs.

Before using the workflow for a production deployment, provision a dedicated deploy user with access to the repository checkout and Docker, and configure its `origin` to fetch the same repository. Complete the first install and verify `.env.prod.local` and the database are present. In GitHub **Settings → Environments → production**, configure required reviewers, prevent self-review if desired, and restrict deployment branches to `Master`. Add these **environment secrets**:

| Secret | Value |
| --- | --- |
| `DEPLOY_HOST` | Hostname or IP address of the production SSH server |
| `DEPLOY_USER` | Dedicated SSH deploy user |
| `DEPLOY_SSH_KEY` | Private SSH key authorized for that user |
| `DEPLOY_KNOWN_HOSTS` | Verified SSH host key entry for `DEPLOY_HOST` |
| `DEPLOY_PATH` | Absolute path to the host checkout; use letters, digits, `_`, `.`, `/`, or `-` |

Verify the host key out of band before adding `DEPLOY_KNOWN_HOSTS`; do not disable SSH host key checks. Protect the deploy key and restrict who can dispatch workflows. **The environment name alone does not enforce approval.** Review the exact SHA, migrations, backup capacity, and maintenance window before approving a run. Once the workflow file is available in GitHub, it can be dispatched; the host credentials are needed for deployment to succeed, and required reviewers must be configured separately to make approval mandatory. Adding the workflow file does not itself deploy anything.

The separate [Release images workflow](../.github/workflows/release.yml) requires successful push CI for the exact `Master` revision and publishes SHA-tagged multi-platform (`linux/amd64`, `linux/arm64`) web and instancer images to GHCR. Multi-platform publishing runs only on manual dispatch and can take longer than a single-architecture build. It does not deploy those images to the host; the host deployment builds from the approved checkout with the existing script. Its `release` environment also requires [explicit reviewer configuration](policy-setup.md) to act as an approval gate. Do not treat green CI or an AI-authored commit as deployment permission.

## Authentication and registration

Initialize the pinned school API submodule with `git submodule update --init --recursive`. The development and production Compose files build `kgu-auth` from this submodule; `deploy-prod.sh` initializes it and builds/starts the service as well. No changes to the submodule source are required. Apply the included Prisma migration before starting the updated app. The migration adds admission settings/applications, manually registered student IDs and short-lived hashed tickets. Existing accounts have no application and retain their existing access; existing account IDs, password hashes and competition records are preserved.

Set `AUTH_PROVIDER=local` or `AUTH_PROVIDER=kgu`, then recreate the app (`docker compose up -d app`, adding the production env/file arguments for production). Compose always sets `KGU_API_URL=http://kgu-auth:8000`. For a web server running outside Docker, `KGU_API_URL` must point to a privately reachable school API; do not publish it as a public/challenge endpoint. The checked-in Compose configuration intentionally does not expose it to the host. Use the full Compose stack for school integration tests.

The dedicated `kctf-auth` bridge connects only the app and school API. It permits outbound school HTTPS requests, so it is not marked `internal: true`; it has no published ports, and neither instancer nor challenge networks join it. The school container runs without capabilities as a non-root user with a read-only root filesystem, a temporary `/tmp`, no Docker socket, and no access logging. Do not attach challenge services, proxies or public ports to this network.

In **가입 관리**, configure registration dates (blank means no limit), enablement, none/manual/automatic approval and the BARUN program ID. Dates entered in the UI use the operator device's local timezone and are stored as timestamps. Automatic admission accepts only `{ applied: true, status: "참여승인" }`; unknown, pending, rejected or completed states never grant automatic access. An unavailable upstream fails closed. Manually registered IDs bypass only BARUN, not student authentication, dates or manual approval. Removing an ID does not revoke an already approved account; use **승인 취소** for that. Revocation blocks sessions immediately and attempts to stop active instances; an instance cleanup warning requires an operator to inspect/stop the remote instance.

School passwords remain in request memory only. The app discards phone/department and other school profile fields, stores student ID/name, and hands first-time users an HttpOnly, SameSite, ten-minute onboarding cookie. Login tickets are stored hashed and consumed once. Rejected/revoked requests cannot self-approve by logging in again. Approval and policy are checked again when the nickname is submitted, including during concurrent administrator changes. No real school credentials are needed for automated tests.

Authentication defaults to `kgu` when `AUTH_PROVIDER` is unset in either the app or Compose. Ordinary administrators and participants use the same registration and login flow, including approval checks; `role` distinguishes permissions. KGU accounts have no local password or invented email address. All accounts, including the optional master, use the shared form at `/login`; query parameters do not select another authentication mode. The server recognizes the configured master identity before school validation and never forwards its password to the school API, even when incorrect. Master login is independent of school availability and admission policy. Set `MASTER_USERNAME` and a generated 12–256-character `MASTER_PASSWORD`, then recreate the app container. Invalid or incomplete settings disable master login. Credential changes/removal invalidate previous master sessions after restart. The dedicated master DB account is retained, cannot be deleted/demoted through the admin API, and is never merged with an existing username/email. See the [master account setup](../README.en.md#master-account) for username rules and collision handling.

Switching providers preserves existing accounts, roles, password hashes and competition data without deleting or merging identities. Existing local accounts, including administrators, cannot use email/password in KGU mode; they can still authenticate when `AUTH_PROVIDER=local` is explicitly selected. This change does not migrate or assign school identities. When moving a stored AUTO policy to local authentication, existing users keep access while new registration stays blocked until an operator saves NONE or MANUAL in 가입 관리.

Edit the nickname with the pencil beside it on the profile. The input receives focus automatically; check/Enter saves, cancel/Escape discards changes. Saving updates the displayed name immediately. Failed saves restore the previous name and show an error; successful saves refresh the session/header and invalidate the scoreboard cache through the existing nickname API. First-time school nickname setup remains, with guidance pointing users to the profile for later changes.

Run the browser suites against the isolated test DB described in CONTRIBUTING:

```sh
npm run test:auth
AUTH_TEST_PROVIDER=kgu npm run test:auth
```

On PowerShell, set `$env:AUTH_TEST_PROVIDER='kgu'` before the second command. The test configuration starts a localhost-only contract fixture for the existing school API plus the web server on port 3101. It never uses `.env`'s database or real school endpoints. Screenshots are saved under `output/playwright/`. CI runs both modes after the existing browser suite.

## Instance confirmation

In the participant challenge dialog, `Instance 종료` and `이 문제로 교체` can discard work inside the active challenge VM. Both actions require an action-specific confirmation before the API request is sent. Cancelling the dialog preserves the current Instance and does not call the mutation endpoint.
