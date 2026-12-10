import { GameSlug } from '../types';

const loadedGameChunks = new Set<GameSlug>();
const inFlightLoads = new Map<GameSlug, Promise<unknown>>();

export function isGameCached(slug: GameSlug): boolean {
  return loadedGameChunks.has(slug);
}

export function getGameImporter(slug: GameSlug): () => Promise<any> {
  switch (slug) {
    case 'ludo':
      return () => import('../ludo/LudoGame');
    case 'chess':
      return () => import('../chess/ChessGame');
    case 'racing':
      return () => import('../racing/RacingGame');
    case 'snake':
      return () => import('../snake/MarketBdSnakeGame');
    case 'puzzle':
      return () => import('../puzzle/PuzzleGame');
  }
}

export async function loadGameModule(
  slug: GameSlug,
  onProgress?: (percent: number, stageLabel: string) => void
): Promise<any> {
  const existingPromise = inFlightLoads.get(slug);
  if (existingPromise) {
    return existingPromise;
  }

  if (loadedGameChunks.has(slug)) {
    onProgress?.(100, 'Ready');
  } else {
    onProgress?.(25, `Downloading ${slug} module...`);
  }

  const promise = (async () => {
    const mod = await getGameImporter(slug)();
    onProgress?.(75, 'Preparing board & controls...');
    loadedGameChunks.add(slug);
    onProgress?.(100, 'Ready');
    return mod;
  })();

  inFlightLoads.set(slug, promise);
  try {
    return await promise;
  } finally {
    inFlightLoads.delete(slug);
  }
}

export function preloadGameOnIntent(slug: GameSlug): void {
  if (loadedGameChunks.has(slug) || inFlightLoads.has(slug)) return;
  void loadGameModule(slug).catch(() => {});
}
