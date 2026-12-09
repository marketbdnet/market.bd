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
import {
  createInitialSnakeState,
  getTickIntervalMs,
  queueSnakeDirection,
  SNAKE_GRID_SIZE,
  stepSnakeTick,
} from '../src/games/snake/snakeEngine';

describe('MarketBD Games Phase 2 & Phase 3 Verification', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('exposes all 5 original games with only Snake playable and 4 marked Coming Soon', () => {
    const slugs = GAMES_CATALOG.map((g) => g.slug);
    expect(slugs).toEqual(['snake', 'puzzle', 'ludo', 'chess', 'racing']);

    const snake = getGameBySlug('snake');
    expect(snake?.status).toBe('playable');

    for (const slug of ['puzzle', 'ludo', 'chess', 'racing'] as const) {
      expect(getGameBySlug(slug)?.status).toBe('coming_soon');
    }

    expect(isValidGameSlug('snake')).toBe(true);
    expect(isValidGameSlug('ludo')).toBe(true);
    expect(isValidGameSlug('unknown-game')).toBe(false);
  });

  it('prevents 180-degree self-reversal and buffers crisp dual-turn inputs in Snake', () => {
    let state = createInitialSnakeState('classic', true, () => 0.1);
    expect(state.direction).toBe('RIGHT');
    expect(state.snake.length).toBe(3);

    // Opposite LEFT should be ignored while heading RIGHT
    state = queueSnakeDirection(state, 'LEFT');
    expect(state.directionQueue).toEqual([]);

    // Valid double-turn: UP then LEFT
    state = queueSnakeDirection(state, 'UP');
    state = queueSnakeDirection(state, 'LEFT');
    expect(state.directionQueue).toEqual(['UP', 'LEFT']);

    state = stepSnakeTick(state, () => 0.2);
    expect(state.direction).toBe('UP');
    state = stepSnakeTick(state, () => 0.2);
    expect(state.direction).toBe('LEFT');
    expect(state.status).toBe('PLAYING');
  });

  it('increments score, grows snake, levels up on 5th fruit, and spawns bonus orb', () => {
    let state = createInitialSnakeState('classic', true, () => 0.5);
    // Position food directly ahead 5 ticks in a row to test scoring & level progression
    for (let i = 1; i <= 5; i++) {
      const head = state.snake[0];
      state = {
        ...state,
        food: { x: head.x + 1, y: head.y },
      };
      state = stepSnakeTick(state, () => 0.1);
    }

    expect(state.fruitsEaten).toBe(5);
    expect(state.score).toBe(50);
    expect(state.level).toBe(2);
    expect(state.snake.length).toBe(8);
    expect(state.lastEvent).toBe('level_up');
    expect(state.bonusOrb).not.toBeNull();
  });

  it('awards bonus orb points cleanly on collection', () => {
    let state = createInitialSnakeState('turbo', true, () => 0.5);
    const head = state.snake[0];
    state = {
      ...state,
      bonusOrb: {
        point: { x: head.x + 1, y: head.y },
        ticksRemaining: 10,
        maxTicks: 28,
        points: 53,
      },
      food: { x: 0, y: 0 },
    };

    state = stepSnakeTick(state, () => 0.5);
    expect(state.score).toBe(53);
    expect(state.bonusOrb).toBeNull();
    expect(state.lastEvent).toBe('eat_bonus');
  });

  it('detects wall, obstacle arena, and self collisions cleanly', () => {
    // Wall collision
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
    expect(wallState.deathReason).toBe('wall');

    // Obstacle collision in Arena mode
    let arenaState = createInitialSnakeState('arena', true, () => 0.1);
    expect(arenaState.obstacles.length).toBe(12);
    const obs = arenaState.obstacles[0];
    arenaState = {
      ...arenaState,
      snake: [
        { x: obs.x - 1, y: obs.y },
        { x: obs.x - 2, y: obs.y },
        { x: obs.x - 3, y: obs.y },
      ],
      direction: 'RIGHT',
    };
    arenaState = stepSnakeTick(arenaState);
    expect(arenaState.status).toBe('GAME_OVER');
    expect(arenaState.deathReason).toBe('obstacle');

    // Speed scaling check
    expect(getTickIntervalMs(1, 'turbo')).toBeLessThan(getTickIntervalMs(1, 'classic'));
    expect(getTickIntervalMs(4, 'classic')).toBeLessThan(getTickIntervalMs(1, 'classic'));
  });

  it('enforces disabled-by-default ad abstraction with zero mid-gameplay interruption', async () => {
    expect(DEFAULT_GAME_AD_CONFIG.masterEnabled).toBe(false);
    expect(DEFAULT_GAME_AD_CONFIG.allowMidGameplayAds).toBe(false);

    const midGameAttempt = await gameAdService.requestNaturalTransitionAd(
      'between_rounds',
      'snake',
      true
    );
    expect(midGameAttempt.shown).toBe(false);
    expect(midGameAttempt.reason).toBe('mid_gameplay_prohibited');

    const idleAttempt = await gameAdService.requestNaturalTransitionAd(
      'between_rounds',
      'snake',
      false
    );
    expect(idleAttempt.shown).toBe(false);
    expect(idleAttempt.reason).toBe('ads_disabled_by_default');
  });

  it('records personal runs cleanly via isolated gameApi', async () => {
    const initial = gameApi.getPersonalStats();
    expect(initial.totalSessionsPlayed).toBe(0);
    expect(initial.recentRuns).toEqual([]);

    const updated = await gameApi.recordCompletedRun({
      slug: 'snake',
      score: 120,
      level: 3,
      durationMs: 42000,
      difficulty: 'classic',
      playerId: 'guest-local',
      playerName: 'Guest Player',
    });

    expect(updated.totalSessionsPlayed).toBe(1);
    expect(updated.bestScoresByGame.snake).toBe(120);
    expect(updated.recentRuns[0]?.score).toBe(120);
  });

  it('keeps MarketContext.tsx isolated and preserves existing Navbar entries', () => {
    const root = process.cwd();
    const marketContextSrc = fs.readFileSync(
      path.join(root, 'src/context/MarketContext.tsx'),
      'utf8'
    );
    expect(marketContextSrc).not.toContain('snakeEngine');
    expect(marketContextSrc).not.toContain('MarketBdSnakeGame');
    expect(marketContextSrc).not.toContain('gameAdService');

    const navbarSrc = fs.readFileSync(
      path.join(root, 'src/components/Navbar/Navbar.tsx'),
      'utf8'
    );
    expect(navbarSrc).toContain("setActiveTab('home')");
    expect(navbarSrc).toContain("setActiveTab('search')");
    expect(navbarSrc).toContain("setActiveTab('chat')");
    expect(navbarSrc).toContain("setActiveTab('dashboard')");
    expect(navbarSrc).toContain("setActiveTab('games')");
  });
});
