import { useCallback, useEffect, useState } from 'react';
import {
  fetchUnifiedSmsBalance,
  fetchUnifiedSmsConfig,
  SMS_PROVIDER_OPTIONS,
  UnifiedSmsGatewayConfig,
} from '../services/smsService';
import {
  fetchPaymentGatewayConfig,
  ServerPaymentGatewaySummary,
} from '../services/paymentGateway';

export interface SmsBalanceTelemetry {
  status: 'loading' | 'connected' | 'not_connected' | 'unavailable';
  balance: number | null;
  providerName: string;
  providerId: string;
  isLiveMode: boolean;
  hasApiKey: boolean;
  supportsBalance: boolean;
  needsUnlock?: boolean;
  reason?: string;
}

export interface PaymentGatewayTelemetry {
  status: 'loading' | 'live_configured' | 'sandbox_configured' | 'not_connected' | 'unavailable';
  walletBalanceStatus: 'not_connected' | 'unavailable';
  walletBalanceReason: string;
  isLiveMode: boolean;
  configuredGateways: string[];
  rawConfig: ServerPaymentGatewaySummary | null;
}

export interface ApiHealthTelemetry {
  status: 'loading' | 'ok' | 'unavailable';
  latencyMs: number | null;
  serviceName: string;
  checkedAt: string | null;
}

export interface AdminEnterpriseTelemetry {
  sms: SmsBalanceTelemetry;
  paymentGateway: PaymentGatewayTelemetry;
  apiHealth: ApiHealthTelemetry;
  isRefreshing: boolean;
  lastRefreshedAt: string | null;
  refreshTelemetry: () => Promise<void>;
}

/**
 * Pure helper to classify SMS Balance state strictly from real API responses.
 * Never returns dummy numbers or misleading 0 fallbacks.
 */
export function resolveSmsBalanceTelemetry(params: {
  configOk: boolean;
  config?: UnifiedSmsGatewayConfig;
  balanceRes?: {
    ok: boolean;
    status: number;
    code?: string;
    balance: number | null;
    hint?: string;
    error?: string;
  };
}): SmsBalanceTelemetry {
  const cfg = params.config;
  const providerId = cfg?.providerId || 'bulksmsdhaka';
  const preset = SMS_PROVIDER_OPTIONS.find(p => p.id === providerId);
  const providerName = cfg?.providerName || preset?.companyName || 'SMS Gateway';
  const supportsBalance = preset?.supportsBalance ?? false;
  const hasApiKey = Boolean(cfg?.hasApiKey);
  const isLiveMode = Boolean(cfg?.isLiveMode);

  if (!params.configOk || !cfg) {
    return {
      status: 'unavailable',
      balance: null,
      providerName: 'SMS Gateway',
      providerId,
      isLiveMode: false,
      hasApiKey: false,
      supportsBalance,
      reason: 'Gateway API unreachable',
    };
  }

  if (!hasApiKey) {
    return {
      status: 'not_connected',
      balance: null,
      providerName,
      providerId,
      isLiveMode,
      hasApiKey: false,
      supportsBalance,
      reason: 'SMS API Key not configured',
    };
  }

  const bal = params.balanceRes;
  if (bal && bal.ok && typeof bal.balance === 'number' && Number.isFinite(bal.balance)) {
    return {
      status: 'connected',
      balance: bal.balance,
      providerName,
      providerId,
      isLiveMode,
      hasApiKey: true,
      supportsBalance: true,
    };
  }

  if (bal && (bal.status === 401 || bal.status === 422 || bal.status === 503 || bal.code === 'NOT_CONFIGURED')) {
    const is401 = bal.status === 401;
    return {
      status: 'not_connected',
      balance: null,
      providerName,
      providerId,
      isLiveMode,
      hasApiKey,
      supportsBalance,
      needsUnlock: is401,
      reason: is401
        ? 'Admin Passcode Required — Click to Unlock'
        : bal.error || 'SMS API Key not configured',
    };
  }

  if (!supportsBalance) {
    return {
      status: 'unavailable',
      balance: null,
      providerName,
      providerId,
      isLiveMode,
      hasApiKey,
      supportsBalance: false,
      reason: 'Provider does not expose a live balance API',
    };
  }

  return {
    status: 'unavailable',
    balance: null,
    providerName,
    providerId,
    isLiveMode,
    hasApiKey,
    supportsBalance,
    reason: bal?.hint || bal?.error || 'Live provider balance unavailable',
  };
}

/**
 * Pure helper to classify Payment Gateway Status & Balance strictly from /api/payment-gateway config.
 * MFS merchant credentials do not expose automated wallet balances, so balance is always explicit
 * "Unavailable" or "API Not Connected" — never fake.
 */
