/**
 * Checks the admin password on the server (/api/admin-auth).
 * The real password is stored only on the server (ADMIN_PASSWORD or scrypt-claimed preview hash),
 * never in the website code, and the signed session token stays strictly in JS memory.
 */
let inMemoryAdminToken: string | null = null;
let inMemoryAdminRole: string | null = null;

export function getAdminAuthToken(): string | null {
  return inMemoryAdminToken;
}

export function getAdminAuthRole(): string | null {
  return inMemoryAdminRole;
}

export function clearAdminAuthToken(): void {
  inMemoryAdminToken = null;
  inMemoryAdminRole = null;
}

export async function getAdminAuthStatus(): Promise<{
  configured: boolean;
  canClaim: boolean;
  authenticated: boolean;
  role: string | null;
  isSuperAdmin: boolean;
}> {
  try {
    const r = await fetch('/api/admin-auth', {
      method: 'GET',
      headers: inMemoryAdminToken ? { Authorization: `Bearer ${inMemoryAdminToken}` } : undefined
    });
    const data = await r.json().catch(() => ({}));
    if (data.authenticated && typeof data.role === 'string') {
      inMemoryAdminRole = data.role;
    } else if (!data.authenticated) {
      inMemoryAdminRole = null;
    }
    return {
      configured: Boolean(data.configured),
      canClaim: Boolean(data.canClaim),
      authenticated: Boolean(data.authenticated),
      role: typeof data.role === 'string' ? data.role : null,
      isSuperAdmin: Boolean(data.isSuperAdmin),
    };
  } catch {
    return { configured: true, canClaim: false, authenticated: false, role: null, isSuperAdmin: false };
  }
}

function notifyAdminSessionUnlocked(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('marketbd:admin_session_unlocked'));
  }
}

export type AdminVerifyErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'TOO_MANY'
  | 'NOT_CONFIGURED'
  | 'NETWORK_ERROR'
  | 'SERVER_ERROR';

export interface AdminVerifyResult {
  ok: boolean;
  code?: AdminVerifyErrorCode;
  retryAfterSeconds?: number;
}

async function postAdminAuthWithWarmupRetry(
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: any }> {
  const delays = [800, 1400];
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const r = await fetch('/api/admin-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const raw = typeof r.text === 'function' ? await r.text().catch(() => '') : '';
    if (raw) {
      try {
        const data = JSON.parse(raw);
        return { ok: r.ok, status: r.status, data };
      } catch {
        const isWarmup = /starting server|<!doctype|<html/i.test(raw) || [502, 503, 504].includes(r.status);
        if (isWarmup && attempt < delays.length) {
          await new Promise(resolve => setTimeout(resolve, delays[attempt]));
          continue;
        }
        return { ok: false, status: r.status, data: {} };
      }
    }
    const fallbackData = typeof r.json === 'function' ? await r.json().catch(() => ({})) : {};
    if (!r.ok && [502, 503, 504].includes(r.status) && attempt < delays.length) {
      await new Promise(resolve => setTimeout(resolve, delays[attempt]));
      continue;
    }
    return { ok: r.ok, status: r.status, data: fallbackData };
  }
  return { ok: false, status: 0, data: {} };
}

export async function verifyAdminPasswordDetailed(
  password: string,
  email?: string
): Promise<AdminVerifyResult> {
  try {
    const { ok, status, data } = await postAdminAuthWithWarmupRetry({
      password: String(password || '').trim(),
      ...(email ? { email } : {}),
    });
    if (ok && data.ok === true) {
      if (typeof data.token === 'string' && data.token) {
        inMemoryAdminToken = data.token;
        inMemoryAdminRole = typeof data.role === 'string' ? data.role : 'Super Admin';
        notifyAdminSessionUnlocked();
      }
      return { ok: true };
    }
    if (status === 429 || data.code === 'TOO_MANY') {
      return {
        ok: false,
        code: 'TOO_MANY',
        retryAfterSeconds: typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined,
      };
    }
    if (status === 422 || data.code === 'NOT_CONFIGURED') {
      return { ok: false, code: 'NOT_CONFIGURED' };
    }
    if (status === 401 || data.code === 'INVALID_CREDENTIALS') {
      return { ok: false, code: 'INVALID_CREDENTIALS' };
    }
    return { ok: false, code: status >= 500 || status === 0 ? 'SERVER_ERROR' : 'INVALID_CREDENTIALS' };
  } catch {
    return { ok: false, code: 'NETWORK_ERROR' };
  }
}

export async function verifyAdminPassword(password: string, email?: string): Promise<boolean> {
  const result = await verifyAdminPasswordDetailed(password, email);
  return result.ok;
}

export async function claimAdminPassword(password: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  try {
    const { ok, data } = await postAdminAuthWithWarmupRetry({ action: 'claim', password });
    if (ok && data.ok === true) {
      if (typeof data.token === 'string' && data.token) {
        inMemoryAdminToken = data.token;
        inMemoryAdminRole = typeof data.role === 'string' ? data.role : 'Super Admin';
        notifyAdminSessionUnlocked();
      }
      return { ok: true };
    }
    return { ok: false, error: data.message || 'Unable to set admin passcode.' };
  } catch {
    return { ok: false, error: 'Network error while claiming admin passcode.' };
  }
}
