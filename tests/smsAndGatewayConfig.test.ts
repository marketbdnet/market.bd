import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import smsHandler, {
  SMS_PROVIDER_PRESETS,
  dispatchSmsByProvider,
  enforceOneWaySenderId,
  hintFor,
  isReplyablePhoneNumber,
  normalizePhone,
  parseGatewayJsonPayload,
} from '../api/sms';
import { sendTransactionalEmail } from '../api/_lib/mailer';
import paymentGatewayHandler from '../api/payment-gateway';
import { signAdminToken } from '../api/admin-auth';

const SECRETS_FILE = path.join(process.cwd(), '.gateway_secrets.json');
const TMP_SECRETS_FILE = path.join(os.tmpdir(), '.marketbd_gateway_secrets.json');
const hadSecretsBefore = fs.existsSync(SECRETS_FILE);
const prevSecretsContent = hadSecretsBefore ? fs.readFileSync(SECRETS_FILE, 'utf-8') : null;

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any = null;
  const res: any = {
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(data: any) {
      body = data;
      return res;
    },
  };
  return {
    res,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
  };
}

describe('Unified SMS Provider & Payment Gateway Config APIs', () => {
  afterAll(() => {
    if (hadSecretsBefore && prevSecretsContent !== null) {
      fs.writeFileSync(SECRETS_FILE, prevSecretsContent, 'utf-8');
    } else if (fs.existsSync(SECRETS_FILE)) {
      fs.unlinkSync(SECRETS_FILE);
    }
    if (fs.existsSync(TMP_SECRETS_FILE)) {
      fs.unlinkSync(TMP_SECRETS_FILE);
    }
  });

  it('exposes Bangladesh SMS provider presets including custom provider', () => {
    expect(SMS_PROVIDER_PRESETS.bulksmsdhaka.companyName).toContain('BulkSMS Dhaka');
    expect(SMS_PROVIDER_PRESETS.bulksmsbd.companyName).toContain('BulkSMS BD');
    expect(SMS_PROVIDER_PRESETS.sslwireless.requiresSid).toBe(true);
    expect(SMS_PROVIDER_PRESETS.custom.id).toBe('custom');
  });

  it('rejects unauthenticated save_config calls on SMS and Payment Gateway endpoints', async () => {
    const unauthSms = createMockRes();
    await smsHandler({ method: 'POST', headers: {}, body: { action: 'save_config' } }, unauthSms.res);
    expect(unauthSms.statusCode).toBe(401);

    const unauthPay = createMockRes();
    await paymentGatewayHandler({ method: 'POST', headers: {}, body: { action: 'save_config' } }, unauthPay.res);
    expect(unauthPay.statusCode).toBe(401);
  });

  it('saves SMS provider company name, API URL, and masks the saved SMS API Key', async () => {
    const mockSave = createMockRes();
    await smsHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${signAdminToken()}` },
        body: {
          action: 'save_config',
          providerId: 'custom',
          providerName: 'My Custom BD SMS Ltd',
          apiUrl: 'https://sms.example.com/api',
          apiKey: 'secret-test-key-9876',
          senderId: 'MarketBD.Net',
          maskingEnabled: true,
          isLiveMode: false,
          otpTemplate: 'MarketBD OTP: {otp}',
        },
      },
      mockSave.res
    );

    expect(mockSave.statusCode).toBe(200);
    expect(mockSave.body.ok).toBe(true);
    expect(mockSave.body.config.providerName).toBe('My Custom BD SMS Ltd');
    expect(mockSave.body.config.hasApiKey).toBe(true);
    expect(mockSave.body.config.maskedApiKey).toContain('9876');
    expect(JSON.stringify(mockSave.body)).not.toContain('secret-test-key-9876');

    const mockGet = createMockRes();
    await smsHandler({ method: 'POST', headers: {}, body: { action: 'get_config' } }, mockGet.res);
    expect(mockGet.statusCode).toBe(200);
    expect(mockGet.body.config.providerName).toBe('My Custom BD SMS Ltd');
    expect(mockGet.body.config.hasApiKey).toBe(true);
  });

  it('saves Payment Gateway API keys/secrets securely and returns masked status only', async () => {
    const mockSave = createMockRes();
    await paymentGatewayHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${signAdminToken()}` },
        body: {
          action: 'save_config',
          isLiveMode: true,
          autoSettle: true,
          bkashAppKey: 'bkash-app-123',
          bkashAppSecret: 'bkash-super-secret-5544',
          nagadMerchantId: 'NAGAD-001',
          nagadMerchantKey: 'nagad-key-8899',
          rocketMerchantId: 'RCK-001',
          rocketApiKey: 'rocket-secret-7766',
          sslcommerzStoreId: 'ssl-store-01',
          sslcommerzStorePassword: 'ssl-pass-3322',
        },
      },
      mockSave.res
    );

    expect(mockSave.statusCode).toBe(200);
    expect(mockSave.body.ok).toBe(true);
    expect(mockSave.body.config.hasBkashSecret).toBe(true);
    expect(mockSave.body.config.maskedBkashSecret).toContain('5544');
    expect(mockSave.body.config.hasNagadKey).toBe(true);
    expect(mockSave.body.config.hasRocketKey).toBe(true);
    expect(mockSave.body.config.hasSslPassword).toBe(true);
    expect(JSON.stringify(mockSave.body)).not.toContain('bkash-super-secret-5544');
    expect(JSON.stringify(mockSave.body)).not.toContain('ssl-pass-3322');
  });

  it('falls back to non-masking callerID 1234 and clean single-line OTP on BulkSMS Dhaka rejection', async () => {
    const prevFetch = globalThis.fetch;
    const prevSecrets = fs.existsSync(SECRETS_FILE) ? fs.readFileSync(SECRETS_FILE, 'utf-8') : null;
    if (fs.existsSync(SECRETS_FILE)) fs.unlinkSync(SECRETS_FILE);

    const calls: string[] = [];
    (globalThis as any).fetch = async (url: string) => {
      calls.push(String(url));
      if (String(url).includes('settings/sms_config')) {
        return {
          ok: true,
          status: 200,
          text: async () => '{}',
          json: async () => ({
            fields: {
              maskingEnabled: { booleanValue: true },
              otpTemplate: { stringValue: 'Buy Sell & Exchange\nIn Bangladesh\nMarketBD.Net \nOTP is {otp}' },
            },
          }),
        };
      }
      if (String(url).includes('callerID=MarketBD.Net')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ Status: '1011', Success: 'false', Message: 'Sender ID not approved' }),
        };
      }
      if (String(url).includes('Buy+Sell')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ Status: '1006', Success: 'false', Message: 'Content Validation Error' }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ Status: '1000', Success: 'true', Message: 'Your OTP Send Successful!!' }),
      };
    };

    const prevKey = process.env.SMS_API_KEY;
    process.env.SMS_API_KEY = 'unit-test-live-key';

    try {
      const mockOtp = createMockRes();
      await smsHandler(
        {
          method: 'POST',
          headers: {},
          body: { action: 'send_otp', phone: '01711223344' },
        },
        mockOtp.res
      );

      expect(mockOtp.statusCode).toBe(200);
      expect(mockOtp.body.ok).toBe(true);
      expect(mockOtp.body.usedCaller).toBe('1234');
      expect(calls.some(c => c.includes('callerID=1234') && c.includes('Your+MarketBD.Net+OTP+is+'))).toBe(true);
    } finally {
      (globalThis as any).fetch = prevFetch;
      if (prevKey === undefined) delete process.env.SMS_API_KEY;
      else process.env.SMS_API_KEY = prevKey;
      if (prevSecrets !== null) fs.writeFileSync(SECRETS_FILE, prevSecrets, 'utf-8');
    }
  });

  it('switches cleanly between Non-Masking (1234) and Masking (MarketBD.Net) via save_config', async () => {
    const saveNonMask = createMockRes();
    await smsHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${signAdminToken()}` },
        body: {
          action: 'save_config',
          providerId: 'bulksmsdhaka',
          providerName: 'BulkSMS Dhaka (bulksmsdhaka.net)',
          apiUrl: 'https://bulksmsdhaka.net/api',
          senderId: '1234',
          maskingEnabled: false,
          isLiveMode: true,
          otpTemplate: 'Your MarketBD.Net OTP is {otp}',
        },
      },
      saveNonMask.res
    );

    expect(saveNonMask.statusCode).toBe(200);
    expect(saveNonMask.body.config.maskingEnabled).toBe(false);
    expect(saveNonMask.body.config.senderId).toBe('1234');

    const getNonMask = createMockRes();
    await smsHandler({ method: 'POST', headers: {}, body: { action: 'get_config' } }, getNonMask.res);
    expect(getNonMask.statusCode).toBe(200);
    expect(getNonMask.body.config.maskingEnabled).toBe(false);
    expect(getNonMask.body.config.senderId).toBe('1234');
  });

  it('sanitizes accidental note text in SMS_CALLER_ID and runs admin_test_otp atomically', async () => {
    const prevFetch = globalThis.fetch;
    const prevCaller = process.env.SMS_CALLER_ID;
    const prevSecrets = fs.existsSync(SECRETS_FILE) ? fs.readFileSync(SECRETS_FILE, 'utf-8') : null;
    if (fs.existsSync(SECRETS_FILE)) fs.unlinkSync(SECRETS_FILE);

    process.env.SMS_CALLER_ID = '1234 (অথবা আপনার অনুমোদিত Non-Masking / Masking Sender ID)';
    let sentUrl = '';
    (globalThis as any).fetch = async (url: string) => {
      if (String(url).includes('settings/sms_config')) {
        return { ok: true, status: 200, json: async () => ({ fields: {} }) };
      }
      sentUrl = String(url);
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ Status: '1000', Success: 'true', Message: 'Your OTP Send Successful!!' }),
      };
    };

    try {
      const getCfg = createMockRes();
      await smsHandler({ method: 'POST', headers: {}, body: { action: 'get_config' } }, getCfg.res);
      expect(getCfg.body.config.senderId).toBe('1234');

      const testOtp = createMockRes();
      await smsHandler(
        {
          method: 'POST',
          headers: { authorization: `Bearer ${signAdminToken()}` },
          body: {
            action: 'admin_test_otp',
            phone: '01711223344',
            providerId: 'bulksmsdhaka',
            apiUrl: 'https://bulksmsdhaka.net/api',
            apiKey: 'atomic-test-key',
            senderId: '1234 (helper text)',
            maskingEnabled: false,
            isLiveMode: true,
            otpTemplate: 'Your MarketBD.Net OTP is {otp}',
          },
        },
        testOtp.res
      );
      expect(testOtp.statusCode).toBe(200);
      expect(testOtp.body.ok).toBe(true);
      expect(testOtp.body.usedCaller).toBe('1234');
      expect(sentUrl).toContain('callerID=1234');
      expect(sentUrl).toContain('apikey=atomic-test-key');
    } finally {
      (globalThis as any).fetch = prevFetch;
      if (prevCaller === undefined) delete process.env.SMS_CALLER_ID;
      else process.env.SMS_CALLER_ID = prevCaller;
      if (prevSecrets !== null) fs.writeFileSync(SECRETS_FILE, prevSecrets, 'utf-8');
    }
  });

  it('blocks personal mobile numbers as Sender ID in No-Reply mode and appends Do not reply to text/OTP SMS', async () => {
    const blockedSave = createMockRes();
    await smsHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${signAdminToken()}` },
        body: {
          action: 'save_config',
          providerId: 'bulksmsdhaka',
          senderId: '01711223344',
          maskingEnabled: false,
          noReplyMode: true,
        },
      },
      blockedSave.res
    );
    expect(blockedSave.statusCode).toBe(400);
    expect(blockedSave.body.ok).toBe(false);

    const prevFetch = globalThis.fetch;
    const prevKey = process.env.SMS_API_KEY;
    process.env.SMS_API_KEY = 'no-reply-test-key';
    const sentUrls: string[] = [];
    (globalThis as any).fetch = async (url: string) => {
      const s = String(url);
      if (s.includes('settings/sms_config')) {
        return { ok: true, status: 200, json: async () => ({ fields: {} }) };
      }
      sentUrls.push(s);
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ Status: '1000', Success: 'true', Message: 'Sent' }),
      };
    };

    try {
      const textRes = createMockRes();
      await smsHandler(
        {
          method: 'POST',
          headers: { authorization: `Bearer ${signAdminToken()}` },
          body: {
            action: 'send_text',
            phone: '01711223344',
            message: 'Welcome offer active on MarketBD',
          },
        },
        textRes.res
      );
      expect(textRes.statusCode).toBe(200);
      expect(sentUrls.some(u => decodeURIComponent(u).replace(/\+/g, ' ').includes('Do not reply to this SMS'))).toBe(true);
    } finally {
      (globalThis as any).fetch = prevFetch;
      if (prevKey === undefined) delete process.env.SMS_API_KEY;
      else process.env.SMS_API_KEY = prevKey;
    }
  });

  it('calculates real verified revenue strictly from verified paid deposits with zero dummy product paymentInfo', async () => {
    const { calculateRealVerifiedRevenue } = await import('../src/utils/revenueHelper');
    const { LIVE_SYNCED_ADS } = await import('../src/data/liveSyncedAds');

    const demoCatalogProducts: any[] = [
      { id: 'cat-1', status: 'active', adType: 'featured', isFeatured: true },
      { id: 'cat-2', status: 'active', adType: 'top_ad' },
      { id: 'cat-3', status: 'active', adType: 'urgent', isUrgent: true },
      {
        id: 'unverified-boost-ad',
        status: 'active',
        adType: 'featured',
        paymentInfo: { method: 'bkash', senderNumber: '01711223344', trxId: 'TRXUNVERIFIED', amount: 599 },
      },
    ];

    expect(LIVE_SYNCED_ADS.some((ad: any) => Boolean(ad?.paymentInfo))).toBe(false);
    expect(calculateRealVerifiedRevenue(demoCatalogProducts, [])).toBe(0);
    expect(calculateRealVerifiedRevenue(LIVE_SYNCED_ADS, [])).toBe(0);

    const withRealPayments = calculateRealVerifiedRevenue(demoCatalogProducts, [
      {
        paymentId: 'PAY-1',
        orderId: 'ORD-100',
        userId: 'u1',
        customerName: 'Hasan',
        customerMobile: '01711223344',
        paymentMethod: 'bKash',
        marketbdAccountNumber: '01723230230',
        senderMobileNumber: '01711223344',
        transactionId: 'TRXPAID99',
        expectedAmount: 299,
        submittedAmount: 299,
        amountMatched: true,
        paymentDate: new Date().toISOString(),
        status: 'paid',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        paymentId: 'PAY-2',
        orderId: 'ORD-101',
        userId: 'u2',
        customerName: 'Pending',
        customerMobile: '01811223344',
        paymentMethod: 'Nagad',
        marketbdAccountNumber: '01723230230',
        senderMobileNumber: '01811223344',
        transactionId: 'TRXPENDING1',
        expectedAmount: 199,
        submittedAmount: 199,
        amountMatched: true,
        paymentDate: new Date().toISOString(),
        status: 'pending_verification',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);
    expect(withRealPayments).toBe(299);
  });

  it('returns HTTP 422 JSON (not 503) with NOT_CONFIGURED when SMS and Email providers are unconfigured', async () => {
    const prevKey = process.env.SMS_API_KEY;
    const prevSecrets = fs.existsSync(SECRETS_FILE) ? fs.readFileSync(SECRETS_FILE, 'utf-8') : null;
    delete process.env.SMS_API_KEY;

    // Clear saved gateway secrets apiKey temporarily so test exercises true unconfigured state
    const saveClear = createMockRes();
    await smsHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${signAdminToken()}` },
        body: {
          action: 'save_config',
          providerId: 'bulksmsdhaka',
          providerName: 'BulkSMS Dhaka',
          apiUrl: 'https://bulksmsdhaka.net/api',
          clearApiKey: true,
          senderId: 'MarketBD.Net',
          maskingEnabled: false,
          isLiveMode: true,
        },
      },
      saveClear.res
    );

    const prevFetch = globalThis.fetch;
    (globalThis as any).fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ fields: {} }),
      text: async () => '{}',
    });

    try {
      const otpRes = createMockRes();
      await smsHandler(
        {
          method: 'POST',
          headers: {},
          body: {
            action: 'send_otp',
            phone: '01634025151',
            email: 'graphicsdesign23@gmail.com',
          },
        },
        otpRes.res
      );
      expect(otpRes.statusCode).toBe(422);
      expect(otpRes.body?.ok).toBe(false);
      expect(otpRes.body?.code).toBe('NOT_CONFIGURED');
    } finally {
      (globalThis as any).fetch = prevFetch;
      if (prevKey !== undefined) process.env.SMS_API_KEY = prevKey;
      if (prevSecrets !== null) fs.writeFileSync(SECRETS_FILE, prevSecrets, 'utf-8');
    }
  });

  it('normalizes Bengali digits in customer phone numbers for 100% SMS/OTP delivery', () => {
    expect(normalizePhone('০১৭১২-৩৪৫৬৭৮')).toBe('01712345678');
    expect(normalizePhone('+৮৮০১৮১২৩৪৫৬৭৮')).toBe('01812345678');
    expect(normalizePhone('8801634025151')).toBe('01634025151');
  });

  it('enforces strict one-way no-reply Sender IDs (allows masking, 1234, 096 IP pools; blocks replyable mobile numbers)', () => {
    expect(isReplyablePhoneNumber('MarketBD.Net')).toBe(false);
    expect(isReplyablePhoneNumber('1234')).toBe(false);
    expect(isReplyablePhoneNumber('8809617613541')).toBe(false);
    expect(isReplyablePhoneNumber('09612440000')).toBe(false);

    expect(isReplyablePhoneNumber('01712345678')).toBe(true);
    expect(isReplyablePhoneNumber('+8801634025151')).toBe(true);
    expect(isReplyablePhoneNumber('008801811223344')).toBe(true);
    expect(isReplyablePhoneNumber('12345678')).toBe(true);

    expect(enforceOneWaySenderId('01712345678', false, true)).toBe('1234');
    expect(enforceOneWaySenderId('+8801634025151', true, true)).toBe('MarketBD.Net');
    expect(enforceOneWaySenderId('8809617613541', false, true)).toBe('8809617613541');
  });

  it('guarantees non-OTP SMS delivery via one-way fallback (1234 / 8809617613541 / 8809612440000) without replyable numbers', async () => {
    const dhakaCalls: string[] = [];
    const dhakaRes = await dispatchSmsByProvider({
      providerId: 'bulksmsdhaka',
      apiUrl: 'https://bulksmsdhaka.net/api',
      apiKey: 'k1',
      senderId: 'MarketBD.Net',
      phone: '01711223344',
      message: 'Dear Customer,\nYour offer is active!\n(Do not reply to this SMS)',
      isOtp: false,
      noReplyMode: true,
      fetcher: async (url) => {
        dhakaCalls.push(url);
        if (url.includes('callerID=MarketBD.Net')) {
          return { httpStatus: 200, json: { Status: '1011', Success: 'false' }, raw: 'unapproved' };
        }
        if (decodeURIComponent(url).includes('\n')) {
          return { httpStatus: 200, json: { Status: '1006', Success: 'false' }, raw: 'content invalid' };
        }
        return { httpStatus: 200, json: { Status: '1000', Success: 'true' }, raw: 'ok' };
      },
    });
    expect(dhakaRes.usedCaller).toBe('1234');
    expect(dhakaRes.g.json.Status).toBe('1000');
    expect(dhakaCalls.some(u => u.includes('sendtext') && u.includes('callerID=1234'))).toBe(true);

    const bdRes = await dispatchSmsByProvider({
      providerId: 'bulksmsbd',
      apiUrl: 'https://bulksmsbd.net/api',
      apiKey: 'k2',
      senderId: 'MarketBD.Net',
      phone: '01711223344',
      message: 'MarketBD Alert',
      isOtp: false,
      noReplyMode: true,
      fetcher: async (url) => {
        if (url.includes('senderid=MarketBD.Net')) {
          return { httpStatus: 200, json: { response_code: 1011, error_message: 'Invalid senderid' }, raw: '' };
        }
        return { httpStatus: 200, json: { response_code: 202 }, raw: '' };
      },
    });
    expect(bdRes.usedCaller).toBe('8809617613541');
    expect(bdRes.g.json.response_code).toBe(202);

    const elitRes = await dispatchSmsByProvider({
      providerId: 'elitbuzz',
      apiUrl: 'https://msg.elitbuzz-bd.com/smsapi',
      apiKey: 'k3',
      senderId: 'MarketBD.Net',
      phone: '01711223344',
      message: 'MarketBD Alert',
      isOtp: false,
      noReplyMode: true,
      fetcher: async (url) => {
        if (url.includes('senderid=MarketBD.Net')) {
          return { httpStatus: 200, json: { response_code: 1011 }, raw: 'invalid' };
        }
        return { httpStatus: 200, raw: 'SMS SUBMITTED: ID123' } as any;
      },
    });
    expect(elitRes.usedCaller).toBe('8809612440000');
  });

  it('sends transactional emails with strict one-way no-reply headers and reply_to while preserving plain text verbatim', async () => {
    const prevResend = process.env.RESEND_API_KEY;
    const prevFrom = process.env.EMAIL_FROM;
    const prevFetch = globalThis.fetch;
    process.env.RESEND_API_KEY = 'test-resend-key';
    delete process.env.EMAIL_FROM;

    let sentBody: any = null;
    (globalThis as any).fetch = async (_url: string, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body || '{}'));
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: 'msg_noreply_1' }),
      };
    };

    try {
      const exactText = 'Your MarketBD OTP is 123456';
      const emailRes = await sendTransactionalEmail({
        to: 'customer@example.com',
        subject: 'OTP Verification',
        text: exactText,
      });

      expect(emailRes.ok).toBe(true);
      expect(sentBody.from).toBe('MarketBD.Net <no-reply@marketbd.net>');
      expect(sentBody.reply_to).toBe('no-reply@marketbd.net');
      expect(sentBody.text).toBe(exactText);
      expect(sentBody.html).toContain('Replies to this email are disabled');
      expect(sentBody.headers['Auto-Submitted']).toBe('auto-generated');
      expect(sentBody.headers['X-Auto-Response-Suppress']).toBe('All');
      expect(sentBody.headers.Precedence).toBe('bulk');
    } finally {
      (globalThis as any).fetch = prevFetch;
      if (prevResend === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevResend;
      if (prevFrom === undefined) delete process.env.EMAIL_FROM;
      else process.env.EMAIL_FROM = prevFrom;
    }
  });

  it('recovers embedded JSON after upstream PHP Warning prefixes and sanitizes pure PHP/Composer crash HTML cleanly', async () => {
    const phpWarningPrefix =
      '<br />\n<b>Warning</b>: require(/www/wwwroot/bulksmsdhaka.net/vendor/composer/../symfony/polyfill-php85/bootstrap.php): Failed to open stream: No such file or directory in <b>/www/wwwroot/bulksmsdhaka.net/vendor/composer/autoload_real.php</b> on line <b>41</b><br />\n';

    const parsedBal = parseGatewayJsonPayload(
      `${phpWarningPrefix}{"Status":"1000","Success":"true","Balance":"245.50"}`
    );
    expect(parsedBal).toEqual({ Status: '1000', Success: 'true', Balance: '245.50' });

    const fatalOnlyRaw = `${phpWarningPrefix}<br />\n<b>Fatal error</b>: Uncaught Error: Failed opening required '/www/wwwroot/bulksmsdhaka.net/vendor/symfony/polyfill-php85/bootstrap.php'`;
    expect(parseGatewayJsonPayload(fatalOnlyRaw)).toBeNull();

    const cleanHint = hintFor({ httpStatus: 200, json: null, raw: fatalOnlyRaw });
    expect(cleanHint).not.toContain('<b>');
    expect(cleanHint).not.toContain('<br');
    expect(cleanHint).toContain('bulksmsdhaka.net');
    expect(cleanHint).toContain('PHP/Composer');

    const prevFetch = globalThis.fetch;
    const prevKey = process.env.SMS_API_KEY;
    const prevSecrets = fs.existsSync(SECRETS_FILE) ? fs.readFileSync(SECRETS_FILE, 'utf-8') : null;
    if (fs.existsSync(SECRETS_FILE)) fs.unlinkSync(SECRETS_FILE);
    process.env.SMS_API_KEY = 'php-warning-test-key';

    let gatewayCalls = 0;
    (globalThis as any).fetch = async (url: string) => {
      const s = String(url);
      if (s.includes('firestore.googleapis.com')) {
        return { ok: true, status: 200, json: async () => ({ fields: {} }), text: async () => '{}' };
      }
      gatewayCalls++;
      if (s.includes('getBalance')) {
        return {
          ok: true,
          status: 200,
          text: async () => `${phpWarningPrefix}{"Status":"1000","Success":"true","Balance":"120.00"}`,
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => `${phpWarningPrefix}{"Status":"1000","Success":"true","Message":"OTP Send Successful"}`,
      };
    };

    try {
      const balRes = createMockRes();
      await smsHandler(
        {
          method: 'POST',
          headers: { authorization: `Bearer ${signAdminToken()}` },
          body: { action: 'balance' },
        },
        balRes.res
      );
      expect(balRes.statusCode).toBe(200);
      expect(balRes.body.ok).toBe(true);
      expect(balRes.body.balance).toBe('120.00');

      // Now simulate fatal Composer crash with NO JSON at all during send_otp -> stops immediately without spamming 6 retries
      gatewayCalls = 0;
      (globalThis as any).fetch = async (url: string) => {
        const s = String(url);
        if (s.includes('firestore.googleapis.com')) {
          return { ok: true, status: 200, json: async () => ({ fields: {} }), text: async () => '{}' };
        }
        gatewayCalls++;
        return { ok: true, status: 200, text: async () => fatalOnlyRaw };
      };

      const otpCrashRes = createMockRes();
      await smsHandler(
        {
          method: 'POST',
          headers: {},
          body: { action: 'send_otp', phone: '01711223344' },
        },
        otpCrashRes.res
      );
      expect(otpCrashRes.statusCode).toBe(424);
      expect(otpCrashRes.body.ok).toBe(false);
      expect(otpCrashRes.body.hint).toContain('bulksmsdhaka.net');
      expect(otpCrashRes.body.hint).not.toContain('<b>');
      // 1 balance check + 1 single stopped dispatch attempt = 2 calls (not 6+ redundant retries)
      expect(gatewayCalls).toBeLessThanOrEqual(2);
    } finally {
      (globalThis as any).fetch = prevFetch;
      if (prevKey === undefined) delete process.env.SMS_API_KEY;
      else process.env.SMS_API_KEY = prevKey;
      if (prevSecrets !== null) fs.writeFileSync(SECRETS_FILE, prevSecrets, 'utf-8');
    }
  });

  it('preserves ANDROID_SMS_APP_HASH on Android Retriever fallback and does not stall OTP response on Firestore log latency', async () => {
    const prevFetch = globalThis.fetch;
    const prevKey = process.env.SMS_API_KEY;
    const prevHash = process.env.ANDROID_SMS_APP_HASH;
    const prevSecrets = fs.existsSync(SECRETS_FILE) ? fs.readFileSync(SECRETS_FILE, 'utf-8') : null;
    if (fs.existsSync(SECRETS_FILE)) fs.unlinkSync(SECRETS_FILE);

    process.env.SMS_API_KEY = 'android-retriever-test-key';
    process.env.ANDROID_SMS_APP_HASH = 'Fa+9qCX9VSu';

    const sentUrls: string[] = [];
    (globalThis as any).fetch = async (url: string) => {
      const s = String(url);
      if (s.includes('settings/sms_config')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            fields: {
              maskingEnabled: { booleanValue: false },
              senderId: { stringValue: '1234' },
              otpTemplate: { stringValue: 'Custom\nMultiline\nOTP {otp}' },
            },
          }),
          text: async () => '{}',
        };
      }
      if (s.includes('notification_logs')) {
        // Simulate slow/denied Firestore write — must NOT delay OTP HTTP response
        await new Promise((r) => setTimeout(r, 1500));
        return { ok: false, status: 403, text: async () => 'PERMISSION_DENIED' };
      }
      sentUrls.push(s);
      if (s.includes('Custom')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ Status: '1006', Success: 'false' }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ Status: '1000', Success: 'true', Message: 'OK' }) };
    };

    try {
      const t0 = Date.now();
      const otpRes = createMockRes();
      await smsHandler(
        {
          method: 'POST',
          headers: {},
          body: { action: 'send_otp', phone: '01711223344', androidRetriever: true },
        },
        otpRes.res
      );
      const elapsedMs = Date.now() - t0;

      expect(otpRes.statusCode).toBe(200);
      expect(otpRes.body.ok).toBe(true);
      expect(otpRes.body.smsSent).toBe(true);
      expect(elapsedMs).toBeLessThan(1000);
      const lastDispatch = decodeURIComponent(sentUrls[sentUrls.length - 1] || '');
      expect(lastDispatch).toContain('<#>');
      expect(lastDispatch).toContain('Fa+9qCX9VSu');
    } finally {
      (globalThis as any).fetch = prevFetch;
      if (prevKey === undefined) delete process.env.SMS_API_KEY;
      else process.env.SMS_API_KEY = prevKey;
      if (prevHash === undefined) delete process.env.ANDROID_SMS_APP_HASH;
      else process.env.ANDROID_SMS_APP_HASH = prevHash;
      if (prevSecrets !== null) fs.writeFileSync(SECRETS_FILE, prevSecrets, 'utf-8');
    }
  });
});


