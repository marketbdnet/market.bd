import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { verifyAdminRequest } from './admin-auth.js';
import {
  fetchWithTimeout,
  isSyntheticPlaceholderEmail,
  normalizeEmailAddress,
  safeParseJsonBody,
} from './_lib/http.js';
import { isEmailConfigured, sendTransactionalEmail } from './_lib/mailer.js';
import { recordDeliveryLog } from './_lib/notifyEngine.js';

/**
 * MarketBD.Net Unified SMS & OTP Endpoint (runs on the server, never exposes raw API keys to browser).
 *
 * Supports major Bangladesh SMS Provider Companies + Email OTP fallback when SMS balance is exhausted/unavailable.
 */

export type SmsProviderId =
  | 'bulksmsdhaka'
  | 'bulksmsbd'
  | 'greenweb'
  | 'alphasms'
  | 'sslwireless'
  | 'elitbuzz'
  | 'muthofun'
  | 'custom';

export interface SmsProviderPreset {
  id: SmsProviderId;
  companyName: string;
  defaultApiUrl: string;
  supportsBalance: boolean;
  requiresSid?: boolean;
}

export const SMS_PROVIDER_PRESETS: Record<SmsProviderId, SmsProviderPreset> = {
  bulksmsdhaka: {
    id: 'bulksmsdhaka',
    companyName: 'BulkSMS Dhaka (bulksmsdhaka.net)',
    defaultApiUrl: 'https://bulksmsdhaka.net/api',
    supportsBalance: true,
  },
  bulksmsbd: {
    id: 'bulksmsbd',
    companyName: 'BulkSMS BD (bulksmsbd.net)',
    defaultApiUrl: 'https://bulksmsbd.net/api',
    supportsBalance: true,
  },
  greenweb: {
    id: 'greenweb',
    companyName: 'GreenWeb BD (greenweb.com.bd)',
    defaultApiUrl: 'https://api.greenweb.com.bd/api.php',
    supportsBalance: false,
  },
  alphasms: {
    id: 'alphasms',
    companyName: 'Alpha SMS (sms.net.bd)',
    defaultApiUrl: 'https://api.sms.net.bd',
    supportsBalance: true,
  },
  sslwireless: {
    id: 'sslwireless',
    companyName: 'SSL Wireless (sslwireless.com)',
    defaultApiUrl: 'https://smsplus.sslwireless.com/api/v3/send-sms',
    supportsBalance: false,
    requiresSid: true,
  },
  elitbuzz: {
    id: 'elitbuzz',
    companyName: 'Elitbuzz / MIMSMS (elitbuzz-bd.com)',
    defaultApiUrl: 'https://msg.elitbuzz-bd.com/smsapi',
    supportsBalance: false,
  },
  muthofun: {
    id: 'muthofun',
    companyName: 'MuthoFun (muthofun.com)',
    defaultApiUrl: 'https://sysadmin.muthobarta.com/api/v1/send-sms',
    supportsBalance: false,
  },
  custom: {
    id: 'custom',
    companyName: 'Custom SMS Provider',
    defaultApiUrl: '',
    supportsBalance: false,
  },
};

export interface StoredGatewaySecrets {
  sms?: {
    providerId?: SmsProviderId;
    providerName?: string;
    apiUrl?: string;
    apiKey?: string;
    senderId?: string;
    sid?: string;
    maskingEnabled?: boolean;
    noReplyMode?: boolean;
    isLiveMode?: boolean;
    otpTemplate?: string;
    adminSecret?: string;
    updatedAt?: string;
  };
  payment?: Record<string, any>;
}

const SECRETS_FILE = path.join(process.cwd(), '.gateway_secrets.json');
const TMP_SECRETS_FILE = path.join(os.tmpdir(), '.marketbd_gateway_secrets.json');
const USER_DIR_FILE = path.join(process.cwd(), '.marketbd_user_directory.json');
const TMP_USER_DIR_FILE = path.join(os.tmpdir(), '.marketbd_user_directory.json');
const SYNC_STATE_FILE = path.join(process.cwd(), 'server_sync_state.json');
const FIRESTORE_DOC_BASE =
  'https://firestore.googleapis.com/v1/projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents';
const FIRESTORE_CFG_URL = `${FIRESTORE_DOC_BASE}/settings/sms_config`;
const DEFAULT_TEMPLATE = 'Your MarketBD.Net OTP is {otp}. Do not reply.';
const OTP_TTL_MS = 5 * 60 * 1000;

interface AccountDirectoryEntry {
  phone?: string;
  email?: string;
  authEmailHint?: string;
  uid?: string;
  name?: string;
  authProvider?: string;
  isBlocked?: boolean;
  blockedReason?: string;
  updatedAt?: string;
}

const BUILTIN_ADMIN_EMAILS = new Set([
  'admin@marketbd.net',
  'official.marketbd@gmail.com',
  'official.marketsbd@gmail.com',
  'graphicsdesign23@gmail.com',
]);

function hashPhoneRegistryKey(canonical01Phone: string): string {
  return createHash('sha256').update(`marketbd-phone:${canonical01Phone}`).digest('hex');
}

function decodeFirestoreValue(v: any): any {
  if (!v || typeof v !== 'object') return undefined;
  if ('nullValue' in v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) {
    const vals = Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : [];
    return vals.map(decodeFirestoreValue);
  }
  if ('mapValue' in v) {
    const fields = v.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const k of Object.keys(fields)) {
      out[k] = decodeFirestoreValue(fields[k]);
    }
    return out;
  }
  return undefined;
}

function readDirectoryFileSafe(filePath: string): Record<string, AccountDirectoryEntry> {
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // ignore unreadable directory file
  }
  return {};
}

function readMergedAccountDirectory(): Record<string, AccountDirectoryEntry> {
  const base = readDirectoryFileSafe(USER_DIR_FILE);
  const tmp = TMP_USER_DIR_FILE !== USER_DIR_FILE ? readDirectoryFileSafe(TMP_USER_DIR_FILE) : {};
  return { ...base, ...tmp };
}

function writeAccountDirectory(entries: Record<string, AccountDirectoryEntry>): void {
  const payload = JSON.stringify(entries, null, 2);
  try {
    fs.writeFileSync(USER_DIR_FILE, payload, 'utf-8');
  } catch {
    // read-only workspace (e.g. Vercel serverless)
  }
  try {
    fs.writeFileSync(TMP_USER_DIR_FILE, payload, 'utf-8');
  } catch {
    // ignore tmp write failure
  }
}

function upsertAccountDirectoryEntries(items: AccountDirectoryEntry[], allowBlockMutation = false): number {
  const dir = readMergedAccountDirectory();
  let changed = 0;

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const phone = normalizePhone(item.phone);
    const rawEmail = normalizeEmailAddress(item.email);
    const cleanEmail = rawEmail && !isSyntheticPlaceholderEmail(rawEmail) ? rawEmail : '';
    const rawHint = normalizeEmailAddress(item.authEmailHint);
    const authEmailHint = rawHint || cleanEmail || '';

    if (!phone && !cleanEmail && !authEmailHint) continue;

    const keys = [
      phone ? `p:${phone}` : '',
      cleanEmail ? `e:${cleanEmail}` : '',
    ].filter(Boolean);

    const existing = keys.reduce<AccountDirectoryEntry | undefined>((acc, k) => acc || dir[k], undefined) || {};
    const merged: AccountDirectoryEntry = {
      ...existing,
      ...(phone ? { phone } : {}),
      ...(cleanEmail ? { email: cleanEmail } : {}),
      ...(authEmailHint ? { authEmailHint } : {}),
      ...(item.uid && typeof item.uid === 'string' ? { uid: item.uid.slice(0, 128) } : {}),
      ...(item.name && typeof item.name === 'string' ? { name: item.name.slice(0, 100) } : {}),
      ...(item.authProvider && typeof item.authProvider === 'string' ? { authProvider: item.authProvider.slice(0, 40) } : {}),
      ...(allowBlockMutation && typeof item.isBlocked === 'boolean' ? { isBlocked: item.isBlocked } : {}),
      ...(allowBlockMutation && typeof item.blockedReason === 'string'
        ? { blockedReason: item.blockedReason.slice(0, 240) }
        : {}),
      updatedAt: item.updatedAt || new Date().toISOString(),
    };

    for (const k of keys) {
      dir[k] = merged;
      changed++;
    }
  }

  if (changed > 0) {
    writeAccountDirectory(dir);
  }
  return changed;
}

function findInLocalDirectoryOrSyncState(
  phone: string | null,
  email: string | null
): AccountDirectoryEntry | null {
  const dir = readMergedAccountDirectory();
  if (phone && dir[`p:${phone}`]) return dir[`p:${phone}`];
  if (email && dir[`e:${email}`]) return dir[`e:${email}`];

  // Check server_sync_state.json (written by Admin & REST product/user sync)
  try {
    if (fs.existsSync(SYNC_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SYNC_STATE_FILE, 'utf-8'));
      const users = Array.isArray(parsed?.registered_users) ? parsed.registered_users : [];
      for (const u of users) {
        if (!u || typeof u !== 'object') continue;
        const uPhone = normalizePhone(u.phone);
        const uEmail = normalizeEmailAddress(u.email);
        if ((phone && uPhone === phone) || (email && uEmail && uEmail === email)) {
          const entry: AccountDirectoryEntry = {
            phone: uPhone || undefined,
            email: uEmail && !isSyntheticPlaceholderEmail(uEmail) ? uEmail : undefined,
            authEmailHint: uEmail || undefined,
            uid: typeof u.id === 'string' ? u.id : undefined,
            name: typeof u.name === 'string' ? u.name : undefined,
            authProvider: typeof u.authProvider === 'string' ? u.authProvider : undefined,
            isBlocked: Boolean(u.isBlocked || u.status === 'blocked'),
            blockedReason: typeof u.blockedReason === 'string' ? u.blockedReason : undefined,
          };
          upsertAccountDirectoryEntries([entry], true);
          return entry;
        }
      }

      // Also check real user-submitted listings in marketplace_products (ignoring mock/demo items)
      if (phone) {
        const prods = Array.isArray(parsed?.marketplace_products) ? parsed.marketplace_products : [];
        for (const p of prods) {
          if (!p || typeof p !== 'object') continue;
          const pid = String(p.id || '');
          const sid = String(p.sellerId || p.seller?.id || '');
          if (!sid || /^(mock|dummy|seed|demo|seller-?\d)/i.test(sid) || /^(mock|dummy|seed|demo)/i.test(pid)) {
            continue;
          }
          const sPhone = normalizePhone(p.seller?.phone || p.sellerPhone);
          if (sPhone === phone) {
            const sEmail = normalizeEmailAddress(p.seller?.email || p.sellerEmail);
            const entry: AccountDirectoryEntry = {
              phone: sPhone,
              email: sEmail && !isSyntheticPlaceholderEmail(sEmail) ? sEmail : undefined,
              authEmailHint: sEmail || undefined,
              uid: sid,
              name: typeof p.seller?.name === 'string' ? p.seller.name : undefined,
            };
            upsertAccountDirectoryEntries([entry], false);
            return entry;
          }
        }
      }
    }
  } catch {
    // ignore sync state read failure
  }

  return null;
}

