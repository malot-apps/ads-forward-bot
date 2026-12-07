import type { AdminSession } from './types';

// In-memory auth session state (never stored in localStorage or sessionStorage)
let currentSession: AdminSession | null = null;

export function setInMemorySession(session: AdminSession | null): void {
  currentSession = session;
}

export function getInMemorySession(): AdminSession | null {
  return currentSession;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (currentSession?.token) {
    headers.set('Authorization', `Bearer ${currentSession.token}`);
  }
  if (
    currentSession?.csrf_token &&
    options.method &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(options.method.toUpperCase())
  ) {
    headers.set('X-CSRF-Token', currentSession.csrf_token);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    throw new Error(String(data.error || `Request failed (${res.status})`));
  }

  return data as T;
}
