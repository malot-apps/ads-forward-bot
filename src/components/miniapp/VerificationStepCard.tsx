import React from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Lock, Play, RefreshCw } from 'lucide-react';
import type { AdVerificationPhase } from './types';
import { toBengaliDigits } from './utils';

interface VerificationStepCardProps {
  stepNumber: 1 | 2 | 3;
  title: string;
  state: 'verified' | 'active' | 'locked';
  adPhase: AdVerificationPhase;
}

export const VerificationStepCard: React.FC<VerificationStepCardProps> = ({
  stepNumber,
  title,
  state,
  adPhase,
}) => {
  const isWaitingServer = state === 'active' && adPhase === 'verifying_postback';
  const isBusy =
    state === 'active' && (adPhase === 'loading_session' || adPhase === 'showing');

  const statusText =
    state === 'verified'
      ? 'যাচাইকৃত'
      : isWaitingServer
      ? 'সার্ভার যাচাই চলছে'
      : isBusy
      ? 'বিজ্ঞাপন চলছে'
      : state === 'active'
      ? 'এখন সক্রিয়'
      : 'লক করা';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: stepNumber * 0.04 }}
      className={`rounded-2xl p-3.5 border transition-colors relative overflow-hidden ${
        state === 'verified'
          ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-100'
          : state === 'active'
          ? 'bg-[#0E172E] border-sky-400/45 text-white shadow-[0_0_20px_-8px_rgba(56,189,248,0.45)]'
          : 'bg-[#070B16]/85 border-slate-800/80 text-slate-500'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              state === 'verified'
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                : state === 'active'
                ? 'bg-sky-500/20 border-sky-400/40 text-sky-300'
                : 'bg-slate-900 border-slate-800 text-slate-600'
            }`}
          >
            {state === 'verified' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : isWaitingServer || isBusy ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : state === 'active' ? (
              <Play className="w-4 h-4" />
            ) : (
              <Lock className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold truncate">
              ধাপ {toBengaliDigits(stepNumber)}: {title}
            </div>
            <div
              className={`text-[11px] mt-0.5 ${
                state === 'verified'
                  ? 'text-emerald-300'
                  : state === 'active'
                  ? 'text-sky-300'
                  : 'text-slate-500'
              }`}
            >
              {statusText}
            </div>
          </div>
        </div>

        <span
          className={`text-xs font-mono-tabular shrink-0 ${
            state === 'verified'
              ? 'text-emerald-300'
              : state === 'active'
              ? 'text-sky-300'
              : 'text-slate-600'
          }`}
        >
          {toBengaliDigits(stepNumber)}/৩
        </span>
      </div>

      {/* Subtle bottom progress bar */}
      <div className="mt-3 h-1 rounded-full bg-slate-800/80 overflow-hidden">
        <motion.div
          initial={false}
          animate={{
            scaleX: state === 'verified' ? 1 : state === 'active' ? (isWaitingServer ? 0.65 : 0.25) : 0,
          }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: 'left center' }}
          className={`h-full w-full ${
            state === 'verified'
              ? 'bg-emerald-400'
              : 'bg-gradient-to-r from-sky-400 to-cyan-300'
          }`}
        />
      </div>
    </motion.div>
  );
};
