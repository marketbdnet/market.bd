export type PuzzleGridSize = 3 | 4 | 5;
export type PuzzleMode = 'single' | 'timed';
export type PuzzleTheme = 'numbers' | 'colors';

export interface PuzzleEngineState {
  gridSize: PuzzleGridSize;
  mode: PuzzleMode;
  tiles: number[]; // 0 represents the blank slot
  moves: number;
  solved: boolean;
  lastMovedTile: number | null;
}

export function createSolvedBoard(gridSize: PuzzleGridSize): number[] {
  const total = gridSize * gridSize;
  return Array.from({ length: total }, (_, idx) => (idx === total - 1 ? 0 : idx + 1));
}

export function isPuzzleSolved(tiles: number[]): boolean {
  for (let i = 0; i < tiles.length - 1; i++) {
    if (tiles[i] !== i + 1) return false;
  }
  return tiles[tiles.length - 1] === 0;
}

export function countInversions(tiles: number[]): number {
  const nums = tiles.filter((t) => t !== 0);
  let inv = 0;
  for (let i = 0; i < nums.length; i++) {
    for (let j = i + 1; j < nums.length; j++) {
      if (nums[i] > nums[j]) inv++;
    }
  }
  return inv;
}

/**
 * Mathematical solvability invariant for N×N sliding puzzles:
 * - Odd gridSize (3, 5): solvable iff inversion count is even.
 * - Even gridSize (4): solvable iff (inversions + blankRowFromBottom) is odd (when 0 is last).
 */
export function isSolvableBoard(tiles: number[], gridSize: PuzzleGridSize): boolean {
  const inv = countInversions(tiles);
  if (gridSize % 2 === 1) {
    return inv % 2 === 0;
  }
  const blankIdx = tiles.indexOf(0);
  const blankRowFromTop = Math.floor(blankIdx / gridSize);
  const blankRowFromBottom = gridSize - blankRowFromTop; // 1-indexed from bottom
  return (inv + blankRowFromBottom) % 2 === 1;
}

export function getMovableIndices(tiles: number[], gridSize: PuzzleGridSize): number[] {
  const blankIdx = tiles.indexOf(0);
  const br = Math.floor(blankIdx / gridSize);
  const bc = blankIdx % gridSize;
  const result: number[] = [];

  if (br > 0) result.push((br - 1) * gridSize + bc);
  if (br < gridSize - 1) result.push((br + 1) * gridSize + bc);
  if (bc > 0) result.push(br * gridSize + (bc - 1));
  if (bc < gridSize - 1) result.push(br * gridSize + (bc + 1));

  return result;
}

export function createInitialPuzzleState(
  gridSize: PuzzleGridSize = 4,
  mode: PuzzleMode = 'single',
  rng: () => number = Math.random
): PuzzleEngineState {
  const tiles = createSolvedBoard(gridSize);
  const shuffleSteps = gridSize === 3 ? 90 : gridSize === 4 ? 180 : 300;
  let lastBlank = -1;

  for (let step = 0; step < shuffleSteps; step++) {
    const blankIdx = tiles.indexOf(0);
    const neighbors = getMovableIndices(tiles, gridSize).filter((idx) => idx !== lastBlank);
    const pool = neighbors.length > 0 ? neighbors : getMovableIndices(tiles, gridSize);
    const pick = pool[Math.floor(rng() * pool.length)];
    lastBlank = blankIdx;
    tiles[blankIdx] = tiles[pick];
    tiles[pick] = 0;
  }

  // Ensure puzzle doesn't accidentally start already solved
  if (isPuzzleSolved(tiles)) {
    const neighbors = getMovableIndices(tiles, gridSize);
    const pick = neighbors[0];
    const blankIdx = tiles.indexOf(0);
    tiles[blankIdx] = tiles[pick];
    tiles[pick] = 0;
  }

  return {
    gridSize,
    mode,
    tiles,
    moves: 0,
    solved: false,
    lastMovedTile: null,
  };
}

