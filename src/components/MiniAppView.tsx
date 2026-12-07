import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Gift,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch, getInMemorySession } from '../api';

const BANNER_IMAGE = '/src/assets/images/miniapp_neon_banner_1796661599623.jpg';

interface MiniAppSessionResponse {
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
    cooldown_remaining_seconds: number;
  };
}

interface MiniAppViewProps {
  previewToken?: string;
  onBackToAdmin?: () => void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: { start_param?: string };
        ready?: () => void;
        expand?: () => void;
      };
    };
    [key: string]: unknown;
  }
}

function toBengaliDigits(val: number | string): string {
  const map = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(val).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${toBengaliDigits(String(m).padStart(2, '0'))}:${toBengaliDigits(String(s).padStart(2, '0'))}`;
}

export const MiniAppView: React.FC<MiniAppViewProps> = ({ previewToken, onBackToAdmin }) => {
  const [data, setData] = useState<MiniAppSessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [activeYmid, setActiveYmid] = useState<string | null>(null);
  const [adPhase, setAdPhase] = useState<'idle' | 'showing' | 'verifying_postback' | 'failed' | 'unavailable'>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [copiedRef, setCopiedRef] = useState(false);

  const pollTimerRef = useRef<number | null>(null);

  const getMiniAppHeaders = (): Record<string, string> => {
    const tgInit = window.Telegram?.WebApp?.initData || '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (tgInit) {
      headers['X-Telegram-Init-Data'] = tgInit;
    } else if (previewToken) {
      headers['X-Miniapp-Preview-Token'] = previewToken;
    }
    const qs = new URLSearchParams(window.location.search);
    const startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param || qs.get('startapp') || '';
    if (startParam) headers['X-Miniapp-Start-Param'] = startParam;
    return headers;
  };

  const loadSession = async () => {
    setLoading(true);
    setAuthError('');
    try {
      window.Telegram?.WebApp?.ready?.();
      window.Telegram?.WebApp?.expand?.();

      const qs = new URLSearchParams(window.location.search);
      const destId = qs.get('dest') ? Number(qs.get('dest')) : undefined;
      const startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param || qs.get('startapp') || undefined;

      const res = await fetch('/api/miniapp/session', {
        method: 'POST',
        headers: getMiniAppHeaders(),
        body: JSON.stringify({ dest_id: destId, start_param: startParam }),
      });

      const json = (await res.json()) as MiniAppSessionResponse & { error?: string };
      if (!res.ok) {
        setAuthError(json.error || 'সেশন যাচাই করা যায়নি।');
        return;
      }
      setData(json);
      setCooldownSec(json.access.cooldown_remaining_seconds || 0);
    } catch {
      setAuthError('নেটওয়ার্ক সংযোগে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSession();
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, [previewToken]);

  // Dynamically load official Monetag TMA SDK script when zone_id is configured
  useEffect(() => {
    const zoneId = data?.config.monetag_zone_id;
    const sdkUrl = data?.config.monetag_sdk_url || '//libtl.com/sdk.js';
    if (!zoneId) return;

    const existing = document.querySelector(`script[data-zone="${zoneId}"]`);
    if (existing) return;

    const script = document.createElement('script');
    script.src = sdkUrl.startsWith('//') ? `https:${sdkUrl}` : sdkUrl;
    script.dataset.zone = zoneId;
    script.dataset.sdk = `show_${zoneId}`;
    script.async = true;
    document.head.appendChild(script);
  }, [data?.config.monetag_zone_id, data?.config.monetag_sdk_url]);

  // Cooldown countdown ticker
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec > 0]);

  const pollStatus = async (ymid: string) => {
    try {
      const res = await fetch(`/api/miniapp/status?ymid=${encodeURIComponent(ymid)}`, {
        headers: getMiniAppHeaders(),
      });
      if (!res.ok) return;
      const status = (await res.json()) as {
        steps_completed: number;
        entitlement_granted: boolean;
        entitlement_revoked: boolean;
        ad_session_status: string | null;
        access: MiniAppSessionResponse['access'];
      };

      if (status.ad_session_status === 'postback_verified') {
        if (pollTimerRef.current) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        setAdPhase('idle');
        setActiveYmid(null);
        setStatusMessage(
          status.steps_completed >= 3
            ? 'অভিনন্দন! আপনার ৩টি ধাপ সফলভাবে যাচাই হয়েছে।'
            : `ধাপ ${toBengaliDigits(status.steps_completed)}/৩ সফলভাবে যাচাই হয়েছে!`
        );
        await loadSession();
      } else if (status.ad_session_status === 'failed') {
        if (pollTimerRef.current) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        setAdPhase('failed');
        setStatusMessage('বিজ্ঞাপনটি ভ্যালিড হিসেবে যাচাই হয়নি। আপনার পূর্ববর্তী ধাপ সংরক্ষিত আছে, অনুগ্রহ করে পুনরায় চেষ্টা করুন।');
      }
    } catch {
      // Keep polling silently on transient network glitches
    }
  };

  const handleStartStep = async () => {
    if (!data || adPhase === 'showing' || adPhase === 'verifying_postback') return;
    setStatusMessage('');
    setAdPhase('showing');

    try {
      const res = await fetch('/api/miniapp/ad-session', {
        method: 'POST',
        headers: getMiniAppHeaders(),
        body: '{}',
      });
      const sessionData = (await res.json()) as { ymid?: string; step_number?: number; zone_id?: string; error?: string };
      if (!res.ok || !sessionData.ymid) {
        setAdPhase('failed');
        setStatusMessage(sessionData.error || 'নতুন ভেরিফিকেশন সেশন তৈরি করা যায়নি।');
        return;
      }

      const ymid = sessionData.ymid;
      setActiveYmid(ymid);

      const zoneId = sessionData.zone_id || data.config.monetag_zone_id;
      const sdkFnName = `show_${zoneId}`;
      const sdkFn = zoneId && typeof window[sdkFnName] === 'function'
        ? (window[sdkFnName] as (opts?: Record<string, unknown>) => Promise<unknown>)
        : null;

      if (sdkFn) {
        try {
          await sdkFn({ ymid, requestVar: `step_${sessionData.step_number}` });
          await fetch('/api/miniapp/ad-status', {
            method: 'POST',
            headers: getMiniAppHeaders(),
            body: JSON.stringify({ ymid, status: 'sdk_completed' }),
          });
          setAdPhase('verifying_postback');
          setStatusMessage('বিজ্ঞাপন দেখা সম্পন্ন হয়েছে। সার্ভার থেকে পোস্টব্যাক ভেরিফিকেশনের জন্য অপেক্ষা করা হচ্ছে...');
        } catch {
          await fetch('/api/miniapp/ad-status', {
            method: 'POST',
            headers: getMiniAppHeaders(),
            body: JSON.stringify({ ymid, status: 'unavailable' }),
          });
          setAdPhase('unavailable');
          setStatusMessage('এই মুহূর্তে বিজ্ঞাপনটি লোড করা যায়নি। আপনার পূর্ববর্তী ধাপ সংরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।');
          return;
        }
      } else {
        // Monetag SDK not active in preview or ad blocker active -> wait strictly for server postback
        setAdPhase('verifying_postback');
        setStatusMessage(
          zoneId
            ? 'বিজ্ঞাপন সেশন তৈরি হয়েছে। সার্ভার-সাইড পোস্টব্যাক ভেরিফিকেশন অপেক্ষমাণ...'
            : 'অ্যাড সেশন তৈরি হয়েছে (ymid জেনারেটেড)। সার্ভার পোস্টব্যাক ভেরিফিকেশনের জন্য অপেক্ষা করা হচ্ছে...'
        );
      }

      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = window.setInterval(() => {
        void pollStatus(ymid);
      }, 2000);
    } catch {
      setAdPhase('failed');
      setStatusMessage('সংযোগ বিচ্ছিন্ন হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।');
    }
  };

  const handleAdminSimulateStepPostback = async (rewardType: 'valued' | 'not_valued') => {
    if (!activeYmid) return;
    try {
      await apiFetch('/api/admin/monetag/simulate-postback', {
        method: 'POST',
        body: JSON.stringify({ ymid: activeYmid, reward_event_type: rewardType }),
      });
      await pollStatus(activeYmid);
    } catch {
      // Ignore if not logged in as admin
    }
  };

  const handleRetryAccessLink = async () => {
    if (cooldownSec > 0) return;
    setStatusMessage('');
    try {
      const res = await fetch('/api/miniapp/retry-access', {
        method: 'POST',
        headers: getMiniAppHeaders(),
        body: '{}',
      });
      const json = (await res.json()) as {
        available: boolean;
        access_url?: string;
        cooldown_remaining_seconds?: number;
        message?: string;
      };
      if (json.available && json.access_url) {
        await loadSession();
      } else {
        setCooldownSec(json.cooldown_remaining_seconds || 300);
        setStatusMessage('লিংকটি এখনও প্রস্তুত নয়। অনুগ্রহ করে ৫ মিনিট পর পুনরায় চেষ্টা করুন।');
      }
    } catch {
      setStatusMessage('পুনরায় চেষ্টা করতে ব্যর্থ হয়েছে।');
    }
  };

  const handleCopyReferral = async () => {
    if (!data) return;
    const bot = data.config.bot_username || 'YourBot';
    const refUrl = `https://t.me/${bot}?startapp=ref_${data.visitor.referral_code}`;
    await navigator.clipboard.writeText(refUrl);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  };

  const adminLoggedIn = Boolean(getInMemorySession()?.token);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050811] text-slate-100 flex items-center justify-center p-6 font-bengali">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 rounded-full border-2 border-sky-400 border-t-transparent animate-spin mx-auto" />
          <p className="text-sm text-slate-300">পোর্টাল লোড হচ্ছে...</p>
        </div>
      </div>
    );
  }

  if (authError || !data) {
    return (
      <div className="min-h-screen bg-[#050811] text-slate-100 flex items-center justify-center p-6 font-bengali">
        <div className="max-w-md w-full neon-glass rounded-3xl p-6 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-sky-400 mx-auto" />
          <h1 className="text-lg font-semibold text-white">টেলিগ্রাম ভেরিফিকেশন প্রয়োজন</h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            {authError || 'এই মিনি অ্যাপটি শুধুমাত্র অফিশিয়াল টেলিগ্রাম বটের মাধ্যমে ব্যবহারযোগ্য।'}
          </p>
          {onBackToAdmin && (
            <button
              onClick={onBackToAdmin}
              className="w-full py-3 px-4 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-300 text-sm font-medium cursor-pointer"
            >
              অ্যাডমিন ড্যাশবোর্ডে ফিরে যান
            </button>
          )}
        </div>
      </div>
    );
  }

  const stepsDone = data.visitor.steps_completed;
  const currentStep = Math.min(3, stepsDone + 1);
  const unlocked = data.access.unlocked && !data.visitor.entitlement_revoked;
  const botName = data.config.bot_username || 'TelePulseBot';
  const referralLink = `https://t.me/${botName}?startapp=ref_${data.visitor.referral_code}`;

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 font-bengali relative overflow-x-hidden pb-10">
      {/* Electric Blue Ambient Glow */}
      <div
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[540px] h-[340px] rounded-full opacity-25 blur-[110px]"
        style={{ background: 'radial-gradient(circle, #00c2ff 0%, #2563eb 50%, transparent 80%)' }}
      />

      <div className="max-w-lg mx-auto px-4 pt-4 relative z-10 space-y-5">
        {/* Top Bar for Preview Return if launched from Admin */}
        {onBackToAdmin && (
          <div className="flex items-center justify-between py-2">
            <button
              onClick={onBackToAdmin}
              className="inline-flex items-center gap-1.5 text-xs text-sky-300 hover:text-sky-200 min-h-[40px] px-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>অ্যাডমিন প্যানেলে ফিরুন</span>
            </button>
            <span className="text-[11px] text-slate-400">প্রিভিউ স্যান্ডবক্স সক্রিয়</span>
          </div>
        )}

        {/* Hero Glass Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="rounded-3xl overflow-hidden neon-glass neon-border-glow"
        >
          <div className="relative h-36 bg-slate-900">
            <img
              src={BANNER_IMAGE}
              alt="প্রিমিয়াম অ্যাক্সেস পোর্টাল ব্যানার"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#070B16] via-[#070B16]/55 to-transparent" />
            <div className="absolute bottom-3.5 left-5 right-5">
              <h1 className="text-lg font-bold text-white leading-snug">
                {data.config.miniapp_title || 'প্রিমিয়াম অ্যাক্সেস পোর্টাল'}
              </h1>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {data.config.miniapp_subtitle ||
                '৩টি ভেরিফিকেশন ধাপ সম্পন্ন করে প্রাইভেট গ্রুপ অ্যাক্সেস আনলক করুন।'}
            </p>

            {/* 3-Step Progress Header */}
            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-slate-300 font-medium">ভেরিফিকেশন অগ্রগতি</span>
              <span className="text-sky-300 font-semibold">
                ধাপ {toBengaliDigits(stepsDone)}/৩ সম্পন্ন
              </span>
            </div>

            {/* 3 Step Cards */}
            <div className="grid grid-cols-3 gap-2.5">
              {[1, 2, 3].map((step) => {
                const isVerified = stepsDone >= step;
                const isCurrent = !unlocked && !data.visitor.entitlement_revoked && currentStep === step;
                return (
                  <div
                    key={step}
                    className={`rounded-2xl p-3 border text-center transition-all ${
                      isVerified
                        ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                        : isCurrent
                        ? 'bg-[#0D1528] border-sky-400/40 text-white'
                        : 'bg-[#070B16]/80 border-slate-800/80 text-slate-500'
                    }`}
                  >
                    <div className="flex justify-center mb-1.5">
                      {isVerified ? (
                        <CheckCircle2 className="w-5 h-5 text-sky-400" />
                      ) : isCurrent ? (
                        <Play className="w-5 h-5 text-sky-300" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-600" />
                      )}
                    </div>
                    <div className="text-xs font-semibold">ধাপ {toBengaliDigits(step)}/৩</div>
                    <div className="text-[11px] mt-0.5 opacity-80">
                      {isVerified ? 'যাচাইকৃত' : isCurrent ? 'প্রস্তুত' : 'অপেক্ষমাণ'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </motion.div>

        {/* Status Feedback Banner */}
        {statusMessage && (
          <div
            className={`rounded-2xl px-4 py-3.5 border text-xs sm:text-sm leading-relaxed ${
              adPhase === 'failed' || adPhase === 'unavailable'
                ? 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                : 'bg-sky-500/10 border-sky-400/30 text-sky-200'
            }`}
          >
            {statusMessage}
          </div>
        )}

        {/* Main Interactive Action Card */}
        <div className="rounded-3xl neon-glass p-5 space-y-4">
          {data.visitor.entitlement_revoked ? (
            <div className="text-center space-y-2 py-2">
              <ShieldAlert className="w-9 h-9 text-rose-400 mx-auto" />
              <h2 className="text-base font-semibold text-white">অ্যাক্সেস বাতিল করা হয়েছে</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                অ্যাডমিন কর্তৃক আপনার অ্যাক্সেস অনুমোদন বাতিল করা হয়েছে। অনুগ্রহ করে সাপোর্টে যোগাযোগ করুন।
              </p>
            </div>
          ) : unlocked ? (
            data.access.available && data.access.access_url ? (
              <div className="space-y-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center mx-auto text-emerald-400">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">অ্যাক্সেস সফলভাবে আনলক হয়েছে!</h2>
                  <p className="text-xs text-slate-300 mt-1">
                    {data.access.destination_title
                      ? `${data.access.destination_title} — প্রবেশ করতে নিচের বাটনে ক্লিক করুন।`
                      : 'প্রাইভেট গ্রুপ বা চ্যানেলে প্রবেশ করতে নিচের বাটনে ক্লিক করুন।'}
                  </p>
                </div>
                <a
                  href={data.access.access_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] electric-cta rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                >
                  <span>এখনই প্রবেশ করুন</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            ) : (
              <div className="space-y-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center mx-auto text-amber-300">
                  <Clock className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">অ্যাক্সেস লিংকটি এখনও প্রস্তুত নয়</h2>
                  <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                    আপনার ৩টি ভেরিফিকেশন ধাপ সফলভাবে সম্পন্ন হয়েছে, তবে এই মুহূর্তে অ্যাক্সেস লিংকটি উপলব্ধ নেই। অনুগ্রহ করে কিছুক্ষণ পর পুনরায় চেষ্টা করুন।
                  </p>
                </div>
                <button
                  onClick={() => void handleRetryAccessLink()}
                  disabled={cooldownSec > 0}
                  className="w-full min-h-[48px] rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-200 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>
                    {cooldownSec > 0
                      ? `পুনরায় চেষ্টা করুন (${formatCountdown(cooldownSec)})`
                      : 'পুনরায় চেষ্টা করুন'}
                  </span>
                </button>
              </div>
            )
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    ধাপ {toBengaliDigits(currentStep)}/৩ ভেরিফিকেশন
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    সার্ভার-সাইড পোস্টব্যাক যাচাইয়ের মাধ্যমে পরবর্তী ধাপ আনলক হবে।
                  </p>
                </div>
              </div>

              <button
                onClick={() => void handleStartStep()}
                disabled={adPhase === 'showing' || adPhase === 'verifying_postback'}
                className="w-full min-h-[50px] electric-cta rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 transition-transform active:scale-[0.98] cursor-pointer"
              >
                {adPhase === 'verifying_postback' ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>পোস্টব্যাক যাচাই চলছে...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    <span>
                      {adPhase === 'failed' || adPhase === 'unavailable'
                        ? `ধাপ ${toBengaliDigits(currentStep)}/৩ পুনরায় চেষ্টা করুন`
                        : `ধাপ ${toBengaliDigits(currentStep)}/৩ শুরু করুন`}
                    </span>
                  </>
                )}
              </button>

              {activeYmid && adPhase === 'verifying_postback' && (
                <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>সেশন আইডি (ymid):</span>
                    <button
                      onClick={() => void pollStatus(activeYmid)}
                      className="text-sky-300 hover:text-sky-200 font-medium cursor-pointer"
                    >
                      স্ট্যাটাস চেক করুন
                    </button>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-sky-300/90 bg-[#070B16] p-2.5 rounded-xl border border-slate-800 break-all select-all">
                    {activeYmid}
                  </div>

                  {/* Admin-only staging verification trigger when previewing inside Dashboard */}
                  {data.visitor.is_preview_sandbox && adminLoggedIn && (
                    <div className="pt-2 flex flex-wrap gap-2">
                      <button
                        onClick={() => void handleAdminSimulateStepPostback('valued')}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs font-medium cursor-pointer"
                      >
                        Admin Test: Valued Postback
                      </button>
                      <button
                        onClick={() => void handleAdminSimulateStepPostback('not_valued')}
                        className="flex-1 py-2 px-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 text-xs font-medium cursor-pointer"
                      >
                        Admin Test: Not Valued
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Optional Referral Card */}
        {data.config.referral_enabled && (
          <div className="rounded-3xl neon-glass p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-semibold text-white">বন্ধুদের আমন্ত্রণ জানান (ঐচ্ছিক)</h3>
              </div>
              <span className="text-xs text-slate-400">
                সফল রেফারেল: {toBengaliDigits(data.referrals.qualified)}
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              শেয়ার করা বাধ্যতামূলক নয়। আপনি চাইলে আপনার ব্যক্তিগত রেফারেল লিংকটি বন্ধুদের সাথে শেয়ার করতে পারেন।
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={referralLink}
                className="flex-1 px-3 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-xs text-slate-300 font-mono-tabular"
              />
              <button
                onClick={() => void handleCopyReferral()}
                className="min-h-[44px] px-4 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedRef ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedRef ? 'কপি হয়েছে' : 'কপি'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
