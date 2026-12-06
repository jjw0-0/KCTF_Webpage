# K.knock CTF Platform

[한국어](README.md) · [Operations](docs/operations.md) · [Contributing](CONTRIBUTING.md)

CTF platform built and operated by K.knock, the information security club at Kyonggi University.
Supports challenge management, individual/team scoreboards, and isolated per-participant Docker instances.

## Setup

### Production

Requires Docker Engine, Docker Compose, OpenSSL, and a domain pointed at the server.
Open ports 80/443 and the instance port range specified in `config/instancer.env` on your firewall.

```bash
git clone --recurse-submodules https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com 202312345
```

On first run, this generates secrets in `.env.prod.local`, applies DB migrations and seed data, and starts the services with Caddy.
Authentication uses Kyonggi University school accounts (`kgu`) exclusively. Pass initial administrator student IDs as the second argument (or via `ADMIN_STUDENT_IDS`, comma-separated).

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

Requires Node.js 22 LTS (22.12+), npm 10+, and PostgreSQL.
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

Authentication uses Kyonggi University school accounts (`kgu`) exclusively: users sign in with their student ID and school account password, then approved first-time users choose a nickname. A blank nickname uses the verified name; duplicates require another nickname.

Click the pencil beside the profile nickname to edit it. Save with the check icon or Enter; cancel with the cancel icon or Escape. The new nickname appears while saving; a failure restores the previous value and displays an error. Successful changes update the session, header and scoreboard.

Administrators and participants use the same school authentication and registration flow; `role` determines permissions. Initial administrators are registered via `ADMIN_STUDENT_IDS` in `.env` (`.env.prod.local` for production). **Admin → 가입 관리** manages registration dates, enablement, approval policies, applications, approval/rejection/revocation, and manually registered student IDs. Automatic approval requires a BARUN program ID and the exact `참여승인` participation status. Manual student registration exempts only the BARUN check; identity verification, registration dates and manual approval still apply.

Closing registration does not prevent approved users from signing in. Revocation also blocks competition access from existing sessions.

Both Compose configurations run `kgu-openapi/` on a dedicated network with no published host port or challenge/instancer peers. School passwords are used only during identity/BARUN requests and never persisted in the DB, logs or sessions. Only the student ID and name are retained from school profile data. See [operations](docs/operations.md#authentication-and-registration) for setup and verification.

## Challenge packaging

Public participant ZIPs and private deployment ZIPs can be uploaded separately.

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
