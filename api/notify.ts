import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyAdminRequest } from './admin-auth.js';
import { isSyntheticPlaceholderEmail, normalizeEmailAddress, safeParseJsonBody } from './_lib/http.js';
import { sendTransactionalEmail } from './_lib/mailer.js';
import {
  AD_LIVE_EMAIL_BODY,
  AD_LIVE_EMAIL_SUBJECT,
  AD_LIVE_SMS_TEXT,
  getDeliveryLogs,
  markAdLiveSent,
  recordDeliveryLog,
  wasAdLiveAlreadySent,
} from './_lib/notifyEngine.js';
import {
  checkSmsAvailabilityAndBalance,
  dispatchSmsByProvider,
  hintFor,
  isOk,
  normalizePhone,
  resolveActiveSmsConfig,
} from './sms.js';

export interface TriggerAdLiveParams {
  adId: string;
  phone?: string | null;
  email?: string | null;
  skipDedup?: boolean;
}

export async function triggerAdLiveNotification(params: TriggerAdLiveParams) {
  const adId = String(params.adId || '').trim();
  if (!adId) {
    return { ok: false, error: 'Ad ID is required', smsSent: false, emailSent: false };
  }

  if (!params.skipDedup) {
    const alreadySent = await wasAdLiveAlreadySent(adId);
    if (alreadySent) {
      return {
        ok: true,
        deduplicated: true,
        adId,
        smsSent: false,
        emailSent: false,
        message: 'Duplicate Ad Live notification prevented for this Ad ID.',
      };
    }
  }

  const phone = normalizePhone(params.phone);
  const rawEmail = normalizeEmailAddress(params.email);
  const email = rawEmail && !isSyntheticPlaceholderEmail(rawEmail) ? rawEmail : null;

  const cfg = await resolveActiveSmsConfig();
  const availability = await checkSmsAvailabilityAndBalance(cfg);

  let smsSent = false;
  let smsError = '';
  let emailSent = false;
  let emailError = '';

  // Rule: Check SMS balance before sending ad live notification.
  // - If SMS balance available -> send BOTH SMS and Email.
  // - If SMS balance NOT available -> send Email ONLY.
  if (phone && availability.available) {
    const dispatched = await dispatchSmsByProvider({
      providerId: cfg.providerId,
      apiUrl: cfg.apiUrl,
      apiKey: cfg.effectiveApiKey,
      senderId: cfg.senderId,
      sid: cfg.sid,
      phone,
      message: AD_LIVE_SMS_TEXT,
      isOtp: false,
      noReplyMode: false, // Preserve exact <= 70-char message (61 chars)
    });
    const g = dispatched.g;
    smsSent = isOk(g.json, g.raw, g.httpStatus);
    smsError = smsSent ? '' : hintFor(g);

    await recordDeliveryLog({
      adId,
      purpose: 'ad_live',
      channel: 'sms',
      recipient: phone,
      status: smsSent ? 'sent' : 'failed',
      provider: cfg.providerName,
      balanceChecked: availability.checked,
      smsBalance: availability.numericBalance,
      error: smsError || undefined,
    });
  } else {
    const reason = !phone
      ? 'গ্রাহকের মোবাইল নম্বর নেই।'
      : availability.reason === 'INSUFFICIENT_BALANCE'
      ? 'SMS ব্যালেন্স শেষ (Email-only মোড)।'
      : availability.reason === 'NO_API_KEY'
      ? 'SMS API Key নেই (Email-only মোড)।'
      : 'SMS স্যান্ডবক্স মোডে আছে (Email-only মোড)।';
    await recordDeliveryLog({
      adId,
      purpose: 'ad_live',
      channel: 'sms',
      recipient: phone || 'N/A',
      status: 'skipped',
      provider: cfg.providerName,
      balanceChecked: availability.checked,
      smsBalance: availability.numericBalance,
      error: reason,
    });
  }

  if (email) {
    const emailRes = await sendTransactionalEmail({
      to: email,
      subject: AD_LIVE_EMAIL_SUBJECT,
      text: AD_LIVE_EMAIL_BODY,
    });
    emailSent = emailRes.ok;
    emailError = emailRes.error || '';

    await recordDeliveryLog({
      adId,
      purpose: 'ad_live',
      channel: 'email',
      recipient: email,
      status: emailSent ? 'sent' : 'failed',
      provider: emailRes.provider,
      balanceChecked: availability.checked,
      smsBalance: availability.numericBalance,
      error: emailError || undefined,
    });
  } else {
    await recordDeliveryLog({
      adId,
      purpose: 'ad_live',
      channel: 'email',
      recipient: 'N/A',
      status: 'skipped',
      balanceChecked: availability.checked,
      smsBalance: availability.numericBalance,
      error: 'গ্রাহকের বৈধ ইমেইল পাওয়া যায়নি।',
    });
  }

  if (smsSent || emailSent) {
    await markAdLiveSent(adId, { smsSent, emailSent, phone, email });
  }

  return {
    ok: true,
    deduplicated: false,
    adId,
    smsBalanceChecked: availability.checked,
    smsBalance: availability.numericBalance,
    smsAvailable: availability.available,
    smsSent,
    emailSent,
    smsError: smsError || undefined,
    emailError: emailError || undefined,
  };
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store');

  try {
    if (req.method === 'GET') {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({ ok: false, error: 'Admin authorization required' });
      }
      const logs = await getDeliveryLogs(Number(req.query?.limit || 60));
      return res.status(200).json({ ok: true, logs });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }

    const body = safeParseJsonBody(req);
    const action = String(body.action || 'ad_live');

    if (action === 'get_delivery_logs') {
      if (!verifyAdminRequest(req)) {
        return res.status(401).json({ ok: false, error: 'Admin authorization required' });
      }
      const logs = await getDeliveryLogs(Number(body.limit || 60));
      return res.status(200).json({ ok: true, logs });
    }

    if (action === 'ad_live') {
      const adId = String(body.adId || body.productId || '').trim();
      const rawUserId = String(req?.headers?.['x-user-id'] || '').trim();
      const hasCaller = Boolean(rawUserId && rawUserId !== 'user-me' && rawUserId !== 'guest');
      if (!verifyAdminRequest(req) && !hasCaller) {
        return res.status(401).json({ ok: false, error: 'Authorization required to dispatch ad live notification' });
      }

      const result = await triggerAdLiveNotification({
        adId,
        phone: body.phone || body.sellerPhone,
        email: body.email || body.sellerEmail,
      });
      return res.status(result.ok ? 200 : 400).json(result);
    }

    return res.status(400).json({ ok: false, error: 'Unknown action' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Notification server error' });
  }
}
