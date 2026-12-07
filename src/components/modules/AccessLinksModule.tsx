import React, { useEffect, useState } from 'react';
import { Link2, Save } from 'lucide-react';
import { apiFetch } from '../../api';
import type { Destination, SystemSettings } from '../../types';

export const AccessLinksModule: React.FC = () => {
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [globalUrl, setGlobalUrl] = useState('');
  const [cooldownMinutes, setCooldownMinutes] = useState(5);
  const [draftUrls, setDraftUrls] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = async () => {
    try {
      const [dRes, sRes] = await Promise.all([
        apiFetch<Destination[]>('/api/destinations'),
        apiFetch<SystemSettings>('/api/settings'),
      ]);
      setDestinations(dRes);
      setGlobalUrl(sRes.global_access_url || '');
      setCooldownMinutes(sRes.access_cooldown_minutes || 5);
      const map: Record<number, string> = {};
      dRes.forEach((d) => {
        map[d.id] = d.access_url || '';
      });
      setDraftUrls(map);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load access links' });
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const saveGlobal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          global_access_url: globalUrl.trim(),
          access_cooldown_minutes: cooldownMinutes,
        }),
      });
      setFeedback({ type: 'ok', text: 'Global fallback link & cooldown updated.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const saveDestinationLink = async (d: Destination) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/destinations/${d.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          chat_id: d.chat_id,
          title: d.title,
          type: d.type,
          is_active: d.is_active,
          posting_interval_minutes: d.posting_interval_minutes,
          delete_after_minutes: d.delete_after_minutes,
          access_url: (draftUrls[d.id] || '').trim(),
          verify_membership: d.verify_membership,
        }),
      });
      setFeedback({ type: 'ok', text: `Access link updated for ${d.title}.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Update failed' });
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
        onSubmit={saveGlobal}
        className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-4 max-w-3xl"
      >
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4 text-sky-400" />
          <h2 className="text-base font-semibold text-white">Global Fallback Access URL & Cooldown</h2>
        </div>
        <p className="text-xs text-slate-400">
          When a verified visitor unlocks access and no URL is configured anywhere, the Mini App
          displays the Bengali unavailable notice with a server-enforced retry cooldown.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-400 mb-1.5">Global Fallback Invite URL</label>
            <input
              type="url"
              value={globalUrl}
              onChange={(e) => setGlobalUrl(e.target.value)}
              placeholder="https://t.me/+PrivateInviteHash"
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Retry Cooldown (minutes)</label>
            <input
              type="number"
              min={1}
              value={cooldownMinutes}
              onChange={(e) => setCooldownMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="electric-cta px-4 py-2 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Global Settings</span>
          </button>
        </div>
      </form>

      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80">
          <h3 className="text-base font-semibold text-white">Per-Destination Private Invite Links</h3>
        </div>
        {destinations.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No destinations configured yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/60">
            {destinations.map((d) => (
              <div key={d.id} className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="sm:w-64 shrink-0">
                  <div className="text-sm font-medium text-white">{d.title}</div>
                  <div className="text-xs text-slate-400 font-mono-tabular">{d.chat_id}</div>
                </div>
                <input
                  type="url"
                  value={draftUrls[d.id] || ''}
                  onChange={(e) => setDraftUrls({ ...draftUrls, [d.id]: e.target.value })}
                  placeholder="https://t.me/+DestinationInviteLink"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                />
                <button
                  onClick={() => void saveDestinationLink(d)}
                  className="px-4 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Update Link
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
