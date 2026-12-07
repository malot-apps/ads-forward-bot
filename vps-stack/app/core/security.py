import hashlib
import hmac
import json
import secrets
import time
from urllib.parse import parse_qsl
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from app.core.config import settings

ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4)


def hash_password(password: str) -> str:
    return ph.hash(password)


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        return ph.verify(stored_hash, password)
    except VerifyMismatchError:
        return False


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(f"{raw_token}.{settings.session_secret}".encode()).hexdigest()


def generate_csrf_token() -> str:
    return secrets.token_hex(24)


def verify_telegram_init_data(init_data: str) -> dict | None:
    if not init_data or not settings.telegram_bot_token:
        return None
    parsed = dict(parse_qsl(init_data, keep_blank_values=True))
    received_hash = parsed.pop('hash', None)
    if not received_hash:
        return None

    auth_date = parsed.get('auth_date')
    if auth_date:
        try:
            if time.time() - int(auth_date) > 86400:
                return None
        except ValueError:
            return None

    data_check_string = '\n'.join(f"{k}={v}" for k, v in sorted(parsed.items()))
    secret_key = hmac.new(b'WebAppData', settings.telegram_bot_token.encode(), hashlib.sha256).digest()
    computed_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()

    if not hmac.compare_digest(computed_hash, received_hash):
        return None

    user_raw = parsed.get('user')
    if not user_raw:
        return None
    try:
        user = json.loads(user_raw)
        user['start_param'] = parsed.get('start_param', '')
        return user
    except json.JSONDecodeError:
        return None
