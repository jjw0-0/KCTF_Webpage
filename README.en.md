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
./scripts/install.sh ctf.example.com
```

On first run, this generates secrets in `.env.prod.local`, applies DB migrations and seed data, and starts the services with Caddy.
School authentication (`kgu`) is the default. Set `MASTER_USERNAME` and `MASTER_PASSWORD` in `.env.prod.local` to enable an independent master account. Master login is disabled when not configured.

After installation, complete the initial setup in order:

1. Sign in with the configured master account or an existing `ADMIN` account at `/login`, then open `/admin`
2. Configure the event name, schedule, and mode (individual/team)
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
Copy `.env.example` to `.env`, configure your DB settings, and run. Set `AUTH_PROVIDER=local` explicitly for email/password development; default school authentication uses the Compose stack below.

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

The default address is `http://localhost:3000`.
To run the instancer as well, set the instancer address in `.env` and run `docker compose up --build`.

## Authentication and registration

Set `AUTH_PROVIDER=local|kgu` in `.env` (`.env.prod.local` for production) and restart the app. When unset, `kgu` is the default: users sign in with their student ID and school account password, then approved first-time users choose a nickname. A blank nickname uses the verified name; duplicates require another nickname. Email/password registration and login are available only with explicit `AUTH_PROVIDER=local`.

Click the pencil beside the profile nickname to edit it. Save with the check icon or Enter; cancel with the cancel icon or Escape. The new nickname appears while saving; a failure restores the previous value and displays an error. Successful changes update the session, header and scoreboard.

Ordinary administrators and participants use the same authentication and registration flow; `role` determines permissions. Existing accounts and roles are preserved, but existing local administrators cannot sign in with email/password in KGU mode. Enter the master username/password in the same login form; the server recognizes it automatically. **Admin → 가입 관리** manages registration dates, enablement, approval policies, applications, approval/rejection/revocation, and manually registered student IDs. Automatic approval is available only in school mode and requires a BARUN program ID and the exact `참여승인` participation status. Manual student registration exempts only the BARUN check; identity verification, registration dates and manual approval still apply.

Closing registration does not prevent approved users from signing in. Revocation also blocks competition access from existing sessions. Switching providers preserves accounts, competitions and solves. After switching from KGU automatic approval to local mode, select and save none/manual approval before accepting new registrations.

Both Compose configurations run `kgu-openapi/` on a dedicated network with no published host port or challenge/instancer peers. School passwords are used only during identity/BARUN requests and never persisted in the DB, logs or sessions. Only the student ID and name are retained from school profile data. See [operations](docs/operations.md#authentication-and-registration) for setup and verification.

### Master account

Fill in both values in `.env` (`.env.prod.local` in production). Use a generated password of 12–256 characters and a login ID of 1–254 characters; email addresses are supported. Leading and trailing whitespace is removed from the login ID.

```dotenv
MASTER_USERNAME=master
MASTER_PASSWORD=
```

Restart the app, then enter the master username/password in the shared form at `/login`. There is no separate page or login mode selector. With Compose, recreate the container using `docker compose up -d app`; in production use `docker compose --env-file .env.prod.local -f docker-compose.prod.yml up -d app`. Login is enabled only when both values and the authentication secret are valid. The first successful login creates one dedicated DB `ADMIN` account, independent of school authentication, registration dates and approval. Master passwords are never forwarded to the school API. Login follows the same destination as ordinary accounts; open `/admin` for administration.

Choose an initial username that is not an existing nickname. Collisions reject login without promoting that account. Later changes to the login username preserve the same DB account and display nickname; edit the display nickname from the profile. Changing or removing either credential and restarting the app invalidates previous master sessions. The admin UI cannot delete or demote the master account. The password is never persisted in the DB, logs or browser session response. Keep real environment files out of Git.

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
