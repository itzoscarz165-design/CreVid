# CreVid Studio — production runbook

Use this guide to run the real Express + built-browser application, not the Vite development server.

## First: choose the deployment you actually need

### Private/local or single-owner production

This is supported now: one person runs the Node server on their own computer or a private machine, uses it through localhost or a trusted private network, and configures only the providers they need.

### Public internet / multiple users

**Do not expose the current app as a public multi-user service without additional security work.** The host and same-origin guards help protect a local installation, but they are not user authentication. Supabase Auth protects the optional cloud-library feature; it does not authenticate every provider/configuration API route.

Before public deployment, add and test:

- HTTPS and a trusted reverse proxy.
- Authentication and per-user authorization for every sensitive UI/API route.
- Rate limiting, abuse controls, request-size/time limits, and provider spending limits.
- A secrets-management decision. UI-saved `.crevid/` provider files are not encrypted at rest.
- Per-user data isolation; browser-local projects are not a server-side multi-user database.
- Backups, restore testing, monitoring, security updates, and an incident plan.
- A review of provider terms, narration/AI disclosures, content rights, and privacy obligations.

The reference public-server configuration below handles process and proxy mechanics only. **It does not add the missing authentication/rate-limiting layer.**

## Requirements

- **Node.js 22 or newer** and npm.
- Git for clone/update workflows.
- A current browser with WebCodecs `VideoEncoder`/`VideoFrame` for video export; a current Chromium browser is recommended.
- `AudioEncoder`/`AudioData` and a supported audio codec for narrated export.
- Optional provider accounts for live scene AI, narration, or Supabase. Demo and silent export need none.
- For public use: a DNS name, HTTPS reverse proxy, firewall, and the additional security controls above.

No FFmpeg installation or external rendering service is required.

## A. Run a private production server on your computer

### 1. Get the code and install exact dependencies

```bash
git clone https://github.com/itzoscarz165-design/CreVid.git
cd CreVid
node --version
npm ci
```

Node must report **22 or newer**. If you already have a clone, use `git pull` instead of cloning again.

### 2. Configure the server

Copy `.env.example` to `.env`:

- macOS/Linux: `cp .env.example .env`
- Windows PowerShell: `Copy-Item .env.example .env`

For a computer-only server, edit `.env` so it contains:

```dotenv
HOST=127.0.0.1
PORT=3000
```

Leave provider values blank until you need them. You can instead configure providers later through **API keys** in the app. Environment variables take precedence over UI-saved provider settings.

`.env` and `.crevid/` are Git-ignored. Do not commit them, post them in tickets/chats, or upload them to a public file share.

### 3. Verify and build

```bash
npm run check
```

This runs the automated tests, TypeScript validation, the Vite production build, and the dependency audit. A normal build alone is:

```bash
npm run build
```

The built client is written to `dist/`. Run the build after every code update and before starting/restarting the production server.

### 4. Start the real server

```bash
npm start
```

`npm start` uses `scripts/start-production.mjs` to set `NODE_ENV=production` without POSIX-only shell syntax, so the same command works on macOS, Linux, and Windows.

Open:

```text
http://127.0.0.1:3000
```

The same Express origin serves the built client and `/api` routes. Keep the terminal/process running. Stop it with Ctrl+C when using a foreground terminal.

For another local port, change `PORT` in `.env`. Changing scheme/host/port creates a different browser-storage origin, so existing browser-local projects can appear missing when you switch addresses.

### 5. Run the production smoke test

In a clean browser profile:

1. Open **Start here → Quick start**, load the starter, and generate it in Demo mode.
2. Confirm the quality report passes and play/seek through the whole scene.
3. Open Caption designer, make a small change, apply it, and confirm the player updates.
4. Export a short silent video. Watch the entire encoded preview and play the downloaded file separately.
5. Reload and confirm the local project remains in Scene library.
6. Check a narrow mobile viewport and the Start here guide.
7. Only then configure optional providers one at a time. **Save & test** and live generation/narration can incur provider charges.

## B. Keep a private server running in the background

A foreground `npm start` is enough for personal use. For a machine that should restart CreVid automatically, use your operating system's service manager (systemd on Linux, a Windows service/Task Scheduler wrapper, or a supervised container). Configure it to:

- Run `npm start` from the project root after `npm ci && npm run build`.
- Load the protected `.env` file.
- Restart on failure and start after boot/network availability.
- Run as an unprivileged dedicated user, not root/administrator.
- Write logs to a protected location and retain them according to your privacy needs.

