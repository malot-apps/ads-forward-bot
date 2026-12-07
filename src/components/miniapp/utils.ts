import type { TelegramWebAppInstance } from './types';

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { Telegram?: { WebApp?: TelegramWebAppInstance } };
  return w.Telegram?.WebApp ?? null;
}

export function toBengaliDigits(val: number | string): string {
  const map = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(val).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

export function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${toBengaliDigits(String(m).padStart(2, '0'))}:${toBengaliDigits(String(s).padStart(2, '0'))}`;
}

export function getMiniAppHeaders(previewToken?: string): Record<string, string> {
  const tg = getTelegramWebApp();
  const tgInit = tg?.initData || '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (tgInit) {
    headers['X-Telegram-Init-Data'] = tgInit;
  } else if (previewToken) {
    headers['X-Miniapp-Preview-Token'] = previewToken;
  }
  const qs = new URLSearchParams(window.location.search);
  const startParam = tg?.initDataUnsafe?.start_param || qs.get('startapp') || '';
  if (startParam) {
    headers['X-Miniapp-Start-Param'] = startParam;
  }
  return headers;
}

export function triggerHaptic(kind: 'light' | 'medium' | 'success' | 'warning' | 'error'): void {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return;
  try {
    if (kind === 'light' || kind === 'medium') {
      tg.HapticFeedback.impactOccurred(kind);
    } else {
      tg.HapticFeedback.notificationOccurred(kind);
    }
  } catch {
    // Ignore on unsupported Telegram client versions
  }
}

export function buildReferralLink(botUsername: string, referralCode: string): string {
  const cleanBot = (botUsername || '').replace(/^@/, '').trim();
  if (!cleanBot || !referralCode) return '';
  return `https://t.me/${cleanBot}?startapp=ref_${encodeURIComponent(referralCode)}`;
}
