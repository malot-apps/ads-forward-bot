export interface AuthStatus {
  needs_setup: boolean;
  setup_completed: boolean;
  admin_claimed: boolean;
  env_configured: boolean;
  username_hint?: string;
}

export interface SetupStatus {
  setup_completed: boolean;
  setup_step: number;
  admin_claimed: boolean;
  env_admin_configured: boolean;
  username_hint: string;
  bot_configured: boolean;
  bot_username: string;
  bot_token_masked: string;
  owner_id: string;
  owner_verified: boolean;
  monetag_zone_id: string;
  monetag_secret_set: boolean;
  monetag_secret_masked: string;
  require_postback_secret: boolean;
  encryption_key_env_configured: boolean;
  session_secret_env_configured?: boolean;
  database_connected: boolean;
}

export interface TenantInfo {
  id: number;
  slug: string;
  name: string;
  plan_tier: string;
  max_destinations: number;
  max_templates: number;
}

export interface AdminSession {
  username: string;
  token: string;
  csrf_token: string;
  expires_at?: string;
}

export interface SystemSettings {
  id: number;
  global_posting_interval_minutes: number;
  global_delete_after_minutes: number;
  scheduler_enabled: number;
  telegram_owner_id: string;
  bot_username: string;
  miniapp_url: string;
  miniapp_title: string;
  miniapp_subtitle: string;
  miniapp_banner_url?: string;
  monetag_zone_id: string;
  monetag_sdk_url: string;
  require_postback_secret: number;
  global_access_url: string;
  access_cooldown_minutes: number;
  referral_enabled: number;
  require_init_data_in_prod: number;
  bot_token_configured?: boolean;
  bot_token_masked?: string;
  bot_token_source?: 'env' | 'encrypted_db' | 'none';
  owner_env_configured?: boolean;
  monetag_zone_env_configured?: boolean;
  monetag_secret_set?: boolean;
  monetag_secret_env_configured?: boolean;
  monetag_postback_secret_masked?: string;
  miniapp_url_env_configured?: boolean;
  encryption_key_env_configured?: boolean;
  session_secret_env_configured?: boolean;
  env_admin_configured?: boolean;
  storage_info?: {
    data_dir: string;
    uploads_dir: string;
    db_path: string;
    source: 'env' | 'render_disk' | 'local';
    migrated_from_legacy: boolean;
  };
  setup_completed?: number;
  setup_step?: number;
  tenant?: TenantInfo | null;
  updated_at?: string;
}

export interface Destination {
  id: number;
  chat_id: string;
  title: string;
  type: 'group' | 'channel';
  is_active: number;
  posting_interval_minutes: number | null;
  delete_after_minutes: number | null;
  access_url: string;
  verify_membership: number;
  next_template_index: number;
  last_posted_at: string | null;
  next_post_at: string | null;
  created_at: string;
}

export interface InlineButton {
  text: string;
  url?: string;
}

export interface PostTemplate {
  id: number;
  name: string;
  title: string;
  caption: string;
  description: string;
  media_type: 'none' | 'image' | 'video';
  media_url: string;
  emojis: string;
  inline_buttons_json: string;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface MainPostRow {
  destination_id: number;
  destination_title: string;
  chat_id: string;
  destination_type: 'group' | 'channel';
  id: number | null;
  title: string | null;
  body: string | null;
  media_type: 'none' | 'image' | 'video' | null;
  media_url: string | null;
  access_button_label: string | null;
  extra_buttons_json: string | null;
  telegram_message_id: number | null;
  is_pinned: number | null;
  published_at: string | null;
  updated_at: string | null;
}

export interface QueueJob {
  id: number;
  destination_id: number;
  destination_title?: string;
  chat_id?: string;
  template_id: number | null;
  template_name?: string;
  job_type: 'auto_post' | 'delete_post';
  telegram_message_id: number | null;
  scheduled_at: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  attempts: number;
  max_attempts: number;
  next_retry_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface PostingHistoryItem {
  id: number;
  destination_id: number;
  destination_title?: string;
  chat_id?: string;
  template_id: number | null;
  template_name: string;
  telegram_message_id: number | null;
  status: 'published' | 'deleted' | 'failed';
  published_at: string;
  scheduled_delete_at: string | null;
  deleted_at: string | null;
  error_message: string | null;
}

export interface VisitorRecord {
  id: number;
  telegram_user_id: string;
  username: string;
  first_name: string;
  last_name: string;
  language_code: string;
  steps_completed: number;
  entitlement_granted: number;
  entitlement_revoked: number;
  revoked_reason: string;
  cooldown_until: string | null;
  referred_by_user_id: string | null;
  referral_code: string;
  qualified_referrals?: number;
  created_at: string;
  last_active_at: string;
}

export interface AdSessionRecord {
  id: number;
  ymid: string;
  telegram_user_id: string;
  username?: string;
  first_name?: string;
  step_number: number;
  zone_id: string;
  status: 'created' | 'sdk_completed' | 'postback_verified' | 'failed' | 'unavailable' | 'expired';
  postback_received_at: string | null;
  created_at: string;
}

export interface PostbackEventRecord {
  id: number;
  ymid: string;
  event_type: string;
  reward_event_type: string;
  estimated_price: string;
  signature_valid: number;
  is_duplicate: number;
  accepted: number;
  rejection_reason: string;
  source_ip: string;
  raw_query_json: string;
  created_at: string;
}

export interface ReferralRecord {
  id: number;
  referrer_user_id: string;
  referred_user_id: string;
  referrer_username?: string;
  referrer_first_name?: string;
  referred_username?: string;
  referred_first_name?: string;
  status: 'pending' | 'qualified';
  qualified_at: string | null;
  created_at: string;
}

export interface AuditLogRecord {
  id: number;
  actor: string;
  action: string;
  resource_type: string;
  resource_id: string;
  details_json: string;
  ip_address: string;
  created_at: string;
}

export interface OverviewAnalytics {
  destinations: { active: number; total: number };
  templates: { active: number; total: number };
  queue: { pending: number; failed: number };
  posts: { published: number; deleted: number };
  visitors: {
    total: number;
    step1: number;
    step2: number;
    step3: number;
    entitled: number;
    revoked: number;
  };
  monetag: { accepted_postbacks: number; rejected_postbacks: number };
  referrals: { total: number; qualified: number };
  daily_posts: Array<{ day: string; published: number; deleted: number }>;
  recent_activity: AuditLogRecord[];
}

export type DashboardModuleId =
  | 'overview'
  | 'queue'
  | 'destinations'
  | 'templates'
  | 'main_posts'
  | 'miniapp'
  | 'monetag'
  | 'ad_history'
  | 'access_links'
  | 'visitors'
  | 'history'
  | 'audit_settings'
  | 'backup';
