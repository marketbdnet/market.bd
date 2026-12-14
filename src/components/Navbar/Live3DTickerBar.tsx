import React, { useState } from 'react';
import { useMarket } from '../../context/MarketContext';
import { isAndroidAppEnvironment } from '../../utils/platformDetection';
import {
  Megaphone,
  ShieldAlert,
  Sparkles,
  Flame,
  Zap,
  Smartphone,
  Download
} from 'lucide-react';

export const Live3DTickerBar: React.FC = () => {
  const { systemNotice, language, openInstallAppModal } = useMarket();
  const [isPaused, setIsPaused] = useState(false);
  const isAndroidApp = React.useMemo(() => isAndroidAppEnvironment(), []);

  if (!systemNotice || systemNotice.isEnabled === false) {
    return null;
  }

  // Compile active ticker items (alternating Bangla & English)
  const tickerItems: { id: string; type: 'app' | 'promo' | 'fraud' | 'custom' | 'general'; textBn: string; textEn: string; icon: React.ReactNode; badgeBn: string; badgeEn: string; color: string; onClick?: () => void }[] = [];

  // 0. Android APK & iPhone (iOS) App Download Promo Ticker Item
  if (systemNotice.showAppPromo !== false) {
    tickerItems.push({
      id: 'app-download',
      type: 'app',
      textBn:
        systemNotice.appPromoBn ||
        '📱 মার্কেটবিডি অফিসিয়াল অ্যান্ড্রয়েড (APK) ও আইফোন (iPhone) অ্যাপ এখনই ফ্রিতে ডাউনলোড ও ইনস্টল করুন! ১-ক্লিকে পান ৫ গুণ দ্রুত কেনাবেচার অভিজ্ঞতা।',
      textEn:
        systemNotice.appPromoEn ||
        '📱 Download MarketBD Official Android (APK) & iPhone (iOS) App for Free! 1-Click Install for 5x faster trading.',
      icon: <Smartphone className="w-4 h-4 text-emerald-300 animate-bounce" />,
      badgeBn: '📱 APK ও আইফোন অ্যাপ',
      badgeEn: '📱 APK & IPHONE APP',
      color: 'from-emerald-600 to-teal-600',
      onClick: openInstallAppModal
    });
  }

  // 1. Encouragement to post ads (বিজ্ঞাপন দেওয়ার উৎসাহমূলক বার্তা)
  if (systemNotice.showAdPromo !== false) {
    tickerItems.push({
      id: 'promo',
      type: 'promo',
      textBn: systemNotice.adPromoBn || '🚀 আপনার যেকোনো অব্যবহৃত বা নতুন পণ্য দ্রুত বিক্রি করতে আজই ১০০% ফ্রিতে বিজ্ঞাপন পোস্ট করুন! হাজারো প্রকৃত ক্রেতার কাছে সহজেই পৌঁছান।',
      textEn: systemNotice.adPromoEn || '🚀 Sell your new or used items faster! Post your ad for 100% FREE today and reach thousands of verified buyers instantly!',
      icon: <Sparkles className="w-4 h-4 text-amber-300 animate-spin-slow" />,
      badgeBn: 'বিজ্ঞাপন সেল ধামাকা',
      badgeEn: 'POST & SELL FAST',
      color: 'from-amber-500 to-yellow-500'
    });
  }

  // 2. Fraud Warning & Caution (প্রতারক থেকে দূরে থাকার সতর্কতা)
  if (systemNotice.showFraudWarning !== false) {
    tickerItems.push({
      id: 'fraud',
      type: 'fraud',
      textBn: systemNotice.fraudWarningBn || '🛡️ প্রতারক হতে সতর্ক থাকুন: পণ্য ও আসল কাগজপত্র সরাসরি না দেখে বা পরীক্ষা না করে কাউকে অগ্রিম কুরিয়ার/বিকাশ/নগদে টাকা পাঠাবেন না!',
      textEn: systemNotice.fraudWarningEn || '🛡️ Fraud Alert: Never pay money in advance or send bKash/Nagad without verifying the product & documents in person!',
      icon: <ShieldAlert className="w-4 h-4 text-red-400 animate-pulse" />,
      badgeBn: 'নিরাপত্তা সতর্কতা',
      badgeEn: 'FRAUD WARNING',
      color: 'from-red-600 to-rose-600'
    });
  }

  // 3. Custom Written Notice / Announcement (কাস্টম বিজ্ঞাপন বা বার্তা)
  if (systemNotice.showCustomNotice !== false && (systemNotice.customNoticeBn || systemNotice.customNoticeEn)) {
    tickerItems.push({
      id: 'custom',
      type: 'custom',
      textBn: systemNotice.customNoticeBn || '🔥 বিশেষ অফার: ভেরিফায়েড বিজনেস শপ একাউন্ট খুললেই পাচ্ছেন ৩টি প্রিমিয়াম ফেভারিট টপ অ্যাড প্রমোশন একদম ফ্রি!',
      textEn: systemNotice.customNoticeEn || '🔥 Special Offer: Register a Verified Business Shop today and enjoy 3 FREE Top Ad Promotions!',
      icon: <Flame className="w-4 h-4 text-cyan-300 animate-bounce" />,
      badgeBn: 'অফিসিয়াল অফার',
      badgeEn: 'OFFICIAL NOTICE',
      color: 'from-cyan-500 to-blue-600'
    });
  }

  // Fallback if none enabled
  if (tickerItems.length === 0 && systemNotice.noticeBn) {
    tickerItems.push({
      id: 'general',
      type: 'general',
      textBn: systemNotice.noticeBn,
      textEn: systemNotice.noticeEn || systemNotice.noticeBn,
      icon: <Megaphone className="w-4 h-4 text-emerald-300" />,
      badgeBn: 'লাইভ নোটিশ',
      badgeEn: 'LIVE NOTICE',
      color: 'from-emerald-500 to-teal-600'
    });
  }

  // Calculate speed duration (calm, easy-to-read pace)
  const animDuration = systemNotice.scrollSpeed === 'slow'
    ? '360s'
    : systemNotice.scrollSpeed === 'fast'
      ? '165s'
      : '260s';

  return (
    <div className="w-full relative z-30 select-none overflow-hidden my-1">
      {/* 3D Glowing Neon Container */}
      <div className="relative bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-y-2 border-emerald-500 shadow-[0_8px_30px_rgba(16,185,129,0.4)] py-2 sm:py-2.5 px-3 sm:px-4 flex items-center justify-between gap-3 overflow-hidden rounded-2xl mx-2 sm:mx-4 my-1 group">
        
        {/* Glowing Background Overlay & 3D Gloss Effect */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-emerald-500/20 via-pink-500/10 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-emerald-300/80 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-[1.5px] bg-gradient-to-r from-transparent via-pink-400/70 to-transparent" />

        {/* LIVE Indicator Badge (Left Side Sticky) */}
        <div
          onClick={() => setIsPaused(!isPaused)}
          className="shrink-0 z-20 flex items-center gap-1.5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white px-2.5 py-1 rounded-xl shadow-[0_4px_14px_rgba(5,150,105,0.6)] border border-emerald-300/50 text-[11px] sm:text-xs font-black uppercase tracking-wider transform hover:scale-105 transition-transform cursor-pointer"
          title={isPaused ? 'পজ করা আছে - চালু করতে ক্লিক করুন' : 'পজ করতে কারসর রাখুন বা ক্লিক করুন'}
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500 border border-white" />
          </span>
          <Zap className="w-3.5 h-3.5 text-yellow-300 fill-yellow-300 animate-pulse" />
          <span className="hidden sm:inline drop-shadow-md font-black">
            {isPaused ? (language === 'bn' ? '⏸️ পজ করা' : 'PAUSED') : (language === 'bn' ? '🔴 লাইভ' : 'LIVE')}
          </span>
        </div>

        {/* Scrolling Marquee Stream Section */}
        <div
          className="flex-1 overflow-hidden relative z-10 py-0.5 cursor-pointer"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
        >
          <div
            className={`flex items-center gap-10 whitespace-nowrap transition-all duration-300 group-hover:[animation-play-state:paused] hover:[animation-play-state:paused] ${
              isPaused ? '[animation-play-state:paused]' : ''
            } animate-marquee`}
            style={{
              display: 'inline-flex',
              minWidth: '200%',
              animationDuration: animDuration,
              animationTimingFunction: 'linear',
              animationIterationCount: 'infinite'
            }}
          >
            {/* Duplicated array for seamless 360 infinite loop */}
            {[...tickerItems, ...tickerItems, ...tickerItems].map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                onClick={item.onClick}
                className={`inline-flex items-center gap-2.5 bg-slate-900/95 hover:bg-slate-800/95 border border-slate-700/90 px-3.5 py-1 rounded-xl shadow-[inset_0_1px_2px_rgba(255,255,255,0.15),_0_4px_12px_rgba(0,0,0,0.5)] transition-all hover:scale-[1.01] transform ${
                  item.onClick ? 'cursor-pointer hover:border-emerald-400' : ''
                }`}
              >
                {/* Pill Badge */}
                <span className={`text-[10px] sm:text-xs font-black px-2 py-0.5 rounded-lg text-white bg-gradient-to-r ${item.color} shadow-md border border-white/30 uppercase tracking-wide flex items-center gap-1 shrink-0`}>
                  {item.icon}
                  <span>{language === 'bn' ? item.badgeBn : item.badgeEn}</span>
                </span>

                {/* Bangla Text */}
                <span className="text-xs sm:text-sm md:text-base font-bold text-amber-300 tracking-wide drop-shadow-md">
                  {item.textBn}
                </span>

                <span className="text-slate-600 font-black text-xs sm:text-sm mx-1">|</span>

                {/* English Text */}
                <span className="text-xs sm:text-sm md:text-base font-medium text-sky-200 tracking-wide drop-shadow-md">
                  {item.textEn}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Sticky Single APK / iOS Download Button on Right Edge of Running Banner (Website only; moved to upper Menu in Android App) */}
        {!isAndroidApp && systemNotice.showAppPromo !== false && (
          <button
            type="button"
            onClick={openInstallAppModal}
            className="shrink-0 z-20 flex items-center gap-1 bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 px-2 sm:px-2.5 py-1 rounded-xl shadow-[0_4px_14px_rgba(245,158,11,0.45)] border border-amber-200/80 text-[10.5px] sm:text-xs font-black tracking-tight transition-transform hover:scale-105 active:scale-95 cursor-pointer whitespace-nowrap"
            title="APK (Android) / IOS (Apple) Download"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span className="inline-flex items-center gap-0.5">
              <span>APK</span>
              <span className="inline-flex items-center">
                (<svg viewBox="0 0 24 24" className="w-3 h-3 inline-block mx-[1px] text-emerald-900" fill="currentColor" aria-label="Android"><path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.43 11.43 0 00-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85l1.84 3.18C4.05 10.95 2.5 13.5 2.2 16.5h19.6c-.3-3-1.85-5.55-4.2-7.02zM8.5 14c-.69 0-1.25-.56-1.25-1.25S7.81 11.5 8.5 11.5s1.25.56 1.25 1.25S9.19 14 8.5 14zm7 0c-.69 0-1.25-.56-1.25-1.25s.56-1.25 1.25-1.25 1.25.56 1.25 1.25S16.19 14 15.5 14z" /></svg>)
              </span>
              <span>/IOS</span>
              <span className="inline-flex items-center">
                (<svg viewBox="0 0 24 24" className="w-2.5 h-2.5 inline-block mx-[1px] text-slate-950" fill="currentColor" aria-label="iOS"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.08-.52 2.72-1.3z" /></svg>)
              </span>
              <span className="ml-0.5">Download</span>
            </span>
          </button>
        )}

      </div>
    </div>
  );
};
