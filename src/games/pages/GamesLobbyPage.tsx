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

const CARD_THEME: Record<string, { shell: string; tagline: string; cta: string }> = {
  ludo: {
    shell: 'from-blue-600 via-indigo-700 to-blue-950 border-yellow-300/65 hover:border-yellow-200',
    tagline: 'text-yellow-300',
    cta: 'from-yellow-300 to-amber-500 text-slate-950 border-yellow-100',
  },
  puzzle: {
    shell: 'from-sky-500 via-pink-500 to-rose-700 border-pink-200/75 hover:border-yellow-200',
    tagline: 'text-yellow-200',
    cta: 'from-yellow-300 to-amber-500 text-slate-950 border-yellow-100',
  },
  snake: {
    shell: 'from-emerald-500 via-teal-700 to-emerald-950 border-emerald-200/65 hover:border-yellow-200',
    tagline: 'text-lime-200',
    cta: 'from-lime-300 to-emerald-500 text-slate-950 border-lime-100',
  },
  racing: {
    shell: 'from-sky-500 via-blue-700 to-indigo-950 border-cyan-200/65 hover:border-yellow-200',
    tagline: 'text-cyan-200',
    cta: 'from-amber-300 to-orange-500 text-slate-950 border-yellow-100',
  },
  chess: {
    shell: 'from-amber-600 via-amber-800 to-slate-900 border-amber-200/65 hover:border-yellow-200',
    tagline: 'text-amber-200',
    cta: 'from-yellow-300 to-amber-500 text-slate-950 border-yellow-100',
  },
};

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
      <section className="rounded-3xl bg-gradient-to-r from-[#1d4ed8] via-[#2563eb] to-[#0284c7] border-2 border-yellow-300/65 p-5 sm:p-6 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_20px_50px_rgba(30,58,138,0.45)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <GamesHubEmblem logoUrl={brandLogoUrl} className="w-12 h-12 shrink-0" />
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white drop-shadow-sm">
                Games
              </h1>
              <p className="text-xs sm:text-sm text-sky-100 font-medium mt-0.5">
                3D Gaming Studio · Ludo · Chess · Racing · Snake · Puzzle
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {player.isGuest ? (
              <button
                type="button"
                onClick={openSignIn}
                className="px-3.5 py-2 rounded-xl bg-blue-950/70 hover:bg-blue-900 border border-sky-200/40 text-xs font-bold text-white transition cursor-pointer"
              >
                Sign In (Optional)
              </button>
            ) : (
              <span className="px-3 py-2 rounded-xl bg-emerald-500/25 border border-emerald-200/60 text-xs font-bold text-emerald-100">
                {player.displayName}
              </span>
            )}

            <button
              type="button"
              onClick={toggleMute}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-950/70 hover:bg-blue-900 border border-sky-200/40 text-xs font-bold text-white transition cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-300" />
              ) : (
                <Volume2 className="w-4 h-4 text-lime-300" />
              )}
              <span>{isMuted ? 'Muted' : 'Sound On'}</span>
            </button>

            <button
              type="button"
              onClick={exitGamesZone}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-b from-yellow-300 to-amber-500 hover:brightness-105 border border-yellow-100 text-xs font-black text-slate-950 transition cursor-pointer shadow-sm"
            >
              <ArrowLeft className="w-4 h-4 text-slate-950" />
              <span>Marketplace</span>
            </button>
          </div>
        </div>
      </section>

      {/* All 5 Playable 3D Games */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {catalog.map((game) => {
          const best = personalStats.bestScoresByGame[game.slug];
          const theme = CARD_THEME[game.slug] || CARD_THEME.ludo;

          return (
            <div
              key={game.slug}
              onMouseEnter={() => preloadGameOnIntent(game.slug)}
              onFocus={() => preloadGameOnIntent(game.slug)}
              onClick={() => navigateToGame(game.slug)}
              className={`group rounded-3xl border-2 bg-gradient-to-b ${theme.shell} overflow-hidden text-white flex flex-col justify-between transition shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_18px_42px_rgba(15,23,42,0.42)] cursor-pointer`}
            >
              <div>
                {/* Full-bleed 3D Cover Thumbnail + Official Logo Seal */}
                <div className="relative aspect-video w-full overflow-hidden bg-sky-900">
                  <img
                    src={`/assets/games/${game.slug}.webp`}
                    alt={game.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/60 via-black/15 to-transparent" />
                  <div className="absolute top-3 left-3">
                    <BrandLogoAvatar src={brandLogoUrl} className="w-9 h-9" />
                  </div>
                  <div className="absolute bottom-2.5 right-3">
                    <GameIconBySlug
                      slug={game.slug}
                      logoUrl={brandLogoUrl}
                      showBrandSeal={false}
                      className="w-11 h-11 drop-shadow-lg"
                    />
                  </div>
                </div>

                <div className="px-5 pt-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xl font-black text-white drop-shadow-sm">{game.name}</h2>
                    <span className="text-[11px] font-bold text-white/85">
                      {game.categoryLabel}
                    </span>
                  </div>
                  <p className={`text-xs font-bold mt-0.5 ${theme.tagline}`}>{game.tagline}</p>
                  <p className="text-xs text-white/90 mt-2 leading-relaxed">{game.description}</p>
                </div>
              </div>

              <div className="px-5 pb-5 mt-4 pt-3 border-t border-white/20 flex items-center justify-between gap-3">
                <div className="text-xs font-bold text-white/90 flex items-center gap-1">
                  {typeof best === 'number' && best > 0 ? (
                    <>
                      <Trophy className="w-3.5 h-3.5 text-yellow-300" />
                      <span className="text-yellow-200 tabular-nums">Best: {best}</span>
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
                  className={`px-5 py-2.5 rounded-xl bg-gradient-to-b ${theme.cta} hover:brightness-105 font-black text-xs flex items-center gap-1.5 border shadow-md transition active:scale-95 cursor-pointer`}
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
        <section className="rounded-2xl bg-gradient-to-b from-[#1e3a8a] to-[#0f172a] border-2 border-sky-300/40 p-4 sm:p-5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-yellow-300" />
              <h3 className="text-sm font-black">Recent Results</h3>
            </div>
            <button
              type="button"
              onClick={clearPersonalStats}
              className="flex items-center gap-1 text-xs font-bold text-sky-200 hover:text-rose-300 transition cursor-pointer"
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
                  className="p-3 rounded-xl bg-blue-950/75 border border-sky-300/30 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-black text-white truncate">
                      {entry ? entry.name : run.slug}
                    </div>
                    <div className="text-[11px] text-sky-200 mt-0.5">
                      {run.difficulty} · Lvl {run.level}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black text-yellow-300 tabular-nums">
                      {run.score}
                    </div>
                    <div className="text-[11px] text-sky-200 tabular-nums">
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
