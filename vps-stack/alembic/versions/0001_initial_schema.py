"""Initial PostgreSQL schema for TelePulse Automation Platform

Revision ID: 0001_initial_schema
Create Date: 2026-12-07
"""
from alembic import op
import sqlalchemy as sa

revision = '0001_initial_schema'
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'admin_credentials',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('username', sa.String(64), nullable=False, unique=True),
        sa.Column('password_hash', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_table(
        'admin_sessions',
        sa.Column('id', sa.String(64), primary_key=True),
        sa.Column('token_hash', sa.String(128), nullable=False, unique=True),
        sa.Column('csrf_token', sa.String(128), nullable=False),
        sa.Column('username', sa.String(64), nullable=False),
        sa.Column('ip_address', sa.String(64), server_default=''),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_table(
        'system_settings',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('global_posting_interval_minutes', sa.Integer(), server_default='60'),
        sa.Column('global_delete_after_minutes', sa.Integer(), server_default='300'),
        sa.Column('scheduler_enabled', sa.Boolean(), server_default=sa.true()),
        sa.Column('telegram_owner_id', sa.String(64), server_default=''),
        sa.Column('bot_username', sa.String(64), server_default=''),
        sa.Column('miniapp_url', sa.Text(), server_default=''),
        sa.Column('monetag_zone_id', sa.String(64), server_default=''),
        sa.Column('monetag_postback_secret', sa.String(255), server_default=''),
        sa.Column('global_access_url', sa.Text(), server_default=''),
        sa.Column('access_cooldown_minutes', sa.Integer(), server_default='5'),
        sa.Column('referral_enabled', sa.Boolean(), server_default=sa.true()),
    )
    op.create_table(
        'destinations',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('chat_id', sa.String(128), nullable=False, unique=True),
        sa.Column('title', sa.String(255), nullable=False),
        sa.Column('type', sa.String(16), server_default='channel'),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true()),
        sa.Column('posting_interval_minutes', sa.Integer(), nullable=True),
        sa.Column('delete_after_minutes', sa.Integer(), nullable=True),
        sa.Column('access_url', sa.Text(), server_default=''),
        sa.Column('verify_membership', sa.Boolean(), server_default=sa.false()),
        sa.Column('next_template_index', sa.Integer(), server_default='0'),
        sa.Column('next_post_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_table(
        'templates',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('name', sa.String(128), nullable=False),
        sa.Column('title', sa.String(255), nullable=False),
        sa.Column('caption', sa.Text(), server_default=''),
        sa.Column('description', sa.Text(), server_default=''),
        sa.Column('media_type', sa.String(16), server_default='none'),
        sa.Column('media_url', sa.Text(), server_default=''),
        sa.Column('emojis', sa.String(64), server_default=''),
        sa.Column('inline_buttons_json', sa.Text(), server_default='[]'),
        sa.Column('is_active', sa.Boolean(), server_default=sa.true()),
        sa.Column('sort_order', sa.Integer(), server_default='0'),
    )
    op.create_table(
        'main_posts',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('destination_id', sa.Integer(), sa.ForeignKey('destinations.id', ondelete='CASCADE'), unique=True),
        sa.Column('title', sa.String(255), nullable=False),
        sa.Column('body', sa.Text(), server_default=''),
        sa.Column('media_type', sa.String(16), server_default='none'),
        sa.Column('media_url', sa.Text(), server_default=''),
        sa.Column('access_button_label', sa.String(128), server_default='🔓 অ্যাক্সেস আনলক করুন'),
        sa.Column('extra_buttons_json', sa.Text(), server_default='[]'),
        sa.Column('telegram_message_id', sa.Integer(), nullable=True),
        sa.Column('is_pinned', sa.Boolean(), server_default=sa.false()),
    )
    op.create_table(
        'posting_queue',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('destination_id', sa.Integer(), sa.ForeignKey('destinations.id', ondelete='CASCADE')),
        sa.Column('template_id', sa.Integer(), sa.ForeignKey('templates.id', ondelete='SET NULL'), nullable=True),
        sa.Column('job_type', sa.String(32), nullable=False),
        sa.Column('telegram_message_id', sa.Integer(), nullable=True),
        sa.Column('scheduled_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('status', sa.String(32), server_default='pending'),
        sa.Column('attempts', sa.Integer(), server_default='0'),
        sa.Column('max_attempts', sa.Integer(), server_default='5'),
        sa.Column('next_retry_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('last_error', sa.Text(), nullable=True),
    )
    op.create_index('idx_pg_queue_due', 'posting_queue', ['status', 'scheduled_at', 'next_retry_at'])
    op.create_table(
        'posting_history',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('destination_id', sa.Integer(), sa.ForeignKey('destinations.id', ondelete='CASCADE')),
        sa.Column('template_id', sa.Integer(), nullable=True),
        sa.Column('telegram_message_id', sa.Integer(), nullable=True),
        sa.Column('status', sa.String(32), nullable=False),
        sa.Column('published_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        'visitors',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('telegram_user_id', sa.String(64), nullable=False, unique=True),
        sa.Column('username', sa.String(128), server_default=''),
        sa.Column('first_name', sa.String(128), server_default=''),
        sa.Column('steps_completed', sa.Integer(), server_default='0'),
        sa.Column('entitlement_granted', sa.Boolean(), server_default=sa.false()),
        sa.Column('entitlement_revoked', sa.Boolean(), server_default=sa.false()),
        sa.Column('cooldown_until', sa.DateTime(timezone=True), nullable=True),
        sa.Column('referral_code', sa.String(32), nullable=False, unique=True),
        sa.Column('referred_by_user_id', sa.String(64), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_table(
        'ad_sessions',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('ymid', sa.String(128), nullable=False, unique=True),
        sa.Column('telegram_user_id', sa.String(64), sa.ForeignKey('visitors.telegram_user_id', ondelete='CASCADE')),
        sa.Column('step_number', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(32), server_default='created'),
        sa.Column('postback_received_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_table(
        'postback_events',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('ymid', sa.String(128), index=True),
        sa.Column('reward_event_type', sa.String(64), server_default=''),
        sa.Column('accepted', sa.Boolean(), server_default=sa.false()),
        sa.Column('is_duplicate', sa.Boolean(), server_default=sa.false()),
        sa.Column('rejection_reason', sa.String(255), server_default=''),
        sa.Column('source_ip', sa.String(64), server_default=''),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_table(
        'referrals',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('referrer_user_id', sa.String(64), sa.ForeignKey('visitors.telegram_user_id', ondelete='CASCADE')),
        sa.Column('referred_user_id', sa.String(64), sa.ForeignKey('visitors.telegram_user_id', ondelete='CASCADE'), unique=True),
        sa.Column('status', sa.String(32), server_default='pending'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_table(
        'audit_logs',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('actor', sa.String(128), nullable=False),
        sa.Column('action', sa.String(128), nullable=False),
        sa.Column('resource_type', sa.String(64), nullable=False),
        sa.Column('resource_id', sa.String(128), server_default=''),
        sa.Column('ip_address', sa.String(64), server_default=''),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    for table in [
        'audit_logs', 'referrals', 'postback_events', 'ad_sessions',
        'visitors', 'posting_history', 'posting_queue', 'main_posts',
        'templates', 'destinations', 'system_settings', 'admin_sessions', 'admin_credentials',
    ]:
        op.drop_table(table)
