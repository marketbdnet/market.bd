import { fetchWithTimeout } from './http.js';

export const AD_LIVE_SMS_TEXT = 'Dear Customer,\nYour Ad is now LIVE!\nThanks for using MarketBD';
export const AD_LIVE_EMAIL_SUBJECT = 'Your Ad is Now LIVE – MarketBD';
export const AD_LIVE_EMAIL_BODY = 'Dear Customer,\nYour Ad is now LIVE!\nThanks for using MarketBD';

export interface DeliveryLogRecord {
  id: string;
  adId?: string;
  purpose: 'ad_live' | 'otp' | 'support' | 'admin_notice';
  channel: 'sms' | 'email';
  recipient: string;
  status: 'sent' | 'failed' | 'skipped';
  provider?: string;
  balanceChecked?: boolean;
  smsBalance?: number | null;
  error?: string;
  createdAt: string;
}

const FIRESTORE_BASE_URL =
  'https://firestore.googleapis.com/v1/projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents';

const recentDeliveryLogs: DeliveryLogRecord[] = [];
const sentAdLiveIds = new Set<string>();

export function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function toFirestoreFieldValue(val: any): Record<string, any> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  return { stringValue: String(val) };
}

function decodeFirestoreDoc(doc: any): Record<string, any> | null {
  if (!doc || !doc.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries<any>(doc.fields)) {
    if ('stringValue' in v) out[k] = v.stringValue;
    else if ('integerValue' in v) out[k] = Number(v.integerValue);
    else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
    else if ('booleanValue' in v) out[k] = Boolean(v.booleanValue);
    else if ('nullValue' in v) out[k] = null;
    else if ('timestampValue' in v) out[k] = v.timestampValue;
  }
  return out;
}

export async function recordDeliveryLog(
  input: Omit<DeliveryLogRecord, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): Promise<DeliveryLogRecord> {
  const entry: DeliveryLogRecord = {
    id: input.id || `nlog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    adId: input.adId,
    purpose: input.purpose,
    channel: input.channel,
    recipient: input.recipient,
    status: input.status,
    provider: input.provider,
    balanceChecked: input.balanceChecked,
    smsBalance: input.smsBalance ?? null,
    error: input.error,
    createdAt: input.createdAt || new Date().toISOString(),
  };

  recentDeliveryLogs.unshift(entry);
  if (recentDeliveryLogs.length > 250) {
    recentDeliveryLogs.length = 250;
  }

  // Persist asynchronously to Firestore notification_logs collection (non-blocking if offline)
  const docId = sanitizeDocId(entry.id);
  const fields: Record<string, any> = {
    id: toFirestoreFieldValue(entry.id),
    purpose: toFirestoreFieldValue(entry.purpose),
    channel: toFirestoreFieldValue(entry.channel),
    recipient: toFirestoreFieldValue(entry.recipient),
    status: toFirestoreFieldValue(entry.status),
    createdAt: toFirestoreFieldValue(entry.createdAt),
  };
  if (entry.adId) fields.adId = toFirestoreFieldValue(entry.adId);
  if (entry.provider) fields.provider = toFirestoreFieldValue(entry.provider);
  if (typeof entry.balanceChecked === 'boolean') fields.balanceChecked = toFirestoreFieldValue(entry.balanceChecked);
  if (entry.smsBalance !== undefined && entry.smsBalance !== null) {
    fields.smsBalance = toFirestoreFieldValue(entry.smsBalance);
  }
  if (entry.error) fields.error = toFirestoreFieldValue(entry.error);

  await fetchWithTimeout(
    `${FIRESTORE_BASE_URL}/notification_logs?documentId=${encodeURIComponent(docId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    },
    2200
  ).catch(() => null);

  return entry;
}

export async function getDeliveryLogs(limit = 60): Promise<DeliveryLogRecord[]> {
  const merged = new Map<string, DeliveryLogRecord>();
  for (const item of recentDeliveryLogs) {
    merged.set(item.id, item);
  }

  try {
    const resp = await fetchWithTimeout(
      `${FIRESTORE_BASE_URL}/notification_logs?pageSize=${Math.min(100, Math.max(10, limit))}`,
      { headers: { Accept: 'application/json' } },
      2500
    );
    if (resp.ok) {
      const json: any = await resp.json();
      const docs = Array.isArray(json?.documents) ? json.documents : [];
      for (const doc of docs) {
        const parsed = decodeFirestoreDoc(doc);
        if (parsed && parsed.id && !merged.has(String(parsed.id))) {
          merged.set(String(parsed.id), parsed as DeliveryLogRecord);
        }
      }
    }
  } catch {
    // Return in-memory logs cleanly if Firestore REST unavailable
  }

  return Array.from(merged.values())
    .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0))
    .slice(0, limit);
}

export async function wasAdLiveAlreadySent(adId: string): Promise<boolean> {
  const normalized = String(adId || '').trim();
  if (!normalized) return false;
  if (sentAdLiveIds.has(normalized)) return true;

  const docId = sanitizeDocId(`adlive_${normalized}`);
  try {
    const resp = await fetchWithTimeout(
      `${FIRESTORE_BASE_URL}/ad_live_notifications/${encodeURIComponent(docId)}`,
      { headers: { Accept: 'application/json' } },
      2200
    );
    if (resp.ok) {
      sentAdLiveIds.add(normalized);
      return true;
    }
  } catch {
    // Fall back to in-memory dedup check
  }
  return false;
}

export async function markAdLiveSent(
  adId: string,
  meta: { smsSent: boolean; emailSent: boolean; phone?: string | null; email?: string | null }
): Promise<void> {
  const normalized = String(adId || '').trim();
  if (!normalized) return;
  sentAdLiveIds.add(normalized);

  const docId = sanitizeDocId(`adlive_${normalized}`);
  const fields: Record<string, any> = {
    adId: toFirestoreFieldValue(normalized),
    smsSent: toFirestoreFieldValue(meta.smsSent),
    emailSent: toFirestoreFieldValue(meta.emailSent),
    sentAt: toFirestoreFieldValue(new Date().toISOString()),
  };
  if (meta.phone) fields.phone = toFirestoreFieldValue(meta.phone);
  if (meta.email) fields.email = toFirestoreFieldValue(meta.email);

  await fetchWithTimeout(
    `${FIRESTORE_BASE_URL}/ad_live_notifications?documentId=${encodeURIComponent(docId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    },
    2200
  ).catch(() => null);
}

export function resetNotifyDedupForTest(adId?: string) {
  if (adId) sentAdLiveIds.delete(adId);
  else sentAdLiveIds.clear();
}
