# K.knock CTF Platform

[한국어](README.md) · [Operations](docs/operations.md) · [Contributing](CONTRIBUTING.md) · [Filesystem migration](docs/filesystem-migration.ko.md)

CTF platform built and operated by K.knock, the information security club at Kyonggi University.
Supports challenge management, individual/team scoreboards, and isolated per-participant Docker instances.

## Setup

### Production

Requires Docker Engine, Docker Compose, OpenSSL, and a domain pointed at the server. Bundled Caddy is the default proxy; Nginx is optional for hosts that already use it.
Open ports 80/443 and the instance port range specified in `config/instancer.env` on your firewall.

```bash
git clone --recurse-submodules https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com 202312345
```

Legacy DB files do not migrate automatically. Before the first transition, follow the [filesystem migration guide](docs/filesystem-migration.ko.md): stop writers, back up DB and files together, Expand, copy and verify once, then Contract. Ordinary installation or deployment commands do not replace this procedure.
For an existing host proxy, use `./scripts/deploy-prod.sh` to deploy the app without modifying or reloading the proxy. Optional server ports and manual Blue-Green preparation are described in the [deployment examples](docs/blue-green-deploy.ko.md).

Participants use Kyonggi University school accounts. Pass initial administrator student IDs as the second argument (or via `ADMIN_STUDENT_IDS`, comma-separated). For fixed credentials independent of student IDs, configure the [master account](#master-account).

After installation, complete the initial setup in order:

1. Sign in with a school account listed in `ADMIN_STUDENT_IDS`, then open `/admin`
2. Configure the event name, schedule, and mode (individual/team) — the first created season activates automatically
3. Add categories and challenges

If Caddy or Nginx is already running on the host, follow the manual deployment steps in [Operations](docs/operations.md#existing-reverse-proxy).

### Discord solve notifications (optional)

To receive solve notifications on Discord, add the webhook URL to `.env.prod.local` (or `.env` for local development) and restart the app.

```bash
DISCORD_SOLVE_WEBHOOK_URL=https://discord.com/api/webhooks/...
```

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml up -d app
```

### Local development

Requires Node.js 24 LTS, npm 11+, and PostgreSQL. `.nvmrc` also selects Node.js 24.
Copy `.env.example` to `.env`, configure your DB settings and `ADMIN_STUDENT_IDS`, and run. School authentication uses the Compose stack below.

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

The default address is `http://localhost:3000`.
To run the instancer as well, set the instancer address in `.env` and run `docker compose up --build`.

## Authentication and registration

Participants sign in with their Kyonggi University school accounts. On first approval, the app creates a nickname from the verified name and adds a suffix for duplicate names. Email registration and local email login are no longer supported. NextAuth manages sessions for school and administrator logins.

Click the pencil beside the profile nickname to edit it. Save with the check icon or Enter; cancel with the cancel icon or Escape. The editor stays open and its controls are disabled while saving. A failed save keeps the draft and displays an error. Successful changes update the session, header and scoreboard.

Configure school administrators with `ADMIN_STUDENT_IDS` in `.env` or `.env.prod.local` for production. They still authenticate with the school; registration dates and approval requirements are waived. The independent environment master uses the same login form; legacy `AdminAccount` authentication has been removed. **Admin → 가입 관리** manages registration dates, enablement, approval policies, and approval/rejection/revocation. Automatic approval requires a BARUN program ID and the exact `참여승인` status.

Closing registration does not prevent approved users from signing in. Revocation also blocks competition access from existing sessions.

Both Compose configurations run `kgu-openapi/` on a dedicated network with no published host port or challenge/instancer peers. School passwords are used only during identity/BARUN requests and never persisted in the DB, logs or sessions. Only the student ID and name are retained from school profile data. See [operations](docs/operations.md#authentication-and-registration) for setup and verification.

### Master account

Fill in both values in `.env` (`.env.prod.local` in production). Use a generated password of 12–256 characters and a login ID of 1–254 characters; email addresses are supported. Leading and trailing whitespace is removed from the login ID.

```dotenv
MASTER_USERNAME=master
MASTER_PASSWORD=
```

Bootstrap creates a User with `loginId=__master__`, nickname `관리자`, and ADMIN role, preserving an existing master. Actual credentials remain in environment variables. Enter them in the shared `/login` form; a matching master ID never falls through to school authentication after a password failure.

Restart the app to apply environment changes. Changing or removing either credential invalidates prior master sessions. The nickname remains editable, while deletion and demotion are blocked. Preserve the existing master User.id as part of the filesystem migration.

## Challenge visibility

In **Admin → 문제 관리**, select **숨기기** (hide) or **공개하기** (publish) to apply the change immediately. New challenges default to public. To prepare a challenge in advance, switch to **숨김** (hidden) in the editor before saving. The category must also be public for participants to see the challenge.

Hidden challenges disappear from the board, archive, and individual and team solve lists. Participants cannot download attachments, submit answers, or start new instances for them. Existing points and solves remain intact, and running instances stay active. A prerequisite solved before it was hidden still counts toward unlocking later challenges.

## Challenge packaging

Public File accepts arbitrary file formats and downloads as an application/octet-stream attachment. Private deployment files remain ZIP-only. Default limits are 100MB and 500MB, configurable through environment variables.

- Place `Dockerfile` or `docker-compose.yml` at the root of the deployment ZIP
- Specify the container's internal port in the admin UI
- Check `Docker Compose 사용` for Compose-based challenges
- Do not bind host ports in Compose; the instancer assigns external ports automatically

## Notes & troubleshooting

- If instances are unreachable, verify that the port range in `config/instancer.env` is open in your host and cloud firewalls.
  If you use Cloudflare, set the instance domain (`INSTANCER_PUBLIC_HOST`) to DNS Only.
- If ports 80/443 are already in use, follow [Operations](docs/operations.md#existing-reverse-proxy) instead of `install.sh`.
- On ARM64 servers, `INSTANCER_INSTALL_AMD64_EMULATION=true` (default) automatically registers QEMU emulation for running x86_64 challenge images.

## Stack

Next.js · TypeScript · PostgreSQL 16 · Prisma · Docker · Caddy

## License

[MIT](LICENSE) © 2026 K.knock
