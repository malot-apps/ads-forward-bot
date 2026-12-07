import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function isWritableDir(dirPath: string): boolean {
  try {
    if (!fs.existsSync(dirPath)) return false;
    fs.accessSync(dirPath, fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export interface StorageLocationInfo {
  data_dir: string;
  uploads_dir: string;
  db_path: string;
  source: 'env' | 'render_disk' | 'local';
  migrated_from_legacy: boolean;
}

function resolveDataDir(): { dir: string; source: 'env' | 'render_disk' | 'local' } {
  const envDir = (process.env.DATA_DIR || '').trim();
  if (envDir) {
    return { dir: path.resolve(envDir), source: 'env' };
  }

  // Auto-detect Render Persistent Disk mounted at /var/data even if DATA_DIR env var was omitted
  const renderDiskDir = '/var/data';
  if (isWritableDir(renderDiskDir)) {
    return { dir: renderDiskDir, source: 'render_disk' };
  }

  return { dir: path.resolve(process.cwd(), 'data'), source: 'local' };
}

function ensureDirectory(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function copyFileAtomic(src: string, dest: string): void {
  const tmpDest = `${dest}.migrating-${process.pid}`;
  fs.copyFileSync(src, tmpDest);
  fs.renameSync(tmpDest, dest);
}

function migrateLegacyDataIfNeeded(targetDataDir: string, targetDbPath: string, targetUploadsDir: string): boolean {
  const legacyDir = path.resolve(process.cwd(), 'data');
  if (path.resolve(targetDataDir) === legacyDir) {
    return false;
  }

  let migrated = false;
  const legacyDbPath = path.join(legacyDir, 'telepulse.db');

  // Never overwrite an existing target database
  if (!fs.existsSync(targetDbPath) && fs.existsSync(legacyDbPath)) {
    try {
      const stat = fs.statSync(legacyDbPath);
      if (stat.size > 0) {
        copyFileAtomic(legacyDbPath, targetDbPath);
        for (const suffix of ['-wal', '-shm']) {
          const legacySidecar = `${legacyDbPath}${suffix}`;
          const targetSidecar = `${targetDbPath}${suffix}`;
          if (fs.existsSync(legacySidecar) && !fs.existsSync(targetSidecar)) {
            copyFileAtomic(legacySidecar, targetSidecar);
          }
        }
        migrated = true;
      }
    } catch (err) {
      console.error('Failed to migrate legacy database to persistent DATA_DIR:', err);
    }
  }

  const legacyUploadsDir = path.join(legacyDir, 'uploads');
  if (fs.existsSync(legacyUploadsDir)) {
    try {
      const entries = fs.readdirSync(legacyUploadsDir);
      for (const entry of entries) {
        const srcFile = path.join(legacyUploadsDir, entry);
        const destFile = path.join(targetUploadsDir, entry);
        if (fs.statSync(srcFile).isFile() && !fs.existsSync(destFile)) {
          copyFileAtomic(srcFile, destFile);
        }
      }
    } catch (err) {
      console.error('Failed to migrate legacy uploaded assets:', err);
    }
  }

  return migrated;
}

const resolvedStorage = resolveDataDir();
export const DATA_DIR = resolvedStorage.dir;
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
ensureDirectory(DATA_DIR);
ensureDirectory(UPLOADS_DIR);

export const DB_PATH = path.join(DATA_DIR, 'telepulse.db');
const MIGRATED_FROM_LEGACY = migrateLegacyDataIfNeeded(DATA_DIR, DB_PATH, UPLOADS_DIR);

export function getStorageInfo(): StorageLocationInfo {
  return {
    data_dir: DATA_DIR,
    uploads_dir: UPLOADS_DIR,
    db_path: DB_PATH,
    source: resolvedStorage.source,
    migrated_from_legacy: MIGRATED_FROM_LEGACY,
  };
}

export const db = new DatabaseSync(DB_PATH);

// High-concurrency & low-memory SQLite pragmas (tuned for low-resource VPS & Render Persistent Disk)
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;
  PRAGMA temp_store = MEMORY;
  PRAGMA cache_size = -8000;
`);

export function checkpointDatabase(): void {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Ignore checkpoint errors during shutdown
  }
}

function ensureColumn(tableName: string, columnName: string, columnDef: string): void {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      plan_tier TEXT NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro', 'enterprise')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      max_destinations INTEGER NOT NULL DEFAULT 100,
      max_templates INTEGER NOT NULL DEFAULT 250,
      max_monthly_posts INTEGER NOT NULL DEFAULT 100000,
      features_json TEXT NOT NULL DEFAULT '{"auto_posting":true,"mini_app":true,"monetag":true,"referrals":true,"backups":true}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      tenant_id INTEGER NOT NULL DEFAULT 1 REFERENCES tenants(id) ON DELETE CASCADE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id TEXT PRIMARY KEY,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      username TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      tenant_id INTEGER NOT NULL DEFAULT 1 REFERENCES tenants(id) ON DELETE CASCADE,
      global_posting_interval_minutes INTEGER NOT NULL DEFAULT 60,
      global_delete_after_minutes INTEGER NOT NULL DEFAULT 300,
      scheduler_enabled INTEGER NOT NULL DEFAULT 1,
      telegram_owner_id TEXT NOT NULL DEFAULT '',
      telegram_bot_token_enc TEXT NOT NULL DEFAULT '',
      bot_username TEXT NOT NULL DEFAULT '',
      miniapp_url TEXT NOT NULL DEFAULT '',
      miniapp_title TEXT NOT NULL DEFAULT 'প্রিমিয়াম অ্যাক্সেস পোর্টাল',
      miniapp_subtitle TEXT NOT NULL DEFAULT '৩টি ভেরিফিকেশন ধাপ সম্পন্ন করে প্রাইভেট গ্রুপ অ্যাক্সেস আনলক করুন',
      miniapp_banner_url TEXT NOT NULL DEFAULT '',
      monetag_zone_id TEXT NOT NULL DEFAULT '',
      monetag_sdk_url TEXT NOT NULL DEFAULT '//libtl.com/sdk.js',
      monetag_postback_secret TEXT NOT NULL DEFAULT '',
      monetag_postback_secret_enc TEXT NOT NULL DEFAULT '',
      require_postback_secret INTEGER NOT NULL DEFAULT 0,
      global_access_url TEXT NOT NULL DEFAULT '',
      access_cooldown_minutes INTEGER NOT NULL DEFAULT 5,
      referral_enabled INTEGER NOT NULL DEFAULT 1,
      require_init_data_in_prod INTEGER NOT NULL DEFAULT 1,
      setup_completed INTEGER NOT NULL DEFAULT 0,
      setup_step INTEGER NOT NULL DEFAULT 1,
      instance_key_salt TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS destinations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      chat_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('group', 'channel')),
      is_active INTEGER NOT NULL DEFAULT 1,
      posting_interval_minutes INTEGER,
      delete_after_minutes INTEGER,
      access_url TEXT NOT NULL DEFAULT '',
      verify_membership INTEGER NOT NULL DEFAULT 0,
      next_template_index INTEGER NOT NULL DEFAULT 0,
      last_posted_at TEXT,
      next_post_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      title TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'none' CHECK (media_type IN ('none', 'image', 'video')),
      media_url TEXT NOT NULL DEFAULT '',
      emojis TEXT NOT NULL DEFAULT '',
      inline_buttons_json TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS main_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      destination_id INTEGER NOT NULL UNIQUE REFERENCES destinations(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'none' CHECK (media_type IN ('none', 'image', 'video')),
      media_url TEXT NOT NULL DEFAULT '',
      access_button_label TEXT NOT NULL DEFAULT '🔓 অ্যাক্সেস আনলক করুন',
      extra_buttons_json TEXT NOT NULL DEFAULT '[]',
      telegram_message_id INTEGER,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      published_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS posting_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      destination_id INTEGER NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
      template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
      job_type TEXT NOT NULL CHECK (job_type IN ('auto_post', 'delete_post')),
      telegram_message_id INTEGER,
      scheduled_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled')),
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      next_retry_at TEXT,
      locked_by TEXT,
      locked_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS posting_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      destination_id INTEGER NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
      template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
      template_name TEXT NOT NULL DEFAULT '',
      telegram_message_id INTEGER,
      status TEXT NOT NULL CHECK (status IN ('published', 'deleted', 'failed')),
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      scheduled_delete_at TEXT,
      deleted_at TEXT,
      error_message TEXT
    );

    CREATE TABLE IF NOT EXISTS visitors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      telegram_user_id TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL DEFAULT '',
      first_name TEXT NOT NULL DEFAULT '',
      last_name TEXT NOT NULL DEFAULT '',
      language_code TEXT NOT NULL DEFAULT 'bn',
      steps_completed INTEGER NOT NULL DEFAULT 0,
      entitlement_granted INTEGER NOT NULL DEFAULT 0,
      entitlement_revoked INTEGER NOT NULL DEFAULT 0,
      revoked_reason TEXT NOT NULL DEFAULT '',
      cooldown_until TEXT,
      referred_by_user_id TEXT,
      referral_code TEXT NOT NULL UNIQUE,
      last_destination_id INTEGER REFERENCES destinations(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_active_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ad_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      ymid TEXT NOT NULL UNIQUE,
      telegram_user_id TEXT NOT NULL REFERENCES visitors(telegram_user_id) ON DELETE CASCADE,
      step_number INTEGER NOT NULL CHECK (step_number IN (1, 2, 3)),
      zone_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'sdk_completed', 'postback_verified', 'failed', 'unavailable', 'expired')),
      postback_payload_json TEXT,
      postback_received_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS postback_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      ymid TEXT NOT NULL,
      event_type TEXT NOT NULL DEFAULT '',
      reward_event_type TEXT NOT NULL DEFAULT '',
      estimated_price TEXT NOT NULL DEFAULT '',
      signature_valid INTEGER NOT NULL DEFAULT 0,
      is_duplicate INTEGER NOT NULL DEFAULT 0,
      accepted INTEGER NOT NULL DEFAULT 0,
      rejection_reason TEXT NOT NULL DEFAULT '',
      source_ip TEXT NOT NULL DEFAULT '',
      raw_query_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      referrer_user_id TEXT NOT NULL REFERENCES visitors(telegram_user_id) ON DELETE CASCADE,
      referred_user_id TEXT NOT NULL UNIQUE REFERENCES visitors(telegram_user_id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'qualified')),
      qualified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id INTEGER NOT NULL DEFAULT 1,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_queue_due ON posting_queue(status, scheduled_at, next_retry_at);
    CREATE INDEX IF NOT EXISTS idx_history_dest ON posting_history(destination_id, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ad_sessions_user ON ad_sessions(telegram_user_id, step_number, status);
    CREATE INDEX IF NOT EXISTS idx_postbacks_ymid ON postback_events(ymid, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);

  // Ensure default Free Edition tenant exists (SaaS-ready single-tenant baseline)
  db.prepare(`
    INSERT OR IGNORE INTO tenants (id, slug, name, plan_tier, status)
    VALUES (1, 'default', 'Default Independent Installation', 'free', 'active')
  `).run();

  // Safe forward migrations for pre-existing databases
  for (const tbl of [
    'admin_credentials',
    'admin_sessions',
    'system_settings',
    'destinations',
    'templates',
    'main_posts',
    'posting_queue',
    'posting_history',
    'visitors',
    'ad_sessions',
    'postback_events',
    'referrals',
    'audit_logs',
  ]) {
    ensureColumn(tbl, 'tenant_id', 'INTEGER NOT NULL DEFAULT 1');
  }
  ensureColumn('system_settings', 'telegram_bot_token_enc', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('system_settings', 'monetag_postback_secret_enc', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('system_settings', 'setup_completed', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('system_settings', 'setup_step', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('system_settings', 'instance_key_salt', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('system_settings', 'miniapp_banner_url', "TEXT NOT NULL DEFAULT ''");

  // Ensure default singleton system_settings row exists
  const initialSalt = crypto.randomBytes(16).toString('hex');
  db.prepare(`
    INSERT OR IGNORE INTO system_settings (
      id, tenant_id, telegram_owner_id, miniapp_url, monetag_zone_id, monetag_postback_secret, instance_key_salt
    ) VALUES (1, 1, ?, ?, ?, ?, ?)
  `).run(
    process.env.TELEGRAM_OWNER_ID || '',
    process.env.MINIAPP_URL || (process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, '')}/miniapp` : ''),
    process.env.MONETAG_ZONE_ID || '',
    process.env.MONETAG_POSTBACK_SECRET || '',
    initialSalt
  );

  // Backfill instance_key_salt if upgrading an older database row
  const curRow = db.prepare('SELECT instance_key_salt FROM system_settings WHERE id = 1').get() as
    | { instance_key_salt?: string }
    | undefined;
  if (curRow && !curRow.instance_key_salt) {
    db.prepare('UPDATE system_settings SET instance_key_salt = ? WHERE id = 1').run(initialSalt);
  }

  // Auto-mark setup_completed if full production configuration is provided via environment variables
  // OR if a pre-existing DB already claimed admin and has TELEGRAM_BOT_TOKEN configured
  const existingAdmin = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
  const hasEnvAdmin = Boolean((process.env.ADMIN_USERNAME || '').trim() && (process.env.ADMIN_PASSWORD || '').trim());
  const hasEnvBot = Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim());
  const hasEnvOwner = /^\d{5,20}$/.test((process.env.TELEGRAM_OWNER_ID || '').trim());
  const hasEnvZone = /^\d{4,15}$/.test((process.env.MONETAG_ZONE_ID || '').trim());

  if ((existingAdmin && hasEnvBot) || (hasEnvAdmin && hasEnvBot && hasEnvOwner && hasEnvZone)) {
    db.prepare('UPDATE system_settings SET setup_completed = 1, setup_step = 6 WHERE id = 1 AND setup_completed = 0').run();
  }

  // Recover any stale locks after process/VPS restart
  db.prepare(`
    UPDATE posting_queue
    SET status = 'pending', locked_by = NULL, locked_at = NULL, updated_at = datetime('now')
    WHERE status = 'processing'
  `).run();
}

export function writeAuditLog(
  actor: string,
  action: string,
  resourceType: string,
  resourceId = '',
  details: Record<string, unknown> = {},
  ipAddress = '',
  tenantId = 1
): void {
  try {
    db.prepare(`
      INSERT INTO audit_logs (tenant_id, actor, action, resource_type, resource_id, details_json, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(tenantId, actor, action, resourceType, String(resourceId), JSON.stringify(details), ipAddress);
  } catch {
    // Non-fatal logging failure
  }
}

export function getSystemSettings(tenantId = 1): Record<string, unknown> {
  return db.prepare('SELECT * FROM system_settings WHERE tenant_id = ? ORDER BY id ASC LIMIT 1').get(tenantId) as Record<
    string,
    unknown
  >;
}
