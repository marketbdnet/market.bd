import React, { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCcw, ShieldCheck } from 'lucide-react';
import { WatermarkedImage } from './WatermarkedImage';
import { getOptimizedImageUrl, DEFAULT_FALLBACK_IMAGE } from '../../utils/imageUtils';
import { registerBackHandler } from '../../utils/backNavigationRegistry';

interface ImageLightboxModalProps {
  images: string[];
  initialIndex: number;
  title?: string;
  isBn?: boolean;
  onClose: () => void;
  onIndexChange?: (idx: number) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;

function toBnDigits(val: number | string): string {
  const map = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(val).replace(/\d/g, d => map[Number(d)] ?? d);
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  images,
  initialIndex,
  title,
  isBn = true,
  onClose,
  onIndexChange,
}) => {
  const safeImages = images.length > 0 ? images : [DEFAULT_FALLBACK_IMAGE];
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(0, initialIndex), safeImages.length - 1)
  );
  const [zoom, setZoom] = useState(1);
  const [shieldActive, setShieldActive] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const shieldTimerRef = useRef<number | null>(null);

  const goPrev = () => {
    setZoom(1);
    setIndex(prev => {
      const next = prev === 0 ? safeImages.length - 1 : prev - 1;
      onIndexChange?.(next);
      return next;
    });
  };

  const goNext = () => {
    setZoom(1);
    setIndex(prev => {
      const next = prev === safeImages.length - 1 ? 0 : prev + 1;
      onIndexChange?.(next);
      return next;
    });
  };

  const triggerShield = () => {
    setShieldActive(true);
    if (shieldTimerRef.current) window.clearTimeout(shieldTimerRef.current);
    shieldTimerRef.current = window.setTimeout(() => setShieldActive(false), 1800);
  };

  // Register close handler for Android hardware back button
  useEffect(() => {
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [onClose]);

  // Lock body scroll & listen to keyboard navigation / anti-capture keys
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && safeImages.length > 1) {
        goPrev();
      } else if (e.key === 'ArrowRight' && safeImages.length > 1) {
        goNext();
      } else if (e.key === '+' || e.key === '=') {
        setZoom(z => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)));
      } else if (e.key === '-') {
        setZoom(z => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)));
      } else if (e.key === '0') {
        setZoom(1);
      } else if (
        e.key === 'PrintScreen' ||
        ((e.ctrlKey || e.metaKey) && ['s', 'p', 'c', 'x', 'u'].includes(e.key.toLowerCase())) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's')
      ) {
        e.preventDefault();
        e.stopPropagation();
        triggerShield();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
      if (shieldTimerRef.current) window.clearTimeout(shieldTimerRef.current);
    };
  }, [safeImages.length]);

  const activeSrc = safeImages[index] || DEFAULT_FALLBACK_IMAGE;
  const fallbackSrcs = safeImages.filter((_, i) => i !== index);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoom > 1 || e.touches.length !== 1) return;
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (zoom > 1 || touchStartX.current === null || safeImages.length <= 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) > 48) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || (isBn ? 'বড় ছবি ভিউয়ার' : 'Full-screen image viewer')}
      className="fixed inset-0 z-[10000] bg-slate-950/95 backdrop-blur-md flex flex-col select-none no-copy-surface"
      onContextMenu={e => e.preventDefault()}
      onDragStart={e => e.preventDefault()}
      onCopy={e => e.preventDefault()}
      onCut={e => e.preventDefault()}
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between gap-3 px-3 sm:px-5 py-3 border-b border-white/10 bg-slate-950/80 z-20 pt-[max(12px,env(safe-area-inset-top,0px))]">
        <div className="min-w-0 flex-1">
          <p className="text-white text-xs sm:text-sm font-bold truncate">
            {title || (isBn ? 'বিজ্ঞাপনের ছবি' : 'Listing Photo')}
          </p>
          <p className="text-[11px] text-slate-300 flex items-center gap-1.5 tabular-nums">
            <span>
              {isBn
                ? `ছবি ${toBnDigits(index + 1)} / ${toBnDigits(safeImages.length)}`
                : `Photo ${index + 1} / ${safeImages.length}`}
            </span>
            <span className="text-white/30">•</span>
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <ShieldCheck className="w-3 h-3" />
              {isBn ? 'সুরক্ষিত ভিউ' : 'Protected View'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoom(z => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))}
            disabled={zoom <= MIN_ZOOM}
            aria-label={isBn ? 'ছোট করুন' : 'Zoom out'}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-bold text-white min-w-[40px] text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom(z => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))}
            disabled={zoom >= MAX_ZOOM}
            aria-label={isBn ? 'বড় করুন' : 'Zoom in'}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              onClick={() => setZoom(1)}
              aria-label={isBn ? 'রিসেট জুম' : 'Reset zoom'}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            className="w-9 h-9 rounded-full bg-[#E60000] hover:bg-red-700 text-white flex items-center justify-center transition cursor-pointer shadow-lg ml-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Protected Image Stage */}
      <div
        className="relative flex-1 flex items-center justify-center overflow-auto p-2 sm:p-6 touch-pan-y"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={() => setZoom(z => (z > 1 ? 1 : 2))}
        onClick={e => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`relative max-w-full max-h-full flex items-center justify-center transition-transform duration-200 ease-out ${
            shieldActive ? 'blur-xl scale-95 opacity-25' : ''
          }`}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center center',
          }}
        >
          <WatermarkedImage
            src={getOptimizedImageUrl(activeSrc, 1400)}
            fallbackSrc={getOptimizedImageUrl(fallbackSrcs[0] || DEFAULT_FALLBACK_IMAGE, 1200)}
            fallbackSrcs={fallbackSrcs.map(u => getOptimizedImageUrl(u, 1200))}
            alt={title || 'Product Photo'}
            loading="eager"
            watermarkSize="lg"
            imgClassName="max-h-[78vh] max-w-[94vw] w-auto h-auto object-contain rounded-xl pointer-events-none select-none"
            className="pointer-events-none select-none"
          />
          {/* Transparent anti-save shield overlay blocking long-press image save on mobile */}
          <div
            className="absolute inset-0 z-30"
            onContextMenu={e => e.preventDefault()}
            onDragStart={e => e.preventDefault()}
            aria-hidden="true"
          />
        </div>

        {/* Protective message when capture/print shortcut is intercepted */}
        {shieldActive && (
          <div className="fixed inset-0 z-[10002] flex items-center justify-center pointer-events-none px-4">
            <div className="bg-slate-900/95 border border-red-500/60 text-white rounded-2xl px-6 py-4 shadow-2xl text-center max-w-sm">
              <p className="text-sm font-black text-red-400">
                {isBn ? 'নিরাপত্তা সুরক্ষা সক্রিয়' : 'Content Protection Active'}
              </p>
              <p className="text-xs text-slate-200 mt-1">
                {isBn
                  ? 'স্ক্রিনশট, ছবি ডাউনলোড বা তথ্য কপি করা নিষিদ্ধ।'
                  : 'Screenshots, saving images, and copying content are disabled.'}
              </p>
            </div>
          </div>
        )}

        {safeImages.length > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label={isBn ? 'আগের ছবি' : 'Previous photo'}
              className="fixed left-2 sm:left-5 top-1/2 -translate-y-1/2 z-40 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-slate-900/75 hover:bg-[#E60000] border border-white/25 text-white flex items-center justify-center transition shadow-xl cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label={isBn ? 'পরের ছবি' : 'Next photo'}
              className="fixed right-2 sm:right-5 top-1/2 -translate-y-1/2 z-40 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-slate-900/75 hover:bg-[#E60000] border border-white/25 text-white flex items-center justify-center transition shadow-xl cursor-pointer"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </>
        )}
      </div>

      {/* Bottom Thumbnail Strip */}
      {safeImages.length > 1 && (
        <div className="px-3 py-2.5 border-t border-white/10 bg-slate-950/90 flex items-center justify-center gap-2 overflow-x-auto pb-[max(10px,env(safe-area-inset-bottom,0px))] z-20">
          {safeImages.map((img, i) => (
            <button
              key={`${img}-${i}`}
              type="button"
              onClick={() => {
                setZoom(1);
                setIndex(i);
                onIndexChange?.(i);
              }}
              className={`w-12 h-10 rounded-lg overflow-hidden border-2 transition shrink-0 cursor-pointer ${
                i === index
                  ? 'border-[#FFD000] scale-105 shadow-md'
                  : 'border-white/20 opacity-60 hover:opacity-100'
              }`}
              aria-label={isBn ? `ছবি ${toBnDigits(i + 1)}` : `Photo ${i + 1}`}
            >
              <img
                src={getOptimizedImageUrl(img, 160)}
                alt=""
                draggable={false}
                className="w-full h-full object-cover pointer-events-none select-none"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