export function resolvePaymentGatewayTelemetry(params: {
  ok: boolean;
  config?: ServerPaymentGatewaySummary;
  error?: string;
}): PaymentGatewayTelemetry {
  if (!params.ok || !params.config) {
    return {
      status: 'unavailable',
      walletBalanceStatus: 'unavailable',
      walletBalanceReason: params.error || 'Payment Gateway API unreachable',
      isLiveMode: false,
      configuredGateways: [],
      rawConfig: null,
    };
  }

  const c = params.config;
  const configuredGateways: string[] = [];
  if (c.bkashAppKey && c.hasBkashSecret) configuredGateways.push('bKash');
  if (c.nagadMerchantId && c.hasNagadKey) configuredGateways.push('Nagad');
  if (c.rocketMerchantId && c.hasRocketKey) configuredGateways.push('Rocket');
  if (c.sslcommerzStoreId && c.hasSslPassword) configuredGateways.push('SSLCommerz');

  if (configuredGateways.length === 0) {
    return {
      status: 'not_connected',
      walletBalanceStatus: 'not_connected',
      walletBalanceReason: 'No live merchant gateway API keys configured',
      isLiveMode: Boolean(c.isLiveMode),
      configuredGateways: [],
      rawConfig: c,
    };
  }

  return {
    status: c.isLiveMode ? 'live_configured' : 'sandbox_configured',
    walletBalanceStatus: 'unavailable',
    walletBalanceReason: 'Gateway wallet balance API not exposed by merchant endpoints',
    isLiveMode: Boolean(c.isLiveMode),
    configuredGateways,
    rawConfig: c,
  };
}

export function useAdminEnterpriseTelemetry(enabled: boolean): AdminEnterpriseTelemetry {
  const [sms, setSms] = useState<SmsBalanceTelemetry>({
    status: 'loading',
    balance: null,
    providerName: 'Loading...',
    providerId: 'bulksmsdhaka',
    isLiveMode: false,
    hasApiKey: false,
    supportsBalance: true,
  });

  const [paymentGateway, setPaymentGateway] = useState<PaymentGatewayTelemetry>({
    status: 'loading',
    walletBalanceStatus: 'not_connected',
    walletBalanceReason: 'Checking gateway status...',
    isLiveMode: false,
    configuredGateways: [],
    rawConfig: null,
  });

  const [apiHealth, setApiHealth] = useState<ApiHealthTelemetry>({
    status: 'loading',
    latencyMs: null,
    serviceName: 'MarketBD.Net API',
    checkedAt: null,
  });

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);

  const refreshTelemetry = useCallback(async () => {
    if (!enabled) return;
    setIsRefreshing(true);

    const healthStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const healthPromise = fetch('/api/health', { cache: 'no-store' })
      .then(async res => {
        const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.status === 'ok') {
          return {
            status: 'ok' as const,
            latencyMs: Math.max(1, Math.round(end - healthStart)),
            serviceName: String(data.name || 'MarketBD.Net API'),
            checkedAt: new Date().toISOString(),
          };
        }
        return {
          status: 'unavailable' as const,
          latencyMs: null,
          serviceName: 'MarketBD.Net API',
          checkedAt: new Date().toISOString(),
        };
      })
      .catch(() => ({
        status: 'unavailable' as const,
        latencyMs: null,
        serviceName: 'MarketBD.Net API',
        checkedAt: new Date().toISOString(),
      }));

    const smsPromise = (async () => {
      const cfgRes = await fetchUnifiedSmsConfig();
      if (!cfgRes.ok || !cfgRes.config) {
        return resolveSmsBalanceTelemetry({ configOk: false });
      }
      if (!cfgRes.config.hasApiKey) {
        return resolveSmsBalanceTelemetry({ configOk: true, config: cfgRes.config });
      }
      const balRes = await fetchUnifiedSmsBalance();
      return resolveSmsBalanceTelemetry({
        configOk: true,
        config: cfgRes.config,
        balanceRes: balRes,
      });
    })();

    const paymentPromise = fetchPaymentGatewayConfig().then(res =>
      resolvePaymentGatewayTelemetry(res)
    );

    const [healthResult, smsResult, paymentResult] = await Promise.all([
      healthPromise,
      smsPromise,
      paymentPromise,
    ]);

    setApiHealth(healthResult);
    setSms(smsResult);
    setPaymentGateway(paymentResult);
    setLastRefreshedAt(new Date().toISOString());
    setIsRefreshing(false);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    refreshTelemetry();
    const onUnlocked = () => {
      refreshTelemetry();
    };
    window.addEventListener('marketbd:admin_session_unlocked', onUnlocked);
    return () => window.removeEventListener('marketbd:admin_session_unlocked', onUnlocked);
  }, [enabled, refreshTelemetry]);

  return {
    sms,
    paymentGateway,
    apiHealth,
    isRefreshing,
    lastRefreshedAt,
    refreshTelemetry,
  };
}
