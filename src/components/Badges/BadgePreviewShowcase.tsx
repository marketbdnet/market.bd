import React, { useState } from 'react';
import { ArrowLeft, Check } from 'lucide-react';
import { useMarket } from '../../context/MarketContext';
import {
  BADGE_DEFINITIONS,
  BADGE_ORDER,
  MarketBdBadge,
  MarketBdBadgeIcon,
  type MarketBdBadgeType,
} from './MarketBdBadges';

const PREVIEW_SIZES = [96, 48, 32, 24] as const;

export const BadgePreviewShowcase: React.FC = () => {
  const { language, setActiveTab } = useMarket();
  const isBn = language === 'bn';
  const [surface, setSurface] = useState<'light' | 'dark'>('light');
  const [failedArtwork, setFailedArtwork] = useState<Partial<Record<MarketBdBadgeType, boolean>>>({});

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isBn ? 'হোম পেজে ফিরে যান' : 'Back to Home'}</span>
          </button>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            {isBn ? 'MarketBD অফিশিয়াল ৪টি ব্যাজ আইকন প্রিভিউ' : 'MarketBD Official Four-Badge Preview'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {isBn
              ? 'ELITE, SPOTLIGHT, TOP RANK এবং TRUSTED — প্রতিটি ব্যাজের মূল থ্রি-ডি আর্টওয়ার্ক ও স্কেলেবল SVG ভেক্টর আইকন (96px, 48px, 32px ও 24px)।'
              : 'ELITE, SPOTLIGHT, TOP RANK, and TRUSTED — original 3D artworks paired with scalable SVG vector icons verified at 96px, 48px, 32px, and 24px.'}
          </p>
        </div>

        <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSurface('light')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              surface === 'light'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {isBn ? 'লাইট ব্যাকগ্রাউন্ড' : 'Light Surface'}
          </button>
          <button
            type="button"
            onClick={() => setSurface('dark')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              surface === 'dark'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {isBn ? 'ডার্ক ব্যাকগ্রাউন্ড' : 'Dark Surface'}
          </button>
        </div>
      </div>

      {/* Unified Row Overview — All Four Completed Badges Together */}
      <section
        aria-label={isBn ? 'একসাথে ৪টি ব্যাজ' : 'All four badges together'}
        className={`rounded-3xl border p-6 sm:p-8 transition-colors ${
          surface === 'dark'
            ? 'bg-slate-950 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 items-center justify-items-center">
          {BADGE_ORDER.map(type => {
            const def = BADGE_DEFINITIONS[type];
            return (
              <div key={type} className="flex flex-col items-center gap-3 text-center">
                <MarketBdBadgeIcon type={type} size={88} />
                <div className="space-y-0.5">
                  <div
                    className={`text-sm font-black tracking-[0.12em] ${
                      surface === 'dark' ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {def.label}
                  </div>
                  <div
                    className={`text-xs font-medium ${
                      surface === 'dark' ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {isBn ? def.labelBn : def.shortDesc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Detailed Side-by-Side Comparison: 3D Artwork vs Scalable SVG Vector at Multiple Sizes */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {BADGE_ORDER.map(type => {
          const def = BADGE_DEFINITIONS[type];
          const isArtBroken = failedArtwork[type] === true;
          return (
            <article
              key={type}
              data-testid={`badge-preview-card-${type}`}
              className={`rounded-3xl border p-5 sm:p-6 space-y-5 transition-colors ${
                surface === 'dark'
                  ? 'bg-slate-900 border-slate-800 text-white'
                  : 'bg-white border-slate-200 text-slate-900 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <MarketBdBadge type={type} size="lg" language="en" variant="soft" />
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                  SVG + Android XML
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isBn ? 'মূল ৩D আর্টওয়ার্ক' : 'Original 3D Artwork'}
                  </div>
                  <div className="aspect-square rounded-2xl border border-slate-200 dark:border-slate-700 bg-white overflow-hidden flex items-center justify-center p-2">
                    {isArtBroken ? (
                      <MarketBdBadgeIcon type={type} size={112} />
                    ) : (
                      <img
                        src={def.artworkAssetPath}
                        alt={`${def.label} 3D artwork`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedArtwork(prev => ({ ...prev, [type]: true }))
                        }
                        className="w-full h-full object-contain"
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {isBn ? 'স্কেলেবল SVG ভেক্টর' : 'Scalable SVG Vector'}
                  </div>
                  <div
                    className={`aspect-square rounded-2xl border flex items-center justify-center p-4 ${
                      surface === 'dark'
                        ? 'bg-slate-950 border-slate-800'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <MarketBdBadgeIcon type={type} size={120} />
                  </div>
                </div>
              </div>

              {/* Size Verification Strip: 96px, 48px, 32px, 24px */}
              <div
                className={`rounded-2xl border p-4 space-y-3 ${
                  surface === 'dark'
                    ? 'bg-slate-950 border-slate-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {isBn ? 'সাইজ ভেরিফিকেশন (SVG)' : 'Size Verification (SVG)'}
                </div>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  {PREVIEW_SIZES.map(sz => (
                    <div key={sz} className="flex flex-col items-center gap-1.5">
                      <MarketBdBadgeIcon type={type} size={sz} />
                      <span className="text-[10px] font-bold tabular-nums text-slate-500 dark:text-slate-400">
                        {sz}px
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Live Badge Lockup Row (Icon Beside Name) */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-3">
                  <MarketBdBadge type={type} size="sm" language="en" variant="inline" />
                  <MarketBdBadge type={type} size="md" language="bn" variant="soft" />
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  <span>{def.androidDrawable}.xml</span>
                </span>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
};
