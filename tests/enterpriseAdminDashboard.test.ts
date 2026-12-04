import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ADMIN_LOGICAL_GROUPS,
  ALL_ADMIN_NAV_ITEMS,
  AdminTabType,
  findAdminNavItemByTab,
} from '../src/components/Admin/adminNavigationConfig';
import { canAccessTab, TAB_PERMISSION_MAPPING } from '../src/services/adminRbacService';
import {
  resolvePaymentGatewayTelemetry,
  resolveSmsBalanceTelemetry,
} from '../src/hooks/useAdminEnterpriseTelemetry';
import {
  clearAllPresenceSessionsForTest,
  computePresenceStats,
  PRESENCE_SESSION_TTL_MS,
  recordPresenceHeartbeat,
  removePresenceSession,
} from '../api/presence';
import { calculateRealVerifiedRevenue } from '../src/utils/revenueHelper';
import { AdminOverviewHome, computeMonthlyVerifiedRevenue } from '../src/components/Admin/AdminOverviewHome';
import { AdminSidebar } from '../src/components/Admin/AdminSidebar';
import { FIREBASE_ADMIN_EMAILS, isAuthorizedAdminEmail } from '../src/lib/firebase';
import { computeLiveStepSummary } from '../src/components/Admin/LiveProductionStatusPanel';
import {
  isVerifiedStoredAdminProfile,
  resolveFirebaseUserEffectiveRole,
  resolveInitialActiveTab,
  shouldPreserveStoredAdminOverFirebase,
} from '../src/utils/adminSessionPersistence';
import { UserProfile } from '../src/types';

