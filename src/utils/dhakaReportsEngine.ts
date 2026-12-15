import { Product, ActivityLog, UserProfile } from '../types';
import { PaymentRecord } from '../types/payment';
import { BannerAdItem, BannerDailyStat } from '../types/bannerAd';
import { ChatReport, DailyAnalytics } from '../context/MarketContext';
import { AdminEnterpriseTelemetry } from '../hooks/useAdminEnterpriseTelemetry';
import {
  isProductPending,
  isProductPublicActive,
  isProductRejected,
  isProductSold,
} from './productStatus';
import { getDhakaDateKey } from '../services/bannerAdService';

export type ReportPeriodMode = 'daily' | 'monthly' | 'yearly' | 'custom';

export interface ReportFilterCriteria {
  period: ReportPeriodMode;
  dailyDate: string; // YYYY-MM-DD (Asia/Dhaka)
  monthlyMonth: string; // YYYY-MM (Asia/Dhaka)
  yearlyYear: string; // YYYY (Asia/Dhaka)
  customStartDate: string; // YYYY-MM-DD
  customEndDate: string; // YYYY-MM-DD
  categoryFilter: string; // 'all' or category name
  divisionFilter: string; // 'all' or division
  statusFilter: string; // 'all' | 'active' | 'pending' | 'rejected' | 'sold'
}

export interface NotificationDeliveryRecord {
  id: string;
  purpose?: string;
  channel?: string;
  recipient?: string;
  status?: string;
  provider?: string;
  createdAt?: string;
}

