import { auth, RecaptchaVerifier, signInWithPhoneNumber, ConfirmationResult } from '../lib/firebase';
import { sendPasswordResetEmail } from 'firebase/auth';
import { storage } from '../utils/storage';
import { getAdminAuthToken } from '../utils/adminAuth';

export type SmsProviderId =
  | 'bulksmsdhaka'
  | 'bulksmsbd'
  | 'greenweb'
  | 'alphasms'
  | 'sslwireless'
  | 'elitbuzz'
  | 'muthofun'
  | 'custom';

export interface SmsProviderPresetInfo {
  id: SmsProviderId;
  companyName: string;
  defaultApiUrl: string;
  supportsBalance: boolean;
  requiresSid?: boolean;
}

export const SMS_PROVIDER_OPTIONS: SmsProviderPresetInfo[] = [
  { id: 'bulksmsdhaka', companyName: 'BulkSMS Dhaka (bulksmsdhaka.net)', defaultApiUrl: 'https://bulksmsdhaka.net/api', supportsBalance: true },
  { id: 'bulksmsbd', companyName: 'BulkSMS BD (bulksmsbd.net)', defaultApiUrl: 'https://bulksmsbd.net/api', supportsBalance: true },
  { id: 'greenweb', companyName: 'GreenWeb BD (greenweb.com.bd)', defaultApiUrl: 'https://api.greenweb.com.bd/api.php', supportsBalance: false },
  { id: 'alphasms', companyName: 'Alpha SMS (sms.net.bd)', defaultApiUrl: 'https://api.sms.net.bd', supportsBalance: true },
  { id: 'sslwireless', companyName: 'SSL Wireless (sslwireless.com)', defaultApiUrl: 'https://smsplus.sslwireless.com/api/v3/send-sms', supportsBalance: false, requiresSid: true },
  { id: 'elitbuzz', companyName: 'Elitbuzz / MIMSMS (elitbuzz-bd.com)', defaultApiUrl: 'https://msg.elitbuzz-bd.com/smsapi', supportsBalance: true },
  { id: 'muthofun', companyName: 'MuthoFun (muthofun.com)', defaultApiUrl: 'https://sysadmin.muthobarta.com/api/v1/send-sms', supportsBalance: false },
  { id: 'custom', companyName: 'Custom SMS Provider (অন্যান্য কোম্পানি)', defaultApiUrl: '', supportsBalance: false },
];

export interface SMSConfig {
  isLiveMode: boolean;
  maskingEnabled?: boolean;
  senderId?: string;
}

export interface UnifiedSmsGatewayConfig {
  providerId: SmsProviderId;
  providerName: string;
  apiUrl: string;
  senderId: string;
  sid?: string;
  maskingEnabled: boolean;
  noReplyMode?: boolean;
  isLiveMode: boolean;
  otpTemplate: string;
  updatedAt?: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  hasAdminSecret: boolean;
  emailConfigured?: boolean;
  presets?: SmsProviderPresetInfo[];
}

export interface UnifiedSmsOtpResult {
  ok: boolean;
  channel?: 'sms' | 'email' | 'sandbox';
  deliveryTarget?: string;
  fallbackReason?: string;
  smsSent?: boolean;
  emailSent?: boolean;
  token?: string;
  exp?: number;
  code?: string;
  hint?: string;
  error?: string;
  providerName?: string;
  usedCaller?: string;
  usedEndpoint?: string;
  mode?: string;
}

export interface UnifiedSmsBatchItemResult {
  phone: string;
  ok: boolean;
  usedCaller?: string;
  isMaskingSender?: boolean;
  hint?: string;
}

export interface UnifiedSmsTextResult {
  ok: boolean;
  status: number;
  code?: string;
  usedCaller?: string;
  isMaskingSender?: boolean;
  noReplyEnforced?: boolean;
  providerName?: string;
  total?: number;
  sentCount?: number;
  failedCount?: number;
  results?: UnifiedSmsBatchItemResult[];
  hint?: string;
  error?: string;
  gateway?: any;
}

