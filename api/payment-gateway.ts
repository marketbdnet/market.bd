import type { VercelRequest, VercelResponse } from '@vercel/node';
import { timingSafeEqual } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { verifyAdminRequest } from './admin-auth.js';
import { fetchWithTimeout, safeParseJsonBody } from './_lib/http.js';

const SECRETS_FILE = path.join(process.cwd(), '.gateway_secrets.json');
const TMP_SECRETS_FILE = path.join(os.tmpdir(), '.marketbd_gateway_secrets.json');
const FIRESTORE_PAYMENT_CFG_URL =
  'https://firestore.googleapis.com/v1/projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents/settings/payment_gateway_config';

interface PaymentSecretsConfig {
  isLiveMode?: boolean;
  autoSettle?: boolean;
  bkashAppKey?: string;
  bkashAppSecret?: string;
  bkashUsername?: string;
  nagadMerchantId?: string;
  nagadMerchantKey?: string;
  rocketMerchantId?: string;
  rocketApiKey?: string;
  sslcommerzStoreId?: string;
  sslcommerzStorePassword?: string;
  updatedAt?: string;
}

function readJsonSafe(filePath: string): Record<string, any> {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) || {};
    }
  } catch {
    // Ignore unreadable file
  }
  return {};
}

function readPaymentSecrets(): PaymentSecretsConfig {
  const base = readJsonSafe(SECRETS_FILE)?.payment || {};
  const tmp = TMP_SECRETS_FILE !== SECRETS_FILE ? (readJsonSafe(TMP_SECRETS_FILE)?.payment || {}) : {};
  const baseTs = Date.parse(base.updatedAt || '') || 0;
  const tmpTs = Date.parse(tmp.updatedAt || '') || 0;
  const merged = tmpTs > baseTs ? { ...base, ...tmp } : { ...tmp, ...base };

  return {
    ...merged,
    bkashAppKey: (merged.bkashAppKey || process.env.BKASH_APP_KEY || '').trim(),
    bkashAppSecret: (merged.bkashAppSecret || process.env.BKASH_APP_SECRET || '').trim(),
    bkashUsername: (merged.bkashUsername || process.env.BKASH_USERNAME || '').trim(),
    nagadMerchantId: (merged.nagadMerchantId || process.env.NAGAD_MERCHANT_ID || '').trim(),
    nagadMerchantKey: (merged.nagadMerchantKey || process.env.NAGAD_MERCHANT_KEY || '').trim(),
    rocketMerchantId: (merged.rocketMerchantId || process.env.ROCKET_MERCHANT_ID || '').trim(),
    rocketApiKey: (merged.rocketApiKey || process.env.ROCKET_API_KEY || '').trim(),
    sslcommerzStoreId: (merged.sslcommerzStoreId || process.env.SSLCOMMERZ_STORE_ID || '').trim(),
    sslcommerzStorePassword: (merged.sslcommerzStorePassword || process.env.SSLCOMMERZ_STORE_PASSWORD || '').trim(),
    isLiveMode:
      typeof merged.isLiveMode === 'boolean'
        ? merged.isLiveMode
        : process.env.PAYMENT_LIVE_MODE === 'true',
    autoSettle: typeof merged.autoSettle === 'boolean' ? merged.autoSettle : true,
  };
}

async function readRemoteFirestorePaymentMeta(): Promise<{ isLiveMode?: boolean; autoSettle?: boolean; updatedAt?: string }> {
  try {
    const res = await fetchWithTimeout(FIRESTORE_PAYMENT_CFG_URL, {}, 2000);
    if (!res.ok) return {};
    const docData: any = await res.json();
    const f = docData?.fields || {};
    return {
      isLiveMode: typeof f.isLiveMode?.booleanValue === 'boolean' ? f.isLiveMode.booleanValue : undefined,
      autoSettle: typeof f.autoSettle?.booleanValue === 'boolean' ? f.autoSettle.booleanValue : undefined,
      updatedAt: f.updatedAt?.stringValue || undefined,
    };
  } catch {
    return {};
  }
}

function writePaymentSecrets(nextPayment: PaymentSecretsConfig): { permanent: boolean; temp: boolean } {
  const base = readJsonSafe(SECRETS_FILE);
  const tmp = TMP_SECRETS_FILE !== SECRETS_FILE ? readJsonSafe(TMP_SECRETS_FILE) : {};
  const existing = {
    ...tmp,
    ...base,
    payment: { ...(tmp.payment || {}), ...(base.payment || {}), ...nextPayment },
  };
  const payload = JSON.stringify(existing, null, 2);

  try {
    fs.writeFileSync(SECRETS_FILE, payload, 'utf-8');
    return { permanent: true, temp: false };
  } catch {
    try {
      fs.writeFileSync(TMP_SECRETS_FILE, payload, 'utf-8');
      return { permanent: false, temp: true };
    } catch {
      return { permanent: false, temp: false };
    }
  }
}

