import { fetchWithTimeout, getEnvTrimmed, isSyntheticPlaceholderEmail, normalizeEmailAddress } from './http.js';

export interface SendEmailParams {
  to: string;
  subject: string;
  text: string;
  html?: string;
  timeoutMs?: number;
}

export interface SendEmailResult {
  ok: boolean;
  provider: string;
  messageId?: string;
  error?: string;
  code?: string;
}

export function getActiveEmailProvider(): 'resend' | 'brevo' | 'sendgrid' | 'webhook' | 'smtp' | 'none' {
  if (getEnvTrimmed('RESEND_API_KEY')) return 'resend';
  if (getEnvTrimmed('BREVO_API_KEY')) return 'brevo';
  if (getEnvTrimmed('SENDGRID_API_KEY')) return 'sendgrid';
  if (getEnvTrimmed('EMAIL_WEBHOOK_URL')) return 'webhook';
  if (getEnvTrimmed('SMTP_HOST') && getEnvTrimmed('SMTP_USER') && getEnvTrimmed('SMTP_PASS')) return 'smtp';
  return 'none';
}

export function isEmailConfigured(): boolean {
  return getActiveEmailProvider() !== 'none';
}

function defaultFromAddress(): string {
  const configured = getEnvTrimmed('EMAIL_FROM', 'SMTP_FROM');
  if (configured) return configured;
  const smtpUser = getEnvTrimmed('SMTP_USER');
  if (smtpUser) return `MarketBD.Net (No-Reply) <${smtpUser}>`;
  return 'MarketBD.Net <no-reply@marketbd.net>';
}

function defaultNoReplyAddress(): string {
  return getEnvTrimmed('EMAIL_NO_REPLY_ADDRESS', 'EMAIL_REPLY_TO') || 'no-reply@marketbd.net';
}

