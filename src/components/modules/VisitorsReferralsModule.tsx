import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldBan, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../api';
import type { ReferralRecord, VisitorRecord } from '../../types';

export const VisitorsReferralsModule: React.FC = () => {
  const [tab, setTab] = useState<'visitors' | 'referrals'>('visitors');
  const [visitors, setVisitors] = useState<VisitorRecord[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [vRes, rRes] = await Promise.all([
        apiFetch<VisitorRecord[]>('/api/visitors'),
        apiFetch<ReferralRecord[]>('/api/referrals'),
      ]);
      setVisitors(vRes);
      setReferrals(rRes);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to load visitors' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const grantAccess = async (userId: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/visitors/${userId}/grant`, { method: 'POST', body: '{}' });
      setFeedback({ type: 'ok', text: `Access granted for user ${userId}.` });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Grant failed' });
    }
  };

  const revokeAccess = async (userId: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/visitors/${userId}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Revoked manually by owner' }),
      });
      setFeedback({ type: 'ok', text: `Access revoked for user ${userId}.` });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Revoke failed' });
    }
  };

  const filteredVisitors = visitors.filter((v) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      v.telegram_user_id.toLowerCase().includes(q) ||
      v.username.toLowerCase().includes(q) ||
      v.first_name.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Visitors & Referral Analytics</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Inspect 3-step ad progress, manage manual entitlement grants/revocations, and track optional referrals.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#0B1120] rounded-lg border border-slate-800">
            <button
              onClick={() => setTab('visitors')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                tab === 'visitors' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              Visitors ({visitors.length})
            </button>
            <button
              onClick={() => setTab('referrals')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                tab === 'referrals' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              Referrals ({referrals.length})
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

      {tab === 'visitors' && (
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Telegram ID, username, or name..."
            className="w-full max-w-sm px-3.5 py-2 rounded-lg bg-[#0B1120] border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
          />
        </div>
      )}

      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        {loading && visitors.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading visitor records...</div>
        ) : tab === 'visitors' ? (
          filteredVisitors.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No visitor records found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                    <th className="py-3 px-6 font-medium">Telegram User</th>
                    <th className="py-3 px-4 font-medium">Progress</th>
                    <th className="py-3 px-4 font-medium">Entitlement</th>
                    <th className="py-3 px-4 font-medium">Referrals</th>
                    <th className="py-3 px-4 font-medium">Last Active</th>
                    <th className="py-3 px-6 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-sm">
                  {filteredVisitors.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-6">
                        <div className="font-medium text-white">
                          {v.first_name} {v.last_name}
                        </div>
                        <div className="text-xs text-slate-400 font-mono-tabular">
                          ID: {v.telegram_user_id} {v.username ? `· @${v.username}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-sky-300">
                        {v.steps_completed}/3
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {v.entitlement_revoked === 1 ? (
                          <span className="text-rose-400">Revoked</span>
                        ) : v.entitlement_granted === 1 ? (
                          <span className="text-emerald-400">Granted</span>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-300">
                        {v.qualified_referrals || 0} qualified
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-400">
                        {v.last_active_at}
                      </td>
                      <td className="py-3 px-6 text-right space-x-2 whitespace-nowrap">
                        {v.entitlement_granted !== 1 || v.entitlement_revoked === 1 ? (
                          <button
                            onClick={() => void grantAccess(v.telegram_user_id)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs hover:bg-emerald-500/25 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Grant</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => void revokeAccess(v.telegram_user_id)}
                            className="px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs hover:bg-rose-500/25 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ShieldBan className="w-3.5 h-3.5" />
                            <span>Revoke</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : referrals.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No referral events recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-6 font-medium">Referrer</th>
                  <th className="py-3 px-4 font-medium">Referred Visitor</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {referrals.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-900/50">
                    <td className="py-3 px-6 text-xs text-white">
                      {r.referrer_first_name || r.referrer_user_id} (
                      <span className="font-mono-tabular text-slate-400">{r.referrer_user_id}</span>)
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300">
                      {r.referred_first_name || r.referred_user_id} (
                      <span className="font-mono-tabular text-slate-400">{r.referred_user_id}</span>)
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className={r.status === 'qualified' ? 'text-emerald-400' : 'text-amber-400'}>
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 px-6 font-mono-tabular text-xs text-slate-400 text-right">
                      {r.created_at}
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
