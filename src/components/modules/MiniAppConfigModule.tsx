import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Globe, Save, Smartphone } from 'lucide-react';
import { apiFetch } from '../../api';
import type { SystemSettings } from '../../types';

interface MiniAppConfigModuleProps {
  onOpenMiniAppPreview: () => void;
}

export const MiniAppConfigModule: React.FC<MiniAppConfigModuleProps> = ({
  onOpenMiniAppPreview,
}) => {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [miniappUrl, setMiniappUrl] = useState('');
  const [miniappTitle, setMiniappTitle] = useState('');
  const [miniappSubtitle, setMiniappSubtitle] = useState('');
  const [referralEnabled, setReferralEnabled] = useState(true);
  const [requireInitData, setRequireInitData] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'direct' | 'backend' | 'active' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const directBackendUrl = `${window.location.origin}/miniapp`;
  const backendOrigin = window.location.origin;

  useEffect(() => {
    void (async () => {
      try {
        const s = await apiFetch<SystemSettings>('/api/settings');
        setSettings(s);
        setMiniappUrl(s.miniapp_url || `${window.location.origin}/miniapp`);
        setMiniappTitle(s.miniapp_title || '');
        setMiniappSubtitle(s.miniapp_subtitle || '');
        setReferralEnabled(s.referral_enabled === 1);
        setRequireInitData(s.require_init_data_in_prod === 1);
      } catch (err) {
        setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Load failed' });
      }
    })();
  }, []);

  const handleCopy = async (key: 'direct' | 'backend' | 'active', value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await apiFetch<SystemSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          miniapp_url: miniappUrl.trim(),
          miniapp_title: miniappTitle.trim(),
          miniapp_subtitle: miniappSubtitle.trim(),
          referral_enabled: referralEnabled ? 1 : 0,
          require_init_data_in_prod: requireInitData ? 1 : 0,
        }),
      });
      setSettings(updated);
      setFeedback({ type: 'ok', text: 'Mini App settings saved.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const isVercelActive = miniappUrl.includes('.vercel.app');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Telegram Mini App Management</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure Direct Backend or Vercel Mini App HTTPS URL, Telegram initData HMAC security, and referral sharing.
          </p>
        </div>
        <button
          onClick={onOpenMiniAppPreview}
          className="electric-cta px-4 py-2.5 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
        >
          <Smartphone className="w-4 h-4" />
          <span>Open Live Mini App Preview</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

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

      {/* Dual Deployment Mode Card: Direct Backend URL + Vercel URL */}
      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-5 space-y-4 max-w-3xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <Globe className="w-4 h-4 text-sky-400" />
            <span>Dual URL Setup (Direct Backend &amp; Vercel)</span>
          </div>
          <span className="text-xs text-sky-300">
            Active: {isVercelActive ? 'Vercel Frontend' : 'Direct Backend'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg bg-[#070B16] border border-slate-800 p-3.5 space-y-2">
            <div className="text-xs font-medium text-slate-200">1. Direct Backend Mini App URL</div>
            <div className="text-[11px] text-slate-400 font-mono-tabular break-all">{directBackendUrl}</div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMiniappUrl(directBackendUrl)}
                className="px-2.5 py-1.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-[11px] text-sky-200 hover:bg-sky-500/25 cursor-pointer"
              >
                Use This URL
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('direct', directBackendUrl)}
                className="px-2.5 py-1.5 rounded-md bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'direct' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'direct' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg bg-[#070B16] border border-slate-800 p-3.5 space-y-2">
            <div className="text-xs font-medium text-slate-200">2. Vercel Env (`VITE_API_BASE_URL`)</div>
            <div className="text-[11px] text-slate-400 font-mono-tabular break-all">{backendOrigin}</div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopy('backend', backendOrigin)}
                className="px-2.5 py-1.5 rounded-md bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'backend' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === 'backend' ? 'Copied' : 'Copy API Base URL'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-5 max-w-3xl"
      >
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="block text-xs text-slate-400">
              Active Mini App Public HTTPS URL (Register in BotFather &amp; Bot Buttons)
            </label>
            <button
              type="button"
              onClick={() => void handleCopy('active', miniappUrl)}
              className="text-[11px] text-sky-300 hover:text-sky-200 flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === 'active' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'active' ? 'Copied' : 'Copy Active URL'}</span>
            </button>
          </div>
          <input
            type="url"
            value={miniappUrl}
            onChange={(e) => setMiniappUrl(e.target.value)}
            placeholder="https://your-app.vercel.app/miniapp"
            className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
          />
          <p className="text-[11px] text-slate-500 mt-1.5">
            Paste your Vercel URL (<span className="font-mono-tabular">https://your-app.vercel.app/miniapp</span>) or switch back to the Direct Backend URL anytime, then click Save.
          </p>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1.5">
            Visitor Headline (Bengali)
          </label>
          <input
            type="text"
            value={miniappTitle}
            onChange={(e) => setMiniappTitle(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-bengali focus:outline-none focus:border-sky-400"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1.5">
            Visitor Subtitle Instructions (Bengali)
          </label>
          <textarea
            rows={2}
            value={miniappSubtitle}
            onChange={(e) => setMiniappSubtitle(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-bengali focus:outline-none focus:border-sky-400"
          />
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-800/80">
          <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={referralEnabled}
              onChange={(e) => setReferralEnabled(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-sky-500"
            />
            <span>Enable Optional Referral Link Sharing inside Mini App (never mandatory)</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={requireInitData}
              onChange={(e) => setRequireInitData(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-sky-500"
            />
            <span>Enforce Strict Telegram WebApp initData HMAC-SHA256 Validation</span>
          </label>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500">
            {settings?.bot_username ? `Bot: @${settings.bot_username}` : 'Bot username not synced yet'}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="electric-cta px-5 py-2.5 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Mini App Config'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