async function lookupAccountInFirestoreRest(
  phone: string | null,
  email: string | null
): Promise<AccountDirectoryEntry | null> {
  // 1) Privacy-preserving direct phone_registry lookup by SHA-256 hash
  if (phone) {
    try {
      const hash = hashPhoneRegistryKey(phone);
      const r = await fetchWithTimeout(`${FIRESTORE_DOC_BASE}/phone_registry/${hash}`, {}, 2500);
      if (r.ok) {
        const docJson: any = await r.json();
        const fields = docJson?.fields || {};
        if (fields.registered?.booleanValue) {
          const authEmailHint = String(fields.authEmailHint?.stringValue || '').trim().toLowerCase();
          const entry: AccountDirectoryEntry = {
            phone,
            email: authEmailHint && !isSyntheticPlaceholderEmail(authEmailHint) ? authEmailHint : undefined,
            authEmailHint: authEmailHint || undefined,
            uid: fields.uid?.stringValue || undefined,
            authProvider: fields.authProvider?.stringValue || undefined,
            isBlocked: Boolean(fields.isBlocked?.booleanValue),
            blockedReason: fields.blockedReason?.stringValue || undefined,
          };
          upsertAccountDirectoryEntries([entry], true);
          return entry;
        }
      }
    } catch {
      // continue to fallback checks
    }
  }

  // 2) Settings/registered_users document synced by Admin
  try {
    const r = await fetchWithTimeout(`${FIRESTORE_DOC_BASE}/settings/registered_users`, {}, 2500);
    if (r.ok) {
      const docJson: any = await r.json();
      const rawUsers = decodeFirestoreValue(docJson?.fields?.value);
      if (Array.isArray(rawUsers)) {
        const matched = rawUsers.find((u: any) => {
          if (!u || typeof u !== 'object') return false;
          const uPhone = normalizePhone(u.phone);
          const uEmail = normalizeEmailAddress(u.email);
          return Boolean((phone && uPhone === phone) || (email && uEmail && uEmail === email));
        });
        if (matched) {
          const uPhone = normalizePhone(matched.phone);
          const uEmail = normalizeEmailAddress(matched.email);
          const entry: AccountDirectoryEntry = {
            phone: uPhone || undefined,
            email: uEmail && !isSyntheticPlaceholderEmail(uEmail) ? uEmail : undefined,
            authEmailHint: uEmail || undefined,
            uid: typeof matched.id === 'string' ? matched.id : undefined,
            name: typeof matched.name === 'string' ? matched.name : undefined,
            authProvider: typeof matched.authProvider === 'string' ? matched.authProvider : undefined,
            isBlocked: Boolean(matched.isBlocked || matched.status === 'blocked'),
            blockedReason: typeof matched.blockedReason === 'string' ? matched.blockedReason : undefined,
          };
          upsertAccountDirectoryEntries([entry], true);
          return entry;
        }
      }
    }
  } catch {
    // ignore Firestore settings failure
  }

  // 3) Real user-submitted products in Firestore (non-mock sellers)
  if (phone) {
    try {
      const r = await fetchWithTimeout(`${FIRESTORE_DOC_BASE}/products?pageSize=300`, {}, 2800);
      if (r.ok) {
        const docJson: any = await r.json();
        const docs = Array.isArray(docJson?.documents) ? docJson.documents : [];
        for (const d of docs) {
          const f = d?.fields || {};
          const docId = String(d?.name || '').split('/').pop() || '';
          const sellerMap = decodeFirestoreValue(f.seller);
          const sellerId = String(f.sellerId?.stringValue || sellerMap?.id || '');
          if (!sellerId || /^(mock|dummy|seed|demo|seller-?\d)/i.test(sellerId) || /^(mock|dummy|seed|demo)/i.test(docId)) {
            continue;
          }
          const sPhone = normalizePhone(sellerMap?.phone || f.sellerPhone?.stringValue);
          if (sPhone === phone) {
            const sEmail = normalizeEmailAddress(sellerMap?.email || f.sellerEmail?.stringValue);
            const entry: AccountDirectoryEntry = {
              phone: sPhone,
              email: sEmail && !isSyntheticPlaceholderEmail(sEmail) ? sEmail : undefined,
              authEmailHint: sEmail || undefined,
              uid: sellerId,
              name: typeof sellerMap?.name === 'string' ? sellerMap.name : undefined,
            };
            upsertAccountDirectoryEntries([entry], false);
            return entry;
          }
        }
      }
    } catch {
      // ignore Firestore products fallback failure
    }
  }

  return null;
}

function readJsonSafe(filePath: string): StoredGatewaySecrets {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw) || {};
    }
  } catch {
    // Ignore unreadable file
  }
  return {};
}

export function readSecretsFile(): StoredGatewaySecrets {
  const base = readJsonSafe(SECRETS_FILE);
  const tmp = TMP_SECRETS_FILE !== SECRETS_FILE ? readJsonSafe(TMP_SECRETS_FILE) : {};
  const baseSmsTs = Date.parse(base.sms?.updatedAt || '') || 0;
  const tmpSmsTs = Date.parse(tmp.sms?.updatedAt || '') || 0;
  const sms = tmpSmsTs > baseSmsTs ? { ...(base.sms || {}), ...(tmp.sms || {}) } : { ...(tmp.sms || {}), ...(base.sms || {}) };
  const basePayTs = Date.parse(base.payment?.updatedAt || '') || 0;
  const tmpPayTs = Date.parse(tmp.payment?.updatedAt || '') || 0;
  const payment =
    tmpPayTs > basePayTs
      ? { ...(base.payment || {}), ...(tmp.payment || {}) }
      : { ...(tmp.payment || {}), ...(base.payment || {}) };
  return {
    ...(Object.keys(sms).length ? { sms } : {}),
    ...(Object.keys(payment).length ? { payment } : {}),
  };
}