Do not put provider keys directly in a world-readable service file, shell history, screenshot, or issue.

## C. Reference Linux VPS + HTTPS reverse-proxy setup

This example assumes:

- Ubuntu-like Linux with systemd.
- Project path `/opt/crevid`.
- Public DNS name `crevid.example.com`—replace it everywhere.
- Caddy provides HTTPS and proxies to `127.0.0.1:3000`.
- You have already completed the public-security work described at the top.

Paths, service accounts, Caddy installation, and firewall commands vary by host. Review the example before running it; it is a reference, not a one-command installer.

### 1. Prepare the application

```bash
sudo mkdir -p /opt/crevid
sudo git clone https://github.com/itzoscarz165-design/CreVid.git /opt/crevid
sudo useradd --system --home-dir /opt/crevid --shell /usr/sbin/nologin crevid
sudo chown -R crevid:crevid /opt/crevid
sudo -u crevid -H npm ci --prefix /opt/crevid
sudo -u crevid -H npm run build --prefix /opt/crevid
sudo -u crevid mkdir -p /opt/crevid/.crevid
```

If `useradd` reports that the account already exists, reuse it deliberately rather than creating a duplicate. Confirm `node` is at least 22 for the service user.

Create `/opt/crevid/.env` with a protected editor:

```dotenv
HOST=127.0.0.1
PORT=3000
CREVID_ALLOWED_HOSTS=crevid.example.com

# Add only the optional providers you have verified and authorized.
# OPENAI_PROVIDER=gemini-native
# OPENAI_API_KEY=
# OPENAI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
# OPENAI_MODEL=gemini-3.5-flash-lite
# OPENAI_API_STYLE=gemini-generate
# OPENAI_AUTH_STYLE=x-goog-api-key
# NARRATION_PROVIDER=gemini
# NARRATION_API_KEY=
# NARRATION_BASE_URL=https://generativelanguage.googleapis.com/v1beta
# NARRATION_MODEL=gemini-3.8-flash-lite-tts
# NARRATION_VOICE=Kore
# NARRATION_API_STYLE=gemini-interactions
# NARRATION_AUTH_STYLE=x-goog-api-key
# NARRATION_RESPONSE_FORMAT=wav
# SUPABASE_URL=
# SUPABASE_PUBLISHABLE_KEY=
```

`CREVID_ALLOWED_HOSTS` takes hostnames, not URLs or paths. Do not include `https://` or a trailing slash. Restrict the file to the service account, for example:

```bash
sudo chown crevid:crevid /opt/crevid/.env
sudo chmod 600 /opt/crevid/.env
```

Bind the app to `127.0.0.1`; only the reverse proxy should reach it. Firewall public access to SSH/HTTP/HTTPS as appropriate and do not expose port 3000 publicly.

### 2. Create a systemd service

Example `/etc/systemd/system/crevid.service`:

```ini
[Unit]
Description=CreVid Studio
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=crevid
Group=crevid
WorkingDirectory=/opt/crevid
EnvironmentFile=/opt/crevid/.env
ExecStart=/usr/bin/npm start
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/crevid/.crevid

[Install]
WantedBy=multi-user.target
```

Confirm the npm path with `command -v npm`; adjust `ExecStart` if yours differs. Ensure the service user can read the project and write only the locations it needs. Start it with:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now crevid
sudo systemctl status crevid
sudo journalctl -u crevid -n 100 --no-pager
```

### 3. Preserve the public Host through HTTPS

Example `/etc/caddy/Caddyfile`:

```caddyfile
crevid.example.com {
    reverse_proxy 127.0.0.1:3000 {
        header_up Host {http.request.hostport}
    }
}
```

The explicit Host preservation matters because CreVid compares the request Origin and Host for same-origin API protection. If your proxy uses a different configuration, preserve the original public Host **including a nonstandard port** and test both page loads and API requests.

Validate and reload Caddy using its documented service commands, for example:

```bash
sudo caddy adapt --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Then verify:

```bash
curl -fsS https://crevid.example.com/api/health
```

The response should report `ok: true` and the expected Demo/Live mode. It must never return a provider secret. Also open the page in a clean browser and complete the production smoke test over HTTPS.

## D. Optional providers in production

### Live scene generation

