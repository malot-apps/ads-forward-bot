import { useEffect, useState } from 'react';
import { apiFetch, setInMemorySession } from './api';
import { AuthGate } from './components/AuthGate';
import { DashboardShell } from './components/DashboardShell';
import { MiniAppView } from './components/MiniAppView';
import type { AdminSession, AuthStatus } from './types';

export default function App() {
  const isMiniAppRoute = window.location.pathname.startsWith('/miniapp');

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [viewMode, setViewMode] = useState<'admin' | 'miniapp'>(
    isMiniAppRoute ? 'miniapp' : 'admin'
  );
  const [previewToken, setPreviewToken] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(!isMiniAppRoute);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const tok = qs.get('preview_token');
    if (tok) setPreviewToken(tok);

    if (isMiniAppRoute) return;

    void (async () => {
      try {
        const status = await apiFetch<AuthStatus>('/api/auth/status');
        setAuthStatus(status);
      } catch {
        setAuthStatus({ needs_setup: false, env_configured: false });
      } finally {
        setLoading(false);
      }
    })();
  }, [isMiniAppRoute]);

  const handleOpenMiniAppPreview = async () => {
    try {
      const res = await apiFetch<{ preview_token: string }>('/api/miniapp/preview-session', {
        method: 'POST',
        body: JSON.stringify({ telegram_user_id: '900001', first_name: 'পরীক্ষামূলক ভিজিটর' }),
      });
      setPreviewToken(res.preview_token);
      setViewMode('miniapp');
    } catch {
      setViewMode('miniapp');
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore error on logout
    }
    setInMemorySession(null);
    setSession(null);
    const status = await apiFetch<AuthStatus>('/api/auth/status').catch(() => ({
      needs_setup: false,
      env_configured: false,
    }));
    setAuthStatus(status);
  };

  if (viewMode === 'miniapp') {
    return (
      <MiniAppView
        previewToken={previewToken}
        onBackToAdmin={
          session
            ? () => {
                setViewMode('admin');
              }
            : undefined
        }
      />
    );
  }

  if (loading || !authStatus) {
    return (
      <div className="min-h-screen bg-[#050811] text-slate-300 flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!session) {
    return (
      <AuthGate
        authStatus={authStatus}
        onAuthenticated={(s) => {
          setSession(s);
        }}
      />
    );
  }

  return (
    <DashboardShell
      username={session.username}
      onLogout={() => void handleLogout()}
      onOpenMiniAppPreview={() => void handleOpenMiniAppPreview()}
    />
  );
}
