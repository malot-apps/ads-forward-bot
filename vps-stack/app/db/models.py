from datetime import datetime
from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Tenant(Base):
    __tablename__ = 'tenants'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    plan_tier: Mapped[str] = mapped_column(String(32), default='free')
    status: Mapped[str] = mapped_column(String(32), default='active')
    max_destinations: Mapped[int] = mapped_column(Integer, default=25)
    max_templates: Mapped[int] = mapped_column(Integer, default=50)
    max_monthly_posts: Mapped[int] = mapped_column(Integer, default=10000)
    features_json: Mapped[str] = mapped_column(Text, default='{}')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AdminCredential(Base):
    __tablename__ = 'admin_credentials'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AdminSession(Base):
    __tablename__ = 'admin_sessions'
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    csrf_token: Mapped[str] = mapped_column(String(128), nullable=False)
    username: Mapped[str] = mapped_column(String(64), nullable=False)
    ip_address: Mapped[str] = mapped_column(String(64), default='')
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SystemSetting(Base):
    __tablename__ = 'system_settings'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    global_posting_interval_minutes: Mapped[int] = mapped_column(Integer, default=60)
    global_delete_after_minutes: Mapped[int] = mapped_column(Integer, default=300)
    scheduler_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    telegram_owner_id: Mapped[str] = mapped_column(String(64), default='')
    bot_username: Mapped[str] = mapped_column(String(64), default='')
    telegram_bot_token_enc: Mapped[str] = mapped_column(Text, default='')
    miniapp_url: Mapped[str] = mapped_column(Text, default='')
    monetag_zone_id: Mapped[str] = mapped_column(String(64), default='')
    monetag_postback_secret: Mapped[str] = mapped_column(String(255), default='')
    monetag_postback_secret_enc: Mapped[str] = mapped_column(Text, default='')
    global_access_url: Mapped[str] = mapped_column(Text, default='')
    access_cooldown_minutes: Mapped[int] = mapped_column(Integer, default=5)
    referral_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    setup_completed: Mapped[bool] = mapped_column(Boolean, default=False)
    setup_step: Mapped[int] = mapped_column(Integer, default=1)


class Destination(Base):
    __tablename__ = 'destinations'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    chat_id: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    type: Mapped[str] = mapped_column(String(16), default='channel')
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    posting_interval_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    delete_after_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    access_url: Mapped[str] = mapped_column(Text, default='')
    verify_membership: Mapped[bool] = mapped_column(Boolean, default=False)
    next_template_index: Mapped[int] = mapped_column(Integer, default=0)
    next_post_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PostTemplate(Base):
    __tablename__ = 'templates'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    caption: Mapped[str] = mapped_column(Text, default='')
    description: Mapped[str] = mapped_column(Text, default='')
    media_type: Mapped[str] = mapped_column(String(16), default='none')
    media_url: Mapped[str] = mapped_column(Text, default='')
    emojis: Mapped[str] = mapped_column(String(64), default='')
    inline_buttons_json: Mapped[str] = mapped_column(Text, default='[]')
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class MainPost(Base):
    __tablename__ = 'main_posts'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    destination_id: Mapped[int] = mapped_column(ForeignKey('destinations.id', ondelete='CASCADE'), unique=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    body: Mapped[str] = mapped_column(Text, default='')
    media_type: Mapped[str] = mapped_column(String(16), default='none')
    media_url: Mapped[str] = mapped_column(Text, default='')
    access_button_label: Mapped[str] = mapped_column(String(128), default='🔓 অ্যাক্সেস আনলক করুন')
    extra_buttons_json: Mapped[str] = mapped_column(Text, default='[]')
    telegram_message_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False)


class PostingQueue(Base):
    __tablename__ = 'posting_queue'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    destination_id: Mapped[int] = mapped_column(ForeignKey('destinations.id', ondelete='CASCADE'))
    template_id: Mapped[int | None] = mapped_column(ForeignKey('templates.id', ondelete='SET NULL'), nullable=True)
    job_type: Mapped[str] = mapped_column(String(32), nullable=False)
    telegram_message_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default='pending')
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, default=5)
    next_retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    __table_args__ = (Index('idx_pg_queue_due', 'status', 'scheduled_at', 'next_retry_at'),)


class PostingHistory(Base):
    __tablename__ = 'posting_history'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    destination_id: Mapped[int] = mapped_column(ForeignKey('destinations.id', ondelete='CASCADE'))
    template_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    telegram_message_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Visitor(Base):
    __tablename__ = 'visitors'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    telegram_user_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    username: Mapped[str] = mapped_column(String(128), default='')
    first_name: Mapped[str] = mapped_column(String(128), default='')
    steps_completed: Mapped[int] = mapped_column(Integer, default=0)
    entitlement_granted: Mapped[bool] = mapped_column(Boolean, default=False)
    entitlement_revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    cooldown_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    referral_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    referred_by_user_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AdSession(Base):
    __tablename__ = 'ad_sessions'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    ymid: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    telegram_user_id: Mapped[str] = mapped_column(ForeignKey('visitors.telegram_user_id', ondelete='CASCADE'))
    step_number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default='created')
    postback_received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PostbackEvent(Base):
    __tablename__ = 'postback_events'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    ymid: Mapped[str] = mapped_column(String(128), index=True)
    reward_event_type: Mapped[str] = mapped_column(String(64), default='')
    accepted: Mapped[bool] = mapped_column(Boolean, default=False)
    is_duplicate: Mapped[bool] = mapped_column(Boolean, default=False)
    rejection_reason: Mapped[str] = mapped_column(String(255), default='')
    source_ip: Mapped[str] = mapped_column(String(64), default='')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Referral(Base):
    __tablename__ = 'referrals'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    referrer_user_id: Mapped[str] = mapped_column(ForeignKey('visitors.telegram_user_id', ondelete='CASCADE'))
    referred_user_id: Mapped[str] = mapped_column(ForeignKey('visitors.telegram_user_id', ondelete='CASCADE'), unique=True)
    status: Mapped[str] = mapped_column(String(32), default='pending')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuditLog(Base):
    __tablename__ = 'audit_logs'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[int] = mapped_column(Integer, default=1)
    actor: Mapped[str] = mapped_column(String(128), nullable=False)
    action: Mapped[str] = mapped_column(String(128), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(64), nullable=False)
    resource_id: Mapped[str] = mapped_column(String(128), default='')
    ip_address: Mapped[str] = mapped_column(String(64), default='')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

