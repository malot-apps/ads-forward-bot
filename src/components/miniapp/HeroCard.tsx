import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowDown, CheckCircle2, ShieldCheck } from 'lucide-react';
import { resolveApiUrl } from '../../api';

const DEFAULT_BANNER_IMAGE = '/src/assets/images/miniapp_neon_banner_1796661599623.jpg';

interface HeroCardProps {
  title: string;
  subtitle: string;
  bannerUrl?: string;
  unlocked: boolean;
  stepsCompleted: number;
  onStartAction: () => void;
}

export const HeroCard: React.FC<HeroCardProps> = ({
  title,
  subtitle,
  bannerUrl,
  unlocked,
  stepsCompleted,
  onStartAction,
}) => {
  const cleanBanner = (bannerUrl || '').trim();
  const isRemoved = cleanBanner === 'none';
  const rawImageSrc = !cleanBanner ? DEFAULT_BANNER_IMAGE : cleanBanner;
  const resolvedImageSrc =
    rawImageSrc.startsWith('/api/') || rawImageSrc.startsWith('/uploads/')
      ? resolveApiUrl(rawImageSrc)
      : rawImageSrc;

  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolvedImageSrc]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-3xl overflow-hidden neon-glass neon-border-glow"
    >
      {isRemoved ? (
        <div
          className="px-5 pt-6 pb-4 border-b border-slate-800/60"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, rgba(14, 165, 233, 0.2), transparent 65%), linear-gradient(135deg, #070d1d 0%, #0b1120 100%)',
          }}
        >
          <h1
            className="text-xl sm:text-2xl font-bold text-white leading-snug tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            {title || 'প্রিমিয়াম অ্যাক্সেস পোর্টাল'}
          </h1>
        </div>
      ) : (
        <div className="relative h-40 sm:h-44 bg-[#070D1D]">
          {!imgError ? (
            <img
              src={resolvedImageSrc}
              alt={title || 'প্রিমিয়াম অ্যাক্সেস পোর্টাল ব্যানার'}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center"
              style={{
                background:
                  'radial-gradient(circle at 30% 30%, rgba(14, 165, 233, 0.35), transparent 60%), linear-gradient(135deg, #050811 0%, #0b1630 100%)',
              }}
            >
              <ShieldCheck className="w-12 h-12 text-sky-400/60" />
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120] via-[#0B1120]/55 to-transparent" />

          <div className="absolute bottom-4 left-5 right-5">
            <h1
              className="text-xl sm:text-2xl font-bold text-white leading-snug tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              {title || 'প্রিমিয়াম অ্যাক্সেস পোর্টাল'}
            </h1>
          </div>
        </div>
      )}

      <div className="p-5 space-y-4">
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
          {subtitle ||
            '৩টি সার্ভার-যাচাইকৃত বিজ্ঞাপন ধাপ সম্পন্ন করে প্রাইভেট গ্রুপ বা চ্যানেলের স্থায়ী অ্যাক্সেস আনলক করুন।'}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800/70">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            {unlocked ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-emerald-300 font-medium">ভেরিফিকেশন সম্পন্ন হয়েছে</span>
              </>
            ) : (
              <span>
                {stepsCompleted > 0
                  ? 'আপনার পূর্ববর্তী ধাপ নিরাপদভাবে সংরক্ষিত আছে'
                  : 'প্রতিটি ধাপ টেলিগ্রাম সার্ভার থেকে যাচাইকৃত'}
              </span>
            )}
          </div>

          {!unlocked && (
            <button
              type="button"
              onClick={onStartAction}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-200 hover:bg-sky-500/25 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <span>{stepsCompleted > 0 ? 'পরবর্তী ধাপে যান' : 'এখনই শুরু করুন'}</span>
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </motion.section>
  );
};
