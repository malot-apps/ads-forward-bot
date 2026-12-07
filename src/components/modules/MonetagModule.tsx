import React, { useEffect, useState } from 'react';
import { Check, Copy, FlaskConical, KeyRound, Save, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../api';
import type { SystemSettings } from '../../types';

export const MonetagModule: React.FC = () => {
  const [zoneId, setZoneId] = useState('');
  const [sdkUrl, setSdkUrl] = useState('//libtl.com/sdk.js');
  const [secretMasked, setSecretMasked] = useState('');
  const [secretSet, setSecretSet] = useState(false);
  const [newPostbackSecret, setNewPostbackSecret] = useState('');
  const [revealedSecretOnce, setRevealedSecretOnce] = useState('');
  const [requireSecret, setRequireSecret] = useState(true);
  const [copied, setCopied] = useState(false);

  const [zoneEnvConfigured, setZoneEnvConfigured] = useState(false);
  const [secretEnvConfigured, setSecretEnvConfigured] = useState(false);
  const [testYmid, setTestYmid] = useState('');
  const [testRewardType, setTestRewardType] = useState<'valued' | 'not_valued'>('valued');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadSettings = async () => {
    try {
      const s = await apiFetch<SystemSettings>('/api/settings');
      setZoneId(s.monetag_zone_id || '');
      setSdkUrl(s.monetag_sdk_url || '//libtl.com/sdk.js');
      setSecretMasked(s.monetag_postback_secret_masked || '');
      setSecretSet(Boolean(s.monetag_secret_set));
      setRequireSecret(s.require_postback_secret === 1);
      setZoneEnvConfigured(Boolean(s.monetag_zone_env_configured));
      setSecretEnvConfigured(Boolean(s.monetag_secret_env_configured));
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load Monetag config' });
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const postbackTemplateUrl = `${window.location.origin}/api/monetag/postback?ymid={ymid}&zone_id={zone_id}&event_type={event_type}&reward_event_type={reward_event_type}&estimated_price={estimated_price}${
    revealedSecretOnce
      ? `&secret=${encodeURIComponent(revealedSecretOnce)}`
      : secretSet
      ? '&secret=YOUR_POSTBACK_SECRET'
      : ''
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
      const updated = await apiFetch<SystemSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          monetag_zone_id: zoneId.trim(),
          monetag_sdk_url: sdkUrl.trim(),
          require_postback_secret: requireSecret ? 1 : 0,
        }),
      });
      setSecretMasked(updated.monetag_postback_secret_masked || '');
      setSecretSet(Boolean(updated.monetag_secret_set));
      setFeedback({ type: 'ok', text: 'Monetag Zone & SDK configuration updated.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save Monetag config' });
    } finally {
      setSaving(false);
    }
  };

  const handleRotateSecret = async (generateRandom: boolean) => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        new_secret_once: string;
        settings: SystemSettings;
      }>('/api/settings/rotate-monetag-secret', {
        method: 'POST',
        body: JSON.stringify({
          monetag_postback_secret: generateRandom ? '' : newPostbackSecret.trim(),
          generate_random: generateRandom,
        }),
      });
      setRevealedSecretOnce(res.new_secret_once);
      setNewPostbackSecret('');
      setSecretMasked(res.settings.monetag_postback_secret_masked || '');
      setSecretSet(Boolean(res.settings.monetag_secret_set));
      setRequireSecret(true);
      setFeedback({
        type: 'ok',
        text: 'Postback secret rotated and encrypted at rest. Copy the updated URL below now.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to rotate secret' });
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
        <div className="xl:col-span-7 space-y-6">
          <form
            onSubmit={handleSave}
            className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-5"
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
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs text-slate-400">Monetag Zone ID</label>
                  {zoneEnvConfigured && (
                    <span className="text-[11px] font-medium text-amber-300">Managed via Render Env</span>
                  )}
                </div>
                <input
                  type="text"
                  value={zoneId}
                  onChange={(e) => setZoneId(e.target.value)}
                  disabled={zoneEnvConfigured}
                  placeholder="e.g. 8912345"
                  className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400 disabled:opacity-60 disabled:cursor-not-allowed"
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
              {revealedSecretOnce && (
                <p className="text-[11px] text-amber-300">
                  One-time secret reveal active below — copy and save this URL in Monetag before leaving this view.
                </p>
              )}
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
                <span>{saving ? 'Saving...' : 'Save Monetag Settings'}</span>
              </button>
            </div>
          </form>

          {/* Postback Secret Rotation Card */}
          <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-semibold text-white">Rotate Encrypted Postback Secret</h3>
              </div>
              <span className="text-xs font-mono-tabular text-slate-400">
                {secretSet
                  ? `Saved: ${secretMasked}${secretEnvConfigured ? ' (Render Env)' : ''}`
                  : 'Not configured'}
              </span>
            </div>

            {secretEnvConfigured ? (
              <p className="text-xs text-amber-300">
                MONETAG_POSTBACK_SECRET is locked via server environment variables. Update Render Environment Variables to rotate it.
              </p>
            ) : (
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="password"
                  value={newPostbackSecret}
                  onChange={(e) => setNewPostbackSecret(e.target.value)}
                  placeholder="Enter custom secret (min 8 chars)"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  disabled={saving || newPostbackSecret.trim().length < 8}
                  onClick={() => void handleRotateSecret(false)}
                  className="px-4 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 disabled:opacity-40 cursor-pointer"
                >
                  Set Custom Secret
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleRotateSecret(true)}
                  className="px-4 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-medium hover:bg-emerald-500/25 cursor-pointer"
                >
                  Auto-Generate Secret
                </button>
              </div>
            )}
          </div>
        </div>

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
