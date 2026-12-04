import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createSign } from 'crypto';
import fs from 'fs';
import path from 'path';
import { fetchWithTimeout, getEnvTrimmed, safeParseJsonBody } from './_lib/http.js';
import notifyHandler from './_lib/notifyHandler.js';
import { verifyAdminRequest } from './admin-auth.js';

export type PushEventCategory =
  | 'ad_live'
  | 'ad_rejected'
  | 'new_message'
  | 'payment_status'
  | 'ad_sold'
  | 'ad_expired'
  | 'account_security'
  | 'admin_announcement';

export interface PushTokenRecord {
  token: string;
  userId: string;
  platform: 'web' | 'android';
  phone?: string;
  email?: string;
  role?: string;
  deviceName?: string;
  appVersion?: string;
  permissionsGranted?: boolean;
  isActive: boolean;
  registeredAt: string;
  lastSeenAt: string;
}

export interface PushHistoryRecord {
  id: string;
  category: PushEventCategory;
  targetUserId: string;
  broadcast: boolean;
  title: string;
  body: string;
  route: string;
  entityId?: string;
  dedupKey?: string;
  deliveryMode: 'fcm_v1' | 'fcm_legacy' | 'realtime_sse_and_job' | 'no_device_token';
  deliveryStatus: 'fcm_sent' | 'realtime_queued' | 'delivered_poll' | 'failed' | 'no_device_token';
  fcmSuccessCount: number;
  fcmFailureCount: number;
  sseDeliveredCount: number;
  polledByDevices: string[];
  smsSpent: number;
  isRead: boolean;
  createdAt: string;
  createdAtMs: number;
  error?: string;
}

interface PushServiceAccountConfig {
  project_id: string;
  client_email: string;
  private_key: string;
}

interface StoredPushConfig {
  vapidPublicKey?: string;
  legacyServerKey?: string;
  serviceAccount?: PushServiceAccountConfig | null;
  updatedAt?: string;
}

interface PushState {
  config: StoredPushConfig;
  tokens: Record<string, PushTokenRecord>;
  history: PushHistoryRecord[];
  dedup: Record<string, number>;
}

const DEFAULT_PROJECT_ID = 'marketbdnet';
const DEFAULT_PUBLIC_VAPID_KEY =
  'BHmZUJ4rPBjjI3_iKzbsJ8k3wrcivaRheZv0iSI664GJPWbsM79zovm4dtQmoWBFgFMCm37KZQ98-SnZ2kxuGW0';
const MAX_HISTORY = 500;
const DEDUP_TTL_MS = 24 * 60 * 60 * 1000;

let cachedState: PushState | null = null;
let cachedOAuthToken: { accessToken: string; expiresAtMs: number } | null = null;

// Active SSE subscribers for Web & In-App instant delivery
interface PushSseClient {
  id: string;
  userId: string;
  res: any;
}
const pushSseClients = new Set<PushSseClient>();

function getStateFilePath(): string {
  const primary = path.join(process.cwd(), 'server_push_state.json');
  try {
    if (fs.existsSync(primary)) {
      fs.accessSync(primary, fs.constants.W_OK);
      return primary;
    }
    fs.accessSync(process.cwd(), fs.constants.W_OK);
    return primary;
  } catch {
    return '/tmp/marketbd_push_state.json';
  }
}

function loadState(): PushState {
  if (cachedState) return cachedState;
  const fallback: PushState = {
    config: {},
    tokens: {},
    history: [],
    dedup: {},
  };

  try {
    const filePath = getStateFilePath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      cachedState = {
        config: parsed?.config && typeof parsed.config === 'object' ? parsed.config : {},
        tokens: parsed?.tokens && typeof parsed.tokens === 'object' ? parsed.tokens : {},
        history: Array.isArray(parsed?.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
        dedup: parsed?.dedup && typeof parsed.dedup === 'object' ? parsed.dedup : {},
      };
      return cachedState;
    }
  } catch {
    // Ignore parse/read error and initialize empty state
  }

  cachedState = fallback;
  return cachedState;
}