function maskVal(val?: string): string {
  if (!val) return '';
  const t = val.trim();
  if (t.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(8, t.length - 4))}${t.slice(-4)}`;
}

function checkAdminSecret(req: any): boolean {
  if (verifyAdminRequest(req)) return true;
  const baseSecret = readJsonSafe(SECRETS_FILE)?.sms?.adminSecret || '';
  const tmpSecret = TMP_SECRETS_FILE !== SECRETS_FILE ? (readJsonSafe(TMP_SECRETS_FILE)?.sms?.adminSecret || '') : '';
  const savedAdminSecret = String(tmpSecret || baseSecret || '');
  const configured = (process.env.SMS_ADMIN_SECRET || savedAdminSecret || '').trim();
  if (!configured) return false;
  const given = String(req.headers['x-admin-secret'] || '');
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });

  try {
    const body = safeParseJsonBody(req);
    const action = String(body.action || '');
    const current = readPaymentSecrets();
    const remoteMeta = action === 'get_config' ? await readRemoteFirestorePaymentMeta() : {};
    const preferRemoteMeta =
      remoteMeta.updatedAt &&
      Date.parse(remoteMeta.updatedAt) > (Date.parse(current.updatedAt || '') || 0);

    if (action === 'get_config') {
      return res.status(200).json({
        ok: true,
        config: {
          isLiveMode: (preferRemoteMeta ? remoteMeta.isLiveMode : current.isLiveMode) ?? current.isLiveMode ?? false,
          autoSettle: (preferRemoteMeta ? remoteMeta.autoSettle : current.autoSettle) ?? current.autoSettle ?? true,
          bkashAppKey: current.bkashAppKey || '',
          hasBkashSecret: Boolean(current.bkashAppSecret),
          maskedBkashSecret: maskVal(current.bkashAppSecret),
          bkashUsername: current.bkashUsername || '',
          nagadMerchantId: current.nagadMerchantId || '',
          hasNagadKey: Boolean(current.nagadMerchantKey),
          maskedNagadKey: maskVal(current.nagadMerchantKey),
          rocketMerchantId: current.rocketMerchantId || '',
          hasRocketKey: Boolean(current.rocketApiKey),
          maskedRocketKey: maskVal(current.rocketApiKey),
          sslcommerzStoreId: current.sslcommerzStoreId || '',
          hasSslPassword: Boolean(current.sslcommerzStorePassword),
          maskedSslPassword: maskVal(current.sslcommerzStorePassword),
        },
      });
    }

    if (action === 'save_config') {
      if (!checkAdminSecret(req)) {
        return res.status(401).json({
          ok: false,
          error: 'অ্যাডমিন সিক্রেট সঠিক নয়। সেভ করার জন্য সঠিক অ্যাডমিন সিক্রেট দিন।',
        });
      }

      const next: PaymentSecretsConfig = {
        isLiveMode: typeof body.isLiveMode === 'boolean' ? body.isLiveMode : (current.isLiveMode ?? false),
        autoSettle: typeof body.autoSettle === 'boolean' ? body.autoSettle : (current.autoSettle ?? true),
        bkashAppKey: String(body.bkashAppKey ?? current.bkashAppKey ?? '').trim(),
        bkashAppSecret:
          typeof body.bkashAppSecret === 'string' && body.bkashAppSecret.trim()
            ? body.bkashAppSecret.trim()
            : current.bkashAppSecret || '',
        bkashUsername: String(body.bkashUsername ?? current.bkashUsername ?? '').trim(),
        nagadMerchantId: String(body.nagadMerchantId ?? current.nagadMerchantId ?? '').trim(),
        nagadMerchantKey:
          typeof body.nagadMerchantKey === 'string' && body.nagadMerchantKey.trim()
            ? body.nagadMerchantKey.trim()
            : current.nagadMerchantKey || '',
        rocketMerchantId: String(body.rocketMerchantId ?? current.rocketMerchantId ?? '').trim(),
        rocketApiKey:
          typeof body.rocketApiKey === 'string' && body.rocketApiKey.trim()
            ? body.rocketApiKey.trim()
            : current.rocketApiKey || '',
        sslcommerzStoreId: String(body.sslcommerzStoreId ?? current.sslcommerzStoreId ?? '').trim(),
        sslcommerzStorePassword:
          typeof body.sslcommerzStorePassword === 'string' && body.sslcommerzStorePassword.trim()
            ? body.sslcommerzStorePassword.trim()
            : current.sslcommerzStorePassword || '',
        updatedAt: new Date().toISOString(),
      };

      const persisted = writePaymentSecrets(next);
      return res.status(200).json({
        ok: true,
        persistedOnServer: persisted.permanent,
        savedInSession: persisted.temp,
        config: {
          isLiveMode: next.isLiveMode,
          autoSettle: next.autoSettle,
          bkashAppKey: next.bkashAppKey,
          hasBkashSecret: Boolean(next.bkashAppSecret),
          maskedBkashSecret: maskVal(next.bkashAppSecret),
          bkashUsername: next.bkashUsername,
          nagadMerchantId: next.nagadMerchantId,
          hasNagadKey: Boolean(next.nagadMerchantKey),
          maskedNagadKey: maskVal(next.nagadMerchantKey),
          rocketMerchantId: next.rocketMerchantId,
          hasRocketKey: Boolean(next.rocketApiKey),
          maskedRocketKey: maskVal(next.rocketApiKey),
          sslcommerzStoreId: next.sslcommerzStoreId,
          hasSslPassword: Boolean(next.sslcommerzStorePassword),
          maskedSslPassword: maskVal(next.sslcommerzStorePassword),
        },
      });
    }

    return res.status(400).json({ ok: false, error: 'Unknown action' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Payment config error' });
  }
}