describe('Enterprise Admin Dashboard Architecture & Real Telemetry', () => {
  it('organizes all 16 primary options and all 29 admin tabs cleanly into 6 logical groups', () => {
    expect(ADMIN_LOGICAL_GROUPS).toHaveLength(6);

    const primaryNums = ALL_ADMIN_NAV_ITEMS.map(i => i.primaryNumber).filter(
      (n): n is number => typeof n === 'number'
    );
    expect(new Set(primaryNums).size).toBe(16);
    for (let i = 1; i <= 16; i++) {
      expect(primaryNums).toContain(i);
    }

    const expectedTabs: AdminTabType[] = [
      'overview',
      'all-ads',
      'pending',
      'rejected',
      'activities',
      'users',
      'reports',
      'maintenance',
      'logo',
      'seo',
      'live',
      'app-update',
      'hosting',
      'gateways',
      'partners',
      'accounts',
      'notice',
      'festival',
      'clock',
      'categories',
      'business',
      'locations',
      'tickets',
      'reviews',
      'cms',
      'billing',
      'payment-verification',
      'staff',
      'security',
    ];

    const configuredTabs = new Set(ALL_ADMIN_NAV_ITEMS.map(i => i.tab));
    for (const tab of expectedTabs) {
      expect(configuredTabs.has(tab)).toBe(true);
      expect(TAB_PERMISSION_MAPPING[tab]).toBeDefined();
      expect(canAccessTab('Super Admin', tab)).toBe(true);
    }
  });

  it('resolves preset sub-routes cleanly for Sold/Expired Ads (#6) and Category Levels (#9-#11)', () => {
    const soldNav = findAdminNavItemByTab('all-ads', 'sold');
    expect(soldNav.key).toBe('sold-expired');
    expect(soldNav.allAdsPreset).toBe('sold');

    const mainCat = findAdminNavItemByTab('categories', undefined, 'main');
    const subCat = findAdminNavItemByTab('categories', undefined, 'sub');
    const secondCat = findAdminNavItemByTab('categories', undefined, 'second_level');
    expect(mainCat.primaryNumber).toBe(9);
    expect(subCat.primaryNumber).toBe(10);
    expect(secondCat.primaryNumber).toBe(11);
  });

  it('never fabricates SMS balance when unconfigured, unauthorized, or unsupported', () => {
    const missingConfig = resolveSmsBalanceTelemetry({ configOk: false });
    expect(missingConfig.status).toBe('unavailable');
    expect(missingConfig.balance).toBeNull();

    const noKey = resolveSmsBalanceTelemetry({
      configOk: true,
      config: {
        providerId: 'bulksmsdhaka',
        providerName: 'BulkSMS Dhaka',
        apiUrl: 'https://bulksmsdhaka.net/api',
        senderId: '1234',
        maskingEnabled: false,
        isLiveMode: true,
        otpTemplate: 'OTP {otp}',
        hasApiKey: false,
        maskedApiKey: '',
        hasAdminSecret: false,
      },
    });
    expect(noKey.status).toBe('not_connected');
    expect(noKey.balance).toBeNull();

    const unsupportedProvider = resolveSmsBalanceTelemetry({
      configOk: true,
      config: {
        providerId: 'greenweb',
        providerName: 'GreenWeb BD',
        apiUrl: 'https://api.greenweb.com.bd/api.php',
        senderId: '1234',
        maskingEnabled: false,
        isLiveMode: true,
        otpTemplate: 'OTP {otp}',
        hasApiKey: true,
        maskedApiKey: '••••1234',
        hasAdminSecret: true,
      },
      balanceRes: { ok: false, status: 200, balance: null, error: 'Unsupported' },
    });
    expect(unsupportedProvider.status).toBe('unavailable');
    expect(unsupportedProvider.balance).toBeNull();

    const liveConnected = resolveSmsBalanceTelemetry({
      configOk: true,
      config: {
        providerId: 'bulksmsdhaka',
        providerName: 'BulkSMS Dhaka',
        apiUrl: 'https://bulksmsdhaka.net/api',
        senderId: '1234',
        maskingEnabled: false,
        isLiveMode: true,
        otpTemplate: 'OTP {otp}',
        hasApiKey: true,
        maskedApiKey: '••••1234',
        hasAdminSecret: true,
      },
      balanceRes: { ok: true, status: 200, balance: 452.75 },
    });
    expect(liveConnected.status).toBe('connected');
    expect(liveConnected.balance).toBe(452.75);
  });

  it('never fabricates Payment Gateway wallet balance and reflects real config state', () => {
    const emptyGateway = resolvePaymentGatewayTelemetry({
      ok: true,
      config: {
        isLiveMode: false,
        autoSettle: true,
        bkashAppKey: '',
        hasBkashSecret: false,
        maskedBkashSecret: '',
        bkashUsername: '',
        nagadMerchantId: '',
        hasNagadKey: false,
        maskedNagadKey: '',
        rocketMerchantId: '',
        hasRocketKey: false,
        maskedRocketKey: '',
        sslcommerzStoreId: '',
        hasSslPassword: false,
        maskedSslPassword: '',
      },
    });
    expect(emptyGateway.status).toBe('not_connected');
    expect(emptyGateway.walletBalanceStatus).toBe('not_connected');
    expect(emptyGateway.configuredGateways).toEqual([]);

    const liveGateway = resolvePaymentGatewayTelemetry({
      ok: true,
      config: {
        isLiveMode: true,
        autoSettle: true,
        bkashAppKey: 'bk_live_1',
        hasBkashSecret: true,
        maskedBkashSecret: '••••9999',
        bkashUsername: 'marketbd',
        nagadMerchantId: '',
        hasNagadKey: false,
        maskedNagadKey: '',
        rocketMerchantId: '',
        hasRocketKey: false,
        maskedRocketKey: '',
        sslcommerzStoreId: '',
        hasSslPassword: false,
        maskedSslPassword: '',
      },
    });
    expect(liveGateway.status).toBe('live_configured');
    expect(liveGateway.configuredGateways).toEqual(['bKash']);
    expect(liveGateway.walletBalanceStatus).toBe('unavailable');
  });

  it('computes verified revenue strictly from paid transactions without demo inflation', () => {
    const revenueZero = calculateRealVerifiedRevenue([], []);
    expect(revenueZero).toBe(0);

    const unverifiedAdOnly = calculateRealVerifiedRevenue(
      [
        {
          id: 'dummy-boost-1',
          title: 'Test Ad',
          category: 'mobiles',
          price: 1000,
          isNegotiable: true,
          condition: 'used_good',
          images: [],
          description: 'Test',
          location: { division: 'Dhaka', district: 'Dhaka', thana: 'Banani' },
          seller: { id: 'u1', name: 'Test', avatar: '', phone: '01700000000', location: { division: 'Dhaka', district: 'Dhaka', thana: 'Banani' }, memberSince: '2026', isVerified: true, rating: 5, totalReviews: 1 },
          postedAt: '2026-09-10T00:00:00Z',
          views: 1,
          likes: 0,
          adType: 'urgent',
          status: 'active',
          paymentInfo: { method: 'bkash', senderNumber: '01723230230', trxId: 'DUMMYTRX1', amount: 49 },
        },
      ],
      []
    );
    expect(unverifiedAdOnly).toBe(0);

    const emptyBars = computeMonthlyVerifiedRevenue([], 2026, false);
    expect(emptyBars).toHaveLength(12);
    expect(emptyBars.every(b => b.amount === 0 && b.pct === 0)).toBe(true);

    const realBars = computeMonthlyVerifiedRevenue(
      [
        {
          paymentId: 'p1',
          orderId: 'ord1',
          userId: 'u1',
          customerName: 'Rahim',
          customerMobile: '01711111111',
          paymentMethod: 'bKash',
          marketbdAccountNumber: '01700000000',
          senderMobileNumber: '01711111111',
          transactionId: 'TRX1',
          expectedAmount: 500,
          submittedAmount: 500,
          amountMatched: true,
          paymentDate: '2026-03-10',
          status: 'paid',
          createdAt: '2026-03-10T10:00:00Z',
          updatedAt: '2026-03-10T10:05:00Z',
          verifiedAt: '2026-03-10T10:05:00Z',
        },
        {
          paymentId: 'p2',
          orderId: 'ord2',
          userId: 'u2',
          customerName: 'Karim',
          customerMobile: '01811111111',
          paymentMethod: 'Nagad',
          marketbdAccountNumber: '01800000000',
          senderMobileNumber: '01811111111',
          transactionId: 'TRX2',
          expectedAmount: 250,
          submittedAmount: 250,
          amountMatched: true,
          paymentDate: '2026-03-12',
          status: 'paid',
          createdAt: '2026-03-12T10:00:00Z',
          updatedAt: '2026-03-12T10:00:00Z',
        },
        {
          paymentId: 'p3',
          orderId: 'ord3',
          userId: 'u3',
          customerName: 'PendingUser',
          customerMobile: '01911111111',
          paymentMethod: 'bKash',
          marketbdAccountNumber: '01700000000',
          senderMobileNumber: '01911111111',
          transactionId: 'TRX3',
          expectedAmount: 1200,
          submittedAmount: 1200,
          amountMatched: true,
          paymentDate: '2026-04-01',
          status: 'pending_verification',
          createdAt: '2026-04-01T10:00:00Z',
          updatedAt: '2026-04-01T10:00:00Z',
        },
        {
          paymentId: 'p4',
          orderId: 'ord4',
          userId: 'u4',
          customerName: 'RejectedUser',
          customerMobile: '01611111111',
          paymentMethod: 'Rocket',
          marketbdAccountNumber: '01600000000',
          senderMobileNumber: '01611111111',
          transactionId: 'TRX4',
          expectedAmount: 900,
          submittedAmount: 900,
          amountMatched: true,
          paymentDate: '2026-05-01',
          status: 'rejected',
          createdAt: '2026-05-01T10:00:00Z',
          updatedAt: '2026-05-01T10:00:00Z',
        },
      ],
      2026,
      false
    );
    expect(realBars[2].label).toBe('Mar');
    expect(realBars[2].amount).toBe(750);
    expect(realBars[2].pct).toBe(100);
    expect(realBars[3].amount).toBe(0); // pending ignored
    expect(realBars[4].amount).toBe(0); // rejected ignored
  });
});

