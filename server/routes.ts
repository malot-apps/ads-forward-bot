import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { db, getStorageInfo, getSystemSettings, UPLOADS_DIR, writeAuditLog } from './db.ts';
import {
  createAdminSession,
  createMiniAppPreviewToken,
  detectImageFormatFromBuffer,
  encryptSecret,
  getAuthStatus,
  getClientIp,
  getEffectiveMiniAppUrl,
  getEffectiveMonetagSecret,
  getEffectiveMonetagZoneId,
  getEffectiveOwnerId,
  hashPassword,
  isEncryptionKeyEnvConfigured,
  isEnvAdminConfigured,
  isSessionSecretEnvConfigured,
  isValidBannerImageValue,
  isValidHttpUrl,
  maskSecret,
  rateLimit,
  requireAdminAuth,
  SAFE_UPLOAD_FILENAME_REGEX,
  safeTimingEqual,
  sha256,
  verifyAdminCredentials,
  verifyMiniAppPreviewToken,
  verifyPassword,
  verifyTelegramInitData,
  type AuthenticatedRequest,
  type TelegramInitUser,
} from './security.ts';
import { runSchedulerTick } from './scheduler.ts';
import {
  callTelegramApi,
  callTelegramApiWithToken,
  checkUserMembership,
  formatTemplateMessage,
  getBotToken,
  sendFormattedPost,
  startTelegramBotPolling,
  type InlineButtonItem,
} from './telegram.ts';
import { checkTenantQuota, DEFAULT_TENANT_ID, getTenantContext } from './tenant.ts';

interface MiniAppRequest extends Request {
  tgUser?: TelegramInitUser;
  startParam?: string;
}

function requireMiniAppAuth(req: MiniAppRequest, res: Response, next: NextFunction): void {
  const initData = String(req.headers['x-telegram-init-data'] || '');
  if (initData) {
    const verified = verifyTelegramInitData(initData);
    if (!verified.valid || !verified.user) {
      res.status(401).json({ error: verified.reason || 'Invalid Telegram initData' });
      return;
    }
    req.tgUser = verified.user;
    req.startParam = verified.user.start_param;
    next();
    return;
  }

  const previewToken = String(req.headers['x-miniapp-preview-token'] || '');
  if (previewToken) {
    const verified = verifyMiniAppPreviewToken(previewToken);
    if (!verified.valid || !verified.user) {
      res.status(401).json({ error: 'Invalid or expired preview session token' });
      return;
    }
    req.tgUser = verified.user;
    req.startParam = String(req.headers['x-miniapp-start-param'] || '');
    next();
    return;
  }

  res.status(401).json({
    error: 'টেলিগ্রাম সেশন যাচাই করা যায়নি। অনুগ্রহ করে টেলিগ্রাম অ্যাপ থেকে মিনি অ্যাপটি খুলুন।',
    code: 'INIT_DATA_REQUIRED',
  });
}

