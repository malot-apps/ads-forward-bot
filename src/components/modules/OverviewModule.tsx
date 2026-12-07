import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  Send,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../api';
import type { DashboardModuleId, OverviewAnalytics } from '../../types';

interface OverviewModuleProps {
  onNavigate: (mod: DashboardModuleId) => void;
  onOpenMiniAppPreview: () => void;
}

export const OverviewModule: React.FC<OverviewModuleProps> = ({
  onNavigate,
  onOpenMiniAppPreview,
}) => {
  const [data, setData] = useState<OverviewAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<OverviewAnalytics>('/api/analytics/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-[#0B1120] border border-slate-800/80" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-[#0B1120] border border-slate-800/80" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 flex items-center justify-between">
        <span>{error}</span>
        <button
          onClick={() => void loadOverview()}
          className="px-4 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-white hover:bg-slate-800"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const maxDaily = Math.max(
    1,
    ...data.daily_posts.map((d) => Math.max(d.published || 0, d.deleted || 0))
  );

  const funnelStages = [
    { label: 'Total Mini App Visitors', count: data.visitors.total, pct: 100 },
    {
      label: 'Step 1/3 Verified',
      count: data.visitors.step1,
      pct: data.visitors.total ? Math.round((data.visitors.step1 / data.visitors.total) * 100) : 0,
    },
    {
      label: 'Step 2/3 Verified',
      count: data.visitors.step2,
      pct: data.visitors.total ? Math.round((data.visitors.step2 / data.visitors.total) * 100) : 0,
    },
    {
      label: 'Step 3/3 Unlocked Access',
      count: data.visitors.entitled,
      pct: data.visitors.total ? Math.round((data.visitors.entitled / data.visitors.total) * 100) : 0,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top 4 KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Groups & Channels</span>
            <Send className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-white tabular-nums">
              {data.destinations.active}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              / {data.destinations.total} total
            </span>
          </div>
          <div className="mt-3 text-xs text-slate-400 flex items-center justify-between">
            <span>{data.templates.active} active templates</span>
            <button
              onClick={() => onNavigate('destinations')}
              className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
            >
              Manage
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Queue & Auto-Posting</span>
            <Clock className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-white tabular-nums">
              {data.posts.published}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">published</span>
          </div>
          <div className="mt-3 text-xs text-slate-400 flex items-center justify-between tabular-nums">
            <span>
              {data.queue.pending} queued · {data.posts.deleted} auto-deleted
            </span>
            {data.queue.failed > 0 && (
              <span className="text-rose-400 font-medium">{data.queue.failed} failed</span>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Verified Access Entitlements</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-white tabular-nums">
              {data.visitors.entitled}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">
              / {data.visitors.total} visitors
            </span>
          </div>
          <div className="mt-3 text-xs text-slate-400 flex items-center justify-between tabular-nums">
            <span>{data.visitors.revoked} revoked</span>
            <button
              onClick={() => onNavigate('visitors')}
              className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
            >
              Inspect
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Monetag Valued Postbacks</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-white tabular-nums">
              {data.monetag.accepted_postbacks}
            </span>
            <span className="text-xs text-slate-400 tabular-nums">verified</span>
          </div>
          <div className="mt-3 text-xs text-slate-400 flex items-center justify-between tabular-nums">
            <span>{data.monetag.rejected_postbacks} rejected</span>
            <span>{data.referrals.qualified} qualified referrals</span>
          </div>
        </div>
      </div>

      {/* Middle split: 14-day Posting Throughput + 3-Step Verification Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-base font-semibold text-white">
                Posting & Auto-Deletion Throughput
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Real database records from the last 14 days
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block" />
                Published
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-600 inline-block" />
                Deleted
              </span>
              <button
                onClick={() => void loadOverview()}
                className="p-1.5 rounded-lg border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                title="Refresh metrics"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {data.daily_posts.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center text-center border border-dashed border-slate-800 rounded-xl p-6">
              <p className="text-sm text-slate-300">No posts published yet.</p>
              <p className="text-xs text-slate-500 mt-1">
                Add a destination and template, then trigger or schedule auto-posting.
              </p>
              <button
                onClick={() => onNavigate('queue')}
                className="mt-3 px-4 py-2 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 cursor-pointer"
              >
                Open Posting Queue
              </button>
            </div>
          ) : (
            <div className="h-44 flex items-end gap-2 pt-4 border-b border-slate-800/80">
              {data.daily_posts.map((d) => {
                const pubH = Math.max(6, Math.round(((d.published || 0) / maxDaily) * 140));
                const delH = Math.max(2, Math.round(((d.deleted || 0) / maxDaily) * 140));
                return (
                  <div
                    key={d.day}
                    className="flex-1 flex flex-col items-center gap-1 group"
                    title={`${d.day}: ${d.published} published, ${d.deleted} deleted`}
                  >
                    <div className="w-full flex items-end justify-center gap-1 h-36">
                      <div
                        className="w-3 rounded-t bg-sky-400/90 transition-all"
                        style={{ height: `${pubH}px` }}
                      />
                      <div
                        className="w-3 rounded-t bg-slate-600/80 transition-all"
                        style={{ height: `${delH}px` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono-tabular truncate max-w-full pb-1">
                      {d.day.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl bg-[#0B1120] border border-slate-800/80 p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-white">
                3-Step Monetag Verification Funnel
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Server-verified valued postback progression
              </p>
            </div>
            <button
              onClick={onOpenMiniAppPreview}
              className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-medium hover:bg-sky-500/25 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Preview Mini App</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-4">
            {funnelStages.map((stage) => (
              <div key={stage.label}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-300">{stage.label}</span>
                  <span className="text-slate-200 font-mono-tabular">
                    {stage.count} ({stage.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600 transition-all duration-300"
                    style={{ width: `${stage.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Audit Activity */}
      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-sky-400" />
            <h2 className="text-base font-semibold text-white">Recent System & Security Activity</h2>
          </div>
          <button
            onClick={() => onNavigate('audit_settings')}
            className="text-xs text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
          >
            View All Logs
          </button>
        </div>

        {data.recent_activity.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No audit events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-6 font-medium">Actor</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Resource</th>
                  <th className="py-3 px-4 font-medium">IP Address</th>
                  <th className="py-3 px-6 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {data.recent_activity.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-900/50 transition-colors">
                    <td className="py-3 px-6 text-slate-200 font-medium">{log.actor}</td>
                    <td className="py-3 px-4 text-sky-300 font-mono-tabular text-xs">
                      {log.action.includes('failed') || log.action.includes('rejected') ? (
                        <span className="inline-flex items-center gap-1.5 text-rose-300">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {log.action}
                        </span>
                      ) : (
                        log.action
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-400 text-xs">
                      {log.resource_type}
                      {log.resource_id ? ` #${log.resource_id}` : ''}
                    </td>
                    <td className="py-3 px-4 text-slate-400 font-mono-tabular text-xs">
                      {log.ip_address || '-'}
                    </td>
                    <td className="py-3 px-6 text-slate-400 font-mono-tabular text-xs text-right">
                      {log.created_at}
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
