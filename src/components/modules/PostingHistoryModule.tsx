import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '../../api';
import type { PostingHistoryItem } from '../../types';

export const PostingHistoryModule: React.FC = () => {
  const [rows, setRows] = useState<PostingHistoryItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadHistory = async (status = statusFilter) => {
    setLoading(true);
    try {
      const qs = status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
      const res = await apiFetch<PostingHistoryItem[]>(`/api/history${qs}`);
      setRows(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory(statusFilter);
  }, [statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Posting & Auto-Deletion History</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Complete audit record of every published message, scheduled deletion, and deletion timestamp.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#0B1120] rounded-lg border border-slate-800">
            {['all', 'published', 'deleted', 'failed'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                  statusFilter === st ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <button
            onClick={() => void loadHistory(statusFilter)}
            className="p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-[#0B1120] border border-slate-800/80 overflow-hidden">
        {loading && rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading history...</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No posting or deletion history recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-6 font-medium">Destination</th>
                  <th className="py-3 px-4 font-medium">Template</th>
                  <th className="py-3 px-4 font-medium">Telegram Msg ID</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Published</th>
                  <th className="py-3 px-6 font-medium text-right">Deleted / Scheduled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {rows.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-900/50">
                    <td className="py-3 px-6 text-xs text-white font-medium">
                      {h.destination_title || `Dest #${h.destination_id}`}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300">{h.template_name || '-'}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-300">
                      {h.telegram_message_id ?? '-'}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          h.status === 'published'
                            ? 'text-sky-400'
                            : h.status === 'deleted'
                            ? 'text-slate-400'
                            : 'text-rose-400'
                        }
                      >
                        {h.status}
                      </span>
                      {h.error_message && (
                        <div className="text-[11px] text-rose-300/80 max-w-xs truncate">
                          {h.error_message}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-400">
                      {h.published_at}
                    </td>
                    <td className="py-3 px-6 font-mono-tabular text-xs text-slate-400 text-right">
                      {h.deleted_at || h.scheduled_delete_at || '-'}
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
