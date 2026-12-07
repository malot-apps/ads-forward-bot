import React, { useEffect, useState } from 'react';
import { Copy, Edit3, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api';
import type { InlineButton, PostTemplate } from '../../types';

const SAMPLE_COVER_IMAGE = '/src/assets/images/template_promo_cover_1796661600015.jpg';
const QUICK_EMOJIS = ['🔥', '⚡', '🔓', '💎', '✅', '📢', '🎯', '🚀'];

export const TemplateBuilderModule: React.FC = () => {
  const [templates, setTemplates] = useState<PostTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [description, setDescription] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [emojis, setEmojis] = useState('🔥');
  const [isActive, setIsActive] = useState(true);
  const [sortOrder, setSortOrder] = useState(0);
  const [buttonRows, setButtonRows] = useState<InlineButton[][]>([
    [{ text: '🔓 অ্যাক্সেস আনলক করুন', url: 'https://t.me/' }],
  ]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<PostTemplate[]>('/api/templates');
      setTemplates(res);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load templates' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTemplates();
  }, []);

  const resetBuilder = () => {
    setEditingId(null);
    setName('');
    setTitle('');
    setCaption('');
    setDescription('');
    setMediaType('none');
    setMediaUrl('');
    setEmojis('🔥');
    setIsActive(true);
    setSortOrder(0);
    setButtonRows([[{ text: '🔓 অ্যাক্সেস আনলক করুন', url: 'https://t.me/' }]]);
  };

  const loadIntoBuilder = (t: PostTemplate) => {
    setEditingId(t.id);
    setName(t.name);
    setTitle(t.title);
    setCaption(t.caption);
    setDescription(t.description);
    setMediaType(t.media_type);
    setMediaUrl(t.media_url);
    setEmojis(t.emojis);
    setIsActive(t.is_active === 1);
    setSortOrder(t.sort_order);
    try {
      const parsed = JSON.parse(t.inline_buttons_json || '[]') as InlineButton[][];
      setButtonRows(Array.isArray(parsed) && parsed.length > 0 ? parsed : []);
    } catch {
      setButtonRows([]);
    }
  };

  const addButtonRow = () => {
    setButtonRows([...buttonRows, [{ text: 'নতুন বাটন', url: 'https://t.me/' }]]);
  };

  const addButtonToRow = (rowIdx: number) => {
    const next = [...buttonRows];
    next[rowIdx] = [...next[rowIdx], { text: 'অ্যাকশন', url: 'https://t.me/' }];
    setButtonRows(next);
  };

  const updateButton = (rowIdx: number, btnIdx: number, field: 'text' | 'url', value: string) => {
    const next = buttonRows.map((row, r) =>
      r === rowIdx ? row.map((b, c) => (c === btnIdx ? { ...b, [field]: value } : b)) : row
    );
    setButtonRows(next);
  };

  const removeButton = (rowIdx: number, btnIdx: number) => {
    const next = buttonRows
      .map((row, r) => (r === rowIdx ? row.filter((_, c) => c !== btnIdx) : row))
      .filter((row) => row.length > 0);
    setButtonRows(next);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const payload = {
      name: name.trim(),
      title: title.trim(),
      caption,
      description,
      media_type: mediaType,
      media_url: mediaUrl.trim(),
      emojis,
      inline_buttons_json: buttonRows,
      is_active: isActive ? 1 : 0,
      sort_order: sortOrder,
    };

    try {
      if (editingId) {
        await apiFetch(`/api/templates/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: 'Template updated.' });
      } else {
        await apiFetch('/api/templates', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: 'Template saved to library.' });
      }
      resetBuilder();
      await loadTemplates();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const handleDuplicate = async (id: number) => {
    try {
      await apiFetch(`/api/templates/${id}/duplicate`, { method: 'POST' });
      await loadTemplates();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Duplicate failed' });
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/templates/${id}`, { method: 'DELETE' });
      if (editingId === id) resetBuilder();
      await loadTemplates();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed' });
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

      {/* Builder + Live Telegram Preview Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="xl:col-span-7 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-base font-semibold text-white">
              {editingId ? `Editing Template #${editingId}` : 'Create Post Template'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetBuilder}
                className="text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                + New Blank Template
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Internal Template Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Daily Promo #1"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Rotation Order</label>
              <input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400 font-mono-tabular"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-400 mb-1.5">Post Headline</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="এক্সক্লুসিভ প্রিমিয়াম আপডেট"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Leading Emojis</label>
              <input
                type="text"
                value={emojis}
                onChange={(e) => setEmojis(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setEmojis((prev) => `${prev}${em}`)}
                className="px-2.5 py-1 rounded-md bg-[#070B16] border border-slate-800 hover:border-sky-400/40 text-sm cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Caption</label>
            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="চ্যানেলের মেম্বারদের জন্য নতুন কনটেন্ট যুক্ত করা হয়েছে..."
              className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Detailed Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="নিচের বাটনে ক্লিক করে ভেরিফিকেশন সম্পন্ন করুন এবং সরাসরি প্রবেশ করুন।"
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
                <option value="none">Text Only</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs text-slate-400">Media URL</label>
                <button
                  type="button"
                  onClick={() => {
                    setMediaType('image');
                    setMediaUrl(SAMPLE_COVER_IMAGE);
                  }}
                  className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                >
                  Use Studio Cover Image
                </button>
              </div>
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                disabled={mediaType === 'none'}
                placeholder="https://example.com/media.jpg"
                className="w-full px-3 py-2 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400 disabled:opacity-40"
              />
            </div>
          </div>

          {/* Multi-row Inline Button Layout Builder */}
          <div className="pt-2 border-t border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Inline URL Button Rows ({buttonRows.length})
              </label>
              <button
                type="button"
                onClick={addButtonRow}
                className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 cursor-pointer"
              >
                + Add Row
              </button>
            </div>

            {buttonRows.map((row, rowIdx) => (
              <div key={rowIdx} className="p-3 rounded-lg bg-[#070B16] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Row {rowIdx + 1}</span>
                  <button
                    type="button"
                    onClick={() => addButtonToRow(rowIdx)}
                    className="text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    + Add Column Button
                  </button>
                </div>
                {row.map((btn, btnIdx) => (
                  <div key={btnIdx} className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
                    <input
                      type="text"
                      value={btn.text}
                      onChange={(e) => updateButton(rowIdx, btnIdx, 'text', e.target.value)}
                      placeholder="Button label"
                      className="sm:col-span-4 px-2.5 py-1.5 rounded bg-[#0B1120] border border-slate-800 text-xs text-white"
                    />
                    <input
                      type="url"
                      value={btn.url || ''}
                      onChange={(e) => updateButton(rowIdx, btnIdx, 'url', e.target.value)}
                      placeholder="https://t.me/..."
                      className="sm:col-span-6 px-2.5 py-1.5 rounded bg-[#0B1120] border border-slate-800 text-xs text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => removeButton(rowIdx, btnIdx)}
                      className="sm:col-span-1 p-1.5 text-rose-400 hover:text-rose-300 flex justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-sky-500"
              />
              <span>Active in Auto-Post Rotation</span>
            </label>
            <button
              type="submit"
              className="electric-cta px-5 py-2.5 rounded-lg text-xs font-medium text-white flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{editingId ? 'Update Template' : 'Save Template'}</span>
            </button>
          </div>
        </form>

        {/* Live Telegram Message Preview */}
        <div className="xl:col-span-5 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6">
          <h3 className="text-sm font-semibold text-white mb-1">Live Telegram Preview</h3>
          <p className="text-xs text-slate-400 mb-4">
            Exact HTML formatting and inline button row layout as rendered in Telegram.
          </p>

          <div className="rounded-2xl bg-[#0E1621] border border-slate-800 p-4 space-y-3 max-w-md mx-auto">
            {mediaType === 'image' && mediaUrl && (
              <div className="rounded-xl overflow-hidden bg-slate-900 border border-slate-800">
                <img
                  src={mediaUrl}
                  alt="Template media preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-44 object-cover"
                />
              </div>
            )}
            {mediaType === 'video' && mediaUrl && (
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 text-center text-xs text-sky-300">
                Video Attachment: <span className="break-all text-slate-400">{mediaUrl}</span>
              </div>
            )}

            <div className="space-y-2.5 text-sm text-slate-100 leading-relaxed font-bengali">
              <div className="font-semibold text-white">
                {emojis ? `${emojis} ` : ''}
                {title || 'Post Headline Preview'}
              </div>
              {caption && <p className="text-slate-200 whitespace-pre-wrap">{caption}</p>}
              {description && <p className="text-slate-300 text-xs whitespace-pre-wrap">{description}</p>}
            </div>

            {buttonRows.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {buttonRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid gap-1.5"
                    style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
                  >
                    {row.map((btn, bIdx) => (
                      <div
                        key={bIdx}
                        className="px-3 py-2 rounded-lg bg-[#2B5278]/40 border border-sky-400/20 text-sky-200 text-xs font-medium text-center flex items-center justify-center gap-1.5 truncate"
                      >
                        <span className="truncate">{btn.text || 'Button'}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Saved Templates List */}
      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80">
          <h3 className="text-base font-semibold text-white">Saved Post Templates</h3>
        </div>
        {loading && templates.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading templates...</div>
        ) : templates.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No templates created yet. Use the builder above to save your first template.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-6 font-medium">Name</th>
                  <th className="py-3 px-4 font-medium">Headline</th>
                  <th className="py-3 px-4 font-medium">Media</th>
                  <th className="py-3 px-4 font-medium">Order</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {templates.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-900/50">
                    <td className="py-3 px-6 font-medium text-white">{t.name}</td>
                    <td className="py-3 px-4 text-slate-300 text-xs max-w-xs truncate">
                      {t.emojis} {t.title}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400 capitalize">{t.media_type}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-300">{t.sort_order}</td>
                    <td className="py-3 px-4 text-xs">
                      <span className={t.is_active === 1 ? 'text-emerald-400' : 'text-slate-500'}>
                        {t.is_active === 1 ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => loadIntoBuilder(t)}
                        className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                        title="Edit template"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => void handleDuplicate(t.id)}
                        className="p-1.5 rounded-lg border border-slate-700 text-sky-300 hover:bg-slate-800 cursor-pointer"
                        title="Duplicate template"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => void handleDelete(t.id)}
                        className="p-1.5 rounded-lg border border-slate-700 text-rose-300 hover:bg-slate-800 cursor-pointer"
                        title="Delete template"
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
