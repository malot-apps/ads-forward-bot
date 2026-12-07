import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../../api';
import type { AdSessionRecord, PostbackEventRecord } from '../../types';

export const AdHistoryModule: React.FC = () => {
  const [tab, setTab] = useState<'sessions' | 'postbacks'>('sessions');
  const [sessions, setSessions] = useState<AdSessionRecord[]>([]);
  const [postbacks, setPostbacks] = useState<PostbackEventRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sRes, pRes] = await Promise.all([
        apiFetch<AdSessionRecord[]>('/api/ad-sessions'),
        apiFetch<PostbackEventRecord[]>('/api/postbacks'),
      ]);
      setSessions(sRes);
      setPostbacks(pRes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Ad Verification & Reward History</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Track every generated ymid session, 3-step reward state, and server-side Monetag postback validations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#0B1120] rounded-lg border border-slate-800">
            <button
              onClick={() => setTab('sessions')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                tab === 'sessions' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              Ad Sessions ({sessions.length})
            </button>
            <button
              onClick={() => setTab('postbacks')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                tab === 'postbacks' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              Postback Events ({postbacks.length})
            </button>
          </div>
          <button
            onClick={() => void loadData()}
            className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        {loading && sessions.length === 0 && postbacks.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading verification logs...</div>
        ) : tab === 'sessions' ? (
          sessions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No ad verification sessions created yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                    <th className="py-3 px-6 font-medium">ymid</th>
                    <th className="py-3 px-4 font-medium">Visitor</th>
                    <th className="py-3 px-4 font-medium">Step</th>
                    <th className="py-3 px-4 font-medium">Zone</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-6 font-medium text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-sm">
                  {sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-6 font-mono-tabular text-xs text-sky-300 select-all">
                        {s.ymid}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-200">
                        {s.first_name || 'Visitor'} ({s.telegram_user_id})
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-300">
                        Step {s.step_number}/3
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-400">
                        {s.zone_id || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {s.status === 'postback_verified' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" /> postback_verified
                          </span>
                        ) : (
                          <span className="text-slate-300">{s.status}</span>
                        )}
                      </td>
                      <td className="py-3 px-6 font-mono-tabular text-xs text-slate-400 text-right">
                        {s.created_at}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : postbacks.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No postback callbacks received yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-6 font-medium">ymid</th>
                  <th className="py-3 px-4 font-medium">Reward Type</th>
                  <th className="py-3 px-4 font-medium">Result</th>
                  <th className="py-3 px-4 font-medium">Price</th>
                  <th className="py-3 px-4 font-medium">Source IP</th>
                  <th className="py-3 px-6 font-medium text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {postbacks.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-900/50">
                    <td className="py-3 px-6 font-mono-tabular text-xs text-slate-200">{p.ymid || '-'}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-300">
                      {p.reward_event_type || p.event_type}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {p.accepted === 1 ? (
                        <span className="text-emerald-400">Accepted</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-400">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {p.rejection_reason || 'Rejected'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-300">
                      {p.estimated_price || '-'}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-400">{p.source_ip}</td>
                    <td className="py-3 px-6 font-mono-tabular text-xs text-slate-400 text-right">
                      {p.created_at}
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