function writeSecretsFile(next: StoredGatewaySecrets): { permanent: boolean; temp: boolean } {
  const existing = readSecretsFile();
  const merged: StoredGatewaySecrets = {
    ...existing,
    ...next,
    sms: { ...(existing.sms || {}), ...(next.sms || {}) },
    payment: { ...(existing.payment || {}), ...(next.payment || {}) },
  };
  const payload = JSON.stringify(merged, null, 2);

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

function maskSecret(secret?: string): string {
  if (!secret) return '';
  const trimmed = secret.trim();
  if (trimmed.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(10, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

// Very small in-memory throttle (per server instance) to limit SMS/OTP abuse.
const hits = new Map<string, number[]>();
function tooMany(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > max;
}

function sign(secret: string, targetKey: string, code: string, exp: number): string {
  return createHmac('sha256', secret).update(`${targetKey}|${code}|${exp}`).digest('hex');
}

export function normalizePhone(raw?: string | null): string | null {
  const bnMap: Record<string, string> = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  const ascii = String(raw || '').replace(/[০-৯]/g, d => bnMap[d] || d);
  const digits = ascii.replace(/\D/g, '');
  let local = digits;
  if (local.startsWith('00880')) local = local.slice(4);
  else if (local.startsWith('880')) local = local.slice(2);
  else if (local.startsWith('88') && local.length >= 12) local = local.slice(2);
  if (local.length === 10 && local.startsWith('1')) local = '0' + local;
  return /^01[3-9]\d{8}$/.test(local) ? local : null;
}

export function sanitizeCallerId(raw?: string): string {
  const t = String(raw || '').trim();
  if (!t) return '';
  const cleaned = t.replace(/\s*\(.*$/, '').trim();
  return /^[\x20-\x7E]+$/.test(cleaned) ? cleaned : (cleaned.match(/\d{4,15}/)?.[0] || '');
}

export function isReplyablePhoneNumber(sender?: string): boolean {
  const raw = String(sender || '').trim();
  if (!raw) return false;
  const cleaned = raw.replace(/[\s\-+()]/g, '');
  // Bangladesh one-way virtual IP pools (096 / 88096) and shortcodes (<= 6 digits like 1234) do NOT accept replies
  if (/^(?:88)?096\d{6,10}$/.test(cleaned) || /^\d{3,6}$/.test(cleaned)) {
    return false;
  }
  // Any mobile number (01[3-9]..., 8801[3-9]..., 008801[3-9]...) or long PSTN/international phone number IS replyable
  if (/^(?:00?88)?01[3-9]\d{8}$/.test(cleaned)) return true;
  if (/^\d{8,15}$/.test(cleaned)) return true;
  return false;
}

export function enforceOneWaySenderId(sender: string, masking: boolean, noReplyMode: boolean): string {
  const cleaned = sanitizeCallerId(sender);
  if (!noReplyMode) return cleaned || (masking ? 'MarketBD.Net' : '1234');
  if (!cleaned || isReplyablePhoneNumber(cleaned)) {
    return masking ? 'MarketBD.Net' : '1234';
  }
  return cleaned;
}

export function normalizeOtpTemplateText(raw: string): string {
  return String(raw || DEFAULT_TEMPLATE)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatOtpMessage(template: string, code: string, noReplyMode: boolean): string {
  const normalizedRaw = normalizeOtpTemplateText(template || DEFAULT_TEMPLATE);
  const hasOtpPlaceholder = /\{otp\}/i.test(normalizedRaw);
  let message = hasOtpPlaceholder
    ? normalizedRaw.replace(/\{otp\}/gi, code).trim()
    : `${normalizedRaw} ${code}`.trim();

  if (noReplyMode && !/do not reply|no[\s-]*reply|don'?t share|উত্তর দিবেন না|রিপ্লাই/i.test(message)) {
    const withDoNotReply = `${message.replace(/[.\s]+$/, '')}. Do not reply.`;
    if (withDoNotReply.length <= 70) {
      message = withDoNotReply;
    } else {
      const withShortNoReply = `${message.replace(/[.\s]+$/, '')} (No Reply)`;
      if (withShortNoReply.length <= 70) {
        message = withShortNoReply;
      }
    }
  }

  // Never discard a custom template back to English DEFAULT_TEMPLATE; trim only excess non-OTP characters if > 70
  if (message.length > 70) {
    const codeIdx = message.indexOf(code);
    if (codeIdx === -1) {
      message = message.slice(0, Math.max(0, 70 - code.length - 1)).trimEnd() + ' ' + code;
    } else if (codeIdx + code.length <= 70) {
      message = message.slice(0, 70).trimEnd();
    } else {
      const beforeBudget = Math.max(0, 70 - code.length - 1);
      const before = message.slice(0, beforeBudget).trimEnd();
      message = before ? `${before} ${code}` : code;
    }
  }
  return message;
}

function appendAndroidRetrieverHashIfConfigured(message: string): string {
  const appHash = String(process.env.ANDROID_SMS_APP_HASH || '').trim();
  if (!appHash || appHash.length !== 11) return message;
  // Format required by Android Google SMS Retriever API: starts with <#> and ends with 11-char hash
  const prefix = message.startsWith('<#>') ? '' : '<#> ';
  const candidate = `${prefix}${message}\n${appHash}`;
  return candidate.length <= 140 ? candidate : message;
}

function formatNoReplyTextSms(rawMessage: string, noReplyMode: boolean): string {
  const clean = String(rawMessage || '').trim();
  if (!noReplyMode || !clean) return clean;
  if (/do not reply|no[\s-]*reply|উত্তর দিবেন না|রিপ্লাই/i.test(clean)) {
    return clean;
  }
  const isBengali = /[\u0980-\u09FF]/.test(clean);
  return isBengali
    ? `${clean}\n(রিপ্লাই অপশন বন্ধ — উত্তর দিবেন না)`
    : `${clean}\n(Do not reply to this SMS)`;
}

async function readRemoteConfig(): Promise<{
  template?: string;
  masking?: boolean;
  noReplyMode?: boolean;
  providerId?: SmsProviderId;
  providerName?: string;
  apiUrl?: string;
  senderId?: string;
  isLiveMode?: boolean;
  updatedAt?: string;
}> {
  try {
    const r = await fetchWithTimeout(FIRESTORE_CFG_URL, {}, 2500);
    if (!r.ok) return {};
    const j: any = await r.json();
    const f = j?.fields || {};
    return {
      template: f.otpTemplate?.stringValue,
      masking: f.maskingEnabled?.booleanValue,
      noReplyMode: f.noReplyMode?.booleanValue,
      providerId: f.providerId?.stringValue as SmsProviderId | undefined,
      providerName: f.providerName?.stringValue,
      apiUrl: f.apiUrl?.stringValue,
      senderId: f.senderId?.stringValue,
      isLiveMode: f.isLiveMode?.booleanValue,
      updatedAt: f.updatedAt?.stringValue || f.updatedAt?.timestampValue || '',
    };
  } catch {
    return {};
  }
}

const GATEWAY_HINTS: Record<string, string> = {
  '1018': 'API key দেওয়া হয়নি।',
  '1015': 'API key ভুল (Authorization failed)। Gateways ট্যাবে সঠিক API Key দিন।',
  '1014': 'গেটওয়ের সার্ভারে সমস্যা।',
  '1013': 'আপনার SMS প্যাকেজের মেয়াদ শেষ (Balance Validity)। রিচার্জ করুন।',
  '2001': 'ব্যালেন্স শেষ। রিচার্জ করুন।',
  '1012': 'মাসকিং SMS অবশ্যই বাংলা অক্ষরে পাঠাতে হয়।',
  '1011': 'এই Sender ID (ব্র্যান্ড নাম) আপনার একাউন্টে অনুমোদিত নেই।',
  '1010': 'আপনার SMS একাউন্ট বন্ধ করা আছে।',
  '1009': 'আপনার একাউন্ট এখনো ভেরিফাই হয়নি। প্রোভাইডারকে জানান।',
  '1008': 'IP whitelist চালু আছে। আপনার SMS প্যানেলে IP whitelist বন্ধ করুন।',
  '1006': 'মেসেজের লেখা গেটওয়ে গ্রহণ করেনি (Content Validation)।',
  '1005': 'SPAM হিসেবে ধরা পড়েছে।',
  '1003': 'রিকোয়েস্ট ব্যর্থ হয়েছে।',
};

export function stripHtmlTags(raw: string): string {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, ' ')
    .replace(/<[^>]*>?/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseGatewayJsonPayload(rawText: string): any {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      // Fall through to scan for embedded JSON around PHP warnings/notices
    }
  }

  let attempts = 0;
  let fallbackParsed: any = null;

  for (let i = 0; i < trimmed.length && attempts < 40; i++) {
    const ch = trimmed[i];
    if (ch !== '{' && ch !== '[') continue;
    attempts++;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let j = i; j < trimmed.length; j++) {
      const c = trimmed[j];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (c === '\\') {
          escaped = true;
        } else if (c === '"') {
          inString = false;
        }
        continue;
      }

      if (c === '"') {
        inString = true;
      } else if (c === '{' || c === '[') {
        depth++;
      } else if (c === '}' || c === ']') {
        depth--;
        if (depth === 0) {
          const candidate = trimmed.slice(i, j + 1);
          try {
            const parsed = JSON.parse(candidate);
            if (parsed && typeof parsed === 'object') {
              const target = Array.isArray(parsed) ? parsed[0] : parsed;
              if (
                target &&
                typeof target === 'object' &&
                ('Status' in target ||
                  'Success' in target ||
                  'success' in target ||
                  'Balance' in target ||
                  'balance' in target ||
                  'response_code' in target ||
                  'status_code' in target ||
                  'status' in target ||
                  'error' in target ||
                  'Message' in target)
              ) {
                return parsed;
              }
              if (!fallbackParsed) fallbackParsed = parsed;
            }
            i = j;
          } catch {
            // Ignore non-JSON brace segments
          }
          break;
        }
      }
    }
  }

  return fallbackParsed;
}

function detectUpstreamPhpOrHtmlError(rawStr: string): {
  isPhpBootstrapCrash: boolean;
  isPhpError: boolean;
  isHtmlPage: boolean;
  upstreamHost: string;
} {
  const isPhpBootstrapCrash =
    /vendor\/composer|autoload_real\.php|symfony\/polyfill|Failed opening required|<b>\s*Fatal error\s*<\/b>|<b>\s*Parse error\s*<\/b>|<b>\s*Warning\s*<\/b>\s*:\s*require\(/i.test(
      rawStr
    );
  const isPhpError =
    isPhpBootstrapCrash ||
    /<b>\s*(?:Warning|Notice|Deprecated)\s*<\/b>|Failed to open stream/i.test(rawStr);
  const isHtmlPage =
    /^\s*(?:<!doctype\s+html|<html|<head|<body|<br\s*\/?>\s*<b>)/i.test(rawStr) ||
    /502 Bad Gateway|503 Service|504 Gateway|cloudflare/i.test(rawStr);
  const hostMatch =
    rawStr.match(/\/www\/wwwroot\/([a-z0-9.-]+)\//i) ||
    rawStr.match(
      /\b(bulksmsdhaka\.net|bulksmsbd\.net|greenweb\.com\.bd|sms\.net\.bd|sslwireless\.com|elitbuzz-bd\.com|muthobarta\.com)\b/i
    );
  return {
    isPhpBootstrapCrash,
    isPhpError,
    isHtmlPage,
    upstreamHost: hostMatch?.[1] || '',
  };
}

export function hintFor(g: { json: any; raw: string; httpStatus: number }): string {
  const rawStr = String(g.raw || '');
  if (/not whitelisted|access denied/i.test(rawStr)) {
    return 'গেটওয়ে সার্ভারের IP ব্লক করেছে (IP Whitelist চালু আছে)। BulkSMS Dhaka ড্যাশবোর্ডে গিয়ে IP Whitelist বন্ধ (OFF) করুন।';
  }
  const code = String(g.json?.Status ?? g.json?.response_code ?? g.json?.error_code ?? '');
  const base = GATEWAY_HINTS[code];
  if (base) return `কোড ${code}: ${base}`;
  if (g.httpStatus === 401) {
    return `কোড 401: API Key ভুল অথবা মেয়াদ শেষ (${g.json?.error || 'Unauthenticated'})।`;
  }
  if (g.json?.Message || g.json?.error_message || g.json?.status_message || g.json?.error || g.json?.message) {
    return `কোড ${code || g.httpStatus || '?'}: ${g.json.Message || g.json.error_message || g.json.status_message || g.json.error || g.json.message}`;
  }

  const upstream = detectUpstreamPhpOrHtmlError(rawStr);
  if (upstream.isPhpError) {
    const hostTag = upstream.upstreamHost ? `${upstream.upstreamHost} ` : '';
    return `SMS প্রোভাইডারের (${hostTag}গেটওয়ে) নিজস্ব সার্ভারের PHP/Composer ফাইলে সমস্যা হয়েছে (HTTP ${g.httpStatus}) — এটি MarketBD অ্যাপের সমস্যা নয়। অনুগ্রহ করে প্রোভাইডারের সাপোর্টে জানান অথবা Gateways ট্যাব থেকে অন্য SMS প্রোভাইডার (যেমন BulkSMS BD / GreenWeb / Alpha SMS) ব্যবহার করুন।`;
  }
  if (upstream.isHtmlPage) {
    return `SMS গেটওয়ে সার্ভার থেকে JSON-এর বদলে HTML এরর পেজ এসেছে (HTTP ${g.httpStatus})। প্রোভাইডারের সার্ভার সাময়িকভাবে ডাউন থাকতে পারে অথবা API URL যাচাই করুন।`;
  }

  const cleanSnippet = stripHtmlTags(rawStr) || rawStr;
  return `গেটওয়ে অপ্রত্যাশিত উত্তর দিয়েছে (HTTP ${g.httpStatus}): ${cleanSnippet.slice(0, 140)}`;
}

export const isOk = (j: any, raw = '', httpStatus = 200): boolean => {
  if (j && typeof j === 'object') {
    if (String(j.Success).toLowerCase() === 'false' || j.success === false) return false;
    if (String(j.Success).toLowerCase() === 'true' || j.success === true || String(j.Status) === '1000') return true;
    if (Number(j.response_code) === 202 || String(j.response_code) === '202') return true;
    if (j.error === 0 || String(j.status).toUpperCase() === 'SUCCESS') return true;
    if (j.status_code === 200 && String(j.status).toLowerCase() === 'success') return true;
    return false;
  }
  if (httpStatus >= 200 && httpStatus < 300 && /(?:^|\s)ok:|sms submitted|sms sent successfully/i.test(raw)) {
    return true;
  }
  return false;
};

async function fetchGatewayUrl(url: string, init?: RequestInit) {
  try {
    const r = await fetchWithTimeout(url, init || {}, 7000);
    const text = await r.text();
    const json = parseGatewayJsonPayload(text);
    return { httpStatus: r.status, json, raw: text };
  } catch (err: any) {
    return {
      httpStatus: 504,
      json: { Success: 'false', Message: err?.name === 'AbortError' ? 'Gateway timeout' : (err?.message || 'Network error') },
      raw: err?.message || 'Gateway request failed',
    };
  }
}

function isFatalGatewayStop(g: { httpStatus: number; json: any; raw: string }): boolean {
  if (g.httpStatus === 401 || g.httpStatus === 504) return true;
  const code = String(g.json?.Status ?? g.json?.response_code ?? '');
  if (['1015', '1018', '1013', '2001', '1010', '1009', '1008'].includes(code)) return true;
  const rawStr = String(g.raw || '');
  if (/not whitelisted|unauthenticated|invalid api key/i.test(rawStr)) return true;
  if (!g.json && (g.httpStatus >= 500 || detectUpstreamPhpOrHtmlError(rawStr).isPhpBootstrapCrash)) {
    return true;
  }
  return false;
}

export function isBalanceExhaustedResponse(g: { httpStatus?: number; json?: any; raw?: string }): boolean {
  const code = String(g?.json?.Status ?? g?.json?.response_code ?? '');
  if (['2001', '1013'].includes(code)) return true;
  const msg = String(g?.json?.Message || g?.json?.error_message || g?.raw || '').toLowerCase();
  return /insufficient balance|balance exhausted|balance validity|no balance|zero balance/.test(msg);
}

export function parseNumericBalance(rawBalance: any): number | null {
  if (rawBalance === null || rawBalance === undefined || rawBalance === '') return null;
  if (typeof rawBalance === 'number') return Number.isFinite(rawBalance) ? rawBalance : null;
  const cleaned = String(rawBalance).replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export async function dispatchSmsByProvider(params: {
  providerId: SmsProviderId;
  apiUrl: string;
  apiKey: string;
  senderId: string;
  sid?: string;
  phone: string;
  message: string;
  isOtp: boolean;
  otpCode?: string;
  noReplyMode?: boolean;
  androidRetriever?: boolean;
  fetcher?: (url: string, init?: RequestInit) => Promise<{ httpStatus: number; json: any; raw: string }>;
}) {
  const {
    providerId,
    apiUrl,
    apiKey,
    senderId,
    sid,
    phone,
    message,
    isOtp,
    otpCode,
    noReplyMode = true,
    androidRetriever = false,
    fetcher = fetchGatewayUrl,
  } = params;
  const cleanBase = apiUrl.replace(/\/+$/, '');
  const intlPhone = phone.startsWith('88') ? phone : `88${phone}`;

  if (providerId === 'bulksmsdhaka') {
    const base = cleanBase || SMS_PROVIDER_PRESETS.bulksmsdhaka.defaultApiUrl;
    const multilineCustom = normalizeOtpTemplateText(message);
    const singleLineCustom = multilineCustom.replace(/\s+/g, ' ').trim();
    let usedEndpoint = isOtp ? 'otpsend' : 'sendtext';
    let usedCaller = senderId || '1234';

    const qs1 = new URLSearchParams({ apikey: apiKey, number: phone, message: multilineCustom, callerID: usedCaller }).toString();
    let g = await fetcher(`${base}/${usedEndpoint}?${qs1}`);

    // 1) If masking/custom senderId fails on non-fatal error, retry Non-Masking callerID '1234' with SAME exact multiline custom text
    if (!isOk(g.json, g.raw, g.httpStatus) && !isFatalGatewayStop(g) && usedCaller !== '1234') {
      const qs2 = new URLSearchParams({ apikey: apiKey, number: phone, message: multilineCustom, callerID: '1234' }).toString();
      const g2 = await fetcher(`${base}/${usedEndpoint}?${qs2}`);
      if (isOk(g2.json, g2.raw, g2.httpStatus) || !isFatalGatewayStop(g2)) {
        g = g2;
        usedCaller = '1234';
      }
    }

    const cleanOtpCode = otpCode || (multilineCustom.match(/\b(\d{4,8})\b/)?.[1] ?? '');
    const baseSingleLineOtp = cleanOtpCode
      ? (noReplyMode ? `Your MarketBD.Net OTP is ${cleanOtpCode}. Do not reply.` : `Your MarketBD.Net OTP is ${cleanOtpCode}`)
      : singleLineCustom;
    const cleanSingleLineOtp = androidRetriever
      ? appendAndroidRetrieverHashIfConfigured(baseSingleLineOtp)
      : baseSingleLineOtp;

    // 2) If BulkSMS Dhaka otpsend rejects a custom template, try sendtext WITH EXACT CUSTOM MESSAGE
    if (
      isOtp &&
      !isOk(g.json, g.raw, g.httpStatus) &&
      !isFatalGatewayStop(g) &&
      cleanSingleLineOtp !== multilineCustom
    ) {
      const customCallerFirst = senderId || '1234';
      const qsCustomText = new URLSearchParams({
        apikey: apiKey,
        number: phone,
        message: multilineCustom,
        callerID: customCallerFirst,
      }).toString();
      let gCustom = await fetcher(`${base}/sendtext?${qsCustomText}`);
      if (!isOk(gCustom.json, gCustom.raw, gCustom.httpStatus) && !isFatalGatewayStop(gCustom) && customCallerFirst !== '1234') {
        const qsCustomNonMask = new URLSearchParams({
          apikey: apiKey,
          number: phone,
          message: multilineCustom,
          callerID: '1234',
        }).toString();
        gCustom = await fetcher(`${base}/sendtext?${qsCustomNonMask}`);
        if (isOk(gCustom.json, gCustom.raw, gCustom.httpStatus) || !isFatalGatewayStop(gCustom)) {
          usedCaller = '1234';
        }
      } else {
        usedCaller = customCallerFirst;
      }
      g = gCustom;
      usedEndpoint = 'sendtext';
    }

    // 2b) Collapsed single-line custom message on sendtext
    if (
      isOtp &&
      !isOk(g.json, g.raw, g.httpStatus) &&
      !isFatalGatewayStop(g) &&
      multilineCustom !== singleLineCustom &&
      cleanSingleLineOtp !== singleLineCustom
    ) {
      const qsCollapsed = new URLSearchParams({
        apikey: apiKey,
        number: phone,
        message: singleLineCustom,
        callerID: usedCaller || '1234',
      }).toString();
      const gCollapsed = await fetcher(`${base}/sendtext?${qsCollapsed}`);
      if (isOk(gCollapsed.json, gCollapsed.raw, gCollapsed.httpStatus) || !isFatalGatewayStop(gCollapsed)) {
        g = gCollapsed;
        usedEndpoint = 'sendtext';
      }
    }

    // 3) Fallback otpsend with clean single-line OTP
    if (
      isOtp &&
      !isOk(g.json, g.raw, g.httpStatus) &&
      !isFatalGatewayStop(g) &&
      cleanSingleLineOtp !== singleLineCustom
    ) {
      const qs3 = new URLSearchParams({ apikey: apiKey, number: phone, message: cleanSingleLineOtp, callerID: '1234' }).toString();
      const g3 = await fetcher(`${base}/otpsend?${qs3}`);
      g = g3;
      usedCaller = '1234';
      usedEndpoint = 'otpsend';
    }

    // 4) Final fallback to sendtext with clean single-line OTP
    if (isOtp && !isOk(g.json, g.raw, g.httpStatus) && !isFatalGatewayStop(g)) {
      const qs4 = new URLSearchParams({ apikey: apiKey, number: phone, message: cleanSingleLineOtp, callerID: '1234' }).toString();
      const g4 = await fetcher(`${base}/sendtext?${qs4}`);
      g = g4;
      usedCaller = '1234';
      usedEndpoint = 'sendtext';
    }

    // 5) For non-OTP alerts/broadcasts: if multiline text failed content validation, retry single-line one-way SMS on 1234
    if (!isOtp && !isOk(g.json, g.raw, g.httpStatus) && !isFatalGatewayStop(g) && multilineCustom !== singleLineCustom) {
      const qsSingle = new URLSearchParams({ apikey: apiKey, number: phone, message: singleLineCustom, callerID: '1234' }).toString();
      const gSingle = await fetcher(`${base}/sendtext?${qsSingle}`);
      if (isOk(gSingle.json, gSingle.raw, gSingle.httpStatus) || !isFatalGatewayStop(gSingle)) {
        g = gSingle;
        usedCaller = '1234';
        usedEndpoint = 'sendtext';
      }
    }

    return { g, usedCaller, usedEndpoint };
  }

  if (providerId === 'bulksmsbd') {
    const base = cleanBase || SMS_PROVIDER_PRESETS.bulksmsbd.defaultApiUrl;
    const url = base.endsWith('smsapi') ? base : `${base}/smsapi`;
    const activeSender = senderId || '8809617613541';
    const qs = new URLSearchParams({
      api_key: apiKey,
      type: 'text',
      number: intlPhone,
      senderid: activeSender,
      message,
    }).toString();
    let g = await fetcher(`${url}?${qs}`);
    let usedCaller = activeSender;
    if (!isOk(g.json, g.raw, g.httpStatus) && !isFatalGatewayStop(g) && activeSender !== '8809617613541') {
      const qsFallback = new URLSearchParams({
        api_key: apiKey,
        type: 'text',
        number: intlPhone,
        senderid: '8809617613541',
        message,
      }).toString();
      const g2 = await fetcher(`${url}?${qsFallback}`);
      if (isOk(g2.json, g2.raw, g2.httpStatus)) {
        g = g2;
        usedCaller = '8809617613541';
      }
    }
    return { g, usedCaller };
  }

  if (providerId === 'greenweb') {
    const url = cleanBase || SMS_PROVIDER_PRESETS.greenweb.defaultApiUrl;
    const qs = new URLSearchParams({
      token: apiKey,
      to: intlPhone,
      message,
    }).toString();
    const g = await fetcher(`${url}?${qs}`);
    return { g, usedCaller: senderId || 'GreenWeb' };
  }

  if (providerId === 'alphasms') {
    const base = cleanBase || SMS_PROVIDER_PRESETS.alphasms.defaultApiUrl;
    const url = base.endsWith('sendsms') ? base : `${base}/sendsms`;
    const qs = new URLSearchParams({
      api_key: apiKey,
      msg: message,
      to: intlPhone,
      ...(senderId && senderId !== '1234' ? { sender_id: senderId } : {}),
    }).toString();
    let g = await fetcher(`${url}?${qs}`);
    let usedCaller = senderId && senderId !== '1234' ? senderId : 'AlphaSMS';
    if (!isOk(g.json, g.raw, g.httpStatus) && !isFatalGatewayStop(g) && senderId && senderId !== '1234') {
      const qsFallback = new URLSearchParams({
        api_key: apiKey,
        msg: message,
        to: intlPhone,
      }).toString();
      const g2 = await fetcher(`${url}?${qsFallback}`);
      if (isOk(g2.json, g2.raw, g2.httpStatus)) {
        g = g2;
        usedCaller = 'AlphaSMS';
      }
    }
    return { g, usedCaller };
  }

  if (providerId === 'sslwireless') {
    const url = cleanBase || SMS_PROVIDER_PRESETS.sslwireless.defaultApiUrl;
    const g = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        api_token: apiKey,
        sid: sid || senderId || 'MARKETBD',
        msisdn: intlPhone,
        sms: message,
        csms_id: `MBD${Date.now()}`,
      }),
    });
    return { g, usedCaller: sid || senderId || 'SSLWireless' };
  }

  if (providerId === 'elitbuzz') {
    const url = cleanBase || SMS_PROVIDER_PRESETS.elitbuzz.defaultApiUrl;
    const activeSender = senderId || '8809612440000';
    const qs = new URLSearchParams({
      api_key: apiKey,
      type: 'text',
      contacts: intlPhone,
      senderid: activeSender,
      msg: message,
    }).toString();
    let g = await fetcher(`${url}?${qs}`);
    let usedCaller = activeSender;
    if (!isOk(g.json, g.raw, g.httpStatus) && !isFatalGatewayStop(g) && activeSender !== '8809612440000') {
      const qsFallback = new URLSearchParams({
        api_key: apiKey,
        type: 'text',
        contacts: intlPhone,
        senderid: '8809612440000',
        msg: message,
      }).toString();
      const g2 = await fetcher(`${url}?${qsFallback}`);
      if (isOk(g2.json, g2.raw, g2.httpStatus)) {
        g = g2;
        usedCaller = '8809612440000';
      }
    }
    return { g, usedCaller };
  }

  if (providerId === 'muthofun') {
    const url = cleanBase || SMS_PROVIDER_PRESETS.muthofun.defaultApiUrl;
    let g = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${apiKey}` },
      body: JSON.stringify({
        receiver: intlPhone,
        message,
        remove_duplicate: true,
        ...(senderId ? { sender_id: senderId } : {}),
      }),
    });
    let usedCaller = senderId || 'MuthoFun';
    if (!isOk(g.json, g.raw, g.httpStatus) && !isFatalGatewayStop(g) && senderId) {
      const g2 = await fetcher(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Token ${apiKey}` },
        body: JSON.stringify({
          receiver: intlPhone,
          message,
          remove_duplicate: true,
        }),
      });
      if (isOk(g2.json, g2.raw, g2.httpStatus)) {
        g = g2;
        usedCaller = 'MuthoFun';
      }
    }
    return { g, usedCaller };
  }

  // Custom provider HTTP GET fallback
  const qs = new URLSearchParams({
    apikey: apiKey,
    api_key: apiKey,
    number: phone,
    to: intlPhone,
    message,
    senderid: senderId || '1234',
    callerID: senderId || '1234',
  }).toString();
  const sep = cleanBase.includes('?') ? '&' : '?';
  const g = await fetcher(`${cleanBase}${sep}${qs}`);
  return { g, usedCaller: senderId || 'Custom' };
}

