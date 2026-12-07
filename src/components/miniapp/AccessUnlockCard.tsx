import React from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { formatCountdown } from './utils';

interface AccessUnlockCardProps {
  revoked: boolean;
  revokedReason: string;
  available: boolean;
  accessUrl: string;
  destinationTitle: string;
  membershipVerified?: boolean;
  cooldownSec: number;
  retrying: boolean;
  onOpenAccessUrl: (url: string) => void;
  onRetryAccess: () => void;
}

export const AccessUnlockCard: React.FC<AccessUnlockCardProps> = ({
  revoked,
  revokedReason,
  available,
  accessUrl,
  destinationTitle,
  membershipVerified,
  cooldownSec,
  retrying,
  onOpenAccessUrl,
  onRetryAccess,
}) => {
  if (revoked) {
    return (
      <motion.section
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.22 }}
        className="rounded-3xl neon-glass p-6 text-center space-y-3 border border-rose-500/30"
      >
        <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center mx-auto text-rose-400">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <h2 className="text-base sm:text-lg font-semibold text-white">
          অ্যাক্সেস বাতিল করা হয়েছে
        </h2>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
          {revokedReason ||
            'অ্যাডমিন কর্তৃক আপনার অ্যাক্সেস অনুমোদন বাতিল করা হয়েছে। বিস্তারিত জানতে সাপোর্টে যোগাযোগ করুন।'}
        </p>
      </motion.section>
    );
  }

  if (available && accessUrl) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-3xl neon-glass neon-border-glow p-6 text-center space-y-5 relative overflow-hidden"
      >
        <motion.div
          initial={{ scale: 0.75, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.35, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center mx-auto text-emerald-300 shadow-[0_0_28px_-6px_rgba(16,185,129,0.55)]"
        >
          <CheckCircle2 className="w-8 h-8" />
        </motion.div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <Unlock className="w-3.5 h-3.5" />
            <span>৩টি ধাপ সফলভাবে সম্পন্ন হয়েছে</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">
            অ্যাক্সেস সফলভাবে আনলক হয়েছে
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {destinationTitle
              ? `${destinationTitle} — প্রবেশ করতে নিচের বাটনে ট্যাপ করুন।`
              : 'নির্ধারিত প্রাইভেট গ্রুপ বা চ্যানেলে প্রবেশ করতে নিচের বাটনে ট্যাপ করুন।'}
          </p>
          {membershipVerified === false && (
            <p className="text-xs text-amber-300 pt-1">
              বিশেষ দ্রষ্টব্য: লিংকে প্রবেশ করে চ্যানেল/গ্রুপে যোগদান সম্পন্ন করুন।
            </p>
          )}
        </div>

        <a
          href={accessUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.preventDefault();
            onOpenAccessUrl(accessUrl);
          }}
          className="w-full min-h-[50px] px-5 py-3 electric-cta rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
        >
          <span>প্রবেশ করুন</span>
          <ExternalLink className="w-4 h-4 shrink-0" />
        </a>
      </motion.section>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="rounded-3xl neon-glass p-6 text-center space-y-4"
    >
      <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center mx-auto text-amber-300">
        <Clock className="w-7 h-7" />
      </div>

      <div className="space-y-1.5">
        <h2 className="text-base sm:text-lg font-semibold text-white">
          অ্যাক্সেস লিংকটি এখনও প্রস্তুত নয়
        </h2>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
          আপনার ৩টি ভেরিফিকেশন ধাপই স্থায়ীভাবে সম্পন্ন হয়েছে, তবে অ্যাডমিন এখনও অ্যাক্সেস লিংক কনফিগার করেননি। অনুগ্রহ করে কিছুক্ষণ পর পুনরায় চেষ্টা করুন।
        </p>
      </div>

      <button
        type="button"
        onClick={onRetryAccess}
        disabled={cooldownSec > 0 || retrying}
        className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-200 hover:bg-sky-500/25 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition-colors"
      >
        <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
        <span className="font-mono-tabular">
          {cooldownSec > 0
            ? `পুনরায় চেষ্টা করুন (${formatCountdown(cooldownSec)})`
            : retrying
            ? 'যাচাই করা হচ্ছে...'
            : 'পুনরায় চেষ্টা করুন'}
        </span>
      </button>
    </motion.section>
  );
};
