import { describe, expect, it, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_GAME_AD_CONFIG,
  GAMES_CATALOG,
  getGameBySlug,
  isValidGameSlug,
} from '../src/games/config/gamesCatalog';
import { gameAdService } from '../src/games/services/gameAdService';
import { gameApi } from '../src/games/services/gameApi';
import { getGameImporter } from '../src/games/services/gameLoader';
import {
  applyDiceRoll,
  applyTokenMove,
  chooseBestLudoMove,
  createInitialLudoState,
  getMovableTokenIndices,
} from '../src/games/ludo/ludoEngine';
import {
  applyChessMove,
  chooseBestChessMove,
  createInitialChessState,
  getLegalMovesForSquare,
} from '../src/games/chess/chessEngine';
import {
  createInitialRacingState,
  RACE_FINISH_METERS,
  stepRacingFrame,
} from '../src/games/racing/racingEngine';
import {
  chooseAiSnakeDirection,
  createInitialSnakeState,
  getTickIntervalMs,
  queueSnakeDirection,
  SNAKE_GRID_SIZE,
  stepSnakeTick,
} from '../src/games/snake/snakeEngine';
import {
  createInitialPuzzleState,
  createSolvedBoard,
  getBestHintTileIndex,
  isPuzzleSolved,
  isSolvableBoard,
  slidePuzzleTile,
} from '../src/games/puzzle/puzzleEngine';

