export interface MiniAppSessionResponse {
  visitor: {
    telegram_user_id: string;
    first_name: string;
    username: string;
    steps_completed: number;
    entitlement_granted: boolean;
    entitlement_revoked: boolean;
    revoked_reason: string;
    referral_code: string;
    is_preview_sandbox: boolean;
  };
  config: {
    miniapp_title: string;
    miniapp_subtitle: string;
    miniapp_banner_url?: string;
    monetag_zone_id: string;
    monetag_sdk_url: string;
    referral_enabled: boolean;
    bot_username: string;
    access_cooldown_minutes: number;
  };
  referrals: {
    total: number;
    qualified: number;
  };
  access: {
    unlocked: boolean;
    available: boolean;
    access_url: string;
    destination_title: string;
    membership_verified?: boolean;
    cooldown_remaining_seconds: number;
  };
}

export interface MiniAppStatusResponse {
  steps_completed: number;
  entitlement_granted: boolean;
  entitlement_revoked: boolean;
  revoked_reason: string;
  ad_session_status:
    | 'created'
    | 'sdk_completed'
    | 'postback_verified'
    | 'failed'
    | 'unavailable'
    | 'expired'
    | null;
  access: MiniAppSessionResponse['access'];
}

export type AdVerificationPhase =
  | 'idle'
  | 'loading_session'
  | 'showing'
  | 'verifying_postback'
  | 'step_verified'
  | 'unavailable'
  | 'failed';

export interface ToastMessage {
  id: number;
  type: 'success' | 'info' | 'warning' | 'error';
  text: string;
}

export interface TelegramThemeParams {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
}

export interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id?: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
  };
  platform?: string;
  colorScheme?: 'light' | 'dark';
  themeParams?: TelegramThemeParams;
  ready?: () => void;
  expand?: () => void;
  openTelegramLink?: (url: string) => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  MainButton?: {
    text: string;
    color?: string;
    textColor?: string;
    isVisible: boolean;
    isActive: boolean;
    setText: (text: string) => void;
    show: () => void;
    hide: () => void;
    enable: () => void;
    disable: () => void;
    showProgress: (leaveActive?: boolean) => void;
    hideProgress: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  };
}
