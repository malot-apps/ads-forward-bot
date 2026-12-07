import React from 'react';

export const LoadingScreen: React.FC = () => {
  return (
    <div
      className="min-h-screen bg-[#050811] text-slate-100 font-bengali pt-safe pb-safe"
      aria-busy="true"
      aria-label="পোর্টাল লোড হচ্ছে"
    >
      <div className="max-w-lg lg:max-w-5xl mx-auto px-4 space-y-5">
        {/* Compact Header Skeleton */}
        <div className="h-14 rounded-2xl bg-[#0B1120]/80 border border-slate-800/70 px-4 flex items-center justify-between animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-800" />
            <div className="space-y-1.5">
              <div className="w-28 h-3.5 rounded bg-slate-800" />
              <div className="w-20 h-2.5 rounded bg-slate-800/80" />
            </div>
          </div>
          <div className="w-9 h-9 rounded-full bg-slate-800" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-5">
            {/* Hero Skeleton */}
            <div className="rounded-3xl bg-[#0B1120]/80 border border-slate-800/70 overflow-hidden animate-pulse">
              <div className="h-40 bg-slate-800/70" />
              <div className="p-5 space-y-3">
                <div className="w-3/4 h-5 rounded bg-slate-800" />
                <div className="w-full h-3.5 rounded bg-slate-800/80" />
                <div className="w-2/3 h-3.5 rounded bg-slate-800/70" />
              </div>
            </div>

            {/* 3-Step Skeleton */}
            <div className="rounded-3xl bg-[#0B1120]/80 border border-slate-800/70 p-5 space-y-4 animate-pulse">
              <div className="flex justify-between">
                <div className="w-36 h-4 rounded bg-slate-800" />
                <div className="w-20 h-4 rounded bg-slate-800" />
              </div>
              <div className="h-2 rounded-full bg-slate-800" />
              <div className="grid grid-cols-3 gap-2.5">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-24 rounded-2xl bg-slate-800/70" />
                ))}
              </div>
            </div>

            {/* Action Card Skeleton */}
            <div className="rounded-3xl bg-[#0B1120]/80 border border-slate-800/70 p-5 space-y-4 animate-pulse">
              <div className="w-44 h-5 rounded bg-slate-800" />
              <div className="w-full h-12 rounded-2xl bg-sky-500/20" />
            </div>
          </div>

          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-3xl bg-[#0B1120]/80 border border-slate-800/70 p-5 h-48 animate-pulse" />
            <div className="rounded-3xl bg-[#0B1120]/80 border border-slate-800/70 p-5 h-44 animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
};
