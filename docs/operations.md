# Operations

For the first filesystem transition, follow the [migration and recovery procedure](filesystem-migration.ko.md). Ordinary migrate deploy does not copy legacy DB binaries.

This guide reflects the current scripts in `scripts/` and `docker-compose.prod.yml`. Run commands from the repository root on the intended host.

## First install

Point a domain at the host, install Docker Engine, Docker Compose, and OpenSSL (with the deploy user allowed to run Docker), and make ports `80/tcp`, `443/tcp`, and `443/udp` available for bundled Caddy. Then run:

```bash
./scripts/install.sh ctf.example.com 202312345
```

The installer creates `.env.prod.local` with owner-only permissions if absent, builds the images, runs Prisma migrations and seed, starts PostgreSQL, instancer and app, then starts Caddy. Student IDs passed as the second argument (or via `ADMIN_STUDENT_IDS`, comma-separated) are registered as initial administrators. On later runs the installer reuses the existing file; check its permissions yourself if it was created manually. Back up `.env.prod.local`; losing its secrets can invalidate sessions and affect instance access.

The initial seed does not auto-create a default CTF; creating the first season in the administrator UI automatically activates it. Confirm the schedule and competition mode in the administrator UI before opening registration or challenges.

On `arm64` hosts, `INSTANCER_INSTALL_AMD64_EMULATION=true` (the default) registers QEMU `amd64` emulation via `tonistiigi/binfmt` on first startup so x86_64 challenge images can run; this requires Docker Hub access on initial boot. On `x86_64` (`amd64`) hosts, this step is skipped automatically.

## Configuration and network

Use [`.env.example`](../.env.example) as a reference. Production reads `.env.prod.local`; keep it out of version control. The key values are:

| Setting | Purpose |
| --- | --- |
| `DOMAIN` | Public application hostname |
| `ADMIN_STUDENT_IDS` | Comma-separated initial administrator student IDs |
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

To use a host-managed proxy, create `.env.prod.local` yourself before running the deploy script. Set `DOMAIN`, `ADMIN_STUDENT_IDS`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `NEXTAUTH_SECRET`, `DYNAMIC_FLAG_SECRET`, `KCTF_INSTANCER_TOKEN`, and `INSTANCER_PUBLIC_HOST` to production values. The former `ADMIN_EMAIL`, `ADMIN_USERNAME`, and `ADMIN_INITIAL_PASSWORD` settings are no longer used. Generate distinct secrets with `openssl rand -hex 32`, restrict the file to the deploy user (`chmod 600 .env.prod.local`), and keep a secure copy. Do not copy the development passwords from `.env.example`. Then run:

```bash
./scripts/deploy-prod.sh
```

`deploy-prod.sh` never edits, tests, reloads, starts or stops your proxy. It optionally loads `docker-compose.server.yml`; copy the [server example](../docker-compose.server.example.yml) only when needed. For manual Blue-Green preparation, see the [deployment guide](blue-green-deploy.ko.md).

The app binds to `127.0.0.1:${KCTF_HOST_PORT:-3333}`. Configure either [host Caddy](../examples/reverse-proxy/Caddyfile) or [host Nginx](../examples/reverse-proxy/nginx.conf) to forward to it. The files under `examples/` are templates and are not loaded automatically. Replace domain and certificate paths, test the proxy configuration, then reload it. For access logs, create `/var/log/kctf`, grant write access to the selected proxy and read/traverse access (`chmod 755 /var/log/kctf`, log file `0644`) so the app container's `nextjs` user (UID 1001) can read `access.jsonl`, and set `KCTF_ACCESS_LOG_DIR=/var/log/kctf` in `.env.prod.local`; see the [proxy examples](../examples/reverse-proxy/README.md). This path does not start bundled Caddy; keep the host proxy's lifecycle separate.

## Updating and checking production