export async function fetchBalanceByProvider(providerId: SmsProviderId, apiUrl: string, apiKey: string) {
  const cleanBase = apiUrl.replace(/\/+$/, '');
  if (providerId === 'bulksmsdhaka') {
    const base = cleanBase || SMS_PROVIDER_PRESETS.bulksmsdhaka.defaultApiUrl;
    const g = await fetchGatewayUrl(`${base}/getBalance?${new URLSearchParams({ apikey: apiKey })}`);
    return { ok: isOk(g.json, g.raw, g.httpStatus), supported: true, balance: g.json?.Balance ?? null, g };
  }
  if (providerId === 'bulksmsbd') {
    const base = (cleanBase || SMS_PROVIDER_PRESETS.bulksmsbd.defaultApiUrl).replace(/\/smsapi$/, '');
    const g = await fetchGatewayUrl(`${base}/getBalanceApi?${new URLSearchParams({ api_key: apiKey })}`);
    return { ok: isOk(g.json, g.raw, g.httpStatus), supported: true, balance: g.json?.balance ?? g.json?.Balance ?? null, g };
  }
  if (providerId === 'alphasms') {
    const base = (cleanBase || SMS_PROVIDER_PRESETS.alphasms.defaultApiUrl).replace(/\/sendsms$/, '');
    const g = await fetchGatewayUrl(`${base}/user/balance/?${new URLSearchParams({ api_key: apiKey })}`);
    return { ok: isOk(g.json, g.raw, g.httpStatus), supported: true, balance: g.json?.data?.balance ?? g.json?.balance ?? null, g };
  }
  return {
    ok: false,
    supported: false,
    balance: null,
    g: {
      httpStatus: 200,
      json: { Message: `${SMS_PROVIDER_PRESETS[providerId]?.companyName || 'এই প্রোভাইডার'} থেকে সরাসরি ব্যালেন্স API সমর্থিত নয় — প্রোভাইডার ড্যাশবোর্ডে দেখুন।` },
      raw: '',
    },
  };
}