describe('Real-Time Presence Session Tracking (/api/presence)', () => {
  beforeEach(() => {
    clearAllPresenceSessionsForTest();
  });

  it('tracks real web and Android customer sessions separately from admin sessions and prunes expired sessions', () => {
    const t0 = 1_700_000_000_000;

    // Initially 0 sessions (never hardcoded to 1)
    const initial = computePresenceStats(t0);
    expect(initial.totalOnline).toBe(0);
    expect(initial.customerOnlineCount).toBe(0);

    // Admin logs in -> 1 totalOnline, 0 customerOnlineCount
    recordPresenceHeartbeat({
      sessionId: 'admin-sess-1',
      role: 'admin',
      isCustomer: false,
      platform: 'web',
      now: t0,
    });
    const afterAdmin = computePresenceStats(t0 + 1000);
    expect(afterAdmin.totalOnline).toBe(1);
    expect(afterAdmin.adminOnlineCount).toBe(1);
    expect(afterAdmin.customerOnlineCount).toBe(0);

    // 2 customers connect (1 web, 1 android)
    recordPresenceHeartbeat({
      sessionId: 'cust-web-1',
      role: 'buyer',
      platform: 'web',
      now: t0 + 2000,
    });
    recordPresenceHeartbeat({
      sessionId: 'cust-android-1',
      role: 'seller',
      platform: 'android',
      now: t0 + 3000,
    });

    const withCustomers = computePresenceStats(t0 + 4000);
    expect(withCustomers.totalOnline).toBe(3);
    expect(withCustomers.customerOnlineCount).toBe(2);
    expect(withCustomers.webOnlineCount).toBe(2);
    expect(withCustomers.androidOnlineCount).toBe(1);

    // Customer leaves cleanly
    const afterLeave = removePresenceSession('cust-web-1', t0 + 5000);
    expect(afterLeave.customerOnlineCount).toBe(1);

    // Remaining sessions expire after TTL
    const afterExpiry = computePresenceStats(t0 + PRESENCE_SESSION_TTL_MS + 10_000);
    expect(afterExpiry.totalOnline).toBe(0);
    expect(afterExpiry.customerOnlineCount).toBe(0);
  });
});

