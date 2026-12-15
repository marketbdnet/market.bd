import { limit } from 'firebase/firestore';
import {
  collection,
  db,
  getDocs,
  handleFirestoreError,
  isFirebaseAdminUser,
  isFirestoreQuotaExceeded,
  OperationType,
  query,
} from '../lib/firebase';
import { getApiAuthHeaders } from '../utils/authOwnership';
import { getDhakaDateKey } from './bannerAdService';

export interface SiteTrafficDay {
  date: string;
  dateFormattedEn: string;
  dateFormattedBn: string;
  visitors: number;
  pageHits: number;
  webVisitors: number;
  androidAppVisitors: number;
  apkDownloads: number;
  iosDownloads: number;
  productViews: number;
  phoneReveals: number;
  chatsStarted: number;
  lastVisitAt: string | null;
  lastDownloadAt: string | null;
  lastDownloadPlatform: 'android' | 'ios' | null;
  updatedAt: string;
}

export interface SiteTrafficRecentEvent {
  id: string;
  type: 'visit' | 'download_apk' | 'download_ios';
  platform: 'web' | 'android' | 'ios';
  deviceLabel: string;
  source: string;
  timestamp: string;
  dateDhaka: string;
}

export interface SiteTrafficSummary {
  todayDateDhaka: string;
  today: SiteTrafficDay;
  totals: {
    totalVisitors: number;
    totalPageHits: number;
    totalApkDownloads: number;
    totalIosDownloads: number;
    totalAppDownloads: number;
  };
  dailyAnalytics: SiteTrafficDay[];
  recentEvents: SiteTrafficRecentEvent[];
  updatedAt: string;
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_BN = ['জানু', 'ফেব', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function formatDhakaDateLabels(dateKey: string): { dateFormattedEn: string; dateFormattedBn: string } {
  const [yrStr, moStr, dayStr] = dateKey.split('-');
  const moIdx = Math.max(0, Math.min(11, (Number(moStr) || 1) - 1));
  const dd = dayStr || '01';
  const yyyy = yrStr || String(new Date().getFullYear());
  const toBn = (s: string) => s.replace(/\d/g, d => BN_DIGITS[Number(d)] ?? d);
  return {
    dateFormattedEn: `${dd} ${MONTHS_EN[moIdx]} ${yyyy}`,
    dateFormattedBn: `${toBn(dd)} ${MONTHS_BN[moIdx]} ${toBn(yyyy)}`,
  };
}

export function createEmptyTrafficDay(dateKey = getDhakaDateKey()): SiteTrafficDay {
  const labels = formatDhakaDateLabels(dateKey);
  return {
    date: dateKey,
    ...labels,
    visitors: 0,
    pageHits: 0,
    webVisitors: 0,
    androidAppVisitors: 0,
    apkDownloads: 0,
    iosDownloads: 0,
    productViews: 0,
    phoneReveals: 0,
    chatsStarted: 0,
    lastVisitAt: null,
    lastDownloadAt: null,
    lastDownloadPlatform: null,
    updatedAt: new Date().toISOString(),
  };
}

function sendKeepalivePost(payload: Record<string, any>): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const queued = navigator.sendBeacon(
        '/api/traffic',
        new Blob([serialized], { type: 'application/json' })
      );
      if (queued) return;
    }
  } catch {
    // Fall back to fetch keepalive below
  }
  try {
    fetch('/api/traffic', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: serialized,
    }).catch(() => {});
  } catch {
    // Ignore client network failures
  }
}

export function notifyExternalAppDownload(
  platform: 'android' | 'ios',
  source = 'website_button'
): void {
  sendKeepalivePost({
    action: 'download',
    platform,
    source,
    dedupeKey: `client_${platform}_${Math.floor(Date.now() / 4000)}`,
  });
}

export function trackServerEngagement(
  metric: 'productViews' | 'phoneReveals' | 'chatsStarted'
): void {
  sendKeepalivePost({
    action: 'engagement',
    metric,
  });
}

export async function trackSiteVisitOncePerDay(params: {
  sessionId: string;
  platform: 'web' | 'android';
  source?: string;
}): Promise<SiteTrafficSummary | null> {
  if (typeof window === 'undefined') return null;
  const todayKey = getDhakaDateKey();
  const dedupeKey = `marketbd_visit_sent_${todayKey}`;
  try {
    if (window.sessionStorage.getItem(dedupeKey) === '1') {
      return null;
    }
  } catch {
    // Continue even if sessionStorage is restricted
  }

  try {
    const res = await fetch('/api/traffic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'visit',
        sessionId: params.sessionId,
        platform: params.platform,
        source: params.source || 'homepage',
      }),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (json?.ok) {
      try {
        window.sessionStorage.setItem(dedupeKey, '1');
      } catch {}
      return {
        todayDateDhaka: json.todayDateDhaka || todayKey,
        today: json.today || createEmptyTrafficDay(todayKey),
        totals: json.totals || {
          totalVisitors: 0,
          totalPageHits: 0,
          totalApkDownloads: 0,
          totalIosDownloads: 0,
          totalAppDownloads: 0,
        },
        dailyAnalytics: Array.isArray(json.dailyAnalytics) ? json.dailyAnalytics : [],
        recentEvents: Array.isArray(json.recentEvents) ? json.recentEvents : [],
        updatedAt: json.updatedAt || new Date().toISOString(),
      };
    }
  } catch {
    // Non-blocking
  }
  return null;
}

