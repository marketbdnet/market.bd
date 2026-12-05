import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyAdminRequest } from '../admin-auth.js';
import { fetchWithTimeout, safeParseJsonBody } from '../_lib/http.js';
import {
  hydrateBannersFromFirestore,
  getServerBannersState,
  upsertServerBanner,
  deleteServerBanner,
  setServerBannerRotation,
  trackServerBannerEvent,
  getServerBannerAnalytics,
} from '../_lib/bannerSync.js';

const FIRESTORE_BASE_URL =
  'https://firestore.googleapis.com/v1/projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents';

const ALLOWED_ORIGINS = new Set([
  'https://marketbd.net',
  'https://www.marketbd.net',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

let sharedDeletedProductIds: string[] = [];
let sharedClockSettings: any = null;
let sharedFestivalGreeting: any = null;
let sharedBranding: any = null;
let lastFirestoreSyncAt = 0;
const SYNC_CACHE_TTL_MS = 15_000;

function decodeFirestoreVal(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) return (val.arrayValue?.values || []).map(decodeFirestoreVal);
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const k of Object.keys(fields)) out[k] = decodeFirestoreVal(fields[k]);
    return out;
  }
  return val;
}

async function hydrateSharedFirestoreSettings() {
  const now = Date.now();
  if (lastFirestoreSyncAt > 0 && now - lastFirestoreSyncAt < SYNC_CACHE_TTL_MS) {
    return;
  }
  try {
    const [delRes, clockRes, festRes, brandRes] = await Promise.all([
      fetchWithTimeout(`${FIRESTORE_BASE_URL}/settings/deleted_products`, {}, 2500).catch(() => null),
      fetchWithTimeout(`${FIRESTORE_BASE_URL}/settings/clock_settings`, {}, 2500).catch(() => null),
      fetchWithTimeout(`${FIRESTORE_BASE_URL}/settings/festival_greeting`, {}, 2500).catch(() => null),
      fetchWithTimeout(`${FIRESTORE_BASE_URL}/settings/branding`, {}, 2500).catch(() => null),
    ]);

    if (delRes && delRes.ok) {
      const delJson: any = await delRes.json();
      const ids = decodeFirestoreVal(delJson?.fields?.ids || delJson?.fields?.value?.mapValue?.fields?.ids);
      if (Array.isArray(ids)) {
        const merged = new Set<string>(sharedDeletedProductIds);
        ids.forEach((id: any) => {
          if (typeof id === 'string' && id.trim()) merged.add(id.trim());
        });
        sharedDeletedProductIds = Array.from(merged);
      }
    }

    if (clockRes && clockRes.ok) {
      const clockJson: any = await clockRes.json();
      const val = decodeFirestoreVal(clockJson?.fields?.value) || null;
      if (val && typeof val === 'object' && Number(val.clockVersion || 0) >= 2) {
        sharedClockSettings = val;
      } else {
        sharedClockSettings = null;
      }
    }

    if (festRes && festRes.ok) {
      const festJson: any = await festRes.json();
      const val = decodeFirestoreVal(festJson?.fields?.value) || null;
      if (val && typeof val === 'object') {
        const curTs = sharedFestivalGreeting?.updatedAt ? Date.parse(String(sharedFestivalGreeting.updatedAt)) : 0;
        const incTs = val?.updatedAt ? Date.parse(String(val.updatedAt)) : 0;
        if (!sharedFestivalGreeting || incTs >= curTs || Number.isNaN(curTs)) {
          sharedFestivalGreeting = val;
        }
      }
    }

    if (brandRes && brandRes.ok) {
      const brandJson: any = await brandRes.json();
      const val = decodeFirestoreVal(brandJson?.fields?.value) || null;
      if (val && typeof val === 'object') {
        sharedBranding = val;
      }
    }
    lastFirestoreSyncAt = now;
  } catch {
    // Non-fatal fallback to cached values
  }
}

