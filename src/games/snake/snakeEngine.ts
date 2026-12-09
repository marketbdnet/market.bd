import { SnakeDifficulty } from '../types';

export const SNAKE_GRID_SIZE = 20;

export interface GridPoint {
  x: number;
  y: number;
}

export type SnakeDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface SnakeBonusOrb {
  point: GridPoint;
  ticksRemaining: number;
  maxTicks: number;
  points: number;
}

export type SnakeRoundStatus = 'READY' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type SnakeLastEvent =
  | 'none'
  | 'eat_food'
  | 'eat_bonus'
  | 'level_up'
  | 'game_over';

export interface SnakeEngineState {
  gridSize: number;
  difficulty: SnakeDifficulty;
  snake: GridPoint[];
  direction: SnakeDirection;
  directionQueue: SnakeDirection[];
  food: GridPoint;
  bonusOrb: SnakeBonusOrb | null;
  obstacles: GridPoint[];
  score: number;
  fruitsEaten: number;
  level: number;
  tickCount: number;
  status: SnakeRoundStatus;
  deathReason: 'wall' | 'self' | 'obstacle' | null;
  lastEvent: SnakeLastEvent;
}

export function isOppositeDirection(a: SnakeDirection, b: SnakeDirection): boolean {
  return (
    (a === 'UP' && b === 'DOWN') ||
    (a === 'DOWN' && b === 'UP') ||
    (a === 'LEFT' && b === 'RIGHT') ||
    (a === 'RIGHT' && b === 'LEFT')
  );
}

export function getDifficultyMultiplier(difficulty: SnakeDifficulty): number {
  switch (difficulty) {
    case 'turbo':
      return 1.5;
    case 'arena':
      return 1.25;
    case 'classic':
    default:
      return 1;
  }
}

export function getTickIntervalMs(level: number, difficulty: SnakeDifficulty): number {
  const safeLevel = Math.max(1, level);
  if (difficulty === 'turbo') {
    return Math.max(58, 102 - (safeLevel - 1) * 7);
  }
  if (difficulty === 'arena') {
    return Math.max(68, 134 - (safeLevel - 1) * 8);
  }
  return Math.max(72, 146 - (safeLevel - 1) * 8);
}

export function generateObstacles(
  difficulty: SnakeDifficulty,
  gridSize: number = SNAKE_GRID_SIZE
): GridPoint[] {
  if (difficulty !== 'arena' || gridSize < 16) return [];

  const max = gridSize - 1;
  return [
    // Top-left L corner
    { x: 4, y: 4 },
    { x: 5, y: 4 },
    { x: 4, y: 5 },
    // Top-right L corner
    { x: max - 4, y: 4 },
    { x: max - 5, y: 4 },
    { x: max - 4, y: 5 },
    // Bottom-left L corner
    { x: 4, y: max - 4 },
    { x: 5, y: max - 4 },
    { x: 4, y: max - 5 },
    // Bottom-right L corner
    { x: max - 4, y: max - 4 },
    { x: max - 5, y: max - 4 },
    { x: max - 4, y: max - 5 },
  ];
}

function pointsEqual(a: GridPoint, b: GridPoint): boolean {
  return a.x === b.x && a.y === b.y;
}

export function spawnFreeCell(
  gridSize: number,
  occupiedPoints: GridPoint[],
  rng: () => number = Math.random
): GridPoint {
  const occupied = new Set(occupiedPoints.map((p) => `${p.x},${p.y}`));
  const free: GridPoint[] = [];

  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      if (!occupied.has(`${x},${y}`)) {
        free.push({ x, y });
      }
    }
  }

  if (free.length === 0) {
    return { x: 0, y: 0 };
  }

  const index = Math.min(free.length - 1, Math.floor(rng() * free.length));
  return free[index];
}

export function createInitialSnakeState(
  difficulty: SnakeDifficulty = 'classic',
  startPlaying: boolean = false,
  rng: () => number = Math.random
): SnakeEngineState {
  const gridSize = SNAKE_GRID_SIZE;
  const centerY = Math.floor(gridSize / 2);
  const headX = Math.floor(gridSize / 2) - 1;
  const snake: GridPoint[] = [
    { x: headX, y: centerY },
    { x: headX - 1, y: centerY },
    { x: headX - 2, y: centerY },
  ];
  const obstacles = generateObstacles(difficulty, gridSize);
  const food = spawnFreeCell(gridSize, [...snake, ...obstacles], rng);

  return {
    gridSize,
    difficulty,
    snake,
    direction: 'RIGHT',
    directionQueue: [],
    food,
    bonusOrb: null,
    obstacles,
    score: 0,
    fruitsEaten: 0,
    level: 1,
    tickCount: 0,
    status: startPlaying ? 'PLAYING' : 'READY',
    deathReason: null,
    lastEvent: 'none',
  };
}

