import React, { useEffect, useState } from 'react';
import { Pin, PinOff, Save, Send } from 'lucide-react';
import { apiFetch } from '../../api';
import type { InlineButton, MainPostRow } from '../../types';

export const MainPostModule: React.FC = () => {
  const [rows, setRows] = useState<MainPostRow[]>([]);
  const [selectedDestId, setSelectedDestId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [accessLabel, setAccessLabel] = useState('🔓 অ্যাক্সেস আনলক করুন');
  const [extraButtons, setExtraButtons] = useState<InlineButton[][]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadMainPosts = async (preserveSelection = true) => {
    setLoading(true);
    try {
      const data = await apiFetch<MainPostRow[]>('/api/main-posts');
      setRows(data);
      if (data.length > 0) {
        const target =
          preserveSelection && selectedDestId
            ? data.find((r) => r.destination_id === selectedDestId) || data[0]
            : data[0];
        selectRow(target);
      }
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load main posts' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMainPosts(false);
  }, []);

  const selectRow = (r: MainPostRow) => {
    setSelectedDestId(r.destination_id);
    setTitle(r.title || `${r.destination_title} — অফিশিয়াল অ্যাক্সেস`);
    setBody(r.body || 'প্রাইভেট গ্রুপ বা চ্যানেলে প্রবেশ করতে নিচের অ্যাক্সেস বাটনে ক্লিক করুন।');
    setMediaType((r.media_type as 'none' | 'image' | 'video') || 'none');
    setMediaUrl(r.media_url || '');
    setAccessLabel(r.access_button_label || '🔓 অ্যাক্সেস আনলক করুন');
    try {
      const parsed = JSON.parse(r.extra_buttons_json || '[]') as InlineButton[][];
      setExtraButtons(Array.isArray(parsed) ? parsed : []);
    } catch {
      setExtraButtons([]);
    }
  };

  const currentRow = rows.find((r) => r.destination_id === selectedDestId) || null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDestId) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/main-posts/${selectedDestId}`, {
        method: 'PUT',
        body: JSON.stringify({
          title,
          body,
          media_type: mediaType,
          media_url: mediaUrl,
          access_button_label: accessLabel,
          extra_buttons_json: extraButtons,
        }),
      });
      setFeedback({ type: 'ok', text: 'Main Post configuration saved.' });
      await loadMainPosts(true);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const handlePublish = async () => {
    if (!selectedDestId) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; telegram_message_id: number }>(
        `/api/main-posts/${selectedDestId}/publish`,
        { method: 'POST' }
      );
      setFeedback({
        type: 'ok',
        text: `Main Post published to Telegram (Message ID: ${res.telegram_message_id}).`,
      });
      await loadMainPosts(true);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Publish failed' });
    }
  };

  const handlePin = async (pin: boolean) => {
    if (!selectedDestId) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/main-posts/${selectedDestId}/${pin ? 'pin' : 'unpin'}`, {
        method: 'POST',
      });
      setFeedback({ type: 'ok', text: pin ? 'Main Post pinned in Telegram.' : 'Main Post unpinned.' });
      await loadMainPosts(true);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Pin action failed' });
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

      {loading && rows.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-400">Loading destinations...</div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-10 text-center text-sm text-slate-400">
          Add at least one Group or Channel in Groups & Channels before configuring Main Posts.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Destination list */}
          <div className="lg:col-span-4 rounded-xl bg-[#0B1120] border border-slate-800/80 divide-y divide-slate-800/60 overflow-hidden">
            <div className="px-5 py-3.5 text-xs font-semibold text-slate-300">
              Select Destination
            </div>
            {rows.map((r) => (
              <button
                key={r.destination_id}
                onClick={() => selectRow(r)}
                className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                  r.destination_id === selectedDestId ? 'bg-sky-500/10' : 'hover:bg-slate-900/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-white truncate">{r.destination_title}</span>
                  {r.is_pinned === 1 && <Pin className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                </div>
                <div className="text-xs text-slate-400 mt-1 flex items-center justify-between font-mono-tabular">
                  <span>{r.chat_id}</span>
                  <span>{r.telegram_message_id ? `Msg #${r.telegram_message_id}` : 'Draft'}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Main Post Editor */}
          <form
            onSubmit={handleSave}
            className="lg:col-span-8 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Main Post — {currentRow?.destination_title}
                </h2>
                <p className="text-xs text-slate-400">
                  {currentRow?.published_at
                    ? `Last published ${currentRow.published_at}`
                    : 'Not published to Telegram yet'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePublish()}
                  className="px-3.5 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Publish</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePin(true)}
                  disabled={!currentRow?.telegram_message_id}
                  className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span>Pin</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePin(false)}
                  disabled={!currentRow?.telegram_message_id}
                  className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <PinOff className="w-3.5 h-3.5" />
                  <span>Unpin</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Main Post Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                required
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Message Body</label>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Media Type</label>
                <select
                  value={mediaType}
                  onChange={(e) => setMediaType(e.target.value as 'none' | 'image' | 'video')}
                  className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                >
                  <option value="none">None</option>
                  <option value="image">Image</option>
                  <option value="video">Video</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1.5">Media URL</label>
                <input
                  type="text"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  disabled={mediaType === 'none'}
                  placeholder="https://example.com/banner.jpg"
                  className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400 disabled:opacity-40"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Primary Visitor Access Button Label (links to Mini App ?dest={selectedDestId})
              </label>
              <input
                type="text"
                value={accessLabel}
                onChange={(e) => setAccessLabel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="electric-cta px-5 py-2.5 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Save Main Post</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