export interface UnifiedSmsBalanceResult {
  ok: boolean;
  status: number;
  code?: string;
  balance: number | null;
  hint?: string;
  error?: string;
  gateway?: any;
}

function isWarmupHtmlPayload(rawText: string, contentType: string | null): boolean {
  const lower = rawText.toLowerCase();
  const isHtmlType = Boolean(contentType && contentType.toLowerCase().includes('text/html'));
  return (
    isHtmlType ||
    lower.includes('starting server') ||
    lower.includes('<!doctype') ||
    lower.includes('<html') ||
    lower.includes('<style')
  );
}

function sanitizeNonJsonErrorText(rawText: string): string {
  const withoutStyleOrScript = rawText
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!withoutStyleOrScript || /starting server/i.test(withoutStyleOrScript)) {
    return 'Server is starting up. Please retry in a few seconds.';
  }
  return withoutStyleOrScript.slice(0, 140);
}

async function postUnifiedSmsApi(
  body: Record<string, any>,
  adminSecret?: string
): Promise<{ status: number; ok: boolean; data: any }> {
  const adminToken = getAdminAuthToken();
  const retryDelaysMs = [900, 1500, 2200];

  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    const response = await fetch('/api/sms', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        ...(adminSecret ? { 'x-admin-secret': adminSecret } : {}),
      },
      body: JSON.stringify(body),
    });

    let data: any = {};
    let parsedJson = false;
    let rawText = '';

    if (typeof response.text === 'function') {
      rawText = await response.text().catch(() => '');
      if (rawText) {
        try {
          data = JSON.parse(rawText);
          parsedJson = true;
        } catch {
          const contentType = typeof response.headers?.get === 'function' ? response.headers.get('content-type') : null;
          const warmup = isWarmupHtmlPayload(rawText, contentType) || [502, 503, 504].includes(response.status);
          if (warmup && attempt < retryDelaysMs.length) {
            await new Promise(resolve => setTimeout(resolve, retryDelaysMs[attempt]));
            continue;
          }
          data = {
            code: warmup ? 'SERVER_STARTING' : undefined,
            error: sanitizeNonJsonErrorText(rawText),
          };
        }
      }
    } else if (typeof response.json === 'function') {
      data = await response.json().catch(() => ({}));
      parsedJson = Boolean(data && typeof data === 'object' && Object.keys(data).length > 0);
    }

    if (!parsedJson && [502, 503, 504].includes(response.status) && attempt < retryDelaysMs.length) {
      await new Promise(resolve => setTimeout(resolve, retryDelaysMs[attempt]));
      continue;
    }

    return { status: response.status, ok: response.ok && !!data?.ok, data };
  }

  return {
    status: 503,
    ok: false,
    data: { code: 'SERVER_STARTING', error: 'Server is starting up. Please retry in a few seconds.' },
  };
}

/**
 * Fetch safe/masked unified SMS gateway configuration from server.
 */
export async function fetchUnifiedSmsConfig(): Promise<{
  ok: boolean;
  config?: UnifiedSmsGatewayConfig;
  error?: string;
}> {
  try {
    const { ok, data } = await postUnifiedSmsApi({ action: 'get_config' });
    if (!ok || !data?.config) {
      return { ok: false, error: data?.error || 'Could not load SMS gateway config' };
    }
    return { ok: true, config: data.config };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Network error loading SMS config' };
  }
}

/**
 * Save SMS Provider Company, API URL, API Key, Sender ID & OTP Template securely on server.
 */
