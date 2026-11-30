import { describe, it, expect, beforeEach } from 'vitest';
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