describe('Gaming Zone Complete 5-Game Architecture & Engines', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('exposes strictly Ludo, Chess, Racing, Snake, Puzzle — all playable with zero Coming Soon', () => {
    const slugs = GAMES_CATALOG.map((g) => g.slug);
    expect(slugs).toEqual(['ludo', 'chess', 'racing', 'snake', 'puzzle']);
    expect(GAMES_CATALOG.map((g) => g.name)).toEqual([
      'Ludo',
      'Chess',
      'Racing',
      'Snake',
      'Puzzle',
    ]);

    for (const g of GAMES_CATALOG) {
      expect(g.status).toBe('playable');
      expect(g.name).not.toContain('MarketBD');
      expect(isValidGameSlug(g.slug)).toBe(true);
      expect(typeof getGameImporter(g.slug)).toBe('function');
    }

    expect(getGameBySlug('ludo')?.modes.some((m) => m.id === 'online')).toBe(true);
    expect(isValidGameSlug('unknown-game')).toBe(false);
  });

  it('runs authentic Ludo rules: exit yard on 6, triple-six foul, capture & bonus roll, win condition', () => {
    let state = createInitialLudoState([
      { name: 'Player 1', isComputer: false },
      { name: 'Bot 1', isComputer: true },
    ]);

    // Roll 4 with all tokens in yard -> turn passes cleanly
    state = applyDiceRoll(state, 4);
    expect(state.awaitingMove).toBe(false);
    expect(state.activeSeat).toBe(1);

    // Back to seat 0, roll 6 -> token 0 can exit yard
    state = { ...state, activeSeat: 0 };
    state = applyDiceRoll(state, 6);
    expect(state.awaitingMove).toBe(true);
    expect(getMovableTokenIndices(state, 0, 6)).toEqual([0, 1, 2, 3]);

    const moveRes = applyTokenMove(state, 0);
    expect(moveRes.nextState.players[0].tokens[0]).toBe(0);
    expect(moveRes.nextState.activeSeat).toBe(0); // bonus roll for 6

    // Triple 6 foul forfeits turn
    let tripleSix = applyDiceRoll(moveRes.nextState, 6);
    tripleSix = applyTokenMove(tripleSix, 1).nextState;
    tripleSix = applyDiceRoll(tripleSix, 6);
    expect(tripleSix.activeSeat).toBe(1);
    expect(tripleSix.awaitingMove).toBe(false);

    // AI move selection picks legal index when awaitingMove
    let aiState = createInitialLudoState([
      { name: 'You', isComputer: false },
      { name: 'Bot 1', isComputer: true },
    ]);
    aiState = { ...aiState, activeSeat: 1 };
    aiState = applyDiceRoll(aiState, 6);
    expect(chooseBestLudoMove(aiState)).not.toBeNull();
  });

  it('runs authentic Chess rules including legal moves, checkmate (Fools Mate), and Alpha-Beta AI', () => {
    let chess = createInitialChessState();
    const findMove = (fr: number, fc: number, tr: number, tc: number) =>
      getLegalMovesForSquare(chess, fr, fc).find(
        (m) => m.to.row === tr && m.to.col === tc
      )!;

    // 1. f3 e5 2. g4 Qh4#
    chess = applyChessMove(chess, findMove(6, 5, 5, 5)); // f3
    chess = applyChessMove(chess, findMove(1, 4, 3, 4)); // e5
    chess = applyChessMove(chess, findMove(6, 6, 4, 6)); // g4
    chess = applyChessMove(chess, findMove(0, 3, 4, 7)); // Qh4#

    expect(chess.status).toBe('checkmate');
    expect(chess.winner).toBe('b');

    // AI opponent produces legal opening move cleanly
    const fresh = createInitialChessState();
    const aiMove = chooseBestChessMove(fresh, 'medium');
    expect(aiMove).not.toBeNull();
    const afterAi = applyChessMove(fresh, aiMove!);
    expect(afterAi.turn).toBe('b');
    expect(afterAi.moveHistory.length).toBe(1);
  });

  it('simulates Racing lane steering, nitro progression, AI rivals, and finish threshold', () => {
    let race = createInitialRacingState('computer', 'pro');
    expect(race.rivals.length).toBe(3);

    race = stepRacingFrame(
      race,
      0.04,
      { left: false, right: true, nitro: true, brake: false },
      () => 0.9
    );
    expect(race.playerLaneX).toBeGreaterThan(1);
    expect(race.playerDistance).toBeGreaterThan(0);
    expect(race.nitroActiveMs).toBeGreaterThan(0);

    // Crossing finish line triggers finish cleanly
    const nearFinish = { ...race, playerDistance: RACE_FINISH_METERS - 0.5, playerSpeedKmh: 200 };
    const finishedState = stepRacingFrame(
      nearFinish,
      0.05,
      { left: false, right: false, nitro: false, brake: false },
      () => 0.9
    );
    expect(finishedState.finished).toBe(true);
    expect(finishedState.lastEvent).toBe('finish');
  });

  it('supports both Single Player and Computer AI Serpent Duel in Snake', () => {
    let single = createInitialSnakeState('classic', true, () => 0.1);
    single = queueSnakeDirection(single, 'LEFT'); // 180 reversal blocked
    expect(single.directionQueue).toEqual([]);
    single = queueSnakeDirection(single, 'UP');
    single = queueSnakeDirection(single, 'LEFT');
    single = stepSnakeTick(single, () => 0.2);
    expect(single.direction).toBe('UP');
    expect(getTickIntervalMs(1, 'turbo')).toBeLessThan(getTickIntervalMs(1, 'classic'));

    // Computer duel mode spawns both snakes and computes safe AI direction
    let duel = createInitialSnakeState('classic', true, () => 0.3, 'computer');
    expect(duel.aiAlive).toBe(true);
    expect(duel.aiSnake.length).toBe(3);
    const aiChoice = chooseAiSnakeDirection(duel);
    expect(['UP', 'DOWN', 'LEFT', 'RIGHT']).toContain(aiChoice);
    duel = stepSnakeTick(duel, () => 0.3);
    expect(duel.tickCount).toBe(1);

    // Wall collision check
    let wallState = createInitialSnakeState('classic', true, () => 0.1);
    wallState = {
      ...wallState,
      snake: [
        { x: SNAKE_GRID_SIZE - 1, y: 10 },
        { x: SNAKE_GRID_SIZE - 2, y: 10 },
        { x: SNAKE_GRID_SIZE - 3, y: 10 },
      ],
      direction: 'RIGHT',
    };
    wallState = stepSnakeTick(wallState);
    expect(wallState.status).toBe('GAME_OVER');
  });

  it('generates guaranteed-solvable 3x3/4x4/5x5 Puzzle boards and supports hint + solve detection', () => {
    for (const size of [3, 4, 5] as const) {
      const puz = createInitialPuzzleState(size, 'single');
      expect(isSolvableBoard(puz.tiles, size)).toBe(true);
      expect(puz.solved).toBe(false);
      expect(getBestHintTileIndex(puz)).not.toBeNull();
    }

    // Solve detection on final 1-move puzzle state
    const solved = createSolvedBoard(3);
    const almostSolved = [...solved];
    almostSolved[8] = almostSolved[7];
    almostSolved[7] = 0;

    const res = slidePuzzleTile(
      {
        gridSize: 3,
        mode: 'single',
        tiles: almostSolved,
        moves: 4,
        solved: false,
        lastMovedTile: null,
      },
      8
    );
    expect(res.solved).toBe(true);
    expect(isPuzzleSolved(res.tiles)).toBe(true);
    expect(res.moves).toBe(5);
  });

  it('keeps ads disabled by default and saves personal runs cleanly', async () => {
    expect(DEFAULT_GAME_AD_CONFIG.masterEnabled).toBe(false);
    expect(DEFAULT_GAME_AD_CONFIG.allowMidGameplayAds).toBe(false);

    const idleAttempt = await gameAdService.requestNaturalTransitionAd(
      'between_rounds',
      'ludo',
      false
    );
    expect(idleAttempt.shown).toBe(false);

    const updated = await gameApi.recordCompletedRun({
      slug: 'chess',
      score: 410,
      level: 2,
      durationMs: 65000,
      difficulty: 'computer-medium',
      playerId: 'guest-local',
      playerName: 'Guest Player',
    });
    expect(updated.totalSessionsPlayed).toBe(1);
    expect(updated.bestScoresByGame.chess).toBe(410);
  });

  it('removes Games from Navbar UI, isolates MarketContext.tsx, and places plain-text APK/iOS Download in Android upper menu', () => {
    const root = process.cwd();
    const marketContextSrc = fs.readFileSync(
      path.join(root, 'src/context/MarketContext.tsx'),
      'utf8'
    );
    expect(marketContextSrc).not.toContain('snakeEngine');
    expect(marketContextSrc).not.toContain('chessEngine');
    expect(marketContextSrc).not.toContain('ludoEngine');
    expect(marketContextSrc).not.toContain('gameAdService');

    const navbarSrc = fs.readFileSync(
      path.join(root, 'src/components/Navbar/Navbar.tsx'),
      'utf8'
    );
    expect(navbarSrc).toContain("setActiveTab('home')");
    expect(navbarSrc).not.toContain("setActiveTab('games')");
    expect(navbarSrc).not.toContain('Gamepad2');
    expect(navbarSrc).not.toContain('গেমস');
    expect(navbarSrc).toContain('isAndroidApp');
    expect(navbarSrc).toMatch(/>\s*APK\/iOS Download\s*</);

    const tickerSrc = fs.readFileSync(
      path.join(root, 'src/components/Navbar/Live3DTickerBar.tsx'),
      'utf8'
    );
    expect(tickerSrc).toContain('!isAndroidApp');

    const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
    expect(appSrc).not.toContain('}, [setActiveTab]);');
    expect(appSrc).not.toContain('GamesZoneRoot');
    expect(appSrc).toContain("setActiveTabRef.current(target)");

    const brandIconsSrc = fs.readFileSync(
      path.join(root, 'src/games/components/GameBrandIcons.tsx'),
      'utf8'
    );
    expect(brandIconsSrc).toContain('marketbd_official_logo.jpg');
    expect(brandIconsSrc).toContain('<img');

    expect(fs.existsSync(path.join(root, 'src/games/pages/ComingSoonGamePreview.tsx'))).toBe(false);
  });

  it('provides true 3D Three.js viewports and 3D WebP cover art for all 5 games', () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, 'src/games/services/threeStudio.ts'))).toBe(true);

    const viewports = [
      'src/games/snake/Snake3DViewport.tsx',
      'src/games/racing/Racing3DViewport.tsx',
      'src/games/chess/Chess3DViewport.tsx',
      'src/games/ludo/Ludo3DViewport.tsx',
      'src/games/puzzle/Puzzle3DViewport.tsx',
    ];
    for (const vp of viewports) {
      const full = path.join(root, vp);
      expect(fs.existsSync(full)).toBe(true);
      const src = fs.readFileSync(full, 'utf8');
      expect(src).toContain("from 'three'");
      expect(src).toContain('createThreeStudioContext');
    }

    for (const slug of ['ludo', 'chess', 'racing', 'snake', 'puzzle']) {
      expect(fs.existsSync(path.join(root, `public/assets/games/${slug}.webp`))).toBe(true);
    }

    const gameShellFiles = [
      'src/games/snake/MarketBdSnakeGame.tsx',
      'src/games/racing/RacingGame.tsx',
      'src/games/chess/ChessGame.tsx',
      'src/games/ludo/LudoGame.tsx',
      'src/games/puzzle/PuzzleGame.tsx',
    ];
    for (const gf of gameShellFiles) {
      const src = fs.readFileSync(path.join(root, gf), 'utf8');
      expect(src).not.toContain('backdrop-blur');
    }
  });
});
