import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { safeParseJsonBody } from './_lib/http.js';

/**
 * Admin password check (server-side). The password is NOT in the website code;
 * it lives only in the environment variable ADMIN_PASSWORD.
 */
const attempts = new Map<string, number[]>();
const EPHEMERAL_SIGNING_KEY = randomBytes(32).toString('hex');

function getSigningKey(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_PASSWORD ||
    EPHEMERAL_SIGNING_KEY
  );
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export interface AdminTokenClaims {
  exp: number;
  role: string;
  email?: string;
}

const ADMIN_ROLE_PERMISSION_MAP: Record<string, ReadonlyArray<string>> = {
  'Super Admin': ['*'],
  'Security Admin': ['security.view', 'security.manage', 'admins.view', 'sessions.view', 'sessions.revoke', 'audit.view', 'audit.export', 'users.view', 'users.suspend', 'reports.view', 'settings.view', 'analytics.view'],
  'Marketplace Admin': ['ads.view', 'ads.create', 'ads.edit', 'ads.approve', 'ads.reject', 'ads.delete', 'categories.view', 'reports.view', 'analytics.view'],
  'Payment Admin': ['payments.view', 'payments.verify', 'payments.approve', 'payments.reject', 'billing.view', 'billing.edit', 'orders.view', 'audit.view'],
  'User Admin': ['users.view', 'users.edit', 'users.suspend', 'reports.view', 'reports.resolve', 'audit.view'],
  'Order Admin': ['orders.view', 'orders.edit', 'orders.status', 'payments.view', 'billing.view'],
  'Content/Category Admin': ['categories.view', 'categories.create', 'categories.edit', 'categories.delete', 'ads.view'],
  'Support Admin': ['reports.view', 'reports.resolve', 'users.view', 'ads.view'],
  'Analyst / Read Only': ['analytics.view', 'reports.view', 'ads.view', 'users.view', 'payments.view', 'orders.view', 'audit.view'],
};

