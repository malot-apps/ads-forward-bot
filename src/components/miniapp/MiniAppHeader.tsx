import React from 'react';
import { ArrowLeft, RefreshCw, ShieldCheck } from 'lucide-react';

interface MiniAppHeaderProps {
  appTitle: string;
  firstName: string;
  avatarUrl?: string;
  isPreviewSandbox: boolean;
  isTelegramConnected: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onBackToAdmin?: () => void;
}

export const MiniAppHeader: React.FC<MiniAppHeaderProps> = ({
  appTitle,
  firstName,
  avatarUrl,
  isPreviewSandbox,
  isTelegramConnected,
  refreshing,
  onRefresh,
  onBackToAdmin,
}) => {
  const initial = (firstName || 'ভ').trim().charAt(0).toUpperCase();

  return (
    <header className="sticky top-0 z-30 bg-[#050811]/88 backdrop-blur-xl border-b border-sky-400/12">
      <div className="max-w-lg lg:max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
        {/* Left: Optional Admin Return + Brand & User Greeting */}
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackToAdmin ? (
            <button
              type="button"
              onClick={onBackToAdmin}
              aria-label="অ্যাডমিন ড্যাশবোর্ডে ফিরুন"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-900/90 border border-slate-800 text-sky-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400/20 to-blue-600/20 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
          )}

          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate leading-tight">
              {appTitle || 'TelePulse'}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 truncate mt-0.5">
              <span className="truncate">স্বাগতম, {firstName || 'ভিজিটর'}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  isTelegramConnected
                    ? 'text-emerald-400 whitespace-nowrap'
                    : isPreviewSandbox
                    ? 'text-sky-300 whitespace-nowrap'
                    : 'text-slate-400 whitespace-nowrap'
                }
              >
                {isTelegramConnected
                  ? 'টেলিগ্রাম সংযুক্ত'
                  : isPreviewSandbox
                  ? 'প্রিভিউ স্যান্ডবক্স'
                  : 'যাচাইকৃত সেশন'}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Refresh button + Telegram Avatar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="তথ্য রিফ্রেশ করুন"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#0B1120] border border-slate-800/90 text-slate-300 hover:text-sky-300 hover:border-sky-400/30 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-sky-400' : ''}`} />
          </button>

          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={firstName || 'User avatar'}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-sky-400/35 shrink-0"
            />
          ) : (
            <div
              aria-hidden="true"
              className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-500/25 to-blue-600/30 border border-sky-400/35 flex items-center justify-center text-xs font-semibold text-sky-200 shrink-0"
            >
              {initial}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
