import crypto from 'node:crypto';
import { db, getSystemSettings, writeAuditLog } from './db.ts';
import {
  formatTemplateMessage,
  getBotToken,
  sendFormattedPost,
  TelegramApiError,
  type InlineButtonItem,
} from './telegram.ts';

const WORKER_ID = `worker-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
let schedulerTimer: NodeJS.Timeout | null = null;
let tickInFlight = false;

export function startPersistentScheduler(): void {
  if (schedulerTimer) return;
  // Run initial check quickly after boot, then every 15 seconds
  setTimeout(() => {
    void runSchedulerTick();
  }, 2000);
  schedulerTimer = setInterval(() => {
    void runSchedulerTick();
  }, 15_000);
}

export function stopPersistentScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

export async function runSchedulerTick(): Promise<void> {
  if (tickInFlight) return;
  tickInFlight = true;
  try {
    const settings = getSystemSettings();
    // 1. Recover stale locks older than 3 minutes
    db.prepare(`
      UPDATE posting_queue
      SET status = 'pending', locked_by = NULL, locked_at = NULL, updated_at = datetime('now')
      WHERE status = 'processing' AND locked_at < datetime('now', '-3 minutes')
    `).run();

    // 2. If scheduler is enabled, enqueue due auto_post jobs for active destinations
    if (Number(settings.scheduler_enabled) === 1) {
      enqueueDueDestinations(Number(settings.global_posting_interval_minutes) || 60);
    }

    // 3. Process due jobs (delete_post always runs even if new auto-posting is paused, plus pending auto_post if enabled)
    const dueJobs = db
      .prepare(`
        SELECT id, job_type
        FROM posting_queue
        WHERE status = 'pending'
          AND datetime(COALESCE(next_retry_at, scheduled_at)) <= datetime('now')
        ORDER BY datetime(scheduled_at) ASC
        LIMIT 10
      `)
      .all() as Array<{ id: number; job_type: string }>;

    for (const candidate of dueJobs) {
      if (candidate.job_type === 'auto_post' && Number(settings.scheduler_enabled) !== 1) {
        continue;
      }
      await processQueueJob(candidate.id);
    }
  } finally {
    tickInFlight = false;
  }
}

function enqueueDueDestinations(globalIntervalMinutes: number): void {
  const activeTemplateCount = (
    db.prepare('SELECT COUNT(*) as c FROM templates WHERE is_active = 1').get() as { c: number }
  ).c;
  if (activeTemplateCount === 0) return;

  const dueDestinations = db
    .prepare(`
      SELECT d.*
      FROM destinations d
      WHERE d.is_active = 1
        AND (d.next_post_at IS NULL OR datetime(d.next_post_at) <= datetime('now'))
        AND NOT EXISTS (
          SELECT 1 FROM posting_queue q
          WHERE q.destination_id = d.id
            AND q.job_type = 'auto_post'
            AND q.status IN ('pending', 'processing')
        )
    `)
    .all() as Array<Record<string, unknown>>;

  const activeTemplates = db
    .prepare('SELECT id FROM templates WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ id: number }>;

  if (activeTemplates.length === 0) return;

  for (const dest of dueDestinations) {
    const idx = Number(dest.next_template_index || 0) % activeTemplates.length;
    const templateId = activeTemplates[idx].id;
    const intervalMins = Number(dest.posting_interval_minutes || globalIntervalMinutes || 60);
    const nextIdx = (idx + 1) % activeTemplates.length;

    db.prepare(`
      INSERT INTO posting_queue (destination_id, template_id, job_type, scheduled_at, status)
      VALUES (?, ?, 'auto_post', datetime('now'), 'pending')
    `).run(dest.id, templateId);

    db.prepare(`
      UPDATE destinations
      SET next_template_index = ?,
          next_post_at = datetime('now', '+' || ? || ' minutes'),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(nextIdx, intervalMins, dest.id);
  }
}