export interface SupportTicketSummaryRecord {
  id: string;
  tier?: string;
  status?: string;
  userName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReportGenerationInput {
  filter: ReportFilterCriteria;
  products: Product[];
  registeredUsers: UserProfile[];
  payments: PaymentRecord[];
  activityLogs: ActivityLog[];
  chatReports: ChatReport[];
  dailyAnalytics: DailyAnalytics[];
  notificationLogs: NotificationDeliveryRecord[];
  supportTickets: SupportTicketSummaryRecord[];
  banners: BannerAdItem[];
  bannerStats: BannerDailyStat[];
  telemetry: AdminEnterpriseTelemetry;
  onlineSessionTelemetry: {
    status: 'connected' | 'unavailable';
    customerOnlineCount: number;
    totalOnlineCount: number;
    adminOnlineCount: number;
    webOnlineCount: number;
    androidOnlineCount: number;
  };
  siteMaintenance: {
    isMaintenance?: boolean;
    isMasterLockdown?: boolean;
  };
}

export interface CategoryBreakdownRow {
  category: string;
  totalAds: number;
  activeAds: number;
  pendingAds: number;
  soldAds: number;
  totalViews: number;
}

export interface LocationBreakdownRow {
  division: string;
  adsCount: number;
  activeCount: number;
}

export interface PaymentMethodSummaryRow {
  method: string;
  paidCount: number;
  paidAmount: number;
  pendingCount: number;
  rejectedCount: number;
}

export interface BannerReportRow {
  bannerId: string;
  title: string;
  mediaType: string;
  status: string;
  views: number;
  uniqueViews: number;
  clicks: number;
  ctrPercent: number;
  webViews: number;
  androidViews: number;
}

export interface GeneratedDhakaReport {
  generatedAtIso: string;
  generatedAtDhakaLabel: string;
  rangeStartDate: string;
  rangeEndDate: string;
  periodLabel: string;
  executive: {
    totalAdsInPeriod: number;
    activeAdsInPeriod: number;
    pendingAdsInPeriod: number;
    rejectedAdsInPeriod: number;
    soldAdsInPeriod: number;
    newUsersInPeriod: number;
    verifiedRevenueInPeriod: number;
    paidTransactionsCount: number;
    pendingPaymentsCount: number;
    bannerViewsInPeriod: number;
    bannerUniqueViewsInPeriod: number;
    bannerClicksInPeriod: number;
    bannerCtrPercent: number;
    supportTicketsInPeriod: number;
    smsEmailDeliveriesInPeriod: number;
    abuseReportsCount: number;
    liveOnlineWebUsers: number | null;
    liveOnlineAndroidUsers: number | null;
    visitorsInPeriod: number;
    appDownloadsInPeriod: number;
  };
  adsReport: {
    totalMatchedAllTime: number;
    totalInPeriod: number;
    byStatus: { active: number; pending: number; rejected: number; sold: number };
    categories: CategoryBreakdownRow[];
    locations: LocationBreakdownRow[];
    filteredProductsSample: {
      id: string;
      title: string;
      category: string;
      division: string;
      price: number;
      status: string;
      views: number;
      postedAtDhaka: string;
    }[];
  };
  revenueReport: {
    verifiedTotalAmount: number;
    verifiedCount: number;
    pendingAmount: number;
    pendingCount: number;
    rejectedCount: number;
    averageVerifiedTicket: number | null;
    membershipRevenue: number | null; // Honest: Data Not Available (no persisted shop membership payments ledger)
    methods: PaymentMethodSummaryRow[];
    transactions: {
      paymentId: string;
      orderId: string;
      method: string;
      transactionId: string;
      amount: number;
      status: string;
      dateDhaka: string;
    }[];
  };
  usersReport: {
    totalRegisteredAllTime: number;
    newUsersInPeriod: number;
    verifiedUsersCount: number;
    blockedUsersCount: number;
    providers: { google: number; phone: number; email: number; other: number };
    historicalDailyWebVsAndroidTraffic: string; // Honest unavailability marker
    businessMembershipLedgerStatus: string; // Honest unavailability marker
  };
  supportAiReport: {
    totalTicketsInPeriod: number;
    byStatus: {
      auto_replied: number;
      pending_admin_approval: number;
      admin_approved: number;
      escalated_human: number;
      resolved: number;
    };
    byTier: { simple: number; complex: number; critical: number };
    aiGeneralSearchQueryCount: number | null; // Not persisted yet -> Data Not Available
    customerSatisfactionScore: number | null; // Not collected yet -> Data Not Available
  };
  deliveryReport: {
    totalLogsInPeriod: number;
    smsSent: number;
    smsFailed: number;
    emailSent: number;
    emailFailed: number;
    otpPurposeCount: number;
    adLivePurposeCount: number;
    liveSmsBalance: number | null;
    smsProviderName: string;
  };
  bannerPerformanceReport: {
    totalViews: number;
    totalUniqueViews: number;
    totalClicks: number;
    overallCtrPercent: number;
    rows: BannerReportRow[];
  };
  securityAuditReport: {
    abuseReportsTotal: number;
    activitiesInPeriod: number;
    topActions: { action: string; count: number }[];
  };
  systemHealthReport: {
    apiStatus: string;
    apiLatencyMs: number | null;
    smsGatewayStatus: string;
    paymentGatewayStatus: string;
    configuredGateways: string[];
    maintenanceMode: boolean;
    masterLockdown: boolean;
  };
  trafficReport: {
    totalVisitorsInPeriod: number;
    totalPageHitsInPeriod: number;
    webVisitorsInPeriod: number;
    androidAppVisitorsInPeriod: number;
    apkDownloadsInPeriod: number;
    iosDownloadsInPeriod: number;
    totalAppDownloadsInPeriod: number;
    dailyRows: {
      date: string;
      visitors: number;
      pageHits: number;
      webVisitors: number;
      androidAppVisitors: number;
      apkDownloads: number;
      iosDownloads: number;
      productViews: number;
    }[];
  };
}

export function getDhakaNowParts(): { date: string; month: string; year: string; formatted: string } {
  const now = new Date();
  const date = getDhakaDateKey(now);
  const month = date.slice(0, 7);
  const year = date.slice(0, 4);
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);
  return { date, month, year, formatted: `${formatted} (Asia/Dhaka)` };
}

