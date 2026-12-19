import { Product } from '../types';
import { storage } from './storage';
import { isProductPublicActive } from './productStatus';
import { PushEventCategory } from '../services/pushNotificationService';

export const RECENT_SEARCHES_KEY = 'marketbd_recent_searches';
export const SEEN_SMART_NOTIF_KEY = 'marketbd_seen_smart_notif_ids';
export const LAST_SMART_NOTIF_AT_KEY = 'marketbd_last_smart_notif_at';

export interface SavedSearchEntry {
  query: string;
  category?: string;
  savedAt: number;
}

export interface SmartNotificationCandidate {
  dedupKey: string;
  productId: string;
  title: string;
  body: string;
  url: string;
  category: PushEventCategory;
  kind: 'search_match' | 'offer';
  matchedQuery?: string;
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSavedSearchEntries(): SavedSearchEntry[] {
  const list = safeReadJson<SavedSearchEntry[]>(RECENT_SEARCHES_KEY, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter(item => item && typeof item.query === 'string' && item.query.trim().length >= 2)
    .slice(0, 15);
}

export function recordUserSearchQuery(rawQuery: string, rawCategory?: string): SavedSearchEntry[] {
  const query = String(rawQuery || '').trim();
  const category = String(rawCategory || '').trim();
  if (query.length < 2) return getSavedSearchEntries();

  const existing = getSavedSearchEntries();
  const lower = query.toLowerCase();
  const next: SavedSearchEntry[] = [
    { query, ...(category ? { category } : {}), savedAt: Date.now() },
    ...existing.filter(item => item.query.trim().toLowerCase() !== lower),
  ].slice(0, 15);

  safeWriteJson(RECENT_SEARCHES_KEY, next);
  return next;
}

export function getSeenSmartNotifIds(): string[] {
  const list = safeReadJson<string[]>(SEEN_SMART_NOTIF_KEY, []);
  return Array.isArray(list) ? list.filter(x => typeof x === 'string') : [];
}

export function markSmartNotifSeen(dedupKey: string): void {
  const current = getSeenSmartNotifIds();
  if (current.includes(dedupKey)) return;
  const next = [dedupKey, ...current].slice(0, 200);
  safeWriteJson(SEEN_SMART_NOTIF_KEY, next);
  safeWriteJson(LAST_SMART_NOTIF_AT_KEY, Date.now());
}

export function isOfferProduct(product: Product): boolean {
  const p = product as any;
  if (Boolean(p.isFeatured || p.isUrgent || p.isTopAd)) return true;
  if (typeof p.discountPercent === 'number' && p.discountPercent > 0) return true;
  if (typeof p.originalPrice === 'number' && typeof product.price === 'number' && p.originalPrice > product.price && product.price > 0) {
    return true;
  }
  const titleText = `${product.title || ''} ${product.description || ''}`.toLowerCase();
  return /(?:offer|discount|ছাড়|ছাড়|অফার|ফ্রি ডেলিভারি|free delivery|urgent|জরুরী)/i.test(titleText);
}

function productMatchesQuery(product: Product, rawQuery: string): boolean {
  const tokens = rawQuery
    .toLowerCase()
    .split(/\s+/)
    .map(t => t.trim())
    .filter(t => t.length >= 2);
  if (tokens.length === 0) return false;

  const haystack = [
    product.title,
    product.description,
    product.category,
    product.subCategory,
    (product as any).brand,
    (product as any).model,
    Array.isArray((product as any).tags) ? (product as any).tags.join(' ') : '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return tokens.every(token => haystack.includes(token));
}

function formatPriceLabel(price: unknown, language: 'bn' | 'en'): string {
  const num = Number(price);
  if (!Number.isFinite(num) || num <= 0) return '';
  return language === 'bn' ? ` — ৳${num.toLocaleString('en-US')}` : ` — ৳${num.toLocaleString('en-US')}`;
}

/**
 * Finds real live marketplace ads matching the user's previous searches or active real offers.
 * Never fabricates placeholder or dummy notifications.
 */
export function findSmartNotificationCandidates(
  products: Product[],
  savedSearches: SavedSearchEntry[],
  seenIds: string[],
  language: 'bn' | 'en' = 'bn'
): SmartNotificationCandidate[] {
  if (!Array.isArray(products) || products.length === 0) return [];
  const seenSet = new Set(seenIds);
  const visibleProducts = products.filter(p => p && p.id && isProductPublicActive(p));
  const candidates: SmartNotificationCandidate[] = [];

  // 1) Highest priority: real ads matching customer's previously searched queries
  for (const entry of savedSearches) {
    for (const product of visibleProducts) {
      const key = `search:${product.id}:${entry.query.toLowerCase()}`;
      if (seenSet.has(key)) continue;
      if (entry.category && product.category && product.category !== entry.category) continue;
      if (!productMatchesQuery(product, entry.query)) continue;

      candidates.push({
        dedupKey: key,
        productId: product.id,
        kind: 'search_match',
        matchedQuery: entry.query,
        category: 'ad_live',
        title:
          language === 'bn'
            ? `🔎 "${entry.query}" — নতুন মিল পাওয়া গেছে`
            : `🔎 New match for "${entry.query}"`,
        body: `${String(product.title || '').slice(0, 90)}${formatPriceLabel(product.price, language)}`,
        url: `/ad/${encodeURIComponent(product.id)}`,
      });
      if (candidates.length >= 3) return candidates;
      break; // one top match per saved search term
    }
  }

  // 2) Secondary priority: real active offer / urgent / featured / discounted ads
  for (const product of visibleProducts) {
    if (!isOfferProduct(product)) continue;
    const key = `offer:${product.id}`;
    if (seenSet.has(key)) continue;

    candidates.push({
      dedupKey: key,
      productId: product.id,
      kind: 'offer',
      category: 'admin_announcement',
      title: language === 'bn' ? '🔥 বিশেষ অফার বিজ্ঞাপন' : '🔥 Featured Offer Ad',
      body: `${String(product.title || '').slice(0, 90)}${formatPriceLabel(product.price, language)}`,
      url: `/ad/${encodeURIComponent(product.id)}`,
    });
    if (candidates.length >= 3) break;
  }

  return candidates;
}