function persistState(state: PushState): void {
  cachedState = state;
  // Prune expired dedup keys
  const now = Date.now();
  for (const key of Object.keys(state.dedup)) {
    if (now - Number(state.dedup[key] || 0) > DEDUP_TTL_MS) {
      delete state.dedup[key];
    }
  }
  if (state.history.length > MAX_HISTORY) {
    state.history = state.history.slice(0, MAX_HISTORY);
  }
  try {
    const filePath = getStateFilePath();
    fs.writeFileSync(filePath, JSON.stringify(state), 'utf8');
  } catch {
    try {
      fs.writeFileSync('/tmp/marketbd_push_state.json', JSON.stringify(state), 'utf8');
    } catch {
      // Read-only filesystem fallback: keep in-memory cache
    }
  }
}

export function resetPushStateForTests(): void {
  cachedState = { config: {}, tokens: {}, history: [], dedup: {} };
  cachedOAuthToken = null;
}

function parseServiceAccountFromEnv(): PushServiceAccountConfig | null {
  const rawJson = getEnvTrimmed('FCM_SERVICE_ACCOUNT_JSON', 'FIREBASE_SERVICE_ACCOUNT_JSON');
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed?.client_email && parsed?.private_key) {
        return {
          project_id: String(parsed.project_id || DEFAULT_PROJECT_ID),
          client_email: String(parsed.client_email).trim(),
          private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
        };
      }
    } catch {
      // Invalid env JSON
    }
  }

  const clientEmail = getEnvTrimmed('FCM_CLIENT_EMAIL', 'FIREBASE_CLIENT_EMAIL');
  const privateKey = getEnvTrimmed('FCM_PRIVATE_KEY', 'FIREBASE_PRIVATE_KEY');
  if (clientEmail && privateKey) {
    return {
      project_id: getEnvTrimmed('FCM_PROJECT_ID', 'FIREBASE_PROJECT_ID') || DEFAULT_PROJECT_ID,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    };
  }
  return null;
}

