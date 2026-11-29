import React, { useState } from 'react';
import { Sparkles, Calendar, X } from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import { FestivalGreetingConfig } from '../../types';

export const DEFAULT_FESTIVAL_GREETING: FestivalGreetingConfig = {
  enabled: false,
  presetId: 'eid_ul_fitr',
  titleBn: 'ঈদ মোবারক! MarketBD.Net-এর পক্ষ থেকে আন্তরিক শুভেচ্ছা',
  titleEn: 'Eid Mubarak! Warm Wishes from MarketBD.Net',
  messageBn: 'পবিত্র ঈদ আপনার ও আপনার পরিবারের জীবনে আনন্দ, শান্তি ও সমৃদ্ধি বয়ে আনুক।',
  messageEn: 'Wishing you and your family joy, peace, and prosperity on this festive occasion.',
  navbarGreetingEnabled: true,
  navbarGreetingText: '🌙 ঈদ মোবারক • MarketBD.Net',
  bannerEnabled: true,
  bannerImageUrl: '',
  accentColor: '#b91c1c',
  startAt: '',
  endAt: '',
  updatedAt: '',
  updatedBy: '',
};

const PRESET_BADGE_ICON: Record<FestivalGreetingConfig['presetId'], string> = {
  eid_ul_fitr: '🌙',
  eid_ul_adha: '🕋',
  durga_puja: '🪔',
  christmas: '🎄',
  pohela_boishakh: '🌸',
  victory_day: '🇧🇩',
  independence_day: '🇧🇩',
  custom: '🎉',
};

/**
 * Evaluates whether the configured festival greeting is currently active
 * based on master enable flag and optional startAt/endAt schedule window.
 */
export function isFestivalScheduleActive(
  cfg?: FestivalGreetingConfig | null,
  nowMs: number = Date.now()
): boolean {
  if (!cfg || !cfg.enabled) return false;
  if (cfg.startAt && String(cfg.startAt).trim()) {
    const startMs = Date.parse(String(cfg.startAt).trim());
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return false;
    }
  }
  if (cfg.endAt && String(cfg.endAt).trim()) {
    const endMs = Date.parse(String(cfg.endAt).trim());
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      return false;
    }
  }
  return true;
}

interface FestivalGreetingDisplayProps {
  variant: 'navbar' | 'banner';
  previewConfig?: FestivalGreetingConfig;
}

export const FestivalGreetingDisplay: React.FC<FestivalGreetingDisplayProps> = ({
  variant,
  previewConfig,
}) => {
  const { festivalGreeting, language } = useMarket();
  const [dismissedVersion, setDismissedVersion] = useState<string>('');
  const cfg = previewConfig || festivalGreeting;
  const isPreview = Boolean(previewConfig);

  const active = isPreview ? Boolean(cfg?.enabled) : isFestivalScheduleActive(cfg);
  if (!active || !cfg) return null;

  const badgeIcon = PRESET_BADGE_ICON[cfg.presetId] || '🎉';
  const accent = cfg.accentColor || '#b91c1c';

  if (variant === 'navbar') {
    if (!cfg.navbarGreetingEnabled || !String(cfg.navbarGreetingText || '').trim()) {
      return null;
    }
    return (
      <div
        data-testid="festival-navbar-greeting"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-300/95 text-slate-950 border border-white/80 shadow-xs text-[10px] sm:text-[11px] font-black max-w-[180px] sm:max-w-[260px] truncate shrink-0"
        title={cfg.navbarGreetingText}
      >
        <span className="shrink-0">{badgeIcon}</span>
        <span className="truncate">{cfg.navbarGreetingText}</span>
      </div>
    );
  }

  // Banner variant
  if (!cfg.bannerEnabled) return null;
  const versionKey = `${cfg.presetId}:${cfg.updatedAt || cfg.titleBn}`;
  if (!isPreview && dismissedVersion === versionKey) return null;

  const title = language === 'bn' ? (cfg.titleBn || cfg.titleEn) : (cfg.titleEn || cfg.titleBn);
  const message = language === 'bn' ? (cfg.messageBn || cfg.messageEn) : (cfg.messageEn || cfg.messageBn);

  if (!title && !message && !cfg.bannerImageUrl) return null;

  return (
    <section
      data-testid="festival-greeting-banner"
      aria-label="Festival Greeting"
      className="w-full relative overflow-hidden border-b border-amber-300/60 dark:border-amber-700/50 text-white shadow-sm"
      style={{
        background: `linear-gradient(95deg, ${accent} 0%, #1e1b4b 55%, ${accent} 100%)`,
      }}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {cfg.bannerImageUrl ? (
            <img
              src={cfg.bannerImageUrl}
              alt={title || 'Festival Greeting Banner'}
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover border-2 border-amber-300/80 shadow-md shrink-0 bg-black/20"
            />
          ) : (
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-amber-400/20 border border-amber-300/60 flex items-center justify-center text-xl sm:text-2xl shrink-0">
              {badgeIcon}
            </div>
          )}

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
              <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <h2 className="text-xs sm:text-sm font-black tracking-tight text-amber-200 truncate max-w-full">
                {title}
              </h2>
            </div>
            {message && (
              <p className="text-[11px] sm:text-xs text-white/90 font-medium line-clamp-2 mt-0.5 leading-snug">
                {message}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(cfg.startAt || cfg.endAt) && (
            <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/20 text-[10px] font-bold text-amber-100">
              <Calendar className="w-3 h-3" />
              <span>
                {cfg.endAt
                  ? `${language === 'bn' ? 'সচল:' : 'Active until:'} ${new Date(cfg.endAt).toLocaleDateString(
                      language === 'bn' ? 'bn-BD' : 'en-US'
                    )}`
                  : language === 'bn'
                  ? 'উৎসব শুভেচ্ছা'
                  : 'Festival Special'}
              </span>
            </span>
          )}
          {!isPreview && (
            <button
              type="button"
              onClick={() => setDismissedVersion(versionKey)}
              aria-label="Close festival banner"
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/25 text-white/80 hover:text-white transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