const NO_REPLY_HEADERS: Record<string, string> = {
  'Auto-Submitted': 'auto-generated',
  'X-Auto-Response-Suppress': 'All',
  Precedence: 'bulk',
};

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendTransactionalEmail(params: SendEmailParams): Promise<SendEmailResult> {
  const to = normalizeEmailAddress(params.to);
  if (!to || isSyntheticPlaceholderEmail(to)) {
    return {
      ok: false,
      provider: getActiveEmailProvider(),
      code: 'INVALID_RECIPIENT',
      error: 'বৈধ গ্রাহক ইমেইল ঠিকানা পাওয়া যায়নি।',
    };
  }

  const provider = getActiveEmailProvider();
  if (provider === 'none') {
    return {
      ok: false,
      provider: 'none',
      code: 'EMAIL_NOT_CONFIGURED',
      error: 'সার্ভারে Email প্রোভাইডার (RESEND_API_KEY / BREVO_API_KEY / SENDGRID_API_KEY / SMTP) কনফিগার করা নেই।',
    };
  }

  const from = defaultFromAddress();
  const replyTo = defaultNoReplyAddress();
  const timeoutMs = params.timeoutMs ?? 7000;
  const html =
    params.html ||
    `<div style="font-family:'Inter','Hind Siliguri','Noto Sans Bengali',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;white-space:pre-line;line-height:1.65;color:#111827">${escapeHtml(params.text)}<hr style="margin:18px 0;border:none;border-top:1px solid #e5e7eb"/><p style="font-size:12px;color:#6b7280;margin:0">This is an automated one-way notification from MarketBD.Net. Replies to this email are disabled.</p></div>`;

  try {
    if (provider === 'resend') {
      const apiKey = getEnvTrimmed('RESEND_API_KEY');
      const r = await fetchWithTimeout(
        'https://api.resend.com/emails',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from,
            reply_to: replyTo,
            to: [to],
            subject: params.subject,
            text: params.text,
            html,
            headers: NO_REPLY_HEADERS,
          }),
        },
        timeoutMs
      );
      const data: any = await r.json().catch(() => ({}));
      if (!r.ok) {
        return { ok: false, provider: 'resend', error: data?.message || `Resend HTTP ${r.status}` };
      }
      return { ok: true, provider: 'resend', messageId: data?.id };
    }

    if (provider === 'brevo') {
      const apiKey = getEnvTrimmed('BREVO_API_KEY');
      const fromMatch = from.match(/^(.*?)<([^>]+)>$/);
      const sender = fromMatch
        ? { name: fromMatch[1].trim() || 'MarketBD.Net', email: fromMatch[2].trim() }
        : { name: 'MarketBD.Net', email: from };
      const r = await fetchWithTimeout(
        'https://api.brevo.com/v3/smtp/email',
        {
          method: 'POST',
          headers: {
            'api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            sender,
            replyTo: { name: 'MarketBD.Net (No-Reply)', email: replyTo },
            to: [{ email: to }],
            subject: params.subject,
            textContent: params.text,
            htmlContent: html,
            headers: NO_REPLY_HEADERS,
          }),
        },
        timeoutMs
      );
      const data: any = await r.json().catch(() => ({}));
      if (!r.ok) {
        return { ok: false, provider: 'brevo', error: data?.message || `Brevo HTTP ${r.status}` };
      }
      return { ok: true, provider: 'brevo', messageId: data?.messageId };
    }

    if (provider === 'sendgrid') {
      const apiKey = getEnvTrimmed('SENDGRID_API_KEY');
      const fromMatch = from.match(/^(.*?)<([^>]+)>$/);
      const fromObj = fromMatch
        ? { name: fromMatch[1].trim() || 'MarketBD.Net', email: fromMatch[2].trim() }
        : { name: 'MarketBD.Net', email: from };
      const r = await fetchWithTimeout(
        'https://api.sendgrid.com/v3/mail/send',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: to }] }],
            from: fromObj,
            reply_to: { name: 'MarketBD.Net (No-Reply)', email: replyTo },
            subject: params.subject,
            headers: NO_REPLY_HEADERS,
            content: [
              { type: 'text/plain', value: params.text },
              { type: 'text/html', value: html },
            ],
          }),
        },
        timeoutMs
      );
      if (!r.ok) {
        const errText = await r.text().catch(() => '');
        return { ok: false, provider: 'sendgrid', error: errText || `SendGrid HTTP ${r.status}` };
      }
      return { ok: true, provider: 'sendgrid', messageId: r.headers.get('x-message-id') || undefined };
    }

    if (provider === 'webhook') {
      const url = getEnvTrimmed('EMAIL_WEBHOOK_URL');
      const r = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from,
            replyTo,
            to,
            subject: params.subject,
            text: params.text,
            html,
            headers: NO_REPLY_HEADERS,
          }),
        },
        timeoutMs
      );
      if (!r.ok) {
        const errText = await r.text().catch(() => '');
        return { ok: false, provider: 'webhook', error: errText || `Webhook HTTP ${r.status}` };
      }
      return { ok: true, provider: 'webhook' };
    }

    // SMTP via nodemailer (lazy-loaded only when SMTP is configured and invoked)
    const nodemailerMod: any = await import('nodemailer');
    const nodemailer = nodemailerMod.default || nodemailerMod;
    const host = getEnvTrimmed('SMTP_HOST');
    const port = Number(getEnvTrimmed('SMTP_PORT') || '587');
    const user = getEnvTrimmed('SMTP_USER');
    const pass = getEnvTrimmed('SMTP_PASS');
    const transporter = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) && port > 0 ? port : 587,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
    });
    const info = await transporter.sendMail({
      from,
      replyTo,
      to,
      subject: params.subject,
      text: params.text,
      html,
      headers: NO_REPLY_HEADERS,
    });
    return { ok: true, provider: 'smtp', messageId: info.messageId };
  } catch (err: any) {
    return {
      ok: false,
      provider,
      error: err?.message || 'Email পাঠাতে সমস্যা হয়েছে।',
    };
  }
}
