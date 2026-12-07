import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastMessage } from './types';

interface StatusToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const StatusToast: React.FC<StatusToastProps> = ({ toast, onDismiss }) => {
  return (
    <div
      aria-live="polite"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md pointer-events-none"
    >
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-xl font-bengali text-xs sm:text-sm ${
              toast.type === 'success'
                ? 'bg-[#071A19]/95 border-emerald-400/35 text-emerald-100'
                : toast.type === 'warning'
                ? 'bg-[#1B1406]/95 border-amber-400/35 text-amber-100'
                : toast.type === 'error'
                ? 'bg-[#1D0B12]/95 border-rose-400/35 text-rose-100'
                : 'bg-[#091326]/95 border-sky-400/35 text-sky-100'
            }`}
          >
            <div className="shrink-0 mt-0.5">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : toast.type === 'error' || toast.type === 'warning' ? (
                <AlertCircle
                  className={`w-4 h-4 ${
                    toast.type === 'error' ? 'text-rose-400' : 'text-amber-400'
                  }`}
                />
              ) : (
                <Info className="w-4 h-4 text-sky-400" />
              )}
            </div>
            <p className="flex-1 leading-relaxed">{toast.text}</p>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="বিজ্ঞপ্তি বন্ধ করুন"
              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
