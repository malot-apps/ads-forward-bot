import secrets
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')

    app_url: str = ''
    database_url: str = 'postgresql+asyncpg://telepulse_app:changeme@postgres:5432/telepulse'
    redis_url: str = 'redis://redis:6379/0'
    session_secret: str = secrets.token_hex(32)
    encryption_key: str = ''
    uvicorn_workers: int = 1

    admin_username: str = ''
    admin_password: str = ''

    telegram_bot_token: str = ''
    telegram_owner_id: str = ''
    miniapp_url: str = ''

    monetag_zone_id: str = ''
    monetag_postback_secret: str = ''


settings = Settings()

