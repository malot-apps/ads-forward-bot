import asyncio
import logging
from aiogram import Bot, Dispatcher, F
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import Command
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo
from sqlalchemy import func, select
from app.core.config import settings
from app.db.models import Destination, PostingQueue, SystemSetting, Visitor
from app.db.session import AsyncSessionLocal

logging.basicConfig(level=logging.INFO)
dp = Dispatcher()


def is_owner(message: Message) -> bool:
    if not message.from_user or not settings.telegram_owner_id:
        return False
    return str(message.from_user.id) == str(settings.telegram_owner_id).strip()


@dp.message(Command('start'))
async def cmd_start(message: Message) -> None:
    async with AsyncSessionLocal() as db:
        sys_cfg = (await db.execute(select(SystemSetting).where(SystemSetting.id == 1))).scalar_one_or_none()
        miniapp_base = (sys_cfg.miniapp_url if sys_cfg else '') or settings.miniapp_url
    parts = (message.text or '').split(maxsplit=1)
    start_param = parts[1] if len(parts) > 1 else ''
    kb = None
    if miniapp_base:
        sep = '&' if '?' in miniapp_base else '?'
        url = f"{miniapp_base}{sep}startapp={start_param}" if start_param else miniapp_base
        kb = InlineKeyboardMarkup(
            inline_keyboard=[[InlineKeyboardButton(text='🔓 অ্যাক্সেস পোর্টাল খুলুন', web_app=WebAppInfo(url=url))]]
        )
    await message.answer(
        '<b>স্বাগতম!</b>\n\nপ্রাইভেট গ্রুপ বা চ্যানেলের অ্যাক্সেস আনলক করতে নিচের বাটনে ক্লিক করে ৩টি ভেরিফিকেশন ধাপ সম্পন্ন করুন।',
        reply_markup=kb,
    )


@dp.message(Command('status'))
async def cmd_status(message: Message) -> None:
    if not is_owner(message):
        await message.answer('Unauthorized: Owner access only.')
        return
    async with AsyncSessionLocal() as db:
        active_dests = await db.scalar(select(func.count(Destination.id)).where(Destination.is_active == True))
        pending_jobs = await db.scalar(select(func.count(PostingQueue.id)).where(PostingQueue.status == 'pending'))
        entitled = await db.scalar(
            select(func.count(Visitor.id)).where(
                Visitor.entitlement_granted == True, Visitor.entitlement_revoked == False
            )
        )
    await message.answer(
        f"<b>TelePulse Status</b>\nActive Destinations: {active_dests}\nPending Jobs: {pending_jobs}\nVerified Users: {entitled}"
    )


@dp.message(Command('pause'))
async def cmd_pause(message: Message) -> None:
    if not is_owner(message):
        return
    async with AsyncSessionLocal() as db:
        sys_cfg = (await db.execute(select(SystemSetting).where(SystemSetting.id == 1))).scalar_one_or_none()
        if sys_cfg:
            sys_cfg.scheduler_enabled = False
            await db.commit()
    await message.answer('Auto-posting scheduler paused.')


@dp.message(Command('resume'))
async def cmd_resume(message: Message) -> None:
    if not is_owner(message):
        return
    async with AsyncSessionLocal() as db:
        sys_cfg = (await db.execute(select(SystemSetting).where(SystemSetting.id == 1))).scalar_one_or_none()
        if sys_cfg:
            sys_cfg.scheduler_enabled = True
            await db.commit()
    await message.answer('Auto-posting scheduler resumed.')


async def main() -> None:
    if not settings.telegram_bot_token:
        raise RuntimeError('TELEGRAM_BOT_TOKEN is not configured.')
    bot = Bot(
        token=settings.telegram_bot_token,
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )
    await dp.start_polling(bot)


if __name__ == '__main__':
    asyncio.run(main())