export async function saveUnifiedSmsConfig(params: {
  providerId: SmsProviderId;
  providerName: string;
  apiUrl: string;
  apiKey?: string;
  clearApiKey?: boolean;
  senderId: string;
  sid?: string;
  maskingEnabled: boolean;
  noReplyMode?: boolean;
  isLiveMode: boolean;
  otpTemplate: string;
  updatedAt?: string;
  adminSecret?: string;
  newAdminSecret?: string;
}): Promise<{
  ok: boolean;
  status: number;
  persistedOnServer?: boolean;
  warning?: string;
  config?: UnifiedSmsGatewayConfig;
  error?: string;
}> {
  try {
    const secret =
      params.adminSecret !== undefined
        ? params.adminSecret
        : storage.getItem('marketbd_sms_admin_secret') || '';
    const { status, ok, data } = await postUnifiedSmsApi(
      {
        action: 'save_config',
        providerId: params.providerId,
        providerName: params.providerName,
        apiUrl: params.apiUrl,
        ...(params.apiKey ? { apiKey: params.apiKey } : {}),
        ...(params.clearApiKey ? { clearApiKey: true } : {}),
        senderId: params.senderId,
        sid: params.sid || '',
        maskingEnabled: params.maskingEnabled,
        noReplyMode: params.noReplyMode !== false,
        isLiveMode: params.isLiveMode,
        otpTemplate: params.otpTemplate,
        ...(params.updatedAt ? { updatedAt: params.updatedAt } : {}),
        ...(params.newAdminSecret ? { newAdminSecret: params.newAdminSecret } : {}),
      },
      secret
    );
    return {
      ok,
      status,
      persistedOnServer: data?.persistedOnServer,
      warning: data?.warning,
      config: data?.config,
      error: data?.error,
    };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Failed to save SMS gateway config' };
  }
}

export interface UnifiedOtpSendParams {
  phone?: string;
  email?: string;
  preferredChannel?: 'sms' | 'email';
  androidRetriever?: boolean;
}

/**
 * Single Unified Function: Send OTP SMS (with automatic Email OTP fallback if SMS balance unavailable) securely via /api/sms.
 */
export async function sendUnifiedSmsOtp(input: string | UnifiedOtpSendParams): Promise<UnifiedSmsOtpResult> {
  try {
    const params: UnifiedOtpSendParams = typeof input === 'string' ? { phone: input } : (input || {});
    const isAndroidApp =
      (typeof window !== 'undefined' && Boolean((window as any).MarketBDSmsRetriever)) ||
      (typeof navigator !== 'undefined' && /MarketBDAndroidApp|wv/i.test(navigator.userAgent || ''));
    const { ok, data } = await postUnifiedSmsApi({
      action: 'send_otp',
      ...(params.phone ? { phone: params.phone.trim() } : {}),
      ...(params.email ? { email: params.email.trim() } : {}),
      ...(params.preferredChannel ? { preferredChannel: params.preferredChannel } : {}),
      androidRetriever: params.androidRetriever !== undefined ? params.androidRetriever : isAndroidApp,
    });
    if (!ok) {
      return {
        ok: false,
        code: data?.code,
        hint: data?.hint,
        fallbackReason: data?.fallbackReason,
        usedCaller: data?.usedCaller,
        usedEndpoint: data?.usedEndpoint,
        error: data?.error || 'Could not send OTP. Please try again.',
      };
    }
    return {
      ok: true,
      channel: data.channel || (data.mode === 'sandbox' ? 'sandbox' : 'sms'),
      deliveryTarget: data.deliveryTarget,
      fallbackReason: data.fallbackReason,
      smsSent: Boolean(data.smsSent),
      emailSent: Boolean(data.emailSent),
      token: data.token,
      exp: data.exp,
      providerName: data.providerName,
      usedCaller: data.usedCaller,
      usedEndpoint: data.usedEndpoint,
      mode: data.mode,
    };
  } catch (err: any) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: err?.message || 'Network error while sending OTP.',
    };
  }
}

