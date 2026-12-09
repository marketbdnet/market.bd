import React from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Gamepad2,
  History,
  Play,
  Sparkles,
  Trash2,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getGameBySlug } from '../config/gamesCatalog';
import { useGameZone } from '../context/GameContext';
import { GameIconBySlug, MarketBdGamesShieldLogo } from '../components/GameBrandIcons';

export const GamesLobbyPage: React.FC = () => {
  const {
    language,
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

  const featuredSnake = getGameBySlug('snake')!;
  const snakeBest = personalStats.bestScoresByGame.snake ?? 0;

  return (
    <div className="space-y-6 pb-8">
      {/* Original MarketBD Games Branded Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-[#180C14] to-slate-950 border border-slate-800 p-5 sm:p-7 text-white shadow-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <MarketBdGamesShieldLogo logoUrl={brandLogoUrl} size="lg" />
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-600/20 border border-red-500/40 text-red-300 text-[11px] font-black mb-1.5">
                <Gamepad2 className="w-3.5 h-3.5 text-[#FFD000]" />
                <span>MarketBD.Net Original Gaming Zone</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                <span className="text-[#E60000]">MarketBD</span>{' '}
                <span className="text-[#FFD000]">Games</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl leading-relaxed">
                {language === 'bn'
                  ? 'MarketBD.Net-এর নিজস্ব ও অরিজিনাল গেমিং প্ল্যাটফর্ম। ওয়েবসাইট ও অ্যান্ড্রয়েড অ্যাপ—উভয় জায়গায় সরাসরি খেলুন।'
                  : 'Original arcade, puzzle, board, and racing games crafted natively for MarketBD.Net website and Android app.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {player.isGuest ? (
              <button
                type="button"
                onClick={openSignIn}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
              >
                <User className="w-4 h-4 text-[#FFD000]" />
                <span>
                  {language === 'bn' ? 'গেস্ট হিসেবে খেলছেন • সাইন ইন' : 'Playing as Guest • Sign In'}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs font-black text-emerald-300">
                <User className="w-4 h-4" />
                <span>{player.displayName}</span>
              </div>
            )}

            <button
              type="button"
              onClick={toggleMute}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
              <span>
                {isMuted
                  ? language === 'bn'
                    ? 'সাউন্ড বন্ধ'
                    : 'Muted'
                  : language === 'bn'
                  ? 'সাউন্ড চালু'
                  : 'Audio On'}
              </span>
            </button>

            <button
              type="button"
              onClick={exitGamesZone}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-slate-400" />
              <span>{language === 'bn' ? 'মার্কেটপ্লেস' : 'Marketplace'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Featured Playable Spotlight: MarketBD Snake */}
      <section className="rounded-3xl bg-slate-900 border border-emerald-500/35 p-5 sm:p-6 text-white shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <GameIconBySlug slug="snake" className="w-16 h-16 sm:w-20 sm:h-20 shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-black uppercase tracking-wide">
                  <Sparkles className="w-3 h-3" />
                  {language === 'bn' ? 'এখনই খেলুন' : 'Playable Now'}
                </span>
                <span className="text-[11px] font-bold text-slate-400">
                  {language === 'bn'
                    ? featuredSnake.categoryLabelBn
                    : featuredSnake.categoryLabelEn}
                </span>
              </div>

              <h2 className="text-xl sm:text-2xl font-black text-white">
                {language === 'bn' ? featuredSnake.titleBn : featuredSnake.titleEn}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
                {language === 'bn' ? featuredSnake.descriptionBn : featuredSnake.descriptionEn}
              </p>

              {snakeBest > 0 && (
                <div className="inline-flex items-center gap-1.5 mt-2.5 px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/30 text-[#FFD000] text-xs font-black">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>
                    {language === 'bn'
                      ? `আপনার সেরা স্কোর: ${snakeBest}`
                      : `Your Personal Best: ${snakeBest}`}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigateToGame('snake')}
            className="shrink-0 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#E60000] to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-sm shadow-[0_8px_25px_rgba(230,0,0,0.4)] border border-red-400/50 flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>{language === 'bn' ? 'স্নেক খেলুন' : 'Play Snake Now'}</span>
          </button>
        </div>
      </section>

      {/* Complete 5-Game Original Platform Catalog */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
              {language === 'bn' ? 'সকল মার্কেটবিডি গেমস (৫টি অরিজিনাল গেম)' : 'All MarketBD Games (5 Original Titles)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {language === 'bn'
                ? 'MarketBD Snake এখন লাইভ রয়েছে। বাকি ৪টি গেম পরবর্তী ধাপে যুক্ত হবে।'
                : 'MarketBD Snake is playable right now. The remaining four titles are scheduled next.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {catalog.map((game) => {
            const isPlayable = game.status === 'playable';
            const best = personalStats.bestScoresByGame[game.slug];

            return (
              <div
                key={game.slug}
                className={`rounded-2xl border p-4 flex flex-col justify-between transition shadow-sm ${
                  isPlayable
                    ? 'bg-slate-900 border-emerald-500/40 text-white hover:border-emerald-400'
                    : 'bg-white dark:bg-slate-900/90 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white hover:border-slate-400 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <GameIconBySlug slug={game.slug} className="w-14 h-14 shrink-0" />
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide border ${
                        isPlayable
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : 'bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {isPlayable
                        ? language === 'bn'
                          ? 'এখনই খেলুন'
                          : 'Playable'
                        : language === 'bn'
                        ? 'শীঘ্রই আসছে'
                        : 'Coming Soon'}
                    </span>
                  </div>

                  <h3 className="text-base font-black mt-3">
                    {language === 'bn' ? game.titleBn : game.titleEn}
                  </h3>
                  <p
                    className={`text-[11px] font-bold mt-0.5 ${
                      isPlayable ? 'text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {language === 'bn' ? game.categoryLabelBn : game.categoryLabelEn}
                  </p>
                  <p
                    className={`text-xs mt-2 leading-relaxed ${
                      isPlayable ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {language === 'bn' ? game.descriptionBn : game.descriptionEn}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    {typeof best === 'number' && best > 0 ? (
                      <>
                        <Trophy className="w-3.5 h-3.5 text-[#FFD000]" />
                        <span className="text-[#FFD000]">
                          {language === 'bn' ? `সেরা: ${best}` : `Best: ${best}`}
                        </span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? game.estimatedSessionBn : game.estimatedSessionEn}</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => navigateToGame(game.slug)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer active:scale-95 ${
                      isPlayable
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md'
                        : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {isPlayable ? (
                      <>
                        <Play className="w-3.5 h-3.5 fill-slate-950" />
                        <span>{language === 'bn' ? 'খেলুন' : 'Play Now'}</span>
                      </>
                    ) : (
                      <>
                        <span>{language === 'bn' ? 'বিস্তারিত দেখুন' : 'View Details'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Real Personal Session History (zero fake stats) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#E60000] dark:text-[#FFD000]" />
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              {language === 'bn' ? 'আপনার সাম্প্রতিক গেম রেকর্ড' : 'Your Recent Game Runs'}
            </h3>
          </div>

          {personalStats.recentRuns.length > 0 && (
            <button
              type="button"
              onClick={clearPersonalStats}
              className="flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-rose-500 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'রেকর্ড মুছুন' : 'Clear History'}</span>
            </button>
          )}
        </div>

        {personalStats.recentRuns.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            {language === 'bn'
              ? 'এখনো কোনো গেম খেলা হয়নি। উপরে মার্কেটবিডি স্নেক খেলে আপনার প্রথম স্কোর সেভ করুন!'
              : 'No saved runs yet. Play MarketBD Snake above to record your first personal score.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {personalStats.recentRuns.slice(0, 6).map((run) => {
              const entry = getGameBySlug(run.slug);
              return (
                <div
                  key={run.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                      {entry
                        ? language === 'bn'
                          ? entry.titleBn
                          : entry.titleEn
                        : run.slug}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {run.difficulty.toUpperCase()} • LVL {run.level}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {run.score}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {Math.max(1, Math.round(run.durationMs / 1000))}s
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
