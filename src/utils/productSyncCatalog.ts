import { Product } from '../types/index.js';
import { isProductPublicActive } from './productStatus.js';
import { KNOWN_JUNK_PRODUCT_IDS } from './knownJunkProductIds.js';
import { sanitizeProductImageArray } from './adImageValidation.js';
import { sanitizeProductSellerForPublic } from './sellerSanitizer.js';

export interface MergeCatalogParams {
  canonicalProducts?: Product[];
  supplementalProducts?: Product[];
  apiProducts?: Product[];
  firestoreProducts?: Product[];
  syncProducts?: Product[];
  localCustomProducts?: Product[];
  deletedIds?: Iterable<string>;
  junkIds?: Iterable<string>;
}

function getPostedTimestamp(p: Partial<Product>): number {
  const raw = p.postedAt || p.createdAt || p.updatedAt || '';
  const ts = Date.parse(String(raw));
  return Number.isFinite(ts) ? ts : 0;
}

function isValidCandidate(
  p: Partial<Product> | null | undefined,
  deletedSet: Set<string>,
  junkSet: Set<string>
): p is Product {
  if (!p || typeof p !== 'object') return false;
  const id = String(p.id || '').trim();
  const title = String(p.title || '').trim();
  if (!id || !title) return false;
  if (deletedSet.has(id) || junkSet.has(id)) return false;
  if ((p as any).isDeleted === true) return false;
  if (String(p.status || '').toLowerCase().trim() === 'deleted') return false;
  return true;
}

/**
 * Deterministic union merge across Canonical Catalog, Supplemental Preserved User Ads,
 * Server API, Firestore Realtime Listener, Sync State, and Local Optimistic/Custom Ads.
 * Guarantees unique IDs (zero duplicates) and zero unintended ad drops across Web & Android.
 */
export function mergeAndDeduplicateProducts(params: MergeCatalogParams): Product[] {
  const deletedSet = new Set<string>();
  if (params.deletedIds) {
    for (const id of params.deletedIds) {
      if (typeof id === 'string' && id.trim()) deletedSet.add(id.trim());
    }
  }

  const junkSet = new Set<string>(params.junkIds || KNOWN_JUNK_PRODUCT_IDS);
  const canonicalIdSet = new Set<string>([
    ...(Array.isArray(params.canonicalProducts) ? params.canonicalProducts.map(p => String(p?.id || '').trim()) : []),
    ...(Array.isArray(params.supplementalProducts) ? params.supplementalProducts.map(p => String(p?.id || '').trim()) : []),
  ].filter(Boolean));
  const byId = new Map<string, Product>();

  const hasCustomUploadedImage = (imgs: string[]): boolean =>
    imgs.some(img => img.startsWith('data:image') || img.startsWith('/uploads/'));

  const isLegacyForcedFallback = (img: string): boolean => {
    const lower = img.toLowerCase();
    return (
      lower.includes('/cat_combo_') ||
      lower.includes('/sub_combo_miscellaneous.jpg') ||
      lower.includes('/sub_combo_smartphones.jpg') ||
      lower.includes('/sub_combo_motorcycles_scooters.jpg') ||
      lower.includes('/sub_combo_cars.jpg') ||
      lower.includes('flagship_iphone17_pro_max_1796574598409.jpg')
    );
  };

  const applyLayer = (list: Product[] | undefined, preserveBaseDefaults: boolean) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      if (!isValidCandidate(raw, deletedSet, junkSet)) continue;
      const id = String(raw.id).trim();
      const existing = byId.get(id);
      const rawSanitizedImages = sanitizeProductImageArray(raw.images, {
        category: raw.category,
        subCategory: raw.subCategory,
        adId: id,
      });

      if (preserveBaseDefaults) {
        const normalized: Product = sanitizeProductSellerForPublic({
          ...raw,
          id,
          images: rawSanitizedImages,
          status: raw.status || 'active',
          isApproved: raw.isApproved ?? true,
          isActive: raw.isActive ?? true,
          moderationStatus: raw.moderationStatus || 'approved',
        });
        byId.set(id, existing ? sanitizeProductSellerForPublic({ ...existing, ...normalized }) : normalized);
      } else if (existing) {
        const rawCleanedNoLegacyFallback = rawSanitizedImages.filter(img => !isLegacyForcedFallback(img));
        const rawHasValidImages = rawCleanedNoLegacyFallback.length > 0;
        const keepCanonicalImages =
          canonicalIdSet.has(id) &&
          !hasCustomUploadedImage(rawCleanedNoLegacyFallback);

        // If a canonical/supplemental user ad explicitly scrubbed its invalid photos (images: []),
        // never re-attach stale scrubbed base64/fallback images from older sync layers.
        const resolvedImages = keepCanonicalImages
          ? (Array.isArray(existing.images) ? existing.images : [])
          : rawHasValidImages
          ? rawCleanedNoLegacyFallback
          : (Array.isArray(existing.images) ? existing.images : []);

        byId.set(
          id,
          sanitizeProductSellerForPublic({
            ...existing,
            ...raw,
            id,
            images: resolvedImages,
            views: Math.max(Number(existing.views || 0), Number(raw.views || 0)),
            commentsCount:
              typeof raw.commentsCount === 'number'
                ? raw.commentsCount
                : typeof existing.commentsCount === 'number'
                ? existing.commentsCount
                : 0,
          })
        );
      } else {
        byId.set(id, sanitizeProductSellerForPublic({ ...raw, id, images: rawSanitizedImages }));
      }
    }
  };

  // Precedence order: base canonical (416) -> preserved supplemental user ads (23) -> API -> sync -> Firestore -> local edits
  applyLayer(params.canonicalProducts, true);
  applyLayer(params.supplementalProducts, true);
  applyLayer(params.apiProducts, false);
  applyLayer(params.syncProducts, false);
  applyLayer(params.firestoreProducts, false);
  applyLayer(params.localCustomProducts, false);

  return Array.from(byId.values()).sort((a, b) => {
    const diff = getPostedTimestamp(b) - getPostedTimestamp(a);
    if (diff !== 0) return diff;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * Canonical public active filter used uniformly across Web, Android, and REST APIs.
 */
export function filterPublicActiveProducts(list: Product[]): Product[] {
  const seen = new Set<string>();
  const result: Product[] = [];
  for (const p of list) {
    if (!p || !p.id || seen.has(p.id)) continue;
    if (!isProductPublicActive(p)) continue;
    seen.add(p.id);
    result.push(p);
  }
  return result;
}
