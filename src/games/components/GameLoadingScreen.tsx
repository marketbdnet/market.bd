import React from 'react';
import { MarketBdGamesShieldLogo } from './GameBrandIcons';

export const GameLoadingScreen: React.FC<{ language?: 'bn' | 'en' }> = ({
  language = 'en',
}) => {
  return (
    <div className="min-h-[420px] rounded-3xl bg-slate-950 border border-slate-800/90 flex flex-col items-center justify-center p-8 text-center shadow-2xl">
      <div className="mb-4 animate-pulse">
        <MarketBdGamesShieldLogo size="lg" />
      </div>
      <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
        <span className="text-[#E60000]">MarketBD</span>{' '}
        <span className="text-[#FFD000]">Games</span>
      </h2>
      <p className="text-xs sm:text-sm text-slate-400 mt-1.5 font-medium">
        {language === 'bn'
          ? 'গেমিং জোন প্রস্তুত হচ্ছে...'
          : 'Loading MarketBD Gaming Arena...'}
      </p>
      <div className="w-44 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-5">
        <div className="h-full w-2/3 bg-gradient-to-r from-[#E60000] via-[#FFD000] to-emerald-500 rounded-full animate-pulse" />
      </div>
    </div>
  );
};
