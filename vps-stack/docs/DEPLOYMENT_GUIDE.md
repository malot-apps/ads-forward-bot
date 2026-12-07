# TelePulse Automation Platform — Free Hosting, Oracle Cloud Always Free & VPS Guide

## 1. Honest Free Hosting Realities (Read First)

TelePulse runs three continuous background responsibilities:
1. **Telegram Bot Polling** (or webhook handling)
2. **Persistent Auto-Posting & Auto-Deletion Scheduler** (deletes published posts after 5 hours / custom delay)
3. **Monetag Server-Side Postback Receiver** (must stay reachable 24/7 over HTTPS)

**Why sleeping free-tier PaaS services fail:**
- Platforms that spin down or hibernate free containers after 15 minutes of HTTP inactivity will **stop** auto-posting, miss scheduled 5-hour deletions, and drop incoming Monetag postbacks until cold-started.
- Do **not** rely on fake external uptime pings to keep sleeping free dynos alive; such workarounds violate provider terms and still break scheduled jobs during restarts or monthly hour caps.
- **Recommended Free Hosting**: **Oracle Cloud Infrastructure (OCI) Always Free** VM instances stay running 24/7 with no sleep timer:
  - **ARM Ampere A1**: Up to 4 OCPUs & 24 GB RAM Always Free (region capacity permitting), OR
  - **AMD E2.1.Micro**: 2 Always Free VMs (1 GB RAM each — fits TelePulse's low-resource Docker profile cleanly with swap enabled).

---

## 2. Oracle Cloud Always Free Setup (Step-by-Step)

1. **Create an Ubuntu 22.04 / 24.04 VM** in Oracle Cloud Console.
2. **Open Ports 80 & 443 in Two Places**:
   - **OCI VCN Security List**: Add Ingress Rules for `0.0.0.0/0` TCP ports `80` and `443`.
   - **Ubuntu Host Firewall**:
     ```bash
     sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
     sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
     sudo netfilter-persistent save
     ```
3. **Add 2 GB Swap (important if using 1 GB AMD Micro VM)**:
   ```bash
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```
4. **Install Docker & Docker Compose v2**:
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker $USER
   ```

---

## 3. Configure Server-Only `.env` & Launch (No Source Editing Needed)

Users configure their Admin Account, Telegram Bot Token, Owner ID, and Monetag Zone/Secret **inside the Bengali First-Time Setup Wizard** — no source-code edits required!

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Generate strong server-level keys:
   ```bash
   openssl rand -hex 32   # paste into ENCRYPTION_KEY
   openssl rand -hex 24   # paste into POSTGRES_PASSWORD
   ```
3. Set `APP_URL=https://your-domain.com` and `POSTGRES_PASSWORD` / `DATABASE_URL` in `.env`.
4. Build frontend assets and start Docker Compose:
   ```bash
   npm ci && npm run build
   docker compose -f vps-stack/docker-compose.yml up -d --build
   ```
5. Enable HTTPS with Let's Encrypt Certbot (`443` is required by Telegram Mini Apps):
   ```bash
   sudo apt install -y certbot
   sudo certbot certonly --standalone -d your-domain.com
   cp vps-stack/nginx/nginx-ssl.conf.template vps-stack/nginx/nginx.conf
   sed -i 's/YOUR_DOMAIN.COM/your-domain.com/g' vps-stack/nginx/nginx.conf
   docker compose -f vps-stack/docker-compose.yml restart nginx
   ```
6. Open `https://your-domain.com` in your browser and follow the **6-Step Bengali Setup Wizard**.

---

## 4. Restart Recovery & Resource Tuning

- All containers use `restart: unless-stopped` and persistent named volumes (`pg_data`, `redis_data`).
- `vps-stack/docker-compose.yml` caps memory (`postgres` 256 MB, `redis` 96 MB with 64 MB `maxmemory`, `api` 256 MB with `UVICORN_WORKERS=1`, `worker` 192 MB, `bot` 160 MB, `nginx` 64 MB) so the full stack fits comfortably on low-resource Free VPS instances.
- After any VPS reboot or container crash, pending `auto_post` and `delete_post` jobs stored in PostgreSQL (or SQLite in Node preview) automatically resume, and `processing` locks recover safely.

---

## 5. Backups & Restore

- **Daily Cron Backup**:
  ```bash
  0 3 * * * /path/to/repo/vps-stack/scripts/backup.sh /var/backups/telepulse
  ```
- **Restore**:
  ```bash
  ./vps-stack/scripts/restore.sh /var/backups/telepulse/telepulse_YYYYMMDD_HHMMSS.sql.gz
  ```
- **Dashboard JSON Export**: Exports destinations, templates, Main Posts, and non-secret settings (never exports encrypted tokens or postback secrets).
