import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'telepulse.db');

export const db = new DatabaseSync(DB_PATH);

// High-concurrency SQLite pragmas
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;
  PRAGMA temp_store = MEMORY;
`);

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_credentials (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id TEXT PRIMARY KEY,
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
      global_posting_interval_minutes INTEGER NOT NULL DEFAULT 60,
      global_delete_after_minutes INTEGER NOT NULL DEFAULT 300,
      scheduler_enabled INTEGER NOT NULL DEFAULT 1,
      telegram_owner_id TEXT NOT NULL DEFAULT '',
      bot_username TEXT NOT NULL DEFAULT '',
      miniapp_url TEXT NOT NULL DEFAULT '',
      miniapp_title TEXT NOT NULL DEFAULT 'প্রিমিয়াম অ্যাক্সেস পোর্টাল',
      miniapp_subtitle TEXT NOT NULL DEFAULT '৩টি ভেরিফিকেশন ধাপ সম্পন্ন করে প্রাইভেট গ্রুপ অ্যাক্সেস আনলক করুন',
      monetag_zone_id TEXT NOT NULL DEFAULT '',
      monetag_sdk_url TEXT NOT NULL DEFAULT '//libtl.com/sdk.js',
      monetag_postback_secret TEXT NOT NULL DEFAULT '',
      require_postback_secret INTEGER NOT NULL DEFAULT 0,
      global_access_url TEXT NOT NULL DEFAULT '',
      access_cooldown_minutes INTEGER NOT NULL DEFAULT 5,
      referral_enabled INTEGER NOT NULL DEFAULT 1,
      require_init_data_in_prod INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS destinations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      referrer_user_id TEXT NOT NULL REFERENCES visitors(telegram_user_id) ON DELETE CASCADE,
      referred_user_id TEXT NOT NULL UNIQUE REFERENCES visitors(telegram_user_id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'qualified')),
      qualified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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

  // Ensure default singleton system_settings row exists
  db.prepare(`
    INSERT OR IGNORE INTO system_settings (
      id, telegram_owner_id, miniapp_url, monetag_zone_id, monetag_postback_secret
    ) VALUES (1, ?, ?, ?, ?)
  `).run(
    process.env.TELEGRAM_OWNER_ID || '',
    process.env.MINIAPP_URL || (process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, '')}/miniapp` : ''),
    process.env.MONETAG_ZONE_ID || '',
    process.env.MONETAG_POSTBACK_SECRET || ''
  );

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
  ipAddress = ''
): void {
  try {
    db.prepare(`
      INSERT INTO audit_logs (actor, action, resource_type, resource_id, details_json, ip_address)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(actor, action, resourceType, String(resourceId), JSON.stringify(details), ipAddress);
  } catch {
    // Non-fatal logging failure
  }
}

export function getSystemSettings(): Record<string, unknown> {
  return db.prepare('SELECT * FROM system_settings WHERE id = 1').get() as Record<string, unknown>;
}
