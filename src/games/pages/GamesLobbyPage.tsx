import React from 'react';
import {
  ArrowLeft,
  History,
  Play,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getGameBySlug } from '../config/gamesCatalog';
import { useGameZone } from '../context/GameContext';
import { preloadGameOnIntent } from '../services/gameLoader';
import { BrandLogoAvatar, GameIconBySlug, GamesHubEmblem } from '../components/GameBrandIcons';

export const GamesLobbyPage: React.FC = () => {
  const {
    catalog,
    navigateToGame,
    exitGamesZone,
    player,
    openSignIn,
    brandLogoUrl,
    isMuted,
    toggleMute,
    personalStats,
    clearPersonalStats,
  } = useGameZone();

  return (
    <div className="space-y-6 pb-8">
      {/* Lobby Header with Official Brand Logo */}
      <section className="rounded-3xl bg-gradient-to-b from-[#131926] via-[#090d16] to-[#04060b] border border-amber-400/30 p-5 sm:p-6 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_50px_rgba(0,0,0,0.6)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <GamesHubEmblem logoUrl={brandLogoUrl} className="w-12 h-12 shrink-0" />
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                Games
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                3D Gaming Studio · Ludo · Chess · Racing · Snake · Puzzle
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {player.isGuest ? (
              <button
                type="button"
                onClick={openSignIn}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
              >
                Sign In (Optional)
              </button>
            ) : (
              <span className="px-3 py-2 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-xs font-bold text-emerald-300">
                {player.displayName}
              </span>
            )}

            <button
              type="button"
              onClick={toggleMute}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
              <span>{isMuted ? 'Muted' : 'Sound On'}</span>
            </button>

            <button
              type="button"
              onClick={exitGamesZone}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-slate-400" />
              <span>Marketplace</span>
            </button>
          </div>
        </div>
      </section>

      {/* All 5 Playable 3D Games */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {catalog.map((game) => {
          const best = personalStats.bestScoresByGame[game.slug];

          return (
            <div
              key={game.slug}
              onMouseEnter={() => preloadGameOnIntent(game.slug)}
              onFocus={() => preloadGameOnIntent(game.slug)}
              onClick={() => navigateToGame(game.slug)}
              className="group rounded-3xl border border-white/15 bg-gradient-to-b from-[#121826] via-[#090d16] to-[#04060b] overflow-hidden text-white flex flex-col justify-between hover:border-emerald-400/60 transition shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_16px_40px_rgba(0,0,0,0.6)] cursor-pointer"
            >
              <div>
                {/* Full-bleed 3D Cover Thumbnail + Official Logo Seal */}
                <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                  <img
                    src={`/assets/games/${game.slug}.webp`}
                    alt={game.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/20 to-transparent" />
                  <div className="absolute top-3 left-3">
                    <BrandLogoAvatar src={brandLogoUrl} className="w-9 h-9" />
                  </div>
                  <div className="absolute bottom-2.5 right-3">
                    <GameIconBySlug
                      slug={game.slug}
                      logoUrl={brandLogoUrl}
                      showBrandSeal={false}
                      className="w-10 h-10 drop-shadow-lg"
                    />
                  </div>
                </div>

                <div className="px-5 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xl font-black text-white">{game.name}</h2>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {game.categoryLabel}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-emerald-400 mt-0.5">{game.tagline}</p>
                  <p className="text-xs text-slate-300 mt-2 leading-relaxed">{game.description}</p>
                </div>
              </div>

              <div className="px-5 pb-5 mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
                <div className="text-xs font-bold text-slate-400 flex items-center gap-1">
                  {typeof best === 'number' && best > 0 ? (
                    <>
                      <Trophy className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-amber-300 tabular-nums">Best: {best}</span>
                    </>
                  ) : (
                    <span>3D · {game.supportsOffline ? 'Offline & Online' : 'Online'}</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigateToGame(game.slug);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md transition active:scale-95 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-slate-950" />
                  <span>Play</span>
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Personal Saved Scores (only shown from real played sessions) */}
      {personalStats.recentRuns.length > 0 && (
        <section className="rounded-2xl bg-gradient-to-b from-[#121826] to-[#05080f] border border-white/15 p-4 sm:p-5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-black">Recent Results</h3>
            </div>
            <button
              type="button"
              onClick={clearPersonalStats}
              className="flex items-center gap-1 text-xs font-bold text-slate-400 hover:text-rose-400 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {personalStats.recentRuns.slice(0, 6).map((run) => {
              const entry = getGameBySlug(run.slug);
              return (
                <div
                  key={run.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white truncate">
                      {entry ? entry.name : run.slug}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {run.difficulty} · Lvl {run.level}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black text-emerald-400 tabular-nums">
                      {run.score}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {Math.max(1, Math.round(run.durationMs / 1000))}s
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