export async function resolveActiveSmsConfig() {
  const stored = readSecretsFile();
  const smsStored = stored.sms || {};
  const effectiveApiKey = (
    smsStored.apiKey ||
    process.env.SMS_API_KEY ||
    process.env.BULKSMS_API_KEY ||
    process.env.SMS_TOKEN ||
    ''
  ).trim();
  const effectiveAdminSecret = (process.env.SMS_ADMIN_SECRET || smsStored.adminSecret || '').trim() || undefined;
  const otpSecret = (process.env.SMS_OTP_SECRET || effectiveApiKey || effectiveAdminSecret || 'marketbd_otp_fallback_key').trim();

  const remote = await readRemoteConfig();
  const storedTs = Date.parse(smsStored.updatedAt || '') || 0;
  const remoteTs = Date.parse(remote.updatedAt || '') || 0;
  const preferRemote = remoteTs > storedTs;

  const envProviderRaw = (process.env.SMS_PROVIDER_ID || process.env.SMS_PROVIDER || '').trim() as SmsProviderId | '';
  const envProviderId = envProviderRaw && SMS_PROVIDER_PRESETS[envProviderRaw] ? envProviderRaw : undefined;
  const providerId: SmsProviderId =
    (preferRemote ? remote.providerId : smsStored.providerId) ||
    smsStored.providerId ||
    remote.providerId ||
    envProviderId ||
    'bulksmsdhaka';
  const preset = SMS_PROVIDER_PRESETS[providerId] || SMS_PROVIDER_PRESETS.custom;

  const envApiUrl = (process.env.SMS_API_URL || '').trim();
  const apiUrl =
    (preferRemote ? remote.apiUrl : smsStored.apiUrl) ||
    smsStored.apiUrl ||
    remote.apiUrl ||
    envApiUrl ||
    preset.defaultApiUrl;

  const envSenderId = sanitizeCallerId(process.env.SMS_SENDER_ID || process.env.SMS_CALLER_ID);
  const storedSenderId = sanitizeCallerId(smsStored.senderId);
  const remoteSenderId = sanitizeCallerId(remote.senderId);
  const envMasking =
    process.env.SMS_MASKING_ENABLED === 'false'
      ? false
      : process.env.SMS_MASKING_ENABLED === 'true'
      ? true
      : undefined;
  const masking =
    (preferRemote ? remote.masking : smsStored.maskingEnabled) ??
    smsStored.maskingEnabled ??
    remote.masking ??
    envMasking ??
    (envSenderId ? envSenderId !== '1234' : undefined) ??
    false;

  const envNoReply =
    process.env.SMS_NO_REPLY === 'false'
      ? false
      : process.env.SMS_NO_REPLY === 'true'
      ? true
      : undefined;
  const noReplyMode =
    (preferRemote ? remote.noReplyMode : smsStored.noReplyMode) ??
    smsStored.noReplyMode ??
    remote.noReplyMode ??
    envNoReply ??
    true;

  const nonMaskingSender =
    (preferRemote && remoteSenderId && remoteSenderId !== 'MarketBD.Net' ? remoteSenderId : '') ||
    (storedSenderId && storedSenderId !== 'MarketBD.Net' ? storedSenderId : '') ||
    (remoteSenderId && remoteSenderId !== 'MarketBD.Net' ? remoteSenderId : '') ||
    (envSenderId && envSenderId !== 'MarketBD.Net' ? envSenderId : '') ||
    '1234';
  const rawSenderId = masking
    ? ((preferRemote ? remoteSenderId : storedSenderId) || storedSenderId || remoteSenderId || envSenderId || 'MarketBD.Net')
    : nonMaskingSender;
  const senderId = enforceOneWaySenderId(rawSenderId, masking, noReplyMode);

  const envLive =
    process.env.SMS_LIVE_MODE === 'false'
      ? false
      : process.env.SMS_LIVE_MODE === 'true'
      ? true
      : undefined;
  const isLive =
    (preferRemote ? remote.isLiveMode : smsStored.isLiveMode) ??
    smsStored.isLiveMode ??
    remote.isLiveMode ??
    envLive ??
    true;

  // Saved admin template in Firestore (remote.template) or runtime secrets ALWAYS outranks static envTemplate
  const envTemplate = normalizeOtpTemplateText((process.env.SMS_OTP_TEMPLATE || '').replace(/\\n/g, '\n'));
  const otpTemplate = normalizeOtpTemplateText(
    (preferRemote ? remote.template : smsStored.otpTemplate) ||
      smsStored.otpTemplate ||
      remote.template ||
      envTemplate ||
      DEFAULT_TEMPLATE
  );
  const sid = (smsStored.sid || process.env.SMS_SID || '').trim();
  const updatedAt = (preferRemote ? remote.updatedAt : smsStored.updatedAt) || smsStored.updatedAt || remote.updatedAt || '';

  return {
    providerId,
    preset,
    providerName: (preferRemote ? remote.providerName : smsStored.providerName) || smsStored.providerName || remote.providerName || preset.companyName,
    apiUrl,
    senderId,
    sid,
    masking,
    noReplyMode,
    isLive,
    otpTemplate,
    updatedAt,
    effectiveApiKey,
    effectiveAdminSecret,
    otpSecret,
    smsStored,
  };
}