async function handleBannerRoute(req: VercelRequest | any, res: VercelResponse | any, isAdmin: boolean) {
  await hydrateBannersFromFirestore();

  if (req.method === 'GET') {
    const action = String(req.query?.action || '').trim();
    if (action === 'analytics') {
      if (!isAdmin) {
        return res.status(401).json({ success: false, message: 'Admin authorization required' });
      }
      return res.status(200).json({ success: true, data: getServerBannerAnalytics() });
    }
    return res.status(200).json({ success: true, data: getServerBannersState() });
  }

  if (req.method === 'POST') {
    const body = safeParseJsonBody(req);
    const action = String(req.query?.action || body?.action || '').trim();

    if (action === 'track') {
      const bannerId = String(body?.bannerId || '').trim();
      const date = String(body?.date || '').trim();
      const eventType = body?.eventType === 'click' ? 'click' : 'impression';
      if (!bannerId || !date) {
        return res.status(400).json({ success: false, message: 'bannerId and date are required' });
      }
      trackServerBannerEvent({
        bannerId,
        date,
        eventType,
        isUnique: Boolean(body?.isUnique),
        platform: body?.platform === 'android' ? 'android' : 'web',
      });
      return res.status(200).json({ success: true });
    }

    if (!isAdmin) {
      return res.status(401).json({ success: false, message: 'Admin authorization required' });
    }

    if (action === 'upsert' && body?.banner && typeof body.banner === 'object') {
      if (JSON.stringify(body.banner).length > 900_000) {
        return res.status(413).json({ success: false, message: 'Banner payload exceeds 900KB limit' });
      }
      upsertServerBanner(body.banner);
      return res.status(200).json({ success: true, data: getServerBannersState() });
    }

    if (action === 'delete' && body?.bannerId) {
      deleteServerBanner(String(body.bannerId));
      return res.status(200).json({ success: true, data: getServerBannersState() });
    }

    if (action === 'rotation' && body?.rotationSettings && typeof body.rotationSettings === 'object') {
      setServerBannerRotation(body.rotationSettings);
      return res.status(200).json({ success: true, data: getServerBannersState() });
    }

    return res.status(400).json({ success: false, message: 'Invalid banner action' });
  }

  return res.status(405).json({ success: false, message: `Method ${req.method} Not Allowed` });
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  const origin = String(req?.headers?.origin || '').trim();
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-id, x-user-email, x-user-phone');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const isAdmin = verifyAdminRequest(req);

    if (req.query?.__route === 'banners') {
      return await handleBannerRoute(req, res, isAdmin);
    }

    await hydrateSharedFirestoreSettings();

    const responseState = {
      siteMaintenance: {
        isMaintenanceMode: false,
        maintenanceMessageBn: 'মার্কেটবিডি সিস্টেম আপগ্রেড চলছে। খুব শীঘ্রই আমরা ফিরছি!',
        maintenanceMessageEn: 'MarketBD is undergoing scheduled maintenance. We will be back shortly!',
        allowedAdminIps: []
      },
      systemNotice: {
        isEnabled: true,
        showAppPromo: true,
        showAdPromo: true,
        showFraudWarning: true,
        showCustomNotice: true,
        scrollSpeed: 'medium',
        contactPhone: '01533830784',
        contactEmail: 'official.marketbd@gmail.com'
      },
      clockSettings: sharedClockSettings,
      festivalGreeting: sharedFestivalGreeting,
      paymentPartners: null,
      branding: sharedBranding,
      appRelease: null,
      deletedProductIds: sharedDeletedProductIds,
      ...(isAdmin ? { adminActiveSession: null } : {}),
      updatedAt: new Date().toISOString()
    };

    if (req.method === 'GET') {
      return res.status(200).json({
        success: true,
        data: responseState,
        updatedAt: responseState.updatedAt
      });
    }

    if (req.method === 'POST') {
      const updates = safeParseJsonBody(req);
      const keys = Object.keys(updates);
      const rawUserId = String(req?.headers?.['x-user-id'] || '').trim();
      const hasValidUser = Boolean(rawUserId && rawUserId !== 'user-me' && rawUserId !== 'guest' && rawUserId !== 'anonymous');
      const isReactionOnly = keys.length > 0 && keys.every(k => k === 'product_reactions');

      if (!isAdmin && !(isReactionOnly && hasValidUser)) {
        return res.status(401).json({ success: false, message: 'Admin authorization required' });
      }

      if (Array.isArray(updates.deletedProductIds)) {
        const merged = new Set<string>(sharedDeletedProductIds);
        updates.deletedProductIds.forEach((id: any) => {
          if (typeof id === 'string' && id.trim()) merged.add(id.trim());
        });
        sharedDeletedProductIds = Array.from(merged);
      }

      const incomingClock = updates.clockSettings || updates.clock_settings;
      if (incomingClock && typeof incomingClock === 'object') {
        sharedClockSettings = { ...incomingClock, clockVersion: 2 };
      }

      const incomingFestival = updates.festivalGreeting || updates.festival_greeting;
      if (incomingFestival && typeof incomingFestival === 'object') {
        if (JSON.stringify(incomingFestival).length > 900_000) {
          return res.status(413).json({
            success: false,
            message: 'Festival greeting payload exceeds 900KB limit; please compress banner image.',
          });
        }
        sharedFestivalGreeting = {
          ...incomingFestival,
          updatedAt: incomingFestival.updatedAt || new Date().toISOString(),
        };
        lastFirestoreSyncAt = Date.now();
      }

      const incomingBranding = updates.branding;
      if (incomingBranding && typeof incomingBranding === 'object') {
        if (JSON.stringify(incomingBranding).length > 900_000) {
          return res.status(413).json({
            success: false,
            message: 'Branding payload exceeds 900KB limit; please compress logo image.',
          });
        }
        sharedBranding = {
          ...incomingBranding,
          updatedAt: new Date().toISOString(),
        };
        lastFirestoreSyncAt = Date.now();
      }

      return res.status(200).json({
        success: true,
        message: 'Sync state received',
        data: {
          ...responseState,
          ...updates,
          clockSettings: sharedClockSettings,
          festivalGreeting: sharedFestivalGreeting,
          branding: sharedBranding,
          deletedProductIds: sharedDeletedProductIds
        }
      });
    }

    return res.status(405).json({ success: false, message: `Method ${req.method} Not Allowed` });
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Server error' });
  }
}
