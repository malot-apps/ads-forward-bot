import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from urllib.parse import parse_qsl
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from app.core.config import settings

ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=4)


def _derive_aes_key() -> bytes:
    raw = (settings.encryption_key or settings.session_secret).encode('utf-8')
    return hashlib.sha256(raw).digest()


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ''
    nonce = os.urandom(12)
    aes = AESGCM(_derive_aes_key())
    ct_and_tag = aes.encrypt(nonce, plaintext.encode('utf-8'), None)
    # AESGCM returns ciphertext || 16-byte tag
    ct, tag = ct_and_tag[:-16], ct_and_tag[-16:]
    return f"enc:v1:{base64.b64encode(nonce).decode()}:{base64.b64encode(tag).decode()}:{base64.b64encode(ct).decode()}"


def decrypt_secret(payload: str) -> str:
    if not payload:
        return ''
    if not payload.startswith('enc:v1:'):
        return payload
    try:
        _, _, nonce_b64, tag_b64, ct_b64 = payload.split(':')
        nonce = base64.b64decode(nonce_b64)
        tag = base64.b64decode(tag_b64)
        ct = base64.b64decode(ct_b64)
        aes = AESGCM(_derive_aes_key())
        return aes.decrypt(nonce, ct + tag, None).decode('utf-8')
    except Exception:
        return ''


def mask_secret(value: str, visible_prefix: int = 4, visible_suffix: int = 4) -> str:
    if not value:
        return ''
    if len(value) <= visible_prefix + visible_suffix:
        return '•' * len(value)
    return f"{value[:visible_prefix]}••••••••{value[-visible_suffix:]}"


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


def verify_telegram_init_data(init_data: str, bot_token_override: str = '') -> dict | None:
    token = bot_token_override or settings.telegram_bot_token
    if not init_data or not token:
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
    secret_key = hmac.new(b'WebAppData', token.encode(), hashlib.sha256).digest()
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