export async function checkSmsAvailabilityAndBalance(cfg: {
  providerId: SmsProviderId;
  apiUrl: string;
  isLive: boolean;
  effectiveApiKey: string;
}) {
  if (!cfg.isLive) {
    return { available: false, reason: 'SANDBOX_MODE', checked: true, numericBalance: null as number | null };
  }
  if (!cfg.effectiveApiKey) {
    return { available: false, reason: 'NO_API_KEY', checked: true, numericBalance: null as number | null };
  }
  if (!SMS_PROVIDER_PRESETS[cfg.providerId]?.supportsBalance) {
    return { available: true, reason: '', checked: false, numericBalance: null as number | null };
  }
  try {
    const balRes = await fetchBalanceByProvider(cfg.providerId, cfg.apiUrl, cfg.effectiveApiKey);
    const num = parseNumericBalance(balRes.balance);
    if (isBalanceExhaustedResponse(balRes.g) || (num !== null && num <= 0)) {
      return {
        available: false,
        reason: 'INSUFFICIENT_BALANCE',
        checked: true,
        numericBalance: num ?? 0,
      };
    }
    if (balRes.ok && num !== null && num > 0) {
      return {
        available: true,
        reason: '',
        checked: true,
        numericBalance: num,
      };
    }
    return {
      available: true,
      reason: '',
      checked: false,
      numericBalance: num,
    };
  } catch {
    return { available: true, reason: '', checked: false, numericBalance: null as number | null };
  }
}

