import { db, getSystemSettings, writeAuditLog } from './db.ts';
import { decryptSecret } from './security.ts';

export interface InlineButtonItem {
  text: string;
  url?: string;
  web_app?: { url: string };
}

export class TelegramApiError extends Error {
  statusCode: number;
  retryAfterSeconds?: number;

  constructor(message: string, statusCode: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'TelegramApiError';
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function getBotToken(): string {
  const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (envToken) return envToken;
  const settings = getSystemSettings();
  const enc = String(settings?.telegram_bot_token_enc || '').trim();
  return enc ? decryptSecret(enc) : '';
}

export async function callTelegramApiWithToken<T = unknown>(
  token: string,
  method: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new TelegramApiError('Telegram Bot Token is not configured.', 400);
  }

  const url = `https://api.telegram.org/bot${cleanToken}/${method}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  const data = (await res.json()) as {
    ok: boolean;
    result?: T;
    description?: string;
    error_code?: number;
    parameters?: { retry_after?: number };
  };

  if (!data.ok) {
    const retryAfter = data.parameters?.retry_after;
    throw new TelegramApiError(
      data.description || `Telegram API error on ${method}`,
      data.error_code || res.status || 500,
      retryAfter
    );
  }

  return data.result as T;
}

export async function callTelegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  return callTelegramApiWithToken<T>(getBotToken(), method, payload);
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatTemplateMessage(template: {
  title: string;
  caption?: string;
  description?: string;
  emojis?: string;
}): string {
  const parts: string[] = [];
  const emojiPrefix = template.emojis ? `${template.emojis.trim()} ` : '';
  if (template.title) {
    parts.push(`<b>${emojiPrefix}${escapeHtml(template.title)}</b>`);
  }
  if (template.caption) {
    parts.push(escapeHtml(template.caption));
  }
  if (template.description) {
    parts.push(escapeHtml(template.description));
  }
  return parts.join('\n\n');
}

export function buildInlineKeyboard(rows: InlineButtonItem[][]): { inline_keyboard: InlineButtonItem[][] } | undefined {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  const cleaned = rows
    .map((row) =>
      Array.isArray(row)
        ? row.filter((btn) => btn && btn.text && (btn.url || btn.web_app?.url))
        : []
    )
    .filter((row) => row.length > 0);
  if (cleaned.length === 0) return undefined;
  return { inline_keyboard: cleaned };
}

export async function sendFormattedPost(params: {
  chatId: string;
  text: string;
  mediaType: string;
  mediaUrl: string;
  buttons: InlineButtonItem[][];
}): Promise<{ message_id: number }> {
  const replyMarkup = buildInlineKeyboard(params.buttons);
  const resolvedMedia = params.mediaUrl?.startsWith('/src/assets/') && process.env.APP_URL
    ? `${process.env.APP_URL.replace(/\/$/, '')}${params.mediaUrl}`
    : params.mediaUrl;

  if (params.mediaType === 'image' && resolvedMedia) {
    return callTelegramApi<{ message_id: number }>('sendPhoto', {
      chat_id: params.chatId,
      photo: resolvedMedia,
      caption: params.text.slice(0, 1024),
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  if (params.mediaType === 'video' && resolvedMedia) {
    return callTelegramApi<{ message_id: number }>('sendVideo', {
      chat_id: params.chatId,
      video: resolvedMedia,
      caption: params.text.slice(0, 1024),
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  }

  return callTelegramApi<{ message_id: number }>('sendMessage', {
    chat_id: params.chatId,
    text: params.text.slice(0, 4096),
    parse_mode: 'HTML',
    disable_web_page_preview: false,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

export async function checkUserMembership(chatId: string, userId: string): Promise<boolean> {
  if (!getBotToken()) return true;
  try {
    const member = await callTelegramApi<{ status: string }>('getChatMember', {
      chat_id: chatId,
      user_id: Number(userId),
    });
    return ['creator', 'administrator', 'member', 'restricted'].includes(member.status);
  } catch {
    return false;
  }
}

// Lightweight owner-authorized Telegram Bot long-polling loop when TELEGRAM_BOT_TOKEN is configured
let pollingActive = false;
let lastUpdateId = 0;

export function startTelegramBotPolling(): void {
  if (pollingActive || !getBotToken()) return;
  pollingActive = true;

  const pollLoop = async () => {
    while (pollingActive) {
      const token = getBotToken();
      if (!token) {
        await new Promise((r) => setTimeout(r, 10000));
        continue;
      }
      try {
        const updates = await callTelegramApi<Array<{
          update_id: number;
          message?: {
            message_id: number;
            from?: { id: number; username?: string; first_name?: string };
            chat: { id: number; type: string };
            text?: string;
          };
        }>>('getUpdates', {
          offset: lastUpdateId + 1,
          timeout: 20,
          allowed_updates: ['message'],
        });

        for (const update of updates) {
          lastUpdateId = Math.max(lastUpdateId, update.update_id);
          const msg = update.message;
          if (!msg || !msg.text || !msg.from) continue;
          await handleBotMessage(msg.chat.id, msg.from.id, msg.text.trim());
        }
      } catch (err) {
        const waitMs =
          err instanceof TelegramApiError && err.retryAfterSeconds
            ? err.retryAfterSeconds * 1000
            : 5000;
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  };

  void pollLoop();
}

async function handleBotMessage(chatId: number, fromUserId: number, text: string): Promise<void> {
  const settings = getSystemSettings();
  const ownerId = String(settings.telegram_owner_id || process.env.TELEGRAM_OWNER_ID || '').trim();
  const miniAppBase = String(settings.miniapp_url || process.env.MINIAPP_URL || '').trim();

  if (text.startsWith('/start')) {
    const parts = text.split(' ');
    const startParam = parts[1] || '';
    const appUrl = miniAppBase
      ? `${miniAppBase}${miniAppBase.includes('?') ? '&' : '?'}startapp=${encodeURIComponent(startParam)}`
      : '';
    const buttons: InlineButtonItem[][] = appUrl
      ? [[{ text: '🔓 অ্যাক্সেস পোর্টাল খুলুন', web_app: { url: appUrl } }]]
      : [];

    await callTelegramApi('sendMessage', {
      chat_id: chatId,
      text:
        '<b>স্বাগতম!</b>\n\nপ্রাইভেট গ্রুপ বা চ্যানেলের অ্যাক্সেস আনলক করতে নিচের বাটনে ক্লিক করে ৩টি ভেরিফিকেশন ধাপ সম্পন্ন করুন।',
      parse_mode: 'HTML',
      ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}),
    }).catch(() => undefined);
    return;
  }

  // Owner-only bot management commands
  const adminCommands = ['/status', '/pause', '/resume'];
  if (adminCommands.some((cmd) => text.startsWith(cmd))) {
    if (!ownerId || String(fromUserId) !== ownerId) {
      writeAuditLog('telegram_bot', 'unauthorized_owner_command', 'bot_command', String(fromUserId), { text });
      await callTelegramApi('sendMessage', {
        chat_id: chatId,
        text: 'Unauthorized: This command is restricted to the platform owner.',
      }).catch(() => undefined);
      return;
    }

    if (text === '/status') {
      const destCount = (db.prepare('SELECT COUNT(*) as c FROM destinations WHERE is_active = 1').get() as { c: number }).c;
      const pendingJobs = (db.prepare("SELECT COUNT(*) as c FROM posting_queue WHERE status = 'pending'").get() as { c: number }).c;
      const verifiedVisitors = (db.prepare('SELECT COUNT(*) as c FROM visitors WHERE entitlement_granted = 1 AND entitlement_revoked = 0').get() as { c: number }).c;
      await callTelegramApi('sendMessage', {
        chat_id: chatId,
        text: `<b>TelePulse Bot Status</b>\n\nScheduler: <b>${settings.scheduler_enabled ? 'Active' : 'Paused'}</b>\nActive Destinations: <b>${destCount}</b>\nPending Queue Jobs: <b>${pendingJobs}</b>\nVerified Access Users: <b>${verifiedVisitors}</b>`,
        parse_mode: 'HTML',
      }).catch(() => undefined);
    } else if (text === '/pause') {
      db.prepare("UPDATE system_settings SET scheduler_enabled = 0, updated_at = datetime('now') WHERE id = 1").run();
      writeAuditLog(`owner:${fromUserId}`, 'scheduler_paused_via_bot', 'system_settings', '1');
      await callTelegramApi('sendMessage', { chat_id: chatId, text: 'Auto-posting scheduler paused.' }).catch(() => undefined);
    } else if (text === '/resume') {
      db.prepare("UPDATE system_settings SET scheduler_enabled = 1, updated_at = datetime('now') WHERE id = 1").run();
      writeAuditLog(`owner:${fromUserId}`, 'scheduler_resumed_via_bot', 'system_settings', '1');
      await callTelegramApi('sendMessage', { chat_id: chatId, text: 'Auto-posting scheduler resumed.' }).catch(() => undefined);
    }
  }
}
