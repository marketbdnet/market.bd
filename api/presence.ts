import type { VercelRequest, VercelResponse } from '@vercel/node';
import { safeParseJsonBody } from './_lib/http.js';
import { handleChatsRoute } from './_lib/chatsHandler.js';
import { verifyAdminRequest } from './admin-auth.js';
import {
  getTrafficSummary,
  recordAppDownload,
  recordSiteEngagement,
  recordSiteVisit,
} from './_lib/trafficStore.js';

export const PRESENCE_SESSION_TTL_MS = 120_000; // 2 minutes active session window

export interface PresenceSessionRecord {
  sessionId: string;
  userId?: string;
  role?: string;
  isCustomer: boolean;
  platform: 'web' | 'android';
  lastSeenAt: number;
}

export interface PresenceStatsSummary {
  totalOnline: number;
  customerOnlineCount: number;
  adminOnlineCount: number;
  webOnlineCount: number;
  androidOnlineCount: number;
  trackingSource: 'realtime_session_heartbeat';
  ttlSeconds: number;
  updatedAt: string;
}

const activeSessions = new Map<string, PresenceSessionRecord>();

export function pruneExpiredPresenceSessions(now = Date.now()): void {
  for (const [id, rec] of activeSessions.entries()) {
    if (!rec || now - rec.lastSeenAt > PRESENCE_SESSION_TTL_MS) {
      activeSessions.delete(id);
    }
  }
}

export function computePresenceStats(now = Date.now()): PresenceStatsSummary {
  pruneExpiredPresenceSessions(now);
  let customerOnlineCount = 0;
  let adminOnlineCount = 0;
  let webOnlineCount = 0;
  let androidOnlineCount = 0;

  for (const rec of activeSessions.values()) {
    if (rec.isCustomer) customerOnlineCount += 1;
    else adminOnlineCount += 1;
    if (rec.platform === 'android') androidOnlineCount += 1;
    else webOnlineCount += 1;
  }

  return {
    totalOnline: activeSessions.size,
    customerOnlineCount,
    adminOnlineCount,
    webOnlineCount,
    androidOnlineCount,
    trackingSource: 'realtime_session_heartbeat',
    ttlSeconds: Math.round(PRESENCE_SESSION_TTL_MS / 1000),
    updatedAt: new Date(now).toISOString(),
  };
}

export function recordPresenceHeartbeat(input: {
  sessionId: string;
  userId?: string;
  role?: string;
  isCustomer?: boolean;
  platform?: string;
  now?: number;
}): PresenceStatsSummary {
  const now = input.now ?? Date.now();
  const cleanSessionId = String(input.sessionId || '').trim().slice(0, 128);
  if (cleanSessionId) {
    const roleStr = String(input.role || 'guest').trim().toLowerCase();
    const isCustomer =
      typeof input.isCustomer === 'boolean' ? input.isCustomer : roleStr !== 'admin';
    const platform: 'web' | 'android' =
      input.platform === 'android' ? 'android' : 'web';

    activeSessions.set(cleanSessionId, {
      sessionId: cleanSessionId,
      userId: input.userId ? String(input.userId).trim().slice(0, 128) : undefined,
      role: roleStr,
      isCustomer,
      platform,
      lastSeenAt: now,
    });
  }
  return computePresenceStats(now);
}

export function removePresenceSession(sessionId: string, now = Date.now()): PresenceStatsSummary {
  const cleanSessionId = String(sessionId || '').trim().slice(0, 128);
  if (cleanSessionId) {
    activeSessions.delete(cleanSessionId);
  }
  return computePresenceStats(now);
}

export function clearAllPresenceSessionsForTest(): void {
  activeSessions.clear();
}

