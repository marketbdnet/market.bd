import { SnakeDifficulty } from '../types';

export const SNAKE_GRID_SIZE = 20;

export interface GridPoint {
  x: number;
  y: number;
}

export type SnakeDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
export type SnakePlayMode = 'single' | 'computer';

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
  mode: SnakePlayMode;
  snake: GridPoint[];
  direction: SnakeDirection;
  directionQueue: SnakeDirection[];
  aiSnake: GridPoint[];
  aiDirection: SnakeDirection;
  aiScore: number;
  aiAlive: boolean;
  winner: 'player' | 'computer' | 'draw' | null;
  food: GridPoint;
  bonusOrb: SnakeBonusOrb | null;
  obstacles: GridPoint[];
  score: number;
  fruitsEaten: number;
  level: number;
  tickCount: number;
  status: SnakeRoundStatus;
  deathReason: 'wall' | 'self' | 'obstacle' | 'rival' | 'rival_eliminated' | null;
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
    { x: 4, y: 4 },
    { x: 5, y: 4 },
    { x: 4, y: 5 },
    { x: max - 4, y: 4 },
    { x: max - 5, y: 4 },
    { x: max - 4, y: 5 },
    { x: 4, y: max - 4 },
    { x: 5, y: max - 4 },
    { x: 4, y: max - 5 },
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
  rng: () => number = Math.random,
  mode: SnakePlayMode = 'single'
): SnakeEngineState {
  const gridSize = SNAKE_GRID_SIZE;
  const centerY = mode === 'computer' ? Math.floor(gridSize / 2) - 4 : Math.floor(gridSize / 2);
  const headX = Math.floor(gridSize / 2) - 1;
  const snake: GridPoint[] = [
    { x: headX, y: centerY },
    { x: headX - 1, y: centerY },
    { x: headX - 2, y: centerY },
  ];

  const aiY = Math.floor(gridSize / 2) + 4;
  const aiHeadX = Math.floor(gridSize / 2) + 1;
  const aiSnake: GridPoint[] =
    mode === 'computer'
      ? [
          { x: aiHeadX, y: aiY },
          { x: aiHeadX + 1, y: aiY },
          { x: aiHeadX + 2, y: aiY },
        ]
      : [];

  const obstacles = generateObstacles(difficulty, gridSize);
  const food = spawnFreeCell(gridSize, [...snake, ...aiSnake, ...obstacles], rng);

  return {
    gridSize,
    difficulty,
    mode,
    snake,
    direction: 'RIGHT',
    directionQueue: [],
    aiSnake,
    aiDirection: 'LEFT',
    aiScore: 0,
    aiAlive: mode === 'computer',
    winner: null,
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

function directionDelta(dir: SnakeDirection): GridPoint {
  switch (dir) {
    case 'UP':
      return { x: 0, y: -1 };
    case 'DOWN':
      return { x: 0, y: 1 };
    case 'LEFT':
      return { x: -1, y: 0 };
    case 'RIGHT':
    default:
      return { x: 1, y: 0 };
  }
}

export function chooseAiSnakeDirection(state: SnakeEngineState): SnakeDirection {
  if (!state.aiAlive || state.aiSnake.length === 0) return state.aiDirection;

  const head = state.aiSnake[0];
  const allDirs: SnakeDirection[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
  const blocked = new Set<string>();

  for (const obs of state.obstacles) blocked.add(`${obs.x},${obs.y}`);
  for (const seg of state.snake) blocked.add(`${seg.x},${seg.y}`);
  for (let i = 0; i < state.aiSnake.length - 1; i++) {
    blocked.add(`${state.aiSnake[i].x},${state.aiSnake[i].y}`);
  }

  const target = state.bonusOrb ? state.bonusOrb.point : state.food;
  const candidates = allDirs.filter((d) => !isOppositeDirection(state.aiDirection, d));

  const scored = candidates.map((dir) => {
    const delta = directionDelta(dir);
    const nx = head.x + delta.x;
    const ny = head.y + delta.y;

    if (nx < 0 || ny < 0 || nx >= state.gridSize || ny >= state.gridSize) {
      return { dir, score: -100000 };
    }
    if (blocked.has(`${nx},${ny}`)) {
      return { dir, score: -90000 };
    }

    // BFS open-space count (up to 16 cells) to avoid dead-end traps
    let openSpace = 0;
    const visited = new Set<string>([`${nx},${ny}`]);
    const queue: GridPoint[] = [{ x: nx, y: ny }];
    while (queue.length > 0 && openSpace < 16) {
      const cur = queue.shift()!;
      openSpace++;
      for (const sd of allDirs) {
        const sDelta = directionDelta(sd);
        const sx = cur.x + sDelta.x;
        const sy = cur.y + sDelta.y;
        const key = `${sx},${sy}`;
        if (
          sx >= 0 &&
          sy >= 0 &&
          sx < state.gridSize &&
          sy < state.gridSize &&
          !blocked.has(key) &&
          !visited.has(key)
        ) {
          visited.add(key);
          queue.push({ x: sx, y: sy });
        }
      }
    }

    const distToTarget = Math.abs(nx - target.x) + Math.abs(ny - target.y);
    const trapPenalty = openSpace < 5 ? -200 : 0;
    return { dir, score: openSpace * 3 - distToTarget * 5 + trapPenalty };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.dir || state.aiDirection;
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
  const delta = directionDelta(activeDirection);
  const nextHead: GridPoint = { x: head.x + delta.x, y: head.y + delta.y };

  // Determine AI next step first if AI mode is active
  let nextAiDir = state.aiDirection;
  let nextAiHead: GridPoint | null = null;
  if (state.mode === 'computer' && state.aiAlive && state.aiSnake.length > 0) {
    nextAiDir = chooseAiSnakeDirection(state);
    const aiDelta = directionDelta(nextAiDir);
    nextAiHead = {
      x: state.aiSnake[0].x + aiDelta.x,
      y: state.aiSnake[0].y + aiDelta.y,
    };
  }

  // 1. Human wall collision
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
      winner: state.mode === 'computer' ? 'computer' : null,
      lastEvent: 'game_over',
    };
  }

  // 2. Human obstacle collision
  if (state.obstacles.some((obs) => pointsEqual(obs, nextHead))) {
    return {
      ...state,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
      deathReason: 'obstacle',
      winner: state.mode === 'computer' ? 'computer' : null,
      lastEvent: 'game_over',
    };
  }

  const willEatFood = pointsEqual(nextHead, state.food);
  const willEatBonus = Boolean(state.bonusOrb && pointsEqual(nextHead, state.bonusOrb.point));
  const willGrow = willEatFood;

  // 3. Human self collision
  const bodyToCheck = willGrow ? state.snake : state.snake.slice(0, -1);
  if (bodyToCheck.some((segment) => pointsEqual(segment, nextHead))) {
    return {
      ...state,
      direction: activeDirection,
      directionQueue: remainingQueue,
      status: 'GAME_OVER',
      deathReason: 'self',
      winner: state.mode === 'computer' ? 'computer' : null,
      lastEvent: 'game_over',
    };
  }

  // 4. Human colliding into AI snake body or head-on
  if (state.mode === 'computer' && state.aiAlive) {
    const headOn = nextAiHead && pointsEqual(nextHead, nextAiHead);
    if (headOn || state.aiSnake.some((seg) => pointsEqual(seg, nextHead))) {
      return {
        ...state,
        direction: activeDirection,
        directionQueue: remainingQueue,
        status: 'GAME_OVER',
        deathReason: 'rival',
        winner: headOn
          ? state.score > state.aiScore
            ? 'player'
            : state.aiScore > state.score
            ? 'computer'
            : 'draw'
          : 'computer',
        lastEvent: 'game_over',
      };
    }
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

  let aiAteFood = false;
  let aiAteBonus = false;
  let nextAiSnake = state.aiSnake;
  let nextAiScore = state.aiScore;
  let nextAiAlive = state.aiAlive;

  if (state.mode === 'computer' && state.aiAlive && nextAiHead) {
    const aiHitWall =
      nextAiHead.x < 0 ||
      nextAiHead.y < 0 ||
      nextAiHead.x >= state.gridSize ||
      nextAiHead.y >= state.gridSize;
    const aiHitObstacle = state.obstacles.some((o) => pointsEqual(o, nextAiHead!));
    const aiHitPlayer = nextSnake.some((seg) => pointsEqual(seg, nextAiHead!));
    const aiHitSelf = state.aiSnake.slice(0, -1).some((seg) => pointsEqual(seg, nextAiHead!));

    if (aiHitWall || aiHitObstacle || aiHitPlayer || aiHitSelf) {
      nextAiAlive = false;
      nextScore += 100;
      return {
        ...state,
        snake: nextSnake,
        direction: activeDirection,
        directionQueue: remainingQueue,
        aiAlive: false,
        score: nextScore,
        status: 'GAME_OVER',
        deathReason: 'rival_eliminated',
        winner: 'player',
        lastEvent: 'game_over',
      };
    }

    aiAteFood = !willEatFood && pointsEqual(nextAiHead, nextFood);
    aiAteBonus = Boolean(!willEatBonus && nextBonusOrb && pointsEqual(nextAiHead, nextBonusOrb.point));
    nextAiSnake = aiAteFood
      ? [nextAiHead, ...state.aiSnake]
      : [nextAiHead, ...state.aiSnake.slice(0, -1)];

    if (aiAteBonus && nextBonusOrb) {
      nextAiScore += nextBonusOrb.points;
      nextBonusOrb = null;
    }
    if (aiAteFood) {
      nextAiScore += Math.round(10 * multiplier);
    }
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
  }

  if (willEatFood || aiAteFood) {
    const occupiedForFood = [
      ...nextSnake,
      ...nextAiSnake,
      ...state.obstacles,
      ...(nextBonusOrb ? [nextBonusOrb.point] : []),
    ];
    nextFood = spawnFreeCell(state.gridSize, occupiedForFood, rng);

    if (willEatFood && nextFruits % 5 === 0 && !nextBonusOrb) {
      const bonusPoint = spawnFreeCell(
        state.gridSize,
        [...nextSnake, ...nextAiSnake, ...state.obstacles, nextFood],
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
    aiSnake: nextAiSnake,
    aiDirection: nextAiDir,
    aiScore: nextAiScore,
    aiAlive: nextAiAlive,
    food: nextFood,
    bonusOrb: nextBonusOrb,
    score: nextScore,
    fruitsEaten: nextFruits,
    level: nextLevel,
    tickCount: state.tickCount + 1,
    lastEvent: nextEvent,
  };
}
