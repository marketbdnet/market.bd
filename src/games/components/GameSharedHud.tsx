import React, { useState } from 'react';
import {
  ArrowLeft,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GameCatalogEntry, GameState } from '../types';
import { useGameZone } from '../context/GameContext';
import { MarketBdGamesShieldLogo } from './GameBrandIcons';

interface GameSharedHudProps {
  game: GameCatalogEntry;
  score: number;
  bestScore: number;
  level: number;
  modeLabel: string;
  gameState: GameState;
  onTogglePause?: () => void;
  onRestart?: () => void;
}

export const GameSharedHud: React.FC<GameSharedHudProps> = ({
  game,
  score,
  bestScore,
  level,
  modeLabel,
  gameState,
  onTogglePause,
  onRestart,
}) => {
  const {
    language,
    navigateToLobby,
    player,
    openSignIn,
    brandLogoUrl,
    isMuted,
    toggleMute,
  } = useGameZone();
  const [showControlsHelp, setShowControlsHelp] = useState(false);

  const isPlayingOrPaused = gameState === 'PLAYING' || gameState === 'PAUSED';

  return (
    <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-2.5 sm:p-3 text-white shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Back to Hub + Identity */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={navigateToLobby}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-black border border-slate-700 transition cursor-pointer shrink-0 active:scale-95"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#FFD000]" />
            <span>{language === 'bn' ? 'গেমস হাব' : 'Lobby'}</span>
          </button>

          <MarketBdGamesShieldLogo logoUrl={brandLogoUrl} size="sm" />

          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-black text-white truncate">
              {language === 'bn' ? game.titleBn : game.titleEn}
            </h2>
            <p className="text-[10px] text-emerald-400 font-bold truncate">
              {modeLabel} • {language === 'bn' ? `লেভেল ${level}` : `LVL ${level}`}
            </p>
          </div>
        </div>

        {/* Center: Scoreboard */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="px-3 py-1 rounded-xl bg-slate-950 border border-slate-800 text-center min-w-[72px]">
            <div className="text-[9px] uppercase tracking-wider font-bold text-slate-400">
              {language === 'bn' ? 'স্কোর' : 'Score'}
            </div>
            <div className="text-sm sm:text-base font-black text-emerald-400 tabular-nums">
              {score}
            </div>
          </div>

          <div className="px-3 py-1 rounded-xl bg-slate-950 border border-amber-500/30 text-center min-w-[72px]">
            <div className="text-[9px] uppercase tracking-wider font-bold text-amber-300 flex items-center justify-center gap-1">
              <Trophy className="w-2.5 h-2.5" />
              <span>{language === 'bn' ? 'সেরা' : 'Best'}</span>
            </div>
            <div className="text-sm sm:text-base font-black text-[#FFD000] tabular-nums">
              {Math.max(score, bestScore)}
            </div>
          </div>
        </div>

        {/* Right: Controls & Player */}
        <div className="flex items-center gap-1.5">
          {player.isGuest ? (
            <button
              type="button"
              onClick={openSignIn}
              className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold transition cursor-pointer"
              title={language === 'bn' ? 'সাইন ইন করুন' : 'Sign in with MarketBD account'}
            >
              <User className="w-3.5 h-3.5 text-amber-400" />
              <span>{language === 'bn' ? 'গেস্ট' : 'Guest'}</span>
            </button>
          ) : (
            <div className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold max-w-[130px]">
              <User className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{player.displayName}</span>
            </div>
          )}

          {isPlayingOrPaused && onTogglePause && (
            <button
              type="button"
              onClick={onTogglePause}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition cursor-pointer active:scale-95"
              title={
                gameState === 'PAUSED'
                  ? language === 'bn'
                    ? 'চালু করুন'
                    : 'Resume'
                  : language === 'bn'
                  ? 'বিরতি (Pause)'
                  : 'Pause'
              }
              aria-label={gameState === 'PAUSED' ? 'Resume game' : 'Pause game'}
            >
              {gameState === 'PAUSED' ? (
                <Play className="w-4 h-4 text-emerald-400" />
              ) : (
                <Pause className="w-4 h-4 text-amber-300" />
              )}
            </button>
          )}

          {onRestart && gameState !== 'TITLE_MENU' && (
            <button
              type="button"
              onClick={onRestart}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition cursor-pointer active:scale-95"
              title={language === 'bn' ? 'পুনরায় শুরু' : 'Restart'}
              aria-label="Restart game"
            >
              <RotateCcw className="w-4 h-4 text-sky-400" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition cursor-pointer active:scale-95"
            title={
              isMuted
                ? language === 'bn'
                  ? 'সাউন্ড চালু করুন'
                  : 'Unmute Audio'
                : language === 'bn'
                ? 'সাউন্ড মিউট করুন'
                : 'Mute Audio'
            }
            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowControlsHelp((prev) => !prev)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition cursor-pointer active:scale-95"
            title={language === 'bn' ? 'কন্ট্রোল গাইড' : 'Controls Guide'}
            aria-label="Toggle controls guide"
          >
            <HelpCircle className="w-4 h-4 text-slate-300" />
          </button>
        </div>
      </div>

      {showControlsHelp && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-300">
          <p className="leading-relaxed">
            <span className="font-black text-[#FFD000] mr-1.5">
              {language === 'bn' ? 'কন্ট্রোল:' : 'Controls:'}
            </span>
            {language === 'bn' ? game.controlsSummaryBn : game.controlsSummaryEn}
          </p>
          <button
            type="button"
            onClick={() => setShowControlsHelp(false)}
            className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer shrink-0"
            aria-label="Close controls guide"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
