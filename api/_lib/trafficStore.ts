import { fetchWithTimeout } from './http.js';

const FIRESTORE_DOCUMENTS_BASE =
  'https://firestore.googleapis.com/v1/projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents';

export interface SiteTrafficDailyRecord {
  date: string; // YYYY-MM-DD (Asia/Dhaka)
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

export interface RecentTrafficEvent {
  id: string;
  type: 'visit' | 'download_apk' | 'download_ios';
  platform: 'web' | 'android' | 'ios';
  deviceLabel: string;
  source: string;
  timestamp: string;
  dateDhaka: string;
}

export interface SiteTrafficSummaryPayload {
  todayDateDhaka: string;
  today: SiteTrafficDailyRecord;
  totals: {
    totalVisitors: number;
    totalPageHits: number;
    totalApkDownloads: number;
    totalIosDownloads: number;
    totalAppDownloads: number;
  };
  dailyAnalytics: SiteTrafficDailyRecord[];
  recentEvents: RecentTrafficEvent[];
  updatedAt: string;
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_BN = ['জানু', 'ফেব', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toBnDigits(s: string | number): string {
  return String(s).replace(/\d/g, d => BN_DIGITS[Number(d)] ?? d);
}

export function getDhakaTrafficDateInfo(dateInput?: Date | string | number): {
  date: string;
  dateFormattedEn: string;
  dateFormattedBn: string;
} {
  const dt = dateInput ? new Date(dateInput) : new Date();
  const safeDt = Number.isNaN(dt.getTime()) ? new Date() : dt;

  let dateKey = '';
  try {
    dateKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(safeDt);
  } catch {
    dateKey = safeDt.toISOString().slice(0, 10);
  }

  const [yrStr, moStr, dayStr] = dateKey.split('-');
  const moIdx = Math.max(0, Math.min(11, (Number(moStr) || 1) - 1));
  const dd = dayStr || '01';
  const yyyy = yrStr || String(safeDt.getFullYear());

  return {
    date: dateKey,
    dateFormattedEn: `${dd} ${MONTHS_EN[moIdx]} ${yyyy}`,
    dateFormattedBn: `${toBnDigits(dd)} ${MONTHS_BN[moIdx]} ${toBnDigits(yyyy)}`,
  };
}

export function classifyDeviceFromUa(ua?: string, platformHint?: string): {
  platform: 'web' | 'android' | 'ios';
  deviceLabel: string;
} {
  const rawUa = String(ua || '');
  const isAndroidApp =
    platformHint === 'android_app' ||
    /MarketBDAndroidApp/i.test(rawUa) ||
    (platformHint === 'android' && /wv\)|MarketBDAndroidApp/i.test(rawUa));

  if (isAndroidApp) {
    return { platform: 'android', deviceLabel: 'Android App' };
  }
  if (platformHint === 'ios' || /iPhone|iPad|iPod/i.test(rawUa)) {
    return { platform: 'ios', deviceLabel: 'iPhone / iPad' };
  }
  if (/Android/i.test(rawUa)) {
    return { platform: 'web', deviceLabel: 'Android Browser' };
  }
  if (/Mobile/i.test(rawUa)) {
    return { platform: 'web', deviceLabel: 'Mobile Browser' };
  }
  return { platform: 'web', deviceLabel: 'Desktop / PC' };
}

export function isProbeDownloadRequest(req: any): boolean {
  const method = String(req?.method || 'GET').toUpperCase();
  if (method === 'HEAD' || method === 'OPTIONS') return true;
  const headers = req?.headers || {};
  if (headers['x-marketbd-apk-probe'] === '1') return true;
  const range = String(headers['range'] || '').toLowerCase().trim();
  if (range === 'bytes=0-3' || range === 'bytes=0-0') return true;
  const queryMode = String(
    Array.isArray(req?.query?.mode) ? req.query.mode[0] : (req?.query?.mode || '')
  ).toLowerCase();
  if (queryMode === 'status') return true;
  return false;
}

const dailyMap = new Map<string, SiteTrafficDailyRecord>();
const seenSessionsByDay = new Map<string, Set<string>>();
const recentDownloadDedupe = new Map<string, number>();
let recentEvents: RecentTrafficEvent[] = [];
const MAX_RECENT_EVENTS = 40;
const MAX_DAYS_RETAINED = 120;
const MAX_SESSIONS_PER_DAY = 50_000;

function makeEmptyDayRecord(dateInput?: Date | string | number): SiteTrafficDailyRecord {
  const info = getDhakaTrafficDateInfo(dateInput);
  return {
    date: info.date,
    dateFormattedEn: info.dateFormattedEn,
    dateFormattedBn: info.dateFormattedBn,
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

function getOrCreateDay(dateInput?: Date | string | number): SiteTrafficDailyRecord {
  const info = getDhakaTrafficDateInfo(dateInput);
  let cur = dailyMap.get(info.date);
  if (!cur) {
    cur = makeEmptyDayRecord(dateInput);
    dailyMap.set(info.date, cur);
    pruneOldTrafficDays(info.date);
  }
  return cur;
}

function pruneOldTrafficDays(currentDateKey: string): void {
  if (dailyMap.size > MAX_DAYS_RETAINED) {
    const keys = Array.from(dailyMap.keys()).sort();
    while (keys.length > MAX_DAYS_RETAINED) {
      const oldest = keys.shift();
      if (oldest) {
        dailyMap.delete(oldest);
        seenSessionsByDay.delete(oldest);
      }
    }
  }
  // Keep session dedupe sets only for today and yesterday
  for (const dayKey of seenSessionsByDay.keys()) {
    if (dayKey < currentDateKey && seenSessionsByDay.size > 2) {
      seenSessionsByDay.delete(dayKey);
    }
  }
}

function pushRecentEvent(event: RecentTrafficEvent): void {
  recentEvents = [event, ...recentEvents.filter(e => e.id !== event.id)].slice(0, MAX_RECENT_EVENTS);
}

function isTestRuntime(): boolean {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
}

async function persistDayDeltaToFirestoreREST(params: {
  day: SiteTrafficDailyRecord;
  deltas: {
    visitors?: number;
    pageHits?: number;
    webVisitors?: number;
    androidAppVisitors?: number;
    apkDownloads?: number;
    iosDownloads?: number;
    productViews?: number;
    phoneReveals?: number;
    chatsStarted?: number;
  };
  kind: 'visit' | 'download' | 'engagement';
}): Promise<void> {
  if (isTestRuntime()) return;

  const { day, deltas, kind } = params;
  const docName = `projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents/site_traffic/${day.date}`;

  const fields: Record<string, any> = {
    date: { stringValue: day.date },
    dateFormattedEn: { stringValue: day.dateFormattedEn },
    dateFormattedBn: { stringValue: day.dateFormattedBn },
    updatedAt: { stringValue: day.updatedAt },
  };
  const fieldPaths = ['date', 'dateFormattedEn', 'dateFormattedBn', 'updatedAt'];

  if (kind === 'visit' && day.lastVisitAt) {
    fields.lastVisitAt = { stringValue: day.lastVisitAt };
    fieldPaths.push('lastVisitAt');
  }
  if (kind === 'download' && day.lastDownloadAt && day.lastDownloadPlatform) {
    fields.lastDownloadAt = { stringValue: day.lastDownloadAt };
    fields.lastDownloadPlatform = { stringValue: day.lastDownloadPlatform };
    fieldPaths.push('lastDownloadAt', 'lastDownloadPlatform');
  }

  const counterKeys: (keyof typeof deltas)[] = [
    'visitors',
    'pageHits',
    'webVisitors',
    'androidAppVisitors',
    'apkDownloads',
    'iosDownloads',
    'productViews',
    'phoneReveals',
    'chatsStarted',
  ];

  const updateTransforms = counterKeys.map(key => ({
    fieldPath: key,
    increment: { integerValue: String(Math.max(0, Math.trunc(deltas[key] || 0))) },
  }));

  try {
    await fetchWithTimeout(
      `${FIRESTORE_DOCUMENTS_BASE}:commit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: docName,
                fields,
              },
              updateMask: { fieldPaths },
              updateTransforms,
            },
          ],
        }),
      },
      2500
    );
  } catch {
    // Non-fatal: Express sync state and client Firestore sync remain intact
  }
}

export function hydrateTrafficFromState(savedState?: any): void {
  if (!savedState || typeof savedState !== 'object') return;
  const days = Array.isArray(savedState.days) ? savedState.days : [];
  for (const raw of days) {
    if (!raw || typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) continue;
    const base = makeEmptyDayRecord(`${raw.date}T12:00:00+06:00`);
    const existing = dailyMap.get(raw.date);
    dailyMap.set(raw.date, {
      ...base,
      visitors: Math.max(existing?.visitors || 0, Number(raw.visitors) || 0),
      pageHits: Math.max(existing?.pageHits || 0, Number(raw.pageHits) || 0),
      webVisitors: Math.max(existing?.webVisitors || 0, Number(raw.webVisitors) || 0),
      androidAppVisitors: Math.max(existing?.androidAppVisitors || 0, Number(raw.androidAppVisitors) || 0),
      apkDownloads: Math.max(existing?.apkDownloads || 0, Number(raw.apkDownloads) || 0),
      iosDownloads: Math.max(existing?.iosDownloads || 0, Number(raw.iosDownloads) || 0),
      productViews: Math.max(existing?.productViews || 0, Number(raw.productViews) || 0),
      phoneReveals: Math.max(existing?.phoneReveals || 0, Number(raw.phoneReveals) || 0),
      chatsStarted: Math.max(existing?.chatsStarted || 0, Number(raw.chatsStarted) || 0),
      lastVisitAt: raw.lastVisitAt || existing?.lastVisitAt || null,
      lastDownloadAt: raw.lastDownloadAt || existing?.lastDownloadAt || null,
      lastDownloadPlatform: raw.lastDownloadPlatform || existing?.lastDownloadPlatform || null,
      updatedAt: raw.updatedAt || existing?.updatedAt || base.updatedAt,
    });
  }

  if (Array.isArray(savedState.recentEvents)) {
    const mergedMap = new Map<string, RecentTrafficEvent>();
    [...savedState.recentEvents, ...recentEvents].forEach((ev: any) => {
      if (ev && ev.id && ev.timestamp && !mergedMap.has(ev.id)) {
        mergedMap.set(ev.id, ev);
      }
    });
    recentEvents = Array.from(mergedMap.values())
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .slice(0, MAX_RECENT_EVENTS);
  }
}

export function exportTrafficStateForPersistence(): {
  days: SiteTrafficDailyRecord[];
  recentEvents: RecentTrafficEvent[];
} {
  const days = Array.from(dailyMap.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_DAYS_RETAINED);
  return {
    days,
    recentEvents: recentEvents.slice(0, MAX_RECENT_EVENTS),
  };
}

export function recordSiteVisit(input: {
  sessionId: string;
  platform?: string;
  ua?: string;
  source?: string;
  now?: number;
}): { countedUnique: boolean; summary: SiteTrafficSummaryPayload } {
  const nowMs = input.now ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const day = getOrCreateDay(nowMs);
  const cleanSession = String(input.sessionId || '').trim().slice(0, 128);
  const device = classifyDeviceFromUa(input.ua, input.platform);

  let daySessions = seenSessionsByDay.get(day.date);
  if (!daySessions) {
    daySessions = new Set<string>();
    seenSessionsByDay.set(day.date, daySessions);
  }

  let isNewDailyVisitor = false;
  if (cleanSession && !daySessions.has(cleanSession) && daySessions.size < MAX_SESSIONS_PER_DAY) {
    daySessions.add(cleanSession);
    isNewDailyVisitor = true;
    day.visitors += 1;
    if (device.platform === 'android') {
      day.androidAppVisitors += 1;
    } else {
      day.webVisitors += 1;
    }
  }

  day.pageHits += 1;
  day.lastVisitAt = nowIso;
  day.updatedAt = nowIso;
  dailyMap.set(day.date, day);

  if (isNewDailyVisitor) {
    pushRecentEvent({
      id: `vis_${day.date}_${cleanSession.slice(0, 24)}_${nowMs}`,
      type: 'visit',
      platform: device.platform,
      deviceLabel: device.deviceLabel,
      source: String(input.source || 'homepage').slice(0, 60),
      timestamp: nowIso,
      dateDhaka: day.date,
    });
  }

  void persistDayDeltaToFirestoreREST({
    day,
    kind: 'visit',
    deltas: {
      visitors: isNewDailyVisitor ? 1 : 0,
      pageHits: 1,
      webVisitors: isNewDailyVisitor && device.platform !== 'android' ? 1 : 0,
      androidAppVisitors: isNewDailyVisitor && device.platform === 'android' ? 1 : 0,
    },
  });

  return {
    countedUnique: isNewDailyVisitor,
    summary: getTrafficSummary({ now: nowMs }),
  };
}

export function recordSiteEngagement(input: {
  metric: 'productViews' | 'phoneReveals' | 'chatsStarted';
  now?: number;
}): SiteTrafficSummaryPayload {
  const nowMs = input.now ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const day = getOrCreateDay(nowMs);
  day[input.metric] = (day[input.metric] || 0) + 1;
  day.updatedAt = nowIso;
  dailyMap.set(day.date, day);

  void persistDayDeltaToFirestoreREST({
    day,
    kind: 'engagement',
    deltas: {
      [input.metric]: 1,
    },
  });

  return getTrafficSummary({ now: nowMs });
}

export function recordAppDownload(input: {
  platform: 'android' | 'ios';
  source?: string;
  ua?: string;
  dedupeKey?: string;
  now?: number;
}): { counted: boolean; summary: SiteTrafficSummaryPayload } {
  const nowMs = input.now ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cleanPlatform: 'android' | 'ios' = input.platform === 'ios' ? 'ios' : 'android';

  // Deduplicate rapid double-triggers (e.g. client + redirect hop) within 5 seconds
  const dedupe = input.dedupeKey ? `${cleanPlatform}:${input.dedupeKey}` : '';
  if (dedupe) {
    const prevMs = recentDownloadDedupe.get(dedupe) || 0;
    if (nowMs - prevMs < 5000) {
      return { counted: false, summary: getTrafficSummary({ now: nowMs }) };
    }
    recentDownloadDedupe.set(dedupe, nowMs);
    if (recentDownloadDedupe.size > 1000) {
      for (const [k, ts] of recentDownloadDedupe.entries()) {
        if (nowMs - ts > 15_000) recentDownloadDedupe.delete(k);
      }
    }
  }

  const day = getOrCreateDay(nowMs);
  if (cleanPlatform === 'ios') {
    day.iosDownloads += 1;
  } else {
    day.apkDownloads += 1;
  }
  day.lastDownloadAt = nowIso;
  day.lastDownloadPlatform = cleanPlatform;
  day.updatedAt = nowIso;
  dailyMap.set(day.date, day);

  const device = classifyDeviceFromUa(input.ua, cleanPlatform);
  pushRecentEvent({
    id: `dl_${cleanPlatform}_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
    type: cleanPlatform === 'ios' ? 'download_ios' : 'download_apk',
    platform: cleanPlatform,
    deviceLabel: device.deviceLabel,
    source: String(input.source || 'direct_link').slice(0, 60),
    timestamp: nowIso,
    dateDhaka: day.date,
  });

  void persistDayDeltaToFirestoreREST({
    day,
    kind: 'download',
    deltas: {
      apkDownloads: cleanPlatform === 'android' ? 1 : 0,
      iosDownloads: cleanPlatform === 'ios' ? 1 : 0,
    },
  });

  return {
    counted: true,
    summary: getTrafficSummary({ now: nowMs }),
  };
}

export function getTrafficSummary(options: { daysLimit?: number; now?: number } = {}): SiteTrafficSummaryPayload {
  const nowMs = options.now ?? Date.now();
  const limit = Math.max(1, Math.min(365, options.daysLimit ?? 90));
  const todayInfo = getDhakaTrafficDateInfo(nowMs);
  const todayRecord = dailyMap.get(todayInfo.date) || makeEmptyDayRecord(nowMs);

  const allDays = Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date));
  let totalVisitors = 0;
  let totalPageHits = 0;
  let totalApkDownloads = 0;
  let totalIosDownloads = 0;

  for (const d of allDays) {
    totalVisitors += d.visitors || 0;
    totalPageHits += d.pageHits || 0;
    totalApkDownloads += d.apkDownloads || 0;
    totalIosDownloads += d.iosDownloads || 0;
  }

  return {
    todayDateDhaka: todayInfo.date,
    today: { ...todayRecord },
    totals: {
      totalVisitors,
      totalPageHits,
      totalApkDownloads,
      totalIosDownloads,
      totalAppDownloads: totalApkDownloads + totalIosDownloads,
    },
    dailyAnalytics: allDays.slice(0, limit).map(d => ({ ...d })),
    recentEvents: recentEvents.slice(0, MAX_RECENT_EVENTS),
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function clearTrafficStoreForTest(): void {
  dailyMap.clear();
  seenSessionsByDay.clear();
  recentDownloadDedupe.clear();
  recentEvents = [];
}
