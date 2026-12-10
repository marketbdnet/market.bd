import React, { useEffect, useState } from 'react';
import { GameSlug } from '../types';
import { getGameBySlug } from '../config/gamesCatalog';
import { GameIconBySlug, GamesHubEmblem } from './GameBrandIcons';

interface GameLoadingScreenProps {
  slug?: GameSlug | null;
  progress?: number;
  statusText?: string;
}

export const GameLoadingScreen: React.FC<GameLoadingScreenProps> = ({
  slug,
  progress,
  statusText,
}) => {
  const game = slug ? getGameBySlug(slug) : undefined;
  const [stepProgress, setStepProgress] = useState<number>(progress ?? 30);

  useEffect(() => {
    if (typeof progress === 'number') {
      setStepProgress(progress);
      return;
    }
    const t1 = window.setTimeout(() => setStepProgress(65), 80);
    const t2 = window.setTimeout(() => setStepProgress(90), 220);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [progress]);

  const widthClass =
    stepProgress >= 95
      ? 'w-full'
      : stepProgress >= 75
      ? 'w-5/6'
      : stepProgress >= 50
      ? 'w-2/3'
      : 'w-1/3';

  return (
    <div className="min-h-[360px] rounded-2xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center p-6 text-center shadow-xl">
      <div className="mb-3">
        {game ? (
          <GameIconBySlug slug={game.slug} className="w-14 h-14" />
        ) : (
          <GamesHubEmblem className="w-12 h-12" />
        )}
      </div>

      <h2 className="text-lg font-black tracking-tight text-white">
        {game ? game.name : 'Games'}
      </h2>

      <p className="text-xs text-slate-400 mt-1 font-medium">
        {statusText || (game ? `Loading ${game.name} module...` : 'Loading Games...')}
      </p>

      <div className="w-48 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-4">
        <div
          className={`h-full ${widthClass} bg-emerald-500 rounded-full transition-all duration-200`}
        />
      </div>

      <span className="text-[11px] font-bold text-slate-400 tabular-nums mt-2">
        {Math.min(100, Math.round(stepProgress))}%
      </span>
    </div>
  );
};