Categories use one `name` for the homepage, challenge filters/cards and administrator logs. The abbreviation field and controls have been removed. Apply the included migration removing the old `shortName` column before starting the updated app; existing category names and challenge relations are preserved. The deploy script applies this migration automatically. Restoring an older application revision also requires accounting for this column change.

Categories retain independent UUIDs for filtering and challenge relations. URLs use the administrator's optional `내부 값` (`internalValue`) when set, otherwise the UUID: `/challenges?category=web-security` or `/challenges?category=<UUID>`. Names never generate addresses automatically. UUID and legacy URLs redirect to the currently configured address.

The internal-value edit field always starts blank. Missing, empty or whitespace-only input preserves the existing setting; new categories with no setting use their UUID. Only nonblank input changes the value. The API accepts 1–64 lowercase ASCII letters, digits, hyphens and underscores, starting and ending with a letter or digit. It rejects `all`, UUID-shaped values, duplicate assignments and collisions with another category's legacy address. A database unique index also prevents concurrent duplicate assignments within a season. Changing this value never changes the category UUID or challenge relations.

The included ID migration preserves challenge relations through the existing `ON UPDATE CASCADE` foreign key. Older name-based addresses remain in a compatibility-only `legacySlug`; new user-created categories receive no legacy slug. A separate migration adds the optional `internalValue` column, leaving existing categories unset.

Cold builds still download dependencies. npm and uv downloads use architecture-specific BuildKit cache mounts, excluded from runtime images. Prisma generation reruns only when its packages or schema change; documentation changes do not invalidate web compilation. npm's automatic audit request is omitted from image builds; CI runs separate security checks.

Next.js uses at most four build workers by default, with fewer on smaller hosts. Set `KCTF_BUILD_WORKERS=2` in `.env.prod.local` on memory-constrained servers. Korean fonts retain the original files, weights and Unicode ranges under `public/fonts/`, so compilation no longer needs Google Fonts access. Content-hashed font filenames support long-lived browser caching.

The school API builds through `services/kgu-auth/Dockerfile` without modifying its upstream submodule. Only locked production dependencies and the installed package enter the runtime image; uv, download caches and development dependencies stay in build stages. Optional verification: `docker build -f services/kgu-auth/Dockerfile --target test -t kctf-auth-test .`, then `docker run --rm --network none kctf-auth-test`. The pinned upstream tests contain outdated module names and response copy; those literals are adapted inside the test image only, retaining production source and all status, session and parser assertions.

The migration image uses the Dockerfile's `migrate` target and the separate lockfile in `services/migrate/`. It contains Prisma, the generated client, migrations and seed dependencies; it does not build Next.js or include web build output and npm's download cache. When updating Prisma or the seed's dependencies, update the migration manifest and lockfile too, keeping Prisma CLI and client versions aligned.

The Docker build retains Next.js compiler caches at `/app/.next/cache` in a BuildKit cache mount. Later builds on the same builder reuse the cache after source changes; no extra deploy flags are needed. Caches are separated by target architecture and shared access is locked during compilation. The first build starts with an empty cache, and removing the builder cache makes a later build cold again. The mount is not included in the final image. Host `.next/` output, including caches, is excluded from Git and the Docker build context.

