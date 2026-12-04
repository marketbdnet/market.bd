import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { safeParseJsonBody } from '../api/_lib/http';
import {
  AD_LIVE_SMS_TEXT,
  AD_LIVE_EMAIL_SUBJECT,
  AD_LIVE_EMAIL_BODY,
  getDeliveryLogs,
  resetNotifyDedupForTest,
} from '../api/_lib/notifyEngine';
import { triggerAdLiveNotification } from '../api/_lib/notifyHandler';
import smsHandler from '../api/sms';
import { classifySupportRuleFallback } from '../api/support-ai';
import supportAiHandler from '../api/support-ai';
import supportTicketsHandler from '../api/_lib/supportTicketsHandler';
import { signAdminToken } from '../api/admin-auth';
import {
  DEFAULT_FESTIVAL_GREETING,
  isFestivalScheduleActive,
} from '../src/components/Navbar/FestivalGreetingDisplay';
import {
  computeScaledDimensions,
  estimateDataUrlBytes,
} from '../src/utils/imageUtils';
import syncStateHandler from '../api/sync/state';

const ROOT = process.cwd();

function makeMockRes() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as any,
    setHeader(k: string, v: string) {
      res.headers[k] = v;
      return res;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: any) {
      res.body = payload;
      return res;
    },
    end() {
      return res;
    },
  };
  return res;
}

