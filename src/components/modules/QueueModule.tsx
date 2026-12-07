import React, { useEffect, useState } from 'react';
import { Pause, Play, RefreshCw, RotateCcw, Send, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api';
import type { Destination, PostTemplate, QueueJob, SystemSettings } from '../../types';

export const QueueModule: React.FC = () => {
  const [jobs, setJobs] = useState<QueueJob[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [templates, setTemplates] = useState<PostTemplate[]>([]);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [selectedDestId, setSelectedDestId] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [qRes, dRes, tRes, sRes] = await Promise.all([
        apiFetch<QueueJob[]>('/api/queue'),
        apiFetch<Destination[]>('/api/destinations'),
        apiFetch<PostTemplate[]>('/api/templates'),
        apiFetch<SystemSettings>('/api/settings'),
      ]);
      setJobs(qRes);
      setDestinations(dRes);
      setTemplates(tRes);
      setSettings(sRes);
      if (!selectedDestId && dRes.length > 0) setSelectedDestId(String(dRes[0].id));
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load queue' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const toggleScheduler = async () => {
    if (!settings) return;
    setFeedback(null);
    try {
      const nextEnabled = settings.scheduler_enabled === 1 ? 0 : 1;
      const updated = await apiFetch<SystemSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ scheduler_enabled: nextEnabled }),
      });
      setSettings(updated);
      setFeedback({
        type: 'ok',
        text: nextEnabled ? 'Auto-posting scheduler resumed.' : 'Auto-posting scheduler paused.',
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to toggle scheduler' });
    }
  };

  const triggerManualPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDestId) return;
    setFeedback(null);
    try {
      await apiFetch('/api/queue/trigger', {
        method: 'POST',
        body: JSON.stringify({
          destination_id: Number(selectedDestId),
          template_id: selectedTemplateId ? Number(selectedTemplateId) : undefined,
        }),
      });
      setFeedback({ type: 'ok', text: 'Posting job queued and dispatched to persistent worker.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to trigger post' });
    }
  };

  const retryJob = async (id: number) => {
    try {
      await apiFetch(`/api/queue/${id}/retry`, { method: 'POST' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Retry failed' });
    }
  };

  const cancelJob = async (id: number) => {
    try {
      await apiFetch(`/api/queue/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Cancel failed' });
    }
  };

  const filteredJobs = jobs.filter((j) => (statusFilter === 'all' ? true : j.status === statusFilter));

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

      {/* Scheduler Control + Manual Dispatch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Persistent Auto-Posting Scheduler</h2>
              <span
                className={`text-xs font-medium ${
                  settings?.scheduler_enabled === 1 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {settings?.scheduler_enabled === 1 ? 'Running' : 'Paused'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Sequential template rotation per group/channel with database-backed locks, FloodWait
              backoff, and automatic message deletion after{' '}
              <span className="text-slate-200 font-mono-tabular">
                {settings?.global_delete_after_minutes ?? 300}m
              </span>
              .
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between gap-4">
            <div className="text-xs text-slate-400 tabular-nums">
              Default interval:{' '}
              <span className="text-slate-200 font-medium">
                {settings?.global_posting_interval_minutes ?? 60} min
              </span>
            </div>
            <button
              onClick={() => void toggleScheduler()}
              className={`px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                settings?.scheduler_enabled === 1
                  ? 'bg-amber-500/15 border border-amber-500/30 text-amber-300 hover:bg-amber-500/25'
                  : 'electric-cta text-white'
              }`}
            >
              {settings?.scheduler_enabled === 1 ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause Scheduler</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Resume Scheduler</span>
                </>
              )}
            </button>
          </div>
        </div>

        <form
          onSubmit={triggerManualPost}
          className="lg:col-span-7 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6"
        >
          <h2 className="text-base font-semibold text-white">Dispatch Immediate Post</h2>
          <p className="text-xs text-slate-400 mt-1">
            Enqueue an immediate post to any configured Group or Channel using the persistent worker.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Destination</label>
              <select
                value={selectedDestId}
                onChange={(e) => setSelectedDestId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-sky-400"
                required
              >
                <option value="">Select Group or Channel</option>
                {destinations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.chat_id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Template (Optional)</label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[#070B16] border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-sky-400"
              >
                <option value="">Next in Sequential Rotation</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={!selectedDestId || templates.length === 0}
              className="electric-cta px-4 py-2 rounded-lg text-xs font-medium text-white flex items-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enqueue & Dispatch Now</span>
            </button>
          </div>
        </form>
      </div>

      {/* Persistent Queue Table */}
      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-white">Persistent Job Queue</h2>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#070B16] rounded-lg border border-slate-800">
              {['all', 'pending', 'completed', 'failed'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer transition-colors ${
                    statusFilter === st ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <button
              onClick={() => void loadAll()}
              className="p-2 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 cursor-pointer"
              title="Refresh queue"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loading && jobs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading posting queue...</div>
        ) : filteredJobs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No queue jobs match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-6 font-medium">Job ID</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Destination</th>
                  <th className="py-3 px-4 font-medium">Template / Msg</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Attempts</th>
                  <th className="py-3 px-4 font-medium">Scheduled</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {filteredJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-900/50">
                    <td className="py-3 px-6 font-mono-tabular text-xs text-slate-300">#{job.id}</td>
                    <td className="py-3 px-4 text-xs text-slate-200 font-medium">
                      {job.job_type === 'auto_post' ? 'Auto Post' : 'Auto Delete'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300">
                      {job.destination_title || `Dest #${job.destination_id}`}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400">
                      {job.template_name || (job.telegram_message_id ? `Msg #${job.telegram_message_id}` : '-')}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          job.status === 'completed'
                            ? 'text-emerald-400'
                            : job.status === 'failed'
                            ? 'text-rose-400'
                            : job.status === 'pending'
                            ? 'text-sky-400'
                            : 'text-slate-400'
                        }
                      >
                        {job.status}
                      </span>
                      {job.last_error && (
                        <div className="text-[11px] text-rose-300/80 max-w-xs truncate" title={job.last_error}>
                          {job.last_error}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-400">
                      {job.attempts}/{job.max_attempts}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-400">
                      {job.scheduled_at}
                    </td>
                    <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                      {(job.status === 'failed' || job.status === 'cancelled') && (
                        <button
                          onClick={() => void retryJob(job.id)}
                          className="p-1.5 rounded-lg border border-slate-700 text-sky-300 hover:bg-slate-800 cursor-pointer"
                          title="Retry job"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {(job.status === 'pending' || job.status === 'failed') && (
                        <button
                          onClick={() => void cancelJob(job.id)}
                          className="p-1.5 rounded-lg border border-slate-700 text-rose-300 hover:bg-slate-800 cursor-pointer"
                          title="Cancel job"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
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
