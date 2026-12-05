import {
  BannerAdItem,
  BannerComputedStatus,
  BannerDailyStat,
  BannerRotationSettings,
  DEFAULT_BANNER_ROTATION_SETTINGS,
} from '../types/bannerAd';
import {
  auth,
  collection,
  db,
  deleteDoc,
  doc,
  getDocs,
  increment,
  isFirebaseAdminUser,
  isFirestoreQuotaExceeded,
  isValidFirestoreDocId,
  makeSafeFirestoreId,
  onSnapshot,
  safeFirestoreSetDoc,
  sanitizeFirestoreData,
  setDoc,
} from '../lib/firebase';
import { getApiAuthHeaders } from '../utils/authOwnership';
import { storage } from '../utils/storage';

const BANNER_COLLECTION = 'banner_ads';
const BANNER_ANALYTICS_COLLECTION = 'banner_analytics';
const LOCAL_BANNERS_KEY = 'marketbd_banner_ads_cache_v1';
const LOCAL_ROTATION_KEY = 'marketbd_banner_rotation_v1';
const LOCAL_ANALYTICS_KEY = 'marketbd_banner_analytics_v1';

export function getDhakaDateKey(dateInput?: Date | string | number): string {
  try {
    const dt = dateInput ? new Date(dateInput) : new Date();
    if (Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    }
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function computeBannerStatus(banner: BannerAdItem, nowMs: number = Date.now()): BannerComputedStatus {
  if (!banner.isActive) return 'paused';
  if (banner.startAt) {
    const startMs = Date.parse(banner.startAt);
    if (!Number.isNaN(startMs) && startMs > nowMs) return 'scheduled';
  }
  if (banner.endAt) {
    const endMs = Date.parse(banner.endAt);
    if (!Number.isNaN(endMs) && endMs < nowMs) return 'expired';
  }
  return 'active';
}

export function getEligibleActiveBanners(
  banners: BannerAdItem[],
  nowMs: number = Date.now()
): BannerAdItem[] {
  return (banners || [])
    .filter(b => b && b.mediaUrl && b.mediaUrl.trim() && computeBannerStatus(b, nowMs) === 'active')
    .sort((a, b) => {
      const orderDiff = (Number(a.priorityOrder) || 0) - (Number(b.priorityOrder) || 0);
      if (orderDiff !== 0) return orderDiff;
      return Date.parse(b.updatedAt || b.createdAt || '') - Date.parse(a.updatedAt || a.createdAt || '');
    });
}

export function readCachedBanners(): BannerAdItem[] {
  try {
    const raw = storage.getItem(LOCAL_BANNERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCachedBanners(banners: BannerAdItem[]): void {
  try {
    storage.setItem(LOCAL_BANNERS_KEY, JSON.stringify(banners));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marketbd:banners_updated'));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function readCachedRotationSettings(): BannerRotationSettings {
  try {
    const raw = storage.getItem(LOCAL_ROTATION_KEY);
    if (!raw) return DEFAULT_BANNER_ROTATION_SETTINGS;
    return { ...DEFAULT_BANNER_ROTATION_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_BANNER_ROTATION_SETTINGS;
  }
}

export function writeCachedRotationSettings(settings: BannerRotationSettings): void {
  try {
    storage.setItem(LOCAL_ROTATION_KEY, JSON.stringify(settings));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marketbd:banners_updated'));
    }
  } catch {}
}

export function readCachedBannerAnalytics(): BannerDailyStat[] {
  try {
    const raw = storage.getItem(LOCAL_ANALYTICS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCachedBannerAnalytics(stats: BannerDailyStat[]): void {
  try {
    storage.setItem(LOCAL_ANALYTICS_KEY, JSON.stringify(stats));
  } catch {}
}

export async function fetchBannersFromServer(): Promise<{
  banners: BannerAdItem[];
  rotationSettings: BannerRotationSettings;
} | null> {
  try {
    const res = await fetch('/api/banners', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (json && json.success && json.data) {
      const banners = Array.isArray(json.data.banners) ? json.data.banners : [];
      const rotationSettings = {
        ...DEFAULT_BANNER_ROTATION_SETTINGS,
        ...(json.data.rotationSettings || {}),
      };
      writeCachedBanners(banners);
      writeCachedRotationSettings(rotationSettings);
      return { banners, rotationSettings };
    }
  } catch {}
  return null;
}

export function subscribePublicBanners(
  onUpdate: (payload: { banners: BannerAdItem[]; rotationSettings: BannerRotationSettings }) => void
): () => void {
  let latestBanners = readCachedBanners();
  let latestRotation = readCachedRotationSettings();
  let active = true;

  onUpdate({ banners: latestBanners, rotationSettings: latestRotation });

  // Server fetch for non-Firestore or cross-origin speed
  fetchBannersFromServer().then(res => {
    if (!active || !res) return;
    if (res.banners.length > 0 || latestBanners.length === 0) {
      latestBanners = res.banners;
      latestRotation = res.rotationSettings;
      onUpdate({ banners: latestBanners, rotationSettings: latestRotation });
    }
  });

  const unsubs: (() => void)[] = [];
  try {
    const unsubAds = onSnapshot(
      collection(db, BANNER_COLLECTION),
      snapshot => {
        if (!active) return;
        const list: BannerAdItem[] = [];
        snapshot.forEach(d => {
          const data = d.data() as BannerAdItem;
          if (data && data.id) list.push(data);
        });
        latestBanners = list.sort((a, b) => (a.priorityOrder || 0) - (b.priorityOrder || 0));
        writeCachedBanners(latestBanners);
        onUpdate({ banners: latestBanners, rotationSettings: latestRotation });
      },
      () => {}
    );
    unsubs.push(unsubAds);

    const unsubRot = onSnapshot(
      doc(db, 'settings', 'banner_rotation'),
      snap => {
        if (!active || !snap.exists()) return;
        const val = snap.data()?.value || snap.data();
        if (val && typeof val === 'object') {
          latestRotation = { ...DEFAULT_BANNER_ROTATION_SETTINGS, ...val };
          writeCachedRotationSettings(latestRotation);
          onUpdate({ banners: latestBanners, rotationSettings: latestRotation });
        }
      },
      () => {}
    );
    unsubs.push(unsubRot);
  } catch {}

  const handleLocalEvt = () => {
    if (!active) return;
    onUpdate({
      banners: readCachedBanners(),
      rotationSettings: readCachedRotationSettings(),
    });
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('marketbd:banners_updated', handleLocalEvt);
  }

  return () => {
    active = false;
    unsubs.forEach(u => {
      try {
        u();
      } catch {}
    });
    if (typeof window !== 'undefined') {
      window.removeEventListener('marketbd:banners_updated', handleLocalEvt);
    }
  };
}

export async function saveBannerAd(
  bannerInput: Omit<BannerAdItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string; createdAt?: string }
): Promise<{ success: boolean; banner?: BannerAdItem; error?: string }> {
  const now = new Date().toISOString();
  const id = isValidFirestoreDocId(bannerInput.id)
    ? bannerInput.id
    : makeSafeFirestoreId(`ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 'ban');

  const banner: BannerAdItem = {
    ...bannerInput,
    id,
    title: String(bannerInput.title || 'Banner Ad').trim().slice(0, 160),
    subtitle: bannerInput.subtitle ? String(bannerInput.subtitle).trim().slice(0, 240) : undefined,
    mediaType: bannerInput.mediaType === 'video' ? 'video' : 'image',
    mediaUrl: String(bannerInput.mediaUrl || '').trim(),
    posterUrl: bannerInput.posterUrl ? String(bannerInput.posterUrl).trim() : undefined,
    mobileMediaUrl: bannerInput.mobileMediaUrl ? String(bannerInput.mobileMediaUrl).trim() : undefined,
    linkUrl: bannerInput.linkUrl ? String(bannerInput.linkUrl).trim().slice(0, 500) : undefined,
    ctaLabelBn: bannerInput.ctaLabelBn ? String(bannerInput.ctaLabelBn).trim().slice(0, 60) : undefined,
    ctaLabelEn: bannerInput.ctaLabelEn ? String(bannerInput.ctaLabelEn).trim().slice(0, 60) : undefined,
    badgeTextBn: bannerInput.badgeTextBn ? String(bannerInput.badgeTextBn).trim().slice(0, 40) : undefined,
    badgeTextEn: bannerInput.badgeTextEn ? String(bannerInput.badgeTextEn).trim().slice(0, 40) : undefined,
    placement: 'homepage_above_welcome',
    isActive: Boolean(bannerInput.isActive),
    priorityOrder: Number.isFinite(Number(bannerInput.priorityOrder)) ? Number(bannerInput.priorityOrder) : 1,
    autoplay: bannerInput.autoplay ?? true,
    muted: bannerInput.muted ?? true,
    loop: bannerInput.loop ?? true,
    durationSeconds: Number(bannerInput.durationSeconds) || 7,
    createdAt: bannerInput.createdAt || now,
    updatedAt: now,
    createdBy: auth.currentUser?.email || bannerInput.createdBy || 'admin',
  };

  if (!banner.mediaUrl) {
    return { success: false, error: 'Banner media URL or uploaded asset is required.' };
  }

  if (banner.mediaUrl.length > 840_000) {
    return {
      success: false,
      error: 'Media payload exceeds safe limit. Use Firebase Storage upload or compressed image/URL.',
    };
  }

  const current = readCachedBanners();
  const existsIdx = current.findIndex(b => b.id === banner.id);
  const nextList = existsIdx >= 0
    ? current.map(b => (b.id === banner.id ? banner : b))
    : [banner, ...current];
  writeCachedBanners(nextList);

  let firestoreSaved = false;
  if (!isFirestoreQuotaExceeded() && isFirebaseAdminUser(auth.currentUser)) {
    firestoreSaved = await safeFirestoreSetDoc(
      doc(db, BANNER_COLLECTION, banner.id),
      sanitizeFirestoreData(banner)
    );
  }

  let serverSaved = false;
  try {
    const res = await fetch('/api/banners', {
      method: 'POST',
      headers: getApiAuthHeaders(null),
      body: JSON.stringify({ action: 'upsert', banner }),
    });
    serverSaved = res.ok;
  } catch {}

  if (!firestoreSaved && !serverSaved) {
    return {
      success: true,
      banner,
      error: 'Saved locally. Sign in with verified Google Admin or unlock Admin session for cloud sync.',
    };
  }

  return { success: true, banner };
}

export async function deleteBannerAd(bannerId: string): Promise<{ success: boolean }> {
  const nextList = readCachedBanners().filter(b => b.id !== bannerId);
  writeCachedBanners(nextList);

  if (!isFirestoreQuotaExceeded() && isFirebaseAdminUser(auth.currentUser) && isValidFirestoreDocId(bannerId)) {
    try {
      await deleteDoc(doc(db, BANNER_COLLECTION, bannerId));
    } catch {}
  }

  try {
    await fetch('/api/banners', {
      method: 'POST',
      headers: getApiAuthHeaders(null),
      body: JSON.stringify({ action: 'delete', bannerId }),
    });
  } catch {}

  return { success: true };
}

export async function saveBannerRotationSettings(
  settings: BannerRotationSettings
): Promise<{ success: boolean }> {
  const next: BannerRotationSettings = {
    ...DEFAULT_BANNER_ROTATION_SETTINGS,
    ...settings,
    rotationIntervalSec: Math.max(3, Math.min(30, Number(settings.rotationIntervalSec) || 6)),
    updatedAt: new Date().toISOString(),
  };
  writeCachedRotationSettings(next);

  if (!isFirestoreQuotaExceeded() && isFirebaseAdminUser(auth.currentUser)) {
    await safeFirestoreSetDoc(
      doc(db, 'settings', 'banner_rotation'),
      { value: sanitizeFirestoreData(next), updatedAt: next.updatedAt },
      { merge: true }
    );
  }

  try {
    await fetch('/api/banners', {
      method: 'POST',
      headers: getApiAuthHeaders(null),
      body: JSON.stringify({ action: 'rotation', rotationSettings: next }),
    });
  } catch {}

  return { success: true };
}

export function detectVisitorPlatform(): 'android' | 'web' {
  if (typeof window === 'undefined') return 'web';
  const isCapacitor = Boolean((window as any)?.Capacitor?.isNativePlatform?.());
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (isCapacitor || /wv\)|MarketBDApp/i.test(ua)) {
    return 'android';
  }
  return 'web';
}

export async function trackBannerEvent(
  bannerId: string,
  eventType: 'impression' | 'click'
): Promise<void> {
  if (!bannerId || !isValidFirestoreDocId(bannerId)) return;

  const dateKey = getDhakaDateKey();
  const statId = makeSafeFirestoreId(`${bannerId}_${dateKey}`, 'bstat');
  const platform = detectVisitorPlatform();
  const nowIso = new Date().toISOString();

  let isUniqueView = false;
  if (typeof window !== 'undefined' && eventType === 'impression') {
    try {
      const seenKey = `marketbd_banner_seen_${dateKey}_${bannerId}`;
      const viewThrottleKey = `marketbd_banner_vt_${bannerId}`;
      const lastViewMs = Number(window.sessionStorage.getItem(viewThrottleKey) || 0);
      if (Date.now() - lastViewMs < 20_000) {
        return; // Prevent rapid duplicate impression spam on re-renders
      }
      window.sessionStorage.setItem(viewThrottleKey, String(Date.now()));
      if (!window.sessionStorage.getItem(seenKey)) {
        isUniqueView = true;
        window.sessionStorage.setItem(seenKey, '1');
      }
    } catch {}
  }

  // Update local cache immediately
  const cached = readCachedBannerAnalytics();
  const idx = cached.findIndex(s => s.id === statId);
  if (idx >= 0) {
    const cur = cached[idx];
    cached[idx] = {
      ...cur,
      views: cur.views + (eventType === 'impression' ? 1 : 0),
      uniqueViews: cur.uniqueViews + (eventType === 'impression' && isUniqueView ? 1 : 0),
      clicks: cur.clicks + (eventType === 'click' ? 1 : 0),
      webViews: cur.webViews + (eventType === 'impression' && platform === 'web' ? 1 : 0),
      androidViews: cur.androidViews + (eventType === 'impression' && platform === 'android' ? 1 : 0),
      updatedAt: nowIso,
    };
  } else {
    cached.push({
      id: statId,
      bannerId,
      date: dateKey,
      views: eventType === 'impression' ? 1 : 0,
      uniqueViews: eventType === 'impression' && isUniqueView ? 1 : 0,
      clicks: eventType === 'click' ? 1 : 0,
      webViews: eventType === 'impression' && platform === 'web' ? 1 : 0,
      androidViews: eventType === 'impression' && platform === 'android' ? 1 : 0,
      updatedAt: nowIso,
    });
  }
  writeCachedBannerAnalytics(cached);

  // Server-side telemetry endpoint (always works for visitors)
  try {
    fetch('/api/banners?action=track', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bannerId,
        date: dateKey,
        eventType,
        isUnique: isUniqueView,
        platform,
      }),
    }).catch(() => {});
  } catch {}

  // Firestore atomic increment (runs safely when rules allow)
  if (!isFirestoreQuotaExceeded() && auth.currentUser) {
    try {
      await setDoc(
        doc(db, BANNER_ANALYTICS_COLLECTION, statId),
        {
          id: statId,
          bannerId,
          date: dateKey,
          views: increment(eventType === 'impression' ? 1 : 0),
          uniqueViews: increment(eventType === 'impression' && isUniqueView ? 1 : 0),
          clicks: increment(eventType === 'click' ? 1 : 0),
          webViews: increment(eventType === 'impression' && platform === 'web' ? 1 : 0),
          androidViews: increment(eventType === 'impression' && platform === 'android' ? 1 : 0),
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } catch {
      // Non-blocking
    }
  }
}

export async function fetchAllBannerAnalytics(): Promise<BannerDailyStat[]> {
  const localStats = readCachedBannerAnalytics();
  const merged = new Map<string, BannerDailyStat>();
  localStats.forEach(s => {
    if (s && s.id) merged.set(s.id, s);
  });

  // 1. Server aggregated stats
  try {
    const res = await fetch('/api/banners?action=analytics', {
      cache: 'no-store',
      headers: getApiAuthHeaders(null, false),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      const serverStats: BannerDailyStat[] = Array.isArray(json?.data) ? json.data : [];
      serverStats.forEach(s => {
        if (!s || !s.id) return;
        const prev = merged.get(s.id);
        merged.set(s.id, prev ? {
          ...s,
          views: Math.max(s.views || 0, prev.views || 0),
          uniqueViews: Math.max(s.uniqueViews || 0, prev.uniqueViews || 0),
          clicks: Math.max(s.clicks || 0, prev.clicks || 0),
          webViews: Math.max(s.webViews || 0, prev.webViews || 0),
          androidViews: Math.max(s.androidViews || 0, prev.androidViews || 0),
        } : s);
      });
    }
  } catch {}

  // 2. Firestore stats (admin only)
  if (!isFirestoreQuotaExceeded() && isFirebaseAdminUser(auth.currentUser)) {
    try {
      const snap = await getDocs(collection(db, BANNER_ANALYTICS_COLLECTION));
      snap.forEach(d => {
        const s = d.data() as BannerDailyStat;
        if (!s || !s.id) return;
        const prev = merged.get(s.id);
        merged.set(s.id, prev ? {
          ...s,
          views: Math.max(s.views || 0, prev.views || 0),
          uniqueViews: Math.max(s.uniqueViews || 0, prev.uniqueViews || 0),
          clicks: Math.max(s.clicks || 0, prev.clicks || 0),
          webViews: Math.max(s.webViews || 0, prev.webViews || 0),
          androidViews: Math.max(s.androidViews || 0, prev.androidViews || 0),
        } : s);
      });
    } catch {}
  }

  const out = Array.from(merged.values()).sort((a, b) => b.date.localeCompare(a.date));
  writeCachedBannerAnalytics(out);
  return out;
}
