import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Gift, Share2, Users } from 'lucide-react';
import { buildReferralLink, toBengaliDigits } from './utils';

interface ReferralCardProps {
  botUsername: string;
  referralCode: string;
  totalReferrals: number;
  qualifiedReferrals: number;
  onCopyLink: (url: string) => void;
  onShareLink: (url: string) => void;
}

export const ReferralCard: React.FC<ReferralCardProps> = ({
  botUsername,
  referralCode,
  totalReferrals,
  qualifiedReferrals,
  onCopyLink,
  onShareLink,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const referralUrl = buildReferralLink(botUsername, referralCode);

  const handleCopyCode = async () => {
    if (!referralCode) return;
    await navigator.clipboard.writeText(referralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyUrl = () => {
    if (!referralUrl) return;
    onCopyLink(referralUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: 0.05 }}
      className="rounded-3xl neon-glass p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
            <Gift className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-white">
              বন্ধুদের আমন্ত্রণ জানান
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              ব্যক্তিগত রেফারেল কোড ও লিংক (ঐচ্ছিক)
            </p>
          </div>
        </div>
      </div>

      {/* Referral Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#070B16]/90 border border-slate-800/80 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span>মোট আমন্ত্রিত</span>
          </div>
          <div className="text-xl font-bold text-white font-mono-tabular mt-1">
            {toBengaliDigits(totalReferrals)}
          </div>
        </div>

        <div className="rounded-2xl bg-[#070B16]/90 border border-slate-800/80 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>সফল রেফারেল</span>
          </div>
          <div className="text-xl font-bold text-emerald-300 font-mono-tabular mt-1">
            {toBengaliDigits(qualifiedReferrals)}
          </div>
        </div>
      </div>

      {/* Personal Referral Code */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800/90">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-400">আপনার রেফারেল কোড</div>
          <div className="text-xs sm:text-sm font-mono-tabular text-sky-300 font-medium truncate">
            {referralCode}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="min-h-[38px] px-3 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-200 hover:text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedCode ? 'কপি হয়েছে' : 'কোড কপি'}</span>
        </button>
      </div>

      {/* Generated Bot Referral Link */}
      {referralUrl ? (
        <div className="space-y-2.5">
          <div className="px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800/90 text-xs font-mono-tabular text-slate-300 truncate select-all">
            {referralUrl}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-200 hover:bg-sky-500/25 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedUrl ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
              <span>{copiedUrl ? 'লিংক কপি হয়েছে' : 'লিংক কপি করুন'}</span>
            </button>

            <button
              type="button"
              onClick={() => onShareLink(referralUrl)}
              className="min-h-[44px] px-3 py-2 rounded-xl electric-cta text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>টেলিগ্রামে শেয়ার করুন</span>
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-400/25 rounded-xl p-3 leading-relaxed">
          বট ইউজারনেম এখনও সিঙ্ক না হওয়ায় রেফারেল লিংক তৈরি করা যায়নি। অ্যাডমিন সেটআপ সম্পন্ন হলে লিংক এখানে দেখা যাবে।
        </p>
      )}

      <p className="text-[11px] sm:text-xs text-slate-400 leading-relaxed">
        কীভাবে সফল রেফারেল গণ্য হয়: আপনার আমন্ত্রিত বন্ধু এই লিংকের মাধ্যমে মিনি অ্যাপ খুলে ৩টি ভেরিফিকেশন ধাপই সম্পন্ন করলে সেটি একটি সফল (Qualified) রেফারেল হিসেবে যুক্ত হয়।
      </p>
    </motion.section>
  );
};
