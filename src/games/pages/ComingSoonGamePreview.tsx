import React from 'react';
import { ArrowLeft, CheckCircle2, Clock, Play } from 'lucide-react';
import { useGameZone } from '../context/GameContext';
import { GameCatalogEntry } from '../types';
import { GameIconBySlug, MarketBdGamesShieldLogo } from '../components/GameBrandIcons';

interface ComingSoonGamePreviewProps {
  game: GameCatalogEntry;
}

export const ComingSoonGamePreview: React.FC<ComingSoonGamePreviewProps> = ({ game }) => {
  const { language, navigateToLobby, navigateToGame, brandLogoUrl } = useGameZone();
  const plannedFeatures = language === 'bn' ? game.plannedFeaturesBn : game.plannedFeaturesEn;

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-2xl p-3 text-white">
        <button
          type="button"
          onClick={navigateToLobby}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-black border border-slate-700 transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#FFD000]" />
          <span>{language === 'bn' ? 'গেমস হাব' : 'Back to Games Hub'}</span>
        </button>

        <div className="flex items-center gap-2">
          <MarketBdGamesShieldLogo logoUrl={brandLogoUrl} size="sm" />
          <span className="text-xs font-black text-[#FFD000]">MarketBD Games</span>
        </div>
      </div>

      <div className="rounded-3xl bg-slate-950 border border-slate-800 p-6 sm:p-8 text-white shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <GameIconBySlug slug={game.slug} className="w-20 h-20 shrink-0" />
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-black">
              <Clock className="w-3.5 h-3.5" />
              <span>
                {language === 'bn'
                  ? 'শীঘ্রই আসছে • ডেভেলপমেন্ট পরিকল্পনাধীন'
                  : 'Coming Soon • Scheduled Next Phase'}
              </span>
            </span>

            <h1 className="text-2xl sm:text-3xl font-black mt-2">
              {language === 'bn' ? game.titleBn : game.titleEn}
            </h1>
            <p className="text-xs font-bold text-emerald-400 mt-0.5">
              {language === 'bn' ? game.categoryLabelBn : game.categoryLabelEn}
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-300 mt-4 leading-relaxed">
          {language === 'bn' ? game.descriptionBn : game.descriptionEn}
        </p>

        <div className="mt-6 p-4 rounded-2xl bg-slate-900 border border-slate-800">
          <h2 className="text-xs uppercase tracking-wider font-black text-[#FFD000] mb-3">
            {language === 'bn' ? 'পরিকল্পিত অরিজিনাল ফিচারসমূহ' : 'Planned Original Architecture'}
          </h2>
          <ul className="space-y-2">
            {plannedFeatures.map((feature, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-slate-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => navigateToGame('snake')}
            className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#E60000] to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-xs sm:text-sm flex items-center gap-2 shadow-lg transition active:scale-95 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>
              {language === 'bn'
                ? 'এখনই মার্কেটবিডি স্নেক খেলুন'
                : 'Play MarketBD Snake Now'}
            </span>
          </button>

          <button
            type="button"
            onClick={navigateToLobby}
            className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm border border-slate-700 transition cursor-pointer"
          >
            {language === 'bn' ? 'সব গেম দেখুন' : 'Browse All 5 Games'}
          </button>
        </div>
      </div>
    </div>
  );
};
