# K.knock CTF Platform

[한국어](README.md) · [Operations](docs/operations.md) · [Contributing](CONTRIBUTING.md) · [UI decisions](docs/ui-polish.md) · [Policy setup](docs/policy-setup.md)

The CTF platform operated by **K.knock**, the information security club at Kyonggi University. It supports challenges and submissions, individual and team scoreboards, an administrator console, and isolated per-user or per-team Docker instances.

| Challenge Board | Scoreboard |
| --- | --- |
| ![Challenge Board](docs/images/challenges.png) | ![Scoreboard](docs/images/scoreboard.png) |

## Quick start

### Production

Requires Docker Engine, Docker Compose, OpenSSL, and a domain pointing to the server. Open ports 80/443 and the instance port range configured in `config/instancer.env` in your firewall.

```bash
git clone https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

On its first run, the installer generates secrets in `.env.prod.local`, runs PostgreSQL migrations and seed, then starts the app, instancer, and Caddy. It prints the initial administrator credentials only when it creates the environment file. **Store that output and `.env.prod.local` securely.** For an existing reverse proxy, follow the manual deployment steps in [Operations](docs/operations.md#existing-reverse-proxy).

After installation, complete the initial setup:

1. Sign in with the printed admin credentials and open `/admin`.
2. Review and save the event name, schedule, and mode (individual/team) in **Event settings**.
3. Create **Categories** and **Challenges** before opening registration.

### Discord solve webhook (optional)

To send solve notifications to a Discord channel, set `DISCORD_SOLVE_WEBHOOK_URL` in `.env.prod.local` (or `.env` for development) and restart the app container:

```bash
# .env.prod.local
DISCORD_SOLVE_WEBHOOK_URL=https://discord.com/api/webhooks/...
```

```bash
docker compose --env-file .env.prod.local -f docker-compose.prod.yml up -d app
```

### Local development

Requires Node.js 22 LTS (`22.12` or later), npm 10+, and PostgreSQL. Copy [`.env.example`](.env.example) to `.env`, set local values, then run:

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

The app opens at `http://localhost:3000` by default. After setting `.env`, start the Docker Compose development environment with `docker compose up --build`. This configuration mounts the Docker socket into the instancer; use it only on a trusted development host.

## Architecture

| Component | Purpose |
| --- | --- |
| Next.js · React · TypeScript | Participant and administrator UI, API |
| PostgreSQL 16 · Prisma | Accounts, events, challenges, submissions, scores |
| Docker instancer | Isolated challenge instances, port allocation, and lifecycle |
| Caddy 2 / Nginx | HTTPS termination and JSON access logs for admin |

## Challenge packaging

Challenge cards use **PTS** and **SOLVERS**; detail views use **Author** and **INSTANCE**. Administrators can upload a public participant ZIP and a separate private deployment ZIP.

- Place `Dockerfile` or `docker-compose.yml` at the deployment ZIP root and specify the container's internal entry port.
- Enable `Docker Compose 사용` in the administrator form for Compose challenges.
- Do not publish host ports in Compose; the instancer assigns public ports automatically.

## Troubleshooting

- **Cannot reach challenge instances**: Ensure the port range in `config/instancer.env` is open in both host and cloud firewalls. If using Cloudflare, set the instance hostname (`INSTANCER_PUBLIC_HOST`) to **DNS Only**, as Cloudflare's proxy does not forward custom instance ports.
- **Port 80/443 already in use**: If Caddy or Nginx is already running on the host, follow the manual deployment steps in [Operations](docs/operations.md#existing-reverse-proxy) instead of `./scripts/install.sh`.
- **Running x86_64 challenges on ARM64**: With `INSTANCER_INSTALL_AMD64_EMULATION=true` (default), QEMU emulation is registered automatically on first boot.

## Documentation

- [Operations](docs/operations.md) — environment, firewalls/ports, existing proxy setup, deploys, and checks
- [Reverse proxy examples](examples/reverse-proxy/README.md) — host Caddy / Nginx templates and access log permissions
- [Contributing](CONTRIBUTING.md) — development checks and proposing changes
- [UI decisions](docs/ui-polish.md) — challenge board accessibility, navigation, and motion
- [Policy setup](docs/policy-setup.md) — license decision, security reporting, and deployment approval settings

## License

This project is licensed under the [MIT License](LICENSE). `Copyright © 2026 K.knock`
