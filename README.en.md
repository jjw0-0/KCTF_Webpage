# K.knock CTF Platform

[한국어](README.md) · [Operations](docs/operations.md) · [Contributing](CONTRIBUTING.md) · [UI decisions](docs/ui-polish.md) · [Policy setup](docs/policy-setup.md)

The CTF platform operated by **K.knock**, the information security club at Kyonggi University. It supports challenges and submissions, individual and team scoreboards, an administrator console, and isolated per-user or per-team Docker instances.

## Quick start

### Production

Requires Docker Engine, Docker Compose, OpenSSL, and a domain pointing to the server. Open ports 80/443 and the instance port range configured in `config/instancer.env` in your firewall.

```bash
git clone https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

On its first run, the installer generates secrets in `.env.prod.local`, runs PostgreSQL migrations and seed, then starts the app, instancer, and Caddy. It prints the initial administrator credentials only when it creates the environment file. **Store that output and `.env.prod.local` securely.** For an existing reverse proxy, follow the manual deployment steps in [Operations](docs/operations.md#existing-reverse-proxy).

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

## Documentation

- [Operations](docs/operations.md) — environment, firewalls/ports, existing proxy setup, deploys, and checks
- [Reverse proxy examples](examples/reverse-proxy/README.md) — host Caddy / Nginx templates and access log permissions
- [Contributing](CONTRIBUTING.md) — development checks and proposing changes
- [UI decisions](docs/ui-polish.md) — challenge board accessibility, navigation, and motion
- [Policy setup](docs/policy-setup.md) — license decision, security reporting, and deployment approval settings

## License

This project is licensed under the [MIT License](LICENSE). `Copyright © 2026 K.knock`
