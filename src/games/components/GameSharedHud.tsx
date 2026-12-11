import React, { useState } from 'react';
import {
  ArrowLeft,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GameCatalogEntry } from '../types';
import { useGameZone } from '../context/GameContext';
import { GameIconBySlug, BrandLogoAvatar } from './GameBrandIcons';

interface GameSharedHudProps {
  game: GameCatalogEntry;
  subtitle: string;
  primaryMetricLabel?: string;
  primaryMetricValue?: string | number;
  secondaryMetricLabel?: string;
  secondaryMetricValue?: string | number;
  isPaused?: boolean;
  onTogglePause?: () => void;
  onRestart?: () => void;
  onExitToLobby?: () => void;
}

export const GameSharedHud: React.FC<GameSharedHudProps> = ({
  game,
  subtitle,
  primaryMetricLabel = 'Score',
  primaryMetricValue,
  secondaryMetricLabel,
  secondaryMetricValue,
  isPaused = false,
  onTogglePause,
  onRestart,
  onExitToLobby,
}) => {
  const { navigateToLobby, isMuted, toggleMute, brandLogoUrl } = useGameZone();
  const [showControlsHelp, setShowControlsHelp] = useState(false);

  return (
    <div
      className={`bg-gradient-to-r ${game.themeSurfaceClass} border-2 border-white/30 rounded-2xl p-2.5 sm:p-3 text-white shadow-[0_1px_0_rgba(255,255,255,0.28)_inset,0_12px_28px_rgba(15,23,42,0.4)]`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onExitToLobby || navigateToLobby}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/35 hover:bg-black/50 text-white text-xs font-bold border border-white/25 transition cursor-pointer shrink-0 active:scale-95"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-yellow-300" />
            <span>Exit</span>
          </button>

          <BrandLogoAvatar src={brandLogoUrl} className="w-10 h-10 shrink-0" />
          <GameIconBySlug
            slug={game.slug}
            logoUrl={brandLogoUrl}
            showBrandSeal={false}
            className="w-9 h-9 shrink-0 hidden sm:inline-flex"
          />

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs sm:text-sm font-black text-white truncate">{game.name}</h2>
              <span className="text-[10px] font-black text-yellow-200">
                · <span className="text-red-400">M</span>arketBD
              </span>
            </div>
            <p className="text-[11px] text-white/85 font-medium truncate">{subtitle}</p>
          </div>
        </div>

        {(primaryMetricValue !== undefined || secondaryMetricValue !== undefined) && (
          <div className="flex items-center gap-2">
            {primaryMetricValue !== undefined && (
              <div className="px-3 py-1 rounded-xl bg-black/35 border border-emerald-300/50 text-center min-w-[68px] shadow-[0_1px_0_rgba(255,255,255,0.16)_inset]">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-white/90">
                  {primaryMetricLabel}
                </div>
                <div className="text-sm font-black text-lime-300 tabular-nums">
                  {primaryMetricValue}
                </div>
              </div>
            )}

            {secondaryMetricValue !== undefined && secondaryMetricLabel && (
              <div className="px-3 py-1 rounded-xl bg-black/35 border border-yellow-300/50 text-center min-w-[68px] shadow-[0_1px_0_rgba(255,255,255,0.16)_inset]">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-yellow-200 flex items-center justify-center gap-1">
                  <Trophy className="w-2.5 h-2.5" />
                  <span>{secondaryMetricLabel}</span>
                </div>
                <div className="text-sm font-black text-yellow-300 tabular-nums">
                  {secondaryMetricValue}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {onTogglePause && (
            <button
              type="button"
              onClick={onTogglePause}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition cursor-pointer active:scale-95"
              title={isPaused ? 'Resume' : 'Pause'}
              aria-label={isPaused ? 'Resume game' : 'Pause game'}
            >
              {isPaused ? (
                <Play className="w-4 h-4 text-emerald-400" />
              ) : (
                <Pause className="w-4 h-4 text-amber-300" />
              )}
            </button>
          )}

          {onRestart && (
            <button
              type="button"
              onClick={onRestart}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition cursor-pointer active:scale-95"
              title="Restart"
              aria-label="Restart game"
            >
              <RotateCcw className="w-4 h-4 text-sky-400" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition cursor-pointer active:scale-95"
            title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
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
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition cursor-pointer active:scale-95"
            title="Controls"
            aria-label="Toggle controls guide"
          >
            <HelpCircle className="w-4 h-4 text-neutral-200" />
          </button>
        </div>
      </div>

      {showControlsHelp && (
        <div className="mt-2.5 pt-2.5 border-t border-white/10 flex items-center justify-between gap-3 text-xs text-neutral-200">
          <p className="leading-relaxed">
            <span className="font-bold text-amber-300 mr-1.5">Controls:</span>
            {game.controlsSummary}
          </p>
          <button
            type="button"
            onClick={() => setShowControlsHelp(false)}
            className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-neutral-300 hover:text-white cursor-pointer shrink-0"
            aria-label="Close controls guide"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