export async function testAdminSmsOtp(params: {
  phone: string;
  providerId: SmsProviderId;
  apiUrl: string;
  apiKey?: string;
  senderId: string;
  sid?: string;
  maskingEnabled: boolean;
  noReplyMode?: boolean;
  isLiveMode: boolean;
  otpTemplate: string;
  adminSecret?: string;
}): Promise<UnifiedSmsOtpResult> {
  try {
    const secret =
      params.adminSecret !== undefined
        ? params.adminSecret
        : storage.getItem('marketbd_sms_admin_secret') || '';
    const { ok, data } = await postUnifiedSmsApi(
      {
        action: 'admin_test_otp',
        phone: params.phone.trim(),
        providerId: params.providerId,
        apiUrl: params.apiUrl,
        ...(params.apiKey ? { apiKey: params.apiKey } : {}),
        senderId: params.senderId,
        sid: params.sid || '',
        maskingEnabled: params.maskingEnabled,
        noReplyMode: params.noReplyMode !== false,
        isLiveMode: params.isLiveMode,
        otpTemplate: params.otpTemplate,
      },
      secret
    );
    if (!ok) {
      return {
        ok: false,
        code: data?.code,
        hint: data?.hint,
        usedCaller: data?.usedCaller,
        usedEndpoint: data?.usedEndpoint,
        error: data?.error || 'Could not send test OTP.',
      };
    }
    return {
      ok: true,
      providerName: data.providerName,
      usedCaller: data.usedCaller,
      usedEndpoint: data.usedEndpoint,
      mode: data.mode,
    };
  } catch (err: any) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      error: err?.message || 'Network error while testing OTP.',
    };
  }
}

/**
 * Single Unified Function: Verify OTP SMS/Email code securely via /api/sms.
 */
export async function verifyUnifiedSmsOtp(params: {
  phone?: string;
  email?: string;
  code: string;
  token: string;
  exp: number;
}): Promise<{ ok: boolean; expired?: boolean; error?: string }> {
  try {
    const { ok, data } = await postUnifiedSmsApi({
      action: 'verify_otp',
      ...(params.phone ? { phone: params.phone.trim() } : {}),
      ...(params.email ? { email: params.email.trim() } : {}),
      code: params.code.trim(),
      token: params.token,
      exp: params.exp,
    });
    return {
      ok,
      expired: !!data?.expired,
      error: data?.error,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Network error while verifying OTP.',
    };
  }
}

/**
 * Single Unified Admin Function: Send custom / one-way no-reply SMS via /api/sms.
 */
export async function sendUnifiedSmsText(params: {
  phone: string;
  message: string;
  oneWayOnly?: boolean;
  appendNoReplyFooter?: boolean;
  adminSecret?: string;
}): Promise<UnifiedSmsTextResult> {
  try {
    const secret =
      params.adminSecret !== undefined
        ? params.adminSecret
        : storage.getItem('marketbd_sms_admin_secret') || '';
    const { status, ok, data } = await postUnifiedSmsApi(
      {
        action: 'send_text',
        phone: params.phone.trim(),
        message: params.message.trim(),
        oneWayOnly: params.oneWayOnly !== false,
        appendNoReplyFooter: params.appendNoReplyFooter !== false,
      },
      secret
    );
    return {
      ok,
      status,
      code: data?.code,
      usedCaller: data?.usedCaller,
      isMaskingSender: Boolean(data?.isMaskingSender),
      noReplyEnforced: data?.noReplyEnforced !== false,
      providerName: data?.providerName,
      hint: data?.hint,
      error: data?.error,
      gateway: data?.gateway,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: err?.message || 'Failed to connect to SMS gateway server.',
    };
  }
}

/**
 * Admin One-Way No-Reply Customer Mobile SMS Batch Sender (up to 50 mobile numbers per call).
 */
export async function sendBulkOneWayCustomerSms(params: {
  phones: string[];
  message: string;
  oneWayOnly?: boolean;
  appendNoReplyFooter?: boolean;
  adminSecret?: string;
}): Promise<UnifiedSmsTextResult> {
  try {
    const secret =
      params.adminSecret !== undefined
        ? params.adminSecret
        : storage.getItem('marketbd_sms_admin_secret') || '';
    const cleanPhones = params.phones.map(p => String(p || '').trim()).filter(Boolean);
    const { status, ok, data } = await postUnifiedSmsApi(
      {
        action: 'send_text',
        phones: cleanPhones,
        message: params.message.trim(),
        oneWayOnly: params.oneWayOnly !== false,
        appendNoReplyFooter: params.appendNoReplyFooter !== false,
      },
      secret
    );
    return {
      ok,
      status,
      code: data?.code,
      usedCaller: data?.usedCaller,
      isMaskingSender: Boolean(data?.isMaskingSender),
      noReplyEnforced: data?.noReplyEnforced !== false,
      providerName: data?.providerName,
      total: data?.total,
      sentCount: data?.sentCount,
      failedCount: data?.failedCount,
      results: Array.isArray(data?.results) ? data.results : undefined,
      hint: data?.hint,
      error: data?.error,
      gateway: data?.gateway,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: err?.message || 'Failed to connect to SMS gateway server.',
    };
  }
}

