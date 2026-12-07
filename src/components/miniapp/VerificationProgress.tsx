import React from 'react';
import { motion } from 'motion/react';
import type { AdVerificationPhase } from './types';
import { toBengaliDigits } from './utils';
import { VerificationStepCard } from './VerificationStepCard';

interface VerificationProgressProps {
  stepsCompleted: number;
  unlocked: boolean;
  revoked: boolean;
  adPhase: AdVerificationPhase;
}

const STEP_DEFINITIONS: Array<{ num: 1 | 2 | 3; title: string }> = [
  { num: 1, title: 'প্রথম বিজ্ঞাপন' },
  { num: 2, title: 'দ্বিতীয় বিজ্ঞাপন' },
  { num: 3, title: 'চূড়ান্ত বিজ্ঞাপন' },
];

export const VerificationProgress: React.FC<VerificationProgressProps> = ({
  stepsCompleted,
  unlocked,
  revoked,
  adPhase,
}) => {
  const clampedDone = Math.max(0, Math.min(3, stepsCompleted));
  const currentStep = Math.min(3, clampedDone + 1);
  const progressRatio = clampedDone / 3;
  const percent = Math.round(progressRatio * 100);

  return (
    <section
      aria-label="ভেরিফিকেশন অগ্রগতি"
      className="rounded-3xl neon-glass p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-white">
            ৩-ধাপ ভেরিফিকেশন অগ্রগতি
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            প্রতিটি ধাপ সার্ভার-সাইড পোস্টব্যাকের মাধ্যমে নিশ্চিত করা হয়
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-semibold text-sky-300 font-mono-tabular">
            {toBengaliDigits(clampedDone)}/৩
          </div>
          <div className="text-[11px] text-slate-400 font-mono-tabular">
            {toBengaliDigits(percent)}%
          </div>
        </div>
      </div>

      {/* Overall Animated Progress Bar */}
      <div className="h-2 rounded-full bg-[#070B16] border border-slate-800/80 overflow-hidden">
        <motion.div
          initial={false}
          animate={{ scaleX: progressRatio }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: 'left center' }}
          className="h-full w-full bg-gradient-to-r from-sky-400 via-cyan-400 to-blue-500"
        />
      </div>

      <div className="space-y-2.5">
        {STEP_DEFINITIONS.map((step) => {
          const state: 'verified' | 'active' | 'locked' =
            clampedDone >= step.num
              ? 'verified'
              : !unlocked && !revoked && currentStep === step.num
              ? 'active'
              : 'locked';

          return (
            <VerificationStepCard
              key={step.num}
              stepNumber={step.num}
              title={step.title}
              state={state}
              adPhase={adPhase}
            />
          );
        })}
      </div>
    </section>
  );
};
