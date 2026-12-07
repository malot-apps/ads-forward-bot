import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { apiFetch, getInMemorySession, resolveApiUrl } from '../api';
import { AccessUnlockCard } from './miniapp/AccessUnlockCard';
import { AdvertisementCard } from './miniapp/AdvertisementCard';
import { ErrorScreen } from './miniapp/ErrorScreen';
import { HeroCard } from './miniapp/HeroCard';
import { LoadingScreen } from './miniapp/LoadingScreen';
import { MiniAppHeader } from './miniapp/MiniAppHeader';
import { ReferralCard } from './miniapp/ReferralCard';
import { StatusToast } from './miniapp/StatusToast';
import type {
  AdVerificationPhase,
  MiniAppSessionResponse,
  MiniAppStatusResponse,
  ToastMessage,
} from './miniapp/types';
import { UserProfileCard } from './miniapp/UserProfileCard';
import { VerificationProgress } from './miniapp/VerificationProgress';
import {
  getMiniAppHeaders,
  getTelegramWebApp,
  toBengaliDigits,
  triggerHaptic,
} from './miniapp/utils';

interface MiniAppViewProps {
  previewToken?: string;
  onBackToAdmin?: () => void;
}

export const MiniAppView: React.FC<MiniAppViewProps> = ({
  previewToken,
  onBackToAdmin,
}) => {
  const [data, setData] = useState<MiniAppSessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeYmid, setActiveYmid] = useState<string | null>(null);
  const [adPhase, setAdPhase] = useState<AdVerificationPhase>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [retryingAccess, setRetryingAccess] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const stepRequestLockRef = useRef(false);

  const showToast = useCallback(
    (type: ToastMessage['type'], text: string) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), type, text });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 4200);
    },
    []
  );

  // Initialize official Telegram WebApp SDK cleanly
  useEffect(() => {
    const tg = getTelegramWebApp();
    if (!tg) return;
    try {
      tg.ready?.();
      tg.expand?.();
      tg.setHeaderColor?.('#050811');
      tg.setBackgroundColor?.('#050811');
    } catch {
      // Ignore unsupported Telegram WebApp API methods
    }
  }, []);

  // Wire Telegram BackButton when previewing from Admin inside Telegram WebView
  useEffect(() => {
    const tg = getTelegramWebApp();
    if (!tg?.BackButton || !onBackToAdmin) return;
    try {
      tg.BackButton.show();
      tg.BackButton.onClick(onBackToAdmin);
    } catch {
      // Ignore
    }
    return () => {
      try {
        tg.BackButton?.offClick(onBackToAdmin);
        tg.BackButton?.hide();
      } catch {
        // Ignore
      }
    };
  }, [onBackToAdmin]);

  const loadSession = useCallback(
    async (background = false) => {
      if (background) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setAuthError('');

      try {
        const tg = getTelegramWebApp();
        const qs = new URLSearchParams(window.location.search);
        const destRaw = qs.get('dest');
        const destId = destRaw && /^\d+$/.test(destRaw) ? Number(destRaw) : undefined;
        const startParam =
          tg?.initDataUnsafe?.start_param || qs.get('startapp') || undefined;

        const res = await fetch(resolveApiUrl('/api/miniapp/session'), {
          method: 'POST',
          headers: getMiniAppHeaders(previewToken),
          body: JSON.stringify({ dest_id: destId, start_param: startParam }),
        });

        const json = (await res.json()) as MiniAppSessionResponse & { error?: string };
        if (!res.ok) {
          setAuthError(json.error || 'টেলিগ্রাম সেশন যাচাই করা যায়নি।');
          return;
        }
        setData(json);
        setCooldownSec(json.access.cooldown_remaining_seconds || 0);
      } catch {
        setAuthError(
          'নেটওয়ার্ক সংযোগে সমস্যা হয়েছে। অনুগ্রহ করে ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [previewToken]
  );

  useEffect(() => {
    void loadSession(false);
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [loadSession]);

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

  const stopPolling = () => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const pollStatus = useCallback(
    async (ymid: string) => {
      try {
        const res = await fetch(
          resolveApiUrl(`/api/miniapp/status?ymid=${encodeURIComponent(ymid)}`),
          { headers: getMiniAppHeaders(previewToken) }
        );
        if (!res.ok) return;
        const status = (await res.json()) as MiniAppStatusResponse;

        if (status.ad_session_status === 'postback_verified') {
          stopPolling();
          setAdPhase('step_verified');
          setActiveYmid(null);
          triggerHaptic('success');

          const msg =
            status.steps_completed >= 3
              ? 'অভিনন্দন! আপনার ৩টি ধাপই সফলভাবে যাচাই হয়েছে।'
              : `ধাপ ${toBengaliDigits(status.steps_completed)}/৩ সফলভাবে যাচাই হয়েছে!`;
          setStatusMessage(msg);
          showToast('success', msg);

          await loadSession(true);
          window.setTimeout(() => {
            setAdPhase((prev) => (prev === 'step_verified' ? 'idle' : prev));
          }, 900);
        } else if (status.ad_session_status === 'failed') {
          stopPolling();
          setAdPhase('failed');
          triggerHaptic('error');
          const failMsg =
            'বিজ্ঞাপনটি ভ্যালিড হিসেবে যাচাই হয়নি। আপনার পূর্ববর্তী ধাপ সংরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।';
          setStatusMessage(failMsg);
          showToast('warning', failMsg);
        } else if (status.ad_session_status === 'unavailable') {
          stopPolling();
          setAdPhase('unavailable');
          triggerHaptic('warning');
        }
      } catch {
        // Keep polling silently on transient network glitches
      }
    },
    [loadSession, previewToken, showToast]
  );

  const handleStartStep = useCallback(async () => {
    if (
      !data ||
      stepRequestLockRef.current ||
      adPhase === 'loading_session' ||
      adPhase === 'showing' ||
      adPhase === 'verifying_postback'
    ) {
      return;
    }

    stepRequestLockRef.current = true;
    triggerHaptic('light');
    setStatusMessage('');
    setAdPhase('loading_session');

    try {
      const res = await fetch(resolveApiUrl('/api/miniapp/ad-session'), {
        method: 'POST',
        headers: getMiniAppHeaders(previewToken),
        body: '{}',
      });
      const sessionData = (await res.json()) as {
        ymid?: string;
        step_number?: number;
        zone_id?: string;
        error?: string;
      };

      if (!res.ok || !sessionData.ymid) {
        setAdPhase('failed');
        const errMsg = sessionData.error || 'নতুন ভেরিফিকেশন সেশন তৈরি করা যায়নি।';
        setStatusMessage(errMsg);
        showToast('error', errMsg);
        triggerHaptic('error');
        return;
      }

      const ymid = sessionData.ymid;
      setActiveYmid(ymid);

      const zoneId = sessionData.zone_id || data.config.monetag_zone_id;
      const sdkFnName = `show_${zoneId}`;
      const win = window as unknown as Record<string, unknown>;
      const sdkFn =
        zoneId && typeof win[sdkFnName] === 'function'
          ? (win[sdkFnName] as (opts?: Record<string, unknown>) => Promise<unknown>)
          : null;

      if (sdkFn) {
        setAdPhase('showing');
        try {
          await sdkFn({ ymid, requestVar: `step_${sessionData.step_number}` });
          await fetch(resolveApiUrl('/api/miniapp/ad-status'), {
            method: 'POST',
            headers: getMiniAppHeaders(previewToken),
            body: JSON.stringify({ ymid, status: 'sdk_completed' }),
          });
          setAdPhase('verifying_postback');
          const waitMsg =
            'বিজ্ঞাপন দেখা সম্পন্ন হয়েছে। সার্ভার থেকে পোস্টব্যাক যাচাইয়ের জন্য অপেক্ষা করা হচ্ছে...';
          setStatusMessage(waitMsg);
          showToast('info', waitMsg);
        } catch {
          await fetch(resolveApiUrl('/api/miniapp/ad-status'), {
            method: 'POST',
            headers: getMiniAppHeaders(previewToken),
            body: JSON.stringify({ ymid, status: 'unavailable' }),
          }).catch(() => undefined);
          setAdPhase('unavailable');
          const unavailMsg =
            'এই মুহূর্তে বিজ্ঞাপনটি লোড করা যায়নি। আপনার পূর্ববর্তী ধাপ সংরক্ষিত আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।';
          setStatusMessage(unavailMsg);
          showToast('warning', unavailMsg);
          triggerHaptic('warning');
          return;
        }
      } else {
        // Monetag SDK inactive in preview or ad-blocker present -> wait strictly for server postback
        setAdPhase('verifying_postback');
        const waitMsg = zoneId
          ? 'বিজ্ঞাপন সেশন তৈরি হয়েছে। সার্ভার-সাইড পোস্টব্যাক ভেরিফিকেশন অপেক্ষমাণ...'
          : 'সেশন তৈরি হয়েছে (ymid প্রস্তুত)। সার্ভার পোস্টব্যাক যাচাইয়ের জন্য অপেক্ষা করা হচ্ছে...';
        setStatusMessage(waitMsg);
        showToast('info', waitMsg);
      }

      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        void pollStatus(ymid);
      }, 2000);
    } catch {
      setAdPhase('failed');
      const netMsg = 'নেটওয়ার্ক সংযোগ বিচ্ছিন্ন হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।';
      setStatusMessage(netMsg);
      showToast('error', netMsg);
      triggerHaptic('error');
    } finally {
      stepRequestLockRef.current = false;
    }
  }, [adPhase, data, pollStatus, previewToken, showToast]);

  const handleAdminSimulateStepPostback = async (rewardType: 'valued' | 'not_valued') => {
    if (!activeYmid) return;
    try {
      await apiFetch('/api/admin/monetag/simulate-postback', {
        method: 'POST',
        body: JSON.stringify({ ymid: activeYmid, reward_event_type: rewardType }),
      });
      await pollStatus(activeYmid);
    } catch {
      showToast('error', 'স্যান্ডবক্স পোস্টব্যাক সিমুলেশন ব্যর্থ হয়েছে।');
    }
  };

  const handleOpenAccessUrl = useCallback((url: string) => {
    if (!url) return;
    triggerHaptic('medium');
    const tg = getTelegramWebApp();
    if (tg && url.startsWith('https://t.me/') && tg.openTelegramLink) {
      tg.openTelegramLink(url);
      return;
    }
    if (tg?.openLink) {
      tg.openLink(url);
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  }, []);

  const handleRetryAccessLink = async () => {
    if (cooldownSec > 0 || retryingAccess) return;
    setRetryingAccess(true);
    setStatusMessage('');
    try {
      const res = await fetch(resolveApiUrl('/api/miniapp/retry-access'), {
        method: 'POST',
        headers: getMiniAppHeaders(previewToken),
        body: '{}',
      });
      const json = (await res.json()) as {
        available: boolean;
        access_url?: string;
        cooldown_remaining_seconds?: number;
        message?: string;
      };
      if (json.available && json.access_url) {
        triggerHaptic('success');
        showToast('success', 'অ্যাক্সেস লিংক এখন প্রস্তুত হয়েছে!');
        await loadSession(true);
      } else {
        setCooldownSec(json.cooldown_remaining_seconds || 300);
        const msg =
          json.message ||
          'লিংকটি এখনও প্রস্তুত নয়। অনুগ্রহ করে কুলডাউন সময় শেষ হলে পুনরায় চেষ্টা করুন।';
        setStatusMessage(msg);
        showToast('warning', msg);
      }
    } catch {
      showToast('error', 'পুনরায় চেষ্টা করতে ব্যর্থ হয়েছে।');
    } finally {
      setRetryingAccess(false);
    }
  };

  const handleCopyReferral = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      triggerHaptic('success');
      showToast('success', 'রেফারেল লিংক ক্লিপবোর্ডে কপি হয়েছে।');
    } catch {
      showToast('error', 'লিংক কপি করা যায়নি।');
    }
  };

  const handleShareReferral = async (url: string) => {
    const tg = getTelegramWebApp();
    const shareText = encodeURIComponent(
      data?.config.miniapp_title || 'প্রিমিয়াম অ্যাক্সেস পোর্টালে যোগ দিন'
    );
    const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${shareText}`;

    if (tg?.openTelegramLink) {
      triggerHaptic('light');
      tg.openTelegramLink(tgShareUrl);
      return;
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: data?.config.miniapp_title || 'TelePulse',
          url,
        });
        return;
      } catch {
        // User cancelled or unsupported -> fallback to copy
      }
    }
    await handleCopyReferral(url);
  };

  // Sync Telegram MainButton cleanly when running inside real Telegram WebApp
  useEffect(() => {
    const tg = getTelegramWebApp();
    const mainBtn = tg?.MainButton;
    if (!tg?.initData || !mainBtn || !data) return;

    const unlocked = data.access.unlocked && !data.visitor.entitlement_revoked;
    const isBusy =
      adPhase === 'loading_session' ||
      adPhase === 'showing' ||
      adPhase === 'verifying_postback';

    let handler: (() => void) | null = null;

    if (data.visitor.entitlement_revoked) {
      mainBtn.hide();
    } else if (unlocked && data.access.available && data.access.access_url) {
      mainBtn.setText('প্রবেশ করুন');
      mainBtn.enable();
      mainBtn.hideProgress();
      mainBtn.show();
      handler = () => handleOpenAccessUrl(data.access.access_url);
      mainBtn.onClick(handler);
    } else if (!unlocked) {
      mainBtn.setText(
        isBusy ? 'যাচাই চলছে...' : 'বিজ্ঞাপন দেখুন ও ধাপ সম্পন্ন করুন'
      );
      if (isBusy) {
        mainBtn.disable();
        mainBtn.showProgress(true);
      } else {
        mainBtn.enable();
        mainBtn.hideProgress();
      }
      mainBtn.show();
      handler = () => {
        void handleStartStep();
      };
      mainBtn.onClick(handler);
    } else {
      mainBtn.hide();
    }

    return () => {
      if (handler) mainBtn.offClick(handler);
      mainBtn.hideProgress();
      mainBtn.hide();
    };
  }, [adPhase, data, handleOpenAccessUrl, handleStartStep]);

  const adminLoggedIn = Boolean(getInMemorySession()?.token);

  if (loading) {
    return <LoadingScreen />;
  }

  if (authError || !data) {
    return (
      <ErrorScreen
        message={authError}
        onRetry={() => void loadSession(false)}
        onBackToAdmin={onBackToAdmin}
      />
    );
  }

  const tg = getTelegramWebApp();
  const isTelegramConnected = Boolean(tg?.initData);
  const avatarUrl = tg?.initDataUnsafe?.user?.photo_url;

  const stepsDone = data.visitor.steps_completed;
  const currentStep = Math.min(3, stepsDone + 1);
  const unlocked = data.access.unlocked && !data.visitor.entitlement_revoked;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#050811] text-slate-100 font-bengali relative overflow-x-hidden pb-safe">
        {/* Ambient Electric Blue & Cyan Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[320px] rounded-full opacity-25 blur-[115px]"
          style={{
            background:
              'radial-gradient(circle, #06b6d4 0%, #2563eb 52%, transparent 80%)',
          }}
        />

        <StatusToast toast={toast} onDismiss={() => setToast(null)} />

        <MiniAppHeader
          appTitle={data.config.miniapp_title || 'TelePulse'}
          firstName={data.visitor.first_name}
          avatarUrl={avatarUrl}
          isPreviewSandbox={data.visitor.is_preview_sandbox}
          isTelegramConnected={isTelegramConnected}
          refreshing={refreshing}
          onRefresh={() => void loadSession(true)}
          onBackToAdmin={onBackToAdmin}
        />

        <main className="max-w-lg lg:max-w-5xl mx-auto px-4 pt-4 pb-6 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Primary Verification & Unlock Column */}
            <div className="lg:col-span-7 space-y-5">
              <HeroCard
                title={data.config.miniapp_title}
                subtitle={data.config.miniapp_subtitle}
                bannerUrl={data.config.miniapp_banner_url}
                unlocked={unlocked}
                stepsCompleted={stepsDone}
                onStartAction={() => {
                  const target = document.getElementById('ad-verification-card');
                  target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
              />

              <VerificationProgress
                stepsCompleted={stepsDone}
                unlocked={unlocked}
                revoked={data.visitor.entitlement_revoked}
                adPhase={adPhase}
              />

              {data.visitor.entitlement_revoked || unlocked ? (
                <AccessUnlockCard
                  revoked={data.visitor.entitlement_revoked}
                  revokedReason={data.visitor.revoked_reason}
                  available={data.access.available}
                  accessUrl={data.access.access_url}
                  destinationTitle={data.access.destination_title}
                  membershipVerified={data.access.membership_verified}
                  cooldownSec={cooldownSec}
                  retrying={retryingAccess}
                  onOpenAccessUrl={handleOpenAccessUrl}
                  onRetryAccess={() => void handleRetryAccessLink()}
                />
              ) : (
                <AdvertisementCard
                  currentStep={currentStep}
                  stepsCompleted={stepsDone}
                  adPhase={adPhase}
                  activeYmid={activeYmid}
                  statusMessage={statusMessage}
                  zoneId={data.config.monetag_zone_id}
                  isPreviewSandbox={data.visitor.is_preview_sandbox}
                  adminLoggedIn={adminLoggedIn}
                  onStartStep={() => void handleStartStep()}
                  onCheckStatus={(ymid) => void pollStatus(ymid)}
                  onAdminSimulatePostback={(rt) =>
                    void handleAdminSimulateStepPostback(rt)
                  }
                />
              )}
            </div>

            {/* Secondary Activity & Referral Column */}
            <div className="lg:col-span-5 space-y-5">
              <UserProfileCard
                firstName={data.visitor.first_name}
                username={data.visitor.username}
                stepsCompleted={stepsDone}
                unlocked={unlocked}
                revoked={data.visitor.entitlement_revoked}
                referralEnabled={data.config.referral_enabled}
                totalReferrals={data.referrals.total}
                qualifiedReferrals={data.referrals.qualified}
              />

              {data.config.referral_enabled && (
                <ReferralCard
                  botUsername={data.config.bot_username}
                  referralCode={data.visitor.referral_code}
                  totalReferrals={data.referrals.total}
                  qualifiedReferrals={data.referrals.qualified}
                  onCopyLink={(url) => void handleCopyReferral(url)}
                  onShareLink={(url) => void handleShareReferral(url)}
                />
              )}
            </div>
          </div>
        </main>
      </div>
    </MotionConfig>
  );
};