export async function handleTrafficRoute(req: VercelRequest | any, res: VercelResponse | any) {
  const isAdmin = verifyAdminRequest(req);

  if (req.method === 'GET') {
    const daysLimit = Math.max(1, Math.min(365, Number(req?.query?.days || 90) || 90));
    const summary = getTrafficSummary({ daysLimit });
    return res.status(200).json({
      ok: true,
      todayDateDhaka: summary.todayDateDhaka,
      today: summary.today,
      totals: summary.totals,
      dailyAnalytics: summary.dailyAnalytics,
      recentEvents: isAdmin ? summary.recentEvents : [],
      updatedAt: summary.updatedAt,
    });
  }

  if (req.method === 'POST') {
    const body = safeParseJsonBody(req);
    const action = String(body.action || 'visit').trim().toLowerCase();
    const ua = String(req?.headers?.['user-agent'] || '');

    if (action === 'download') {
      const platform: 'android' | 'ios' = body.platform === 'ios' ? 'ios' : 'android';
      const result = recordAppDownload({
        platform,
        source: String(body.source || 'website_button'),
        ua,
        dedupeKey: body.dedupeKey ? String(body.dedupeKey).slice(0, 128) : undefined,
      });
      return res.status(200).json({
        ok: true,
        counted: result.counted,
        todayDateDhaka: result.summary.todayDateDhaka,
        today: result.summary.today,
        totals: result.summary.totals,
      });
    }

    if (action === 'engagement') {
      const metric = body.metric;
      if (metric !== 'productViews' && metric !== 'phoneReveals' && metric !== 'chatsStarted') {
        return res.status(400).json({ ok: false, error: 'Invalid engagement metric' });
      }
      const summary = recordSiteEngagement({ metric });
      return res.status(200).json({
        ok: true,
        todayDateDhaka: summary.todayDateDhaka,
        today: summary.today,
      });
    }

    const sessionId = String(body.sessionId || '').trim();
    if (!sessionId) {
      return res.status(400).json({ ok: false, error: 'sessionId is required' });
    }
    const result = recordSiteVisit({
      sessionId,
      platform: body.platform ? String(body.platform) : undefined,
      ua,
      source: body.source ? String(body.source) : 'homepage',
    });
    return res.status(200).json({
      ok: true,
      countedUnique: result.countedUnique,
      todayDateDhaka: result.summary.todayDateDhaka,
      today: result.summary.today,
      totals: result.summary.totals,
      dailyAnalytics: result.summary.dailyAnalytics,
      updatedAt: result.summary.updatedAt,
    });
  }

  return res.status(405).json({ ok: false, error: 'Method not allowed' });
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-id, x-user-email, x-user-phone');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const reqPath = String(req?.url || '').split('?')[0].toLowerCase();
  const routeHint = String(
    Array.isArray(req?.query?.__route) ? req.query.__route[0] : (req?.query?.__route || '')
  ).toLowerCase();

  if (routeHint === 'traffic' || reqPath.endsWith('/traffic')) {
    return handleTrafficRoute(req, res);
  }

  if (routeHint === 'games-health' || reqPath.endsWith('/games/health')) {
    return res.status(200).json({
      success: true,
      transport: 'serverless',
      wsPath: null,
      fallback: 'local_or_ai',
    });
  }

  if (routeHint === 'health' || reqPath.endsWith('/health')) {
    const stats = computePresenceStats();
    return res.status(200).json({
      status: 'ok',
      name: 'MarketBD.Net Enterprise API',
      activeConnections: 0,
      ...stats,
    });
  }

  if (routeHint === 'chats' || reqPath === '/api/chats' || reqPath.startsWith('/api/chats/')) {
    return handleChatsRoute(req, res);
  }

  try {
    if (req.method === 'GET') {
      const stats = computePresenceStats();
      return res.status(200).json({ ok: true, ...stats });
    }

    if (req.method === 'POST') {
      const body = safeParseJsonBody(req);
      const action = String(body.action || 'heartbeat').trim();
      const sessionId = String(body.sessionId || '').trim();

      if (!sessionId) {
        return res.status(400).json({ ok: false, error: 'sessionId is required' });
      }

      if (action === 'leave') {
        const stats = removePresenceSession(sessionId);
        return res.status(200).json({ ok: true, ...stats });
      }

      const ua = String(req?.headers?.['user-agent'] || '');
      const inferredAndroid = /MarketBDAndroidApp|wv/i.test(ua);
      const stats = recordPresenceHeartbeat({
        sessionId,
        userId: body.userId,
        role: body.role,
        isCustomer: typeof body.isCustomer === 'boolean' ? body.isCustomer : undefined,
        platform: body.platform === 'android' || inferredAndroid ? 'android' : 'web',
      });

      return res.status(200).json({ ok: true, ...stats });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Presence tracking error' });
  }
}
