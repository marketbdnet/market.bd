import React from 'react';
import { ArrowLeft, CheckCircle2, Play, RotateCcw, Wifi, WifiOff } from 'lucide-react';
import { GameCatalogEntry } from '../types';
import { BrandLogoAvatar, GameIconBySlug } from './GameBrandIcons';
import { useGameZone } from '../context/GameContext';

interface GameIntroScreenProps {
  game: GameCatalogEntry;
  bestScore?: number;
  onStart: () => void;
  onBack: () => void;
}

export const GameIntroScreen: React.FC<GameIntroScreenProps> = ({
  game,
  bestScore,
  onStart,
  onBack,
}) => {
  const { brandLogoUrl } = useGameZone();
  return (
    <div className="max-w-3xl mx-auto">
      <div
        className={`rounded-3xl bg-gradient-to-br ${game.themeSurfaceClass} border border-white/20 p-6 sm:p-8 text-white shadow-[0_1px_0_rgba(255,255,255,0.18)_inset,0_22px_50px_rgba(0,0,0,0.75)]`}
      >
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black text-xs font-bold text-white border border-white/20 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-300" />
              <span>Games</span>
            </button>
            <BrandLogoAvatar src={brandLogoUrl} className="w-9 h-9" />
            <span className="text-xs font-black text-white">
              <span className="text-red-500">M</span>arketBD Games
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-200 font-semibold">
            {game.supportsOffline ? (
              <>
                <WifiOff className="w-3.5 h-3.5 text-emerald-400" />
                <span>Offline Ready</span>
              </>
            ) : (
              <>
                <Wifi className="w-3.5 h-3.5 text-sky-400" />
                <span>Online</span>
              </>
            )}
          </div>
        </div>

        <div className="relative rounded-2xl overflow-hidden aspect-[16/7] mb-5 border border-white/20 bg-black shadow-xl">
          <img
            src={`/assets/games/${game.slug}.webp`}
            alt={game.name}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent" />
          <div className="absolute top-3 left-3">
            <BrandLogoAvatar src={brandLogoUrl} className="w-10 h-10" />
          </div>
          <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <GameIconBySlug slug={game.slug} logoUrl={brandLogoUrl} className="w-14 h-14 shrink-0" />
              <div>
                <div className="text-xs font-bold text-amber-300">
                  {game.categoryLabel}
                  {typeof bestScore === 'number' && bestScore > 0 ? ` · Best: ${bestScore}` : ''}
                </div>
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  {game.name}
                </h1>
              </div>
            </div>
          </div>
        </div>

        <p className="text-sm text-neutral-100 leading-relaxed max-w-xl">
          {game.description}
        </p>

        <div className="mt-6 pt-5 border-t border-white/15">
          <h2 className="text-xs uppercase tracking-wider font-black text-amber-300 mb-3">
            How to Play
          </h2>
          <ul className="space-y-2">
            {game.rules.map((rule, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-neutral-100">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-neutral-300 mt-3">
            <span className="font-bold text-white">Controls:</span> {game.controlsSummary}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="px-7 py-3.5 rounded-2xl bg-gradient-to-b from-yellow-300 to-amber-500 hover:brightness-105 text-slate-950 font-black text-sm flex items-center gap-2 border-2 border-yellow-100 shadow-[0_1px_0_rgba(255,255,255,0.65)_inset,0_10px_24px_rgba(245,158,11,0.45)] transition active:scale-95 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-slate-950" />
            <span>Start</span>
          </button>

          <button
            type="button"
            onClick={onBack}
            className="px-5 py-3.5 rounded-2xl bg-blue-950/75 hover:bg-blue-900 text-white font-bold text-xs sm:text-sm border border-white/30 transition cursor-pointer"
          >
            Back to Games
          </button>
        </div>
      </div>
    </div>
  );
};

interface GameOverBannerProps {
  title: string;
  subtitle: string;
  stats: { label: string; value: string | number }[];
  onPlayAgain: () => void;
  onChangeMode: () => void;
  onExit: () => void;
  playAgainLabel?: string;
}

export const GameOverPanel: React.FC<GameOverBannerProps> = ({
  title,
  subtitle,
  stats,
  onPlayAgain,
  onChangeMode,
  onExit,
  playAgainLabel = 'Play Again',
}) => {
  const { brandLogoUrl } = useGameZone();
  return (
    <div className="w-full max-w-md mx-auto rounded-3xl bg-gradient-to-b from-[#1d4ed8] via-[#1e3a8a] to-[#0f172a] border-2 border-yellow-300 p-6 text-center text-white shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_25px_55px_rgba(15,23,42,0.85)]">
      <div className="flex justify-center mb-3">
        <BrandLogoAvatar src={brandLogoUrl} className="w-14 h-14" />
      </div>
      <h3 className="text-2xl font-black text-white drop-shadow-sm">{title}</h3>
      <p className="text-xs sm:text-sm text-yellow-300 font-bold mt-1">{subtitle}</p>

      {stats.length > 0 && (
        <div
          className={`grid gap-2 mt-5 ${
            stats.length >= 3 ? 'grid-cols-3' : stats.length === 2 ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {stats.map((st, idx) => (
            <div key={idx} className="p-2.5 rounded-xl bg-blue-950/80 border border-sky-300/35">
              <div className="text-[11px] text-sky-200 font-semibold">{st.label}</div>
              <div className="text-base sm:text-lg font-black text-yellow-300 tabular-nums mt-0.5">
                {st.value}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2 mt-5">
        <button
          type="button"
          onClick={onPlayAgain}
          className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-b from-yellow-300 to-amber-500 hover:brightness-105 text-slate-950 font-black text-sm flex items-center justify-center gap-2 border border-yellow-100 shadow-lg transition active:scale-95 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>{playAgainLabel}</span>
        </button>
        <button
          type="button"
          onClick={onChangeMode}
          className="py-3 px-4 rounded-xl bg-blue-800/80 hover:bg-blue-700 text-white font-bold text-xs border border-sky-300/40 transition cursor-pointer"
        >
          Modes
        </button>
      </div>

      <button
        type="button"
        onClick={onExit}
        className="mt-3 text-xs font-bold text-sky-200 hover:text-white underline underline-offset-4 cursor-pointer"
      >
        Exit to Games
      </button>
    </div>
  );
};
