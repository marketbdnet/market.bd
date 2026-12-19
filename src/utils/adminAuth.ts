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

async function postAdminAuthWithWarmupRetry(payload: Record<string, unknown>): Promise<any> {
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
        return { ok: r.ok, data };
      } catch {
        const isWarmup = /starting server|<!doctype|<html/i.test(raw) || [502, 503, 504].includes(r.status);
        if (isWarmup && attempt < delays.length) {
          await new Promise(resolve => setTimeout(resolve, delays[attempt]));
          continue;
        }
        return { ok: false, data: {} };
      }
    }
    const fallbackData = typeof r.json === 'function' ? await r.json().catch(() => ({})) : {};
    if (!r.ok && [502, 503, 504].includes(r.status) && attempt < delays.length) {
      await new Promise(resolve => setTimeout(resolve, delays[attempt]));
      continue;
    }
    return { ok: r.ok, data: fallbackData };
  }
  return { ok: false, data: {} };
}

export async function verifyAdminPassword(password: string, email?: string): Promise<boolean> {
  try {
    const { ok, data } = await postAdminAuthWithWarmupRetry({
      password,
      ...(email ? { email } : {}),
    });
    if (ok && data.ok === true) {
      if (typeof data.token === 'string' && data.token) {
        inMemoryAdminToken = data.token;
        inMemoryAdminRole = typeof data.role === 'string' ? data.role : 'Super Admin';
        notifyAdminSessionUnlocked();
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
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
