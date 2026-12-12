import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Volume2, VolumeX } from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import {
  BannerAdItem,
  BannerRotationSettings,
  DEFAULT_BANNER_ROTATION_SETTINGS,
} from '../../types/bannerAd';
import {
  getEligibleActiveBanners,
  subscribePublicBanners,
  trackBannerEvent,
} from '../../services/bannerAdService';

interface HomepageBannerAdSlotProps {
  previewBanners?: BannerAdItem[];
  previewRotationSettings?: BannerRotationSettings;
  isPreviewMode?: boolean;
  previewDevice?: 'desktop' | 'tablet' | 'mobile';
}

export const HomepageBannerAdSlot: React.FC<HomepageBannerAdSlotProps> = ({
  previewBanners,
  previewRotationSettings,
  isPreviewMode = false,
  previewDevice = 'desktop',
}) => {
  const { language, setActiveTab } = useMarket();
  const bn = language === 'bn';

  const [banners, setBanners] = useState<BannerAdItem[]>(previewBanners || []);
  const [rotationSettings, setRotationSettings] = useState<BannerRotationSettings>(
    previewRotationSettings || DEFAULT_BANNER_ROTATION_SETTINGS
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [videoFailedMap, setVideoFailedMap] = useState<Record<string, boolean>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (isPreviewMode) {
      setBanners(previewBanners || []);
      setRotationSettings(previewRotationSettings || DEFAULT_BANNER_ROTATION_SETTINGS);
      return;
    }

    const unsub = subscribePublicBanners(payload => {
      setBanners(payload.banners || []);
      setRotationSettings(payload.rotationSettings || DEFAULT_BANNER_ROTATION_SETTINGS);
    });

    const scheduleTimer = setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);

    return () => {
      unsub();
      clearInterval(scheduleTimer);
    };
  }, [isPreviewMode, previewBanners, previewRotationSettings]);

  const activeBanners = useMemo(() => {
    if (isPreviewMode) {
      return (previewBanners || []).filter(b => b && b.mediaUrl);
    }
    return getEligibleActiveBanners(banners, nowTick);
  }, [banners, nowTick, isPreviewMode, previewBanners]);

  useEffect(() => {
    if (activeIndex >= activeBanners.length && activeBanners.length > 0) {
      setActiveIndex(0);
    }
  }, [activeBanners.length, activeIndex]);

  const currentBanner = activeBanners[activeIndex] || activeBanners[0] || null;

  // Sync mute state on banner change
  useEffect(() => {
    if (currentBanner) {
      setIsMuted(currentBanner.muted !== false);
    }
  }, [currentBanner?.id]);

  // Auto-rotation across multiple active banners
  useEffect(() => {
    if (activeBanners.length <= 1) return;
    if (isPaused && rotationSettings.pauseOnHover) return;

    const durationSec = Math.max(
      3,
      Number(currentBanner?.durationSeconds || rotationSettings.rotationIntervalSec || 6)
    );
    const timer = setTimeout(() => {
      setActiveIndex(prev => (prev + 1) % activeBanners.length);
    }, durationSec * 1000);

    return () => clearTimeout(timer);
  }, [
    activeBanners.length,
    activeIndex,
    currentBanner?.durationSeconds,
    isPaused,
    rotationSettings.pauseOnHover,
    rotationSettings.rotationIntervalSec,
  ]);

  // Track real impression (skip in Admin Preview mode)
  useEffect(() => {
    if (isPreviewMode || !currentBanner?.id) return;
    trackBannerEvent(currentBanner.id, 'impression');
  }, [currentBanner?.id, isPreviewMode]);

  // Render strictly nothing if no active banner exists so HomePage remains untouched
  if (!currentBanner) {
    return null;
  }

  const handleBannerClick = (e: React.MouseEvent, banner: BannerAdItem) => {
    if (!isPreviewMode) {
      trackBannerEvent(banner.id, 'click');
    }

    const link = String(banner.linkUrl || '').trim();
    if (!link) {
      e.preventDefault();
      return;
    }

    const isFileDownload =
      link.startsWith('/api/') ||
      /\.(apk|mobileconfig|pdf|zip|jpg|png)$/i.test(link.split('?')[0]);

    // Smooth internal route handling for both #/... and /... paths
    if (link.startsWith('#/')) {
      e.preventDefault();
      if (link === '#/all-ads' || link === '#/search') {
        setActiveTab('search');
      } else {
        window.dispatchEvent(new CustomEvent('marketbd:navigate_notification', { detail: { url: link } }));
      }
    } else if (link.startsWith('/') && !isFileDownload) {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent('marketbd:navigate_notification', { detail: { url: link } }));
    }
  };

  const rawLink = String(currentBanner.linkUrl || '').trim();
  const isExternal = /^https?:\/\//i.test(rawLink);
  const openNewTab = Boolean(currentBanner.openInNewTab ?? isExternal);

  const badgeText = bn
    ? currentBanner.badgeTextBn || (rotationSettings.showSponsoredLabel ? 'স্পনসর্ড' : '')
    : currentBanner.badgeTextEn || (rotationSettings.showSponsoredLabel ? 'Sponsored' : '');

  const ctaLabel = bn ? currentBanner.ctaLabelBn : currentBanner.ctaLabelEn;

  const aspectClass = isPreviewMode
    ? previewDevice === 'mobile'
      ? 'h-[86px]'
      : previewDevice === 'tablet'
      ? 'h-[115px]'
      : 'h-[148px]'
    : 'aspect-[3.7/1] sm:aspect-[6.2/1] lg:aspect-[10/1] min-h-[76px] max-h-[168px]';

  const isVideoMode =
    currentBanner.mediaType === 'video' && !videoFailedMap[currentBanner.id];

  return (
    <section
      aria-label={bn ? 'প্রমোশনাল ব্যানার বিজ্ঞাপন' : 'Promotional Banner Advertisement'}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      className="relative w-full rounded-xl overflow-hidden border border-red-200 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900 group"
      style={
        currentBanner.backgroundColor
          ? { backgroundColor: currentBanner.backgroundColor }
          : undefined
      }
    >
      <div className={`relative w-full ${aspectClass} overflow-hidden flex items-center justify-center bg-slate-950`}>
        {/* Clickable Media Layer */}
        <a
          href={rawLink || '#'}
          target={rawLink && openNewTab && isExternal ? '_blank' : undefined}
          rel={rawLink && openNewTab && isExternal ? 'noopener noreferrer' : undefined}
          onClick={e => handleBannerClick(e, currentBanner)}
          className={`block w-full h-full relative ${rawLink ? 'cursor-pointer' : 'cursor-default'}`}
          aria-label={currentBanner.title}
        >
          {isVideoMode ? (
            <video
              ref={videoRef}
              key={currentBanner.id}
              src={currentBanner.mediaUrl}
              poster={currentBanner.posterUrl || undefined}
              autoPlay={currentBanner.autoplay !== false}
              muted={isMuted}
              loop={currentBanner.loop !== false}
              playsInline
              preload="metadata"
              onError={() =>
                setVideoFailedMap(prev => ({ ...prev, [currentBanner.id]: true }))
              }
              className="w-full h-full object-cover"
            />
          ) : (
            <picture className="block w-full h-full">
              {currentBanner.mobileMediaUrl && (
                <source media="(max-width: 639px)" srcSet={currentBanner.mobileMediaUrl} />
              )}
              <img
                src={
                  videoFailedMap[currentBanner.id] && currentBanner.posterUrl
                    ? currentBanner.posterUrl
                    : currentBanner.mediaUrl
                }
                alt={currentBanner.title}
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.01]"
              />
            </picture>
          )}

          {/* Subtle gradient legibility scrim only when CTA/caption overlay exists */}
          {(currentBanner.subtitle || ctaLabel) && (
            <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/15 to-transparent pointer-events-none" />
          )}

          {/* Optional Overlay Copy + MarketBD Brand CTA */}
          {(currentBanner.subtitle || ctaLabel) && (
            <div className="absolute inset-y-0 left-0 flex flex-col justify-center px-3.5 sm:px-6 max-w-[75%] pointer-events-none">
              <p className="text-xs sm:text-base font-black text-white drop-shadow line-clamp-1">
                {currentBanner.title}
              </p>
              {currentBanner.subtitle && (
                <p className="text-[10px] sm:text-xs font-semibold text-amber-100 drop-shadow line-clamp-1 mt-0.5">
                  {currentBanner.subtitle}
                </p>
              )}
              {ctaLabel && (
                <span className="mt-1.5 inline-flex items-center gap-1 self-start px-2.5 py-1 rounded-lg bg-[#FFC800] text-slate-950 text-[10px] sm:text-xs font-black shadow-xs">
                  <span>{ctaLabel}</span>
                  <ExternalLink className="w-3 h-3" />
                </span>
              )}
            </div>
          )}
        </a>

        {/* Top-Right Sponsored / Custom Badge */}
        {badgeText && (
          <span className="absolute top-1.5 right-2 z-10 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-xs text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-amber-300 border border-white/15 pointer-events-none">
            {badgeText}
          </span>
        )}

        {/* Video Mute / Unmute Toggle */}
        {isVideoMode && (
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              setIsMuted(prev => {
                const next = !prev;
                if (videoRef.current) videoRef.current.muted = next;
                return next;
              });
            }}
            aria-label={isMuted ? 'Unmute video' : 'Mute video'}
            className="absolute bottom-2 right-2 z-20 p-1.5 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/20 transition cursor-pointer"
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        )}

        {/* Carousel Navigation Arrows */}
        {activeBanners.length > 1 && rotationSettings.showArrows && (
          <>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setActiveIndex(prev => (prev - 1 + activeBanners.length) % activeBanners.length);
              }}
              aria-label="Previous banner"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-full bg-black/50 hover:bg-[#FF0000] text-white opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer border border-white/20"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setActiveIndex(prev => (prev + 1) % activeBanners.length);
              }}
              aria-label="Next banner"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-full bg-black/50 hover:bg-[#FF0000] text-white opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer border border-white/20"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        {/* Slide Indicator Dots */}
        {activeBanners.length > 1 && rotationSettings.showDots && (
          <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-xs">
            {activeBanners.map((b, idx) => (
              <button
                key={b.id}
                type="button"
                aria-label={`Banner ${idx + 1}`}
                onClick={e => {
                  e.stopPropagation();
                  setActiveIndex(idx);
                }}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === activeIndex ? 'w-4 bg-[#FFC800]' : 'w-1.5 bg-white/60 hover:bg-white'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
