import { fetchWithTimeout } from './http.js';
import { sanitizeDocId } from './notifyEngine.js';

export type SupportTier = 'simple' | 'complex' | 'critical';
export type SupportTicketStatus =
  | 'auto_replied'
  | 'pending_admin_approval'
  | 'admin_approved'
  | 'escalated_human'
  | 'resolved';

export interface HelpSupportMessage {
  id: string;
  senderRole: 'customer' | 'ai' | 'admin' | 'human_desk' | 'system';
  senderName: string;
  text: string;
  timestamp: string;
  isDraft?: boolean;
}

export interface HelpSupportTicket {
  id: string;
  userId?: string;
  userName: string;
  userPhone?: string;
  userEmail?: string;
  question: string;
  tier: SupportTier;
  status: SupportTicketStatus;
  aiDraftReply?: string;
  finalReply?: string;
  assignedAgent?: string;
  messages: HelpSupportMessage[];
  createdAt: string;
  updatedAt: string;
}

const FIRESTORE_BASE_URL =
  'https://firestore.googleapis.com/v1/projects/quantum-heading-1mbw7/databases/ai-studio-marketbd-58cc526e-10d5-498a-b77b-be2f1e9c76d1/documents';

const ticketStore = new Map<string, HelpSupportTicket>();

function toFirestoreField(val: any): Record<string, any> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreField(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreField(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeFirestoreField(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) return (val.arrayValue?.values || []).map(decodeFirestoreField);
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreField(v);
    }
    return out;
  }
  return val;
}

export async function saveSupportTicket(ticket: HelpSupportTicket): Promise<HelpSupportTicket> {
  const safeId = sanitizeDocId(ticket.id);
  const normalized: HelpSupportTicket = {
    ...ticket,
    id: safeId,
    updatedAt: new Date().toISOString(),
  };
  ticketStore.set(safeId, normalized);

  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(normalized)) {
    if (v !== undefined) fields[k] = toFirestoreField(v);
  }

  await fetchWithTimeout(
    `${FIRESTORE_BASE_URL}/help_support_tickets/${encodeURIComponent(safeId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    },
    2500
  ).catch(() => null);

  return normalized;
}

export async function getSupportTicketById(id: string): Promise<HelpSupportTicket | null> {
  const safeId = sanitizeDocId(id);
  const cached = ticketStore.get(safeId);
  if (cached) return cached;

  try {
    const r = await fetchWithTimeout(
      `${FIRESTORE_BASE_URL}/help_support_tickets/${encodeURIComponent(safeId)}`,
      { headers: { Accept: 'application/json' } },
      2500
    );
    if (!r.ok) return null;
    const j: any = await r.json();
    const fields = j?.fields;
    if (!fields) return null;
    const parsed: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      parsed[k] = decodeFirestoreField(v);
    }
    if (parsed.id) {
      const ticket = parsed as HelpSupportTicket;
      ticketStore.set(safeId, ticket);
      return ticket;
    }
  } catch {
    // Non-fatal
  }
  return null;
}

export async function listSupportTickets(filter?: { userId?: string; limit?: number }): Promise<HelpSupportTicket[]> {
  const merged = new Map<string, HelpSupportTicket>();
  for (const t of ticketStore.values()) {
    merged.set(t.id, t);
  }

  try {
    const r = await fetchWithTimeout(
      `${FIRESTORE_BASE_URL}/help_support_tickets?pageSize=80`,
      { headers: { Accept: 'application/json' } },
      2500
    );
    if (r.ok) {
      const j: any = await r.json();
      const docs = Array.isArray(j?.documents) ? j.documents : [];
      for (const d of docs) {
        const fields = d?.fields;
        if (!fields) continue;
        const parsed: Record<string, any> = {};
        for (const [k, v] of Object.entries(fields)) {
          parsed[k] = decodeFirestoreField(v);
        }
        if (parsed.id && !merged.has(String(parsed.id))) {
          merged.set(String(parsed.id), parsed as HelpSupportTicket);
        }
      }
    }
  } catch {
    // Fallback cleanly to memory store
  }

  let list = Array.from(merged.values());
  if (filter?.userId) {
    list = list.filter((t) => t.userId === filter.userId);
  }
  list.sort((a, b) => (Date.parse(b.updatedAt || b.createdAt || '') || 0) - (Date.parse(a.updatedAt || a.createdAt || '') || 0));
  return list.slice(0, filter?.limit || 80);
}
