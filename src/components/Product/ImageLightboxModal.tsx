import React, { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCcw, ShieldCheck, Box } from 'lucide-react';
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
const MAX_TILT_DEG = 16;

function toBnDigits(val: number | string): string {
  const map = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(val).replace(/\d/g, d => map[Number(d)] ?? d);
}

function getTouchDistance(t1: React.Touch, t2: React.Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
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
  const [is3DEnabled, setIs3DEnabled] = useState(true);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [shieldActive, setShieldActive] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartAt = useRef<number>(0);
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartZoom = useRef<number>(1);
  const panStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const shieldTimerRef = useRef<number | null>(null);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  const goPrev = () => {
    resetView();
    setIndex(prev => {
      const next = prev === 0 ? safeImages.length - 1 : prev - 1;
      onIndexChange?.(next);
      return next;
    });
  };

  const goNext = () => {
    resetView();
    setIndex(prev => {
      const next = prev === safeImages.length - 1 ? 0 : prev + 1;
      onIndexChange?.(next);
      return next;
    });
  };

  const applyZoom = (nextZoomRaw: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +nextZoomRaw.toFixed(2)));
    setZoom(clamped);
    if (clamped <= 1.01) {
      setPan({ x: 0, y: 0 });
    } else {
      setTilt(prev => (prev.active ? { rx: 0, ry: 0, gx: 50, gy: 50, active: false } : prev));
    }
  };

  const triggerShield = () => {
    setShieldActive(true);
    if (shieldTimerRef.current) window.clearTimeout(shieldTimerRef.current);
    shieldTimerRef.current = window.setTimeout(() => setShieldActive(false), 1800);
  };

  const updateTiltFromPointer = (clientX: number, clientY: number) => {
    if (!is3DEnabled || zoom > 1.01 || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    setTilt({
      rx: +((0.5 - py) * 2 * MAX_TILT_DEG).toFixed(2),
      ry: +((px - 0.5) * 2 * MAX_TILT_DEG).toFixed(2),
      gx: +(px * 100).toFixed(1),
      gy: +(py * 100).toFixed(1),
      active: true,
    });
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
        applyZoom(zoom + ZOOM_STEP);
      } else if (e.key === '-') {
        applyZoom(zoom - ZOOM_STEP);
      } else if (e.key === '0') {
        resetView();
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
  }, [safeImages.length, zoom]);

  const activeSrc = safeImages[index] || DEFAULT_FALLBACK_IMAGE;
  const fallbackSrcs = safeImages.filter((_, i) => i !== index);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStartDist.current = getTouchDistance(e.touches[0], e.touches[1]);
      pinchStartZoom.current = zoom;
      touchStartX.current = null;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (zoom > 1.01) {
        panStartRef.current = { x: pan.x, y: pan.y, px: t.clientX, py: t.clientY };
      } else {
        touchStartX.current = t.clientX;
        touchStartAt.current = Date.now();
        updateTiltFromPointer(t.clientX, t.clientY);
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDist.current) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      if (pinchStartDist.current > 0) {
        applyZoom(pinchStartZoom.current * (dist / pinchStartDist.current));
      }
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (zoom > 1.01 && panStartRef.current) {
        setPan({
          x: panStartRef.current.x + (t.clientX - panStartRef.current.px),
          y: panStartRef.current.y + (t.clientY - panStartRef.current.py),
        });
      } else {
        updateTiltFromPointer(t.clientX, t.clientY);
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    pinchStartDist.current = null;
    panStartRef.current = null;
    setTilt(prev => (prev.active ? { rx: 0, ry: 0, gx: 50, gy: 50, active: false } : prev));

    if (zoom <= 1.01 && touchStartX.current !== null && safeImages.length > 1 && e.changedTouches.length > 0) {
      const dx = e.changedTouches[0].clientX - touchStartX.current;
      const dt = Date.now() - touchStartAt.current;
      touchStartX.current = null;
      // Quick swipe switches photo; slow drag stays in 3D inspection mode
      if (Math.abs(dx) > 65 && dt < 380) {
        if (dx < 0) goNext();
        else goPrev();
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (zoom > 1.01 && panStartRef.current) {
      setPan({
        x: panStartRef.current.x + (e.clientX - panStartRef.current.px),
        y: panStartRef.current.y + (e.clientY - panStartRef.current.py),
      });
    } else {
      updateTiltFromPointer(e.clientX, e.clientY);
    }
  };

  const imageTransform =
    zoom > 1.01
      ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
      : is3DEnabled
      ? `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale3d(${
          tilt.active ? 1.04 : 1
        }, ${tilt.active ? 1.04 : 1}, 1)`
      : 'scale(1)';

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
      <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-white/10 bg-slate-950/85 z-20 pt-[max(12px,env(safe-area-inset-top,0px))]">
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
              {isBn ? 'সুরক্ষিত ৩ডি ভিউ' : 'Protected 3D View'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIs3DEnabled(v => !v);
              setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
            }}
            aria-label={isBn ? '৩ডি ভিউ চালু/বন্ধ' : 'Toggle 3D tilt view'}
            className={`h-9 px-2.5 rounded-full text-[11px] font-black flex items-center gap-1 transition cursor-pointer border ${
              is3DEnabled
                ? 'bg-sky-500/25 border-sky-400/70 text-sky-200 shadow-sm'
                : 'bg-white/10 border-white/15 text-slate-300 hover:bg-white/20'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D</span>
          </button>

          <button
            type="button"
            onClick={() => applyZoom(zoom - ZOOM_STEP)}
            disabled={zoom <= MIN_ZOOM}
            aria-label={isBn ? 'ছোট করুন' : 'Zoom out'}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-[11px] sm:text-xs font-bold text-white min-w-[36px] text-center tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => applyZoom(zoom + ZOOM_STEP)}
            disabled={zoom >= MAX_ZOOM}
            aria-label={isBn ? 'বড় করুন' : 'Zoom in'}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          {(zoom > 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={resetView}
              aria-label={isBn ? 'রিসেট ভিউ' : 'Reset view'}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#E60000] hover:bg-red-700 text-white flex items-center justify-center transition cursor-pointer shadow-lg ml-0.5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Protected 3D & Zoom Image Stage */}
      <div
        ref={stageRef}
        className={`relative flex-1 flex items-center justify-center overflow-hidden p-3 sm:p-6 ${
          zoom > 1.01 ? 'cursor-grab active:cursor-grabbing' : is3DEnabled ? 'cursor-move' : 'cursor-zoom-in'
        }`}
        onMouseDown={e => {
          if (zoom > 1.01) {
            panStartRef.current = { x: pan.x, y: pan.y, px: e.clientX, py: e.clientY };
          }
        }}
        onMouseMove={handleMouseMove}
        onMouseUp={() => {
          panStartRef.current = null;
        }}
        onMouseLeave={() => {
          panStartRef.current = null;
          setTilt(prev => (prev.active ? { rx: 0, ry: 0, gx: 50, gy: 50, active: false } : prev));
        }}
        onWheel={e => {
          e.preventDefault();
          applyZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onDoubleClick={() => applyZoom(zoom > 1.01 ? 1 : 2)}
        onClick={e => {
          if (e.target === e.currentTarget && zoom <= 1.01) onClose();
        }}
      >
        <div
          className={`relative max-w-full max-h-full flex items-center justify-center rounded-2xl shadow-2xl ${
            shieldActive ? 'blur-xl scale-95 opacity-25' : ''
          }`}
          style={{
            transform: imageTransform,
            transition:
              tilt.active || panStartRef.current
                ? 'transform 70ms ease-out'
                : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'transform',
          }}
        >
          <WatermarkedImage
            src={getOptimizedImageUrl(activeSrc, 1400)}
            fallbackSrc={getOptimizedImageUrl(fallbackSrcs[0] || DEFAULT_FALLBACK_IMAGE, 1200)}
            fallbackSrcs={fallbackSrcs.map(u => getOptimizedImageUrl(u, 1200))}
            alt={title || 'Product Photo'}
            loading="eager"
            watermarkSize="lg"
            imgClassName="max-h-[76vh] max-w-[92vw] w-auto h-auto object-contain rounded-2xl pointer-events-none select-none shadow-[0_24px_70px_rgba(0,0,0,0.6)]"
            className="pointer-events-none select-none"
          />

          {/* Specular 3D lighting sheen following cursor/finger */}
          {is3DEnabled && zoom <= 1.01 && tilt.active && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl z-20"
              style={{
                background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.24), rgba(255,255,255,0) 56%)`,
              }}
            />
          )}

          {/* Transparent anti-save shield overlay blocking long-press image save on mobile */}
          <div
            className="absolute inset-0 z-30"
            onContextMenu={e => e.preventDefault()}
            onDragStart={e => e.preventDefault()}
            aria-hidden="true"
          />
        </div>

        {/* Helpful subtle hint */}
        {is3DEnabled && zoom <= 1.01 && (
          <div className="pointer-events-none fixed bottom-20 sm:bottom-22 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-slate-900/75 border border-white/15 text-[11px] text-slate-200 whitespace-nowrap">
            {isBn
              ? '৩ডি ভিউ: মাউস বা আঙুল ঘোরান • ডাবল-ট্যাপে জুম'
              : '3D View: Drag or hover • Double-tap to zoom'}
          </div>
        )}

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
                resetView();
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
