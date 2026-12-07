import React, { useEffect, useState } from 'react';
import { Check, Copy, FlaskConical, Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../api';
import type { SystemSettings } from '../../types';

export const MonetagModule: React.FC = () => {
  const [zoneId, setZoneId] = useState('');
  const [sdkUrl, setSdkUrl] = useState('//libtl.com/sdk.js');
  const [postbackSecret, setPostbackSecret] = useState('');
  const [requireSecret, setRequireSecret] = useState(false);
  const [copied, setCopied] = useState(false);

  const [testYmid, setTestYmid] = useState('');
  const [testRewardType, setTestRewardType] = useState<'valued' | 'not_valued'>('valued');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const s = await apiFetch<SystemSettings>('/api/settings');
        setZoneId(s.monetag_zone_id || '');
        setSdkUrl(s.monetag_sdk_url || '//libtl.com/sdk.js');
        setPostbackSecret(s.monetag_postback_secret || '');
        setRequireSecret(s.require_postback_secret === 1);
      } catch (err) {
        setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load Monetag config' });
      }
    })();
  }, []);

  const postbackTemplateUrl = `${window.location.origin}/api/monetag/postback?ymid={ymid}&zone_id={zone_id}&event_type={event_type}&reward_event_type={reward_event_type}&estimated_price={estimated_price}${
    postbackSecret ? `&secret=${encodeURIComponent(postbackSecret)}` : ''
  }`;

  const copyPostbackUrl = async () => {
    await navigator.clipboard.writeText(postbackTemplateUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          monetag_zone_id: zoneId.trim(),
          monetag_sdk_url: sdkUrl.trim(),
          monetag_postback_secret: postbackSecret.trim(),
          require_postback_secret: requireSecret ? 1 : 0,
        }),
      });
      setFeedback({ type: 'ok', text: 'Monetag configuration updated.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save Monetag config' });
    } finally {
      setSaving(false);
    }
  };

  const handleSimulatePostback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testYmid.trim()) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; accepted?: boolean; duplicate?: boolean; reason?: string }>(
        '/api/admin/monetag/simulate-postback',
        {
          method: 'POST',
          body: JSON.stringify({
            ymid: testYmid.trim(),
            reward_event_type: testRewardType,
            estimated_price: '0.0025',
          }),
        }
      );
      setFeedback({
        type: 'ok',
        text: res.accepted
          ? `Valued postback verified for ymid ${testYmid.trim()}.`
          : `Postback processed (${res.duplicate ? 'duplicate ignored' : res.reason || 'not valued'}).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Simulation failed' });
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="xl:col-span-7 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-white">Monetag TMA SDK & Postback</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Rewards unlock strictly on server-side valued postbacks — never frontend clicks or timers.
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-sky-400" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Monetag Zone ID</label>
              <input
                type="text"
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                placeholder="e.g. 8912345"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Official TMA SDK Script URL</label>
              <input
                type="text"
                value={sdkUrl}
                onChange={(e) => setSdkUrl(e.target.value)}
                placeholder="//libtl.com/sdk.js"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Postback Shared Secret (recommended for production hardening)
            </label>
            <input
              type="text"
              value={postbackSecret}
              onChange={(e) => setPostbackSecret(e.target.value)}
              placeholder="Random strong secret appended to your Monetag postback URL"
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={requireSecret}
              onChange={(e) => setRequireSecret(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-sky-500"
            />
            <span>Reject Postback Requests Missing Valid Shared Secret</span>
          </label>

          <div className="p-4 rounded-xl bg-[#070B16] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Monetag Dashboard Postback Endpoint URL
              </span>
              <button
                type="button"
                onClick={() => void copyPostbackUrl()}
                className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <p className="text-xs font-mono-tabular text-sky-300/90 break-all select-all">
              {postbackTemplateUrl}
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="electric-cta px-5 py-2.5 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Monetag Configuration'}</span>
            </button>
          </div>
        </form>

        {/* Staging Postback Tester */}
        <form
          onSubmit={handleSimulatePostback}
          className="xl:col-span-5 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <FlaskConical className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-semibold text-white">Admin Staging Postback Tester</h3>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            In staging/preview where Monetag external servers cannot reach localhost, copy an active{' '}
            <code className="text-sky-300 font-mono-tabular">ymid</code> from the Mini App or Ad
            Verification History and dispatch a server-authenticated postback test.
          </p>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Session ymid (UUID)</label>
            <input
              type="text"
              value={testYmid}
              onChange={(e) => setTestYmid(e.target.value)}
              placeholder="Paste active ymid..."
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
              required
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Reward Event Type</label>
            <select
              value={testRewardType}
              onChange={(e) => setTestRewardType(e.target.value as 'valued' | 'not_valued')}
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
            >
              <option value="valued">valued (verify & advance step)</option>
              <option value="not_valued">not_valued (do not grant reward)</option>
            </select>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 cursor-pointer"
          >
            Dispatch Authenticated Test Postback
          </button>
        </form>
      </div>
    </div>
  );
};