function resolvePushCredentials(state: PushState) {
  const envVapid = getEnvTrimmed('FCM_VAPID_KEY', 'VITE_FIREBASE_VAPID_KEY', 'FIREBASE_VAPID_KEY');
  const vapidPublicKey = envVapid || String(state.config?.vapidPublicKey || '').trim() || DEFAULT_PUBLIC_VAPID_KEY;

  const envLegacy = getEnvTrimmed('FCM_SERVER_KEY', 'FIREBASE_SERVER_KEY');
  const legacyServerKey = envLegacy || String(state.config?.legacyServerKey || '').trim();

  const envSa = parseServiceAccountFromEnv();
  const storedSa = state.config?.serviceAccount?.client_email && state.config?.serviceAccount?.private_key
    ? state.config.serviceAccount
    : null;
  const serviceAccount = envSa || storedSa;

  const transportMode: PushHistoryRecord['deliveryMode'] = serviceAccount
    ? 'fcm_v1'
    : legacyServerKey
    ? 'fcm_legacy'
    : 'realtime_sse_and_job';

  return {
    vapidPublicKey,
    legacyServerKey,
    serviceAccount,
    transportMode,
  };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getGoogleFcmAccessToken(sa: PushServiceAccountConfig): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedOAuthToken && Date.now() < cachedOAuthToken.expiresAtMs - 60_000) {
    return cachedOAuthToken.accessToken;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  );
  const unsignedJwt = `${header}.${claimSet}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const tokenRes = await fetchWithTimeout(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    },
    6000
  );

  const tokenJson: any = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenJson?.access_token) {
    throw new Error(tokenJson?.error_description || tokenJson?.error || `OAuth token failed (${tokenRes.status})`);
  }

  cachedOAuthToken = {
    accessToken: String(tokenJson.access_token),
    expiresAtMs: Date.now() + Number(tokenJson.expires_in || 3600) * 1000,
  };
  return cachedOAuthToken.accessToken;
}

function isRealFcmDeviceToken(token: string): boolean {
  const t = String(token || '').trim();
  // Skip synthetic local-only fallback tokens when calling Google FCM endpoints
  if (!t || t.startsWith('sse_') || t.startsWith('local_') || t.startsWith('fcm_token_mktbd_')) {
    return false;
  }
  return t.length >= 20;
}

async function sendFcmV1Batch(
  sa: PushServiceAccountConfig,
  tokens: string[],
  payload: {
    id: string;
    category: PushEventCategory;
    title: string;
    body: string;
    route: string;
    entityId?: string;
    dedupKey?: string;
  }
) {
  const realTokens = tokens.filter(isRealFcmDeviceToken);
  if (realTokens.length === 0) {
    return { successCount: 0, failureCount: 0, invalidTokens: [] as string[], error: '' };
  }

  let accessToken = '';
  try {
    accessToken = await getGoogleFcmAccessToken(sa);
  } catch (err: any) {
    return {
      successCount: 0,
      failureCount: realTokens.length,
      invalidTokens: [] as string[],
      error: err?.message || 'FCM OAuth failed',
    };
  }

  const projectId = sa.project_id || DEFAULT_PROJECT_ID;
  const endpoint = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
  let successCount = 0;
  let failureCount = 0;
  const invalidTokens: string[] = [];
  let lastError = '';

  await Promise.all(
    realTokens.map(async (deviceToken) => {
      try {
        const res = await fetchWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token: deviceToken,
                notification: {
                  title: payload.title,
                  body: payload.body,
                },
                data: {
                  notificationId: payload.id,
                  category: payload.category,
                  route: payload.route,
                  url: payload.route,
                  entityId: String(payload.entityId || ''),
                  dedupKey: String(payload.dedupKey || ''),
                  title: payload.title,
                  body: payload.body,
                },
                android: {
                  priority: 'high',
                  notification: {
                    channel_id: 'marketbd_alerts',
                    click_action: 'OPEN_MARKETBD_ROUTE',
                    sound: 'default',
                  },
                },
                webpush: {
                  headers: { Urgency: 'high' },
                  notification: {
                    title: payload.title,
                    body: payload.body,
                    icon: '/favicon-192x192.png',
                    badge: '/favicon-96x96.png',
                    tag: payload.dedupKey || payload.id,
                    data: {
                      url: payload.route,
                      route: payload.route,
                      category: payload.category,
                      notificationId: payload.id,
                    },
                  },
                  fcm_options: {
                    link: `https://marketbd.net/${payload.route.replace(/^#/, '#')}`,
                  },
                },
              },
            }),
          },
          5500
        );

        if (res.ok) {
          successCount += 1;
        } else {
          failureCount += 1;
          const errBody: any = await res.json().catch(() => ({}));
          const status = String(errBody?.error?.status || '');
          const msg = String(errBody?.error?.message || `HTTP ${res.status}`);
          lastError = msg;
          if (
            res.status === 404 ||
            status === 'NOT_FOUND' ||
            msg.includes('UNREGISTERED') ||
            msg.includes('Requested entity was not found')
          ) {
            invalidTokens.push(deviceToken);
          }
        }
      } catch (e: any) {
        failureCount += 1;
        lastError = e?.message || 'Network timeout';
      }
    })
  );

  return { successCount, failureCount, invalidTokens, error: lastError };
}

