import React, { useEffect, useState } from 'react';
import { Bot, KeyRound, RefreshCw, Save, ShieldCheck, Sparkles } from 'lucide-react';
import { apiFetch } from '../../api';
import type { AuditLogRecord, SystemSettings } from '../../types';

interface AuditSettingsModuleProps {
  onOpenSetupWizard?: () => void;
}

export const AuditSettingsModule: React.FC<AuditSettingsModuleProps> = ({ onOpenSetupWizard }) => {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [intervalMins, setIntervalMins] = useState(60);
  const [deleteMins, setDeleteMins] = useState(300);
  const [ownerId, setOwnerId] = useState('');

  // Credential rotation states
  const [newBotToken, setNewBotToken] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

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

  const handleRotateBotToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBotToken.trim()) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; bot: { username: string; id: number } }>(
        '/api/settings/rotate-bot-token',
        {
          method: 'POST',
          body: JSON.stringify({ bot_token: newBotToken.trim() }),
        }
      );
      setNewBotToken('');
      setFeedback({
        type: 'ok',
        text: `Bot token validated via getMe (@${res.bot.username}), encrypted at rest, and rotated.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Bot token rotation failed' });
    }
  };

  const handleRotatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/settings/rotate-admin-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ type: 'ok', text: 'Owner password updated and other sessions invalidated.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Password rotation failed' });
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

      {/* System & Bot Settings */}
      <form
        onSubmit={handleSave}
        className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-semibold text-white">System & Bot Configuration</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Credentials are stored encrypted at rest (AES-256-GCM) and never returned in raw form.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenSetupWizard && (
              <button
                type="button"
                onClick={onOpenSetupWizard}
                className="px-3.5 py-2 rounded-lg border border-slate-700 text-slate-200 text-xs font-medium hover:border-sky-400/50 flex items-center gap-1.5 cursor-pointer font-bengali"
              >
                <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                <span>সহজ সেটআপ উইজার্ড</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleVerifyBot()}
              className="px-4 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 flex items-center gap-2 cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              <span>Test Bot (getMe)</span>
            </button>
          </div>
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
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs text-slate-400">
                Authorized Bot Owner Telegram User ID
              </label>
              {settings?.owner_env_configured && (
                <span className="text-[11px] font-medium text-amber-300">Managed via Render Env</span>
              )}
            </div>
            <input
              type="text"
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              disabled={Boolean(settings?.owner_env_configured)}
              placeholder="e.g. 123456789"
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
        </div>

        {/* Masked security & tenant summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-xl bg-[#070B16] border border-slate-800/80 text-xs">
          <div>
            <div className="text-slate-400">Telegram Bot Token (Masked)</div>
            <div className="mt-1 font-mono-tabular text-slate-200">
              {settings?.bot_token_configured
                ? `${settings.bot_token_masked} (${settings.bot_token_source === 'env' ? 'Render Env' : 'Encrypted DB'})`
                : 'Not configured'}
            </div>
            {settings?.bot_username && (
              <div className="text-sky-400 mt-0.5">@{settings.bot_username}</div>
            )}
          </div>
          <div>
            <div className="text-slate-400">Encryption &amp; Session Secrets</div>
            <div className="mt-1 text-emerald-300">
              AES-256-GCM ({settings?.encryption_key_env_configured ? 'ENCRYPTION_KEY Env' : 'Instance Salt Key'})
            </div>
            <div className={`mt-0.5 ${settings?.session_secret_env_configured ? 'text-emerald-300' : 'text-amber-300'}`}>
              Session Signing ({settings?.session_secret_env_configured ? 'SESSION_SECRET Env' : 'Ephemeral Fallback'})
            </div>
          </div>
          <div>
            <div className="text-slate-400">Edition &amp; Tenant Isolation</div>
            <div className="mt-1 text-slate-200">
              {settings?.tenant
                ? `${settings.tenant.name} · Plan: ${settings.tenant.plan_tier.toUpperCase()} (Max ${settings.tenant.max_destinations} dest / ${settings.tenant.max_templates} templates)`
                : 'Independent Free Edition'}
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            className="electric-cta px-5 py-2 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save System Settings</span>
          </button>
        </div>
      </form>

      {/* Credential Rotation Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleRotateBotToken}
          className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <KeyRound className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Rotate Telegram Bot Token</h3>
          </div>
          {settings?.bot_token_source === 'env' ? (
            <p className="text-xs text-amber-300">
              TELEGRAM_BOT_TOKEN is locked via server environment variables. Update Render Environment Variables to rotate it.
            </p>
          ) : (
            <>
              <p className="text-xs text-slate-400">
                Enter a new BotFather token to replace the current encrypted token after live{' '}
                <code className="text-sky-300 font-mono-tabular">getMe</code> verification.
              </p>
              <input
                type="password"
                value={newBotToken}
                onChange={(e) => setNewBotToken(e.target.value)}
                placeholder="123456789:AAH..."
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
                required
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 cursor-pointer"
              >
                Verify &amp; Rotate Bot Token
              </button>
            </>
          )}
        </form>

        <form
          onSubmit={handleRotatePassword}
          className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <ShieldCheck className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Rotate Admin Owner Password</h3>
          </div>
          {settings?.env_admin_configured ? (
            <p className="text-xs text-amber-300">
              ADMIN_USERNAME &amp; ADMIN_PASSWORD are locked via server environment variables. Update Render Environment Variables to rotate them.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                  required
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                  required
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 cursor-pointer"
              >
                Update Owner Password
              </button>
            </>
          )}
        </form>
      </div>

      {/* Audit Logs */}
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

