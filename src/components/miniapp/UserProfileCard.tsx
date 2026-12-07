import React from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Lock, ShieldAlert, User } from 'lucide-react';
import { toBengaliDigits } from './utils';

interface UserProfileCardProps {
  firstName: string;
  username: string;
  stepsCompleted: number;
  unlocked: boolean;
  revoked: boolean;
  referralEnabled: boolean;
  totalReferrals: number;
  qualifiedReferrals: number;
}

export const UserProfileCard: React.FC<UserProfileCardProps> = ({
  firstName,
  username,
  stepsCompleted,
  unlocked,
  revoked,
  referralEnabled,
  totalReferrals,
  qualifiedReferrals,
}) => {
  const accessStatusLabel = revoked
    ? 'বাতিলকৃত'
    : unlocked
    ? 'অ্যাক্সেস আনলককৃত'
    : 'ভেরিফিকেশন চলমান';

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: 0.08 }}
      className="rounded-3xl neon-glass p-5 space-y-4"
    >
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
          <User className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-white">
            ব্যবহারকারীর কার্যক্রম
          </h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            আপনার বর্তমান সেশন ও ভেরিফিকেশন তথ্য
          </p>
        </div>
      </div>

      <dl className="divide-y divide-slate-800/80 text-xs sm:text-sm">
        <div className="py-2.5 flex items-center justify-between gap-3">
          <dt className="text-slate-400">নাম</dt>
          <dd className="text-white font-medium truncate">{firstName || 'ভিজিটর'}</dd>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <dt className="text-slate-400">ইউজারনেম</dt>
          <dd className="text-slate-200 font-mono-tabular truncate">
            {username ? `@${username}` : 'সেট করা নেই'}
          </dd>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <dt className="text-slate-400">ভেরিফিকেশন ধাপ</dt>
          <dd className="text-sky-300 font-semibold font-mono-tabular">
            {toBengaliDigits(stepsCompleted)}/৩ সম্পন্ন
          </dd>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <dt className="text-slate-400">অ্যাক্সেস স্ট্যাটাস</dt>
          <dd
            className={`inline-flex items-center gap-1.5 font-medium ${
              revoked
                ? 'text-rose-300'
                : unlocked
                ? 'text-emerald-300'
                : 'text-slate-200'
            }`}
          >
            {revoked ? (
              <ShieldAlert className="w-3.5 h-3.5" />
            ) : unlocked ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>{accessStatusLabel}</span>
          </dd>
        </div>

        {referralEnabled && (
          <div className="pt-2.5 flex items-center justify-between gap-3">
            <dt className="text-slate-400">রেফারেল পরিসংখ্যান</dt>
            <dd className="text-slate-200 font-mono-tabular">
              {toBengaliDigits(qualifiedReferrals)} সফল / {toBengaliDigits(totalReferrals)} মোট
            </dd>
          </div>
        )}
      </dl>
    </motion.section>
  );
};