function processMonetagPostback(params: {
  ymid: string;
  eventType: string;
  rewardEventType: string;
  estimatedPrice: string;
  providedSecret: string;
  sourceIp: string;
  rawQuery: Record<string, unknown>;
  isAdminSimulation?: boolean;
}): { httpStatus: number; body: Record<string, unknown> } {
  const settings = getSystemSettings();
  const configuredSecret = getEffectiveMonetagSecret(settings);
  const requireSecret = Boolean(settings.require_postback_secret) || Boolean(configuredSecret);

  let signatureValid = true;
  if (!params.isAdminSimulation && requireSecret) {
    if (!configuredSecret || !params.providedSecret || !safeTimingEqual(params.providedSecret, configuredSecret)) {
      signatureValid = false;
    }
  }

  if (!params.ymid) {
    db.prepare(`
      INSERT INTO postback_events (ymid, event_type, reward_event_type, estimated_price, signature_valid, is_duplicate, accepted, rejection_reason, source_ip, raw_query_json)
      VALUES ('', ?, ?, ?, ?, 0, 0, 'Missing ymid', ?, ?)
    `).run(
      params.eventType,
      params.rewardEventType,
      params.estimatedPrice,
      signatureValid ? 1 : 0,
      params.sourceIp,
      JSON.stringify(params.rawQuery)
    );
    return { httpStatus: 400, body: { ok: false, error: 'Missing ymid parameter' } };
  }

  if (!signatureValid) {
    db.prepare(`
      INSERT INTO postback_events (ymid, event_type, reward_event_type, estimated_price, signature_valid, is_duplicate, accepted, rejection_reason, source_ip, raw_query_json)
      VALUES (?, ?, ?, ?, 0, 0, 0, 'Invalid postback secret', ?, ?)
    `).run(
      params.ymid,
      params.eventType,
      params.rewardEventType,
      params.estimatedPrice,
      params.sourceIp,
      JSON.stringify(params.rawQuery)
    );
    writeAuditLog('monetag_postback', 'forged_postback_rejected', 'postback', params.ymid, { sourceIp: params.sourceIp }, params.sourceIp);
    return { httpStatus: 403, body: { ok: false, error: 'Invalid postback secret' } };
  }

  const session = db.prepare('SELECT * FROM ad_sessions WHERE ymid = ?').get(params.ymid) as
    | Record<string, unknown>
    | undefined;

  if (!session) {
    db.prepare(`
      INSERT INTO postback_events (ymid, event_type, reward_event_type, estimated_price, signature_valid, is_duplicate, accepted, rejection_reason, source_ip, raw_query_json)
      VALUES (?, ?, ?, ?, 1, 0, 0, 'Unknown ymid session', ?, ?)
    `).run(
      params.ymid,
      params.eventType,
      params.rewardEventType,
      params.estimatedPrice,
      params.sourceIp,
      JSON.stringify(params.rawQuery)
    );
    return { httpStatus: 404, body: { ok: false, error: 'Unknown ymid session' } };
  }

  // Check duplicate / replay
  if (session.status === 'postback_verified') {
    db.prepare(`
      INSERT INTO postback_events (ymid, event_type, reward_event_type, estimated_price, signature_valid, is_duplicate, accepted, rejection_reason, source_ip, raw_query_json)
      VALUES (?, ?, ?, ?, 1, 1, 0, 'Duplicate replay ignored', ?, ?)
    `).run(
      params.ymid,
      params.eventType,
      params.rewardEventType,
      params.estimatedPrice,
      params.sourceIp,
      JSON.stringify(params.rawQuery)
    );
    return { httpStatus: 200, body: { ok: true, duplicate: true, accepted: false } };
  }

  // Monetag sends reward_event_type=valued for rewarded events; never grant on not_valued
  const isValued = params.rewardEventType.toLowerCase() === 'valued';
  if (!isValued) {
    db.prepare(`
      UPDATE ad_sessions
      SET status = 'failed', postback_payload_json = ?, postback_received_at = datetime('now'), updated_at = datetime('now')
      WHERE ymid = ?
    `).run(JSON.stringify(params.rawQuery), params.ymid);

    db.prepare(`
      INSERT INTO postback_events (ymid, event_type, reward_event_type, estimated_price, signature_valid, is_duplicate, accepted, rejection_reason, source_ip, raw_query_json)
      VALUES (?, ?, ?, ?, 1, 0, 0, 'Not valued reward event', ?, ?)
    `).run(
      params.ymid,
      params.eventType,
      params.rewardEventType,
      params.estimatedPrice,
      params.sourceIp,
      JSON.stringify(params.rawQuery)
    );
    return { httpStatus: 200, body: { ok: true, accepted: false, reason: 'not_valued' } };
  }

  // Atomic transaction to verify step & advance visitor entitlement
  db.exec('BEGIN IMMEDIATE');
  try {
    const updateRes = db.prepare(`
      UPDATE ad_sessions
      SET status = 'postback_verified',
          postback_payload_json = ?,
          postback_received_at = datetime('now'),
          updated_at = datetime('now')
      WHERE ymid = ? AND status != 'postback_verified'
    `).run(JSON.stringify(params.rawQuery), params.ymid);

    if (Number(updateRes.changes) === 0) {
      db.exec('ROLLBACK');
      return { httpStatus: 200, body: { ok: true, duplicate: true, accepted: false } };
    }

    const visitor = db
      .prepare('SELECT * FROM visitors WHERE telegram_user_id = ?')
      .get(session.telegram_user_id) as Record<string, unknown> | undefined;

    if (visitor) {
      const currentSteps = Number(visitor.steps_completed || 0);
      const sessionStep = Number(session.step_number);
      const nextSteps = Math.min(3, Math.max(currentSteps, sessionStep));
      const shouldGrant = nextSteps >= 3 && Number(visitor.entitlement_revoked) === 0 ? 1 : Number(visitor.entitlement_granted || 0);

      db.prepare(`
        UPDATE visitors
        SET steps_completed = ?,
            entitlement_granted = ?,
            last_active_at = datetime('now')
        WHERE telegram_user_id = ?
      `).run(nextSteps, shouldGrant, session.telegram_user_id);

      // Qualify referral if user reached full verification
      if (shouldGrant === 1) {
        db.prepare(`
          UPDATE referrals
          SET status = 'qualified', qualified_at = datetime('now')
          WHERE referred_user_id = ? AND status = 'pending'
        `).run(session.telegram_user_id);
      }
    }

    db.prepare(`
      INSERT INTO postback_events (ymid, event_type, reward_event_type, estimated_price, signature_valid, is_duplicate, accepted, rejection_reason, source_ip, raw_query_json)
      VALUES (?, ?, ?, ?, 1, 0, 1, '', ?, ?)
    `).run(
      params.ymid,
      params.eventType,
      params.rewardEventType,
      params.estimatedPrice,
      params.sourceIp,
      JSON.stringify(params.rawQuery)
    );

    db.exec('COMMIT');
    return { httpStatus: 200, body: { ok: true, accepted: true, ymid: params.ymid } };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function resolveAccessLinkForVisitor(visitor: Record<string, unknown>): {
  access_url: string;
  destination_title: string;
  available: boolean;
} {
  const settings = getSystemSettings();
  let destUrl = '';
  let destTitle = '';

  if (visitor.last_destination_id) {
    const dest = db
      .prepare('SELECT title, access_url FROM destinations WHERE id = ?')
      .get(visitor.last_destination_id) as { title: string; access_url: string } | undefined;
    if (dest) {
      destTitle = dest.title;
      if (dest.access_url && isValidHttpUrl(dest.access_url)) {
        destUrl = dest.access_url.trim();
      }
    }
  }

  if (!destUrl) {
    const firstDestWithLink = db
      .prepare("SELECT title, access_url FROM destinations WHERE is_active = 1 AND access_url != '' ORDER BY id ASC LIMIT 1")
      .get() as { title: string; access_url: string } | undefined;
    if (firstDestWithLink && isValidHttpUrl(firstDestWithLink.access_url)) {
      destUrl = firstDestWithLink.access_url.trim();
      destTitle = destTitle || firstDestWithLink.title;
    }
  }

  if (!destUrl) {
    const globalUrl = String(settings.global_access_url || '').trim();
    if (globalUrl && isValidHttpUrl(globalUrl)) {
      destUrl = globalUrl;
    }
  }

  return {
    access_url: destUrl,
    destination_title: destTitle,
    available: Boolean(destUrl),
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  const MAX_BANNER_IMAGE_BYTES = 5 * 1024 * 1024;
  const MIME_BY_EXT: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  };

  function deleteManagedUploadIfUnused(bannerUrl: string): void {
    const clean = String(bannerUrl || '').trim();
    if (!clean.startsWith('/api/uploads/')) return;
    const filename = clean.slice('/api/uploads/'.length);
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(filename)) return;
    const resolvedUploadsRoot = path.resolve(UPLOADS_DIR);
    const resolvedTarget = path.resolve(resolvedUploadsRoot, filename);
    if (!resolvedTarget.startsWith(resolvedUploadsRoot + path.sep)) return;
    try {
      if (fs.existsSync(resolvedTarget) && fs.statSync(resolvedTarget).isFile()) {
        fs.unlinkSync(resolvedTarget);
      }
    } catch {
      // Non-fatal cleanup
    }
  }

  // ---------------- PERSISTENT UPLOADED MEDIA ----------------
  router.get('/uploads/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename || '').trim();
    if (!SAFE_UPLOAD_FILENAME_REGEX.test(filename)) {
      res.status(400).json({ error: 'Invalid image filename.' });
      return;
    }
    const resolvedUploadsRoot = path.resolve(UPLOADS_DIR);
    const resolvedFile = path.resolve(resolvedUploadsRoot, filename);
    if (!resolvedFile.startsWith(resolvedUploadsRoot + path.sep)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    if (!fs.existsSync(resolvedFile) || !fs.statSync(resolvedFile).isFile()) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    const ext = path.extname(filename).slice(1).toLowerCase();
    res.setHeader('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolvedFile);
  });

  // ---------------- HEALTH CHECK ----------------
  router.get('/health', (_req: Request, res: Response) => {
    const settings = getSystemSettings();
    const row = db.prepare('SELECT 1 as ok').get() as { ok: number } | undefined;
    const storage = getStorageInfo();
    res.json({
      status: 'ok',
      database: row?.ok === 1 ? 'connected' : 'error',
      storage: {
        data_dir: storage.data_dir,
        source: storage.source,
        migrated_from_legacy: storage.migrated_from_legacy,
      },
      scheduler_enabled: Number(settings.scheduler_enabled) === 1,
      bot_configured: Boolean(getBotToken()),
      timestamp: new Date().toISOString(),
    });
  });

  // ---------------- AUTH ROUTES ----------------
  router.get('/auth/status', (_req: Request, res: Response) => {
    res.json(getAuthStatus());
  });

  router.post('/auth/setup', rateLimit('auth_setup', 10, 15 * 60 * 1000), (req: Request, res: Response) => {
    if (isEnvAdminConfigured()) {
      res.status(403).json({ error: 'Admin credentials are managed via environment variables.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
    if (existing) {
      res.status(409).json({ error: 'Owner account has already been claimed.' });
      return;
    }

    const { username, password } = req.body as { username?: string; password?: string };
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password || '');

    if (cleanUser.length < 3 || cleanUser.length > 64) {
      res.status(400).json({ error: 'Username must be between 3 and 64 characters.' });
      return;
    }
    if (cleanPass.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const passHash = hashPassword(cleanPass);
    try {
      db.prepare('INSERT INTO admin_credentials (id, username, password_hash) VALUES (1, ?, ?)').run(cleanUser, passHash);
    } catch {
      res.status(409).json({ error: 'Owner account already exists.' });
      return;
    }

    const ip = getClientIp(req);
    const session = createAdminSession(cleanUser, ip, String(req.headers['user-agent'] || ''));
    writeAuditLog(cleanUser, 'owner_account_claimed', 'admin_credentials', '1', {}, ip);

    res.status(201).json({
      username: cleanUser,
      token: session.token,
      csrf_token: session.csrfToken,
      expires_at: session.expiresAt,
    });
  });

  router.post('/auth/login', rateLimit('auth_login', 12, 15 * 60 * 1000), (req: Request, res: Response) => {
    const authStatus = getAuthStatus();
    if (authStatus.needs_setup) {
      res.status(409).json({ error: 'First-run owner setup required before login.' });
      return;
    }

    const { username, password } = req.body as { username?: string; password?: string };
    const cleanUser = String(username || '').trim();
    const cleanPass = String(password || '');
    const ip = getClientIp(req);

    if (!verifyAdminCredentials(cleanUser, cleanPass)) {
      writeAuditLog(cleanUser || 'unknown', 'login_failed', 'admin_session', '', {}, ip);
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const session = createAdminSession(cleanUser, ip, String(req.headers['user-agent'] || ''));
    writeAuditLog(cleanUser, 'login_success', 'admin_session', '', {}, ip);

    res.json({
      username: cleanUser,
      token: session.token,
      csrf_token: session.csrfToken,
      expires_at: session.expiresAt,
    });
  });

  router.get('/auth/me', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      username: req.adminUser,
      csrf_token: req.csrfToken,
    });
  });

  router.post('/auth/logout', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.sessionId) {
      db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(req.sessionId);
    }
    writeAuditLog(req.adminUser || 'admin', 'logout', 'admin_session', req.sessionId || '', {}, getClientIp(req));
    res.json({ ok: true });
  });

  // ---------------- FIRST-TIME EASY SETUP WIZARD ----------------
  router.get('/setup/status', (_req: Request, res: Response) => {
    const auth = getAuthStatus();
    const settings = getSystemSettings();
    const botToken = getBotToken();
    const monetagSecret = getEffectiveMonetagSecret(settings);
    const ownerId = getEffectiveOwnerId(settings);
    const zoneId = getEffectiveMonetagZoneId(settings);

    res.json({
      setup_completed: Boolean(Number(settings?.setup_completed || 0) === 1),
      setup_step: Number(settings?.setup_step || 1),
      admin_claimed: auth.admin_claimed,
      env_admin_configured: auth.env_configured,
      username_hint: auth.username_hint || '',
      bot_configured: Boolean(botToken),
      bot_username: String(settings?.bot_username || ''),
      bot_token_masked: botToken ? maskSecret(botToken, 6, 4) : '',
      owner_id: ownerId,
      owner_verified: /^\d{5,20}$/.test(ownerId),
      monetag_zone_id: zoneId,
      monetag_secret_set: Boolean(monetagSecret),
      monetag_secret_masked: monetagSecret ? maskSecret(monetagSecret, 4, 4) : '',
      require_postback_secret: Number(settings?.require_postback_secret || 0) === 1,
      encryption_key_env_configured: isEncryptionKeyEnvConfigured(),
      session_secret_env_configured: isSessionSecretEnvConfigured(),
      database_connected: true,
    });
  });

  router.post('/setup/validate-bot', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { bot_token, use_existing } = req.body as { bot_token?: string; use_existing?: boolean };
    const candidate = use_existing ? getBotToken() : String(bot_token || '').trim();

    if (!candidate || !/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(candidate)) {
      res.status(400).json({
        error: 'সঠিক টেলিগ্রাম বট টোকেন দিন (উদাহরণ: 123456789:AAH...)।',
      });
      return;
    }

    try {
      const me = await callTelegramApiWithToken<{ id: number; username: string; first_name: string }>(
        candidate,
        'getMe'
      );
      if (!use_existing && !process.env.TELEGRAM_BOT_TOKEN) {
        const encrypted = encryptSecret(candidate);
        db.prepare(`
          UPDATE system_settings
          SET telegram_bot_token_enc = ?, bot_username = ?, setup_step = MAX(setup_step, 3), updated_at = datetime('now')
          WHERE id = 1
        `).run(encrypted, me.username);
      } else {
        db.prepare(`
          UPDATE system_settings
          SET bot_username = ?, setup_step = MAX(setup_step, 3), updated_at = datetime('now')
          WHERE id = 1
        `).run(me.username);
      }

      startTelegramBotPolling();
      writeAuditLog(
        req.adminUser || 'admin',
        'setup_bot_validated',
        'telegram_bot',
        String(me.id),
        { username: me.username },
        getClientIp(req)
      );

      res.json({
        ok: true,
        bot: me,
        bot_token_masked: maskSecret(candidate, 6, 4),
      });
    } catch (err) {
      res.status(400).json({
        error: `টেলিগ্রাম getMe যাচাই ব্যর্থ হয়েছে: ${err instanceof Error ? err.message : 'Invalid bot token'}`,
      });
    }
  });

  router.post('/setup/validate-owner', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { owner_id, send_test_ping } = req.body as { owner_id?: string; send_test_ping?: boolean };
    const envOwner = (process.env.TELEGRAM_OWNER_ID || '').trim();
    const cleanOwnerId = envOwner || String(owner_id || '').trim();

    if (!/^\d{5,20}$/.test(cleanOwnerId)) {
      res.status(400).json({
        error: 'সঠিক সংখ্যাসূচক টেলিগ্রাম ওনার আইডি দিন (যেমন: 123456789)। @userinfobot থেকে আইডি পেতে পারেন।',
      });
      return;
    }

    let pingSent = false;
    let ownerName = '';
    const botToken = getBotToken();
    if (send_test_ping && botToken) {
      try {
        const chat = await callTelegramApi<{ id: number; first_name?: string; username?: string }>('getChat', {
          chat_id: cleanOwnerId,
        });
        ownerName = chat.username ? `@${chat.username}` : chat.first_name || cleanOwnerId;
        await callTelegramApi('sendMessage', {
          chat_id: cleanOwnerId,
          text: '✅ TelePulse Setup Verification: আপনার টেলিগ্রাম ওনার আইডি সফলভাবে যাচাই হয়েছে!',
        });
        pingSent = true;
      } catch (err) {
        res.status(400).json({
          error: `ওনার আইডিতে বার্তা পাঠানো যায়নি: ${err instanceof Error ? err.message : 'Start your bot first with /start'}`,
        });
        return;
      }
    }

    if (!envOwner) {
      db.prepare(`
        UPDATE system_settings
        SET telegram_owner_id = ?, setup_step = MAX(setup_step, 4), updated_at = datetime('now')
        WHERE id = 1
      `).run(cleanOwnerId);
    } else {
      db.prepare(`
        UPDATE system_settings
        SET setup_step = MAX(setup_step, 4), updated_at = datetime('now')
        WHERE id = 1
      `).run();
    }

    writeAuditLog(
      req.adminUser || 'admin',
      'setup_owner_validated',
      'system_settings',
      '1',
      { owner_id: cleanOwnerId, pingSent },
      getClientIp(req)
    );

    res.json({
      ok: true,
      owner_id: cleanOwnerId,
      owner_name: ownerName,
      ping_sent: pingSent,
    });
  });

  router.post('/setup/monetag', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const {
      monetag_zone_id,
      monetag_postback_secret,
      require_postback_secret = true,
      generate_secret = false,
    } = req.body as {
      monetag_zone_id?: string;
      monetag_postback_secret?: string;
      require_postback_secret?: boolean;
      generate_secret?: boolean;
    };

    const envZone = (process.env.MONETAG_ZONE_ID || '').trim();
    const envSecret = (process.env.MONETAG_POSTBACK_SECRET || '').trim();

    const cleanZone = envZone || String(monetag_zone_id || '').trim();
    if (!/^\d{4,15}$/.test(cleanZone)) {
      res.status(400).json({
        error: 'সঠিক Monetag Zone ID দিন (শুধুমাত্র সংখ্যা, যেমন: 8912345)।',
      });
      return;
    }

    const currentSettings = getSystemSettings();
    let finalSecret = '';
    if (envSecret) {
      finalSecret = envSecret;
    } else if (generate_secret) {
      finalSecret = crypto.randomBytes(20).toString('hex');
    } else if (monetag_postback_secret && String(monetag_postback_secret).trim()) {
      finalSecret = String(monetag_postback_secret).trim();
    } else {
      finalSecret = getEffectiveMonetagSecret(currentSettings);
    }

    if (require_postback_secret && finalSecret.length < 8) {
      res.status(400).json({
        error: 'নিরাপদ Postback Secret কমপক্ষে ৮ অক্ষরের হতে হবে অথবা অটো-জেনারেট ব্যবহার করুন।',
      });
      return;
    }

    const encSecret = envSecret
      ? String(currentSettings.monetag_postback_secret_enc || '')
      : finalSecret
      ? encryptSecret(finalSecret)
      : '';
    db.prepare(`
      UPDATE system_settings
      SET monetag_zone_id = ?,
          monetag_postback_secret = '',
          monetag_postback_secret_enc = ?,
          require_postback_secret = ?,
          setup_step = MAX(setup_step, 5),
          updated_at = datetime('now')
      WHERE id = 1
    `).run(
      envZone ? String(currentSettings.monetag_zone_id || '') : cleanZone,
      encSecret,
      require_postback_secret ? 1 : 0
    );

    writeAuditLog(req.adminUser || 'admin', 'setup_monetag_saved', 'system_settings', '1', { zone_id: cleanZone }, getClientIp(req));

    res.json({
      ok: true,
      monetag_zone_id: cleanZone,
      monetag_secret_set: Boolean(finalSecret),
      monetag_secret_masked: finalSecret ? maskSecret(finalSecret, 4, 4) : '',
      // Returned once immediately upon creation/rotation so user can paste it into Monetag dashboard
      generated_secret_once: !envSecret && generate_secret ? finalSecret : undefined,
    });
  });

  router.post('/setup/complete', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const auth = getAuthStatus();
    const settings = getSystemSettings();
    const botToken = getBotToken();
    const ownerId = getEffectiveOwnerId(settings);
    const zoneId = getEffectiveMonetagZoneId(settings);

    if (!auth.admin_claimed) {
      res.status(400).json({ error: 'প্রথমে অ্যাডমিন অ্যাকাউন্ট তৈরি করুন।' });
      return;
    }
    if (!botToken) {
      res.status(400).json({ error: 'টেলিগ্রাম বট টোকেন যাচাই করা হয়নি।' });
      return;
    }
    if (!/^\d{5,20}$/.test(ownerId)) {
      res.status(400).json({ error: 'টেলিগ্রাম ওনার আইডি যাচাই করা হয়নি।' });
      return;
    }
    if (!/^\d{4,15}$/.test(zoneId)) {
      res.status(400).json({ error: 'Monetag Zone ID কনফিগার করা হয়নি।' });
      return;
    }

    db.prepare(`
      UPDATE system_settings
      SET setup_completed = 1, setup_step = 6, updated_at = datetime('now')
      WHERE id = 1
    `).run();

    startTelegramBotPolling();
    writeAuditLog(req.adminUser || 'admin', 'setup_completed', 'system_settings', '1', {}, getClientIp(req));

    res.json({ ok: true, setup_completed: true });
  });

  // ---------------- ANALYTICS OVERVIEW ----------------
  router.get('/analytics/overview', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const destActive = (db.prepare('SELECT COUNT(*) as c FROM destinations WHERE is_active = 1').get() as { c: number }).c;
    const destTotal = (db.prepare('SELECT COUNT(*) as c FROM destinations').get() as { c: number }).c;
    const templateTotal = (db.prepare('SELECT COUNT(*) as c FROM templates').get() as { c: number }).c;
    const templateActive = (db.prepare('SELECT COUNT(*) as c FROM templates WHERE is_active = 1').get() as { c: number }).c;
    const queuePending = (db.prepare("SELECT COUNT(*) as c FROM posting_queue WHERE status IN ('pending', 'processing')").get() as { c: number }).c;
    const queueFailed = (db.prepare("SELECT COUNT(*) as c FROM posting_queue WHERE status = 'failed'").get() as { c: number }).c;
    const postsPublished = (db.prepare("SELECT COUNT(*) as c FROM posting_history WHERE status IN ('published', 'deleted')").get() as { c: number }).c;
    const postsDeleted = (db.prepare("SELECT COUNT(*) as c FROM posting_history WHERE status = 'deleted'").get() as { c: number }).c;
    const visitorsTotal = (db.prepare('SELECT COUNT(*) as c FROM visitors').get() as { c: number }).c;
    const step1Reached = (db.prepare('SELECT COUNT(*) as c FROM visitors WHERE steps_completed >= 1').get() as { c: number }).c;
    const step2Reached = (db.prepare('SELECT COUNT(*) as c FROM visitors WHERE steps_completed >= 2').get() as { c: number }).c;
    const step3Reached = (db.prepare('SELECT COUNT(*) as c FROM visitors WHERE steps_completed >= 3').get() as { c: number }).c;
    const entitledCount = (db.prepare('SELECT COUNT(*) as c FROM visitors WHERE entitlement_granted = 1 AND entitlement_revoked = 0').get() as { c: number }).c;
    const revokedCount = (db.prepare('SELECT COUNT(*) as c FROM visitors WHERE entitlement_revoked = 1').get() as { c: number }).c;
    const postbacksAccepted = (db.prepare('SELECT COUNT(*) as c FROM postback_events WHERE accepted = 1').get() as { c: number }).c;
    const postbacksRejected = (db.prepare('SELECT COUNT(*) as c FROM postback_events WHERE accepted = 0').get() as { c: number }).c;
    const referralsTotal = (db.prepare('SELECT COUNT(*) as c FROM referrals').get() as { c: number }).c;
    const referralsQualified = (db.prepare("SELECT COUNT(*) as c FROM referrals WHERE status = 'qualified'").get() as { c: number }).c;

    const recentActivity = db
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12')
      .all();

    const dailyPosts = db
      .prepare(`
        SELECT date(published_at) as day,
               SUM(CASE WHEN status IN ('published','deleted') THEN 1 ELSE 0 END) as published,
               SUM(CASE WHEN status = 'deleted' THEN 1 ELSE 0 END) as deleted
        FROM posting_history
        WHERE published_at >= datetime('now', '-14 days')
        GROUP BY date(published_at)
        ORDER BY day ASC
      `)
      .all();

    res.json({
      destinations: { active: destActive, total: destTotal },
      templates: { active: templateActive, total: templateTotal },
      queue: { pending: queuePending, failed: queueFailed },
      posts: { published: postsPublished, deleted: postsDeleted },
      visitors: {
        total: visitorsTotal,
        step1: step1Reached,
        step2: step2Reached,
        step3: step3Reached,
        entitled: entitledCount,
        revoked: revokedCount,
      },
      monetag: {
        accepted_postbacks: postbacksAccepted,
        rejected_postbacks: postbacksRejected,
      },
      referrals: {
        total: referralsTotal,
        qualified: referralsQualified,
      },
      daily_posts: dailyPosts,
      recent_activity: recentActivity,
      tenant: getTenantContext(DEFAULT_TENANT_ID),
    });
  });

  // ---------------- DESTINATIONS (GROUPS & CHANNELS) ----------------
  router.get('/destinations', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM destinations ORDER BY id DESC').all();
    res.json(rows);
  });

  router.post('/destinations', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const {
      chat_id,
      title,
      type,
      is_active = 1,
      posting_interval_minutes = null,
      delete_after_minutes = null,
      access_url = '',
      verify_membership = 0,
    } = req.body as Record<string, unknown>;

    const cleanChatId = String(chat_id || '').trim();
    const cleanTitle = String(title || '').trim();
    const cleanType = type === 'group' ? 'group' : 'channel';
    const cleanUrl = String(access_url || '').trim();

    if (!cleanChatId || !cleanTitle) {
      res.status(400).json({ error: 'Chat ID and title are required.' });
      return;
    }
    if (cleanUrl && !isValidHttpUrl(cleanUrl)) {
      res.status(400).json({ error: 'Access URL must be a valid public HTTP/HTTPS URL.' });
      return;
    }

    const quota = checkTenantQuota(DEFAULT_TENANT_ID, 'destinations');
    if (!quota.allowed) {
      res.status(403).json({ error: `Destination limit reached (${quota.current}/${quota.limit}).` });
      return;
    }

    try {
      const result = db
        .prepare(`
          INSERT INTO destinations (
            tenant_id, chat_id, title, type, is_active, posting_interval_minutes, delete_after_minutes, access_url, verify_membership, next_post_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `)
        .run(
          DEFAULT_TENANT_ID,
          cleanChatId,
          cleanTitle,
          cleanType,
          is_active ? 1 : 0,
          posting_interval_minutes ? Number(posting_interval_minutes) : null,
          delete_after_minutes ? Number(delete_after_minutes) : null,
          cleanUrl,
          verify_membership ? 1 : 0
        );
      const created = db.prepare('SELECT * FROM destinations WHERE id = ?').get(result.lastInsertRowid);
      writeAuditLog(req.adminUser || 'admin', 'destination_created', 'destination', String(result.lastInsertRowid), { chat_id: cleanChatId, title: cleanTitle }, getClientIp(req));
      res.status(201).json(created);
    } catch {
      res.status(409).json({ error: 'A group or channel with this Chat ID already exists.' });
    }
  });

  router.put('/destinations/:id', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM destinations WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Destination not found.' });
      return;
    }

    const {
      chat_id,
      title,
      type,
      is_active,
      posting_interval_minutes,
      delete_after_minutes,
      access_url,
      verify_membership,
    } = req.body as Record<string, unknown>;

    const cleanUrl = String(access_url ?? '').trim();
    if (cleanUrl && !isValidHttpUrl(cleanUrl)) {
      res.status(400).json({ error: 'Access URL must be a valid public HTTP/HTTPS URL.' });
      return;
    }

    db.prepare(`
      UPDATE destinations
      SET chat_id = ?,
          title = ?,
          type = ?,
          is_active = ?,
          posting_interval_minutes = ?,
          delete_after_minutes = ?,
          access_url = ?,
          verify_membership = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      String(chat_id || '').trim(),
      String(title || '').trim(),
      type === 'group' ? 'group' : 'channel',
      is_active ? 1 : 0,
      posting_interval_minutes ? Number(posting_interval_minutes) : null,
      delete_after_minutes ? Number(delete_after_minutes) : null,
      cleanUrl,
      verify_membership ? 1 : 0,
      id
    );

    const updated = db.prepare('SELECT * FROM destinations WHERE id = ?').get(id);
    writeAuditLog(req.adminUser || 'admin', 'destination_updated', 'destination', String(id), { title }, getClientIp(req));
    res.json(updated);
  });

  router.delete('/destinations/:id', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM destinations WHERE id = ?').run(id);
    writeAuditLog(req.adminUser || 'admin', 'destination_deleted', 'destination', String(id), {}, getClientIp(req));
    res.json({ ok: true });
  });

  router.post('/destinations/:id/test', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const dest = db.prepare('SELECT * FROM destinations WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!dest) {
      res.status(404).json({ error: 'Destination not found.' });
      return;
    }
    try {
      const chat = await callTelegramApi<{ id: number; title?: string; type: string }>('getChat', {
        chat_id: String(dest.chat_id),
      });
      res.json({ ok: true, chat });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Telegram connection test failed' });
    }
  });

  // ---------------- TEMPLATES ----------------
  router.get('/templates', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM templates ORDER BY sort_order ASC, id DESC').all();
    res.json(rows);
  });

  router.post('/templates', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const {
      name,
      title,
      caption = '',
      description = '',
      media_type = 'none',
      media_url = '',
      emojis = '',
      inline_buttons_json = '[]',
      is_active = 1,
      sort_order = 0,
    } = req.body as Record<string, unknown>;

    const cleanName = String(name || '').trim();
    const cleanTitle = String(title || '').trim();
    const cleanMediaUrl = String(media_url || '').trim();

    if (!cleanName || !cleanTitle) {
      res.status(400).json({ error: 'Template name and post title are required.' });
      return;
    }
    if (cleanMediaUrl && !isValidHttpUrl(cleanMediaUrl, true)) {
      res.status(400).json({ error: 'Media URL must be a valid HTTP/HTTPS URL or generated asset path.' });
      return;
    }

    const quota = checkTenantQuota(DEFAULT_TENANT_ID, 'templates');
    if (!quota.allowed) {
      res.status(403).json({ error: `Template limit reached (${quota.current}/${quota.limit}).` });
      return;
    }

    const buttonsStr = typeof inline_buttons_json === 'string' ? inline_buttons_json : JSON.stringify(inline_buttons_json || []);
    const result = db
      .prepare(`
        INSERT INTO templates (tenant_id, name, title, caption, description, media_type, media_url, emojis, inline_buttons_json, is_active, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        DEFAULT_TENANT_ID,
        cleanName,
        cleanTitle,
        String(caption || ''),
        String(description || ''),
        ['image', 'video'].includes(String(media_type)) ? String(media_type) : 'none',
        cleanMediaUrl,
        String(emojis || ''),
        buttonsStr,
        is_active ? 1 : 0,
        Number(sort_order || 0)
      );

    const created = db.prepare('SELECT * FROM templates WHERE id = ?').get(result.lastInsertRowid);
    writeAuditLog(req.adminUser || 'admin', 'template_created', 'template', String(result.lastInsertRowid), { name: cleanName }, getClientIp(req));
    res.status(201).json(created);
  });

  router.put('/templates/:id', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }

    const {
      name,
      title,
      caption = '',
      description = '',
      media_type = 'none',
      media_url = '',
      emojis = '',
      inline_buttons_json = '[]',
      is_active = 1,
      sort_order = 0,
    } = req.body as Record<string, unknown>;

    const cleanMediaUrl = String(media_url || '').trim();
    if (cleanMediaUrl && !isValidHttpUrl(cleanMediaUrl, true)) {
      res.status(400).json({ error: 'Media URL must be a valid HTTP/HTTPS URL or generated asset path.' });
      return;
    }

    const buttonsStr = typeof inline_buttons_json === 'string' ? inline_buttons_json : JSON.stringify(inline_buttons_json || []);
    db.prepare(`
      UPDATE templates
      SET name = ?, title = ?, caption = ?, description = ?, media_type = ?, media_url = ?, emojis = ?, inline_buttons_json = ?, is_active = ?, sort_order = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      String(name || '').trim(),
      String(title || '').trim(),
      String(caption || ''),
      String(description || ''),
      ['image', 'video'].includes(String(media_type)) ? String(media_type) : 'none',
      cleanMediaUrl,
      String(emojis || ''),
      buttonsStr,
      is_active ? 1 : 0,
      Number(sort_order || 0),
      id
    );

    const updated = db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
    writeAuditLog(req.adminUser || 'admin', 'template_updated', 'template', String(id), { name }, getClientIp(req));
    res.json(updated);
  });

  router.post('/templates/:id/duplicate', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    const orig = db.prepare('SELECT * FROM templates WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!orig) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    const result = db
      .prepare(`
        INSERT INTO templates (name, title, caption, description, media_type, media_url, emojis, inline_buttons_json, is_active, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        `${orig.name} (Copy)`,
        orig.title,
        orig.caption,
        orig.description,
        orig.media_type,
        orig.media_url,
        orig.emojis,
        orig.inline_buttons_json,
        orig.is_active,
        orig.sort_order
      );
    const created = db.prepare('SELECT * FROM templates WHERE id = ?').get(result.lastInsertRowid);
    writeAuditLog(req.adminUser || 'admin', 'template_duplicated', 'template', String(result.lastInsertRowid), { source_id: id }, getClientIp(req));
    res.status(201).json(created);
  });

  router.delete('/templates/:id', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM templates WHERE id = ?').run(id);
    writeAuditLog(req.adminUser || 'admin', 'template_deleted', 'template', String(id), {}, getClientIp(req));
    res.json({ ok: true });
  });

  // ---------------- MAIN POST MANAGEMENT ----------------
  router.get('/main-posts', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(`
        SELECT d.id as destination_id, d.title as destination_title, d.chat_id, d.type as destination_type,
               m.id, m.title, m.body, m.media_type, m.media_url, m.access_button_label, m.extra_buttons_json,
               m.telegram_message_id, m.is_pinned, m.published_at, m.updated_at
        FROM destinations d
        LEFT JOIN main_posts m ON m.destination_id = d.id
        ORDER BY d.id DESC
      `)
      .all();
    res.json(rows);
  });

  router.put('/main-posts/:destinationId', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const destinationId = Number(req.params.destinationId);
    const dest = db.prepare('SELECT id FROM destinations WHERE id = ?').get(destinationId);
    if (!dest) {
      res.status(404).json({ error: 'Destination not found.' });
      return;
    }

    const {
      title,
      body = '',
      media_type = 'none',
      media_url = '',
      access_button_label = '🔓 অ্যাক্সেস আনলক করুন',
      extra_buttons_json = '[]',
    } = req.body as Record<string, unknown>;

    const cleanMediaUrl = String(media_url || '').trim();
    if (cleanMediaUrl && !isValidHttpUrl(cleanMediaUrl, true)) {
      res.status(400).json({ error: 'Media URL must be a valid HTTP/HTTPS URL or generated asset path.' });
      return;
    }

    const buttonsStr = typeof extra_buttons_json === 'string' ? extra_buttons_json : JSON.stringify(extra_buttons_json || []);

    db.prepare(`
      INSERT INTO main_posts (destination_id, title, body, media_type, media_url, access_button_label, extra_buttons_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(destination_id) DO UPDATE SET
        title = excluded.title,
        body = excluded.body,
        media_type = excluded.media_type,
        media_url = excluded.media_url,
        access_button_label = excluded.access_button_label,
        extra_buttons_json = excluded.extra_buttons_json,
        updated_at = datetime('now')
    `).run(
      destinationId,
      String(title || '').trim(),
      String(body || ''),
      ['image', 'video'].includes(String(media_type)) ? String(media_type) : 'none',
      cleanMediaUrl,
      String(access_button_label || '🔓 অ্যাক্সেস আনলক করুন'),
      buttonsStr
    );

    const saved = db.prepare('SELECT * FROM main_posts WHERE destination_id = ?').get(destinationId);
    writeAuditLog(req.adminUser || 'admin', 'main_post_saved', 'main_post', String(destinationId), {}, getClientIp(req));
    res.json(saved);
  });

  router.post('/main-posts/:destinationId/publish', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const destinationId = Number(req.params.destinationId);
    const dest = db.prepare('SELECT * FROM destinations WHERE id = ?').get(destinationId) as Record<string, unknown> | undefined;
    const post = db.prepare('SELECT * FROM main_posts WHERE destination_id = ?').get(destinationId) as Record<string, unknown> | undefined;
    if (!dest || !post) {
      res.status(404).json({ error: 'Destination or Main Post not configured yet.' });
      return;
    }

    const settings = getSystemSettings();
    const miniAppBase = getEffectiveMiniAppUrl(settings);
    const accessUrl = miniAppBase
      ? `${miniAppBase}${miniAppBase.includes('?') ? '&' : '?'}dest=${destinationId}`
      : '';

    const extraRows = JSON.parse(String(post.extra_buttons_json || '[]')) as InlineButtonItem[][];
    const buttons: InlineButtonItem[][] = [];
    if (accessUrl) {
      buttons.push([{ text: String(post.access_button_label || '🔓 অ্যাক্সেস আনলক করুন'), url: accessUrl }]);
    }
    buttons.push(...extraRows);

    const text = formatTemplateMessage({
      title: String(post.title || ''),
      caption: String(post.body || ''),
    });

    try {
      const result = await sendFormattedPost({
        chatId: String(dest.chat_id),
        text,
        mediaType: String(post.media_type || 'none'),
        mediaUrl: String(post.media_url || ''),
        buttons,
      });

      db.prepare(`
        UPDATE main_posts
        SET telegram_message_id = ?, published_at = datetime('now'), updated_at = datetime('now')
        WHERE destination_id = ?
      `).run(result.message_id, destinationId);

      writeAuditLog(req.adminUser || 'admin', 'main_post_published', 'main_post', String(destinationId), { message_id: result.message_id }, getClientIp(req));
      res.json({ ok: true, telegram_message_id: result.message_id });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to publish main post' });
    }
  });

  router.post('/main-posts/:destinationId/pin', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const destinationId = Number(req.params.destinationId);
    const dest = db.prepare('SELECT * FROM destinations WHERE id = ?').get(destinationId) as Record<string, unknown> | undefined;
    const post = db.prepare('SELECT * FROM main_posts WHERE destination_id = ?').get(destinationId) as Record<string, unknown> | undefined;
    if (!dest || !post || !post.telegram_message_id) {
      res.status(400).json({ error: 'Main post must be published before pinning.' });
      return;
    }
    try {
      await callTelegramApi('pinChatMessage', {
        chat_id: String(dest.chat_id),
        message_id: Number(post.telegram_message_id),
        disable_notification: false,
      });
      db.prepare("UPDATE main_posts SET is_pinned = 1, updated_at = datetime('now') WHERE destination_id = ?").run(destinationId);
      writeAuditLog(req.adminUser || 'admin', 'main_post_pinned', 'main_post', String(destinationId), {}, getClientIp(req));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to pin message' });
    }
  });

  router.post('/main-posts/:destinationId/unpin', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const destinationId = Number(req.params.destinationId);
    const dest = db.prepare('SELECT * FROM destinations WHERE id = ?').get(destinationId) as Record<string, unknown> | undefined;
    const post = db.prepare('SELECT * FROM main_posts WHERE destination_id = ?').get(destinationId) as Record<string, unknown> | undefined;
    if (!dest || !post || !post.telegram_message_id) {
      res.status(400).json({ error: 'Main post message ID not found.' });
      return;
    }
    try {
      await callTelegramApi('unpinChatMessage', {
        chat_id: String(dest.chat_id),
        message_id: Number(post.telegram_message_id),
      });
      db.prepare("UPDATE main_posts SET is_pinned = 0, updated_at = datetime('now') WHERE destination_id = ?").run(destinationId);
      writeAuditLog(req.adminUser || 'admin', 'main_post_unpinned', 'main_post', String(destinationId), {}, getClientIp(req));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to unpin message' });
    }
  });

  // ---------------- QUEUE & AUTO POSTING ----------------
  router.get('/queue', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(`
        SELECT q.*, d.title as destination_title, d.chat_id, t.name as template_name
        FROM posting_queue q
        LEFT JOIN destinations d ON d.id = q.destination_id
        LEFT JOIN templates t ON t.id = q.template_id
        ORDER BY q.id DESC
        LIMIT 150
      `)
      .all();
    res.json(rows);
  });

  router.post('/queue/trigger', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { destination_id, template_id } = req.body as { destination_id?: number; template_id?: number };
    const dest = db.prepare('SELECT * FROM destinations WHERE id = ?').get(Number(destination_id)) as Record<string, unknown> | undefined;
    if (!dest) {
      res.status(404).json({ error: 'Destination not found.' });
      return;
    }

    let chosenTemplateId = template_id ? Number(template_id) : null;
    if (!chosenTemplateId) {
      const activeTemplates = db.prepare('SELECT id FROM templates WHERE is_active = 1 ORDER BY sort_order ASC, id ASC').all() as Array<{ id: number }>;
      if (activeTemplates.length === 0) {
        res.status(400).json({ error: 'No active templates available to post.' });
        return;
      }
      const idx = Number(dest.next_template_index || 0) % activeTemplates.length;
      chosenTemplateId = activeTemplates[idx].id;
    }

    const result = db
      .prepare(`
        INSERT INTO posting_queue (destination_id, template_id, job_type, scheduled_at, status)
        VALUES (?, ?, 'auto_post', datetime('now'), 'pending')
      `)
      .run(dest.id, chosenTemplateId);

    writeAuditLog(req.adminUser || 'admin', 'manual_post_queued', 'posting_queue', String(result.lastInsertRowid), { destination_id: dest.id, template_id: chosenTemplateId }, getClientIp(req));
    await runSchedulerTick();
    res.status(201).json({ ok: true, job_id: result.lastInsertRowid });
  });

  router.post('/queue/:id/retry', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare(`
      UPDATE posting_queue
      SET status = 'pending', attempts = 0, next_retry_at = datetime('now'), locked_by = NULL, locked_at = NULL, updated_at = datetime('now')
      WHERE id = ?
    `).run(id);
    writeAuditLog(req.adminUser || 'admin', 'queue_job_retried', 'posting_queue', String(id), {}, getClientIp(req));
    await runSchedulerTick();
    res.json({ ok: true });
  });

  router.delete('/queue/:id', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare("UPDATE posting_queue SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND status IN ('pending', 'failed')").run(id);
    writeAuditLog(req.adminUser || 'admin', 'queue_job_cancelled', 'posting_queue', String(id), {}, getClientIp(req));
    res.json({ ok: true });
  });

  // ---------------- POSTING & DELETION HISTORY ----------------
  router.get('/history', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const statusFilter = String(req.query.status || '');
    const destFilter = String(req.query.destination_id || '');
    let query = `
      SELECT h.*, d.title as destination_title, d.chat_id
      FROM posting_history h
      LEFT JOIN destinations d ON d.id = h.destination_id
      WHERE 1=1
    `;
    const params: unknown[] = [];
    if (statusFilter && ['published', 'deleted', 'failed'].includes(statusFilter)) {
      query += ' AND h.status = ?';
      params.push(statusFilter);
    }
    if (destFilter && Number.isFinite(Number(destFilter))) {
      query += ' AND h.destination_id = ?';
      params.push(Number(destFilter));
    }
    query += ' ORDER BY h.id DESC LIMIT 200';
    const rows = db.prepare(query).all(...params);
    res.json(rows);
  });

  // ---------------- SETTINGS & BOT / MONETAG CONFIG (MASKED CREDENTIALS) ----------------
  function serializeSafeSettings() {
    const s = getSystemSettings();
    const botToken = getBotToken();
    const monetagSecret = getEffectiveMonetagSecret(s);
    const effectiveOwnerId = getEffectiveOwnerId(s);
    const effectiveZoneId = getEffectiveMonetagZoneId(s);
    const effectiveMiniAppUrl = getEffectiveMiniAppUrl(s);
    const {
      telegram_bot_token_enc: _tEnc,
      monetag_postback_secret: _mPlain,
      monetag_postback_secret_enc: _mEnc,
      instance_key_salt: _salt,
      ...safeFields
    } = s;

    return {
      ...safeFields,
      telegram_owner_id: effectiveOwnerId,
      monetag_zone_id: effectiveZoneId,
      miniapp_url: effectiveMiniAppUrl,
      bot_token_configured: Boolean(botToken),
      bot_token_masked: botToken ? maskSecret(botToken, 6, 4) : '',
      bot_token_source: (process.env.TELEGRAM_BOT_TOKEN || '').trim()
        ? 'env'
        : s.telegram_bot_token_enc
        ? 'encrypted_db'
        : 'none',
      owner_env_configured: Boolean((process.env.TELEGRAM_OWNER_ID || '').trim()),
      monetag_zone_env_configured: Boolean((process.env.MONETAG_ZONE_ID || '').trim()),
      monetag_secret_set: Boolean(monetagSecret),
      monetag_secret_env_configured: Boolean((process.env.MONETAG_POSTBACK_SECRET || '').trim()),
      monetag_postback_secret_masked: monetagSecret ? maskSecret(monetagSecret, 4, 4) : '',
      miniapp_url_env_configured: Boolean((process.env.MINIAPP_URL || '').trim()),
      encryption_key_env_configured: isEncryptionKeyEnvConfigured(),
      session_secret_env_configured: isSessionSecretEnvConfigured(),
      env_admin_configured: isEnvAdminConfigured(),
      storage_info: getStorageInfo(),
      tenant: getTenantContext(DEFAULT_TENANT_ID),
    };
  }

  router.get('/settings', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json(serializeSafeSettings());
  });

  router.post(
    '/miniapp/banner/upload',
    requireAdminAuth,
    rateLimit('miniapp_banner_upload', 30, 60 * 1000),
    (req: AuthenticatedRequest, res: Response) => {
      const { data_url, data_base64 } = req.body as {
        filename?: string;
        data_url?: string;
        data_base64?: string;
      };

      let rawBase64 = '';
      if (typeof data_url === 'string' && data_url.trim()) {
        const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(data_url.trim());
        if (!match) {
          res.status(400).json({ error: 'Only JPG, JPEG, PNG and WebP image uploads are supported.' });
          return;
        }
        rawBase64 = match[2].replace(/\s+/g, '');
      } else if (typeof data_base64 === 'string' && data_base64.trim()) {
        rawBase64 = data_base64.trim().replace(/\s+/g, '');
      } else {
        res.status(400).json({ error: 'Image payload is required.' });
        return;
      }

      if (!/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
        res.status(400).json({ error: 'Invalid base64 image data.' });
        return;
      }

      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.length === 0 || buffer.length > MAX_BANNER_IMAGE_BYTES) {
        res.status(400).json({ error: 'Image size must be between 1 byte and 5 MB.' });
        return;
      }

      const detected = detectImageFormatFromBuffer(buffer);
      if (!detected) {
        res.status(400).json({
          error: 'Unsupported or invalid image file. Only valid JPG, JPEG, PNG and WebP images are allowed.',
        });
        return;
      }

      const safeFilename = `miniapp-banner-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
      const resolvedUploadsRoot = path.resolve(UPLOADS_DIR);
      const resolvedDest = path.resolve(resolvedUploadsRoot, safeFilename);
      if (!resolvedDest.startsWith(resolvedUploadsRoot + path.sep)) {
        res.status(403).json({ error: 'Invalid upload path.' });
        return;
      }

      const current = getSystemSettings();
      const previousBanner = String(current.miniapp_banner_url || '');

      const tmpDest = `${resolvedDest}.uploading-${process.pid}`;
      fs.writeFileSync(tmpDest, buffer);
      fs.renameSync(tmpDest, resolvedDest);

      const nextBannerUrl = `/api/uploads/${safeFilename}`;
      db.prepare("UPDATE system_settings SET miniapp_banner_url = ?, updated_at = datetime('now') WHERE id = 1").run(
        nextBannerUrl
      );

      if (previousBanner && previousBanner !== nextBannerUrl) {
        deleteManagedUploadIfUnused(previousBanner);
      }

      writeAuditLog(
        req.adminUser || 'admin',
        'miniapp_banner_uploaded',
        'system_settings',
        '1',
        { banner_url: nextBannerUrl, bytes: buffer.length, mime: detected.mime },
        getClientIp(req)
      );

      res.status(201).json({
        ok: true,
        banner_url: nextBannerUrl,
        settings: serializeSafeSettings(),
      });
    }
  );

  router.put('/settings', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const current = getSystemSettings();

    const envOwner = (process.env.TELEGRAM_OWNER_ID || '').trim();
    const envZone = (process.env.MONETAG_ZONE_ID || '').trim();
    const envMiniApp = (process.env.MINIAPP_URL || '').trim();
    const envMonetagSecret = (process.env.MONETAG_POSTBACK_SECRET || '').trim();

    const miniappUrl = envMiniApp
      ? String(current.miniapp_url ?? '').trim()
      : String(b.miniapp_url ?? current.miniapp_url ?? '').trim();
    const miniappBannerUrl = String(b.miniapp_banner_url ?? current.miniapp_banner_url ?? '').trim();
    const globalAccessUrl = String(b.global_access_url ?? current.global_access_url ?? '').trim();
    if (miniappUrl && !isValidHttpUrl(miniappUrl)) {
      res.status(400).json({ error: 'Mini App URL must be a valid public HTTP/HTTPS URL.' });
      return;
    }
    if (!isValidBannerImageValue(miniappBannerUrl)) {
      res.status(400).json({
        error: 'Mini App banner image must be a valid public HTTP/HTTPS URL, an uploaded image, or empty/none.',
      });
      return;
    }
    if (globalAccessUrl && !isValidHttpUrl(globalAccessUrl)) {
      res.status(400).json({ error: 'Global Access URL must be a valid public HTTP/HTTPS URL.' });
      return;
    }

    const ownerId = envOwner
      ? String(current.telegram_owner_id ?? '').trim()
      : String(b.telegram_owner_id ?? current.telegram_owner_id ?? '').trim();
    if (ownerId && !/^\d{5,20}$/.test(ownerId)) {
      res.status(400).json({ error: 'Telegram Owner ID must be numeric (5-20 digits).' });
      return;
    }

    const zoneId = envZone
      ? String(current.monetag_zone_id ?? '').trim()
      : String(b.monetag_zone_id ?? current.monetag_zone_id ?? '').trim();

    const intervalMins = Math.max(1, Number(b.global_posting_interval_minutes ?? current.global_posting_interval_minutes ?? 60));
    const deleteMins = Math.max(0, Number(b.global_delete_after_minutes ?? current.global_delete_after_minutes ?? 300));
    const cooldownMins = Math.max(1, Number(b.access_cooldown_minutes ?? current.access_cooldown_minutes ?? 5));

    let nextSecretEnc = String(current.monetag_postback_secret_enc || '');
    const incomingSecret = typeof b.monetag_postback_secret === 'string' ? b.monetag_postback_secret.trim() : '';
    if (incomingSecret && !envMonetagSecret) {
      if (incomingSecret.length < 8) {
        res.status(400).json({ error: 'Monetag Postback Secret must be at least 8 characters.' });
        return;
      }
      nextSecretEnc = encryptSecret(incomingSecret);
    }

    const previousBanner = String(current.miniapp_banner_url || '');

    db.prepare(`
      UPDATE system_settings
      SET global_posting_interval_minutes = ?,
          global_delete_after_minutes = ?,
          scheduler_enabled = ?,
          telegram_owner_id = ?,
          miniapp_url = ?,
          miniapp_title = ?,
          miniapp_subtitle = ?,
          miniapp_banner_url = ?,
          monetag_zone_id = ?,
          monetag_sdk_url = ?,
          monetag_postback_secret = '',
          monetag_postback_secret_enc = ?,
          require_postback_secret = ?,
          global_access_url = ?,
          access_cooldown_minutes = ?,
          referral_enabled = ?,
          require_init_data_in_prod = ?,
          updated_at = datetime('now')
      WHERE id = 1
    `).run(
      intervalMins,
      deleteMins,
      b.scheduler_enabled !== undefined ? (b.scheduler_enabled ? 1 : 0) : Number(current.scheduler_enabled),
      ownerId,
      miniappUrl,
      String(b.miniapp_title ?? current.miniapp_title ?? ''),
      String(b.miniapp_subtitle ?? current.miniapp_subtitle ?? ''),
      miniappBannerUrl,
      zoneId,
      String(b.monetag_sdk_url ?? current.monetag_sdk_url ?? '//libtl.com/sdk.js').trim(),
      nextSecretEnc,
      b.require_postback_secret !== undefined ? (b.require_postback_secret ? 1 : 0) : Number(current.require_postback_secret),
      globalAccessUrl,
      cooldownMins,
      b.referral_enabled !== undefined ? (b.referral_enabled ? 1 : 0) : Number(current.referral_enabled),
      b.require_init_data_in_prod !== undefined ? (b.require_init_data_in_prod ? 1 : 0) : Number(current.require_init_data_in_prod)
    );

    if (previousBanner && previousBanner !== miniappBannerUrl) {
      deleteManagedUploadIfUnused(previousBanner);
    }

    writeAuditLog(req.adminUser || 'admin', 'settings_updated', 'system_settings', '1', {}, getClientIp(req));
    res.json(serializeSafeSettings());
  });

  router.post('/settings/rotate-bot-token', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    if ((process.env.TELEGRAM_BOT_TOKEN || '').trim()) {
      res.status(409).json({ error: 'Bot token is locked to server environment variable TELEGRAM_BOT_TOKEN.' });
      return;
    }
    const { bot_token } = req.body as { bot_token?: string };
    const clean = String(bot_token || '').trim();
    if (!clean || !/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(clean)) {
      res.status(400).json({ error: 'Invalid Telegram Bot Token format.' });
      return;
    }
    try {
      const me = await callTelegramApiWithToken<{ id: number; username: string; first_name: string }>(clean, 'getMe');
      const encrypted = encryptSecret(clean);
      db.prepare(`
        UPDATE system_settings
        SET telegram_bot_token_enc = ?, bot_username = ?, updated_at = datetime('now')
        WHERE id = 1
      `).run(encrypted, me.username);
      startTelegramBotPolling();
      writeAuditLog(req.adminUser || 'admin', 'bot_token_rotated', 'telegram_bot', String(me.id), { username: me.username }, getClientIp(req));
      res.json({ ok: true, bot: me, settings: serializeSafeSettings() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Telegram getMe validation failed' });
    }
  });

  router.post('/settings/rotate-monetag-secret', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    if ((process.env.MONETAG_POSTBACK_SECRET || '').trim()) {
      res.status(409).json({ error: 'Monetag Postback Secret is locked to server environment variable MONETAG_POSTBACK_SECRET.' });
      return;
    }
    const { monetag_postback_secret, generate_random = false } = req.body as {
      monetag_postback_secret?: string;
      generate_random?: boolean;
    };
    const nextSecret = generate_random
      ? crypto.randomBytes(20).toString('hex')
      : String(monetag_postback_secret || '').trim();

    if (nextSecret.length < 8) {
      res.status(400).json({ error: 'Monetag Postback Secret must be at least 8 characters.' });
      return;
    }

    const encrypted = encryptSecret(nextSecret);
    db.prepare(`
      UPDATE system_settings
      SET monetag_postback_secret = '', monetag_postback_secret_enc = ?, require_postback_secret = 1, updated_at = datetime('now')
      WHERE id = 1
    `).run(encrypted);

    writeAuditLog(req.adminUser || 'admin', 'monetag_secret_rotated', 'system_settings', '1', {}, getClientIp(req));
    res.json({
      ok: true,
      new_secret_once: nextSecret,
      settings: serializeSafeSettings(),
    });
  });

  router.post('/settings/rotate-admin-password', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    if (isEnvAdminConfigured()) {
      res.status(409).json({ error: 'Admin password is managed via environment variable ADMIN_PASSWORD.' });
      return;
    }
    const { current_password, new_password } = req.body as { current_password?: string; new_password?: string };
    const row = db
      .prepare('SELECT username, password_hash FROM admin_credentials WHERE id = 1')
      .get() as { username: string; password_hash: string } | undefined;

    if (!row || !verifyPassword(String(current_password || ''), row.password_hash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (!new_password || new_password.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }

    const nextHash = hashPassword(new_password);
    db.prepare("UPDATE admin_credentials SET password_hash = ?, updated_at = datetime('now') WHERE id = 1").run(nextHash);
    if (req.sessionId) {
      db.prepare('DELETE FROM admin_sessions WHERE id != ?').run(req.sessionId);
    }
    writeAuditLog(req.adminUser || 'admin', 'admin_password_rotated', 'admin_credentials', '1', {}, getClientIp(req));
    res.json({ ok: true });
  });

  router.post('/settings/test-bot', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const me = await callTelegramApi<{ id: number; username: string; first_name: string }>('getMe');
      db.prepare("UPDATE system_settings SET bot_username = ?, updated_at = datetime('now') WHERE id = 1").run(me.username);
      writeAuditLog(req.adminUser || 'admin', 'bot_verified', 'telegram_bot', String(me.id), { username: me.username }, getClientIp(req));
      res.json({ ok: true, bot: me });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to connect to Telegram Bot API' });
    }
  });

  // ---------------- MONETAG POSTBACK ENDPOINT (PUBLIC WEBHOOK + ADMIN SIMULATOR) ----------------
  router.get('/monetag/postback', rateLimit('monetag_postback', 120, 60 * 1000), (req: Request, res: Response) => {
    const q = req.query as Record<string, string>;
    const result = processMonetagPostback({
      ymid: String(q.ymid || '').trim(),
      eventType: String(q.event_type || 'reward'),
      rewardEventType: String(q.reward_event_type || ''),
      estimatedPrice: String(q.estimated_price || ''),
      providedSecret: String(q.secret || q.token || q.sig || ''),
      sourceIp: getClientIp(req),
      rawQuery: q,
    });
    res.status(result.httpStatus).json(result.body);
  });

  router.post('/monetag/postback', rateLimit('monetag_postback', 120, 60 * 1000), (req: Request, res: Response) => {
    const q = { ...(req.query as Record<string, string>), ...(req.body as Record<string, string>) };
    const result = processMonetagPostback({
      ymid: String(q.ymid || '').trim(),
      eventType: String(q.event_type || 'reward'),
      rewardEventType: String(q.reward_event_type || ''),
      estimatedPrice: String(q.estimated_price || ''),
      providedSecret: String(q.secret || q.token || q.sig || ''),
      sourceIp: getClientIp(req),
      rawQuery: q,
    });
    res.status(result.httpStatus).json(result.body);
  });

  router.post('/admin/monetag/simulate-postback', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const { ymid, reward_event_type = 'valued', estimated_price = '0.0025' } = req.body as {
      ymid?: string;
      reward_event_type?: string;
      estimated_price?: string;
    };
    const result = processMonetagPostback({
      ymid: String(ymid || '').trim(),
      eventType: 'admin_staging_test',
      rewardEventType: String(reward_event_type),
      estimatedPrice: String(estimated_price),
      providedSecret: '',
      sourceIp: getClientIp(req),
      rawQuery: { ymid, reward_event_type, estimated_price, simulated_by: req.adminUser },
      isAdminSimulation: true,
    });
    writeAuditLog(req.adminUser || 'admin', 'admin_simulated_postback', 'ad_session', String(ymid || ''), { reward_event_type }, getClientIp(req));
    res.status(result.httpStatus).json(result.body);
  });

  // ---------------- AD SESSIONS & POSTBACK HISTORY ----------------
  router.get('/ad-sessions', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(`
        SELECT s.*, v.username, v.first_name
        FROM ad_sessions s
        LEFT JOIN visitors v ON v.telegram_user_id = s.telegram_user_id
        ORDER BY s.id DESC
        LIMIT 200
      `)
      .all();
    res.json(rows);
  });

  router.get('/postbacks', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM postback_events ORDER BY id DESC LIMIT 200').all();
    res.json(rows);
  });

  // ---------------- VISITORS & REFERRALS ----------------
  router.get('/visitors', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(`
        SELECT v.*,
               (SELECT COUNT(*) FROM referrals r WHERE r.referrer_user_id = v.telegram_user_id AND r.status = 'qualified') as qualified_referrals
        FROM visitors v
        ORDER BY v.last_active_at DESC
        LIMIT 200
      `)
      .all();
    res.json(rows);
  });

  router.post('/visitors/:userId/grant', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = String(req.params.userId);
    db.prepare(`
      UPDATE visitors
      SET entitlement_granted = 1, entitlement_revoked = 0, revoked_reason = '', steps_completed = 3
      WHERE telegram_user_id = ?
    `).run(userId);
    writeAuditLog(req.adminUser || 'admin', 'visitor_access_granted', 'visitor', userId, {}, getClientIp(req));
    res.json({ ok: true });
  });

  router.post('/visitors/:userId/revoke', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = String(req.params.userId);
    const { reason = 'Revoked by administrator' } = req.body as { reason?: string };
    db.prepare(`
      UPDATE visitors
      SET entitlement_revoked = 1, revoked_reason = ?
      WHERE telegram_user_id = ?
    `).run(String(reason), userId);
    writeAuditLog(req.adminUser || 'admin', 'visitor_access_revoked', 'visitor', userId, { reason }, getClientIp(req));
    res.json({ ok: true });
  });

  router.get('/referrals', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(`
        SELECT r.*,
               ref.username as referrer_username, ref.first_name as referrer_first_name,
               usr.username as referred_username, usr.first_name as referred_first_name
        FROM referrals r
        LEFT JOIN visitors ref ON ref.telegram_user_id = r.referrer_user_id
        LEFT JOIN visitors usr ON usr.telegram_user_id = r.referred_user_id
        ORDER BY r.id DESC
        LIMIT 200
      `)
      .all();
    res.json(rows);
  });

  // ---------------- AUDIT LOGS ----------------
  router.get('/audit-logs', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 250').all();
    res.json(rows);
  });

  // ---------------- BACKUP & RESTORE (NEVER EXPORTS RAW OR ENCRYPTED CREDENTIALS) ----------------
  router.get('/backup/export', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const rawSettings = db.prepare('SELECT * FROM system_settings WHERE id = 1').get() as Record<string, unknown>;
    const {
      telegram_bot_token_enc: _tEnc,
      monetag_postback_secret: _mPlain,
      monetag_postback_secret_enc: _mEnc,
      instance_key_salt: _salt,
      ...safeSettings
    } = rawSettings || {};

    const snapshot = {
      exported_at: new Date().toISOString(),
      version: 1,
      system_settings: safeSettings,
      destinations: db.prepare('SELECT * FROM destinations ORDER BY id ASC').all(),
      templates: db.prepare('SELECT * FROM templates ORDER BY id ASC').all(),
      main_posts: db.prepare('SELECT * FROM main_posts ORDER BY id ASC').all(),
      visitors: db.prepare('SELECT * FROM visitors ORDER BY id ASC').all(),
      referrals: db.prepare('SELECT * FROM referrals ORDER BY id ASC').all(),
      ad_sessions: db.prepare('SELECT * FROM ad_sessions ORDER BY id ASC').all(),
      posting_history: db.prepare('SELECT * FROM posting_history ORDER BY id ASC').all(),
    };
    writeAuditLog(req.adminUser || 'admin', 'backup_exported', 'system', 'snapshot', {}, getClientIp(req));
    res.setHeader('Content-Disposition', `attachment; filename="telepulse-backup-${Date.now()}.json"`);
    res.json(snapshot);
  });

  router.post('/backup/restore', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const payload = req.body as Record<string, unknown>;
    if (!payload || typeof payload !== 'object' || payload.version !== 1) {
      res.status(400).json({ error: 'Invalid backup snapshot format.' });
      return;
    }

    const destinations = Array.isArray(payload.destinations) ? (payload.destinations as Array<Record<string, unknown>>) : [];
    const templates = Array.isArray(payload.templates) ? (payload.templates as Array<Record<string, unknown>>) : [];
    const mainPosts = Array.isArray(payload.main_posts) ? (payload.main_posts as Array<Record<string, unknown>>) : [];

    db.exec('BEGIN IMMEDIATE');
    try {
      if (payload.system_settings && typeof payload.system_settings === 'object') {
        const s = payload.system_settings as Record<string, unknown>;
        const currentSettings = getSystemSettings();
        const envOwner = (process.env.TELEGRAM_OWNER_ID || '').trim();
        const envZone = (process.env.MONETAG_ZONE_ID || '').trim();
        const envMiniApp = (process.env.MINIAPP_URL || '').trim();
        const nextOwnerId = envOwner
          ? String(currentSettings.telegram_owner_id || '')
          : String(s.telegram_owner_id ?? '').trim() || String(currentSettings.telegram_owner_id || '');
        const nextMiniAppUrl = envMiniApp
          ? String(currentSettings.miniapp_url || '')
          : String(s.miniapp_url ?? '').trim() || String(currentSettings.miniapp_url || '');
        const nextZoneId = envZone
          ? String(currentSettings.monetag_zone_id || '')
          : String(s.monetag_zone_id ?? '').trim() || String(currentSettings.monetag_zone_id || '');
        const restoredBanner = String(s.miniapp_banner_url ?? '').trim();
        const nextBanner = restoredBanner
          ? isValidBannerImageValue(restoredBanner)
            ? restoredBanner
            : String(currentSettings.miniapp_banner_url || '')
          : String(currentSettings.miniapp_banner_url || '');

        db.prepare(`
          UPDATE system_settings
          SET global_posting_interval_minutes = ?,
              global_delete_after_minutes = ?,
              scheduler_enabled = ?,
              telegram_owner_id = ?,
              miniapp_url = ?,
              miniapp_title = ?,
              miniapp_subtitle = ?,
              miniapp_banner_url = ?,
              monetag_zone_id = ?,
              monetag_sdk_url = ?,
              global_access_url = ?,
              access_cooldown_minutes = ?,
              referral_enabled = ?,
              updated_at = datetime('now')
          WHERE id = 1
        `).run(
          Number(s.global_posting_interval_minutes || 60),
          Number(s.global_delete_after_minutes || 300),
          Number(s.scheduler_enabled ?? 1),
          nextOwnerId,
          nextMiniAppUrl,
          String(s.miniapp_title ?? currentSettings.miniapp_title ?? ''),
          String(s.miniapp_subtitle ?? currentSettings.miniapp_subtitle ?? ''),
          nextBanner,
          nextZoneId,
          String(s.monetag_sdk_url || currentSettings.monetag_sdk_url || '//libtl.com/sdk.js'),
          String(s.global_access_url ?? currentSettings.global_access_url ?? ''),
          Number(s.access_cooldown_minutes || 5),
          Number(s.referral_enabled ?? 1)
        );
      }

      db.prepare('DELETE FROM main_posts').run();
      db.prepare('DELETE FROM templates').run();
      db.prepare('DELETE FROM destinations').run();

      for (const d of destinations) {
        db.prepare(`
          INSERT INTO destinations (id, chat_id, title, type, is_active, posting_interval_minutes, delete_after_minutes, access_url, verify_membership)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          Number(d.id),
          String(d.chat_id),
          String(d.title),
          d.type === 'group' ? 'group' : 'channel',
          Number(d.is_active ?? 1),
          d.posting_interval_minutes ? Number(d.posting_interval_minutes) : null,
          d.delete_after_minutes ? Number(d.delete_after_minutes) : null,
          String(d.access_url || ''),
          Number(d.verify_membership ?? 0)
        );
      }

      for (const t of templates) {
        db.prepare(`
          INSERT INTO templates (id, name, title, caption, description, media_type, media_url, emojis, inline_buttons_json, is_active, sort_order)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          Number(t.id),
          String(t.name),
          String(t.title),
          String(t.caption || ''),
          String(t.description || ''),
          String(t.media_type || 'none'),
          String(t.media_url || ''),
          String(t.emojis || ''),
          String(t.inline_buttons_json || '[]'),
          Number(t.is_active ?? 1),
          Number(t.sort_order ?? 0)
        );
      }

      for (const m of mainPosts) {
        db.prepare(`
          INSERT INTO main_posts (destination_id, title, body, media_type, media_url, access_button_label, extra_buttons_json)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          Number(m.destination_id),
          String(m.title),
          String(m.body || ''),
          String(m.media_type || 'none'),
          String(m.media_url || ''),
          String(m.access_button_label || '🔓 অ্যাক্সেস আনলক করুন'),
          String(m.extra_buttons_json || '[]')
        );
      }

      db.exec('COMMIT');
      writeAuditLog(req.adminUser || 'admin', 'backup_restored', 'system', 'snapshot', { destinations: destinations.length, templates: templates.length }, getClientIp(req));
      res.json({ ok: true, restored_destinations: destinations.length, restored_templates: templates.length });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed' });
    }
  });

  // ---------------- MINI APP ROUTES ----------------
  router.post('/miniapp/preview-session', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const { telegram_user_id = '900001', first_name = 'পরীক্ষামূলক ভিজিটর' } = req.body as {
      telegram_user_id?: string;
      first_name?: string;
    };
    const token = createMiniAppPreviewToken(String(telegram_user_id), String(first_name));
    res.json({ preview_token: token, telegram_user_id: String(telegram_user_id) });
  });

  router.post('/miniapp/session', rateLimit('miniapp_session', 60, 60 * 1000), requireMiniAppAuth, (req: MiniAppRequest, res: Response) => {
    const tgUser = req.tgUser!;
    const { dest_id, start_param } = req.body as { dest_id?: number; start_param?: string };
    const effectiveStartParam = start_param || req.startParam || '';

    let visitor = db
      .prepare('SELECT * FROM visitors WHERE telegram_user_id = ?')
      .get(tgUser.id) as Record<string, unknown> | undefined;

    if (!visitor) {
      const refCode = sha256(`${tgUser.id}:${Date.now()}`).slice(0, 10);
      let referredByUserId: string | null = null;

      if (effectiveStartParam.startsWith('ref_')) {
        const code = effectiveStartParam.slice(4).trim();
        const referrer = db
          .prepare('SELECT telegram_user_id FROM visitors WHERE referral_code = ?')
          .get(code) as { telegram_user_id: string } | undefined;
        if (referrer && referrer.telegram_user_id !== tgUser.id) {
          referredByUserId = referrer.telegram_user_id;
        }
      }

      db.prepare(`
        INSERT INTO visitors (telegram_user_id, username, first_name, last_name, language_code, referral_code, referred_by_user_id, last_destination_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        tgUser.id,
        tgUser.username,
        tgUser.first_name,
        tgUser.last_name,
        tgUser.language_code,
        refCode,
        referredByUserId,
        dest_id ? Number(dest_id) : null
      );

      if (referredByUserId) {
        db.prepare(`
          INSERT OR IGNORE INTO referrals (referrer_user_id, referred_user_id, status)
          VALUES (?, ?, 'pending')
        `).run(referredByUserId, tgUser.id);
      }

      visitor = db.prepare('SELECT * FROM visitors WHERE telegram_user_id = ?').get(tgUser.id) as Record<string, unknown>;
    } else {
      db.prepare(`
        UPDATE visitors
        SET username = ?,
            first_name = ?,
            last_name = ?,
            last_destination_id = COALESCE(?, last_destination_id),
            last_active_at = datetime('now')
        WHERE telegram_user_id = ?
      `).run(tgUser.username, tgUser.first_name, tgUser.last_name, dest_id ? Number(dest_id) : null, tgUser.id);
      visitor = db.prepare('SELECT * FROM visitors WHERE telegram_user_id = ?').get(tgUser.id) as Record<string, unknown>;
    }

    const settings = getSystemSettings();
    const referralStats = db
      .prepare('SELECT COUNT(*) as total, SUM(CASE WHEN status = \'qualified\' THEN 1 ELSE 0 END) as qualified FROM referrals WHERE referrer_user_id = ?')
      .get(tgUser.id) as { total: number; qualified: number | null };

    const isGranted = Number(visitor.entitlement_granted) === 1 && Number(visitor.entitlement_revoked) === 0;
    const accessInfo = isGranted ? resolveAccessLinkForVisitor(visitor) : { access_url: '', destination_title: '', available: false };

    let cooldownRemainingSeconds = 0;
    if (visitor.cooldown_until) {
      const remaining = Math.floor((new Date(String(visitor.cooldown_until)).getTime() - Date.now()) / 1000);
      if (remaining > 0) cooldownRemainingSeconds = remaining;
    }

    res.json({
      visitor: {
        telegram_user_id: visitor.telegram_user_id,
        first_name: visitor.first_name,
        username: visitor.username,
        steps_completed: Number(visitor.steps_completed || 0),
        entitlement_granted: Number(visitor.entitlement_granted) === 1,
        entitlement_revoked: Number(visitor.entitlement_revoked) === 1,
        revoked_reason: visitor.revoked_reason || '',
        referral_code: visitor.referral_code,
        is_preview_sandbox: Boolean(tgUser.is_preview_sandbox),
      },
      config: {
        miniapp_title: settings.miniapp_title,
        miniapp_subtitle: settings.miniapp_subtitle,
        miniapp_banner_url: String(settings.miniapp_banner_url || ''),
        monetag_zone_id: getEffectiveMonetagZoneId(settings),
        monetag_sdk_url: settings.monetag_sdk_url,
        referral_enabled: Number(settings.referral_enabled) === 1,
        bot_username: settings.bot_username,
        access_cooldown_minutes: Number(settings.access_cooldown_minutes || 5),
      },
      referrals: {
        total: referralStats.total || 0,
        qualified: referralStats.qualified || 0,
      },
      access: {
        unlocked: isGranted,
        available: accessInfo.available,
        access_url: accessInfo.available ? accessInfo.access_url : '',
        destination_title: accessInfo.destination_title,
        cooldown_remaining_seconds: cooldownRemainingSeconds,
      },
    });
  });

  router.post('/miniapp/ad-session', rateLimit('miniapp_ad', 30, 60 * 1000), requireMiniAppAuth, (req: MiniAppRequest, res: Response) => {
    const tgUser = req.tgUser!;
    const visitor = db.prepare('SELECT * FROM visitors WHERE telegram_user_id = ?').get(tgUser.id) as Record<string, unknown> | undefined;
    if (!visitor) {
      res.status(404).json({ error: 'Visitor session not initialized.' });
      return;
    }
    if (Number(visitor.entitlement_revoked) === 1) {
      res.status(403).json({ error: 'আপনার অ্যাক্সেস অ্যাডমিন কর্তৃক বাতিল করা হয়েছে।' });
      return;
    }

    const completed = Number(visitor.steps_completed || 0);
    if (completed >= 3) {
      res.status(400).json({ error: 'সকল ভেরিফিকেশন ধাপ ইতিমধ্যেই সম্পন্ন হয়েছে।' });
      return;
    }

    const nextStep = completed + 1;
    const settings = getSystemSettings();
    const effectiveZoneId = getEffectiveMonetagZoneId(settings);
    const ymid = crypto.randomUUID();

    db.prepare(`
      INSERT INTO ad_sessions (ymid, telegram_user_id, step_number, zone_id, status)
      VALUES (?, ?, ?, ?, 'created')
    `).run(ymid, tgUser.id, nextStep, effectiveZoneId);

    res.status(201).json({
      ymid,
      step_number: nextStep,
      zone_id: effectiveZoneId,
    });
  });

  router.post('/miniapp/ad-status', requireMiniAppAuth, (req: MiniAppRequest, res: Response) => {
    const tgUser = req.tgUser!;
    const { ymid, status } = req.body as { ymid?: string; status?: string };
    if (!ymid || !['sdk_completed', 'failed', 'unavailable'].includes(String(status))) {
      res.status(400).json({ error: 'Invalid ad status report.' });
      return;
    }

    // Security invariant: frontend can NEVER set postback_verified or alter visitor.steps_completed
    db.prepare(`
      UPDATE ad_sessions
      SET status = ?, updated_at = datetime('now')
      WHERE ymid = ? AND telegram_user_id = ? AND status IN ('created', 'sdk_completed')
    `).run(status, ymid, tgUser.id);

    res.json({ ok: true });
  });

  router.get('/miniapp/status', requireMiniAppAuth, async (req: MiniAppRequest, res: Response) => {
    const tgUser = req.tgUser!;
    const ymid = String(req.query.ymid || '');
    const visitor = db.prepare('SELECT * FROM visitors WHERE telegram_user_id = ?').get(tgUser.id) as Record<string, unknown> | undefined;
    if (!visitor) {
      res.status(404).json({ error: 'Visitor not found.' });
      return;
    }

    let adSessionStatus: string | null = null;
    if (ymid) {
      const adSession = db
        .prepare('SELECT status FROM ad_sessions WHERE ymid = ? AND telegram_user_id = ?')
        .get(ymid, tgUser.id) as { status: string } | undefined;
      adSessionStatus = adSession?.status || null;
    }

    const isGranted = Number(visitor.entitlement_granted) === 1 && Number(visitor.entitlement_revoked) === 0;
    let accessInfo = { access_url: '', destination_title: '', available: false };
    let membershipVerified = true;

    if (isGranted) {
      accessInfo = resolveAccessLinkForVisitor(visitor);
      if (visitor.last_destination_id) {
        const dest = db
          .prepare('SELECT chat_id, verify_membership FROM destinations WHERE id = ?')
          .get(visitor.last_destination_id) as { chat_id: string; verify_membership: number } | undefined;
        if (dest && dest.verify_membership === 1 && !tgUser.is_preview_sandbox) {
          membershipVerified = await checkUserMembership(dest.chat_id, tgUser.id);
        }
      }
    }

    let cooldownRemainingSeconds = 0;
    if (visitor.cooldown_until) {
      const remaining = Math.floor((new Date(String(visitor.cooldown_until)).getTime() - Date.now()) / 1000);
      if (remaining > 0) cooldownRemainingSeconds = remaining;
    }

    res.json({
      steps_completed: Number(visitor.steps_completed || 0),
      entitlement_granted: Number(visitor.entitlement_granted) === 1,
      entitlement_revoked: Number(visitor.entitlement_revoked) === 1,
      revoked_reason: visitor.revoked_reason || '',
      ad_session_status: adSessionStatus,
      access: {
        unlocked: isGranted,
        available: accessInfo.available,
        access_url: accessInfo.available ? accessInfo.access_url : '',
        destination_title: accessInfo.destination_title,
        membership_verified: membershipVerified,
        cooldown_remaining_seconds: cooldownRemainingSeconds,
      },
    });
  });

  router.post('/miniapp/retry-access', requireMiniAppAuth, (req: MiniAppRequest, res: Response) => {
    const tgUser = req.tgUser!;
    const visitor = db.prepare('SELECT * FROM visitors WHERE telegram_user_id = ?').get(tgUser.id) as Record<string, unknown> | undefined;
    if (!visitor) {
      res.status(404).json({ error: 'Visitor not found.' });
      return;
    }

    const isGranted = Number(visitor.entitlement_granted) === 1 && Number(visitor.entitlement_revoked) === 0;
    if (!isGranted) {
      res.status(403).json({ error: 'প্রথমে ৩টি ভেরিফিকেশন ধাপ সম্পন্ন করুন।' });
      return;
    }

    // Check server-side 5-minute cooldown
    if (visitor.cooldown_until) {
      const remaining = Math.floor((new Date(String(visitor.cooldown_until)).getTime() - Date.now()) / 1000);
      if (remaining > 0) {
        res.status(429).json({
          available: false,
          cooldown_remaining_seconds: remaining,
          message: 'অনুগ্রহ করে কুলডাউন সময় শেষ হওয়া পর্যন্ত অপেক্ষা করুন।',
        });
        return;
      }
    }

    const accessInfo = resolveAccessLinkForVisitor(visitor);
    if (accessInfo.available) {
      db.prepare('UPDATE visitors SET cooldown_until = NULL WHERE telegram_user_id = ?').run(tgUser.id);
      res.json({
        available: true,
        access_url: accessInfo.access_url,
        destination_title: accessInfo.destination_title,
        cooldown_remaining_seconds: 0,
      });
      return;
    }

    // Link still unavailable -> enforce server-side 5-minute cooldown
    const settings = getSystemSettings();
    const cooldownMinutes = Math.max(1, Number(settings.access_cooldown_minutes || 5));
    const cooldownUntil = new Date(Date.now() + cooldownMinutes * 60 * 1000).toISOString();
    db.prepare('UPDATE visitors SET cooldown_until = ? WHERE telegram_user_id = ?').run(cooldownUntil, tgUser.id);

    res.json({
      available: false,
      access_url: '',
      cooldown_remaining_seconds: cooldownMinutes * 60,
    });
  });

  return router;
}
