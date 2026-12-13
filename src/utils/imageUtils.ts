import { Product } from '../types/index.js';

export const DEFAULT_FALLBACK_IMAGE = '/assets/catalog/default_product_placeholder.svg';

const INVALID_IMAGE_TOKENS = new Set([
  'null',
  'undefined',
  'nan',
  '[object object]',
  'about:blank',
  'false',
  'true',
  'none',
  'n/a',
]);

const VIDEO_EXTENSION_RE = /\.(mp4|webm|mov|avi|mkv|m4v|m3u8|3gp)(?:[?#].*)?$/i;

/**
 * Normalizes minor formatting issues on image URLs (trimming, leading slash on assets/uploads).
 */
export const normalizeImageSrc = (src: string): string => {
  const trimmed = String(src || '').trim();
  if (!trimmed) return '';
  if (/^(assets|uploads)\//i.test(trimmed)) {
    return `/${trimmed}`;
  }
  return trimmed;
};

/**
 * Checks whether a candidate image string is a valid, renderable photo URL or data URI
 * (rejecting empty values, ephemeral blob URLs, video streams/files, and malformed strings).
 */
export const isRenderableImageSrc = (src: unknown): src is string => {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (!trimmed) return false;

  const lower = trimmed.toLowerCase();
  if (INVALID_IMAGE_TOKENS.has(lower)) return false;
  if (lower.startsWith('blob:') || lower.startsWith('data:video/') || lower.startsWith('data:audio/')) {
    return false;
  }

  if (lower.startsWith('data:')) {
    if (!lower.startsWith('data:image/')) return false;
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return false;
    const payload = trimmed.slice(commaIdx + 1).trim();
    if (lower.startsWith('data:image/svg+xml')) {
      return payload.length >= 12;
    }
    return payload.length >= 24;
  }

  if (VIDEO_EXTENSION_RE.test(lower)) {
    return false;
  }

  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    trimmed.startsWith('/') ||
    /^(assets|uploads)\//i.test(trimmed)
  );
};

/**
 * Optimizes image URLs (especially Unsplash images) for fast loading
 * by injecting low bandwidth parameters (WebP format, compressed quality, exact width).
 */
export const getOptimizedImageUrl = (url: string, width: number = 380): string => {
  const normalized = normalizeImageSrc(url);
  if (!isRenderableImageSrc(normalized)) return DEFAULT_FALLBACK_IMAGE;

  // If already a base64 data URI, return as-is
  if (normalized.startsWith('data:image')) {
    return normalized;
  }

  // Check if Unsplash URL - serve ultra-fast compressed WebP
  if (normalized.includes('images.unsplash.com')) {
    try {
      const baseUrl = normalized.split('?')[0];
      const quality = width >= 800 ? 78 : 65;
      return `${baseUrl}?auto=format&fit=crop&w=${width}&q=${quality}`;
    } catch {
      return normalized;
    }
  }

  return normalized;
};

/**
 * Preserves any explicit width already applied on an Unsplash URL unless an override is provided.
 */
export const ensureOptimizedImageUrl = (url: string, fallbackWidth: number = 380): string => {
  const normalized = normalizeImageSrc(url);
  if (!isRenderableImageSrc(normalized)) return DEFAULT_FALLBACK_IMAGE;
  if (normalized.includes('images.unsplash.com') && /[?&]w=\d+/i.test(normalized)) {
    return normalized;
  }
  return getOptimizedImageUrl(normalized, fallbackWidth);
};

/**
 * Extracts validated, deduplicated product image sources in priority order.
 */
export const getRenderableProductImages = (
  product: Partial<Product> & { image?: string; thumbnail?: string } | null | undefined
): string[] => {
  if (!product) return [];
  const rawList: unknown[] = [
    ...(Array.isArray(product.images) ? product.images : []),
    product.image,
    product.thumbnail,
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const candidate of rawList) {
    if (!isRenderableImageSrc(candidate)) continue;
    const normalized = normalizeImageSrc(candidate);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
};

/**
 * Builds an ordered list of thumbnail candidates: all valid product images first
 * (so if images[0] fails at runtime, thumbnails automatically fall back to images[1..]),
 * followed by category/subcategory fallbacks and the guaranteed default catalog image.
 */
export const getProductThumbnailCandidates = (
  product: (Partial<Product> & { image?: string; thumbnail?: string }) | null | undefined,
  dynamicFallbacks: string[] = []
): string[] => {
  const realImages = getRenderableProductImages(product);
  const rawFallbacks: unknown[] = [...dynamicFallbacks, DEFAULT_FALLBACK_IMAGE];
  const seen = new Set<string>(realImages);
  const out = [...realImages];

  for (const fb of rawFallbacks) {
    if (!isRenderableImageSrc(fb)) continue;
    const normalized = normalizeImageSrc(fb);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }

  if (out.length === 0) {
    out.push(DEFAULT_FALLBACK_IMAGE);
  }
  return out;
};

export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxDataUrlLength?: number;
}

/**
 * Computes proportional target width and height within max bounds without upscaling.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxWidth: number = 1200,
  maxHeight: number = 600
): { width: number; height: number } {
  if (!width || !height || width <= 0 || height <= 0) {
    return { width: maxWidth, height: maxHeight };
  }
  const ratio = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const s = String(dataUrl || '');
  const commaIdx = s.indexOf(',');
  if (commaIdx === -1) return s.length;
  const b64Len = s.length - (commaIdx + 1);
  return Math.floor((b64Len * 3) / 4);
}

/**
 * Compresses an uploaded image File via HTML Canvas (WebP with JPEG fallback)
 * so banner data URLs stay fast and well below Firestore's 1MB document limit.
 */
export function compressImageFileToDataUrl(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  const maxWidth = options.maxWidth ?? 1200;
  const maxHeight = options.maxHeight ?? 600;
  const maxDataUrlLength = options.maxDataUrlLength ?? 240_000;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবিটি পড়া যায়নি।'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) {
        reject(new Error('খালি ইমেজ ফাইল।'));
        return;
      }

      if (rawDataUrl.startsWith('data:image/svg+xml') && rawDataUrl.length <= maxDataUrlLength) {
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => {
        if (rawDataUrl.length <= maxDataUrlLength) {
          resolve(rawDataUrl);
        } else {
          reject(new Error('এই ইমেজ ফরম্যাটটি ব্রাউজারে অপ্টিমাইজ করা যায়নি। অনুগ্রহ করে JPG/PNG/WebP ব্যবহার করুন।'));
        }
      };
      img.onload = () => {
        try {
          const tryEncode = (targetW: number, targetH: number, quality: number, mime: 'image/webp' | 'image/jpeg'): string => {
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) return '';
            if (mime === 'image/jpeg') {
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(0, 0, targetW, targetH);
            }
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const encoded = canvas.toDataURL(mime, quality);
            return encoded.startsWith(`data:${mime}`) ? encoded : '';
          };

          const baseDims = computeScaledDimensions(
            img.naturalWidth || img.width,
            img.naturalHeight || img.height,
            maxWidth,
            maxHeight
          );

          const scaleFactors = [1, 0.78, 0.6];
          const qualities = [0.84, 0.72, 0.58, 0.44];
          let bestResult = '';

          for (const scale of scaleFactors) {
            const w = Math.max(120, Math.round(baseDims.width * scale));
            const h = Math.max(60, Math.round(baseDims.height * scale));
            for (const q of qualities) {
              const webp = tryEncode(w, h, q, 'image/webp');
              const candidate = webp || tryEncode(w, h, q, 'image/jpeg');
              if (candidate) {
                if (!bestResult || candidate.length < bestResult.length) {
                  bestResult = candidate;
                }
                if (candidate.length <= maxDataUrlLength) {
                  resolve(candidate);
                  return;
                }
              }
            }
          }

          if (bestResult && bestResult.length <= 750_000) {
            resolve(bestResult);
            return;
          }
          if (rawDataUrl.length <= 750_000) {
            resolve(rawDataUrl);
            return;
          }
          reject(new Error('ছবিটি অনেক বড়। অনুগ্রহ করে ছোট সাইজের JPG/PNG/WebP ছবি আপলোড করুন।'));
        } catch {
          if (rawDataUrl.length <= 750_000) {
            resolve(rawDataUrl);
          } else {
            reject(new Error('ছবিটি কমপ্রেস করা যায়নি।'));
          }
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