export function signAdminToken(
  ttlMs = 8 * 60 * 60 * 1000,
  claims?: { role?: string; email?: string }
): string {
  const exp = Date.now() + ttlMs;
  const role = String(claims?.role || 'Super Admin').trim();
  const email = claims?.email ? String(claims.email).trim().toLowerCase() : undefined;
  const encoded = Buffer.from(JSON.stringify({ exp, role, ...(email ? { email } : {}) }), 'utf8').toString('base64url');
  const payload = `admin2.${encoded}`;
  const sig = createHmac('sha256', getSigningKey()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function parseAdminTokenClaims(token?: string | null): AdminTokenClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;

  // Current role-scoped format: admin2.<base64url>.<hmac>
  if (parts[0] === 'admin2') {
    const payload = `${parts[0]}.${parts[1]}`;
    const expectedSig = createHmac('sha256', getSigningKey()).update(payload).digest('hex');
    if (!safeCompareStrings(parts[2], expectedSig)) return null;
    try {
      const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      const exp = Number(parsed?.exp);
      if (!Number.isFinite(exp) || Date.now() > exp) return null;
      const role = typeof parsed?.role === 'string' && parsed.role.trim() ? parsed.role.trim() : '';
      if (!role || !(role in ADMIN_ROLE_PERMISSION_MAP)) return null;
      return {
        exp,
        role,
        ...(typeof parsed?.email === 'string' && parsed.email ? { email: parsed.email } : {}),
      };
    } catch {
      return null;
    }
  }

  // Backward-compatible legacy token issued only after ADMIN_PASSWORD verification
  if (parts[0] === 'admin') {
    const exp = Number(parts[1]);
    if (!Number.isFinite(exp) || Date.now() > exp) return null;
    const payload = `${parts[0]}.${parts[1]}`;
    const expectedSig = createHmac('sha256', getSigningKey()).update(payload).digest('hex');
    if (!safeCompareStrings(parts[2], expectedSig)) return null;
    return { exp, role: 'Super Admin' };
  }

  return null;
}

export function verifyAdminToken(token?: string | null): boolean {
  return parseAdminTokenClaims(token) !== null;
}

export function getAdminRequestClaims(req: any): AdminTokenClaims | null {
  const authHeader = String(req?.headers?.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    const claims = parseAdminTokenClaims(token);
    if (claims) return claims;
  }

  const expected = String(process.env.ADMIN_PASSWORD || '').trim();
  if (expected) {
    const headerPass = String(
      req?.headers?.['x-admin-password'] || req?.headers?.['x-admin-secret'] || ''
    ).trim();
    if (safeCompareStrings(headerPass, expected)) {
      return { exp: Date.now() + 60_000, role: 'Super Admin' };
    }
  }

  return null;
}

export function verifyAdminRequest(req: any): boolean {
  return getAdminRequestClaims(req) !== null;
}

export function verifySuperAdminRequest(req: any): boolean {
  const claims = getAdminRequestClaims(req);
  return claims?.role === 'Super Admin';
}

export function verifyAdminPermission(req: any, permission: string): boolean {
  const claims = getAdminRequestClaims(req);
  if (!claims) return false;
  if (claims.role === 'Super Admin') return true;
  const perms = ADMIN_ROLE_PERMISSION_MAP[claims.role];
  if (!perms) return false;
  return perms.includes('*') || perms.includes(permission);
}

const RBAC_ROLES = [
  'Super Admin',
  'Security Admin',
  'Marketplace Admin',
  'Payment Admin',
  'User Admin',
  'Order Admin',
  'Content/Category Admin',
  'Support Admin',
  'Analyst / Read Only',
];

let cachedAdminActiveSession: any = null;
let cachedSecurityEvents: any[] = [];
let cachedAdminLogs: any[] = [];

export default function handler(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const routeHint = String(Array.isArray(req?.query?.__route) ? req.query.__route[0] : (req?.query?.__route || '')).toLowerCase();
  const reqPath = String(req?.url || '').split('?')[0].toLowerCase();

  try {
    if (routeHint === 'session' || reqPath.endsWith('/admin/session')) {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({ success: false, message: 'Admin authorization required' });
      }
      if (req.method === 'GET') {
        return res.status(200).json({
          success: true,
          data: cachedAdminActiveSession,
          message: 'Active admin session retrieved',
        });
      }
      if (req.method === 'POST') {
        const { sessionToken, userEmail, deviceName, ip } = safeParseJsonBody(req);
        if (!sessionToken) {
          return res.status(400).json({ success: false, message: 'sessionToken is required' });
        }
        const rawIp = ip || req.headers['x-forwarded-for'] || '103.110.22.4';
        const ua = String(req.headers['user-agent'] || 'Web Browser');
        cachedAdminActiveSession = {
          sessionToken,
          userEmail: userEmail || 'official.marketbd@gmail.com',
          deviceName: deviceName || (ua.includes('Mobile') ? 'Android / Mobile Device' : 'Desktop / PC Browser'),
          ip: Array.isArray(rawIp) ? rawIp[0] : String(rawIp),
          loginTime: new Date().toISOString(),
        };
        return res.status(200).json({
          success: true,
          message: 'Super Admin single-device session registered successfully',
          data: cachedAdminActiveSession,
        });
      }
      if (req.method === 'DELETE') {
        cachedAdminActiveSession = null;
        return res.status(200).json({ success: true, message: 'Admin session cleared' });
      }
      return res.status(405).json({ success: false, message: 'Method not allowed' });
    }

    if (routeHint === 'roles' || reqPath.endsWith('/admin/roles')) {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({ success: false, message: 'Admin authorization required' });
      }
      return res.status(200).json({ success: true, roles: RBAC_ROLES });
    }

    if (routeHint === 'security-events' || reqPath.endsWith('/admin/security/events')) {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({ success: false, message: 'Admin authorization required' });
      }
      if (!verifyAdminPermission(req, 'security.view') && !verifyAdminPermission(req, 'audit.view')) {
        return res.status(403).json({ success: false, message: 'Insufficient role permission for security events' });
      }
      if (req.method === 'GET') {
        return res.status(200).json({ success: true, data: cachedSecurityEvents });
      }
      if (req.method === 'POST') {
        if (!verifySuperAdminRequest(req) && !verifyAdminPermission(req, 'security.manage')) {
          return res.status(403).json({ success: false, message: 'Super Admin or Security Admin permission required' });
        }
        const newEvent = safeParseJsonBody(req);
        cachedSecurityEvents = [
          {
            id: 'sec-ev-' + Date.now(),
            timestamp: new Date().toISOString(),
            ...newEvent,
          },
          ...cachedSecurityEvents,
        ].slice(0, 200);
        return res.status(200).json({ success: true, message: 'Security event recorded' });
      }
      return res.status(405).json({ success: false, message: 'Method not allowed' });
    }

    if (routeHint === 'logs' || reqPath.endsWith('/admin/logs')) {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({ success: false, message: 'Admin authorization required' });
      }
      if (!verifyAdminPermission(req, 'audit.view')) {
        return res.status(403).json({ success: false, message: 'Audit view permission required' });
      }
      if (req.method === 'GET') {
        return res.status(200).json({ success: true, data: cachedAdminLogs });
      }
      if (req.method === 'POST') {
        const entry = safeParseJsonBody(req);
        cachedAdminLogs = [
          { id: 'log-' + Date.now(), createdAt: new Date().toISOString(), ...entry },
          ...cachedAdminLogs,
        ].slice(0, 200);
        return res.status(200).json({ success: true, data: cachedAdminLogs[0] });
      }
      return res.status(405).json({ success: false, message: 'Method not allowed' });
    }

    if (routeHint === 'verify-sensitive' || reqPath.endsWith('/admin/verify-sensitive')) {
      const body = safeParseJsonBody(req);
      const cleanPin = String(body?.pin || '').trim();
      const expected = String(process.env.ADMIN_PASSWORD || '').trim();
      const isValid =
        verifySuperAdminRequest(req) || (Boolean(expected) && safeCompareStrings(cleanPin, expected));
      if (!isValid) {
        return res.status(403).json({ success: false, message: 'Invalid 2FA / Security PIN' });
      }
      return res.status(200).json({ success: true, message: 'Action verified and authorized' });
    }

    if (routeHint === 'unlock-lockdown' || reqPath.endsWith('/admin/unlock-lockdown')) {
      const body = safeParseJsonBody(req);
      const enteredPin = String(body?.pin || '').trim();
      const configuredPins = [process.env.MASTER_UNLOCK_PIN, process.env.ADMIN_PASSWORD]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      const isAuthorized =
        verifySuperAdminRequest(req) ||
        (enteredPin.length > 0 && configuredPins.some((exp) => safeCompareStrings(enteredPin, exp)));
      if (!isAuthorized) {
        return res.status(401).json({ success: false, message: 'Invalid Master Unlock PIN' });
      }
      return res.status(200).json({
        success: true,
        data: {
          isMasterLockdown: false,
          updatedAt: new Date().toISOString(),
        },
      });
    }

    if (req.method === 'GET') {
      const configured = Boolean(process.env.ADMIN_PASSWORD);
      const claims = getAdminRequestClaims(req);
      return res.status(200).json({
        ok: true,
        configured,
        canClaim: !configured,
        authenticated: Boolean(claims),
        role: claims?.role || null,
        isSuperAdmin: claims?.role === 'Super Admin',
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ ok: false });

    const expected = String(process.env.ADMIN_PASSWORD || '').trim();
    if (!expected) return res.status(422).json({ ok: false, code: 'NOT_CONFIGURED' });

    const ip =
      String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
      String(req.socket?.remoteAddress || '').trim() ||
      'unknown';
    const now = Date.now();
    const recent = (attempts.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
    if (recent.length >= 8) {
      return res.status(429).json({
        ok: false,
        code: 'TOO_MANY',
        retryAfterSeconds: Math.max(1, Math.ceil((10 * 60 * 1000 - (now - recent[0])) / 1000)),
      });
    }

    const body = safeParseJsonBody(req);
    const submittedPassword = typeof body.password === 'string' ? body.password.trim() : '';
    const ok = submittedPassword.length > 0 && safeCompareStrings(submittedPassword, expected);
    if (!ok) {
      recent.push(now);
      attempts.set(ip, recent);
      return res.status(401).json({ ok: false, code: 'INVALID_CREDENTIALS' });
    }
    attempts.delete(ip);
    const requestedEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
    return res.status(200).json({
      ok: true,
      token: signAdminToken(8 * 60 * 60 * 1000, { role: 'Super Admin', email: requestedEmail }),
      role: 'Super Admin',
      isSuperAdmin: true,
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Admin auth server error' });
  }
}
