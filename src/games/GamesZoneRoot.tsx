import React, { useEffect, useState } from 'react';
import { GameLoadingScreen } from './components/GameLoadingScreen';
import { GameProvider, useGameZone } from './context/GameContext';
import { GamesLobbyPage } from './pages/GamesLobbyPage';
import { isGameCached, loadGameModule } from './services/gameLoader';
import { GameSlug } from './types';

function resolveComponentFromModule(slug: GameSlug, mod: any): React.ComponentType {
  switch (slug) {
    case 'ludo':
      return mod.LudoGame || mod.default;
    case 'chess':
      return mod.ChessGame || mod.default;
    case 'racing':
      return mod.RacingGame || mod.default;
    case 'snake':
      return mod.MarketBdSnakeGame || mod.default;
    case 'puzzle':
      return mod.PuzzleGame || mod.default;
  }
}

const LazySelectedGameView: React.FC<{ slug: GameSlug }> = ({ slug }) => {
  const [LoadedComponent, setLoadedComponent] = useState<React.ComponentType | null>(null);
  const [progress, setProgress] = useState<number>(() => (isGameCached(slug) ? 100 : 25));
  const [statusText, setStatusText] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');

  useEffect(() => {
    let active = true;
    setLoadedComponent(null);
    setLoadError('');
    setProgress(isGameCached(slug) ? 100 : 25);

    loadGameModule(slug, (pct, msg) => {
      if (!active) return;
      setProgress(pct);
      setStatusText(msg);
    })
      .then((mod) => {
        if (!active) return;
        const Comp = resolveComponentFromModule(slug, mod);
        if (!Comp) {
          setLoadError('Game module failed to resolve.');
          return;
        }
        setLoadedComponent(() => Comp);
      })
      .catch(() => {
        if (!active) return;
        setLoadError('Failed to load game module. Check connection and retry.');
      });

    return () => {
      active = false;
    };
  }, [slug]);

  if (loadError) {
    return (
      <div className="min-h-[320px] rounded-2xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center p-6 text-center text-white">
        <p className="text-sm font-bold text-rose-400">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!LoadedComponent) {
    return <GameLoadingScreen slug={slug} progress={progress} statusText={statusText} />;
  }

  return <LoadedComponent />;
};

const GamesZoneContent: React.FC = () => {
  const { activeSlug } = useGameZone();

  if (!activeSlug) {
    return <GamesLobbyPage />;
  }

  return <LazySelectedGameView slug={activeSlug} />;
};

export const GamesZoneRoot: React.FC = () => {
  return (
    <GameProvider>
      <GamesZoneContent />
    </GameProvider>
  );
};

export default GamesZoneRoot;