export function queueSnakeDirection(
  state: SnakeEngineState,
  nextDir: SnakeDirection
): SnakeEngineState {
  if (state.status !== 'PLAYING' && state.status !== 'READY') {
    return state;
  }

  const lastScheduled =
    state.directionQueue.length > 0
      ? state.directionQueue[state.directionQueue.length - 1]
      : state.direction;

  if (nextDir === lastScheduled || isOppositeDirection(lastScheduled, nextDir)) {
    return state;
  }

  if (state.directionQueue.length >= 2) {
    return state;
  }

  return {
    ...state,
    directionQueue: [...state.directionQueue, nextDir],
  };
}

export function stepSnakeTick(
  state: SnakeEngineState,
  rng: () => number = Math.random
): SnakeEngineState {
  if (state.status !== 'PLAYING') {
    return state;
  }

  let activeDirection = state.direction;
  let remainingQueue = state.directionQueue;
  if (remainingQueue.length > 0) {
    activeDirection = remainingQueue[0];
    remainingQueue = remainingQueue.slice(1);
  }

  const head = state.snake[0];
  const delta: GridPoint =
    activeDirection === 'UP'
      ? { x: 0, y: -1 }
      : activeDirection === 'DOWN'
      ? { x: 0, y: 1 }
      : activeDirection === 'LEFT'
      ? { x: -1, y: 0 }
      : { x: 1, y: 0 };

  const nextHead: GridPoint = { x: head.x + delta.x, y: head.y + delta.y };

  // 1. Wall collision
  if (
    nextHead.x < 0 ||
    nextHead.y < 0 ||
    nextHead.x >= state.gridSize ||
    nextHead.y >= state.gridSize
  ) {
    return {
      ...state,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
      deathReason: 'wall',
      lastEvent: 'game_over',
    };
  }

  // 2. Obstacle collision
  if (state.obstacles.some((obs) => pointsEqual(obs, nextHead))) {
    return {
      ...state,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
      deathReason: 'obstacle',
      lastEvent: 'game_over',
    };
  }

  const willEatFood = pointsEqual(nextHead, state.food);
  const willEatBonus = Boolean(state.bonusOrb && pointsEqual(nextHead, state.bonusOrb.point));
  const willGrow = willEatFood;

  // 3. Self collision (allow moving into tail tip if not growing this tick)
  const bodyToCheck = willGrow ? state.snake : state.snake.slice(0, -1);
  if (bodyToCheck.some((segment) => pointsEqual(segment, nextHead))) {
    return {
      ...state,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
      deathReason: 'self',
      lastEvent: 'game_over',
    };
  }

  const nextSnake = willGrow
    ? [nextHead, ...state.snake]
    : [nextHead, ...state.snake.slice(0, -1)];

  const multiplier = getDifficultyMultiplier(state.difficulty);
  let nextScore = state.score;
  let nextFruits = state.fruitsEaten;
  let nextLevel = state.level;
  let nextFood = state.food;
  let nextBonusOrb = state.bonusOrb
    ? {
        ...state.bonusOrb,
        ticksRemaining: state.bonusOrb.ticksRemaining - 1,
      }
    : null;
  let nextEvent: SnakeLastEvent = 'none';

  if (nextBonusOrb && nextBonusOrb.ticksRemaining <= 0) {
    nextBonusOrb = null;
  }

  if (willEatBonus && state.bonusOrb) {
    nextScore += state.bonusOrb.points;
    nextBonusOrb = null;
    nextEvent = 'eat_bonus';
  }

  if (willEatFood) {
    nextFruits += 1;
    nextScore += Math.round(10 * multiplier);
    const computedLevel = Math.floor(nextFruits / 5) + 1;
    if (computedLevel > state.level) {
      nextLevel = computedLevel;
      nextEvent = 'level_up';
    } else if (nextEvent === 'none') {
      nextEvent = 'eat_food';
    }

    const occupiedForFood = [
      ...nextSnake,
      ...state.obstacles,
      ...(nextBonusOrb ? [nextBonusOrb.point] : []),
    ];
    nextFood = spawnFreeCell(state.gridSize, occupiedForFood, rng);

    if (nextFruits % 5 === 0 && !nextBonusOrb) {
      const bonusPoint = spawnFreeCell(
        state.gridSize,
        [...nextSnake, ...state.obstacles, nextFood],
        rng
      );
      nextBonusOrb = {
        point: bonusPoint,
        ticksRemaining: 28,
        maxTicks: 28,
        points: Math.round(35 * multiplier),
      };
    }
  }

  return {
    ...state,
    snake: nextSnake,
    direction: activeDirection,
    directionQueue: remainingQueue,
    food: nextFood,
    bonusOrb: nextBonusOrb,
    score: nextScore,
    fruitsEaten: nextFruits,
    level: nextLevel,
    tickCount: state.tickCount + 1,
    lastEvent: nextEvent,
  };
}
