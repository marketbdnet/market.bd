import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  clearTrafficStoreForTest,
  getTrafficSummary,
  isProbeDownloadRequest,
  recordAppDownload,
  recordSiteEngagement,
  recordSiteVisit,
} from '../api/_lib/trafficStore';
import { mergeSiteTrafficDays, createEmptyTrafficDay } from '../src/services/trafficService';
import { generateDhakaReport } from '../src/utils/dhakaReportsEngine';
import { AdminOverviewHome } from '../src/components/Admin/AdminOverviewHome';

describe('Centralized Website Visit & App Download Telemetry', () => {
  beforeEach(() => {
    clearTrafficStoreForTest();
  });

  it('deduplicates same-session visits per Asia/Dhaka day while tracking page hits and Web vs Android App', () => {
    const day1Morning = Date.parse('2026-12-15T04:00:00.000Z'); // 10:00 AM Asia/Dhaka
    const day1Afternoon = Date.parse('2026-12-15T10:00:00.000Z'); // 04:00 PM Asia/Dhaka
    const day2Morning = Date.parse('2026-12-16T04:00:00.000Z'); // Next Dhaka day

    const first = recordSiteVisit({
      sessionId: 'sess_web_1',
      platform: 'web',
      ua: 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36',
      source: '/',
      now: day1Morning,
    });
    expect(first.countedUnique).toBe(true);
    expect(first.summary.today.visitors).toBe(1);
    expect(first.summary.today.webVisitors).toBe(1);
    expect(first.summary.today.androidAppVisitors).toBe(0);
    expect(first.summary.today.pageHits).toBe(1);

    // Same session reloads page later the same Dhaka day -> should NOT inflate unique visitors
    const repeatSameSession = recordSiteVisit({
      sessionId: 'sess_web_1',
      platform: 'web',
      ua: 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0 Mobile Safari/537.36',
      source: '/ads',
      now: day1Afternoon,
    });
    expect(repeatSameSession.countedUnique).toBe(false);
    expect(repeatSameSession.summary.today.visitors).toBe(1);
    expect(repeatSameSession.summary.today.pageHits).toBe(2);

    // Separate Android App WebView session on same day -> counted once as Android App visitor
    const androidSession = recordSiteVisit({
      sessionId: 'sess_app_2',
      platform: 'android',
      ua: 'Mozilla/5.0 (Linux; Android 14; wv) MarketBDAndroidApp/2.4',
      source: '/',
      now: day1Afternoon + 5000,
    });
    expect(androidSession.countedUnique).toBe(true);
    expect(androidSession.summary.today.visitors).toBe(2);
    expect(androidSession.summary.today.webVisitors).toBe(1);
    expect(androidSession.summary.today.androidAppVisitors).toBe(1);

    // Next Dhaka day -> same session counts as a new daily visitor
    const nextDayVisit = recordSiteVisit({
      sessionId: 'sess_web_1',
      platform: 'web',
      source: '/',
      now: day2Morning,
    });
    expect(nextDayVisit.countedUnique).toBe(true);
    expect(nextDayVisit.summary.today.visitors).toBe(1);
    expect(nextDayVisit.summary.totals.totalVisitors).toBe(3);
  });

  it('ignores HEAD/Range/probe APK requests and deduplicates rapid download double-triggers', () => {
    expect(isProbeDownloadRequest({ method: 'HEAD', headers: {}, query: {} })).toBe(true);
    expect(
      isProbeDownloadRequest({ method: 'GET', headers: { range: 'bytes=0-3' }, query: {} })
    ).toBe(true);
    expect(
      isProbeDownloadRequest({
        method: 'GET',
        headers: { 'x-marketbd-apk-probe': '1' },
        query: {},
      })
    ).toBe(true);
    expect(isProbeDownloadRequest({ method: 'GET', headers: {}, query: { mode: 'status' } })).toBe(
      true
    );
    expect(isProbeDownloadRequest({ method: 'GET', headers: {}, query: {} })).toBe(false);

    const ts = Date.parse('2026-12-15T06:30:00.000Z');
    const apk1 = recordAppDownload({
      platform: 'android',
      source: 'local_apk',
      dedupeKey: '10.0.0.1:ua',
      now: ts,
    });
    expect(apk1.counted).toBe(true);

    // Rapid redirect hop within 5s with same dedupeKey is ignored
    const apkDup = recordAppDownload({
      platform: 'android',
      source: 'external_redirect',
      dedupeKey: '10.0.0.1:ua',
      now: ts + 1500,
    });
    expect(apkDup.counted).toBe(false);

    // Distinct iOS download counts separately
    const ios1 = recordAppDownload({
      platform: 'ios',
      source: 'ios_mobileconfig',
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      dedupeKey: '10.0.0.2:ios',
      now: ts + 2000,
    });
    expect(ios1.counted).toBe(true);

    recordSiteEngagement({ metric: 'productViews', now: ts + 3000 });

    const summary = getTrafficSummary({ now: ts + 4000 });
    expect(summary.today.apkDownloads).toBe(1);
    expect(summary.today.iosDownloads).toBe(1);
    expect(summary.totals.totalAppDownloads).toBe(2);
    expect(summary.today.productViews).toBe(1);
    expect(summary.recentEvents[0]?.type).toBe('download_ios');
    expect(summary.recentEvents[1]?.type).toBe('download_apk');
  });

  it('merges server and Firestore traffic days without losing higher counters or latest timestamps', () => {
    const serverDay = {
      ...createEmptyTrafficDay('2026-12-15'),
      visitors: 12,
      webVisitors: 10,
      androidAppVisitors: 2,
      apkDownloads: 3,
      iosDownloads: 1,
      lastDownloadAt: '2026-12-15T06:00:00.000Z',
      lastDownloadPlatform: 'android' as const,
    };
    const firestoreDay = {
      ...createEmptyTrafficDay('2026-12-15'),
      visitors: 15,
      webVisitors: 11,
      androidAppVisitors: 4,
      apkDownloads: 3,
      iosDownloads: 2,
      lastDownloadAt: '2026-12-15T09:30:00.000Z',
      lastDownloadPlatform: 'ios' as const,
    };

    const merged = mergeSiteTrafficDays([serverDay], [firestoreDay]);
    expect(merged).toHaveLength(1);
    expect(merged[0].visitors).toBe(15);
    expect(merged[0].iosDownloads).toBe(2);
    expect(merged[0].lastDownloadPlatform).toBe('ios');
    expect(merged[0].lastDownloadAt).toBe('2026-12-15T09:30:00.000Z');
  });

  it('aggregates website visitors and app downloads into Dhaka Reports and renders in AdminOverviewHome', () => {
    const todayDhaka = '2026-12-15';
    const ts = Date.parse('2026-12-15T08:00:00.000Z');
    recordSiteVisit({ sessionId: 'rep_s1', platform: 'web', now: ts });
    recordAppDownload({ platform: 'android', source: 'local_apk', now: ts + 1000 });
    recordAppDownload({ platform: 'ios', source: 'ios_mobileconfig', now: ts + 2000 });
    const summary = getTrafficSummary({ now: ts + 3000 });

    const report = generateDhakaReport({
      filter: {
        period: 'daily',
        dailyDate: todayDhaka,
        monthlyMonth: '2026-12',
        yearlyYear: '2026',
        customStartDate: todayDhaka,
        customEndDate: todayDhaka,
        categoryFilter: 'all',
        divisionFilter: 'all',
        statusFilter: 'all',
      },
      products: [],
      registeredUsers: [],
      payments: [],
      activityLogs: [],
      chatReports: [],
      dailyAnalytics: summary.dailyAnalytics,
      notificationLogs: [],
      supportTickets: [],
      banners: [],
      bannerStats: [],
      telemetry: {
        sms: {
          status: 'not_connected',
          balance: null,
          providerName: 'BulkSMS Dhaka',
          providerId: 'bulksmsdhaka',
          isLiveMode: false,
          hasApiKey: false,
          supportsBalance: true,
          reason: 'Not set',
        },
        paymentGateway: {
          status: 'not_connected',
          walletBalanceStatus: 'not_connected',
          walletBalanceReason: 'Not set',
          isLiveMode: false,
          configuredGateways: [],
          rawConfig: null,
        },
        apiHealth: { status: 'ok', latencyMs: 10, serviceName: 'MarketBD.Net API', checkedAt: null },
        isRefreshing: false,
        lastRefreshedAt: null,
        refreshTelemetry: async () => {},
      },
      onlineSessionTelemetry: {
        status: 'connected',
        customerOnlineCount: 1,
        totalOnlineCount: 1,
        adminOnlineCount: 0,
        webOnlineCount: 1,
        androidOnlineCount: 0,
      },
      siteMaintenance: {},
    });

    expect(report.executive.visitorsInPeriod).toBe(1);
    expect(report.executive.appDownloadsInPeriod).toBe(2);
    expect(report.trafficReport.apkDownloadsInPeriod).toBe(1);
    expect(report.trafficReport.iosDownloadsInPeriod).toBe(1);
    expect(report.usersReport.historicalDailyWebVsAndroidTraffic).toBe('1 Web / 0 Android App');

    const html = renderToStaticMarkup(
      React.createElement(AdminOverviewHome, {
        language: 'en',
        adminDisplayName: 'Admin',
        products: [],
        registeredUsersCount: 0,
        registeredUsers: [],
        verifiedPayments: [],
        totalPromotionRevenue: 0,
        activityLogs: [],
        chatReportsCount: 0,
        dailyAnalytics: summary.dailyAnalytics,
        siteTrafficSummary: summary,
        adminApiUnlocked: true,
        onlineSessionTelemetry: {
          status: 'connected',
          customerOnlineCount: 1,
          totalOnlineCount: 1,
          adminOnlineCount: 0,
          webOnlineCount: 1,
          androidOnlineCount: 0,
          trackingSource: 'realtime_session_heartbeat',
          lastSyncedAt: null,
        },
        siteMaintenance: {},
        telemetry: {
          sms: {
            status: 'not_connected',
            balance: null,
            providerName: 'BulkSMS Dhaka',
            providerId: 'bulksmsdhaka',
            isLiveMode: false,
            hasApiKey: false,
            supportsBalance: true,
            reason: 'Not set',
          },
          paymentGateway: {
            status: 'not_connected',
            walletBalanceStatus: 'not_connected',
            walletBalanceReason: 'Not set',
            isLiveMode: false,
            configuredGateways: [],
            rawConfig: null,
          },
          apiHealth: { status: 'ok', latencyMs: 10, serviceName: 'MarketBD.Net API', checkedAt: null },
          isRefreshing: false,
          lastRefreshedAt: null,
          refreshTelemetry: async () => {},
        },
        onNavigate: () => {},
        onApproveAd: () => {},
        onRejectAd: () => {},
        onDeleteAd: () => {},
      })
    );

    expect(html).toContain("Today&#x27;s Website Visitors");
    expect(html).toContain("Today&#x27;s App Downloads (APK + iOS)");
    expect(html).toContain('APK Download');
    expect(html).toContain('iOS Download');
  });
});
