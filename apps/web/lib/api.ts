// Small client for the NestJS API. The access token lives only in memory; the refresh token is an
// httpOnly cookie the browser sends to /auth/refresh by itself, so a page reload stays logged in.

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export const TOURNAMENT_SLUG = process.env.NEXT_PUBLIC_TOURNAMENT_SLUG ?? 'justice-cup-s2';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public errors: string[] = [],
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

export function setAccessToken(t: string | null) {
  accessToken = t;
}

async function readError(res: Response): Promise<ApiError> {
  let body: { message?: string | string[]; errors?: Array<string | { field?: string; message: string }> } = {};
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  const msg = Array.isArray(body.message) ? body.message.join(', ') : body.message;
  const errors = (body.errors ?? []).map((e) => (typeof e === 'string' ? e : e.field ? `${e.field}: ${e.message}` : e.message));
  if (res.status === 429) return new ApiError('Too many tries. Please wait a minute and try again.', 429);
  return new ApiError(msg || 'Something went wrong. Please try again.', res.status, errors);
}

/** Gets a new access token with the refresh cookie. Only one refresh runs at a time. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${API_URL}/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then(async (r) => {
      if (!r.ok) {
        accessToken = null;
        return false;
      }
      accessToken = (await r.json()).accessToken;
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set('content-type', 'application/json');
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers,
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refreshSession()) return api<T>(path, init, false);
  }
  if (!res.ok) throw await readError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export async function logout() {
  await fetch(`${API_URL}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => undefined);
  accessToken = null;
}

/** Reads a token from the URL fragment (#token=...) and removes it from the address bar. */
export function takeFragmentToken(): string | null {
  if (typeof window === 'undefined') return null;
  const m = window.location.hash.match(/token=([A-Za-z0-9_-]{20,200})/);
  if (m) window.history.replaceState(null, '', window.location.pathname);
  return m ? m[1] : null;
}

/** Address of an uploaded file ("/media/…" comes from the API; older ads hold a full https link). */
export const mediaSrc = (u: string | null | undefined) => (u ? (u.startsWith('/') ? API_URL + u : u) : undefined);

/** A private image (needs the login), as an address an <img> can show. Release it with URL.revokeObjectURL. */
export async function privateImage(path: string): Promise<string> {
  const get = () => fetch(`${API_URL}${path}`, { headers: accessToken ? { authorization: `Bearer ${accessToken}` } : {}, credentials: 'include' });
  let r = await get();
  if (r.status === 401 && (await refreshSession())) r = await get();
  if (!r.ok) throw await readError(r);
  return URL.createObjectURL(await r.blob());
}