/**
 * Single Unified Admin Function: Check remaining SMS balance via /api/sms.
 */
export async function fetchUnifiedSmsBalance(
  adminSecret?: string
): Promise<UnifiedSmsBalanceResult> {
  try {
    const secret =
      adminSecret !== undefined
        ? adminSecret
        : storage.getItem('marketbd_sms_admin_secret') || '';
    const { status, ok, data } = await postUnifiedSmsApi({ action: 'balance' }, secret);
    const parsed = parseFloat(data?.balance);
    return {
      ok,
      status,
      code: data?.code,
      balance: isNaN(parsed) ? null : parsed,
      hint: data?.hint,
      error: data?.error,
      gateway: data?.gateway,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      balance: null,
      error: err?.message || 'Failed to check SMS balance.',
    };
  }
}

/**
 * Compatibility wrapper routed cleanly through the single unified /api/sms service.
 */
export async function sendRealSmsOtp(
  phone: string,
  otpCode: string,
  config: SMSConfig = { isLiveMode: storage.getItem('marketbd_live_mode') !== 'false' }
): Promise<{ success: boolean; message: string; gatewayResponse?: any }> {
  const cleanPhone = phone.startsWith('+88') ? phone : `+88${phone.replace(/^[^\d]/, '')}`;

  if (!config.isLiveMode) {
    return {
      success: true,
      message: `[Sandbox Mode] SMS OTP code ${otpCode} prepared for ${cleanPhone}`,
    };
  }

  // Always route through send_otp so the saved 70-char custom OTP template and No-Reply policy are applied consistently
  const otpRes = await sendUnifiedSmsOtp(phone);
  return {
    success: otpRes.ok,
    message: otpRes.ok
      ? `Unified OTP SMS dispatched to ${cleanPhone} (${otpRes.providerName || 'Gateway'}, Sender: ${otpRes.usedCaller || 'default'})`
      : (otpRes.hint || otpRes.error || 'Failed to dispatch SMS'),
    gatewayResponse: otpRes,
  };
}

/**
 * Firebase Native Recaptcha Phone OTP Initializer
 */
export function setupFirebaseRecaptcha(containerId: string): RecaptchaVerifier {
  return new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
    callback: () => {
      console.log('reCAPTCHA verified for Phone Auth');
    },
  });
}

/**
 * Trigger Firebase Phone Auth OTP
 */
export async function sendFirebasePhoneOtp(
  phone: string,
  appVerifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  const formattedPhone = phone.startsWith('+88') ? phone : `+88${phone}`;
  return await signInWithPhoneNumber(auth, formattedPhone, appVerifier);
}

/**
 * Trigger Email Password Reset via Firebase Auth
 */
export async function sendEmailPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
  try {
    await sendPasswordResetEmail(auth, email);
    return {
      success: true,
      message: `Password reset link has been sent to ${email}. Check your inbox or spam folder.`,
    };
  } catch (error: any) {
    return {
      success: false,
      message: error.message || 'Failed to send password reset email.',
    };
  }
}

