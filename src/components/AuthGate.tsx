import React, { useState } from 'react';
import { ShieldCheck, Lock, ArrowRight, AlertCircle } from 'lucide-react';
import { apiFetch, setInMemorySession } from '../api';
import type { AdminSession, AuthStatus } from '../types';

interface AuthGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (session: AdminSession) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ authStatus, onAuthenticated }) => {
  const [username, setUsername] = useState(authStatus.username_hint || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isSetup = authStatus.needs_setup;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Username and password are required.');
      return;
    }
    if (isSetup && password.length < 8) {
      setError('Owner password must be at least 8 characters.');
      return;
    }
    if (isSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const session = await apiFetch<AdminSession>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      setInMemorySession(session);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex items-center justify-center p-6 relative overflow-hidden">
      {/* Subtle electric blue radial aura */}
      <div
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[720px] h-[420px] rounded-full opacity-25 blur-[120px]"
        style={{ background: 'radial-gradient(circle, #0ea5e9 0%, #1d4ed8 45%, transparent 75%)' }}
      />

      <div className="w-full max-w-md relative z-10">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-sky-500/10 border border-sky-400/25 text-sky-400 mb-4 neon-border-glow">
            {isSetup ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            TelePulse Admin Console
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            {isSetup
              ? 'First-run setup: claim the single owner administrator account.'
              : 'Private owner authentication required to access automation controls.'}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="neon-glass rounded-2xl p-6 sm:p-8 space-y-5 shadow-2xl"
        >
          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Owner Username
            </label>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="owner"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400/40 transition-colors"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Password
            </label>
            <input
              type="password"
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSetup ? 'Minimum 8 characters' : 'Enter owner password'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400/40 transition-colors"
              required
            />
          </div>

          {isSetup && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Confirm Password
              </label>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter owner password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#070B16] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400/40 transition-colors"
                required
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full electric-cta text-white font-medium text-sm py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
          >
            <span>{submitting ? 'Authenticating...' : isSetup ? 'Claim Owner Account' : 'Sign In to Dashboard'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-400 flex items-center justify-between">
            <span>Single-Owner Security</span>
            <span className="text-slate-500">Rate Limited · CSRF Protected</span>
          </div>
        </form>
      </div>
    </div>
  );
};
