# Reverse proxy examples

These files are examples for hosts that already run a reverse proxy. They are
not loaded by Docker Compose.

Bundled Caddy remains the default installed by `scripts/install.sh`. On a host
with an existing proxy, use `scripts/deploy-prod.sh` to deploy application
services only. That script never modifies, validates or reloads proxy settings,
and never starts or stops a proxy. The optional server Compose settings and
manual Blue-Green procedure are documented in
[the deployment guide](../../docs/blue-green-deploy.ko.md).

- `Caddyfile`: proxies a host-installed Caddy to `127.0.0.1:3333`.
- `nginx.conf`: does the same with Nginx and writes the JSON access log used by
  the administrator log page.

Copy one file, replace its domain and certificate values, test the server
configuration, then reload that server. Do not enable both. Create
`/var/log/kctf` first (`chmod 755`), make it writable by the selected proxy
service while keeping `access.jsonl` readable (`0644`) by the app container's
`nextjs` user (UID 1001), and set `KCTF_ACCESS_LOG_DIR=/var/log/kctf` in
`.env.prod.local`.
