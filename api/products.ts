import type { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyAdminRequest } from './admin-auth.js';
import { fetchWithTimeout, safeParseJsonBody } from './_lib/http.js';
import { INITIAL_PRODUCTS } from '../src/data/mockProducts.js';
import { LIVE_SYNCED_ADS } from '../src/data/liveSyncedAds.js';
import { mergeAndDeduplicateProducts, filterPublicActiveProducts } from '../src/utils/productSyncCatalog.js';
import { sanitizeProductSellerForPublic } from '../src/utils/sellerSanitizer.js';

const FIRESTORE_BASE_URL =
  'https://firestore.googleapis.com/v1/projects/marketbdnet/databases/ai-studio-marketbd-e9d78a50-31b3-4710-aacd-29787fa11707/documents';
const FIRESTORE_PRODUCTS_URL = `${FIRESTORE_BASE_URL}/products?pageSize=300`;
const FIRESTORE_DELETED_PRODUCTS_URL = `${FIRESTORE_BASE_URL}/settings/deleted_products`;

const ALLOWED_ORIGINS = new Set([
  'https://marketbd.net',
  'https://www.marketbd.net',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

export function applySafeCors(req: any, res: any, methods: string) {
  const origin = String(req?.headers?.origin || '').trim();
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-id, x-user-email, x-user-phone');
}

function normPhone(p?: string): string {
  const d = String(p || '').replace(/\D/g, '');
  return d ? d.replace(/^880?/, '').replace(/^0+/, '') : '';
}

export function extractCaller(req: any) {
  const rawId = String(req?.headers?.['x-user-id'] || '').trim();
  const userId = rawId && rawId !== 'user-me' && rawId !== 'guest' && rawId !== 'anonymous' ? rawId : '';
  const email = String(req?.headers?.['x-user-email'] || '').trim().toLowerCase();
  const phone = normPhone(String(req?.headers?.['x-user-phone'] || ''));
  return { userId, email, phone };
}

export function isProductOwner(product: any, caller: { userId: string; email: string; phone: string }): boolean {
  if (!product) return false;
  if (caller.userId) {
    const sId = String(product.seller?.id || '').trim();
    const topId = String(product.sellerId || '').trim();
    if ((sId && sId !== 'user-me' && sId === caller.userId) || (topId && topId !== 'user-me' && topId === caller.userId)) {
      return true;
    }
  }
  if (caller.email && product.seller?.email && String(product.seller.email).trim().toLowerCase() === caller.email) {
    return true;
  }
  if (caller.phone.length >= 10 && product.seller?.phone && normPhone(product.seller.phone) === caller.phone) {
    return true;
  }
  return false;
}

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) return (val.arrayValue?.values || []).map(decodeFirestoreValue);
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const k of Object.keys(fields)) out[k] = decodeFirestoreValue(fields[k]);
    return out;
  }
  return val;
}

const CACHE_TTL_MS = 45_000;
let cachedProductsList: any[] = [];
let cachedDeletedIds = new Set<string>();
let lastFetchAtMs = 0;

export function getCachedDeletedIds(): string[] {
  return Array.from(cachedDeletedIds);
}

export function markProductDeletedInCache(productId: string) {
  if (!productId) return;
  cachedDeletedIds.add(productId);
  cachedProductsList = cachedProductsList.filter(p => p && p.id !== productId);
}

import fs from 'fs';
import os from 'os';
import path from 'path';

const TMP_AD_COMMENTS_FILE = path.join(os.tmpdir(), '.marketbd_ad_comments_v1.json');
let cachedAdComments: any[] = [];

export function loadAdCommentsStore(): any[] {
  if (cachedAdComments.length > 0) return cachedAdComments;
  try {
    if (fs.existsSync(TMP_AD_COMMENTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TMP_AD_COMMENTS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) {
        cachedAdComments = parsed;
        return cachedAdComments;
      }
    }
  } catch {
    // ignore corrupt tmp cache
  }
  return cachedAdComments;
}

export function saveAdCommentsStore(list: any[]): void {
  cachedAdComments = list;
  try {
    fs.writeFileSync(TMP_AD_COMMENTS_FILE, JSON.stringify(list), 'utf-8');
  } catch {
    // ignore read-only fs errors
  }
}

export function upsertProductInCache(product: any) {
  if (!product || !product.id) return;
  cachedDeletedIds.delete(product.id);
  const idx = cachedProductsList.findIndex(p => p && p.id === product.id);
  if (idx >= 0) {
    cachedProductsList[idx] = { ...cachedProductsList[idx], ...product };
  } else {
    cachedProductsList = [product, ...cachedProductsList];
  }
}

