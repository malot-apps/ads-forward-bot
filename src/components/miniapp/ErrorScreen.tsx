import React from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorScreenProps {
  message: string;
  onRetry: () => void;
  onBackToAdmin?: () => void;
}

export const ErrorScreen: React.FC<ErrorScreenProps> = ({
  message,
  onRetry,
  onBackToAdmin,
}) => {
  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex items-center justify-center p-5 font-bengali relative overflow-hidden">
      <div
        className="pointer-events-none fixed -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[320px] rounded-full opacity-25 blur-[110px]"
        style={{ background: 'radial-gradient(circle, #00c2ff 0%, #2563eb 55%, transparent 80%)' }}
      />

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="max-w-md w-full neon-glass rounded-3xl p-6 sm:p-7 text-center space-y-5 relative z-10"
      >
        <div className="w-14 h-14 rounded-2xl bg-sky-500/12 border border-sky-400/30 flex items-center justify-center mx-auto text-sky-400">
          <ShieldAlert className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <h1 className="text-lg font-semibold text-white">টেলিগ্রাম ভেরিফিকেশন প্রয়োজন</h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            {message ||
              'এই মিনি অ্যাপটি শুধুমাত্র অফিশিয়াল টেলিগ্রাম বটের ভেতর থেকেই নিরাপদভাবে খোলা যায়।'}
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onRetry}
            className="w-full min-h-[48px] electric-cta rounded-2xl text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-transform"
          >
            <RefreshCw className="w-4 h-4" />
            <span>পুনরায় চেষ্টা করুন</span>
          </button>

          {onBackToAdmin && (
            <button
              type="button"
              onClick={onBackToAdmin}
              className="w-full min-h-[44px] rounded-2xl bg-slate-900/80 border border-slate-800 text-slate-200 hover:text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>অ্যাডমিন ড্যাশবোর্ডে ফিরে যান</span>
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