export async function processQueueJob(jobId: number): Promise<void> {
  // Atomic distributed lock acquisition
  const lockResult = db
    .prepare(`
      UPDATE posting_queue
      SET status = 'processing',
          locked_by = ?,
          locked_at = datetime('now'),
          updated_at = datetime('now')
      WHERE id = ? AND status = 'pending'
    `)
    .run(WORKER_ID, jobId);

  if (Number(lockResult.changes) === 0) return;

  const job = db.prepare('SELECT * FROM posting_queue WHERE id = ?').get(jobId) as Record<string, unknown> | undefined;
  if (!job) return;

  const dest = db.prepare('SELECT * FROM destinations WHERE id = ?').get(job.destination_id) as
    | Record<string, unknown>
    | undefined;
  if (!dest) {
    db.prepare("UPDATE posting_queue SET status = 'failed', last_error = 'Destination removed', locked_by = NULL WHERE id = ?").run(jobId);
    return;
  }

  try {
    if (job.job_type === 'auto_post') {
      await executeAutoPostJob(job, dest);
    } else if (job.job_type === 'delete_post') {
      await executeDeletePostJob(job, dest);
    }
  } catch (err) {
    const attempts = Number(job.attempts || 0) + 1;
    const maxAttempts = Number(job.max_attempts || 5);
    const errMsg = err instanceof Error ? err.message : 'Unknown worker error';

    let retrySeconds = Math.min(3600, Math.pow(2, attempts) * 15);
    if (err instanceof TelegramApiError && err.retryAfterSeconds) {
      retrySeconds = err.retryAfterSeconds + 2;
    }

    if (attempts >= maxAttempts) {
      db.prepare(`
        UPDATE posting_queue
        SET status = 'failed',
            attempts = ?,
            last_error = ?,
            locked_by = NULL,
            locked_at = NULL,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(attempts, errMsg, jobId);

      if (job.job_type === 'auto_post') {
        db.prepare(`
          INSERT INTO posting_history (destination_id, template_id, template_name, status, error_message)
          VALUES (?, ?, '', 'failed', ?)
        `).run(dest.id, job.template_id, errMsg);
      }
      writeAuditLog('scheduler', 'queue_job_failed', 'posting_queue', String(jobId), { error: errMsg, attempts });
    } else {
      db.prepare(`
        UPDATE posting_queue
        SET status = 'pending',
            attempts = ?,
            last_error = ?,
            next_retry_at = datetime('now', '+' || ? || ' seconds'),
            locked_by = NULL,
            locked_at = NULL,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(attempts, errMsg, retrySeconds, jobId);
    }
  }
}

async function executeAutoPostJob(job: Record<string, unknown>, dest: Record<string, unknown>): Promise<void> {
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(job.template_id) as
    | Record<string, unknown>
    | undefined;
  if (!template) {
    throw new Error('Template not found for queued auto_post job');
  }

  if (!getBotToken()) {
    throw new Error('TELEGRAM_BOT_TOKEN is not configured — cannot dispatch message to Telegram');
  }

  const buttons = JSON.parse(String(template.inline_buttons_json || '[]')) as InlineButtonItem[][];
  const text = formatTemplateMessage({
    title: String(template.title || ''),
    caption: String(template.caption || ''),
    description: String(template.description || ''),
    emojis: String(template.emojis || ''),
  });

  const result = await sendFormattedPost({
    chatId: String(dest.chat_id),
    text,
    mediaType: String(template.media_type || 'none'),
    mediaUrl: String(template.media_url || ''),
    buttons,
  });

  const settings = getSystemSettings();
  const deleteMinutes = Number(dest.delete_after_minutes || settings.global_delete_after_minutes || 300);

  db.prepare(`
    UPDATE posting_queue
    SET status = 'completed',
        telegram_message_id = ?,
        locked_by = NULL,
        locked_at = NULL,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(result.message_id, job.id);

  db.prepare(`
    UPDATE destinations
    SET last_posted_at = datetime('now'),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(dest.id);

  db.prepare(`
    INSERT INTO posting_history (
      destination_id, template_id, template_name, telegram_message_id, status, scheduled_delete_at
    ) VALUES (?, ?, ?, ?, 'published', datetime('now', '+' || ? || ' minutes'))
  `).run(dest.id, template.id, String(template.name), result.message_id, deleteMinutes);

  if (deleteMinutes > 0) {
    db.prepare(`
      INSERT INTO posting_queue (
        destination_id, template_id, job_type, telegram_message_id, scheduled_at, status
      ) VALUES (?, ?, 'delete_post', ?, datetime('now', '+' || ? || ' minutes'), 'pending')
    `).run(dest.id, template.id, result.message_id, deleteMinutes);
  }
}

async function executeDeletePostJob(job: Record<string, unknown>, dest: Record<string, unknown>): Promise<void> {
  if (!getBotToken()) {
    throw new Error('TELEGRAM_BOT_TOKEN is not configured — cannot delete Telegram message');
  }
  const messageId = Number(job.telegram_message_id);
  if (!messageId) {
    db.prepare("UPDATE posting_queue SET status = 'completed', locked_by = NULL WHERE id = ?").run(job.id);
    return;
  }

  const { callTelegramApi } = await import('./telegram.ts');
  await callTelegramApi('deleteMessage', {
    chat_id: String(dest.chat_id),
    message_id: messageId,
  });

  db.prepare(`
    UPDATE posting_queue
    SET status = 'completed', locked_by = NULL, locked_at = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(job.id);

  db.prepare(`
    UPDATE posting_history
    SET status = 'deleted', deleted_at = datetime('now')
    WHERE destination_id = ? AND telegram_message_id = ?
  `).run(dest.id, messageId);
}
