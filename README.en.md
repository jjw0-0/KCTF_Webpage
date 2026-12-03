# K.knock CTF Platform

[한국어](README.md) · [Operations](docs/operations.md) · [Contributing](CONTRIBUTING.md)

CTF platform built and operated by K.knock, the information security club at Kyonggi University.
Supports challenge management, individual/team scoreboards, and isolated per-participant Docker instances.

## Setup

### Production

Requires Docker Engine, Docker Compose, OpenSSL, and a domain pointed at the server.
Open ports 80/443 and the instance port range specified in `config/instancer.env` on your firewall.

```bash
git clone https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

On first run, this generates secrets in `.env.prod.local`, applies DB migrations and seed data, and starts the services with Caddy.
The initial admin credentials are printed only once when `.env.prod.local` is created—save them somewhere safe.

After installation, complete the initial setup in order:

1. Sign in at `/admin` with the printed admin account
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
Copy `.env.example` to `.env`, configure your DB settings, and run:

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

The default address is `http://localhost:3000`.
To run the instancer as well, set the instancer address in `.env` and run `docker compose up --build`.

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