export function isAdminAuthorized(req: any, configuredSecret?: string): boolean {
  if (verifyAdminRequest(req)) return true;
  if (!configuredSecret) return false;
  const given = String(req.headers['x-admin-secret'] || '');
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(configuredSecret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });

  try {
    const body = safeParseJsonBody(req);
    const action = String(body.action || '');
    const cfg = await resolveActiveSmsConfig();
    const { effectiveApiKey, effectiveAdminSecret, otpSecret, smsStored } = cfg;
    const ip = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';

    // ---- 0a) Get non-secret SMS Gateway configuration -------------------
    if (action === 'get_config') {
      return res.status(200).json({
        ok: true,
        config: {
          providerId: cfg.providerId,
          providerName: cfg.providerName,
          apiUrl: cfg.apiUrl,
          senderId: cfg.senderId,
          sid: cfg.sid,
          maskingEnabled: cfg.masking,
          noReplyMode: cfg.noReplyMode,
          isLiveMode: cfg.isLive,
          otpTemplate: cfg.otpTemplate,
          updatedAt: cfg.updatedAt,
          hasApiKey: effectiveApiKey.length > 0,
          maskedApiKey: maskSecret(effectiveApiKey),
          hasAdminSecret: Boolean(effectiveAdminSecret),
          emailConfigured: isEmailConfigured(),
          presets: Object.values(SMS_PROVIDER_PRESETS),
        },
      });
    }

    // ---- 0b) Save SMS Provider & API Key configuration securely ---------
    if (action === 'save_config') {
      if (!isAdminAuthorized(req, effectiveAdminSecret)) {
        return res.status(401).json({
          ok: false,
          error: 'অ্যাডমিন সিক্রেট সঠিক নয়। সেভ করার আগে সঠিক অ্যাডমিন সিক্রেট লিখুন।',
        });
      }

      const providerId = (body.providerId as SmsProviderId) || smsStored.providerId || 'bulksmsdhaka';
      const preset = SMS_PROVIDER_PRESETS[providerId] || SMS_PROVIDER_PRESETS.custom;
      const nextApiKey =
        typeof body.apiKey === 'string' && body.apiKey.trim()
          ? body.apiKey.trim()
          : body.clearApiKey
          ? ''
          : smsStored.apiKey || '';
      const nextAdminSecret =
        typeof body.newAdminSecret === 'string' && body.newAdminSecret.trim()
          ? body.newAdminSecret.trim()
          : smsStored.adminSecret || '';

      const nextNoReplyMode =
        typeof body.noReplyMode === 'boolean' ? body.noReplyMode : (smsStored.noReplyMode ?? true);
      const nextMaskingEnabled =
        typeof body.maskingEnabled === 'boolean' ? body.maskingEnabled : (smsStored.maskingEnabled ?? true);
      const rawSavedSender = sanitizeCallerId(body.senderId ?? smsStored.senderId ?? '1234') || '1234';
      if (nextNoReplyMode && isReplyablePhoneNumber(rawSavedSender)) {
        return res.status(400).json({
          ok: false,
          error:
            'No-Reply মোড চালু থাকায় ব্যক্তিগত মোবাইল নম্বর Sender ID হিসেবে দেওয়া যাবে না। Alphanumeric ব্র্যান্ড নাম (MarketBD.Net) অথবা 1234 ব্যবহার করুন।',
        });
      }

      const nextSms = {
        providerId,
        providerName: String(body.providerName || preset.companyName).trim(),
        apiUrl: String(body.apiUrl || preset.defaultApiUrl).trim(),
        apiKey: nextApiKey,
        senderId: enforceOneWaySenderId(rawSavedSender, nextMaskingEnabled, nextNoReplyMode),
        sid: String(body.sid ?? smsStored.sid ?? '').trim(),
        maskingEnabled: nextMaskingEnabled,
        noReplyMode: nextNoReplyMode,
        isLiveMode: typeof body.isLiveMode === 'boolean' ? body.isLiveMode : (smsStored.isLiveMode ?? true),
        otpTemplate: normalizeOtpTemplateText(String(body.otpTemplate || smsStored.otpTemplate || DEFAULT_TEMPLATE)),
        adminSecret: nextAdminSecret,
        updatedAt: typeof body.updatedAt === 'string' && body.updatedAt.trim() ? body.updatedAt.trim() : new Date().toISOString(),
      };

      const persisted = writeSecretsFile({ sms: nextSms });
      const hasEnvApiKey = Boolean(
        (process.env.SMS_API_KEY || process.env.BULKSMS_API_KEY || process.env.SMS_TOKEN || '').trim()
      );
      const tryingNewApiKey = typeof body.apiKey === 'string' && body.apiKey.trim().length > 0;
      const activeKey = (nextSms.apiKey || process.env.SMS_API_KEY || process.env.BULKSMS_API_KEY || process.env.SMS_TOKEN || '').trim();

      const readOnlyWarning =
        hasEnvApiKey && !tryingNewApiKey
          ? 'আপনার SMS_API_KEY Vercel-এ ইতিমধ্যেই সেট করা আছে ✅। বর্তমান সার্ভার সেশনে নতুন সেটিংস চালু হয়েছে; রিস্টার্ট বা পরের ডিপ্লয়ের পরও স্থায়ী রাখতে Google Admin দিয়ে Firestore সিঙ্ক চালু রাখুন অথবা Vercel Environment Variables-এ SMS_OTP_TEMPLATE যোগ করুন।'
          : 'এই হোস্টিংয়ের ফাইল সিস্টেম Read-Only (যেমন Vercel)। স্থায়ীভাবে সংরক্ষণ করতে Google Admin দিয়ে Firestore সিঙ্ক চালু রাখুন অথবা Vercel → Project Settings → Environment Variables-এ SMS_API_KEY ও SMS_OTP_TEMPLATE যোগ করে Redeploy করুন।';

      return res.status(200).json({
        ok: true,
        persistedOnServer: persisted.permanent,
        savedInSession: persisted.temp,
        ...(persisted.permanent ? {} : { warning: readOnlyWarning }),
        config: {
          providerId: nextSms.providerId,
          providerName: nextSms.providerName,
          apiUrl: nextSms.apiUrl,
          senderId: nextSms.senderId,
          sid: nextSms.sid,
          maskingEnabled: nextSms.maskingEnabled,
          noReplyMode: nextSms.noReplyMode,
          isLiveMode: nextSms.isLiveMode,
          otpTemplate: nextSms.otpTemplate,
          updatedAt: nextSms.updatedAt,
          hasApiKey: activeKey.length > 0,
          maskedApiKey: maskSecret(activeKey),
          hasAdminSecret: Boolean(process.env.SMS_ADMIN_SECRET || nextSms.adminSecret),
        },
      });
    }

    // ---- 0c) Index registered account metadata (phone/email hint only, no secrets) ----
    if (action === 'sync_account_index') {
      if (tooMany(`sync:${ip}`, 35, 10 * 60 * 1000)) {
        return res.status(429).json({ ok: false, error: 'Too many requests' });
      }
      const adminOk = isAdminAuthorized(req, effectiveAdminSecret);
      const rawEntries: AccountDirectoryEntry[] =
        adminOk && Array.isArray(body.entries)
          ? body.entries.slice(0, 500)
          : [
              {
                phone: body.phone,
                email: body.email,
                authEmailHint: body.authEmailHint,
                uid: body.uid,
                name: body.name,
                authProvider: body.authProvider,
                ...(adminOk && typeof body.isBlocked === 'boolean' ? { isBlocked: body.isBlocked } : {}),
                ...(adminOk && typeof body.blockedReason === 'string' ? { blockedReason: body.blockedReason } : {}),
              },
            ];
      const count = upsertAccountDirectoryEntries(rawEntries, adminOk);
      return res.status(200).json({ ok: true, indexed: count });
    }

    // ---- 0d) Cross-device Registered Account Lookup (returns minimal non-PII hint) ----
    if (action === 'lookup_registered_account') {
      const rawInput = String(body.phoneOrEmail || body.phone || body.email || '').trim();
      const phone = normalizePhone(body.phone || rawInput);
      const emailRaw = normalizeEmailAddress(body.email || rawInput);
      const validEmail = emailRaw && !isSyntheticPlaceholderEmail(emailRaw) ? emailRaw : null;

      if (!phone && !validEmail) {
        return res.status(400).json({ ok: false, registered: false, error: 'সঠিক মোবাইল নম্বর বা ইমেইল দিন।' });
      }

      const targetKey = phone || validEmail || rawInput.toLowerCase();
      if (tooMany(`lkp_ip:${ip}`, 30, 10 * 60 * 1000) || tooMany(`lkp_id:${targetKey}`, 15, 10 * 60 * 1000)) {
        return res.status(429).json({ ok: false, registered: false, error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      }

      if (phone === '01634025151' || (validEmail && BUILTIN_ADMIN_EMAILS.has(validEmail))) {
        return res.status(200).json({
          ok: true,
          registered: true,
          matchedPhone: '01634025151',
          hasEmail: true,
          authEmailHint: validEmail && BUILTIN_ADMIN_EMAILS.has(validEmail) ? validEmail : 'official.marketsbd@gmail.com',
          isBlocked: false,
        });
      }

      const localMatch = findInLocalDirectoryOrSyncState(phone, validEmail);
      const match = localMatch || (await lookupAccountInFirestoreRest(phone, validEmail));

      if (!match) {
        return res.status(200).json({ ok: true, registered: false });
      }

      return res.status(200).json({
        ok: true,
        registered: true,
        matchedPhone: match.phone || phone || undefined,
        hasEmail: Boolean(match.email),
        authEmailHint: match.authEmailHint || match.email || undefined,
        isBlocked: Boolean(match.isBlocked),
        blockedReason: match.isBlocked ? (match.blockedReason || undefined) : undefined,
      });
    }

    // ---- 1) Send OTP (Balance Check -> SMS OR Email Fallback; NEVER Email if SMS succeeds) ----
    if (action === 'send_otp') {
      const phone = normalizePhone(body.phone);
      const emailCandidate = normalizeEmailAddress(body.email);
      const validEmail = emailCandidate && !isSyntheticPlaceholderEmail(emailCandidate) ? emailCandidate : null;

      if (!phone && !validEmail) {
        return res.status(400).json({ ok: false, error: 'সঠিক মোবাইল নম্বর বা ইমেইল দিন।' });
      }

      const targetKey = phone || `email:${validEmail}`;
      if (tooMany(`ip:${ip}`, 15, 10 * 60 * 1000) || tooMany(`ph:${targetKey}`, 6, 10 * 60 * 1000)) {
        return res.status(429).json({ ok: false, error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      }

      const code = String(randomInt(100000, 1000000));
      const baseOtpText = formatOtpMessage(cfg.otpTemplate, code, cfg.noReplyMode);
      const message = body.androidRetriever ? appendAndroidRetrieverHashIfConfigured(baseOtpText) : baseOtpText;
      const exp = Date.now() + OTP_TTL_MS;
      const token = sign(otpSecret, targetKey, code, exp);

      const preferEmailOnly = String(body.preferredChannel || '').toLowerCase() === 'email';

      // Sandbox short-circuit only if live mode is explicitly disabled and neither SMS key nor Email is configured
      if (!cfg.isLive && !effectiveApiKey && !(validEmail && isEmailConfigured())) {
        return res.status(200).json({
          ok: true,
          channel: 'sandbox',
          deliveryTarget: phone || validEmail,
          smsSent: false,
          emailSent: false,
          token,
          exp,
          providerName: cfg.providerName,
          usedCaller: cfg.senderId,
          usedEndpoint: 'sandbox',
          mode: 'sandbox',
        });
      }

      let smsFailureReason = '';
      let lastHint = '';
      let usedCaller = cfg.senderId;
      let usedEndpoint = 'otpsend';
      let lastGateway: any = null;
      let balanceChecked = false;
      let smsBalance: number | null = null;

      if (phone && !preferEmailOnly) {
        const availability = await checkSmsAvailabilityAndBalance(cfg);
        balanceChecked = availability.checked;
        smsBalance = availability.numericBalance;

        if (availability.available) {
          const dispatched = await dispatchSmsByProvider({
            providerId: cfg.providerId,
            apiUrl: cfg.apiUrl,
            apiKey: effectiveApiKey,
            senderId: cfg.senderId,
            sid: cfg.sid,
            phone,
            message,
            isOtp: true,
            otpCode: code,
            noReplyMode: cfg.noReplyMode,
            androidRetriever: Boolean(body.androidRetriever),
          });
          const g = dispatched.g;
          usedCaller = dispatched.usedCaller;
          usedEndpoint = (dispatched as any).usedEndpoint || 'otpsend';
          lastGateway = g.json || g.raw;

          if (isOk(g.json, g.raw, g.httpStatus)) {
            void recordDeliveryLog({
              purpose: 'otp',
              channel: 'sms',
              recipient: phone,
              status: 'sent',
              provider: cfg.providerName,
              balanceChecked,
              smsBalance,
            }).catch(() => {});
            // SMS succeeded -> NEVER send Email OTP!
            return res.status(200).json({
              ok: true,
              channel: 'sms',
              deliveryTarget: phone,
              smsSent: true,
              emailSent: false,
              token,
              exp,
              providerName: cfg.providerName,
              usedCaller,
              usedEndpoint,
              mode: 'live',
            });
          }

          lastHint = hintFor(g);
          smsFailureReason = isBalanceExhaustedResponse(g) ? 'INSUFFICIENT_BALANCE' : 'SMS_GATEWAY_FAILED';
          console.error('SMS gateway failure (checking email fallback):', lastHint, g.raw);
          void recordDeliveryLog({
            purpose: 'otp',
            channel: 'sms',
            recipient: phone,
            status: 'failed',
            provider: cfg.providerName,
            balanceChecked,
            smsBalance,
            error: lastHint,
          }).catch(() => {});
        } else {
          smsFailureReason = availability.reason || 'SMS_UNAVAILABLE';
          lastHint =
            smsFailureReason === 'NO_API_KEY'
              ? 'SMS API Key সেট করা নেই।'
              : smsFailureReason === 'INSUFFICIENT_BALANCE'
              ? 'SMS ব্যালেন্স শেষ (০)।'
              : 'SMS সার্ভিস স্যান্ডবক্স/নিষ্ক্রিয় অবস্থায় আছে।';
          await recordDeliveryLog({
            purpose: 'otp',
            channel: 'sms',
            recipient: phone,
            status: 'skipped',
            provider: cfg.providerName,
            balanceChecked,
            smsBalance,
            error: lastHint,
          });
        }
      } else {
        smsFailureReason = preferEmailOnly ? 'EMAIL_REQUESTED' : 'NO_PHONE_PROVIDED';
      }

      // ---- Email OTP Fallback (runs ONLY when SMS has no balance, is unconfigured, failed, or user selected Email) ----
      if (validEmail && isEmailConfigured()) {
        const emailSubject = 'Your MarketBD.Net OTP Verification Code';
        const emailBody = [
          'Dear Customer,',
          `Your MarketBD.Net OTP Verification Code is: ${code}`,
          'This code will expire in 5 minutes. Do not share or reply.',
          'Thanks for using MarketBD',
        ].join('\n');

        const emailResult = await sendTransactionalEmail({
          to: validEmail,
          subject: emailSubject,
          text: emailBody,
        });

        await recordDeliveryLog({
          purpose: 'otp',
          channel: 'email',
          recipient: validEmail,
          status: emailResult.ok ? 'sent' : 'failed',
          provider: emailResult.provider,
          balanceChecked,
          smsBalance,
          error: emailResult.error,
        });

        if (emailResult.ok) {
          return res.status(200).json({
            ok: true,
            channel: 'email',
            deliveryTarget: validEmail,
            fallbackReason: smsFailureReason,
            smsSent: false,
            emailSent: true,
            token,
            exp,
            providerName: `Email (${emailResult.provider})`,
            mode: 'email_fallback',
          });
        }
        lastHint = lastHint || emailResult.error || '';
      }

      if (!effectiveApiKey) {
        return res.status(422).json({
          ok: false,
          code: 'NOT_CONFIGURED',
          error: 'SMS API Key বা Email প্রোভাইডার সেট করা নেই। অ্যাডমিন প্যানেল থেকে SMS/Email কনফিগার করুন।',
          hint: lastHint || undefined,
        });
      }

      return res.status(424).json({
        ok: false,
        code: 'OTP_DELIVERY_FAILED',
        fallbackReason: smsFailureReason,
        error: `ওটিপি পাঠানো যায়নি (${lastHint || 'SMS/Email ব্যর্থ'})।`,
        hint: lastHint,
        usedCaller,
        usedEndpoint,
        gateway: lastGateway,
      });
    }

    // ---- 2) Verify the OTP typed by the customer (works for SMS OR Email fallback) ----
    if (action === 'verify_otp') {
      const phone = normalizePhone(body.phone);
      const emailCandidate = normalizeEmailAddress(body.email);
      const validEmail = emailCandidate && !isSyntheticPlaceholderEmail(emailCandidate) ? emailCandidate : null;
      const candidateKeys = Array.from(
        new Set([phone, validEmail ? `email:${validEmail}` : ''].filter(Boolean))
      );

      const code = String(body.code || '').trim();
      const exp = Number(body.exp);
      const token = String(body.token || '');
      if (candidateKeys.length === 0 || !/^\d{6}$/.test(code) || !exp || !token) {
        return res.status(400).json({ ok: false, error: 'অবৈধ অনুরোধ।' });
      }
      if (tooMany(`vf:${candidateKeys[0]}`, 10, 10 * 60 * 1000)) {
        return res.status(429).json({ ok: false, error: 'অনেকবার ভুল চেষ্টা। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
      }
      if (Date.now() > exp) {
        return res.status(400).json({ ok: false, expired: true, error: 'ওটিপির মেয়াদ শেষ। নতুন কোড নিন।' });
      }

      const b = Buffer.from(token);
      const valid = candidateKeys.some(key => {
        const expected = sign(otpSecret, key, code, exp);
        const a = Buffer.from(expected);
        return a.length === b.length && timingSafeEqual(a, b);
      });
      return res.status(valid ? 200 : 400).json({ ok: valid, error: valid ? undefined : 'ভুল ওটিপি কোড।' });
    }

    // ---- Admin-only actions ---------------------------------------------
    if (action === 'admin_test_otp') {
      if (!isAdminAuthorized(req, effectiveAdminSecret)) {
        return res.status(401).json({ ok: false, error: 'অ্যাডমিন সিক্রেট ভুল বা সেট করা নেই।' });
      }
      const phone = normalizePhone(body.phone);
      if (!phone) return res.status(400).json({ ok: false, error: 'সঠিক মোবাইল নম্বর দিন।' });

      const testKey = (typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : effectiveApiKey).trim();
      const testProviderId = (body.providerId as SmsProviderId) || cfg.providerId;
      const testPreset = SMS_PROVIDER_PRESETS[testProviderId] || SMS_PROVIDER_PRESETS.custom;
      const testApiUrl = String(body.apiUrl || cfg.apiUrl || testPreset.defaultApiUrl).trim();
      const testMasking = typeof body.maskingEnabled === 'boolean' ? body.maskingEnabled : cfg.masking;
      const testNoReply = typeof body.noReplyMode === 'boolean' ? body.noReplyMode : cfg.noReplyMode;
      const rawTestSender = sanitizeCallerId(body.senderId) || cfg.senderId;
      const resolvedTestSender = testMasking
        ? (rawTestSender || 'MarketBD.Net')
        : (rawTestSender && rawTestSender !== 'MarketBD.Net' ? rawTestSender : '1234');
      const testSender = enforceOneWaySenderId(resolvedTestSender, testMasking, testNoReply);
      const testTemplate = normalizeOtpTemplateText(String(body.otpTemplate || cfg.otpTemplate || DEFAULT_TEMPLATE));
      const testIsLive = typeof body.isLiveMode === 'boolean' ? body.isLiveMode : cfg.isLive;

      if (testIsLive && !testKey) {
        return res.status(422).json({
          ok: false,
          code: 'NOT_CONFIGURED',
          error: 'Vercel Environment Variables-এ SMS_API_KEY সেট করা নেই (অথবা উপরের SMS API Key বক্সে কী দিয়ে টেস্ট করুন)।',
        });
      }

      const code = String(randomInt(100000, 1000000));
      const message = formatOtpMessage(testTemplate, code, testNoReply);

      let usedCaller = testSender;
      let usedEndpoint = 'otpsend';
      if (testIsLive) {
        const dispatched = await dispatchSmsByProvider({
          providerId: testProviderId,
          apiUrl: testApiUrl,
          apiKey: testKey,
          senderId: testSender,
          sid: String(body.sid ?? cfg.sid ?? '').trim(),
          phone,
          message,
          isOtp: true,
          otpCode: code,
          noReplyMode: testNoReply,
        });
        const g = dispatched.g;
        usedCaller = dispatched.usedCaller;
        usedEndpoint = (dispatched as any).usedEndpoint || 'otpsend';

        if (!isOk(g.json, g.raw, g.httpStatus)) {
          const hint = hintFor(g);
          return res.status(424).json({
            ok: false,
            error: `টেস্ট OTP পাঠানো যায়নি (${hint})।`,
            hint,
            usedCaller,
            usedEndpoint,
            gateway: g.json || g.raw,
          });
        }
      }

      return res.status(200).json({
        ok: true,
        providerName: testPreset.companyName,
        usedCaller,
        usedEndpoint,
        mode: testIsLive ? 'live' : 'sandbox',
      });
    }

    if (action === 'balance' || action === 'send_text') {
      if (!isAdminAuthorized(req, effectiveAdminSecret)) {
        return res.status(401).json({ ok: false, error: 'অ্যাডমিন সিক্রেট ভুল বা সেট করা নেই।' });
      }
      if (!effectiveApiKey) {
        return res.status(422).json({
          ok: false,
          code: 'NOT_CONFIGURED',
          error: 'SMS API Key সেট করা নেই। Vercel Settings → Environment Variables-এ SMS_API_KEY যোগ করুন।',
        });
      }

      if (action === 'balance') {
        const resBal = await fetchBalanceByProvider(cfg.providerId, cfg.apiUrl, effectiveApiKey);
        return res.status(200).json({
          ok: resBal.ok,
          balance: resBal.balance,
          hint: resBal.ok ? undefined : hintFor(resBal.g),
          gateway: resBal.g.json || resBal.g.raw,
        });
      }

      const effectiveNoReplyMode =
        typeof body.oneWayOnly === 'boolean' ? body.oneWayOnly : (cfg.noReplyMode !== false);
      const appendFooter = body.appendNoReplyFooter !== false;
      const rawMessage = String(body.message || '').trim();
      const rawPhonesInput: string[] = Array.isArray(body.phones)
        ? body.phones.map((p: unknown) => String(p || ''))
        : body.phone
        ? [String(body.phone)]
        : [];
      const uniquePhones = Array.from(
        new Set(rawPhonesInput.map(p => normalizePhone(p)).filter((p): p is string => Boolean(p)))
      ).slice(0, 50);

      if (uniquePhones.length === 0 || !rawMessage) {
        return res.status(400).json({
          ok: false,
          error: 'সঠিক মোবাইল নম্বর (01XXXXXXXXX) ও মেসেজ লিখুন।',
        });
      }

      const enforcedSender = enforceOneWaySenderId(cfg.senderId, cfg.masking, effectiveNoReplyMode);
      const message = appendFooter
        ? formatNoReplyTextSms(rawMessage, effectiveNoReplyMode)
        : rawMessage;

      if (!Array.isArray(body.phones)) {
        const singlePhone = uniquePhones[0];
        const { g, usedCaller } = await dispatchSmsByProvider({
          providerId: cfg.providerId,
          apiUrl: cfg.apiUrl,
          apiKey: effectiveApiKey,
          senderId: enforcedSender,
          sid: cfg.sid,
          phone: singlePhone,
          message,
          isOtp: false,
          noReplyMode: effectiveNoReplyMode,
        });
        const success = isOk(g.json, g.raw, g.httpStatus);
        const hint = success ? undefined : hintFor(g);
        const isMaskingSender = Boolean(usedCaller && !/^\d+$/.test(usedCaller));

        await recordDeliveryLog({
          purpose: 'admin_notice',
          channel: 'sms',
          recipient: singlePhone,
          status: success ? 'sent' : 'failed',
          provider: cfg.providerName,
          error: hint,
        });

        return res.status(success ? 200 : 424).json({
          ok: success,
          usedCaller,
          isMaskingSender,
          noReplyEnforced: effectiveNoReplyMode,
          providerName: cfg.providerName,
          hint,
          gateway: g.json || g.raw,
        });
      }

      // Batch one-way no-reply SMS dispatch for selected / filtered customer mobile numbers
      const results: Array<{
        phone: string;
        ok: boolean;
        usedCaller?: string;
        isMaskingSender?: boolean;
        hint?: string;
      }> = [];
      let lastUsedCaller = enforcedSender;
      let firstHint: string | undefined;

      for (const targetPhone of uniquePhones) {
        const { g, usedCaller } = await dispatchSmsByProvider({
          providerId: cfg.providerId,
          apiUrl: cfg.apiUrl,
          apiKey: effectiveApiKey,
          senderId: enforcedSender,
          sid: cfg.sid,
          phone: targetPhone,
          message,
          isOtp: false,
          noReplyMode: effectiveNoReplyMode,
        });
        const success = isOk(g.json, g.raw, g.httpStatus);
        const hint = success ? undefined : hintFor(g);
        const isMaskingSender = Boolean(usedCaller && !/^\d+$/.test(usedCaller));
        lastUsedCaller = usedCaller || lastUsedCaller;
        if (!success && !firstHint && hint) firstHint = hint;

        await recordDeliveryLog({
          purpose: 'admin_notice',
          channel: 'sms',
          recipient: targetPhone,
          status: success ? 'sent' : 'failed',
          provider: cfg.providerName,
          error: hint,
        });

        results.push({
          phone: targetPhone,
          ok: success,
          usedCaller,
          isMaskingSender,
          ...(hint ? { hint } : {}),
        });

        if (!success && isFatalGatewayStop(g)) {
          break;
        }
      }

      const sentCount = results.filter(r => r.ok).length;
      const failedCount = results.length - sentCount;
      const overallOk = sentCount > 0;
      const anyMasking = results.some(r => r.ok && r.isMaskingSender);

      return res.status(overallOk ? 200 : 424).json({
        ok: overallOk,
        total: uniquePhones.length,
        sentCount,
        failedCount,
        usedCaller: lastUsedCaller,
        isMaskingSender: anyMasking,
        noReplyEnforced: effectiveNoReplyMode,
        providerName: cfg.providerName,
        hint: firstHint,
        results,
      });
    }

    return res.status(400).json({ ok: false, error: 'Unknown action' });
  } catch (err: any) {
    console.error('sms handler error', err);
    return res.status(500).json({ ok: false, error: 'সার্ভারে সমস্যা হয়েছে।' });
  }
}