export async function fetchFirestoreProducts(): Promise<any[]> {
  const now = Date.now();
  const buildMerged = (firestoreDocs: any[]) =>
    mergeAndDeduplicateProducts({
      canonicalProducts: INITIAL_PRODUCTS,
      supplementalProducts: LIVE_SYNCED_ADS,
      firestoreProducts: firestoreDocs,
      apiProducts: cachedProductsList,
      deletedIds: cachedDeletedIds,
    });

  if (lastFetchAtMs > 0 && now - lastFetchAtMs < CACHE_TTL_MS && cachedProductsList.length > 0) {
    return buildMerged([]);
  }
  try {
    const delRes = await fetchWithTimeout(FIRESTORE_DELETED_PRODUCTS_URL, {}, 2500).catch(() => null);
    if (delRes && delRes.ok) {
      const delJson: any = await delRes.json();
      const ids = decodeFirestoreValue(delJson?.fields?.ids || delJson?.fields?.value?.mapValue?.fields?.ids);
      if (Array.isArray(ids)) {
        ids.forEach((id: any) => {
          if (typeof id === 'string' && id.trim()) cachedDeletedIds.add(id.trim());
        });
      }
    }

    const docs: any[] = [];
    let nextPageToken: string | undefined;
    for (let page = 0; page < 10; page++) {
      const pageUrl = nextPageToken
        ? `${FIRESTORE_PRODUCTS_URL}&pageToken=${encodeURIComponent(nextPageToken)}`
        : FIRESTORE_PRODUCTS_URL;
      const prodRes = await fetchWithTimeout(pageUrl, {}, 3500).catch(() => null);
      if (!prodRes || !prodRes.ok) break;
      const json: any = await prodRes.json();
      if (Array.isArray(json?.documents)) {
        docs.push(...json.documents);
      }
      if (!json?.nextPageToken) break;
      nextPageToken = String(json.nextPageToken);
    }

    const parsed = docs
      .map((d: any) => {
        const id = String(d?.name || '').split('/').pop() || '';
        const fields = d?.fields || {};
        const obj: Record<string, any> = { id };
        for (const k of Object.keys(fields)) obj[k] = decodeFirestoreValue(fields[k]);
        return obj;
      })
      .filter((p: any) => p && p.id && p.title && String(p.title).trim() !== '')
      .filter((p: any) => !cachedDeletedIds.has(p.id) && p.isDeleted !== true && String(p.status || '').toLowerCase() !== 'deleted')
      .map((p: any) => ({
        ...p,
        status: p.status || 'active',
        isApproved: p.isApproved !== false,
        isActive: p.isActive !== false,
      }));

    const merged = buildMerged(parsed);
    cachedProductsList = merged;
    lastFetchAtMs = now;
    return merged;
  } catch {
    return buildMerged([]);
  }
}

export function sanitizeProductForPublic(product: any, caller: { userId: string; email: string; phone: string }, isAdmin: boolean) {
  if (!product) return product;
  const { comments: _strippedComments, approvedBy: rawApprovedBy, ...restProduct } = product;
  const sellerCleaned = sanitizeProductSellerForPublic(restProduct);
  const enrichedProduct = {
    ...sellerCleaned,
    ...(isAdmin && rawApprovedBy ? { approvedBy: rawApprovedBy } : {}),
    views: typeof sellerCleaned.views === 'number' && Number.isFinite(sellerCleaned.views) ? sellerCleaned.views : 0,
    commentsCount: typeof sellerCleaned.commentsCount === 'number' && Number.isFinite(sellerCleaned.commentsCount) ? sellerCleaned.commentsCount : 0,
  };

  const isOwner = isProductOwner(enrichedProduct, caller);
  const isPhoneVisible = enrichedProduct.showPhoneNumber === true || enrichedProduct.seller?.hidePhone === false || enrichedProduct.seller?.showPhoneNumber === true;

  if (isAdmin || isOwner || isPhoneVisible) {
    return enrichedProduct;
  }

  const rawPhone = enrichedProduct.seller?.phone || '';
  const masked = rawPhone.length >= 7 
    ? `${rawPhone.substring(0, 3)}*****${rawPhone.slice(-3)}`
    : '017*****000';

  return {
    ...enrichedProduct,
    seller: {
      ...enrichedProduct.seller,
      phone: masked,
      hidePhone: true,
      showPhoneNumber: false
    }
  };
}

const vercelMediaCache = new Map<string, { mime: string; buffer: Buffer; etag: string }>();