export async function triggerAdLiveNotification(params: {
  adId: string;
  phone?: string;
  email?: string;
  userId?: string;
}): Promise<{
  ok: boolean;
  deduplicated?: boolean;
  smsSent?: boolean;
  emailSent?: boolean;
  smsAvailable?: boolean;
  error?: string;
}> {
  try {
    const adminToken = getAdminAuthToken();
    const res = await fetch('/api/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        ...(params.userId ? { 'x-user-id': params.userId } : {}),
      },
      body: JSON.stringify({
        action: 'ad_live',
        adId: params.adId,
        phone: params.phone || '',
        email: params.email || '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok && Boolean(data?.ok),
      deduplicated: Boolean(data?.deduplicated),
      smsSent: Boolean(data?.smsSent),
      emailSent: Boolean(data?.emailSent),
      smsAvailable: Boolean(data?.smsAvailable),
      error: data?.error,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Notification request failed' };
  }
}

export async function fetchNotificationDeliveryLogs(limit = 60): Promise<{
  ok: boolean;
  logs: any[];
  error?: string;
}> {
  try {
    const adminToken = getAdminAuthToken();
    const res = await fetch(`/api/notify?limit=${encodeURIComponent(String(limit))}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok && Boolean(data?.ok),
      logs: Array.isArray(data?.logs) ? data.logs : [],
      error: data?.error,
    };
  } catch (err: any) {
    return { ok: false, logs: [], error: err?.message || 'Failed to load logs' };
  }
}

const BN_TO_EN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toCanonicalBDPhone(raw?: string | null): string {
  const ascii = String(raw || '').replace(/[০-৯]/g, d => BN_TO_EN_DIGITS[d] || d);
  let digits = ascii.replace(/\D/g, '');
  if (digits.startsWith('00880')) digits = digits.slice(4);
  else if (digits.startsWith('880')) digits = digits.slice(2);
  else if (digits.startsWith('88') && digits.length >= 12) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('1')) digits = '0' + digits;
  return /^01[3-9]\d{8}$/.test(digits) ? digits : '';
}

export async function computePhoneRegistryHash(rawPhone?: string | null): Promise<string> {
  const canonical = toCanonicalBDPhone(rawPhone);
  if (!canonical || typeof window === 'undefined' || !window.crypto?.subtle) return '';
  try {
    const encoded = new TextEncoder().encode(`marketbd-phone:${canonical}`);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

export interface RegisteredAccountLookupResult {
  ok: boolean;
  registered: boolean;
  matchedPhone?: string;
  hasEmail?: boolean;
  authEmailHint?: string;
  isBlocked?: boolean;
  blockedReason?: string;
  error?: string;
}

export async function lookupRegisteredAccount(params: {
  phoneOrEmail?: string;
  phone?: string;
  email?: string;
}): Promise<RegisteredAccountLookupResult> {
  try {
    const { ok, data } = await postUnifiedSmsApi({
      action: 'lookup_registered_account',
      ...(params.phoneOrEmail ? { phoneOrEmail: params.phoneOrEmail.trim() } : {}),
      ...(params.phone ? { phone: params.phone.trim() } : {}),
      ...(params.email ? { email: params.email.trim() } : {}),
    });
    return {
      ok: Boolean(ok),
      registered: Boolean(data?.registered),
      matchedPhone: data?.matchedPhone,
      hasEmail: Boolean(data?.hasEmail),
      authEmailHint: data?.authEmailHint,
      isBlocked: Boolean(data?.isBlocked),
      blockedReason: data?.blockedReason,
      error: data?.error,
    };
  } catch (err: any) {
    return {
      ok: false,
      registered: false,
      error: err?.message || 'Lookup failed',
    };
  }
}

export async function syncRegisteredAccountIndex(params: {
  phone?: string;
  email?: string;
  authEmailHint?: string;
  uid?: string;
  name?: string;
  authProvider?: string;
  isBlocked?: boolean;
  blockedReason?: string;
  entries?: Array<{
    phone?: string;
    email?: string;
    authEmailHint?: string;
    uid?: string;
    name?: string;
    authProvider?: string;
    isBlocked?: boolean;
    blockedReason?: string;
  }>;
}): Promise<boolean> {
  try {
    const { ok } = await postUnifiedSmsApi({
      action: 'sync_account_index',
      ...params,
    });
    return Boolean(ok);
  } catch {
    return false;
  }
}