export function slidePuzzleTile(
  state: PuzzleEngineState,
  tileIndex: number
): PuzzleEngineState {
  if (state.solved) return state;
  const blankIdx = state.tiles.indexOf(0);
  const neighbors = getMovableIndices(state.tiles, state.gridSize);
  if (!neighbors.includes(tileIndex)) {
    return state;
  }

  const nextTiles = [...state.tiles];
  const movedVal = nextTiles[tileIndex];
  nextTiles[blankIdx] = movedVal;
  nextTiles[tileIndex] = 0;

  return {
    ...state,
    tiles: nextTiles,
    moves: state.moves + 1,
    solved: isPuzzleSolved(nextTiles),
    lastMovedTile: movedVal,
  };
}

export function slidePuzzleByDirection(
  state: PuzzleEngineState,
  dir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
): PuzzleEngineState {
  const blankIdx = state.tiles.indexOf(0);
  const br = Math.floor(blankIdx / state.gridSize);
  const bc = blankIdx % state.gridSize;

  // Pressing UP slides the tile BELOW the blank UP into the blank slot
  let targetRow = br;
  let targetCol = bc;
  if (dir === 'UP') targetRow = br + 1;
  else if (dir === 'DOWN') targetRow = br - 1;
  else if (dir === 'LEFT') targetCol = bc + 1;
  else if (dir === 'RIGHT') targetCol = bc - 1;

  if (
    targetRow < 0 ||
    targetRow >= state.gridSize ||
    targetCol < 0 ||
    targetCol >= state.gridSize
  ) {
    return state;
  }

  return slidePuzzleTile(state, targetRow * state.gridSize + targetCol);
}

function manhattanDistance(tiles: number[], gridSize: PuzzleGridSize): number {
  let dist = 0;
  for (let i = 0; i < tiles.length; i++) {
    const val = tiles[i];
    if (val === 0) continue;
    const goalIdx = val - 1;
    const r1 = Math.floor(i / gridSize);
    const c1 = i % gridSize;
    const r2 = Math.floor(goalIdx / gridSize);
    const c2 = goalIdx % gridSize;
    dist += Math.abs(r1 - r2) + Math.abs(c1 - c2);
  }
  return dist;
}

export function getBestHintTileIndex(state: PuzzleEngineState): number | null {
  if (state.solved) return null;
  const blankIdx = state.tiles.indexOf(0);
  const neighbors = getMovableIndices(state.tiles, state.gridSize);
  let bestIdx: number | null = null;
  let bestCost = Infinity;

  for (const idx of neighbors) {
    const candidate = [...state.tiles];
    const movedVal = candidate[idx];
    if (movedVal === state.lastMovedTile && neighbors.length > 1) {
      // Avoid oscillating back unless strictly necessary
      continue;
    }
    candidate[blankIdx] = movedVal;
    candidate[idx] = 0;
    const cost = manhattanDistance(candidate, state.gridSize);
    if (cost < bestCost) {
      bestCost = cost;
      bestIdx = idx;
    }
  }

  return bestIdx ?? neighbors[0] ?? null;
}

export function getTimedChallengeLimitSec(gridSize: PuzzleGridSize): number {
  switch (gridSize) {
    case 3:
      return 90;
    case 5:
      return 300;
    case 4:
    default:
      return 180;
  }
}

export function calculatePuzzleScore(
  gridSize: PuzzleGridSize,
  moves: number,
  elapsedSec: number,
  mode: PuzzleMode,
  remainingSec: number
): number {
  const base = gridSize === 3 ? 220 : gridSize === 4 ? 420 : 750;
  const parMoves = gridSize === 3 ? 28 : gridSize === 4 ? 75 : 165;
  const efficiencyBonus = Math.max(0, (parMoves - moves) * 4);
  const timeBonus =
    mode === 'timed' ? remainingSec * 3 : Math.max(0, 120 - elapsedSec);
  return Math.max(80, base + efficiencyBonus + timeBonus);
}
