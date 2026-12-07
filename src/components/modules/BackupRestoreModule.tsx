import React, { useState } from 'react';
import { Download, Server, Upload } from 'lucide-react';
import { apiFetch, getInMemorySession } from '../../api';

export const BackupRestoreModule: React.FC = () => {
  const [restoring, setRestoring] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleDownloadBackup = async () => {
    setFeedback(null);
    try {
      const session = getInMemorySession();
      const res = await fetch('/api/backup/export', {
        headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {},
      });
      if (!res.ok) throw new Error('Backup export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `telepulse-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setFeedback({ type: 'ok', text: 'Full platform snapshot exported.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Export failed' });
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    setFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiFetch<{
        ok: boolean;
        restored_destinations: number;
        restored_templates: number;
      }>('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      setFeedback({
        type: 'ok',
        text: `Snapshot restored (${res.restored_destinations} destinations, ${res.restored_templates} templates).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Restore failed' });
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">Export Database Snapshot</h2>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Downloads a complete JSON backup of system settings, destinations, templates, main
              posts, visitors, referrals, ad sessions, and posting history.
            </p>
          </div>
          <div className="mt-6">
            <button
              onClick={() => void handleDownloadBackup()}
              className="electric-cta px-5 py-2.5 rounded-lg text-xs font-medium text-white inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download JSON Backup</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">Restore from Snapshot</h2>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Upload a previously exported TelePulse JSON snapshot to atomically restore settings,
              destinations, templates, and Main Posts inside a database transaction.
            </p>
          </div>
          <div className="mt-6">
            <label className="px-5 py-2.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 inline-flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{restoring ? 'Restoring...' : 'Select Snapshot File'}</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleRestoreFile}
                disabled={restoring}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>

      {/* VPS Stack Deliverables Overview */}
      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-white">
            Production Linux VPS Stack (Python 3.12 · aiogram 3 · FastAPI · PostgreSQL · Redis)
          </h3>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          The complete containerized VPS deployment codebase—including SQLAlchemy async models,
          Alembic migrations, Redis distributed locks, aiogram 3 bot handlers, Nginx SSL config, and
          automated PostgreSQL backup/restore shell scripts—is included in{' '}
          <code className="text-sky-300 font-mono-tabular">/vps-stack/</code> alongside step-by-step
          guides in <code className="text-sky-300 font-mono-tabular">/vps-stack/docs/</code>.
        </p>
      </div>
    </div>
  );
};
