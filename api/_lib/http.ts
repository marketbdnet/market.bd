/**
 * Shared safe HTTP & JSON helpers for Vercel Serverless Functions and Express APIs.
 * Prevents unhandled JSON.parse crashes and slow upstream fetches from triggering FUNCTION_INVOCATION_FAILED.
 */

export function safeParseJsonBody<T = Record<string, any>>(req: any): T {
  const raw = req?.body;
  if (raw === undefined || raw === null || raw === '') {
    return {} as T;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {} as T;
    try {
      const parsed = JSON.parse(trimmed);
      return (parsed && typeof parsed === 'object' ? parsed : {}) as T;
    } catch {
      return {} as T;
    }
  }
  if (Buffer.isBuffer(raw)) {
    const str = raw.toString('utf8').trim();
    if (!str) return {} as T;
    try {
      const parsed = JSON.parse(str);
      return (parsed && typeof parsed === 'object' ? parsed : {}) as T;
    } catch {
      return {} as T;
    }
  }
  if (typeof raw === 'object') {
    return raw as T;
  }
  return {} as T;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 6000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(200, timeoutMs));
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function getEnvTrimmed(...names: string[]): string {
  for (const name of names) {
    const val = process.env[name];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

export function normalizeEmailAddress(raw?: string | null): string | null {
  const email = String(raw || '').trim().toLowerCase();
  if (!email) return null;
  // Ignore synthetic placeholder emails generated for phone-only accounts unless valid domain
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return email;
  }
  return null;
}

export function isSyntheticPlaceholderEmail(email?: string | null): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return true;
  return /^(?:88)?01\d{9}@marketbd\.net$/.test(normalized);
}
