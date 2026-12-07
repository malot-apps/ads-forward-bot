"""Add easy setup wizard fields, encrypted credentials, and multi-tenant SaaS readiness

Revision ID: 0002_easy_setup_and_saas_readiness
Revises: 0001_initial_schema
Create Date: 2026-12-07
"""
from alembic import op
import sqlalchemy as sa

revision = '0002_easy_setup_and_saas_readiness'
down_revision = '0001_initial_schema'
branch_labels = None
depends_on = None

TENANT_SCOPED_TABLES = [
    'admin_credentials',
    'admin_sessions',
    'system_settings',
    'destinations',
    'templates',
    'main_posts',
    'posting_queue',
    'posting_history',
    'visitors',
    'ad_sessions',
    'postback_events',
    'referrals',
    'audit_logs',
]


def upgrade() -> None:
    op.create_table(
        'tenants',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('slug', sa.String(64), nullable=False, unique=True),
        sa.Column('name', sa.String(128), nullable=False),
        sa.Column('plan_tier', sa.String(32), server_default='free'),
        sa.Column('status', sa.String(32), server_default='active'),
        sa.Column('max_destinations', sa.Integer(), server_default='25'),
        sa.Column('max_templates', sa.Integer(), server_default='50'),
        sa.Column('max_monthly_posts', sa.Integer(), server_default='10000'),
        sa.Column('features_json', sa.Text(), server_default='{}'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    op.execute(
        "INSERT INTO tenants (id, slug, name, plan_tier, status) VALUES (1, 'default', 'Independent Free Edition', 'free', 'active') ON CONFLICT (id) DO NOTHING"
    )

    op.add_column('system_settings', sa.Column('telegram_bot_token_enc', sa.Text(), server_default=''))
    op.add_column('system_settings', sa.Column('monetag_postback_secret_enc', sa.Text(), server_default=''))
    op.add_column('system_settings', sa.Column('setup_completed', sa.Boolean(), server_default=sa.false()))
    op.add_column('system_settings', sa.Column('setup_step', sa.Integer(), server_default='1'))

    for table in TENANT_SCOPED_TABLES:
        op.add_column(table, sa.Column('tenant_id', sa.Integer(), nullable=False, server_default='1'))


def downgrade() -> None:
    for table in reversed(TENANT_SCOPED_TABLES):
        op.drop_column(table, 'tenant_id')
    op.drop_column('system_settings', 'setup_step')
    op.drop_column('system_settings', 'setup_completed')
    op.drop_column('system_settings', 'monetag_postback_secret_enc')
    op.drop_column('system_settings', 'telegram_bot_token_enc')
    op.drop_table('tenants')
