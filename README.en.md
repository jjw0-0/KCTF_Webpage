# K.knock CTF Platform

[한국어](README.md) · [Operations](docs/operations.md) · [Contributing](CONTRIBUTING.md)

CTF platform built and operated by K.knock, the information security club at Kyonggi University. Handles challenges, individual/team scoreboards, and isolated per-user/team Docker instances.

## Setup

### Production

Needs Docker Engine, Docker Compose, OpenSSL, and a domain pointed at the host. Open ports 80/443 and the instance port range in `config/instancer.env` on your firewall.

```bash
git clone https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

On first run, this creates `.env.prod.local` with generated secrets, runs Prisma migrations and seed, and starts the app, instancer, and Caddy. The initial admin password is printed once when `.env.prod.local` is created—save it somewhere safe.

After startup:

1. Sign in at `/admin` with the printed credentials
2. Set the event name, schedule, and mode (individual/team)
3. Add categories and challenges

If you already run Caddy or Nginx on the host, use the manual steps in [Operations](docs/operations.md#existing-reverse-proxy).

### Discord solve webhook (optional)

Set `DISCORD_SOLVE_WEBHOOK_URL` in `.env.prod.local` (or `.env` in dev) and restart the app:

```bash
DISCORD_SOLVE_WEBHOOK_URL=https://discord.com/api/webhooks/...
```

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml up -d app
```

### Local development

Needs Node.js 22 LTS (22.12+), npm 10+, and PostgreSQL. Copy `.env.example` to `.env`, adjust local values, and run:

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

Runs at `http://localhost:3000`. To include the instancer locally, run `docker compose up --build` (mounts `/var/run/docker.sock`, so only use on a trusted machine).

## Challenge packaging

Public participant ZIPs and private deployment ZIPs are uploaded separately.

- Put `Dockerfile` or `docker-compose.yml` at the root of the deployment ZIP
- Set the container's internal port in the admin UI
- Check `Docker Compose 사용` for Compose-based challenges
- Don't publish host ports in Compose; the instancer assigns them automatically

## Notes & troubleshooting

- If instances aren't reachable, check that the port range in `config/instancer.env` is open in your host and cloud firewalls. On Cloudflare, keep `INSTANCER_PUBLIC_HOST` set to DNS Only.
- If port 80/443 is already taken, skip `install.sh` and follow [Operations](docs/operations.md#existing-reverse-proxy).
- On ARM64 hosts, `INSTANCER_INSTALL_AMD64_EMULATION=true` (default) registers QEMU emulation automatically so x86_64 challenge images work out of the box.

## Stack

Next.js · TypeScript · PostgreSQL 16 · Prisma · Docker · Caddy

## License

[MIT](LICENSE) © 2026 K.knock
