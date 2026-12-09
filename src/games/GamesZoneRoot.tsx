import React, { Suspense } from 'react';
import { getGameBySlug } from './config/gamesCatalog';
import { GameLoadingScreen } from './components/GameLoadingScreen';
import { GameProvider, useGameZone } from './context/GameContext';
import { ComingSoonGamePreview } from './pages/ComingSoonGamePreview';
import { GamesLobbyPage } from './pages/GamesLobbyPage';

const LazyMarketBdSnakeGame = React.lazy(async () => {
  const mod = await import('./snake/MarketBdSnakeGame');
  return { default: mod.MarketBdSnakeGame };
});

const GamesZoneContent: React.FC = () => {
  const { activeSlug, language } = useGameZone();

  if (!activeSlug) {
    return <GamesLobbyPage />;
  }

  if (activeSlug === 'snake') {
    return (
      <Suspense fallback={<GameLoadingScreen language={language} />}>
        <LazyMarketBdSnakeGame />
      </Suspense>
    );
  }

  const upcomingGame = getGameBySlug(activeSlug);
  if (!upcomingGame) {
    return <GamesLobbyPage />;
  }

  return <ComingSoonGamePreview game={upcomingGame} />;
};

export const GamesZoneRoot: React.FC = () => {
  return (
    <GameProvider>
      <GamesZoneContent />
    </GameProvider>
  );
};

export default GamesZoneRoot;
