import { fetchWithTimeout } from './http.js';

const FIRESTORE_BASE_URL =
  'https://firestore.googleapis.com/v1/projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents';

export interface BannerAdServerRecord {
  id: string;
  title: string;
  subtitle?: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  posterUrl?: string;
  mobileMediaUrl?: string;
  linkUrl?: string;
  openInNewTab?: boolean;
  ctaLabelBn?: string;
  ctaLabelEn?: string;
  badgeTextBn?: string;
  badgeTextEn?: string;
  backgroundColor?: string;
  placement: 'homepage_above_welcome';
  isActive: boolean;
  priorityOrder: number;
  startAt?: string;
  endAt?: string;
  autoplay?: boolean;
  muted?: boolean;
  loop?: boolean;
  durationSeconds?: number;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface BannerAnalyticServerRecord {
  id: string;
  bannerId: string;
  date: string;
  views: number;
  uniqueViews: number;
  clicks: number;
  webViews: number;
  androidViews: number;
  updatedAt: string;
}

let cachedBanners: BannerAdServerRecord[] = [];
let cachedRotation: Record<string, any> = {
  rotationIntervalSec: 6,
  pauseOnHover: true,
  showSponsoredLabel: true,
  showArrows: true,
  showDots: true,
};
const analyticsMap = new Map<string, BannerAnalyticServerRecord>();
let lastBannerHydrateAt = 0;

function decodeVal(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) return (val.arrayValue?.values || []).map(decodeVal);
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const k of Object.keys(fields)) out[k] = decodeVal(fields[k]);
    return out;
  }
  return val;
}

function decodeFirestoreFields(fields: Record<string, any> = {}): any {
  const out: Record<string, any> = {};
  for (const k of Object.keys(fields)) out[k] = decodeVal(fields[k]);
  return out;
}

export async function hydrateBannersFromFirestore(force = false): Promise<void> {
  const now = Date.now();
  if (!force && lastBannerHydrateAt > 0 && now - lastBannerHydrateAt < 15_000) {
    return;
  }
  try {
    const [adsRes, rotRes] = await Promise.all([
      fetchWithTimeout(`${FIRESTORE_BASE_URL}/banner_ads?pageSize=50`, {}, 2500).catch(() => null),
      fetchWithTimeout(`${FIRESTORE_BASE_URL}/settings/banner_rotation`, {}, 2500).catch(() => null),
    ]);

    if (adsRes && adsRes.ok) {
      const json: any = await adsRes.json().catch(() => null);
      if (Array.isArray(json?.documents)) {
        const remoteList: BannerAdServerRecord[] = json.documents
          .map((d: any) => decodeFirestoreFields(d.fields || {}))
          .filter((b: any) => b && b.id && b.mediaUrl);
        if (remoteList.length > 0 || cachedBanners.length === 0) {
          cachedBanners = remoteList.sort(
            (a, b) => (Number(a.priorityOrder) || 0) - (Number(b.priorityOrder) || 0)
          );
        }
      }
    }

    if (rotRes && rotRes.ok) {
      const rotJson: any = await rotRes.json().catch(() => null);
      const val = decodeVal(rotJson?.fields?.value);
      if (val && typeof val === 'object') {
        cachedRotation = { ...cachedRotation, ...val };
      }
    }

    lastBannerHydrateAt = now;
  } catch {
    // Non-fatal fallback to in-memory cache
  }
}

export function getServerBannersState() {
  return {
    banners: cachedBanners,
    rotationSettings: cachedRotation,
    updatedAt: new Date().toISOString(),
  };
}

export function upsertServerBanner(banner: BannerAdServerRecord) {
  if (!banner || !banner.id) return;
  const idx = cachedBanners.findIndex(b => b.id === banner.id);
  if (idx >= 0) {
    cachedBanners[idx] = banner;
  } else {
    cachedBanners.unshift(banner);
  }
  cachedBanners.sort((a, b) => (Number(a.priorityOrder) || 0) - (Number(b.priorityOrder) || 0));
}

export function deleteServerBanner(bannerId: string) {
  cachedBanners = cachedBanners.filter(b => b.id !== bannerId);
}

export function setServerBannerRotation(rotation: Record<string, any>) {
  cachedRotation = { ...cachedRotation, ...rotation };
}

export function trackServerBannerEvent(params: {
  bannerId: string;
  date: string;
  eventType: 'impression' | 'click';
  isUnique?: boolean;
  platform?: 'web' | 'android';
}) {
  const { bannerId, date, eventType, isUnique, platform } = params;
  if (!bannerId || !date) return;
  const statId = `${bannerId}_${date}`;
  const nowIso = new Date().toISOString();
  const cur = analyticsMap.get(statId) || {
    id: statId,
    bannerId,
    date,
    views: 0,
    uniqueViews: 0,
    clicks: 0,
    webViews: 0,
    androidViews: 0,
    updatedAt: nowIso,
  };
  if (eventType === 'impression') {
    cur.views += 1;
    if (isUnique) cur.uniqueViews += 1;
    if (platform === 'android') cur.androidViews += 1;
    else cur.webViews += 1;
  } else if (eventType === 'click') {
    cur.clicks += 1;
  }
  cur.updatedAt = nowIso;
  analyticsMap.set(statId, cur);
}

export function getServerBannerAnalytics(): BannerAnalyticServerRecord[] {
  return Array.from(analyticsMap.values()).sort((a, b) => b.date.localeCompare(a.date));
}
