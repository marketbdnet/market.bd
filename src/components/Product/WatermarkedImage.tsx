import React from 'react';
import { useMarket } from '../../context/MarketContext';
import {
  DEFAULT_FALLBACK_IMAGE,
  ensureOptimizedImageUrl,
  isRenderableImageSrc,
  normalizeImageSrc,
} from '../../utils/imageUtils';

interface WatermarkedImageProps {
  src: string;
  fallbackSrc?: string;
  fallbackSrcs?: string[];
  alt?: string;
  className?: string;
  imgClassName?: string;
  watermarkText?: string;
  watermarkOpacity?: number;
  showWatermark?: boolean;
  watermarkSize?: 'sm' | 'md' | 'lg';
  loading?: 'lazy' | 'eager';
  onClick?: (e: React.MouseEvent) => void;
}

const isImmediateSource = (url: string): boolean =>
  url.startsWith('data:image/') || url.startsWith('/assets/');

export const WatermarkedImage: React.FC<WatermarkedImageProps> = ({
  src,
  fallbackSrc: customFallbackSrc,
  fallbackSrcs,
  alt = '',
  className = '',
  imgClassName = 'w-full h-full object-cover',
  watermarkText: customWatermarkTextProp,
  watermarkOpacity: customWatermarkOpacityProp,
  showWatermark: showWatermarkProp = true,
  watermarkSize = 'md',
  loading = 'lazy',
  onClick,
}) => {
  const candidates = React.useMemo(() => {
    const rawList: unknown[] = [
      src,
      customFallbackSrc,
      ...(Array.isArray(fallbackSrcs) ? fallbackSrcs : []),
      DEFAULT_FALLBACK_IMAGE,
    ];
    const seen = new Set<string>();
    const out: string[] = [];

    for (const raw of rawList) {
      if (!isRenderableImageSrc(raw)) continue;
      const normalized = normalizeImageSrc(raw);
      const finalUrl = ensureOptimizedImageUrl(normalized, 380);
      if (finalUrl && !seen.has(finalUrl)) {
        seen.add(finalUrl);
        out.push(finalUrl);
      }
    }

    if (out.length === 0) {
      out.push(DEFAULT_FALLBACK_IMAGE);
    }
    return out;
  }, [src, customFallbackSrc, fallbackSrcs]);

  const candidatesKey = candidates.join('\n');
  const [candidateIndex, setCandidateIndex] = React.useState(0);
  const [isLoaded, setIsLoaded] = React.useState(() => isImmediateSource(candidates[0] || ''));
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  React.useEffect(() => {
    setCandidateIndex(0);
    setIsLoaded(isImmediateSource(candidates[0] || ''));
  }, [candidatesKey]);

  const safeIndex = Math.min(candidateIndex, Math.max(0, candidates.length - 1));
  const activeSrc = candidates[safeIndex] || DEFAULT_FALLBACK_IMAGE;

  const advanceToNextCandidate = React.useCallback(() => {
    setCandidateIndex((prev) => {
      const next = prev + 1;
      if (next < candidates.length) {
        const nextUrl = candidates[next] || '';
        setIsLoaded(isImmediateSource(nextUrl));
        return next;
      }
      setIsLoaded(true);
      return prev;
    });
  }, [candidates]);

  React.useLayoutEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    if (img.complete) {
      if (img.naturalWidth > 0) {
        setIsLoaded(true);
      } else if (safeIndex < candidates.length - 1) {
        advanceToNextCandidate();
      } else {
        setIsLoaded(true);
      }
    }
  }, [activeSrc, safeIndex, candidates.length, advanceToNextCandidate]);

  // Safety guard: if a remote URL stalls or drops in WebView/mobile network,
  // advance to the next guaranteed local fallback rather than leaving a blank box.
  React.useEffect(() => {
    if (isLoaded) return;
    const isRemote = !isImmediateSource(activeSrc);
    const timeoutMs = isRemote ? 1500 : 1200;
    const timer = setTimeout(() => {
      const img = imgRef.current;
      if (img && img.complete && img.naturalWidth > 0) {
        setIsLoaded(true);
        return;
      }
      if (safeIndex < candidates.length - 1) {
        advanceToNextCandidate();
      } else {
        setIsLoaded(true);
      }
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [activeSrc, isLoaded, safeIndex, candidates.length, advanceToNextCandidate]);

  let contextWatermarkText = 'MarketBD.Net';
  let contextWatermarkOpacity = 0.05;
  let contextWatermarkEnabled = true;

  try {
    const market = useMarket();
    if (market) {
      if (market.watermarkText) contextWatermarkText = market.watermarkText;
      if (market.watermarkOpacity !== undefined) contextWatermarkOpacity = market.watermarkOpacity;
      if (market.isWatermarkEnabled !== undefined) contextWatermarkEnabled = market.isWatermarkEnabled;
    }
  } catch (e) {
    // fallback if outside provider
  }

  const finalWatermarkText = customWatermarkTextProp ?? contextWatermarkText;
  const finalWatermarkOpacity = customWatermarkOpacityProp ?? contextWatermarkOpacity;
  const isEnabled = showWatermarkProp && contextWatermarkEnabled;

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    return false;
  };

  const handleDragStart = (e: React.DragEvent) => {
    e.preventDefault();
    return false;
  };

  const sizeClasses = {
    sm: 'text-[9px] px-1.5 py-0.5 tracking-wider',
    md: 'text-[10px] sm:text-[11px] px-2.5 py-1 tracking-widest',
    lg: 'text-xs sm:text-sm px-3.5 py-1.5 tracking-widest',
  };

  const effectiveLoading: 'lazy' | 'eager' = safeIndex > 0 || isImmediateSource(activeSrc) ? 'eager' : loading;

  return (
    <div
      className={`relative overflow-hidden select-none bg-slate-100 dark:bg-slate-800 ${className}`}
      onContextMenu={handleContextMenu}
      onDragStart={handleDragStart}
      onClick={onClick}
      style={{
        WebkitUserSelect: 'none',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      {/* Instant visual shimmer skeleton while remote photo is decoding */}
      {!isLoaded && (
        <div className="absolute inset-0 bg-slate-200/60 dark:bg-slate-700/60 animate-pulse pointer-events-none" />
      )}

      <img
        key={activeSrc}
        ref={imgRef}
        src={activeSrc}
        alt={alt}
        loading={effectiveLoading}
        decoding="async"
        fetchPriority={effectiveLoading === 'eager' ? 'high' : 'auto'}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth > 0 || safeIndex >= candidates.length - 1) {
            setIsLoaded(true);
          } else {
            advanceToNextCandidate();
          }
        }}
        onError={advanceToNextCandidate}
        onContextMenu={handleContextMenu}
        onDragStart={handleDragStart}
        className={`pointer-events-none select-none transition-opacity duration-200 ${isLoaded ? 'opacity-100' : 'opacity-0'} ${imgClassName}`}
        style={{
          WebkitUserSelect: 'none',
          userSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      />

      {/* Transparent overlay interceptor to block right-clicks and image downloads */}
      <div
        className="absolute inset-0 z-0 bg-transparent cursor-inherit"
        onContextMenu={handleContextMenu}
        onDragStart={handleDragStart}
      />

      {/* Centered Watermark with opacity control */}
      {isEnabled && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-10 transition-opacity duration-300"
          style={{ opacity: finalWatermarkOpacity }}
        >
          <div className="transform -rotate-12 transition-transform duration-300">
            <span
              className={`font-black uppercase bg-black/40 text-white rounded-md border border-white/20 inline-block text-center select-none ${sizeClasses[watermarkSize]}`}
              style={{ textShadow: '0 1px 2px rgba(0,0,0,0.5)' }}
            >
              {finalWatermarkText === 'MarketBD.Net' ? (
                <>
                  <span className="text-red-500 font-black">M</span>
                  <span className="text-white font-extrabold">arketBD.</span>
                  <span className="text-red-500 font-black">Net</span>
                </>
              ) : (
                finalWatermarkText
              )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