function shortMediaHashVercel(input: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(input.length / 64));
  for (let i = 0; i < input.length; i += step) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(36)}${input.length.toString(36)}`;
}

function decodeDataImageVercel(dataUri: string): { mime: string; buffer: Buffer; etag: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,(.+)$/i.exec(dataUri.trim());
  if (!match) return null;
  try {
    const mime = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length) return null;
    return { mime, buffer, etag: shortMediaHashVercel(dataUri) };
  } catch {
    return null;
  }
}

function offloadVercelProductImages(product: any) {
  if (!product || !product.id) return product;
  const pid = String(product.id);
  const encodeUrl = (idx: number, raw: string) => {
    const key = `${pid}::${idx}`;
    const etag = shortMediaHashVercel(raw);
    const existing = vercelMediaCache.get(key);
    if (!existing || existing.etag !== etag) {
      const decoded = decodeDataImageVercel(raw);
      if (!decoded) return raw;
      vercelMediaCache.set(key, decoded);
    }
    return `/api/products?mediaId=${encodeURIComponent(pid)}&mediaIdx=${idx}&v=${etag}`;
  };

  let changed = false;
  const nextImages = Array.isArray(product.images)
    ? product.images.map((img: unknown, idx: number) => {
        if (typeof img === 'string' && img.startsWith('data:image/')) {
          changed = true;
          return encodeUrl(idx, img);
        }
        return img;
      })
    : product.images;

  let nextImage = product.image;
  if (typeof nextImage === 'string' && nextImage.startsWith('data:image/')) {
    changed = true;
    nextImage = encodeUrl(99, nextImage);
  }

  let nextThumb = product.thumbnail;
  if (typeof nextThumb === 'string' && nextThumb.startsWith('data:image/')) {
    changed = true;
    nextThumb = encodeUrl(98, nextThumb);
  }

  if (!changed) return product;
  return {
    ...product,
    images: nextImages,
    ...(nextImage !== undefined ? { image: nextImage } : {}),
    ...(nextThumb !== undefined ? { thumbnail: nextThumb } : {}),
  };
}

export default async function handler(req: VercelRequest | any, res: VercelResponse | any) {
  applySafeCors(req, res, 'GET, HEAD, POST, DELETE, OPTIONS');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const isAdmin = verifyAdminRequest(req);
    const caller = extractCaller(req);

    const reqPath = String(req?.url || '').split('?')[0].toLowerCase();
    const routeHint = String(
      Array.isArray(req?.query?.__route) ? req.query.__route[0] : (req?.query?.__route || '')
    ).toLowerCase();

    if (routeHint === 'ad-comments' || reqPath.startsWith('/api/ad-comments')) {
      if (!isAdmin) {
        return res.status(403).json({ success: false, message: 'Forbidden: Only Admin can manage customer comments.' });
      }
      if (req.method === 'GET') {
        const productId = typeof req.query?.productId === 'string' ? req.query.productId.trim() : '';
        const allComments = loadAdCommentsStore();
        const filtered = productId ? allComments.filter(c => c && c.productId === productId) : allComments;
        return res.status(200).json({ success: true, count: filtered.length, data: filtered });
      }
      if (req.method === 'DELETE') {
        const rawCmtId = Array.isArray(req.query?.commentId) ? req.query.commentId[0] : req.query?.commentId;
        const urlCmtId = reqPath.replace(/^\/+api\/ad-comments\/?/, '').replace(/\/+$/, '');
        const commentId = decodeURIComponent(String(rawCmtId || urlCmtId || '')).trim();
        const list = loadAdCommentsStore();
        const targetComment = list.find(c => c && c.id === commentId);
        if (!targetComment) {
          return res.status(404).json({ success: false, message: 'Comment not found' });
        }
        const remaining = list.filter(c => c && c.id !== commentId);
        saveAdCommentsStore(remaining);
        const remainingCount = remaining.filter(c => c && c.productId === targetComment.productId).length;
        return res.status(200).json({
          success: true,
          commentId,
          productId: targetComment.productId,
          commentsCount: remainingCount,
        });
      }
      return res.status(405).json({ success: false, message: 'Method not allowed' });
    }

    const canonicalValid = await fetchFirestoreProducts();

    if (req.method === 'GET' || req.method === 'HEAD') {
      const { category, sellerId, status, query, id, mediaId, mediaIdx, compact } = req.query || {};

      if (mediaId && typeof mediaId === 'string') {
        const idx = Number(mediaIdx ?? 0);
        const key = `${mediaId}::${idx}`;
        let cached = vercelMediaCache.get(key);
        if (!cached) {
          const found = canonicalValid.find(p => p && (p.id === mediaId || p.slug === mediaId));
          if (found) {
            offloadVercelProductImages(found);
            cached = vercelMediaCache.get(key);
          }
        }
        if (!cached) {
          return res.status(404).json({ success: false, message: 'Media not found' });
        }
        if (req.headers?.['if-none-match'] === cached.etag) {
          return res.status(304).end();
        }
        res.setHeader('Content-Type', cached.mime);
        res.setHeader('Content-Length', String(cached.buffer.length));
        res.setHeader('ETag', cached.etag);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        if (req.method === 'HEAD') {
          return res.status(200).end();
        }
        return res.status(200).send(cached.buffer);
      }

      if (req.method === 'HEAD') {
        return res.status(200).end();
      }

      let productList = [...canonicalValid];

      if (id && typeof id === 'string') {
        const found = productList.find(p => p.id === id || p.slug === id);
        if (found) {
          const st = String(found.status || '').toLowerCase();
          if (!isAdmin && !isProductOwner(found, caller) && (st === 'pending' || st === 'rejected' || st === 'under_review' || st === 'in_review')) {
            return res.status(404).json({ success: false, message: 'Product not found' });
          }
          return res.status(200).json({ success: true, data: offloadVercelProductImages(sanitizeProductForPublic(found, caller, isAdmin)) });
        } else {
          return res.status(404).json({ success: false, message: 'Product not found' });
        }
      }

      if (category && typeof category === 'string') {
        productList = productList.filter(p => p.category === category);
      }
      if (sellerId && typeof sellerId === 'string') {
        productList = productList.filter(p => p.seller?.id === sellerId || p.sellerId === sellerId);
      }

      if (!isAdmin) {
        productList = productList.filter(p => {
          const rawStatus = String(p.status || '').toLowerCase();
          const rawMod = String(p.moderationStatus || '').toLowerCase();
          const isUnlisted =
            rawStatus === 'pending' ||
            rawStatus === 'under_review' ||
            rawStatus === 'in_review' ||
            rawStatus === 'rejected' ||
            rawMod === 'pending' ||
            rawMod === 'rejected';
          if (isUnlisted) {
            return isProductOwner(p, caller);
          }
          return true;
        });
      }

      if (status && typeof status === 'string') {
        if (status === 'active' || status === 'approved') {
          productList = filterPublicActiveProducts(productList);
        } else if (status === 'pending') {
          productList = productList.filter(p => p.status === 'pending' || p.status === 'under_review' || p.status === 'in_review');
        } else if (status !== 'all') {
          productList = productList.filter(p => p.status === status);
        }
      } else if (!isAdmin && !sellerId) {
        productList = filterPublicActiveProducts(productList);
      }
      if (query && typeof query === 'string') {
        const q = query.toLowerCase();
        productList = productList.filter(p => 
          (p.title && p.title.toLowerCase().includes(q)) || 
          (p.description && p.description.toLowerCase().includes(q)) ||
          (p.titleBn && p.titleBn.includes(q))
        );
      }

      const sanitizedList = productList.map(p => offloadVercelProductImages(sanitizeProductForPublic(p, caller, isAdmin)));
      const isCompact = compact === '1' || compact === 'true';

      if (isCompact) {
        return res.status(200).json({
          success: true,
          count: sanitizedList.length,
          data: sanitizedList,
          deletedIds: getCachedDeletedIds(),
          updatedAt: new Date().toISOString()
        });
      }

      return res.status(200).json({
        success: true,
        count: sanitizedList.length,
        data: sanitizedList,
        products: sanitizedList,
        deletedIds: getCachedDeletedIds(),
        updatedAt: new Date().toISOString()
      });
    }

    if (req.method === 'POST') {
      if (!isAdmin && !caller.userId) {
        return res.status(401).json({ success: false, message: 'Authentication required to post an ad.' });
      }
      const newAd = safeParseJsonBody(req);
      if (!newAd || !newAd.title) {
        return res.status(400).json({ success: false, message: 'Title is required for product' });
      }
      if (!newAd.id) {
        newAd.id = 'prod-' + Date.now();
      }
      if (!isAdmin) {
        newAd.status = 'pending';
        newAd.isApproved = false;
        newAd.isActive = false;
        newAd.sellerId = caller.userId;
        newAd.seller = { ...(newAd.seller || {}), id: caller.userId };
      }
      const sanitizedAd = sanitizeProductSellerForPublic(newAd);
      upsertProductInCache(sanitizedAd);
      return res.status(201).json({
        success: true,
        message: 'Product received and queued for persistence',
        data: sanitizedAd
      });
    }

    return res.status(405).json({ success: false, message: `Method ${req.method} Not Allowed` });
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || 'Server error' });
  }
}
