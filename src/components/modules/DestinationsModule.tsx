import React, { useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Plus, Radio, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../api';
import type { Destination } from '../../types';

export const DestinationsModule: React.FC = () => {
  const [items, setItems] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [chatId, setChatId] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'channel' | 'group'>('channel');
  const [isActive, setIsActive] = useState(true);
  const [intervalOverride, setIntervalOverride] = useState('');
  const [deleteOverride, setDeleteOverride] = useState('');
  const [accessUrl, setAccessUrl] = useState('');
  const [verifyMembership, setVerifyMembership] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadDestinations = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<Destination[]>('/api/destinations');
      setItems(res);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load destinations' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDestinations();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setChatId('');
    setTitle('');
    setType('channel');
    setIsActive(true);
    setIntervalOverride('');
    setDeleteOverride('');
    setAccessUrl('');
    setVerifyMembership(false);
    setShowForm(false);
  };

  const startEdit = (d: Destination) => {
    setEditingId(d.id);
    setChatId(d.chat_id);
    setTitle(d.title);
    setType(d.type);
    setIsActive(d.is_active === 1);
    setIntervalOverride(d.posting_interval_minutes ? String(d.posting_interval_minutes) : '');
    setDeleteOverride(d.delete_after_minutes ? String(d.delete_after_minutes) : '');
    setAccessUrl(d.access_url || '');
    setVerifyMembership(d.verify_membership === 1);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const payload = {
      chat_id: chatId.trim(),
      title: title.trim(),
      type,
      is_active: isActive ? 1 : 0,
      posting_interval_minutes: intervalOverride ? Number(intervalOverride) : null,
      delete_after_minutes: deleteOverride ? Number(deleteOverride) : null,
      access_url: accessUrl.trim(),
      verify_membership: verifyMembership ? 1 : 0,
    };

    try {
      if (editingId) {
        await apiFetch(`/api/destinations/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: 'Destination updated.' });
      } else {
        await apiFetch('/api/destinations', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: 'Group or channel added.' });
      }
      resetForm();
      await loadDestinations();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save destination' });
    }
  };

  const handleDelete = async (id: number) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/destinations/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: 'Destination removed.' });
      await loadDestinations();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  const handleTestConnection = async (id: number) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; chat: { title?: string; type: string } }>(
        `/api/destinations/${id}/test`,
        { method: 'POST' }
      );
      setFeedback({
        type: 'ok',
        text: `Telegram verified: ${res.chat.title || 'Connected'} (${res.chat.type})`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Connection test failed' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Groups & Channels</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure target Telegram groups/channels, custom interval overrides, auto-delete timers, and invite URLs.
          </p>
        </div>
        <button
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="electric-cta px-4 py-2 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Group / Channel</span>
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

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-xl bg-[#0B1120] border border-sky-400/25 p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-semibold text-white">
              {editingId ? 'Edit Group / Channel' : 'New Group / Channel'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Telegram Chat ID</label>
              <input
                type="text"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="-1001234567890 or @channelname"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400 font-mono-tabular"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Display Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VIP Updates Channel"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value === 'group' ? 'group' : 'channel')}
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
              >
                <option value="channel">Channel</option>
                <option value="group">Group</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Posting Interval Override (minutes)
              </label>
              <input
                type="number"
                min={1}
                value={intervalOverride}
                onChange={(e) => setIntervalOverride(e.target.value)}
                placeholder="Blank = Global default (60m)"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Auto-Delete After Override (minutes)
              </label>
              <input
                type="number"
                min={0}
                value={deleteOverride}
                onChange={(e) => setDeleteOverride(e.target.value)}
                placeholder="Blank = Global default (300m / 5h)"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400 font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Private Invite / Access URL
              </label>
              <input
                type="url"
                value={accessUrl}
                onChange={(e) => setAccessUrl(e.target.value)}
                placeholder="https://t.me/+InviteHash"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-sky-500"
              />
              <span>Active in Auto-Posting Schedule</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={verifyMembership}
                onChange={(e) => setVerifyMembership(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-sky-500"
              />
              <span>Verify Chat Membership via Bot API</span>
            </label>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="electric-cta px-5 py-2 rounded-lg text-xs font-medium text-white cursor-pointer"
            >
              {editingId ? 'Save Changes' : 'Create Destination'}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading destinations...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-300">No Telegram Groups or Channels added yet.</p>
            <p className="text-xs text-slate-500 mt-1">
              Add your first destination to enable sequential auto-posting and Main Post management.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-6 font-medium">Title</th>
                  <th className="py-3 px-4 font-medium">Chat ID</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Interval / Delete</th>
                  <th className="py-3 px-4 font-medium">Access Link</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {items.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-900/50">
                    <td className="py-3.5 px-6 font-medium text-white">{d.title}</td>
                    <td className="py-3.5 px-4 font-mono-tabular text-xs text-slate-300">{d.chat_id}</td>
                    <td className="py-3.5 px-4 text-xs text-slate-400 capitalize">{d.type}</td>
                    <td className="py-3.5 px-4 font-mono-tabular text-xs text-slate-300">
                      {d.posting_interval_minutes ? `${d.posting_interval_minutes}m` : 'Global'} ·{' '}
                      {d.delete_after_minutes !== null ? `${d.delete_after_minutes}m` : 'Global'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400 max-w-[180px] truncate">
                      {d.access_url || <span className="text-amber-400">Not set</span>}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {d.is_active === 1 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Active
                        </span>
                      ) : (
                        <span className="text-slate-500">Paused</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => void handleTestConnection(d.id)}
                        className="p-1.5 rounded-lg border border-slate-700 text-sky-300 hover:bg-slate-800 cursor-pointer"
                        title="Test Telegram API connection"
                      >
                        <Radio className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => startEdit(d)}
                        className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                        title="Edit"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => void handleDelete(d.id)}
                        className="p-1.5 rounded-lg border border-slate-700 text-rose-300 hover:bg-slate-800 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
