# TelePulse Automation Platform — VPS Deployment, Monetag & Testing Guide

## 1. Linux VPS Installation & Docker Deployment

1. Provision an Ubuntu 22.04+ / Debian 12+ VPS with Docker & Docker Compose v2 installed.
2. Clone the project repository and copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
3. Configure required environment variables in `.env`:
   - `APP_URL=https://your-domain.com`
   - `TELEGRAM_BOT_TOKEN=<your BotFather token>`
   - `TELEGRAM_OWNER_ID=<your numeric Telegram user ID>`
   - `MINIAPP_URL=https://your-domain.com/miniapp`
   - `MONETAG_ZONE_ID=<your Monetag TMA Zone ID>`
   - `MONETAG_POSTBACK_SECRET=<strong random hex secret>`
   - `POSTGRES_PASSWORD=<strong database password>`
   - `DATABASE_URL=postgresql+asyncpg://telepulse_app:<password>@postgres:5432/telepulse`
   - `REDIS_URL=redis://redis:6379/0`
4. Build the frontend bundle:
   ```bash
   npm ci && npm run build
   ```
5. Start the containerized stack:
   ```bash
   docker compose -f vps-stack/docker-compose.yml up -d --build
   ```
6. Configure Let's Encrypt TLS certificates with Certbot for Nginx HTTPS termination (`443`), which is mandatory for Telegram WebApp Mini Apps.

---

## 2. Monetag TMA SDK & Server-Side Postback Setup

1. In your Monetag dashboard, create a **Telegram Mini App** Rewarded Interstitial zone and record the `Zone ID`.
2. In the TelePulse Admin Dashboard (**Monetag Configuration**), enter your `Zone ID` and `Postback Shared Secret`, then copy the generated Postback URL:
   ```
   https://your-domain.com/api/monetag/postback?ymid={ymid}&zone_id={zone_id}&event_type={event_type}&reward_event_type={reward_event_type}&estimated_price={estimated_price}&secret=YOUR_SECRET
   ```
3. Paste that URL into Monetag's **Postback URL** field.
4. Security guarantees enforced by backend:
   - Each ad watch creates a unique server-side `ymid` UUID bound to the authenticated Telegram user and sequential step (`1`, `2`, `3`).
   - Steps advance **only** when `/api/monetag/postback` receives `reward_event_type=valued` with a valid secret.
   - Replay attacks (`duplicate ymid`) and `not_valued` events are logged and ignored.
   - Previously verified steps are preserved if a subsequent ad fails or is unavailable.

---

## 3. Testing & Verification

- **Health Check**: `curl https://your-domain.com/api/health`
- **Postback Verification (Staging)**: Use the **Admin Staging Postback Tester** in the Monetag Configuration module or click the admin test buttons inside Mini App Preview to verify `valued` vs `not_valued` and replay rejection.
- **No-Link 5-Minute Cooldown**: Leave destination & global access URLs empty, complete 3 steps, click `পুনরায় চেষ্টা করুন`, and verify the server enforces a 5-minute cooldown (`429` + countdown timer).

---

## 4. Automated Backups & Restore

- **Daily Cron Backup**:
  ```bash
  0 3 * * * /path/to/repo/vps-stack/scripts/backup.sh /var/backups/telepulse
  ```
- **Restore**:
  ```bash
  ./vps-stack/scripts/restore.sh /var/backups/telepulse/telepulse_YYYYMMDD_HHMMSS.sql.gz
  ```
- **Dashboard JSON Snapshot**: Use **Backup & Restore** in the Admin Dashboard to export or atomically restore destinations, templates, Main Posts, and settings.
