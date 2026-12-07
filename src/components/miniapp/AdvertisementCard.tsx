import React from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { AdVerificationPhase } from './types';
import { toBengaliDigits } from './utils';

interface AdvertisementCardProps {
  currentStep: number;
  stepsCompleted: number;
  adPhase: AdVerificationPhase;
  activeYmid: string | null;
  statusMessage: string;
  zoneId: string;
  isPreviewSandbox: boolean;
  adminLoggedIn: boolean;
  onStartStep: () => void;
  onCheckStatus: (ymid: string) => void;
  onAdminSimulatePostback: (rewardType: 'valued' | 'not_valued') => void;
}

export const AdvertisementCard: React.FC<AdvertisementCardProps> = ({
  currentStep,
  stepsCompleted,
  adPhase,
  activeYmid,
  statusMessage,
  zoneId,
  isPreviewSandbox,
  adminLoggedIn,
  onStartStep,
  onCheckStatus,
  onAdminSimulatePostback,
}) => {
  const isBusy =
    adPhase === 'loading_session' ||
    adPhase === 'showing' ||
    adPhase === 'verifying_postback';

  const phaseMeta = (() => {
    switch (adPhase) {
      case 'loading_session':
        return {
          title: 'বিজ্ঞাপন লোড হচ্ছে...',
          desc: 'আপনার জন্য নিরাপদ ভেরিফিকেশন সেশন তৈরি করা হচ্ছে। অনুগ্রহ করে অপেক্ষা করুন।',
          tone: 'sky' as const,
        };
      case 'showing':
        return {
          title: 'বিজ্ঞাপন চলছে...',
          desc: 'পুরো বিজ্ঞাপনটি দেখা শেষ না হওয়া পর্যন্ত অপেক্ষা করুন। মাঝপথে বন্ধ করলে ধাপ যাচাই হবে না।',
          tone: 'sky' as const,
        };
      case 'verifying_postback':
        return {
          title: 'সার্ভার ভেরিফিকেশনের জন্য অপেক্ষমাণ',
          desc: 'বিজ্ঞাপন নেটওয়ার্ক থেকে ভ্যালিড সার্ভার পোস্টব্যাক এলে স্বয়ংক্রিয়ভাবে পরবর্তী ধাপ আনলক হবে।',
          tone: 'sky' as const,
        };
      case 'step_verified':
        return {
          title: 'ধাপ সফলভাবে যাচাই হয়েছে!',
          desc: 'সার্ভার পোস্টব্যাক নিশ্চিত হয়েছে এবং আপনার অগ্রগতি সংরক্ষিত হয়েছে।',
          tone: 'emerald' as const,
        };
      case 'unavailable':
        return {
          title: 'এই মুহূর্তে বিজ্ঞাপন উপলব্ধ নেই',
          desc:
            statusMessage ||
            'বিজ্ঞাপন সরবরাহকারী থেকে এই মুহূর্তে বিজ্ঞাপন পাওয়া যায়নি। আপনার পূর্ববর্তী ধাপ সংরক্ষিত আছে — অনুগ্রহ করে কিছুক্ষণ পর পুনরায় চেষ্টা করুন।',
          tone: 'amber' as const,
        };
      case 'failed':
        return {
          title: 'ভেরিফিকেশন সম্পন্ন হয়নি',
          desc:
            statusMessage ||
            'বিজ্ঞাপনটি ভ্যালিড হিসেবে যাচাই হয়নি। আপনার পূর্ববর্তী ধাপ নিরাপদ আছে — অনুগ্রহ করে পুনরায় চেষ্টা করুন।',
          tone: 'rose' as const,
        };
      default:
        return {
          title: `ধাপ ${toBengaliDigits(currentStep)}/৩ সম্পন্ন করতে প্রস্তুত`,
          desc: 'নিচের বাটনে ট্যাপ করে বিজ্ঞাপন দেখুন। সার্ভার-সাইড পোস্টব্যাক নিশ্চিত হলেই ধাপটি যুক্ত হবে।',
          tone: 'sky' as const,
        };
    }
  })();

  const buttonLabel = (() => {
    if (adPhase === 'loading_session') return 'বিজ্ঞাপন লোড হচ্ছে...';
    if (adPhase === 'showing') return 'বিজ্ঞাপন চলছে...';
    if (adPhase === 'verifying_postback') return 'সার্ভার যাচাই চলছে...';
    if (adPhase === 'failed' || adPhase === 'unavailable') {
      return `ধাপ ${toBengaliDigits(currentStep)}/৩ পুনরায় চেষ্টা করুন`;
    }
    return 'বিজ্ঞাপন দেখুন ও ধাপ সম্পন্ন করুন';
  })();

  return (
    <motion.section
      id="ad-verification-card"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="rounded-3xl neon-glass p-5 space-y-4"
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
              phaseMeta.tone === 'emerald'
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                : phaseMeta.tone === 'amber'
                ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                : phaseMeta.tone === 'rose'
                ? 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                : 'bg-sky-500/15 border-sky-400/35 text-sky-300'
            }`}
          >
            {phaseMeta.tone === 'emerald' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : phaseMeta.tone === 'amber' ? (
              <AlertTriangle className="w-5 h-5" />
            ) : phaseMeta.tone === 'rose' ? (
              <ShieldAlert className="w-5 h-5" />
            ) : isBusy ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Sparkles className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white leading-snug">
              {phaseMeta.title}
            </h2>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              {phaseMeta.desc}
            </p>
          </div>
        </div>
      </div>

      {/* Subtle Context Metadata Line (Zero-pill) */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 pt-1">
        <span className="font-mono-tabular text-sky-300">
          বর্তমান ধাপ {toBengaliDigits(currentStep)}/৩
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tabular">
          সম্পন্ন: {toBengaliDigits(stepsCompleted)}টি
        </span>
        {zoneId && (
          <>
            <span aria-hidden="true">·</span>
            <span>Monetag Rewarded</span>
          </>
        )}
      </div>

      {/* Primary Action CTA */}
      <button
        type="button"
        onClick={onStartStep}
        disabled={isBusy}
        className="w-full min-h-[50px] px-5 py-3 electric-cta rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2.5 disabled:opacity-60 active:scale-[0.98] transition-transform cursor-pointer disabled:cursor-not-allowed"
      >
        {isBusy ? (
          <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
        ) : (
          <Play className="w-4 h-4 shrink-0" />
        )}
        <span className="whitespace-nowrap">{buttonLabel}</span>
      </button>

      {/* Active ymid Waiting Panel & Preview Sandbox Controls */}
      {activeYmid && adPhase === 'verifying_postback' && (
        <div className="space-y-3 pt-3 border-t border-slate-800/80">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400">সেশন আইডি (ymid)</span>
            <button
              type="button"
              onClick={() => onCheckStatus(activeYmid)}
              className="min-h-[36px] px-2.5 rounded-lg text-sky-300 hover:text-sky-200 hover:bg-sky-500/10 font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>স্ট্যাটাস চেক করুন</span>
            </button>
          </div>

          <div className="text-[11px] font-mono-tabular text-sky-300/90 bg-[#070B16] p-3 rounded-xl border border-slate-800 break-all select-all">
            {activeYmid}
          </div>

          {isPreviewSandbox && adminLoggedIn && (
            <div className="pt-1 space-y-1.5">
              <div className="text-[11px] text-slate-400">
                অ্যাডমিন প্রিভিউ স্যান্ডবক্স টেস্ট (পোস্টব্যাক সিমুলেশন):
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onAdminSimulatePostback('valued')}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/25 text-xs font-medium cursor-pointer"
                >
                  Admin Test: Valued
                </button>
                <button
                  type="button"
                  onClick={() => onAdminSimulatePostback('not_valued')}
                  className="min-h-[44px] py-2 px-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 hover:bg-rose-500/25 text-xs font-medium cursor-pointer"
                >
                  Admin Test: Not Valued
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </motion.section>
  );
};
