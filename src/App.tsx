import { useEffect, useState } from 'react';
import { apiFetch, setInMemorySession } from './api';
import { AuthGate } from './components/AuthGate';
import { DashboardShell } from './components/DashboardShell';
import { MiniAppView } from './components/MiniAppView';
import { SetupWizard } from './components/SetupWizard';
import type { AdminSession, AuthStatus } from './types';

const FALLBACK_AUTH: AuthStatus = {
  needs_setup: false,
  setup_completed: false,
  admin_claimed: false,
  env_configured: false,
};

export default function App() {
  const isMiniAppRoute = window.location.pathname.startsWith('/miniapp');

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [session, setSession] = useState<AdminSession | null>(null);
  const [reviewSetup, setReviewSetup] = useState(false);
  const [viewMode, setViewMode] = useState<'admin' | 'miniapp'>(
    isMiniAppRoute ? 'miniapp' : 'admin'
  );
  const [previewToken, setPreviewToken] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(!isMiniAppRoute);

  const refreshAuthStatus = async () => {
    try {
      const status = await apiFetch<AuthStatus>('/api/auth/status');
      setAuthStatus(status);
    } catch {
      setAuthStatus(FALLBACK_AUTH);
    }
  };

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const tok = qs.get('preview_token');
    if (tok) setPreviewToken(tok);

    if (isMiniAppRoute) return;

    void (async () => {
      await refreshAuthStatus();
      setLoading(false);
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
    setReviewSetup(false);
    await refreshAuthStatus();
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

  // First-time launch before admin account exists: launch Bengali Setup Wizard directly at Step 1
  if (authStatus.needs_setup && !session) {
    return (
      <SetupWizard
        authStatus={authStatus}
        session={null}
        onAuthenticated={(s) => {
          setSession(s);
          setAuthStatus((prev) => (prev ? { ...prev, needs_setup: false, admin_claimed: true } : prev));
        }}
        onSetupComplete={() => {
          setAuthStatus((prev) => (prev ? { ...prev, setup_completed: true } : prev));
          setReviewSetup(false);
        }}
      />
    );
  }

  // Existing admin must sign in first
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

  // Authenticated, but setup still incomplete OR user opened Wizard from Settings
  if (!authStatus.setup_completed || reviewSetup) {
    return (
      <SetupWizard
        authStatus={authStatus}
        session={session}
        onAuthenticated={(s) => setSession(s)}
        onSetupComplete={() => {
          setAuthStatus((prev) => (prev ? { ...prev, setup_completed: true } : prev));
          setReviewSetup(false);
        }}
        onBackToDashboard={authStatus.setup_completed ? () => setReviewSetup(false) : undefined}
      />
    );
  }

  return (
    <DashboardShell
      username={session.username}
      onLogout={() => void handleLogout()}
      onOpenMiniAppPreview={() => void handleOpenMiniAppPreview()}
      onOpenSetupWizard={() => setReviewSetup(true)}
    />
  );
}

