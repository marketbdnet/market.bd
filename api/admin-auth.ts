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

export function signAdminToken(ttlMs = 8 * 60 * 60 * 1000): string {
  const exp = Date.now() + ttlMs;
  const payload = `admin.${exp}`;
  const sig = createHmac('sha256', getSigningKey()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token?: string | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'admin') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const expectedSig = createHmac('sha256', getSigningKey()).update(payload).digest('hex');
  return safeCompareStrings(parts[2], expectedSig);
}

export function verifyAdminRequest(req: any): boolean {
  const authHeader = String(req?.headers?.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (verifyAdminToken(token)) return true;
  }

  const expected = process.env.ADMIN_PASSWORD;
  if (expected) {
    const headerPass = String(
      req?.headers?.['x-admin-password'] || req?.headers?.['x-admin-secret'] || ''
    ).trim();
    if (safeCompareStrings(headerPass, expected)) return true;
  }

  return false;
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
      if (req.method === 'GET') {
        return res.status(200).json({ success: true, data: cachedSecurityEvents });
      }
      if (req.method === 'POST') {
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
        verifyAdminRequest(req) || (Boolean(expected) && safeCompareStrings(cleanPin, expected));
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
        verifyAdminRequest(req) ||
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
      return res.status(200).json({
        ok: true,
        configured,
        canClaim: !configured,
        authenticated: verifyAdminRequest(req)
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ ok: false });

    const expected = process.env.ADMIN_PASSWORD;
    if (!expected) return res.status(422).json({ ok: false, code: 'NOT_CONFIGURED' });

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
    const now = Date.now();
    const recent = (attempts.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
    if (recent.length >= 8) return res.status(429).json({ ok: false, code: 'TOO_MANY' });
    recent.push(now);
    attempts.set(ip, recent);

    const body = safeParseJsonBody(req);
    const ok = safeCompareStrings(String(body.password || ''), expected);
    if (!ok) {
      return res.status(401).json({ ok: false });
    }
    return res.status(200).json({ ok: true, token: signAdminToken() });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Admin auth server error' });
  }
}