async function sendFcmLegacyBatch(
  serverKey: string,
  tokens: string[],
  payload: {
    id: string;
    category: PushEventCategory;
    title: string;
    body: string;
    route: string;
    entityId?: string;
    dedupKey?: string;
  }
) {
  const realTokens = tokens.filter(isRealFcmDeviceToken);
  if (realTokens.length === 0) {
    return { successCount: 0, failureCount: 0, invalidTokens: [] as string[], error: '' };
  }

  try {
    const res = await fetchWithTimeout(
      'https://fcm.googleapis.com/fcm/send',
      {
        method: 'POST',
        headers: {
          Authorization: `key=${serverKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          registration_ids: realTokens.slice(0, 500),
          priority: 'high',
          notification: {
            title: payload.title,
            body: payload.body,
            android_channel_id: 'marketbd_alerts',
            click_action: 'OPEN_MARKETBD_ROUTE',
            sound: 'default',
          },
          data: {
            notificationId: payload.id,
            category: payload.category,
            route: payload.route,
            url: payload.route,
            entityId: String(payload.entityId || ''),
            dedupKey: String(payload.dedupKey || ''),
            title: payload.title,
            body: payload.body,
          },
        }),
      },
      5500
    );
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        successCount: 0,
        failureCount: realTokens.length,
        invalidTokens: [] as string[],
        error: json?.error || `Legacy FCM HTTP ${res.status}`,
      };
    }

    const invalidTokens: string[] = [];
    if (Array.isArray(json?.results)) {
      json.results.forEach((r: any, idx: number) => {
        if (r?.error === 'NotRegistered' || r?.error === 'InvalidRegistration') {
          const bad = realTokens[idx];
          if (bad) invalidTokens.push(bad);
        }
      });
    }

    return {
      successCount: Number(json?.success || 0),
      failureCount: Number(json?.failure || 0),
      invalidTokens,
      error: '',
    };
  } catch (e: any) {
    return {
      successCount: 0,
      failureCount: realTokens.length,
      invalidTokens: [] as string[],
      error: e?.message || 'Legacy FCM request failed',
    };
  }
}

export interface DispatchPushParams {
  category: PushEventCategory;
  targetUserId?: string;
  targetPhone?: string;
  targetEmail?: string;
  broadcast?: boolean;
  title: string;
  body: string;
  route?: string;
  entityId?: string;
  dedupKey?: string;
}

export async function dispatchPushNotification(params: DispatchPushParams) {
  const state = loadState();
  const title = String(params.title || '').trim().slice(0, 200);
  const body = String(params.body || '').trim().slice(0, 1000);
  const category = (params.category || 'admin_announcement') as PushEventCategory;
  const broadcast = Boolean(params.broadcast || params.targetUserId === 'all');
  const targetUserId = broadcast ? 'all' : String(params.targetUserId || '').trim();
  const route = String(params.route || '#/home').trim().slice(0, 300);
  const dedupKey = params.dedupKey ? String(params.dedupKey).trim().slice(0, 200) : '';

  if (!title || !body) {
    return { ok: false, error: 'Title and body are required', smsSpent: 0, cost: 0 };
  }
  if (!broadcast && !targetUserId && !params.targetPhone && !params.targetEmail) {
    return { ok: false, error: 'targetUserId or broadcast is required', smsSpent: 0, cost: 0 };
  }

  if (dedupKey) {
    const prevTs = Number(state.dedup[dedupKey] || 0);
    if (prevTs > 0 && Date.now() - prevTs < DEDUP_TTL_MS) {
      return {
        ok: true,
        deduplicated: true,
        dedupKey,
        smsSpent: 0,
        cost: 0,
        message: 'Duplicate push notification prevented.',
      };
    }
    state.dedup[dedupKey] = Date.now();
  }

  const normPhone = String(params.targetPhone || '').replace(/\D/g, '').slice(-10);
  const normEmail = String(params.targetEmail || '').trim().toLowerCase();

  const matchingTokens = Object.values(state.tokens).filter((rec) => {
    if (!rec || !rec.isActive) return false;
    if (broadcast) return true;
    if (targetUserId && rec.userId === targetUserId) return true;
    if (normPhone && rec.phone && rec.phone.replace(/\D/g, '').slice(-10) === normPhone) return true;
    if (normEmail && rec.email && rec.email.toLowerCase() === normEmail) return true;
    return false;
  });

  const tokenStrings = matchingTokens.map((t) => t.token);
  const notifId = `push_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const createdAtMs = Date.now();
  const createdAt = new Date(createdAtMs).toISOString();

  // 1. Broadcast over active real-time SSE connections immediately
  let sseDeliveredCount = 0;
  const ssePayload = JSON.stringify({
    type: 'push:notification',
    notification: {
      id: notifId,
      category,
      targetUserId,
      broadcast,
      title,
      body,
      route,
      entityId: params.entityId || '',
      dedupKey,
      createdAt,
      createdAtMs,
    },
  });

  for (const client of pushSseClients) {
    const matchClient =
      broadcast ||
      (targetUserId && client.userId === targetUserId);
    if (matchClient) {
      try {
        client.res.write(`data: ${ssePayload}\n\n`);
        sseDeliveredCount += 1;
      } catch {
        pushSseClients.delete(client);
      }
    }
  }

  // 2. Dispatch over Google FCM HTTP v1 or Legacy if configured
  const creds = resolvePushCredentials(state);
  let fcmResult = { successCount: 0, failureCount: 0, invalidTokens: [] as string[], error: '' };
  if (creds.serviceAccount) {
    fcmResult = await sendFcmV1Batch(creds.serviceAccount, tokenStrings, {
      id: notifId,
      category,
      title,
      body,
      route,
      entityId: params.entityId,
      dedupKey,
    });
  } else if (creds.legacyServerKey) {
    fcmResult = await sendFcmLegacyBatch(creds.legacyServerKey, tokenStrings, {
      id: notifId,
      category,
      title,
      body,
      route,
      entityId: params.entityId,
      dedupKey,
    });
  }

  // Prune unregistered/expired device tokens
  if (fcmResult.invalidTokens.length > 0) {
    for (const badToken of fcmResult.invalidTokens) {
      if (state.tokens[badToken]) {
        state.tokens[badToken].isActive = false;
      }
    }
  }

  let deliveryStatus: PushHistoryRecord['deliveryStatus'] = 'realtime_queued';
  if (fcmResult.successCount > 0) {
    deliveryStatus = 'fcm_sent';
  } else if (sseDeliveredCount > 0 || tokenStrings.length > 0) {
    deliveryStatus = 'realtime_queued';
  } else if (fcmResult.failureCount > 0) {
    deliveryStatus = 'failed';
  } else {
    deliveryStatus = 'no_device_token';
  }

  const record: PushHistoryRecord = {
    id: notifId,
    category,
    targetUserId: targetUserId || 'unknown',
    broadcast,
    title,
    body,
    route,
    entityId: params.entityId,
    dedupKey: dedupKey || undefined,
    deliveryMode: tokenStrings.length === 0 && sseDeliveredCount === 0 ? 'no_device_token' : creds.transportMode,
    deliveryStatus,
    fcmSuccessCount: fcmResult.successCount,
    fcmFailureCount: fcmResult.failureCount,
    sseDeliveredCount,
    polledByDevices: [],
    smsSpent: 0, // Strictly zero SMS cost
    isRead: false,
    createdAt,
    createdAtMs,
    ...(fcmResult.error ? { error: fcmResult.error } : {}),
  };

  state.history.unshift(record);
  persistState(state);

  return {
    ok: true,
    deduplicated: false,
    notification: record,
    matchedTokens: tokenStrings.length,
    fcmSuccessCount: fcmResult.successCount,
    fcmFailureCount: fcmResult.failureCount,
    sseDeliveredCount,
    smsSpent: 0,
    cost: 0,
  };
}

function maskToken(token: string): string {
  const s = String(token || '');
  if (s.length <= 14) return s;
  return `${s.slice(0, 8)}...${s.slice(-6)}`;
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  const reqPath = String(req?.url || '').split('?')[0].toLowerCase();
  const routeHint = String(req?.query?.__route || '').toLowerCase();
  if (routeHint === 'notify' || reqPath.endsWith('/notify')) {
    return notifyHandler(req, res);
  }

  res.setHeader('Cache-Control', 'no-store');

  try {
    const body = req.method === 'GET' ? {} : safeParseJsonBody(req);
    const action = String(req?.query?.action || body?.action || '').trim();
    const state = loadState();

    // 1. SSE stream for real-time Web & In-App notifications
    if (req.method === 'GET' && action === 'stream') {
      const userId = String(req?.query?.userId || req?.headers?.['x-user-id'] || '').trim();
      if (!userId) {
        return res.status(400).json({ ok: false, error: 'userId query parameter is required for push stream.' });
      }
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const client: PushSseClient = {
        id: `${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        userId,
        res,
      };
      pushSseClients.add(client);
      res.write(`data: ${JSON.stringify({ type: 'push:connected', userId, ts: Date.now() })}\n\n`);

      const heartbeat = setInterval(() => {
        try {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          clearInterval(heartbeat);
          pushSseClients.delete(client);
        }
      }, 25000);

      req.on?.('close', () => {
        clearInterval(heartbeat);
        pushSseClients.delete(client);
      });
      return;
    }

    // 2. Public safe config & capabilities check
    if (req.method === 'GET' && (!action || action === 'get_config')) {
      const creds = resolvePushCredentials(state);
      const activeTokens = Object.values(state.tokens).filter((t) => t?.isActive);
      return res.status(200).json({
        ok: true,
        vapidPublicKey: creds.vapidPublicKey,
        hasServiceAccount: Boolean(creds.serviceAccount),
        hasLegacyServerKey: Boolean(creds.legacyServerKey),
        fcmConfigured: Boolean(creds.serviceAccount || creds.legacyServerKey),
        transportMode: creds.transportMode,
        tokenCount: activeTokens.length,
        webTokenCount: activeTokens.filter((t) => t.platform === 'web').length,
        androidTokenCount: activeTokens.filter((t) => t.platform === 'android').length,
        historyCount: state.history.length,
        zeroSmsSpend: true,
      });
    }

    // 3. Android Background JobService / Web reconnect pending poll
    if (req.method === 'GET' && action === 'pending') {
      const userId = String(req?.query?.userId || req?.headers?.['x-user-id'] || '').trim();
      const deviceToken = String(req?.query?.deviceToken || '').trim();
      const since = Number(req?.query?.since || 0);

      let resolvedUserId = userId;
      if (!resolvedUserId && deviceToken && state.tokens[deviceToken]) {
        resolvedUserId = state.tokens[deviceToken].userId;
      }

      if (!resolvedUserId) {
        return res.status(200).json({ ok: true, notifications: [] });
      }

      const deviceKey = deviceToken || `uid:${resolvedUserId}`;
      const pending = state.history
        .filter((item) => {
          const matchesTarget = item.broadcast || item.targetUserId === resolvedUserId;
          if (!matchesTarget) return false;
          if (since > 0 && item.createdAtMs <= since) return false;
          if (item.polledByDevices.includes(deviceKey)) return false;
          return true;
        })
        .slice(0, 20);

      if (pending.length > 0) {
        for (const item of pending) {
          item.polledByDevices.push(deviceKey);
          if (item.deliveryStatus === 'realtime_queued' || item.deliveryStatus === 'no_device_token') {
            item.deliveryStatus = 'delivered_poll';
          }
        }
        persistState(state);
      }

      return res.status(200).json({
        ok: true,
        notifications: pending.map((item) => ({
          id: item.id,
          category: item.category,
          title: item.title,
          body: item.body,
          route: item.route,
          entityId: item.entityId || '',
          createdAt: item.createdAt,
          createdAtMs: item.createdAtMs,
        })),
      });
    }

    // 4. Notification History & Device Token diagnostics
    if (req.method === 'GET' && action === 'history') {
      const isAdmin = verifyAdminRequest(req);
      const callerUserId = String(req?.query?.userId || req?.headers?.['x-user-id'] || '').trim();

      if (!isAdmin && !callerUserId) {
        return res.status(401).json({ ok: false, error: 'Authentication or userId required.' });
      }

      const limit = Math.min(Number(req?.query?.limit || 100), 300);
      const filteredHistory = isAdmin
        ? state.history.slice(0, limit)
        : state.history
            .filter((item) => item.broadcast || item.targetUserId === callerUserId)
            .slice(0, limit);

      const tokenList = isAdmin
        ? Object.values(state.tokens).map((t) => ({
            tokenPreview: maskToken(t.token),
            userId: t.userId,
            platform: t.platform,
            deviceName: t.deviceName || '',
            appVersion: t.appVersion || '',
            isActive: t.isActive,
            registeredAt: t.registeredAt,
            lastSeenAt: t.lastSeenAt,
          }))
        : undefined;

      return res.status(200).json({
        ok: true,
        history: filteredHistory,
        ...(tokenList ? { tokens: tokenList } : {}),
      });
    }

    // 5. Register / refresh Web or Android device token
    if (req.method === 'POST' && action === 'register_token') {
      const token = String(body.token || '').trim();
      const userId = String(body.userId || req?.headers?.['x-user-id'] || '').trim();
      const platform = body.platform === 'android' ? 'android' : 'web';

      if (!token || !userId) {
        return res.status(400).json({ ok: false, error: 'token and userId are required.' });
      }

      const now = new Date().toISOString();
      const existing = state.tokens[token];
      state.tokens[token] = {
        token,
        userId,
        platform,
        phone: body.phone ? String(body.phone).trim() : existing?.phone,
        email: body.email ? String(body.email).trim().toLowerCase() : existing?.email,
        role: body.role ? String(body.role).trim() : existing?.role,
        deviceName: body.deviceName ? String(body.deviceName).trim().slice(0, 120) : existing?.deviceName,
        appVersion: body.appVersion ? String(body.appVersion).trim().slice(0, 40) : existing?.appVersion,
        permissionsGranted: body.permissionsGranted !== undefined ? Boolean(body.permissionsGranted) : true,
        isActive: true,
        registeredAt: existing?.registeredAt || now,
        lastSeenAt: now,
      };
      persistState(state);

      return res.status(200).json({
        ok: true,
        platform,
        userId,
        tokenPreview: maskToken(token),
      });
    }

    // 6. Unregister device token (on logout or permission revoke)
    if (req.method === 'POST' && action === 'unregister_token') {
      const token = String(body.token || '').trim();
      if (token && state.tokens[token]) {
        state.tokens[token].isActive = false;
        state.tokens[token].lastSeenAt = new Date().toISOString();
        persistState(state);
      }
      return res.status(200).json({ ok: true });
    }

    // 7. Admin Save FCM Configuration (VAPID Public Key + Service Account JSON or Legacy Key)
    if (req.method === 'POST' && action === 'save_config') {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({ ok: false, error: 'Admin authorization required.' });
      }

      if (typeof body.vapidPublicKey === 'string') {
        state.config.vapidPublicKey = body.vapidPublicKey.trim();
      }
      if (typeof body.legacyServerKey === 'string') {
        state.config.legacyServerKey = body.legacyServerKey.trim();
      }
      if (typeof body.serviceAccountJson === 'string') {
        const trimmed = body.serviceAccountJson.trim();
        if (!trimmed) {
          state.config.serviceAccount = null;
        } else {
          try {
            const parsed = JSON.parse(trimmed);
            if (!parsed?.client_email || !parsed?.private_key) {
              return res.status(400).json({
                ok: false,
                error: 'Invalid Firebase Service Account JSON: client_email and private_key are required.',
              });
            }
            state.config.serviceAccount = {
              project_id: String(parsed.project_id || DEFAULT_PROJECT_ID),
              client_email: String(parsed.client_email).trim(),
              private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
            };
            cachedOAuthToken = null;
          } catch {
            return res.status(400).json({ ok: false, error: 'Service Account JSON is not valid JSON.' });
          }
        }
      }
      state.config.updatedAt = new Date().toISOString();
      persistState(state);

      const creds = resolvePushCredentials(state);
      return res.status(200).json({
        ok: true,
        vapidPublicKey: creds.vapidPublicKey,
        hasServiceAccount: Boolean(creds.serviceAccount),
        hasLegacyServerKey: Boolean(creds.legacyServerKey),
        transportMode: creds.transportMode,
      });
    }

    // 8. Dispatch Push Notification (6 event categories, zero SMS spend, strict dedup)
    if (req.method === 'POST' && action === 'send') {
      const isBroadcast = Boolean(body.broadcast || body.targetUserId === 'all');
      if (isBroadcast && !verifyAdminRequest(req)) {
        return res.status(401).json({ ok: false, error: 'Admin authorization required for global broadcasts.' });
      }

      const result = await dispatchPushNotification({
        category: body.category || 'admin_announcement',
        targetUserId: body.targetUserId,
        targetPhone: body.targetPhone,
        targetEmail: body.targetEmail,
        broadcast: isBroadcast,
        title: body.title,
        body: body.body,
        route: body.route,
        entityId: body.entityId,
        dedupKey: body.dedupKey,
      });

      return res.status(result.ok ? 200 : 400).json(result);
    }

    // 9. Mark notification read
    if (req.method === 'POST' && action === 'mark_read') {
      const id = String(body.id || '').trim();
      const userId = String(body.userId || req?.headers?.['x-user-id'] || '').trim();
      let updated = false;
      for (const item of state.history) {
        if (id && item.id === id) {
          item.isRead = true;
          updated = true;
          break;
        }
        if (!id && userId && (item.targetUserId === userId || item.broadcast)) {
          item.isRead = true;
          updated = true;
        }
      }
      if (updated) persistState(state);
      return res.status(200).json({ ok: true, updated });
    }

    return res.status(400).json({ ok: false, error: `Unsupported action: ${action || req.method}` });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Push service error' });
  }
}
