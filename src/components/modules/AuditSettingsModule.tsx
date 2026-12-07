import React, { useEffect, useState } from 'react';
import { Bot, RefreshCw, Save } from 'lucide-react';
import { apiFetch } from '../../api';
import type { AuditLogRecord, SystemSettings } from '../../types';

export const AuditSettingsModule: React.FC = () => {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [intervalMins, setIntervalMins] = useState(60);
  const [deleteMins, setDeleteMins] = useState(300);
  const [ownerId, setOwnerId] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = async () => {
    try {
      const [sRes, lRes] = await Promise.all([
        apiFetch<SystemSettings>('/api/settings'),
        apiFetch<AuditLogRecord[]>('/api/audit-logs'),
      ]);
      setSettings(sRes);
      setIntervalMins(sRes.global_posting_interval_minutes || 60);
      setDeleteMins(sRes.global_delete_after_minutes ?? 300);
      setOwnerId(sRes.telegram_owner_id || '');
      setLogs(lRes);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load settings' });
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const updated = await apiFetch<SystemSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          global_posting_interval_minutes: intervalMins,
          global_delete_after_minutes: deleteMins,
          telegram_owner_id: ownerId.trim(),
        }),
      });
      setSettings(updated);
      setFeedback({ type: 'ok', text: 'System settings saved.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const handleVerifyBot = async () => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; bot: { username: string; id: number } }>(
        '/api/settings/test-bot',
        { method: 'POST' }
      );
      setFeedback({ type: 'ok', text: `Telegram Bot verified: @${res.bot.username} (ID: ${res.bot.id})` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Bot verification failed' });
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

      <form
        onSubmit={handleSave}
        className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-semibold text-white">System & Bot Configuration</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Bot token is strictly read from server environment variables (TELEGRAM_BOT_TOKEN).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleVerifyBot()}
            className="px-4 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 flex items-center gap-2 cursor-pointer"
          >
            <Bot className="w-4 h-4" />
            <span>Verify Telegram Bot Connection</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Global Posting Interval (minutes)
            </label>
            <input
              type="number"
              min={1}
              value={intervalMins}
              onChange={(e) => setIntervalMins(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Default Auto-Delete Delay (minutes, 300 = 5h)
            </label>
            <input
              type="number"
              min={0}
              value={deleteMins}
              onChange={(e) => setDeleteMins(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Authorized Bot Owner Telegram User ID
            </label>
            <input
              type="text"
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              placeholder="e.g. 123456789"
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800/80 text-xs text-slate-400">
          <div>
            Bot Secret:{' '}
            <span className={settings?.bot_token_configured ? 'text-emerald-400' : 'text-amber-400'}>
              {settings?.bot_token_configured ? 'Configured in Server Env' : 'Not set in Env'}
            </span>
            {settings?.bot_username ? ` · @${settings.bot_username}` : ''}
          </div>
          <button
            type="submit"
            className="electric-cta px-5 py-2 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save System Settings</span>
          </button>
        </div>
      </form>

      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">Security & Activity Audit Logs</h3>
          <button
            onClick={() => void loadAll()}
            className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                <th className="py-3 px-6 font-medium">Actor</th>
                <th className="py-3 px-4 font-medium">Action</th>
                <th className="py-3 px-4 font-medium">Resource</th>
                <th className="py-3 px-4 font-medium">IP</th>
                <th className="py-3 px-6 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-sm">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-900/50">
                  <td className="py-3 px-6 text-xs text-white font-medium">{l.actor}</td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-sky-300">{l.action}</td>
                  <td className="py-3 px-4 text-xs text-slate-400">
                    {l.resource_type} {l.resource_id ? `#${l.resource_id}` : ''}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-slate-400">
                    {l.ip_address || '-'}
                  </td>
                  <td className="py-3 px-6 font-mono-tabular text-xs text-slate-400 text-right">
                    {l.created_at}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
