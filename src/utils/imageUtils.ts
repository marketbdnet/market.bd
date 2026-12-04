/**
 * Optimizes image URLs (especially Unsplash images) for fast loading
 * by injecting low bandwidth parameters (WebP format, compressed quality, exact width).
 */
export const getOptimizedImageUrl = (url: string, width: number = 380): string => {
  if (!url) return 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=380&q=65';

  // If already a base64 data URI, return as-is
  if (url.startsWith('data:image')) {
    return url;
  }

  // Check if Unsplash URL - serve ultra-fast compressed WebP
  if (url.includes('images.unsplash.com')) {
    try {
      const baseUrl = url.split('?')[0];
      return `${baseUrl}?auto=format&fit=crop&w=${width}&q=65`;
    } catch {
      return url;
    }
  }

  return url;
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