describe('All 6 Production Upgrades Verification', () => {
  const originalFetch = globalThis.fetch;
  const envBackup: Record<string, string | undefined> = {};

  const setEnv = (vars: Record<string, string | undefined>) => {
    for (const [k, v] of Object.entries(vars)) {
      if (!(k in envBackup)) envBackup[k] = process.env[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };

  beforeEach(() => {
    resetNotifyDedupForTest();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    vi.restoreAllMocks();
  });

  // -----------------------------------------------------------------------
  // 1. Official Logo Favicon & Manifest & Browser Metadata
  // -----------------------------------------------------------------------
  it('1. Sets Official MarketBD logo favicon files and references cleanly across index.html, manifest.json & vercel.json', () => {
    const requiredPublicFiles = [
      'public/favicon.ico',
      'public/favicon-16x16.png',
      'public/favicon-32x32.png',
      'public/favicon-48x48.png',
      'public/favicon.png',
      'public/icon-192.png',
      'public/icon-512.png',
      'public/marketbd_logo.png',
    ];
    for (const rel of requiredPublicFiles) {
      const full = path.join(ROOT, rel);
      expect(fs.existsSync(full), `Missing favicon asset: ${rel}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(200);
    }

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');
    expect(indexHtml).toContain('/favicon.ico');
    expect(indexHtml).toContain('/favicon-32x32.png');
    expect(indexHtml).toContain('/favicon-16x16.png');
    expect(indexHtml).toContain('/icon-192.png');

    const manifestJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf-8'));
    expect(Array.isArray(manifestJson.icons)).toBe(true);
    expect(manifestJson.icons.some((i: any) => String(i.src).includes('icon-192.png'))).toBe(true);
    expect(manifestJson.icons.some((i: any) => String(i.src).includes('icon-512.png'))).toBe(true);

    const vercelJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf-8'));
    const headersStr = JSON.stringify(vercelJson.headers || []);
    expect(headersStr).toContain('favicon');
  });

  // -----------------------------------------------------------------------
  // 2. Festival & Greeting Management + Scheduling + Greeting Picture Sync
  // -----------------------------------------------------------------------
  it('2. Evaluates Festival & Greeting schedule, image compression bounds, Admin Firestore publish, and Website display', async () => {
    const base = { ...DEFAULT_FESTIVAL_GREETING, enabled: true };
    expect(isFestivalScheduleActive({ ...base, enabled: false })).toBe(false);
    expect(isFestivalScheduleActive({ ...base, startAt: '', endAt: '' })).toBe(true);

    const now = Date.parse('2026-06-15T12:00:00.000Z');
    expect(
      isFestivalScheduleActive(
        { ...base, startAt: '2026-06-16T00:00:00.000Z', endAt: '2026-06-20T00:00:00.000Z' },
        now
      )
    ).toBe(false);
    expect(
      isFestivalScheduleActive(
        { ...base, startAt: '2026-06-10T00:00:00.000Z', endAt: '2026-06-20T00:00:00.000Z' },
        now
      )
    ).toBe(true);
    expect(
      isFestivalScheduleActive(
        { ...base, startAt: '2026-06-01T00:00:00.000Z', endAt: '2026-06-14T23:59:59.000Z' },
        now
      )
    ).toBe(false);

    // Proportional scaling bounds for greeting image compression
    expect(computeScaledDimensions(2400, 1200, 1200, 600)).toEqual({ width: 1200, height: 600 });
    expect(computeScaledDimensions(1600, 1600, 1200, 600)).toEqual({ width: 600, height: 600 });
    expect(computeScaledDimensions(800, 400, 1200, 600)).toEqual({ width: 800, height: 400 });
    expect(estimateDataUrlBytes('data:image/webp;base64,AAAA')).toBe(3);

    const adminOptions = fs.readFileSync(path.join(ROOT, 'src/components/Admin/AdminOptionsListView.tsx'), 'utf-8');
    const adminNavConfig = fs.readFileSync(path.join(ROOT, 'src/components/Admin/adminNavigationConfig.ts'), 'utf-8');
    expect(adminOptions + adminNavConfig).toContain("'festival'");
    const navbar = fs.readFileSync(path.join(ROOT, 'src/components/Navbar/Navbar.tsx'), 'utf-8');
    expect(navbar).toContain('FestivalGreetingDisplay');
    const appTsx = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf-8');
    expect(appTsx).toContain('FestivalGreetingDisplay');

    const greetingDisplaySrc = fs.readFileSync(
      path.join(ROOT, 'src/components/Navbar/FestivalGreetingDisplay.tsx'),
      'utf-8'
    );
    expect(greetingDisplaySrc).toContain('hasBannerImage');
    expect(greetingDisplaySrc).toContain('lightboxOpen');
    expect(greetingDisplaySrc).not.toContain('w-12 h-12 sm:w-14 sm:h-14');

    const greetingAdminSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/Admin/FestivalGreetingAdminPanel.tsx'),
      'utf-8'
    );
    expect(greetingAdminSrc).toContain('compressImageFileToDataUrl');
    expect(greetingAdminSrc).toContain("doc(db, 'settings', 'festival_greeting')");
    expect(greetingAdminSrc).toContain('handleGoogleAdminCloudSync');

    // Server /api/sync/state handles compressed festivalGreeting updates and rejects oversized >900KB payloads
    setEnv({ ADMIN_SESSION_SECRET: 'test-admin-secret-32chars-xxxxxxxx' });
    const adminToken = signAdminToken();
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 })) as any;

    const postRes = makeMockRes();
    await syncStateHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          festivalGreeting: {
            ...DEFAULT_FESTIVAL_GREETING,
            enabled: true,
            bannerEnabled: true,
            bannerImageUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
            updatedAt: '2026-12-04T12:00:00.000Z',
          },
        },
      },
      postRes
    );
    expect(postRes.statusCode).toBe(200);
    expect(postRes.body.data.festivalGreeting.enabled).toBe(true);
    expect(postRes.body.data.festivalGreeting.bannerImageUrl).toContain('data:image/webp;base64,');

    const getRes = makeMockRes();
    await syncStateHandler({ method: 'GET', headers: {} }, getRes);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body.data.festivalGreeting.enabled).toBe(true);
    expect(getRes.body.data.festivalGreeting.bannerImageUrl).toContain('data:image/webp;base64,');
  });

  // -----------------------------------------------------------------------
  // 3. Vercel NodeNext ESM & Safe Body Parsing
  // -----------------------------------------------------------------------
  it('3. Prevents FUNCTION_INVOCATION_FAILED via safeParseJsonBody and explicit .js relative imports in /api', () => {
    expect(safeParseJsonBody({ body: '{"action":"send_otp","phone":"01711111111"}' })).toEqual({
      action: 'send_otp',
      phone: '01711111111',
    });
    expect(safeParseJsonBody({ body: Buffer.from('{"ok":true}') })).toEqual({ ok: true });
    expect(safeParseJsonBody({ body: 'not-valid-json' })).toEqual({});
    expect(safeParseJsonBody({ body: undefined })).toEqual({});

    const apiFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) apiFiles.push(full);
      }
    };
    walk(path.join(ROOT, 'api'));
    expect(apiFiles.length).toBeGreaterThan(8);

    const importRegex = /(?:from|import)\s+['"](\.\.?\/[^'"]+)['"]/g;
    for (const file of apiFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      let match: RegExpExecArray | null;
      while ((match = importRegex.exec(content)) !== null) {
        const relImport = match[1];
        expect(
          relImport.endsWith('.js') || relImport.endsWith('.json'),
          `Missing .js ESM extension in ${path.relative(ROOT, file)}: ${relImport}`
        ).toBe(true);
      }
    }
  });

  // -----------------------------------------------------------------------
  // 4. Customer Help & Support Center AI Isolation (3-Tier Routing, Zero Inbox Leak)
  // -----------------------------------------------------------------------
  it('4. Routes Help Center questions into simple/complex/critical tiers and keeps Inbox completely isolated', async () => {
    expect(classifySupportRuleFallback('How do I post a free ad?')).toBe('simple');
    expect(classifySupportRuleFallback('My bKash TrxID payment pending issue refund')).toBe('complex');
    expect(classifySupportRuleFallback('Urgent fraud scam hacked my account cyber crime')).toBe('critical');

    setEnv({
      GEMINI_API_KEY: '',
      ADMIN_SESSION_SECRET: 'test-admin-secret-32chars-xxxxxxxx',
    });

    // Complex query queues for Admin Approval even without GEMINI_API_KEY
    const resComplex = makeMockRes();
    await supportAiHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          question: 'My bKash TrxID payment pending verification refund request',
          userId: 'user_test_support_1',
          userName: 'Karim',
        },
      },
      resComplex
    );
    expect(resComplex.statusCode).toBe(200);
    expect(resComplex.body.ok).toBe(true);
    expect(resComplex.body.isolatedToHelpCenter).toBe(true);
    expect(resComplex.body.tier).toBe('complex');
    expect(resComplex.body.status).toBe('pending_admin_approval');

    const complexTicketId = resComplex.body.ticket.id;
    const adminToken = signAdminToken();

    // Admin approves AI draft -> strictly in Help Center ticket store
    const resApprove = makeMockRes();
    await supportTicketsHandler(
      {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
        body: {
          action: 'approve_ai_reply',
          ticketId: complexTicketId,
          replyText: 'Your bKash transaction has been verified and ad promoted.',
        },
      },
      resApprove
    );
    expect(resApprove.statusCode).toBe(200);
    expect(resApprove.body.ticket.status).toBe('admin_approved');
    expect(resApprove.body.ticket.finalReply).toContain('verified');

    // Critical query -> escalates immediately to Human Support Desk
    const resCritical = makeMockRes();
    await supportAiHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          question: 'Someone hacked my account and threatened scam fraud',
          userId: 'user_test_support_2',
          userName: 'Nadia',
        },
      },
      resCritical
    );
    expect(resCritical.statusCode).toBe(200);
    expect(resCritical.body.tier).toBe('critical');
    expect(resCritical.body.status).toBe('escalated_human');
    expect(resCritical.body.escalatedToHumanDesk).toBe(true);

    // Strict Inbox isolation verification in frontend Help Center & Admin Support components
    const careChatSrc = fs.readFileSync(path.join(ROOT, 'src/components/Chat/CustomerCareChat.tsx'), 'utf-8');
    const adminSupportSrc = fs.readFileSync(path.join(ROOT, 'src/components/Admin/SupportTicketsAdminPanel.tsx'), 'utf-8');
    expect(careChatSrc).not.toContain('openChatWithCustomer');
    expect(careChatSrc).not.toContain('chatThreads');
    expect(careChatSrc).not.toContain('unreadChats');
    expect(adminSupportSrc).not.toContain('openChatWithCustomer');
    expect(adminSupportSrc).not.toContain('chatThreads');
  });

  // -----------------------------------------------------------------------
  // 5. Ad Live Notification Workflow (Balance Check + Exact Copy + Dedup)
  // -----------------------------------------------------------------------
  it('5. Enforces exact Ad Live SMS/Email copy (<=70 chars), sends SMS+Email when balance>0, Email-only when balance=0, and deduplicates per Ad ID', async () => {
    expect(AD_LIVE_SMS_TEXT).toBe('Dear Customer,\nYour Ad is now LIVE!\nThanks for using MarketBD');
    expect(AD_LIVE_SMS_TEXT.length).toBeLessThanOrEqual(70);
    expect(AD_LIVE_EMAIL_SUBJECT).toBe('Your Ad is Now LIVE – MarketBD');
    expect(AD_LIVE_EMAIL_BODY).toBe(AD_LIVE_SMS_TEXT);

    const smsCalls: string[] = [];
    const emailPayloads: any[] = [];

    setEnv({
      SMS_PROVIDER_ID: 'bulksmsdhaka',
      SMS_API_KEY: 'test-sms-key',
      SMS_API_URL: 'https://bulksmsdhaka.net/api',
      SMS_LIVE_MODE: 'true',
      RESEND_API_KEY: 'test-resend-key',
      EMAIL_FROM: 'MarketBD.Net <no-reply@marketbd.net>',
    });

    // Case A: SMS Balance = 250 -> sends BOTH SMS + Email
    globalThis.fetch = vi.fn(async (url: any, init?: any) => {
      const u = String(url);
      if (u.includes('firestore.googleapis.com')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
      }
      if (u.toLowerCase().includes('getbalance')) {
        return new Response(JSON.stringify({ Success: 'true', Status: '1000', Balance: 250 }), { status: 200 });
      }
      if (u.includes('bulksmsdhaka.net')) {
        smsCalls.push(u);
        return new Response(JSON.stringify({ Success: 'true', Status: '1000', Message: 'SMS Submitted' }), { status: 200 });
      }
      if (u.includes('api.resend.com/emails')) {
        emailPayloads.push(JSON.parse(String(init?.body || '{}')));
        return new Response(JSON.stringify({ id: 'email_live_1' }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as any;

    const adIdA = `ad_live_both_${Date.now()}`;
    const resBoth = await triggerAdLiveNotification({
      adId: adIdA,
      phone: '01712345678',
      email: 'seller@example.com',
    });
    expect(resBoth.ok).toBe(true);
    expect(resBoth.smsSent).toBe(true);
    expect(resBoth.emailSent).toBe(true);
    expect(smsCalls.length).toBe(1);
    expect(emailPayloads.length).toBe(1);
    expect(emailPayloads[0].subject).toBe('Your Ad is Now LIVE – MarketBD');
    expect(emailPayloads[0].text).toBe(AD_LIVE_SMS_TEXT);

    // Dedup repeat trigger for SAME Ad ID
    const resDup = await triggerAdLiveNotification({
      adId: adIdA,
      phone: '01712345678',
      email: 'seller@example.com',
    });
    expect(resDup.deduplicated).toBe(true);
    expect(smsCalls.length).toBe(1);
    expect(emailPayloads.length).toBe(1);

    // Case B: SMS Balance = 0 -> sends Email ONLY (zero SMS calls)
    globalThis.fetch = vi.fn(async (url: any, init?: any) => {
      const u = String(url);
      if (u.includes('firestore.googleapis.com')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
      }
      if (u.toLowerCase().includes('getbalance')) {
        return new Response(JSON.stringify({ Success: 'true', Status: '1000', Balance: 0 }), { status: 200 });
      }
      if (u.includes('bulksmsdhaka.net')) {
        smsCalls.push(u);
        return new Response(JSON.stringify({ Success: 'true', Status: '1000' }), { status: 200 });
      }
      if (u.includes('api.resend.com/emails')) {
        emailPayloads.push(JSON.parse(String(init?.body || '{}')));
        return new Response(JSON.stringify({ id: 'email_live_only_2' }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as any;

    const adIdB = `ad_live_email_only_${Date.now()}`;
    const resEmailOnly = await triggerAdLiveNotification({
      adId: adIdB,
      phone: '01812345678',
      email: 'seller2@example.com',
    });
    expect(resEmailOnly.ok).toBe(true);
    expect(resEmailOnly.smsSent).toBe(false);
    expect(resEmailOnly.emailSent).toBe(true);
    expect(smsCalls.length).toBe(1); // No new SMS call
    expect(emailPayloads.length).toBe(2);

    const logs = await getDeliveryLogs(20);
    expect(logs.some(l => l.adId === adIdA && l.channel === 'sms' && l.status === 'sent')).toBe(true);
    expect(logs.some(l => l.adId === adIdB && l.channel === 'sms' && l.status === 'skipped')).toBe(true);
    expect(logs.some(l => l.adId === adIdB && l.channel === 'email' && l.status === 'sent')).toBe(true);
  });

  // -----------------------------------------------------------------------
  // 6. OTP Balance Routing (SMS OR Email Fallback) + Android SMS Retriever
  // -----------------------------------------------------------------------
  it('6. Routes OTP via SMS when balance available (ZERO email) and falls back to Email OTP when balance=0 + verifies Android SMS Retriever', async () => {
    setEnv({
      SMS_PROVIDER_ID: 'bulksmsdhaka',
      SMS_API_KEY: 'test-sms-key',
      SMS_API_URL: 'https://bulksmsdhaka.net/api',
      SMS_OTP_SECRET: 'test-otp-hmac-secret-123456',
      SMS_LIVE_MODE: 'true',
      RESEND_API_KEY: 'test-resend-key',
    });

    // Case A: Balance available -> SMS ONLY (zero Email)
    let emailOtpCalls = 0;
    let capturedSmsUrl = '';
    globalThis.fetch = vi.fn(async (url: any) => {
      const u = String(url);
      if (u.includes('firestore.googleapis.com')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
      }
      if (u.toLowerCase().includes('getbalance')) {
        return new Response(JSON.stringify({ Success: 'true', Status: '1000', Balance: 95 }), { status: 200 });
      }
      if (u.includes('bulksmsdhaka.net')) {
        capturedSmsUrl = u;
        return new Response(JSON.stringify({ Success: 'true', Status: '1000', Message: 'OTP Sent' }), { status: 200 });
      }
      if (u.includes('api.resend.com')) {
        emailOtpCalls++;
        return new Response(JSON.stringify({ id: 'should_not_send' }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as any;

    const sendSmsRes = makeMockRes();
    await smsHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          action: 'send_otp',
          phone: '01755511122',
          email: 'buyer@example.com',
          androidRetriever: true,
        },
      },
      sendSmsRes
    );
    expect(sendSmsRes.statusCode).toBe(200);
    expect(sendSmsRes.body.channel).toBe('sms');
    expect(sendSmsRes.body.smsSent).toBe(true);
    expect(sendSmsRes.body.emailSent).toBe(false);
    expect(emailOtpCalls).toBe(0);

    const parsedSmsUrl = new URL(capturedSmsUrl);
    const otpFromSms = parsedSmsUrl.searchParams.get('message')?.match(/\b(\d{6})\b/)?.[1];
    expect(otpFromSms).toMatch(/^\d{6}$/);

    const verifySmsRes = makeMockRes();
    await smsHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          action: 'verify_otp',
          phone: '01755511122',
          email: 'buyer@example.com',
          code: otpFromSms,
          token: sendSmsRes.body.token,
          exp: sendSmsRes.body.exp,
        },
      },
      verifySmsRes
    );
    expect(verifySmsRes.statusCode).toBe(200);
    expect(verifySmsRes.body.ok).toBe(true);

    // Case B: SMS Balance = 0 -> Email OTP Fallback
    let capturedEmailOtpBody = '';
    globalThis.fetch = vi.fn(async (url: any, init?: any) => {
      const u = String(url);
      if (u.includes('firestore.googleapis.com')) {
        return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
      }
      if (u.toLowerCase().includes('getbalance')) {
        return new Response(JSON.stringify({ Success: 'true', Status: '1000', Balance: 0 }), { status: 200 });
      }
      if (u.includes('api.resend.com/emails')) {
        emailOtpCalls++;
        const payload = JSON.parse(String(init?.body || '{}'));
        capturedEmailOtpBody = String(payload.text || '');
        return new Response(JSON.stringify({ id: 'email_otp_fallback_1' }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as any;

    const sendEmailFallbackRes = makeMockRes();
    await smsHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          action: 'send_otp',
          phone: '01755533344',
          email: 'fallback@example.com',
        },
      },
      sendEmailFallbackRes
    );
    expect(sendEmailFallbackRes.statusCode).toBe(200);
    expect(sendEmailFallbackRes.body.channel).toBe('email');
    expect(sendEmailFallbackRes.body.smsSent).toBe(false);
    expect(sendEmailFallbackRes.body.emailSent).toBe(true);
    expect(sendEmailFallbackRes.body.fallbackReason).toBe('INSUFFICIENT_BALANCE');
    expect(emailOtpCalls).toBe(1);

    const otpFromEmail = capturedEmailOtpBody.match(/\b(\d{6})\b/)?.[1];
    expect(otpFromEmail).toMatch(/^\d{6}$/);

    const verifyFallbackRes = makeMockRes();
    await smsHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          action: 'verify_otp',
          phone: '01755533344',
          email: 'fallback@example.com',
          code: otpFromEmail,
          token: sendEmailFallbackRes.body.token,
          exp: sendEmailFallbackRes.body.exp,
        },
      },
      verifyFallbackRes
    );
    expect(verifyFallbackRes.statusCode).toBe(200);
    expect(verifyFallbackRes.body.ok).toBe(true);

    // Android Google SMS Retriever native wiring & zero SMS permission check
    const buildGradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf-8');
    const mainActivity = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/java/com/marketbd/app/MainActivity.java'),
      'utf-8'
    );
    const manifest = fs.readFileSync(path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf-8');

    expect(buildGradle).toContain('play-services-auth-api-phone:18.1.0');
    expect(mainActivity).toContain('MarketBDSmsRetriever');
    expect(mainActivity).toContain('SmsRetriever.SMS_RETRIEVED_ACTION');
    expect(mainActivity).toContain('__onMarketBdAndroidOtp');
    expect(manifest).not.toContain('READ_SMS');
    expect(manifest).not.toContain('RECEIVE_SMS');
  });
});
