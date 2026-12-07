import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  Lock,
  Rocket,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { apiFetch, setInMemorySession } from '../api';
import type { AdminSession, AuthStatus, SetupStatus } from '../types';

interface SetupWizardProps {
  authStatus: AuthStatus;
  session: AdminSession | null;
  onAuthenticated: (session: AdminSession) => void;
  onSetupComplete: () => void;
  onBackToDashboard?: () => void;
}

const STEP_LABELS = [
  'অ্যাডমিন অ্যাকাউন্ট',
  'বট টোকেন',
  'ওনার আইডি',
  'Monetag ও পোস্টব্যাক',
  'কনফিগারেশন যাচাই',
  'সক্রিয় করুন',
];

export const SetupWizard: React.FC<SetupWizardProps> = ({
  authStatus,
  session,
  onAuthenticated,
  onSetupComplete,
  onBackToDashboard,
}) => {
  const [step, setStep] = useState<number>(session ? 2 : 1);
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successNote, setSuccessNote] = useState('');

  // Step 1 fields
  const [username, setUsername] = useState(authStatus.username_hint || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Step 2 fields
  const [botToken, setBotToken] = useState('');
  const [botResult, setBotResult] = useState<{ username: string; id: number; first_name?: string } | null>(
    null
  );

  // Step 3 fields
  const [ownerId, setOwnerId] = useState('');
  const [ownerVerifiedMsg, setOwnerVerifiedMsg] = useState('');

  // Step 4 fields
  const [zoneId, setZoneId] = useState('');
  const [postbackSecret, setPostbackSecret] = useState('');
  const [requireSecret, setRequireSecret] = useState(true);
  const [revealedSecretOnce, setRevealedSecretOnce] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const loadSetupStatus = async (syncStep = false) => {
    try {
      const s = await apiFetch<SetupStatus>('/api/setup/status');
      setSetupStatus(s);
      if (s.owner_id && !ownerId) setOwnerId(s.owner_id);
      if (s.monetag_zone_id && !zoneId) setZoneId(s.monetag_zone_id);
      setRequireSecret(s.require_postback_secret);
      if (syncStep) {
        if (!session && !s.admin_claimed) {
          setStep(1);
        } else if (session) {
          const target = Math.min(6, Math.max(2, s.setup_step || 2));
          setStep(s.setup_completed ? 5 : target);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'সেটআপ স্ট্যাটাস লোড করা যায়নি।');
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void loadSetupStatus(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token]);

  const handleStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessNote('');

    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      setError('অ্যাডমিন ইউজারনেম কমপক্ষে ৩ অক্ষরের হতে হবে।');
      return;
    }
    if (password.length < 8) {
      setError('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।');
      return;
    }
    if (password !== confirmPassword) {
      setError('দুটি পাসওয়ার্ড এক রকম হয়নি। অনুগ্রহ করে মিলিয়ে দেখুন।');
      return;
    }

    setSubmitting(true);
    try {
      const newSession = await apiFetch<AdminSession>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ username: cleanUser, password }),
      });
      setInMemorySession(newSession);
      onAuthenticated(newSession);
      setSuccessNote('অ্যাডমিন অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে!');
      setStep(2);
      await loadSetupStatus(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অ্যাকাউন্ট তৈরি করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidateBot = async (useExisting = false) => {
    setError('');
    setSuccessNote('');

    if (!useExisting && !botToken.trim()) {
      setError('অনুগ্রহ করে @BotFather থেকে প্রাপ্ত টেলিগ্রাম বট টোকেনটি লিখুন।');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        bot: { id: number; username: string; first_name: string };
        bot_token_masked: string;
      }>('/api/setup/validate-bot', {
        method: 'POST',
        body: JSON.stringify(useExisting ? { use_existing: true } : { bot_token: botToken.trim() }),
      });
      setBotResult(res.bot);
      setBotToken('');
      setSuccessNote(`টেলিগ্রাম বট @${res.bot.username} (ID: ${res.bot.id}) সফলভাবে যাচাই ও এনক্রিপ্ট করে সংরক্ষণ করা হয়েছে।`);
      await loadSetupStatus(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'বট টোকেন যাচাই ব্যর্থ হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidateOwner = async (sendPing: boolean) => {
    setError('');
    setSuccessNote('');
    setOwnerVerifiedMsg('');

    const cleanId = ownerId.trim();
    if (!/^\d{5,20}$/.test(cleanId)) {
      setError('সঠিক সংখ্যাসূচক টেলিগ্রাম ওনার আইডি দিন (যেমন: 123456789)।');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        owner_id: string;
        owner_name: string;
        ping_sent: boolean;
      }>('/api/setup/validate-owner', {
        method: 'POST',
        body: JSON.stringify({ owner_id: cleanId, send_test_ping: sendPing }),
      });
      setOwnerVerifiedMsg(
        res.ping_sent
          ? `ওনার আইডি ${res.owner_id} (${res.owner_name || 'Verified'}) যাচাই হয়েছে এবং টেস্ট মেসেজ পাঠানো হয়েছে।`
          : `ওনার আইডি ${res.owner_id} সংরক্ষিত হয়েছে।`
      );
      setSuccessNote('টেলিগ্রাম ওনার আইডি সফলভাবে সংরক্ষণ করা হয়েছে।');
      await loadSetupStatus(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ওনার আইডি যাচাই করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMonetag = async (generateRandom = false) => {
    setError('');
    setSuccessNote('');

    const cleanZone = zoneId.trim();
    if (!/^\d{4,15}$/.test(cleanZone)) {
      setError('সঠিক Monetag Zone ID দিন (শুধুমাত্র সংখ্যা, যেমন: 8912345)।');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        monetag_zone_id: string;
        monetag_secret_set: boolean;
        monetag_secret_masked: string;
        generated_secret_once?: string;
      }>('/api/setup/monetag', {
        method: 'POST',
        body: JSON.stringify({
          monetag_zone_id: cleanZone,
          monetag_postback_secret: generateRandom ? '' : postbackSecret.trim(),
          require_postback_secret: requireSecret,
          generate_secret: generateRandom,
        }),
      });
      const shownSecret = res.generated_secret_once || postbackSecret.trim();
      if (shownSecret) {
        setRevealedSecretOnce(shownSecret);
      }
      setPostbackSecret('');
      setSuccessNote('Monetag Zone ID এবং Postback Secret নিরাপদভাবে এনক্রিপ্ট করে সংরক্ষণ করা হয়েছে।');
      await loadSetupStatus(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Monetag কনফিগারেশন সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteSetup = async () => {
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/setup/complete', { method: 'POST' });
      onSetupComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'প্ল্যাটফর্ম সক্রিয় করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const postbackTemplateUrl = `${window.location.origin}/api/monetag/postback?ymid={ymid}&zone_id={zone_id}&event_type={event_type}&reward_event_type={reward_event_type}&estimated_price={estimated_price}${
    revealedSecretOnce ? `&secret=${encodeURIComponent(revealedSecretOnce)}` : '&secret=YOUR_POSTBACK_SECRET'
  }`;

  const copyPostbackUrl = async () => {
    await navigator.clipboard.writeText(postbackTemplateUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  if (loadingStatus) {
    return (
      <div className="min-h-screen bg-[#050811] text-slate-300 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 py-8 px-4 sm:px-6 relative overflow-hidden font-bengali">
      {/* Subtle electric blue radial aura */}
      <div
        className="pointer-events-none fixed -top-40 left-1/2 -translate-x-1/2 w-[820px] h-[440px] rounded-full opacity-25 blur-[130px]"
        style={{ background: 'radial-gradient(circle, #0ea5e9 0%, #1d4ed8 45%, transparent 75%)' }}
      />

      <div className="max-w-3xl mx-auto relative z-10 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 neon-border-glow">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                TelePulse সহজ সেটআপ উইজার্ড
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                কোড এডিট ছাড়াই আপনার নিজস্ব টেলিগ্রাম অটোমেশন ও Monetag প্ল্যাটফর্ম চালু করুন
              </p>
            </div>
          </div>

          {onBackToDashboard && (
            <button
              type="button"
              onClick={onBackToDashboard}
              className="px-3.5 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white hover:border-slate-500 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>ড্যাশবোর্ডে ফিরে যান</span>
            </button>
          )}
        </div>

        {/* Stepper */}
        <div className="neon-glass rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
            <span>ধাপ {step}/৬ — {STEP_LABELS[step - 1]}</span>
            <span className="font-mono-tabular text-sky-300">{Math.round((step / 6) * 100)}%</span>
          </div>
          <div className="grid grid-cols-6 gap-2">
            {STEP_LABELS.map((label, idx) => {
              const stepNum = idx + 1;
              const isActive = stepNum === step;
              const isDone = stepNum < step;
              const canJump = Boolean(session) && stepNum >= 2;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={!canJump}
                  onClick={() => {
                    if (canJump) {
                      setError('');
                      setSuccessNote('');
                      setStep(stepNum);
                    }
                  }}
                  title={label}
                  className={`text-left transition-all ${canJump ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <div
                    className={`h-2 rounded-full transition-colors ${
                      isActive
                        ? 'bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.65)]'
                        : isDone
                        ? 'bg-emerald-400/80'
                        : 'bg-slate-800'
                    }`}
                  />
                  <div
                    className={`mt-1.5 text-[11px] truncate hidden sm:block ${
                      isActive ? 'text-sky-300 font-medium' : isDone ? 'text-emerald-300/90' : 'text-slate-500'
                    }`}
                  >
                    {stepNum}. {label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Alerts */}
        {error && (
          <div className="flex items-start gap-2.5 p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
        {successNote && (
          <div className="flex items-start gap-2.5 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            <span>{successNote}</span>
          </div>
        )}

        {/* Main Card */}
        <div className="neon-glass rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
          {/* STEP 1: Admin Account */}
          {step === 1 && (
            <form onSubmit={handleStep1Submit} className="space-y-5">
              <div className="flex items-start gap-3 border-b border-slate-800/80 pb-4">
                <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    ধাপ ১: মালিকের অ্যাডমিন অ্যাকাউন্ট তৈরি করুন
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    এই ইনস্টলেশনে শুধুমাত্র একজন মালিক (Single Owner) থাকবেন। পাবলিক রেজিস্ট্রেশন সম্পূর্ণ বন্ধ থাকবে।
                  </p>
                </div>
              </div>

              {session || setupStatus?.admin_claimed ? (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-200 flex items-center justify-between gap-4">
                  <div>
                    অ্যাডমিন অ্যাকাউন্ট ইতিমধ্যে তৈরি হয়েছে
                    {session ? ` (${session.username})` : ''}।
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="electric-cta px-4 py-2 rounded-lg text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>পরবর্তী ধাপ</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      অ্যাডমিন ইউজারনেম (Admin Username)
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="যেমন: owner"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)
                      </label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="শক্তিশালী পাসওয়ার্ড লিখুন"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        পাসওয়ার্ড নিশ্চিত করুন
                      </label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="পুনরায় পাসওয়ার্ড লিখুন"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400"
                        required
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="electric-cta px-6 py-2.5 rounded-xl text-sm font-medium text-white flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <span>{submitting ? 'তৈরি হচ্ছে...' : 'অ্যাকাউন্ট তৈরি ও পরের ধাপে যান'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {/* STEP 2: Telegram Bot Token */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 border-b border-slate-800/80 pb-4">
                <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    ধাপ ২: টেলিগ্রাম বট টোকেন সংযুক্ত করুন
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    টেলিগ্রামে <span className="text-sky-300 font-mono-tabular">@BotFather</span>-এ গিয়ে{' '}
                    <span className="text-sky-300 font-mono-tabular">/newbot</span> লিখে নতুন বট তৈরি করুন এবং প্রাপ্ত HTTP API Token নিচে দিন। আপনার টোকেন AES-256-GCM এনক্রিপশনে নিরাপদ রাখা হবে।
                  </p>
                </div>
              </div>

              {setupStatus?.bot_configured && (
                <div className="p-4 rounded-xl bg-[#070B16] border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs space-y-1">
                    <div className="text-emerald-300 font-medium">
                      বর্তমানে সংরক্ষিত বট: {setupStatus.bot_username ? `@${setupStatus.bot_username}` : 'Configured'}
                    </div>
                    <div className="text-slate-400 font-mono-tabular">
                      মাস্কড টোকেন: {setupStatus.bot_token_masked}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleValidateBot(true)}
                    className="px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs hover:bg-emerald-500/25 cursor-pointer"
                  >
                    সংরক্ষিত বট দিয়ে সংযোগ পরীক্ষা করুন (getMe)
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  নতুন টেলিগ্রাম বট টোকেন {setupStatus?.bot_configured ? '(পরিবর্তন করতে চাইলে লিখুন)' : ''}
                </label>
                <input
                  type="password"
                  value={botToken}
                  onChange={(e) => setBotToken(e.target.value)}
                  placeholder="1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm font-mono-tabular focus:outline-none focus:border-sky-400"
                />
              </div>

              {botResult && (
                <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-400/30 text-xs text-sky-200">
                  বট যাচাইকৃত: <span className="font-semibold">@{botResult.username}</span> (Bot ID:{' '}
                  <span className="font-mono-tabular">{botResult.id}</span>)
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleValidateBot(false)}
                  className="px-4 py-2.5 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-200 text-xs font-medium hover:bg-sky-500/25 flex items-center gap-2 cursor-pointer"
                >
                  <Bot className="w-4 h-4" />
                  <span>{submitting ? 'যাচাই চলছে...' : 'বট টোকেন যাচাই ও সংরক্ষণ করুন (getMe)'}</span>
                </button>

                <button
                  type="button"
                  disabled={!setupStatus?.bot_configured}
                  onClick={() => {
                    setError('');
                    setSuccessNote('');
                    setStep(3);
                  }}
                  className="electric-cta px-5 py-2.5 rounded-xl text-xs font-medium text-white flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  <span>পরবর্তী ধাপ</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Owner Telegram ID */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 border-b border-slate-800/80 pb-4">
                <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    ধাপ ৩: আপনার টেলিগ্রাম ওনার আইডি যাচাই করুন
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    শুধুমাত্র এই টেলিগ্রাম ইউজার আইডি থেকেই বটের অ্যাডমিন কমান্ড (যেমন <span className="font-mono-tabular text-sky-300">/status</span>, <span className="font-mono-tabular text-sky-300">/run_now</span>) চালানো যাবে। আপনার আইডি জানতে টেলিগ্রামে <span className="font-mono-tabular text-sky-300">@userinfobot</span>-এ মেসেজ পাঠান।
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  টেলিগ্রাম ওনার ইউজার আইডি (সংখ্যাসূচক)
                </label>
                <input
                  type="text"
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  placeholder="যেমন: 123456789"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm font-mono-tabular focus:outline-none focus:border-sky-400"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">
                  টিপস: টেস্ট মেসেজ পাঠানোর আগে টেলিগ্রামে আপনার নতুন বটকে একবার <span className="font-mono-tabular text-slate-300">/start</span> দিন।
                </p>
              </div>

              {ownerVerifiedMsg && (
                <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-400/30 text-xs text-sky-200">
                  {ownerVerifiedMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setSuccessNote('');
                      setStep(2);
                    }}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer"
                  >
                    পূর্ববর্তী ধাপ
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleValidateOwner(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-100 cursor-pointer"
                  >
                    আইডি সংরক্ষণ করুন
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleValidateOwner(true)}
                    className="px-4 py-2.5 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-200 text-xs font-medium hover:bg-sky-500/25 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>টেস্ট মেসেজ পাঠিয়ে যাচাই করুন</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!setupStatus?.owner_verified}
                  onClick={() => {
                    setError('');
                    setSuccessNote('');
                    setStep(4);
                  }}
                  className="electric-cta px-5 py-2.5 rounded-xl text-xs font-medium text-white flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  <span>পরবর্তী ধাপ</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: Monetag Zone & Postback Secret */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 border-b border-slate-800/80 pb-4">
                <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    ধাপ ৪: Monetag Zone ID ও Postback Secret সেট করুন
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    আপনার নিজস্ব Monetag অ্যাকাউন্টের Rewarded Interstitial Zone ID দিন। সার্ভার-টু-সার্ভার <span className="font-mono-tabular text-sky-300">valued</span> পোস্টব্যাক ছাড়া কোনো ইউজার রিওয়ার্ড আনলক করতে পারবে না।
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Monetag Zone ID
                  </label>
                  <input
                    type="text"
                    value={zoneId}
                    onChange={(e) => setZoneId(e.target.value)}
                    placeholder="যেমন: 8912345"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm font-mono-tabular focus:outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Postback Secret {setupStatus?.monetag_secret_set ? `(সংরক্ষিত: ${setupStatus.monetag_secret_masked})` : ''}
                  </label>
                  <input
                    type="password"
                    value={postbackSecret}
                    onChange={(e) => setPostbackSecret(e.target.value)}
                    placeholder={setupStatus?.monetag_secret_set ? 'পরিবর্তন না করলে ফাঁকা রাখুন' : 'কমপক্ষে ৮ অক্ষরের সিক্রেট'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm font-mono-tabular focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireSecret}
                  onChange={(e) => setRequireSecret(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 text-sky-500"
                />
                <span>সঠিক Postback Secret ছাড়া নকল বা আনঅথোরাইজড পোস্টব্যাক রিকোয়েস্ট ব্লক করুন (প্রস্তাবিত)</span>
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSaveMonetag(false)}
                  className="px-4 py-2.5 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-200 text-xs font-medium hover:bg-sky-500/25 cursor-pointer"
                >
                  সংরক্ষণ করুন
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSaveMonetag(true)}
                  className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                >
                  স্বয়ংক্রিয় শক্তিশালী সিক্রেট তৈরি ও সংরক্ষণ করুন
                </button>
              </div>

              {(revealedSecretOnce || setupStatus?.monetag_zone_id) && (
                <div className="p-4 rounded-xl bg-[#070B16] border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300">
                      Monetag ড্যাশবোর্ডে বসানোর জন্য Postback URL:
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyPostbackUrl()}
                      className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUrl ? 'কপি হয়েছে' : 'URL কপি করুন'}</span>
                    </button>
                  </div>
                  {revealedSecretOnce && (
                    <div className="text-[11px] text-amber-300">
                      নিরাপত্তার জন্য নতুন সিক্রেটটি শুধুমাত্র এই একবার দেখানো হচ্ছে — এখনই কপি করে Monetag-এ সেভ করুন।
                    </div>
                  )}
                  <p className="text-xs font-mono-tabular text-sky-300/90 break-all select-all">
                    {postbackTemplateUrl}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setSuccessNote('');
                    setStep(3);
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  পূর্ববর্তী ধাপ
                </button>
                <button
                  type="button"
                  disabled={!setupStatus?.monetag_zone_id}
                  onClick={() => {
                    setError('');
                    setSuccessNote('');
                    setStep(5);
                  }}
                  className="electric-cta px-5 py-2.5 rounded-xl text-xs font-medium text-white flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  <span>কনফিগারেশন রিভিউ করুন</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 5: Full Validation Summary */}
          {step === 5 && setupStatus && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 border-b border-slate-800/80 pb-4">
                <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    ধাপ ৫: সম্পূর্ণ কনফিগারেশন ও নিরাপত্তা যাচাই
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    সব তথ্য সঠিক আছে কি না দেখে নিন। যেকোনো সেটিংস এখান থেকেই পরিবর্তন করতে পারবেন।
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-800/80 rounded-xl bg-[#070B16] border border-slate-800">
                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-400">১. মালিকের অ্যাডমিন অ্যাকাউন্ট</div>
                    <div className="text-sm text-white font-medium mt-0.5">
                      {setupStatus.admin_claimed
                        ? `সক্রিয় (${setupStatus.username_hint || session?.username || 'Owner'})`
                        : 'তৈরি হয়নি'}
                    </div>
                  </div>
                  <span className="text-xs text-emerald-400 font-medium">প্রস্তুত</span>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-400">২. টেলিগ্রাম বট সংযোগ (এনক্রিপ্টেড)</div>
                    <div className="text-sm text-white font-medium mt-0.5">
                      {setupStatus.bot_configured
                        ? `@${setupStatus.bot_username || 'Bot'} · ${setupStatus.bot_token_masked}`
                        : 'টোকেন সেট করা হয়নি'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>এডিট</span>
                  </button>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-400">৩. টেলিগ্রাম ওনার আইডি</div>
                    <div className="text-sm text-white font-mono-tabular mt-0.5">
                      {setupStatus.owner_verified ? setupStatus.owner_id : 'সেট করা হয়নি'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>এডিট</span>
                  </button>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-400">৪. Monetag ও পোস্টব্যাক নিরাপত্তা</div>
                    <div className="text-sm text-white font-mono-tabular mt-0.5">
                      Zone: {setupStatus.monetag_zone_id || 'N/A'} · Secret:{' '}
                      {setupStatus.monetag_secret_set ? setupStatus.monetag_secret_masked : 'সেট করা হয়নি'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>এডিট</span>
                  </button>
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-400">৫. ডেটাবেস ও এনক্রিপশন সুরক্ষা</div>
                    <div className="text-xs text-slate-300 mt-0.5">
                      AES-256-GCM ক্রেডেনশিয়াল এনক্রিপশন সক্রিয় ·{' '}
                      {setupStatus.encryption_key_env_configured
                        ? 'সার্ভার ENCRYPTION_KEY ব্যবহৃত হচ্ছে'
                        : 'লোকেল ইনস্ট্যান্স কী ব্যবহৃত হচ্ছে (প্রোডাকশনে .env-এ ENCRYPTION_KEY দিন)'}
                    </div>
                  </div>
                  <span className="text-xs text-emerald-400 font-medium">সুরক্ষিত</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleValidateBot(true)}
                  className="px-4 py-2.5 rounded-xl border border-slate-700 text-xs text-slate-200 hover:border-sky-400/50 cursor-pointer"
                >
                  বট সংযোগ পুনরায় টেস্ট করুন
                </button>

                <button
                  type="button"
                  disabled={
                    !setupStatus.bot_configured ||
                    !setupStatus.owner_verified ||
                    !setupStatus.monetag_zone_id
                  }
                  onClick={() => {
                    setError('');
                    setSuccessNote('');
                    setStep(6);
                  }}
                  className="electric-cta px-6 py-2.5 rounded-xl text-xs font-medium text-white flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                >
                  <span>চূড়ান্ত ধাপে যান</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 6: Activate Platform */}
          {step === 6 && (
            <div className="space-y-6 text-center py-4">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-400 neon-border-glow">
                <Rocket className="w-7 h-7" />
              </div>
              <div className="max-w-lg mx-auto space-y-2">
                <h2 className="text-xl font-bold text-white">
                  ধাপ ৬: সবকিছু প্রস্তুত! প্ল্যাটফর্ম সক্রিয় করুন
                </h2>
                <p className="text-sm text-slate-400 leading-relaxed">
                  সক্রিয় করার সাথে সাথে টেলিগ্রাম বট পোলিং, স্বয়ংক্রিয় পোস্ট ও ডিলিট শিডিউলার, এবং Monetag সার্ভার-সাইড ভেরিফিকেশন চালু হয়ে যাবে।
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(5)}
                  className="px-4 py-3 rounded-xl border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  কনফিগারেশন রিভিউ করুন
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleCompleteSetup()}
                  className="electric-cta px-7 py-3 rounded-xl text-sm font-semibold text-white flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Rocket className="w-4 h-4" />
                  <span>{submitting ? 'সক্রিয় হচ্ছে...' : 'প্ল্যাটফর্ম সক্রিয় করুন ও ড্যাশবোর্ডে প্রবেশ করুন'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