describe('Admin Auth Allowlist, Live Production Readiness & Session Unlock', () => {
  it('recognizes all 4 FIREBASE_ADMIN_EMAILS case-insensitively and rejects non-admin emails', () => {
    expect(FIREBASE_ADMIN_EMAILS).toHaveLength(4);
    for (const email of FIREBASE_ADMIN_EMAILS) {
      expect(isAuthorizedAdminEmail(email)).toBe(true);
      expect(isAuthorizedAdminEmail(`  ${email.toUpperCase()}  `)).toBe(true);
    }
    expect(isAuthorizedAdminEmail('seller@marketbd.net')).toBe(false);
    expect(isAuthorizedAdminEmail('')).toBe(false);
    expect(isAuthorizedAdminEmail(null)).toBe(false);
  });

  it('computes honest production readiness steps without hardcoded DONE badges', () => {
    const unconfigured = computeLiveStepSummary({
      isLiveMode: false,
      smsConfig: null,
      paymentConfig: null,
      fcmReady: false,
      apiHealthy: false,
      gaMeasurementId: 'G-MARKETBD2026',
      gscToken: 'MARKETBD_GSC_VERIFICATION_2026',
    });
    expect(unconfigured[2]).toBe('needs_setup');
    expect(unconfigured[4]).toBe('needs_setup');
    expect(unconfigured[5]).toBe('needs_setup');
    expect(unconfigured[6]).toBe('sandbox');
    expect(unconfigured[7]).toBe('needs_setup');
    expect(unconfigured[9]).toBe('needs_setup');

    const configuredLive = computeLiveStepSummary({
      isLiveMode: true,
      smsConfig: {
        providerId: 'bulksmsdhaka',
        providerName: 'BulkSMS Dhaka',
        apiUrl: 'https://bulksmsdhaka.net/api',
        senderId: 'MARKETBD',
        maskingEnabled: true,
        isLiveMode: true,
        otpTemplate: 'OTP {otp}',
        hasApiKey: true,
        maskedApiKey: '••••1234',
        hasAdminSecret: true,
        emailConfigured: true,
      },
      paymentConfig: {
        isLiveMode: true,
        autoSettle: true,
        bkashAppKey: 'bk_live_1',
        hasBkashSecret: true,
        maskedBkashSecret: '••••9999',
        bkashUsername: 'marketbd',
        nagadMerchantId: '',
        hasNagadKey: false,
        maskedNagadKey: '',
        rocketMerchantId: '',
        hasRocketKey: false,
        maskedRocketKey: '',
        sslcommerzStoreId: '',
        hasSslPassword: false,
        maskedSslPassword: '',
      },
      fcmReady: true,
      apiHealthy: true,
      gaMeasurementId: 'G-REAL998877',
      gscToken: 'google-site-verification=real_token',
    });
    expect(configuredLive[2]).toBe('live');
    expect(configuredLive[3]).toBe('live');
    expect(configuredLive[4]).toBe('live');
    expect(configuredLive[5]).toBe('live');
    expect(configuredLive[6]).toBe('live');
    expect(configuredLive[7]).toBe('live');
    expect(configuredLive[9]).toBe('live');
  });

  it('marks SMS telemetry as needsUnlock on HTTP 401 without fabricating a balance', () => {
    const locked = resolveSmsBalanceTelemetry({
      configOk: true,
      config: {
        providerId: 'bulksmsdhaka',
        providerName: 'BulkSMS Dhaka',
        apiUrl: 'https://bulksmsdhaka.net/api',
        senderId: '1234',
        maskingEnabled: false,
        isLiveMode: true,
        otpTemplate: 'OTP {otp}',
        hasApiKey: true,
        maskedApiKey: '••••1234',
        hasAdminSecret: true,
      },
      balanceRes: { ok: false, status: 401, balance: null, error: 'Admin authorization required' },
    });
    expect(locked.status).toBe('not_connected');
    expect(locked.balance).toBeNull();
    expect(locked.needsUnlock).toBe(true);
  });

  it('renders the redesigned Navy Sidebar and Enterprise Dashboard Overview with honest unconfigured API telemetry', () => {
    const sidebarHtml = renderToStaticMarkup(
      React.createElement(AdminSidebar, {
        language: 'en',
        activeTab: 'overview',
        activeNavKey: 'overview',
        onSelectNavItem: () => {},
        collapsed: false,
        onToggleCollapse: () => {},
        mobileOpen: false,
        onCloseMobile: () => {},
        adminRole: 'Super Admin',
        siteMaintenance: { isMaintenance: false, isMasterLockdown: false },
        onLogout: () => {},
        counts: {
          pendingAds: 2,
          rejectedAds: 1,
          activeAds: 10,
          totalAds: 13,
          reports: 0,
          pendingPayments: 1,
          registeredUsers: 25,
        },
      })
    );
    expect(sidebarHtml).toContain('bg-[#0B1739]');
    expect(sidebarHtml).toContain('MarketBD.Net Official Logo');
    expect(sidebarHtml).toContain('Dashboard Home');

    const overviewHtml = renderToStaticMarkup(
      React.createElement(AdminOverviewHome, {
        language: 'en',
        adminDisplayName: 'MarketBD Admin',
        products: [],
        registeredUsersCount: 25,
        registeredUsers: [],
        verifiedPayments: [],
        totalPromotionRevenue: 0,
        activityLogs: [],
        chatReportsCount: 0,
        dailyAnalytics: [],
        onlineSessionTelemetry: {
          status: 'connected',
          customerOnlineCount: 0,
          totalOnlineCount: 1,
          adminOnlineCount: 1,
          webOnlineCount: 1,
          androidOnlineCount: 0,
          trackingSource: 'realtime_session_heartbeat',
          lastSyncedAt: null,
        },
        siteMaintenance: { isMaintenance: false, isMasterLockdown: false },
        telemetry: {
          sms: {
            status: 'not_connected',
            balance: null,
            providerName: 'BulkSMS Dhaka',
            providerId: 'bulksmsdhaka',
            isLiveMode: false,
            hasApiKey: false,
            supportsBalance: true,
            reason: 'SMS API Key not configured',
          },
          paymentGateway: {
            status: 'not_connected',
            walletBalanceStatus: 'not_connected',
            walletBalanceReason: 'No live merchant gateway API keys configured',
            isLiveMode: false,
            configuredGateways: [],
            rawConfig: null,
          },
          apiHealth: {
            status: 'ok',
            latencyMs: 12,
            serviceName: 'MarketBD.Net API',
            checkedAt: null,
          },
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
    expect(overviewHtml).toContain('Welcome Back, MarketBD Admin');
    expect(overviewHtml).toContain('Total Ads');
    expect(overviewHtml).toContain('Total Customers');
    expect(overviewHtml).toContain('Verified Revenue');
    expect(overviewHtml).toContain('API Not Connected');
    expect(overviewHtml).toContain('Ad Status Mix');
    expect(overviewHtml).toContain('Recently Transactions');
    expect(overviewHtml).toContain('Quick Actions');
  });
});

describe('Admin Refresh Persistence & Role Preservation', () => {
  const masterAdmin: UserProfile = {
    id: 'admin-master',
    name: 'MarketBD.Net Admin',
    phone: '01634025151',
    email: 'official.marketsbd@gmail.com',
    role: 'admin',
    isVerified: true,
    isBlocked: false,
    status: 'active',
  };

  it('preserves active admin-master session over stale non-admin or unverified Firebase sessions', () => {
    expect(
      shouldPreserveStoredAdminOverFirebase(masterAdmin, 'adm_sess_123', {
        uid: 'old-seller-uid',
        email: 'seller@marketbd.net',
        emailVerified: true,
      })
    ).toBe(true);

    expect(
      shouldPreserveStoredAdminOverFirebase(masterAdmin, 'adm_sess_123', {
        uid: 'unverified-admin-uid',
        email: 'graphicsdesign23@gmail.com',
        emailVerified: false,
      })
    ).toBe(true);

    // Verified Google Admin (emailVerified === true) can sync cleanly without blocking
    expect(
      shouldPreserveStoredAdminOverFirebase(masterAdmin, 'adm_sess_123', {
        uid: 'google-admin-uid',
        email: 'graphicsdesign23@gmail.com',
        emailVerified: true,
      })
    ).toBe(false);
  });

  it('retains admin role on refresh for authorized admin emails even when Firebase emailVerified is false or Firestore doc has seller', () => {
    expect(
      resolveFirebaseUserEffectiveRole(
        { uid: 'fb-1', email: 'graphicsdesign23@gmail.com', emailVerified: false },
        { role: 'seller' },
        { ...masterAdmin, id: 'fb-1', email: 'graphicsdesign23@gmail.com' },
        'adm_sess_999'
      )
    ).toBe('admin');

    expect(
      resolveFirebaseUserEffectiveRole(
        { uid: 'fb-2', email: 'official.marketsbd@gmail.com', emailVerified: false },
        { role: 'seller' },
        null,
        null
      )
    ).toBe('admin');
  });

  it('never elevates non-admin accounts even if localStorage or Firestore is tampered with', () => {
    const fakeAdmin: UserProfile = {
      id: 'usr-tampered',
      name: 'Fake Admin',
      phone: '01700000000',
      email: 'attacker@example.com',
      role: 'admin',
      isVerified: true,
    };
    expect(isVerifiedStoredAdminProfile(fakeAdmin, 'adm_sess_spoof')).toBe(false);
    expect(
      shouldPreserveStoredAdminOverFirebase(fakeAdmin, 'adm_sess_spoof', {
        uid: 'usr-tampered',
        email: 'attacker@example.com',
        emailVerified: true,
      })
    ).toBe(false);
    expect(
      resolveFirebaseUserEffectiveRole(
        { uid: 'usr-tampered', email: 'attacker@example.com', emailVerified: true },
        { role: 'admin', phone: '01700000000' },
        fakeAdmin,
        'adm_sess_spoof'
      )
    ).toBe('seller');
  });

  it('restores admin activeTab on refresh only for effective admins', () => {
    expect(resolveInitialActiveTab(masterAdmin, 'admin', '/', '')).toBe('admin');
    expect(resolveInitialActiveTab(null, 'admin', '/', '')).toBe('home');
    expect(
      resolveInitialActiveTab(
        { id: 'u-1', name: 'Seller', phone: '01711111111', role: 'seller' },
        'admin',
        '/',
        ''
      )
    ).toBe('home');
    expect(resolveInitialActiveTab(null, null, '/admin', '')).toBe('admin');
  });
});


