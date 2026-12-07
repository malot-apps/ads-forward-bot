import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, getSystemSettings, writeAuditLog } from './db.ts';

// Runtime-ephemeral fallback if SESSION_SECRET is unset
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : EPHEMERAL_SESSION_SECRET;
}

export function isEncryptionKeyEnvConfigured(): boolean {
  return Boolean(process.env.ENCRYPTION_KEY && process.env.ENCRYPTION_KEY.trim().length >= 16);
}

function getInstanceSaltEncryptionKeyBytes(): Buffer {
  const row = db.prepare('SELECT instance_key_salt FROM system_settings WHERE id = 1').get() as
    | { instance_key_salt?: string }
    | undefined;
  const salt = row?.instance_key_salt || 'telepulse-local-install';
  return crypto.scryptSync(`telepulse:${salt}`, 'telepulse-at-rest-v1', 32);
}

function getEncryptionKeyBytes(): Buffer {
  const envKey = (process.env.ENCRYPTION_KEY || '').trim();
  if (envKey.length >= 16) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  // Preview/local fallback bound to installation salt in DB when ENCRYPTION_KEY env var is not yet set
  return getInstanceSaltEncryptionKeyBytes();
}

function decryptWithKeyBytes(parts: string[], key: Buffer): string | null {
  try {
    const [, , ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function encryptSecret(plaintext: string): string {
  const clean = plaintext.trim();
  if (!clean) return '';
  const key = getEncryptionKeyBytes();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith('enc:v1:')) {
    return stored;
  }
  const parts = stored.split(':');
  if (parts.length !== 5) return '';

  const primary = decryptWithKeyBytes(parts, getEncryptionKeyBytes());
  if (primary !== null) return primary;

  // Backward compatibility: if ENCRYPTION_KEY was added after initial DB setup, fall back to persisted instance_key_salt
  if (isEncryptionKeyEnvConfigured()) {
    const legacy = decryptWithKeyBytes(parts, getInstanceSaltEncryptionKeyBytes());
    if (legacy !== null) return legacy;
  }
  return '';
}

export function maskSecret(secret: string, visiblePrefix = 6, visibleSuffix = 4): string {
  const clean = secret.trim();
  if (!clean) return '';
  if (clean.length <= visiblePrefix + visibleSuffix) {
    return '••••••';
  }
  return `${clean.slice(0, visiblePrefix)}••••••••${clean.slice(-visibleSuffix)}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Sliding-window in-memory rate limiter
interface RateBucket {
  timestamps: number[];
}
const rateBuckets = new Map<string, RateBucket>();

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
    if (bucket.timestamps.length >= maxRequests) {
      writeAuditLog('system', 'rate_limit_exceeded', keyPrefix, ip, { path: req.path }, ip);
      res.status(429).json({
        error: 'Too many requests. Please wait before trying again.',
        retry_after_seconds: Math.ceil(windowMs / 1000),
      });
      return;
    }
    bucket.timestamps.push(now);
    rateBuckets.set(key, bucket);
    next();
  };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

export function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD);
}

export function getAuthStatus(): {
  needs_setup: boolean;
  setup_completed: boolean;
  admin_claimed: boolean;
  env_configured: boolean;
  username_hint?: string;
} {
  const settings = getSystemSettings();
  const setupCompleted = Number(settings?.setup_completed || 0) === 1;
  if (isEnvAdminConfigured()) {
    return {
      needs_setup: !setupCompleted,
      setup_completed: setupCompleted,
      admin_claimed: true,
      env_configured: true,
      username_hint: process.env.ADMIN_USERNAME,
    };
  }
  const existing = db.prepare('SELECT username FROM admin_credentials WHERE id = 1').get() as
    | { username: string }
    | undefined;
  return {
    needs_setup: !existing || !setupCompleted,
    setup_completed: setupCompleted,
    admin_claimed: Boolean(existing),
    env_configured: false,
    username_hint: existing?.username,
  };
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  if (isEnvAdminConfigured()) {
    const expectedUser = process.env.ADMIN_USERNAME || '';
    const expectedPass = process.env.ADMIN_PASSWORD || '';
    return safeTimingEqual(username, expectedUser) && safeTimingEqual(password, expectedPass);
  }
  const row = db
    .prepare('SELECT username, password_hash FROM admin_credentials WHERE id = 1')
    .get() as { username: string; password_hash: string } | undefined;
  if (!row) return false;
  return safeTimingEqual(username, row.username) && verifyPassword(password, row.password_hash);
}

export function createAdminSession(username: string, ip: string, userAgent: string): {
  token: string;
  csrfToken: string;
  expiresAt: string;
} {
  const sessionId = crypto.randomUUID();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(`${rawToken}.${getSessionSecret()}`);
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO admin_sessions (id, token_hash, csrf_token, username, ip_address, user_agent, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(sessionId, tokenHash, csrfToken, username, ip, userAgent, expiresAt);

  // Clean expired sessions
  db.prepare("DELETE FROM admin_sessions WHERE expires_at < datetime('now')").run();

  return { token: rawToken, csrfToken, expiresAt };
}

export interface AuthenticatedRequest extends Request {
  adminUser?: string;
  sessionId?: string;
  csrfToken?: string;
}

export function requireAdminAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) {
    res.status(401).json({ error: 'Invalid session token' });
    return;
  }
  const tokenHash = sha256(`${rawToken}.${getSessionSecret()}`);
  const session = db
    .prepare('SELECT id, username, csrf_token, expires_at FROM admin_sessions WHERE token_hash = ?')
    .get(tokenHash) as
    | { id: string; username: string; csrf_token: string; expires_at: string }
    | undefined;

  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }

  // Enforce CSRF token on state-changing admin routes
  const method = req.method.toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const providedCsrf = req.headers['x-csrf-token'];
    if (typeof providedCsrf !== 'string' || !safeTimingEqual(providedCsrf, session.csrf_token)) {
      writeAuditLog(session.username, 'csrf_mismatch', 'admin_session', session.id, { path: req.path }, getClientIp(req));
      res.status(403).json({ error: 'Invalid CSRF token' });
      return;
    }
  }

  req.adminUser = session.username;
  req.sessionId = session.id;
  req.csrfToken = session.csrf_token;
  next();
}

export function isValidHttpUrl(input: string, allowRelativeAssets = false): boolean {
  if (!input) return true;
  if (allowRelativeAssets && input.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(input);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const SAFE_UPLOAD_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/;

export function isValidBannerImageValue(input: string): boolean {
  const clean = input.trim();
  if (!clean || clean === 'none') return true;
  if (clean.startsWith('/src/assets/') && !clean.includes('..')) return true;
  if (clean.startsWith('/api/uploads/')) {
    const file = clean.slice('/api/uploads/'.length);
    return SAFE_UPLOAD_FILENAME_REGEX.test(file);
  }
  if (clean.startsWith('/uploads/')) {
    const file = clean.slice('/uploads/'.length);
    return SAFE_UPLOAD_FILENAME_REGEX.test(file);
  }
  return isValidHttpUrl(clean, false);
}

export function detectImageFormatFromBuffer(
  buf: Buffer
): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

export interface TelegramInitUser {
  id: string;
  username: string;
  first_name: string;
  last_name: string;
  language_code: string;
  start_param?: string;
  is_preview_sandbox?: boolean;
}

export function isSessionSecretEnvConfigured(): boolean {
  return Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16);
}

export function getEffectiveOwnerId(settings: Record<string, unknown>): string {
  const envOwner = (process.env.TELEGRAM_OWNER_ID || '').trim();
  if (envOwner) return envOwner;
  return String(settings?.telegram_owner_id || '').trim();
}

export function getEffectiveMonetagZoneId(settings: Record<string, unknown>): string {
  const envZone = (process.env.MONETAG_ZONE_ID || '').trim();
  if (envZone) return envZone;
  return String(settings?.monetag_zone_id || '').trim();
}

export function getEffectiveMonetagSecret(settings: Record<string, unknown>): string {
  const envSec = (process.env.MONETAG_POSTBACK_SECRET || '').trim();
  if (envSec) return envSec;
  const enc = String(settings?.monetag_postback_secret_enc || '').trim();
  if (enc) {
    const dec = decryptSecret(enc);
    if (dec) return dec;
  }
  return String(settings?.monetag_postback_secret || '').trim();
}

export function getEffectiveMiniAppUrl(settings: Record<string, unknown>): string {
  const envMiniApp = (process.env.MINIAPP_URL || '').trim();
  if (envMiniApp) return envMiniApp;
  const dbMiniApp = String(settings?.miniapp_url || '').trim();
  if (dbMiniApp) return dbMiniApp;
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  return appUrl ? `${appUrl}/miniapp` : '';
}

export function verifyTelegramInitData(initData: string): {
  valid: boolean;
  user?: TelegramInitUser;
  reason?: string;
} {
  const settings = getSystemSettings();
  const botToken =
    (process.env.TELEGRAM_BOT_TOKEN || '').trim() ||
    decryptSecret(String(settings?.telegram_bot_token_enc || '').trim());
  const requireInitData = Boolean(settings.require_init_data_in_prod);

  if (!initData) {
    return { valid: false, reason: 'Missing Telegram initData' };
  }

  // Explicitly signed preview session mode ONLY when botToken is unconfigured in local preview
  if (initData.startsWith('preview_sandbox:') && !botToken && !requireInitData) {
    return { valid: false, reason: 'Preview sandbox disabled' };
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) {
    return { valid: false, reason: 'Missing initData hash' };
  }

  if (!botToken) {
    return { valid: false, reason: 'Telegram Bot Token is not configured on server' };
  }

  const authDateStr = params.get('auth_date');
  if (authDateStr) {
    const authDate = Number(authDateStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authDate) || nowSec - authDate > 86400) {
      return { valid: false, reason: 'initData auth_date expired' };
    }
  }

  const checkPairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key !== 'hash') {
      checkPairs.push(`${key}=${value}`);
    }
  }
  checkPairs.sort();
  const dataCheckString = checkPairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  if (!safeTimingEqual(computedHash, hash)) {
    return { valid: false, reason: 'Invalid initData HMAC signature' };
  }

  const userJson = params.get('user');
  if (!userJson) {
    return { valid: false, reason: 'Missing user payload in initData' };
  }

  try {
    const parsed = JSON.parse(userJson) as Record<string, unknown>;
    return {
      valid: true,
      user: {
        id: String(parsed.id),
        username: String(parsed.username || ''),
        first_name: String(parsed.first_name || 'User'),
        last_name: String(parsed.last_name || ''),
        language_code: String(parsed.language_code || 'bn'),
        start_param: params.get('start_param') || undefined,
      },
    };
  } catch {
    return { valid: false, reason: 'Malformed user JSON in initData' };
  }
}

export function createMiniAppPreviewToken(telegramUserId: string, firstName = 'Preview Visitor'): string {
  const payload = Buffer.from(
    JSON.stringify({
      id: telegramUserId,
      username: 'preview_visitor',
      first_name: firstName,
      last_name: '',
      language_code: 'bn',
      exp: Date.now() + 2 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyMiniAppPreviewToken(token: string): { valid: boolean; user?: TelegramInitUser } {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  if (!safeTimingEqual(sig, expected)) return { valid: false };
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      id: string;
      username: string;
      first_name: string;
      last_name: string;
      language_code: string;
      exp: number;
    };
    if (!data.exp || data.exp < Date.now()) return { valid: false };
    return {
      valid: true,
      user: {
        id: String(data.id),
        username: data.username || '',
        first_name: data.first_name || 'Visitor',
        last_name: data.last_name || '',
        language_code: data.language_code || 'bn',
        is_preview_sandbox: true,
      },
    };
  } catch {
    return { valid: false };
  }
}

