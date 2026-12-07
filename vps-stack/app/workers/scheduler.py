import asyncio
import html
import json
import logging
from datetime import datetime, timedelta, timezone
from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.exceptions import TelegramRetryAfter
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from redis.asyncio import Redis
from sqlalchemy import and_, or_, select
from app.core.config import settings
from app.core.security import decrypt_secret
from app.db.models import Destination, PostingHistory, PostingQueue, PostTemplate, SystemSetting
from app.db.session import AsyncSessionLocal

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger('telepulse.worker')


async def resolve_bot_token() -> str:
    if settings.telegram_bot_token.strip():
        return settings.telegram_bot_token.strip()
    async with AsyncSessionLocal() as db:
        sys_cfg = (await db.execute(select(SystemSetting).where(SystemSetting.id == 1))).scalar_one_or_none()
        if sys_cfg and sys_cfg.telegram_bot_token_enc:
            return decrypt_secret(sys_cfg.telegram_bot_token_enc)
    return ''


async def process_due_jobs(bot: Bot, redis: Redis) -> None:
    async with AsyncSessionLocal() as db:
        sys_cfg = (await db.execute(select(SystemSetting).where(SystemSetting.id == 1))).scalar_one_or_none()
        now = datetime.now(timezone.utc)

        if sys_cfg and sys_cfg.scheduler_enabled:
            templates = (
                await db.execute(
                    select(PostTemplate).where(PostTemplate.is_active == True).order_by(PostTemplate.sort_order, PostTemplate.id)
                )
            ).scalars().all()
            if templates:
                due_dests = (
                    await db.execute(
                        select(Destination).where(
                            Destination.is_active == True,
                            or_(Destination.next_post_at.is_(None), Destination.next_post_at <= now),
                        )
                    )
                ).scalars().all()
                for dest in due_dests:
                    idx = dest.next_template_index % len(templates)
                    tmpl = templates[idx]
                    interval = dest.posting_interval_minutes or sys_cfg.global_posting_interval_minutes or 60
                    db.add(
                        PostingQueue(
                            destination_id=dest.id,
                            template_id=tmpl.id,
                            job_type='auto_post',
                            scheduled_at=now,
                            status='pending',
                        )
                    )
                    dest.next_template_index = (idx + 1) % len(templates)
                    dest.next_post_at = now + timedelta(minutes=interval)
                await db.commit()

        # Acquire up to 10 due jobs using FOR UPDATE SKIP LOCKED for high-concurrency multi-worker safety
        jobs = (
            await db.execute(
                select(PostingQueue)
                .where(
                    PostingQueue.status == 'pending',
                    func_due_filter(now),
                )
                .order_by(PostingQueue.scheduled_at.asc())
                .limit(10)
                .with_for_update(skip_locked=True)
            )
        ).scalars().all()

        for job in jobs:
            lock_key = f"telepulse:job:{job.id}"
            if not await redis.set(lock_key, '1', nx=True, ex=120):
                continue
            try:
                dest = await db.get(Destination, job.destination_id)
                if not dest:
                    job.status = 'failed'
                    job.last_error = 'Destination missing'
                    continue

                if job.job_type == 'auto_post':
                    tmpl = await db.get(PostTemplate, job.template_id)
                    if not tmpl:
                        job.status = 'failed'
                        job.last_error = 'Template missing'
                        continue
                    text = f"<b>{html.escape(tmpl.emojis)} {html.escape(tmpl.title)}</b>\n\n{html.escape(tmpl.caption)}\n\n{html.escape(tmpl.description)}".strip()
                    rows = json.loads(tmpl.inline_buttons_json or '[]')
                    markup = (
                        InlineKeyboardMarkup(
                            inline_keyboard=[[InlineKeyboardButton(text=b['text'], url=b['url']) for b in row] for row in rows]
                        )
                        if rows
                        else None
                    )
                    if tmpl.media_type == 'image' and tmpl.media_url:
                        sent = await bot.send_photo(dest.chat_id, tmpl.media_url, caption=text[:1024], reply_markup=markup)
                    elif tmpl.media_type == 'video' and tmpl.media_url:
                        sent = await bot.send_video(dest.chat_id, tmpl.media_url, caption=text[:1024], reply_markup=markup)
                    else:
                        sent = await bot.send_message(dest.chat_id, text[:4096], reply_markup=markup)

                    job.status = 'completed'
                    job.telegram_message_id = sent.message_id
                    delete_mins = dest.delete_after_minutes if dest.delete_after_minutes is not None else (sys_cfg.global_delete_after_minutes if sys_cfg else 300)
                    db.add(PostingHistory(destination_id=dest.id, template_id=tmpl.id, telegram_message_id=sent.message_id, status='published'))
                    if delete_mins > 0:
                        db.add(
                            PostingQueue(
                                destination_id=dest.id,
                                template_id=tmpl.id,
                                job_type='delete_post',
                                telegram_message_id=sent.message_id,
                                scheduled_at=now + timedelta(minutes=delete_mins),
                                status='pending',
                            )
                        )
                elif job.job_type == 'delete_post' and job.telegram_message_id:
                    await bot.delete_message(dest.chat_id, job.telegram_message_id)
                    job.status = 'completed'
            except TelegramRetryAfter as flood:
                job.attempts += 1
                job.next_retry_at = now + timedelta(seconds=flood.retry_after + 2)
            except Exception as exc:
                job.attempts += 1
                job.last_error = str(exc)
                if job.attempts >= job.max_attempts:
                    job.status = 'failed'
                else:
                    backoff = min(3600, (2 ** job.attempts) * 15)
                    job.next_retry_at = now + timedelta(seconds=backoff)
            finally:
                await redis.delete(lock_key)

        await db.commit()


def func_due_filter(now: datetime):
    return or_(
        and_(PostingQueue.next_retry_at.is_(None), PostingQueue.scheduled_at <= now),
        PostingQueue.next_retry_at <= now,
    )


async def run_worker() -> None:
    redis = Redis.from_url(settings.redis_url, decode_responses=True)
    current_token = ''
    bot: Bot | None = None

    while True:
        try:
            next_token = await resolve_bot_token()
            if not next_token:
                await asyncio.sleep(15)
                continue
            if next_token != current_token or bot is None:
                if bot is not None:
                    await bot.session.close()
                current_token = next_token
                bot = Bot(token=current_token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
            await process_due_jobs(bot, redis)
        except Exception as err:
            logger.exception('Worker tick error: %s', err)
        await asyncio.sleep(15)


if __name__ == '__main__':
    asyncio.run(run_worker())