export function resolveDhakaDateRange(filter: ReportFilterCriteria): {
  startDate: string;
  endDate: string;
  label: string;
} {
  const nowParts = getDhakaNowParts();
  if (filter.period === 'daily') {
    const d = filter.dailyDate || nowParts.date;
    return { startDate: d, endDate: d, label: `Daily (${d})` };
  }
  if (filter.period === 'monthly') {
    const m = filter.monthlyMonth || nowParts.month;
    const [yrStr, moStr] = m.split('-');
    const yr = Number(yrStr) || Number(nowParts.year);
    const mo = Number(moStr) || 1;
    const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
    const startDate = `${yr}-${String(mo).padStart(2, '0')}-01`;
    const endDate = `${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { startDate, endDate, label: `Monthly (${m})` };
  }
  if (filter.period === 'yearly') {
    const y = filter.yearlyYear || nowParts.year;
    return { startDate: `${y}-01-01`, endDate: `${y}-12-31`, label: `Yearly (${y})` };
  }
  const s = filter.customStartDate || nowParts.date;
  const e = filter.customEndDate || nowParts.date;
  return s <= e
    ? { startDate: s, endDate: e, label: `Custom (${s} to ${e})` }
    : { startDate: e, endDate: s, label: `Custom (${e} to ${s})` };
}

function toDhakaDateSafe(value?: string | number | Date | null): string | null {
  if (!value) return null;
  const dt = new Date(value as any);
  if (Number.isNaN(dt.getTime())) return null;
  return getDhakaDateKey(dt);
}

function isInDhakaRange(
  value: string | number | Date | undefined | null,
  startDate: string,
  endDate: string
): boolean {
  const d = toDhakaDateSafe(value);
  if (!d) return false;
  return d >= startDate && d <= endDate;
}

export function generateDhakaReport(input: ReportGenerationInput): GeneratedDhakaReport {
  const { startDate, endDate, label } = resolveDhakaDateRange(input.filter);
  const nowParts = getDhakaNowParts();
  const { categoryFilter, divisionFilter, statusFilter } = input.filter;

  // 1. Products filtering (Category + Division + Status, then Date Range)
  const matchingCatalogScope = (input.products || []).filter(p => {
    if (!p) return false;
    if (categoryFilter !== 'all' && (p.category || '').toLowerCase() !== categoryFilter.toLowerCase()) {
      return false;
    }
    if (
      divisionFilter !== 'all' &&
      (p.location?.division || '').toLowerCase() !== divisionFilter.toLowerCase()
    ) {
      return false;
    }
    if (statusFilter === 'active' && !isProductPublicActive(p)) return false;
    if (statusFilter === 'pending' && !isProductPending(p)) return false;
    if (statusFilter === 'rejected' && !isProductRejected(p)) return false;
    if (statusFilter === 'sold' && !isProductSold(p)) return false;
    return true;
  });

  const periodProducts = matchingCatalogScope.filter(p =>
    isInDhakaRange(p.postedAt, startDate, endDate)
  );

  const catMap = new Map<string, CategoryBreakdownRow>();
  const locMap = new Map<string, LocationBreakdownRow>();
  let adsActive = 0;
  let adsPending = 0;
  let adsRejected = 0;
  let adsSold = 0;

  for (const p of periodProducts) {
    const isAct = isProductPublicActive(p);
    const isPend = isProductPending(p);
    const isRej = isProductRejected(p);
    const isSld = isProductSold(p);
    if (isAct) adsActive += 1;
    else if (isPend) adsPending += 1;
    else if (isRej) adsRejected += 1;
    if (isSld) adsSold += 1;

    const catKey = p.category || 'Uncategorized';
    const curCat = catMap.get(catKey) || {
      category: catKey,
      totalAds: 0,
      activeAds: 0,
      pendingAds: 0,
      soldAds: 0,
      totalViews: 0,
    };
    curCat.totalAds += 1;
    if (isAct) curCat.activeAds += 1;
    if (isPend) curCat.pendingAds += 1;
    if (isSld) curCat.soldAds += 1;
    curCat.totalViews += Number(p.views) || 0;
    catMap.set(catKey, curCat);

    const divKey = p.location?.division || 'Unknown';
    const curLoc = locMap.get(divKey) || { division: divKey, adsCount: 0, activeCount: 0 };
    curLoc.adsCount += 1;
    if (isAct) curLoc.activeCount += 1;
    locMap.set(divKey, curLoc);
  }

  // 2. Payments & Verified Revenue (Strictly real 'paid' deposits in period)
  const periodPayments = (input.payments || []).filter(p =>
    isInDhakaRange(p.verifiedAt || p.createdAt, startDate, endDate)
  );
  let verifiedTotalAmount = 0;
  let verifiedCount = 0;
  let pendingAmount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  const methodMap = new Map<string, PaymentMethodSummaryRow>();
  const seenPayKeys = new Set<string>();

  for (const p of periodPayments) {
    const key =
      p.paymentId ||
      `${(p.paymentMethod || '').toLowerCase()}:${(p.transactionId || '').toUpperCase()}`;
    if (key && seenPayKeys.has(key)) continue;
    if (key) seenPayKeys.add(key);

    const mKey = (p.paymentMethod || 'other').toUpperCase();
    const row = methodMap.get(mKey) || {
      method: mKey,
      paidCount: 0,
      paidAmount: 0,
      pendingCount: 0,
      rejectedCount: 0,
    };
    const amt = Number(p.submittedAmount) || 0;
    if (p.status === 'paid' && amt > 0) {
      verifiedTotalAmount += amt;
      verifiedCount += 1;
      row.paidCount += 1;
      row.paidAmount += amt;
    } else if (p.status === 'pending_verification') {
      pendingAmount += amt;
      pendingCount += 1;
      row.pendingCount += 1;
    } else if (p.status === 'rejected') {
      rejectedCount += 1;
      row.rejectedCount += 1;
    }
    methodMap.set(mKey, row);
  }

  // 3. Users Growth
  const users = input.registeredUsers || [];
  const periodUsers = users.filter(u => isInDhakaRange(u.registeredAt || u.memberSince, startDate, endDate));
  const providers = { google: 0, phone: 0, email: 0, other: 0 };
  let verifiedUsersCount = 0;
  let blockedUsersCount = 0;
  for (const u of users) {
    if (u.isVerified) verifiedUsersCount += 1;
    if (u.isBlocked || u.status === 'blocked') blockedUsersCount += 1;
    const prov = String(u.authProvider || '').toLowerCase();
    if (prov.includes('google')) providers.google += 1;
    else if (prov.includes('phone') || prov.includes('otp')) providers.phone += 1;
    else if (prov.includes('email') || prov.includes('password')) providers.email += 1;
    else providers.other += 1;
  }

  // 4. Support & AI Helpdesk Tickets
  const periodTickets = (input.supportTickets || []).filter(t =>
    isInDhakaRange(t.createdAt || t.updatedAt, startDate, endDate)
  );
  const ticketStatus = {
    auto_replied: 0,
    pending_admin_approval: 0,
    admin_approved: 0,
    escalated_human: 0,
    resolved: 0,
  };
  const ticketTier = { simple: 0, complex: 0, critical: 0 };
  for (const t of periodTickets) {
    if (t.status && t.status in ticketStatus) {
      (ticketStatus as any)[t.status] += 1;
    }
    if (t.tier && t.tier in ticketTier) {
      (ticketTier as any)[t.tier] += 1;
    }
  }

  // 5. SMS & Email Delivery Logs
  const periodNotifications = (input.notificationLogs || []).filter(l =>
    isInDhakaRange(l.createdAt, startDate, endDate)
  );
  let smsSent = 0;
  let smsFailed = 0;
  let emailSent = 0;
  let emailFailed = 0;
  let otpPurposeCount = 0;
  let adLivePurposeCount = 0;
  for (const l of periodNotifications) {
    if (l.channel === 'sms') {
      if (l.status === 'sent') smsSent += 1;
      else if (l.status === 'failed') smsFailed += 1;
    } else if (l.channel === 'email') {
      if (l.status === 'sent') emailSent += 1;
      else if (l.status === 'failed') emailFailed += 1;
    }
    if (l.purpose === 'otp') otpPurposeCount += 1;
    if (l.purpose === 'ad_live') adLivePurposeCount += 1;
  }

  // 6. Banner Performance in Date Range
  const periodBannerStats = (input.bannerStats || []).filter(
    s => s && s.date >= startDate && s.date <= endDate
  );
  const bannerStatAgg = new Map<
    string,
    { views: number; uniqueViews: number; clicks: number; webViews: number; androidViews: number }
  >();
  let totalBannerViews = 0;
  let totalBannerUnique = 0;
  let totalBannerClicks = 0;

  for (const s of periodBannerStats) {
    const cur = bannerStatAgg.get(s.bannerId) || {
      views: 0,
      uniqueViews: 0,
      clicks: 0,
      webViews: 0,
      androidViews: 0,
    };
    cur.views += s.views || 0;
    cur.uniqueViews += s.uniqueViews || 0;
    cur.clicks += s.clicks || 0;
    cur.webViews += s.webViews || 0;
    cur.androidViews += s.androidViews || 0;
    bannerStatAgg.set(s.bannerId, cur);

    totalBannerViews += s.views || 0;
    totalBannerUnique += s.uniqueViews || 0;
    totalBannerClicks += s.clicks || 0;
  }

  const bannerRows: BannerReportRow[] = (input.banners || []).map(b => {
    const agg = bannerStatAgg.get(b.id) || {
      views: 0,
      uniqueViews: 0,
      clicks: 0,
      webViews: 0,
      androidViews: 0,
    };
    return {
      bannerId: b.id,
      title: b.title,
      mediaType: b.mediaType,
      status: b.isActive ? 'Active' : 'Paused',
      views: agg.views,
      uniqueViews: agg.uniqueViews,
      clicks: agg.clicks,
      ctrPercent: agg.views > 0 ? Number(((agg.clicks / agg.views) * 100).toFixed(2)) : 0,
      webViews: agg.webViews,
      androidViews: agg.androidViews,
    };
  });

  // 7. Moderation & Security Activities
  const periodActivities = (input.activityLogs || []).filter(a =>
    isInDhakaRange((a as any).timestamp || (a as any).createdAt, startDate, endDate)
  );
  const actionCountMap = new Map<string, number>();
  for (const a of periodActivities) {
    const key = a.action || (a as any).type || 'activity';
    actionCountMap.set(key, (actionCountMap.get(key) || 0) + 1);
  }
  const topActions = Array.from(actionCountMap.entries())
    .map(([action, count]) => ({ action, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // 8. Daily Website Traffic & App Downloads in Period
  const periodTrafficDays = (input.dailyAnalytics || [])
    .filter(d => d && typeof d.date === 'string' && d.date >= startDate && d.date <= endDate)
    .sort((a, b) => b.date.localeCompare(a.date));

  let totalVisitorsInPeriod = 0;
  let totalPageHitsInPeriod = 0;
  let webVisitorsInPeriod = 0;
  let androidAppVisitorsInPeriod = 0;
  let apkDownloadsInPeriod = 0;
  let iosDownloadsInPeriod = 0;

  const trafficDailyRows = periodTrafficDays.map(d => {
    const visitors = Number(d.visitors) || 0;
    const pageHits = Number(d.pageHits) || 0;
    const webVisitors = Number(d.webVisitors) || 0;
    const androidAppVisitors = Number(d.androidAppVisitors) || 0;
    const apkDownloads = Number(d.apkDownloads) || 0;
    const iosDownloads = Number(d.iosDownloads) || 0;
    const productViews = Number(d.productViews) || 0;

    totalVisitorsInPeriod += visitors;
    totalPageHitsInPeriod += pageHits;
    webVisitorsInPeriod += webVisitors;
    androidAppVisitorsInPeriod += androidAppVisitors;
    apkDownloadsInPeriod += apkDownloads;
    iosDownloadsInPeriod += iosDownloads;

    return {
      date: d.date,
      visitors,
      pageHits,
      webVisitors,
      androidAppVisitors,
      apkDownloads,
      iosDownloads,
      productViews,
    };
  });
  const totalAppDownloadsInPeriod = apkDownloadsInPeriod + iosDownloadsInPeriod;
  const webVsAndroidTrafficText =
    webVisitorsInPeriod + androidAppVisitorsInPeriod > 0
      ? `${webVisitorsInPeriod} Web / ${androidAppVisitorsInPeriod} Android App`
      : totalVisitorsInPeriod > 0
      ? `${totalVisitorsInPeriod} Tracked Visitors`
      : '0 Web / 0 Android App';

  return {
    generatedAtIso: new Date().toISOString(),
    generatedAtDhakaLabel: nowParts.formatted,
    rangeStartDate: startDate,
    rangeEndDate: endDate,
    periodLabel: label,
    executive: {
      totalAdsInPeriod: periodProducts.length,
      activeAdsInPeriod: adsActive,
      pendingAdsInPeriod: adsPending,
      rejectedAdsInPeriod: adsRejected,
      soldAdsInPeriod: adsSold,
      newUsersInPeriod: periodUsers.length,
      verifiedRevenueInPeriod: verifiedTotalAmount,
      paidTransactionsCount: verifiedCount,
      pendingPaymentsCount: pendingCount,
      bannerViewsInPeriod: totalBannerViews,
      bannerUniqueViewsInPeriod: totalBannerUnique,
      bannerClicksInPeriod: totalBannerClicks,
      bannerCtrPercent:
        totalBannerViews > 0 ? Number(((totalBannerClicks / totalBannerViews) * 100).toFixed(2)) : 0,
      supportTicketsInPeriod: periodTickets.length,
      smsEmailDeliveriesInPeriod: periodNotifications.length,
      abuseReportsCount: (input.chatReports || []).length,
      liveOnlineWebUsers:
        input.onlineSessionTelemetry.status === 'connected'
          ? input.onlineSessionTelemetry.webOnlineCount
          : null,
      liveOnlineAndroidUsers:
        input.onlineSessionTelemetry.status === 'connected'
          ? input.onlineSessionTelemetry.androidOnlineCount
          : null,
      visitorsInPeriod: totalVisitorsInPeriod,
      appDownloadsInPeriod: totalAppDownloadsInPeriod,
    },
    adsReport: {
      totalMatchedAllTime: matchingCatalogScope.length,
      totalInPeriod: periodProducts.length,
      byStatus: { active: adsActive, pending: adsPending, rejected: adsRejected, sold: adsSold },
      categories: Array.from(catMap.values()).sort((a, b) => b.totalAds - a.totalAds),
      locations: Array.from(locMap.values()).sort((a, b) => b.adsCount - a.adsCount),
      filteredProductsSample: periodProducts.slice(0, 100).map(p => ({
        id: p.id,
        title: p.title,
        category: p.category,
        division: p.location?.division || 'N/A',
        price: Number(p.price) || 0,
        status: p.status || 'active',
        views: Number(p.views) || 0,
        postedAtDhaka: toDhakaDateSafe(p.postedAt) || 'N/A',
      })),
    },
    revenueReport: {
      verifiedTotalAmount,
      verifiedCount,
      pendingAmount,
      pendingCount,
      rejectedCount,
      averageVerifiedTicket:
        verifiedCount > 0 ? Math.round(verifiedTotalAmount / verifiedCount) : null,
      membershipRevenue: null,
      methods: Array.from(methodMap.values()),
      transactions: periodPayments.slice(0, 150).map(p => ({
        paymentId: p.paymentId,
        orderId: p.orderId,
        method: (p.paymentMethod || '').toUpperCase(),
        transactionId: p.transactionId,
        amount: Number(p.submittedAmount) || 0,
        status: p.status,
        dateDhaka: toDhakaDateSafe(p.verifiedAt || p.createdAt) || 'N/A',
      })),
    },
    usersReport: {
      totalRegisteredAllTime: users.length,
      newUsersInPeriod: periodUsers.length,
      verifiedUsersCount,
      blockedUsersCount,
      providers,
      historicalDailyWebVsAndroidTraffic: webVsAndroidTrafficText,
      businessMembershipLedgerStatus: 'Data Not Available',
    },
    supportAiReport: {
      totalTicketsInPeriod: periodTickets.length,
      byStatus: ticketStatus,
      byTier: ticketTier,
      aiGeneralSearchQueryCount: null,
      customerSatisfactionScore: null,
    },
    deliveryReport: {
      totalLogsInPeriod: periodNotifications.length,
      smsSent,
      smsFailed,
      emailSent,
      emailFailed,
      otpPurposeCount,
      adLivePurposeCount,
      liveSmsBalance: input.telemetry.sms.balance,
      smsProviderName: input.telemetry.sms.providerName,
    },
    bannerPerformanceReport: {
      totalViews: totalBannerViews,
      totalUniqueViews: totalBannerUnique,
      totalClicks: totalBannerClicks,
      overallCtrPercent:
        totalBannerViews > 0 ? Number(((totalBannerClicks / totalBannerViews) * 100).toFixed(2)) : 0,
      rows: bannerRows,
    },
    securityAuditReport: {
      abuseReportsTotal: (input.chatReports || []).length,
      activitiesInPeriod: periodActivities.length,
      topActions,
    },
    systemHealthReport: {
      apiStatus: input.telemetry.apiHealth.status,
      apiLatencyMs: input.telemetry.apiHealth.latencyMs,
      smsGatewayStatus: input.telemetry.sms.status,
      paymentGatewayStatus: input.telemetry.paymentGateway.status,
      configuredGateways: input.telemetry.paymentGateway.configuredGateways,
      maintenanceMode: Boolean(input.siteMaintenance?.isMaintenance),
      masterLockdown: Boolean(input.siteMaintenance?.isMasterLockdown),
    },
    trafficReport: {
      totalVisitorsInPeriod,
      totalPageHitsInPeriod,
      webVisitorsInPeriod,
      androidAppVisitorsInPeriod,
      apkDownloadsInPeriod,
      iosDownloadsInPeriod,
      totalAppDownloadsInPeriod,
      dailyRows: trafficDailyRows,
    },
  };
}