Review changes and database migrations, take a current PostgreSQL backup, then run `./scripts/deploy-prod.sh` on the approved revision. It builds the app, instancer, school API, migration and gateway images concurrently. After all builds succeed, it waits for PostgreSQL and checks the legacy-file migration guard. One container then runs `prisma migrate deploy` followed by `prisma db seed`, and instancer, school API and app start. Compose waits up to 300 seconds for service health. Each stage prints its elapsed time in `[deploy]` logs; build or migration failures prevent service startup. It does **not** create or update the bundled Caddy container. Check the service state and health endpoint afterward:

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:3333/api/health
```

If `KCTF_HOST_PORT` differs, use that port in the check. Keep a database backup from before migrations: reverting application code alone may not reverse a schema migration. Production data lives in Docker volumes, while instance state uses `/var/lib/kctf-instancer`; account for both in host recovery planning.

## Reviewed production deployment

The manually dispatched [Deploy production workflow](../.github/workflows/deploy.yml) first verifies that the exact `Master` revision already has a successful push CI run; it does not repeat the full suite and therefore avoids duplicate Actions usage. GitHub pauses the SSH job for approval only when required reviewers are configured for the `production` environment. After CI evidence and any configured environment protections pass, the SSH step checks that the dispatch came from `Master`. It then requires the host's fetched `Master` tip to match the triggering commit, and the host checkout must be clean. The remote script saves a private PostgreSQL custom-format dump under the deploy user's `~/kctf-backups` (or `KCTF_BACKUP_DIR` if set on the host) before checking out that commit, running `deploy-prod.sh`, and waiting for app health through Compose. It prints the previous revision and backup path for recovery. A failed backup stops deployment. A failed migration or health check leaves the backup available for an operator to assess and recover; no automatic database rollback occurs.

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

Compose always sets `KGU_API_URL=http://kgu-auth:8000`. For a web server running outside Docker, `KGU_API_URL` must point to a privately reachable school API; do not publish it as a public/challenge endpoint. The checked-in Compose configuration intentionally does not expose it to the host. Use the full Compose stack for school integration tests.

The dedicated `kctf-auth` bridge connects only the app and school API. It permits outbound school HTTPS requests, so it is not marked `internal: true`; it has no published ports, and neither instancer nor challenge networks join it. The school container runs without capabilities as a non-root user with a read-only root filesystem, a temporary `/tmp`, no Docker socket, and no access logging. Do not attach challenge services, proxies or public ports to this network.

In **가입 관리**, configure registration dates, enablement, none/manual/automatic approval and the BARUN program ID. Dates use the operator device's local timezone and are stored as timestamps. Automatic admission accepts only `{ applied: true, status: "참여승인" }`. Missing, pending, rejected and completed applications do not grant automatic access. Revocation blocks existing sessions and attempts to stop active instances; inspect remote instances if cleanup reports a warning.

School passwords remain in request memory only. The app stores student ID/name and creates the user and nickname on first approval. There is no separate nickname onboarding step. Login tickets are stored hashed, expire after ten minutes and are consumed once. Rejected/revoked requests cannot self-approve by logging in again. Automated tests use a school API fixture.

NextAuth manages the shared session. Participants use school authentication. School administrators in `ADMIN_STUDENT_IDS` still authenticate with the school and bypass registration dates and approval requirements. Existing `AdminAccount` credentials and the configured master use the same `/login` form. Set `MASTER_USERNAME` and a 12–256-character `MASTER_PASSWORD`, then recreate the app container to enable the master. It is independent of student registration, school availability and admission policy, and its password is never forwarded to the school. First login creates a dedicated administrator. Nickname collisions fail without promoting existing accounts. Credential changes/removal invalidate previous master sessions after restart. The administrator API blocks master deletion/demotion. See [master setup](../README.en.md#master-account).

Edit the profile nickname with the pencil. Enter saves and Escape cancels. The editor remains open with controls disabled while saving. A failure preserves the draft and shows an error. Success refreshes the session/header and invalidates the scoreboard cache.

Run the browser suites against the isolated test DB described in CONTRIBUTING:

```sh
npm run test:auth
```

The test configuration starts a localhost-only contract fixture for the existing school API plus the web server on port 3101. It never uses `.env`'s database or real school endpoints. Screenshots are saved under `output/playwright/`.

## Instance confirmation

In the participant challenge dialog, `Instance 종료` and `이 문제로 교체` can discard work inside the active challenge VM. Both actions require an action-specific confirmation before the API request is sent. Cancelling the dialog preserves the current Instance and does not call the mutation endpoint.
