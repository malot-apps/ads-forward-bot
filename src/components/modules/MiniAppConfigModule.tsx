import React, { useEffect, useState } from 'react';
import { ExternalLink, Save, Smartphone } from 'lucide-react';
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
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Telegram Mini App Management</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure the Bengali Mini App portal, Telegram initData HMAC security, and optional referral sharing.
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

      <form
        onSubmit={handleSave}
        className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-5 max-w-3xl"
      >
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">
            Mini App Public HTTPS URL (Register this in BotFather)
          </label>
          <input
            type="url"
            value={miniappUrl}
            onChange={(e) => setMiniappUrl(e.target.value)}
            placeholder="https://yourdomain.com/miniapp"
            className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
          />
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
