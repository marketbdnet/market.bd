import { Product } from '../types/index.js';
import { DEFAULT_FALLBACK_IMAGE, isRenderableImageSrc, normalizeImageSrc } from './imageUtils.js';

/**
 * Deterministic cross-runtime FNV-1a + length fingerprint used in both Browser and Node.js
 * to identify scrubbed invalid/spam uploads and prevent cross-ad duplicate reuse.
 */
export function computeImageFingerprint(src: string): string {
  const s = String(src || '').trim();
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${h.toString(16)}:${s.length}`;
}

/**
 * Exact fingerprints of audited mismatched / off-topic user uploads scrubbed from live ads
 * (Facebook UI screenshot, window grill, marble table, terminal code graphic, cartoon puppy, contact banner).
 */
export const BLOCKED_SCRUBBED_IMAGE_SIGNATURES = new Set<string>([
  '5eb02bb2:26035',
  'f733e3a1:49727',
  '32c98ce5:8191',
  '8b9776ff:36671',
  '4259b287:21599',
  '29213f00:11879',
]);

/**
 * Studio files belonging to generic crates or other non-product combos that must NEVER
 * appear automatically as product fallback covers.
 */
export const FORBIDDEN_GENERIC_FALLBACK_PATHS = [
  '/assets/catalog/sub_combo_miscellaneous.jpg',
];

/**
 * Checks whether an image string is a scrubbed/invalid artifact, default placeholder,
 * or forbidden generic crate/category combo injected onto unrelated ads.
 */
export function isScrubbedOrBlockedAdImage(
  src: unknown,
  options: { category?: string; subCategory?: string; adId?: string } = {}
): boolean {
  if (typeof src !== 'string') return true;
  const trimmed = normalizeImageSrc(src);
  if (!trimmed || !isRenderableImageSrc(trimmed)) return true;

  if (trimmed === DEFAULT_FALLBACK_IMAGE) return true;

  const lower = trimmed.toLowerCase();
  const fp = computeImageFingerprint(trimmed);
  if (BLOCKED_SCRUBBED_IMAGE_SIGNATURES.has(fp)) {
    return true;
  }

  // Block plastic crate fallback on anything other than genuine surplus/giveaway misc items
  if (lower.includes('/sub_combo_miscellaneous.jpg')) {
    const sub = String(options.subCategory || '').toLowerCase();
    const id = String(options.adId || '').toLowerCase();
    const isGenuineMisc =
      sub === 'miscellaneous' ||
      id.includes('general_surplus_goods') ||
      id.includes('community_giveaways');
    if (!isGenuineMisc) return true;
  }

  // Block confirmed off-topic Unsplash stock IDs if they leak via stale sync/Firestore layers
  if (
    lower.includes('photo-1530595467537') || // brown bear previously mapped to seeds
    lower.includes('photo-1518709268805') || // medieval castle previously mapped to plastic granules
    lower.includes('photo-1507525428034') || // beach ocean waves previously mapped to residential plot
    lower.includes('photo-1515886657613') || // basketball court tracksuit previously mapped to sharee/abaya
    lower.includes('photo-1567401893414')    // western coat rack previously mapped to abayas/hijabs
  ) {
    return true;
  }

  return false;
}

/**
 * Filters a product image array, removing unrenderable URLs, scrubbed spam uploads,
 * and legacy forced generic combo fallbacks. Never fabricates another category image.
 */
export function sanitizeProductImageArray(
  rawImages: unknown,
  options: { category?: string; subCategory?: string; adId?: string } = {}
): string[] {
  if (!Array.isArray(rawImages)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawImages) {
    if (typeof item !== 'string') continue;
    const normalized = normalizeImageSrc(item);
    if (!normalized) continue;
    if (isScrubbedOrBlockedAdImage(normalized, options)) continue;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

export interface AdImageValidationResult {
  valid: boolean;
  reasonBn?: string;
  reasonEn?: string;
  flaggedIndex?: number;
}

const SCOOTER_KEYWORDS_RE = /\b(scooter|scooty|vespa|moped|dio|ntorq|burgman|fascino|nmax)\b/i;
const MOTORCYCLE_KEYWORDS_RE = /\b(motorcycle|motorbike|r15|mt-15|fz-s|fzs|pulsar|gixxer|apache|cbr|hornet|royal enfield|ktm duke|duke 125|duke 200|ninja|hayabusa|bajaj|yamaha bike|byke)\b/i;
const BICYCLE_KEYWORDS_RE = /\b(bicycle|cycle|mtb|veloce|duranta|phoenix cycle|road bike|mountain bike)\b/i;
const IPHONE_KEYWORDS_RE = /\b(iphone|apple iphone)\b/i;
const SAMSUNG_KEYWORDS_RE = /\b(samsung|galaxy s\d|galaxy a\d|galaxy z|note \d)\b/i;

/**
 * Validates newly submitted or edited advertisement images against:
 * 1) Renderable image format & minimum payload check
 * 2) Blocked spam/crate/placeholder signatures
 * 3) Obvious URL/filename/asset semantic conflicts (e.g., Samsung URL on iPhone ad, Scooty asset on Motorcycle ad, Motorcycle asset on Bicycle ad)
 * 4) Duplicate image reuse across unrelated existing ads by another seller / unrelated category
 */
export function validateAdImagesClient(params: {
  title?: string;
  category?: string;
  subCategory?: string;
  secondLevelCategory?: string;
  brand?: string;
  images: string[];
  existingProducts?: Product[];
  currentAdId?: string;
}): AdImageValidationResult {
  const {
    title = '',
    category = '',
    subCategory = '',
    secondLevelCategory = '',
    brand = '',
    images,
    existingProducts = [],
    currentAdId,
  } = params;
  if (!Array.isArray(images) || images.length === 0) {
    return {
      valid: false,
      reasonBn: '⚠️ বিজ্ঞাপনে পণ্যের অন্তত ১টি সঠিক ছবি আপলোড করা আবশ্যক।',
      reasonEn: '⚠️ Please upload at least 1 valid photo of the product.',
    };
  }

  const keywordText = `${title} ${brand} ${secondLevelCategory}`.toLowerCase();
  const isIphone = IPHONE_KEYWORDS_RE.test(keywordText) || secondLevelCategory === 'apple';
  const isSamsung = (SAMSUNG_KEYWORDS_RE.test(keywordText) || secondLevelCategory === 'samsung') && !isIphone;
  const isBicycle = BICYCLE_KEYWORDS_RE.test(keywordText) || subCategory === 'bicycles';
  const isScooter =
    SCOOTER_KEYWORDS_RE.test(keywordText) ||
    subCategory === 'scooters' ||
    subCategory === 'vespa' ||
    secondLevelCategory === 'scooters' ||
    secondLevelCategory === 'vespa';
  const isMotorcycle =
    !isBicycle &&
    !isScooter &&
    (MOTORCYCLE_KEYWORDS_RE.test(keywordText) || subCategory === 'motorcycles_scooters');

  // Build quick map of other ads' image fingerprints to prevent blind duplicate reuse across unrelated listings
  const existingFpMap = new Map<string, { id: string; category: string; title: string }>();
  for (const prod of existingProducts) {
    if (!prod || prod.id === currentAdId) continue;
    // Allow shared catalog stock references only among canonical prod-live/prod-mbd entries
    if (String(prod.id).startsWith('prod-live-') || String(prod.id).startsWith('prod-mbd-')) continue;
    for (const img of prod.images || []) {
      if (typeof img === 'string' && img.startsWith('data:image/')) {
        existingFpMap.set(computeImageFingerprint(img), {
          id: prod.id,
          category: prod.category || '',
          title: prod.title || '',
        });
      }
    }
  }

  for (let i = 0; i < images.length; i++) {
    const raw = images[i];
    const normalized = normalizeImageSrc(raw);

    if (!isRenderableImageSrc(normalized)) {
      return {
        valid: false,
        flaggedIndex: i,
        reasonBn: `⚠️ ${i + 1} নম্বর ছবিটি সঠিক ফরম্যাটের নয়। অনুগ্রহ করে JPG, PNG বা WebP ছবি দিন।`,
        reasonEn: `⚠️ Photo #${i + 1} is not a valid image format. Please use JPG, PNG, or WebP.`,
      };
    }

    if (
      normalized === DEFAULT_FALLBACK_IMAGE ||
      normalized.includes('sub_combo_miscellaneous.jpg') ||
      normalized.includes('/cat_combo_') ||
      (normalized.includes('/sub_combo_') && normalized !== '/assets/catalog/sub_combo_bicycles.jpg' && normalized !== '/assets/catalog/sub_combo_smartphones.jpg')
    ) {
      return {
        valid: false,
        flaggedIndex: i,
        reasonBn: '⚠️ সাধারণ ক্যাটাগরি বা ডিফল্ট ছবি পণ্যের আসল ছবি হিসেবে ব্যবহার করা যাবে না।',
        reasonEn: '⚠️ Generic category or default placeholder images cannot be uploaded as product photos.',
      };
    }

    const fp = computeImageFingerprint(normalized);
    if (BLOCKED_SCRUBBED_IMAGE_SIGNATURES.has(fp)) {
      return {
        valid: false,
        flaggedIndex: i,
        reasonBn: `⚠️ ${i + 1} নম্বর ছবিটি প্রাসঙ্গিক পণ্যের নয় (স্ক্রিনশট/অপ্রাসঙ্গিক ছবি)। অনুগ্রহ করে আপনার নিজের পণ্যের পরিষ্কার ছবি আপলোড করুন।`,
        reasonEn: `⚠️ Photo #${i + 1} appears irrelevant or invalid. Please upload a real photo of your actual product.`,
      };
    }

    // Check duplicate upload across unrelated ads
    if (normalized.startsWith('data:image/')) {
      const dup = existingFpMap.get(fp);
      if (dup && dup.category && category && dup.category !== category) {
        return {
          valid: false,
          flaggedIndex: i,
          reasonBn: `⚠️ ${i + 1} নম্বর ছবিটি অন্য একটি ভিন্ন ক্যাটাগরির বিজ্ঞাপনে ("${dup.title}") ইতোমধ্যে ব্যবহৃত হয়েছে। অনুগ্রহ করে আসল ছবি দিন।`,
          reasonEn: `⚠️ Photo #${i + 1} is already reused on an unrelated ad ("${dup.title}"). Please upload a unique photo of your item.`,
        };
      }
    }

    const lowerUrl = normalized.toLowerCase();
    // Semantic URL / filename brand & vehicle type conflict checks
    if (
      isIphone &&
      (lowerUrl.includes('samsung') ||
        lowerUrl.includes('sub_combo_smartphones') ||
        lowerUrl.includes('studio_android_modern') ||
        lowerUrl.includes('photo-1598327105666') ||
        lowerUrl.includes('photo-1610945265064'))
    ) {
      return {
        valid: false,
        flaggedIndex: i,
        reasonBn: '⚠️ iPhone বিজ্ঞাপনে Samsung বা অন্য Android ব্র্যান্ডের ছবি ব্যবহার করা যাবে না।',
        reasonEn: '⚠️ Samsung or Android smartphone photos cannot be attached to an iPhone ad.',
      };
    }
    if (
      isSamsung &&
      (lowerUrl.includes('iphone') ||
        lowerUrl.includes('photo-1565849904461') ||
        lowerUrl.includes('photo-1580910051074') ||
        lowerUrl.includes('photo-1585060544812') ||
        lowerUrl.includes('photo-1511707171634'))
    ) {
      return {
        valid: false,
        flaggedIndex: i,
        reasonBn: '⚠️ Samsung বিজ্ঞাপনে iPhone-এর ছবি ব্যবহার করা যাবে না।',
        reasonEn: '⚠️ iPhone photos cannot be attached to a Samsung ad.',
      };
    }
    if (isMotorcycle && (lowerUrl.includes('scooter') || lowerUrl.includes('vespa'))) {
      return {
        valid: false,
        flaggedIndex: i,
        reasonBn: '⚠️ মোটরসাইকেলের বিজ্ঞাপনে স্কুটির ছবি ব্যবহার করা যাবে না।',
        reasonEn: '⚠️ Scooter/Vespa photos cannot be used for a Motorcycle ad.',
      };
    }
    if (isScooter && (lowerUrl.includes('motorbike') || lowerUrl.includes('commuter_bike') || lowerUrl.includes('ducati'))) {
      return {
        valid: false,
        flaggedIndex: i,
        reasonBn: '⚠️ স্কুটি/ভেসপার বিজ্ঞাপনে মোটরসাইকেলের ছবি ব্যবহার করা যাবে না।',
        reasonEn: '⚠️ Motorcycle photos cannot be used for a Scooter/Vespa ad.',
      };
    }
    if (isBicycle && (lowerUrl.includes('motorbike') || lowerUrl.includes('commuter_bike') || lowerUrl.includes('scooter') || lowerUrl.includes('sub_combo_cars'))) {
      return {
        valid: false,
        flaggedIndex: i,
        reasonBn: '⚠️ বাইসাইকেলের বিজ্ঞাপনে মোটরসাইকেল, গাড়ি বা অপ্রাসঙ্গিক ছবি ব্যবহার করা যাবে না।',
        reasonEn: '⚠️ Motorcycle, car, or irrelevant photos cannot be used for a Bicycle ad.',
      };
    }
  }

  return { valid: true };
}
