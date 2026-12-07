import hmac
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import settings
from app.core.security import decrypt_secret, mask_secret, verify_telegram_init_data
from app.db.models import AdSession, AdminCredential, PostbackEvent, Referral, SystemSetting, Visitor
from app.db.session import get_db

app = FastAPI(title='TelePulse Automation API', version='1.0.0')


@app.get('/api/health')
async def health():
    return {'status': 'ok', 'timestamp': datetime.now(timezone.utc).isoformat()}


@app.get('/api/setup/status')
async def setup_status(db: AsyncSession = Depends(get_db)):
    admin = (await db.execute(select(AdminCredential).where(AdminCredential.id == 1))).scalar_one_or_none()
    sys_cfg = (await db.execute(select(SystemSetting).where(SystemSetting.id == 1))).scalar_one_or_none()
    bot_token = settings.telegram_bot_token or (decrypt_secret(sys_cfg.telegram_bot_token_enc) if sys_cfg else '')
    monetag_secret = settings.monetag_postback_secret or (
        decrypt_secret(sys_cfg.monetag_postback_secret_enc) if sys_cfg and sys_cfg.monetag_postback_secret_enc else (sys_cfg.monetag_postback_secret if sys_cfg else '')
    )
    return {
        'setup_completed': bool(sys_cfg.setup_completed) if sys_cfg else False,
        'admin_claimed': bool(admin or (settings.admin_username and settings.admin_password)),
        'bot_configured': bool(bot_token),
        'bot_token_masked': mask_secret(bot_token, 6, 4) if bot_token else '',
        'monetag_secret_set': bool(monetag_secret),
        'monetag_secret_masked': mask_secret(monetag_secret, 4, 4) if monetag_secret else '',
        'encryption_key_env_configured': bool(settings.encryption_key),
    }


@app.get('/api/monetag/postback')
async def monetag_postback(
    request: Request,
    ymid: str = Query(''),
    reward_event_type: str = Query(''),
    secret: str = Query(''),
    db: AsyncSession = Depends(get_db),
):
    ip = request.client.host if request.client else ''
    sys_cfg = (await db.execute(select(SystemSetting).where(SystemSetting.id == 1))).scalar_one_or_none()
    configured_secret = settings.monetag_postback_secret or (
        decrypt_secret(sys_cfg.monetag_postback_secret_enc) if sys_cfg and sys_cfg.monetag_postback_secret_enc else (sys_cfg.monetag_postback_secret if sys_cfg else '')
    )

    if configured_secret:
        if not secret or not hmac.compare_digest(secret, configured_secret):
            db.add(PostbackEvent(ymid=ymid, reward_event_type=reward_event_type, accepted=False, rejection_reason='Invalid secret', source_ip=ip))
            await db.commit()
            raise HTTPException(status_code=403, detail='Invalid postback secret')

    session_row = (await db.execute(select(AdSession).where(AdSession.ymid == ymid).with_for_update())).scalar_one_or_none()
    if not session_row:
        db.add(PostbackEvent(ymid=ymid, reward_event_type=reward_event_type, accepted=False, rejection_reason='Unknown ymid', source_ip=ip))
        await db.commit()
        raise HTTPException(status_code=404, detail='Unknown ymid')

    if session_row.status == 'postback_verified':
        db.add(PostbackEvent(ymid=ymid, reward_event_type=reward_event_type, accepted=False, is_duplicate=True, rejection_reason='Duplicate replay', source_ip=ip))
        await db.commit()
        return {'ok': True, 'duplicate': True, 'accepted': False}

    if reward_event_type.lower() != 'valued':
        session_row.status = 'failed'
        db.add(PostbackEvent(ymid=ymid, reward_event_type=reward_event_type, accepted=False, rejection_reason='Not valued', source_ip=ip))
        await db.commit()
        return {'ok': True, 'accepted': False}

    session_row.status = 'postback_verified'
    session_row.postback_received_at = datetime.now(timezone.utc)

    visitor = (await db.execute(select(Visitor).where(Visitor.telegram_user_id == session_row.telegram_user_id).with_for_update())).scalar_one_or_none()
    if visitor:
        visitor.steps_completed = min(3, max(visitor.steps_completed, session_row.step_number))
        if visitor.steps_completed >= 3 and not visitor.entitlement_revoked:
            visitor.entitlement_granted = True
            ref = (await db.execute(select(Referral).where(Referral.referred_user_id == visitor.telegram_user_id))).scalar_one_or_none()
            if ref:
                ref.status = 'qualified'

    db.add(PostbackEvent(ymid=ymid, reward_event_type=reward_event_type, accepted=True, source_ip=ip))
    await db.commit()
    return {'ok': True, 'accepted': True, 'ymid': ymid}


@app.post('/api/miniapp/ad-session')
async def create_ad_session(
    x_telegram_init_data: str = Header(''),
    db: AsyncSession = Depends(get_db),
):
    sys_cfg = (await db.execute(select(SystemSetting).where(SystemSetting.id == 1))).scalar_one_or_none()
    bot_token = settings.telegram_bot_token or (decrypt_secret(sys_cfg.telegram_bot_token_enc) if sys_cfg else '')
    tg_user = verify_telegram_init_data(x_telegram_init_data, bot_token_override=bot_token)
    if not tg_user:
        raise HTTPException(status_code=401, detail='Invalid Telegram initData')
    uid = str(tg_user['id'])
    visitor = (await db.execute(select(Visitor).where(Visitor.telegram_user_id == uid))).scalar_one_or_none()
    if not visitor:
        raise HTTPException(status_code=404, detail='Visitor session not initialized')
    if visitor.entitlement_revoked:
        raise HTTPException(status_code=403, detail='Access revoked')
    if visitor.steps_completed >= 3:
        raise HTTPException(status_code=400, detail='All 3 steps already verified')

    ymid = secrets.token_hex(16)
    next_step = visitor.steps_completed + 1
    db.add(AdSession(ymid=ymid, telegram_user_id=uid, step_number=next_step, status='created'))
    await db.commit()
    return {'ymid': ymid, 'step_number': next_step}