Configure one provider through environment variables or **API keys → Scene generation AI**. Local and free-tier presets are listed first, but verify the exact base URL, model ID, API shape, JSON support, key permissions, account eligibility, and current quota in that provider's dashboard. Trials and free allocations can expire or carry payment-method requirements. Set spending limits outside CreVid as well. Tests and generation can consume free quota or cost money; CreVid never silently switches to Demo or a paid provider.

### Narration

Configure a **separate** speech/TTS provider. Free-tier-eligible Gemini narration is listed first, paid options are labeled, and custom keyless loopback gateways are supported. Scene-model access does not imply speech access. Verify account eligibility, model/voice access, quotas, and prices; tests can consume free quota or incur charges. Only approved beat captions are sent for synthesis. Test audio support and timing with a short scene before a long batch.

### Supabase cloud library

Run `supabase/schema.sql`, configure only the project URL and publishable/anon key on the server, then sign in and use **Sync now**. Never configure a service-role key. Sync is manual, handles scene projects/tombstones rather than videos/AI keys, and is not atomic.

See [providers](providers.md), [narration](narration.md), and [cloud sync](cloud-sync.md) for their detailed limitations.

## E. Updates, backups, and recovery

### Update

1. Stop or drain active exports/generation.
2. Back up the project configuration and exported work.
3. Run `git pull` in the project directory.
4. Run `npm ci` when dependencies may have changed.
5. Run `npm run check` and inspect the new release notes.
6. Restart the service and repeat the smoke test.

### Back up

- **Provider configuration:** back up `.env` and, if used, `.crevid/` securely with restricted permissions. These can contain secrets and are not encrypted at rest.
- **Scene work:** export important scene JSON + quality reports and keep video files in your own storage.
- **Browser data:** local projects/kits/Settings belong to a specific browser profile and origin; browser storage is not a server backup.
- **Cloud:** manual Supabase sync is not an atomic backup. Verify restorability independently.

### Restore

Reinstall the same compatible release, restore protected configuration with least-privilege permissions, rebuild, restart, and verify provider mode without printing secrets. Reimport or recreate browser-local work from your own exports; CreVid does not provide an automatic full-browser restore wizard.

## Troubleshooting

### `403 This host is not allowed to access CreVid`

- Add the exact public hostname to `CREVID_ALLOWED_HOSTS`, without scheme/path, and restart.
- Confirm the reverse proxy preserves the original Host.
- Do not bypass the guard by exposing the app to every Host.

### `403 Cross-origin requests ... are not allowed`

- Serve the client and API from the same public origin through the proxy.
- Preserve the original Host, including a nonstandard port, so Origin and Host match.
- Avoid sending browser API requests directly to a different `127.0.0.1` URL.

### The server starts but the page/asset is missing

- Run `npm run build` and confirm `dist/index.html` exists.
- Restart after building.
- Check the service working directory and logs.

### Port is already in use

- Stop the old CreVid process or choose a different `PORT`.
- Remember that changing the origin can separate browser-local storage.

### Video export is unavailable or a codec fails

- Use a current Chromium browser over HTTPS (localhost is also treated as a secure development context).
- Read the Export dialog's actual support/error message.
- Try a short silent export before narration or a batch.
- For TikTok, prefer supported MP4 rather than assuming WebM compatibility.

### Live AI or narration fails

- Verify exact model access, base URL, API style, JSON/temperature/reasoning compatibility, key permissions, plan quota, and provider status in the external dashboard.
- Check server logs for the error category without sharing secrets.
- Use Demo/silent export to isolate whether the issue is provider-specific.
- CreVid intentionally does not hide provider failure by returning a demo result.

### Local projects appear missing

- Use the same browser profile and exact scheme/host/port origin.
- Check whether site data was cleared or private browsing was used.
- Restore from your own JSON/video backups; changing ports creates a different local-storage origin.

## Verification boundary

The cross-platform launcher and local production server were smoke-tested on Node 22 with the built HTML/JS, health/config response, CSP/security headers, Demo generation, and an explicit unknown-Host 403. The reference systemd/Caddy configuration was not executed on a public host in this environment; validate it on your target machine and complete the public-security work before exposing it.

The repository's automated tests use mocks for external provider HTTP routes. A successful mock test does **not** prove your real account, model, spending plan, narration voice, Supabase project, RLS policy, or TikTok account works. Verify each optional integration with your own credentials and a small real test before relying on it.