export function mergeSiteTrafficDays(
  primary: SiteTrafficDay[],
  secondary: SiteTrafficDay[]
): SiteTrafficDay[] {
  const merged = new Map<string, SiteTrafficDay>();
  const absorb = (row: Partial<SiteTrafficDay> | null | undefined) => {
    if (!row || typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return;
    const base = merged.get(row.date) || createEmptyTrafficDay(row.date);
    const prevDownloadTs = base.lastDownloadAt ? Date.parse(base.lastDownloadAt) : 0;
    const nextDownloadTs = row.lastDownloadAt ? Date.parse(row.lastDownloadAt) : 0;
    const useNextDownload = nextDownloadTs >= prevDownloadTs;
    const prevVisitTs = base.lastVisitAt ? Date.parse(base.lastVisitAt) : 0;
    const nextVisitTs = row.lastVisitAt ? Date.parse(row.lastVisitAt) : 0;

    merged.set(row.date, {
      ...base,
      dateFormattedEn: row.dateFormattedEn || base.dateFormattedEn,
      dateFormattedBn: row.dateFormattedBn || base.dateFormattedBn,
      visitors: Math.max(base.visitors || 0, Number(row.visitors) || 0),
      pageHits: Math.max(base.pageHits || 0, Number(row.pageHits) || 0),
      webVisitors: Math.max(base.webVisitors || 0, Number(row.webVisitors) || 0),
      androidAppVisitors: Math.max(base.androidAppVisitors || 0, Number(row.androidAppVisitors) || 0),
      apkDownloads: Math.max(base.apkDownloads || 0, Number(row.apkDownloads) || 0),
      iosDownloads: Math.max(base.iosDownloads || 0, Number(row.iosDownloads) || 0),
      productViews: Math.max(base.productViews || 0, Number(row.productViews) || 0),
      phoneReveals: Math.max(base.phoneReveals || 0, Number(row.phoneReveals) || 0),
      chatsStarted: Math.max(base.chatsStarted || 0, Number(row.chatsStarted) || 0),
      lastVisitAt: nextVisitTs >= prevVisitTs ? (row.lastVisitAt || base.lastVisitAt) : base.lastVisitAt,
      lastDownloadAt: useNextDownload ? (row.lastDownloadAt || base.lastDownloadAt) : base.lastDownloadAt,
      lastDownloadPlatform: useNextDownload
        ? (row.lastDownloadPlatform || base.lastDownloadPlatform)
        : base.lastDownloadPlatform,
      updatedAt: row.updatedAt || base.updatedAt,
    });
  };

  primary.forEach(absorb);
  secondary.forEach(absorb);
  return Array.from(merged.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export async function fetchSiteTrafficSummary(daysLimit = 90): Promise<SiteTrafficSummary | null> {
  const todayKey = getDhakaDateKey();
  let serverDays: SiteTrafficDay[] = [];
  let recentEvents: SiteTrafficRecentEvent[] = [];
  let updatedAt = new Date().toISOString();
  let gotAnySource = false;

  try {
    const res = await fetch(`/api/traffic?days=${Math.max(1, Math.min(365, daysLimit))}`, {
      cache: 'no-store',
      headers: getApiAuthHeaders(null, false),
    });
    if (res.ok) {
      const json = await res.json().catch(() => null);
      if (json?.ok) {
        gotAnySource = true;
        if (Array.isArray(json.dailyAnalytics)) {
          serverDays = json.dailyAnalytics;
        }
        if (json.today && typeof json.today.date === 'string') {
          serverDays = mergeSiteTrafficDays(serverDays, [json.today]);
        }
        if (Array.isArray(json.recentEvents)) {
          recentEvents = json.recentEvents;
        }
        if (typeof json.updatedAt === 'string') {
          updatedAt = json.updatedAt;
        }
      }
    }
  } catch {
    // Ignore transient network errors
  }

  let firestoreDays: SiteTrafficDay[] = [];
  if (!isFirestoreQuotaExceeded() && isFirebaseAdminUser()) {
    const pathForList = 'site_traffic';
    try {
      const snap = await getDocs(query(collection(db, pathForList), limit(Math.min(120, daysLimit))));
      gotAnySource = true;
      snap.forEach(docSnap => {
        const d = docSnap.data() as Partial<SiteTrafficDay>;
        firestoreDays.push({
          ...createEmptyTrafficDay(d.date || docSnap.id),
          ...d,
          date: d.date || docSnap.id,
        });
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.LIST, pathForList);
      } catch {
        // Already logged cleanly via handleFirestoreError; keep server telemetry intact
      }
    }
  }

  if (!gotAnySource) return null;

  const mergedDays = mergeSiteTrafficDays(serverDays, firestoreDays);
  const today = mergedDays.find(d => d.date === todayKey) || createEmptyTrafficDay(todayKey);

  let totalVisitors = 0;
  let totalPageHits = 0;
  let totalApkDownloads = 0;
  let totalIosDownloads = 0;
  for (const d of mergedDays) {
    totalVisitors += d.visitors || 0;
    totalPageHits += d.pageHits || 0;
    totalApkDownloads += d.apkDownloads || 0;
    totalIosDownloads += d.iosDownloads || 0;
  }

  return {
    todayDateDhaka: todayKey,
    today,
    totals: {
      totalVisitors,
      totalPageHits,
      totalApkDownloads,
      totalIosDownloads,
      totalAppDownloads: totalApkDownloads + totalIosDownloads,
    },
    dailyAnalytics: mergedDays.slice(0, daysLimit),
    recentEvents,
    updatedAt,
  };
}
