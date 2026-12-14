'use client';
import { useEffect, useState } from 'react';
import { api, ApiError, refreshSession } from './api';

/**
 * Loads data that needs a login. After a page reload the access token is gone, so it first
 * refreshes the session from the httpOnly cookie. `state` is 'login' when the user must log in.
 */
export function useAuthed<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'login' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) return;
    let live = true;
    (async () => {
      try {
        const d = await api<T>(path);
        if (live) {
          setData(d);
          setState('ready');
        }
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401 && !(await refreshSession())) return setState('login');
        if (e instanceof ApiError && e.status === 401) {
          try {
            const d = await api<T>(path);
            setData(d);
            return setState('ready');
          } catch {
            return setState('login');
          }
        }
        setError(e instanceof ApiError ? e.message : 'Could not load.');
        setState('error');
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, ...deps]);

  /** Load again (for example after saving). */
  const reload = () => setTick((n) => n + 1);
  return { data, state, error, setData, reload };
}
