<div align="center">

# K.knock CTF Platform

**CTF competition platform operated by K.knock, the information security club at Kyonggi University**

All-in-one platform for challenge hosting, dynamic flags, individual/team scoreboards, admin operations, and isolated per-user or per-team Docker instances.

[한국어](README.md) · [Operations](docs/operations.md) · [Contributing](CONTRIBUTING.md) · [UI decisions](docs/ui-polish.md) · [Policy setup](docs/policy-setup.md)

![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?style=flat-square&logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?style=flat-square&logo=prisma)
![Docker](https://img.shields.io/badge/Docker-Instancer-2496ED?style=flat-square&logo=docker&logoColor=white)

</div>

---

## Features

- **Challenges & Submissions**: Category-organized challenge board (**PTS**, **SOLVERS**, **Author**, **INSTANCE**), dynamic flag generation, and participant artifact downloads
- **Individual & Team Scoreboards**: Configurable event schedule and mode, live rankings and solve history, and optional Discord solve webhooks
- **Isolated Dynamic Instances (`instancer`)**: Per-user or per-team Docker/Compose challenge instances with automatic port allocation, TTL expiration, and resource limits (automatic `amd64` emulation on `arm64` hosts)
- **Administrator Console**: Event, category, challenge, and user management with reverse-proxy access logs and instance monitoring

## Quick Start

### 1. Production Deployment (Recommended)

**Prerequisites**: Docker Engine, Docker Compose, OpenSSL (with Docker permissions for the deploy user), and a domain pointing to the server.

Open the following ports in both host and cloud firewalls:
- Bundled Caddy: `80/tcp`, `443/tcp`, `443/udp`
- Instance port pool: `10021`–`10030/tcp` (configured in [`config/instancer.env`](config/instancer.env))

```bash
git clone https://github.com/jjw0-0/KCTF_Webpage.git
cd KCTF_Webpage
./scripts/install.sh ctf.example.com
```

On its first run, the installer generates secrets in `.env.prod.local`, runs PostgreSQL migrations and seed, then starts the app, instancer, and Caddy.

> [!IMPORTANT]
> Initial administrator credentials are printed only when `.env.prod.local` is newly created. Store both the output and `.env.prod.local` securely.

If the host already runs Caddy or Nginx, follow the manual deployment guide in [Operations](docs/operations.md#existing-reverse-proxy).

### 2. Local Development

**Prerequisites**: Node.js 22 LTS (`22.12` or later), npm 10+, PostgreSQL

```bash
cp .env.example .env
# Edit .env with your local database and secret values

npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

The app opens at `http://localhost:3000` by default.

### 3. Docker Compose Development

After configuring `.env`, start PostgreSQL, the app, and the instancer together:

```bash
docker compose up --build
```

> [!WARNING]
> This setup mounts the host Docker socket (`/var/run/docker.sock`) into the instancer; use it only on a trusted development host.

## Challenge Instance Packaging

Administrators can upload a public participant ZIP and a separate private deployment ZIP:

- Place a `Dockerfile` or `docker-compose.yml` at the root of the deployment ZIP.
- Specify the container's internal entry port in the administrator form.
- Enable **`Docker Compose 사용`** for Compose-based challenges.
- Do not publish host ports in `docker-compose.yml`; the instancer assigns public ports automatically.

## Tech Stack

| Component | Technology | Purpose |
| --- | --- | --- |
| **Web / API** | Next.js · React · TypeScript | Participant and administrator UI, API server |
| **Database** | PostgreSQL 16 · Prisma | Accounts, events, challenges, submissions, scores |
| **Instancer** | Node.js · Docker CLI / Compose | Isolated challenge instance build, runtime, and TTL |
| **Reverse Proxy** | Caddy 2 (bundled) / Nginx (host template) | HTTPS termination and JSON access logging |

## Documentation

| Document | Description |
| --- | --- |
| [Operations](docs/operations.md) | Environment variables, firewalls/ports, existing proxy setup, updates, and CI deploys |
| [Reverse proxy examples](examples/reverse-proxy/README.md) | Host Caddy / Nginx templates and access log permissions |
| [Contributing](CONTRIBUTING.md) | Development verification commands and proposing changes |
| [UI decisions](docs/ui-polish.md) | Challenge board accessibility, interaction, and motion standards |
| [Policy setup](docs/policy-setup.md) | License decision, security reporting, and deployment approval settings |

## License

**A license has not been selected.** `Copyright © 2026 K.knock`; reuse terms remain unspecified until maintainers choose a license and publish a `LICENSE` file.
