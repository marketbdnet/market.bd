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

// ============================================================================
// CANDY MATCH-3 PUZZLE ENGINE (Glossy 3D Candies, Specials, Combos & Cascading)
// ============================================================================

export type CandyColor = 'blue' | 'red' | 'yellow' | 'green' | 'purple';
export type CandySpecial = 'normal' | 'striped_h' | 'striped_v' | 'wrapped' | 'bomb';
export type CandyMatchMode = 'candy_moves' | 'candy_timed';

export interface CandyCell {
  id: number;
  color: CandyColor;
  special: CandySpecial;
  bonusPlus5?: boolean;
}

export interface MatchBurstEvent {
  index: number;
  color: CandyColor;
}

export interface Match3State {
  gridSize: 8;
  mode: CandyMatchMode;
  colorCount: 4 | 5;
  cells: (CandyCell | null)[];
  score: number;
  targetScore: number;
  movesLeft: number;
  combo: number;
  lollipops: number;
  level: number;
  finished: boolean;
  won: boolean;
  cascading: boolean;
  lastClearedCells: MatchBurstEvent[];
  lastCallout: string | null;
  lastEvent: 'idle' | 'invalid' | 'pop' | 'special' | 'reshuffle';
}

export const MATCH3_GRID_SIZE = 8;
export const CANDY_COLORS_4: readonly CandyColor[] = ['blue', 'red', 'yellow', 'green'];
export const CANDY_COLORS_5: readonly CandyColor[] = [
  'blue',
  'red',
  'yellow',
  'green',
  'purple',
];

let nextCandyIdCounter = 1;
function allocCandyId(): number {
  nextCandyIdCounter += 1;
  return nextCandyIdCounter;
}

function getPalette(colorCount: 4 | 5): readonly CandyColor[] {
  return colorCount === 5 ? CANDY_COLORS_5 : CANDY_COLORS_4;
}

function makeRandomCandy(
  colorCount: 4 | 5,
  rng: () => number,
  allowPlus5 = false
): CandyCell {
  const palette = getPalette(colorCount);
  const color = palette[Math.floor(rng() * palette.length)];
  const bonusPlus5 = allowPlus5 && rng() < 0.045;
  return {
    id: allocCandyId(),
    color,
    special: 'normal',
    bonusPlus5,
  };
}

interface MatchCluster {
  indices: number[];
  color: CandyColor;
  spawnIndex: number;
  spawnSpecial: CandySpecial;
}

function detectMatchClusters(
  cells: (CandyCell | null)[],
  size = MATCH3_GRID_SIZE
): MatchCluster[] {
  const horizRuns: { indices: number[]; color: CandyColor }[] = [];
  const vertRuns: { indices: number[]; color: CandyColor }[] = [];

  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      const first = cells[r * size + c];
      if (!first || first.special === 'bomb') {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < size) {
        const nxt = cells[r * size + end];
        if (!nxt || nxt.special === 'bomb' || nxt.color !== first.color) break;
        end++;
      }
      if (end - c >= 3) {
        const indices: number[] = [];
        for (let k = c; k < end; k++) indices.push(r * size + k);
        horizRuns.push({ indices, color: first.color });
      }
      c = end;
    }
  }

  for (let c = 0; c < size; c++) {
    let r = 0;
    while (r < size) {
      const first = cells[r * size + c];
      if (!first || first.special === 'bomb') {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < size) {
        const nxt = cells[end * size + c];
        if (!nxt || nxt.special === 'bomb' || nxt.color !== first.color) break;
        end++;
      }
      if (end - r >= 3) {
        const indices: number[] = [];
        for (let k = r; k < end; k++) indices.push(k * size + c);
        vertRuns.push({ indices, color: first.color });
      }
      r = end;
    }
  }

  // Merge intersecting runs of the same color into L/T/5-in-a-row clusters
  const usedVert = new Set<number>();
  const clusters: MatchCluster[] = [];

  for (const hr of horizRuns) {
    const hrSet = new Set(hr.indices);
    let mergedIndices = [...hr.indices];
    let hasCross = false;

    vertRuns.forEach((vr, vIdx) => {
      if (usedVert.has(vIdx) || vr.color !== hr.color) return;
      if (vr.indices.some((idx) => hrSet.has(idx))) {
        hasCross = true;
        usedVert.add(vIdx);
        for (const idx of vr.indices) {
          if (!hrSet.has(idx)) {
            hrSet.add(idx);
            mergedIndices.push(idx);
          }
        }
      }
    });

    let spawnSpecial: CandySpecial = 'normal';
    if (hr.indices.length >= 5) {
      spawnSpecial = 'bomb';
    } else if (hasCross) {
      spawnSpecial = 'wrapped';
    } else if (hr.indices.length === 4) {
      spawnSpecial = 'striped_v';
    }

    clusters.push({
      indices: mergedIndices,
      color: hr.color,
      spawnIndex: hr.indices[Math.floor(hr.indices.length / 2)],
      spawnSpecial,
    });
  }

  vertRuns.forEach((vr, vIdx) => {
    if (usedVert.has(vIdx)) return;
    let spawnSpecial: CandySpecial = 'normal';
    if (vr.indices.length >= 5) spawnSpecial = 'bomb';
    else if (vr.indices.length === 4) spawnSpecial = 'striped_h';

    clusters.push({
      indices: vr.indices,
      color: vr.color,
      spawnIndex: vr.indices[Math.floor(vr.indices.length / 2)],
      spawnSpecial,
    });
  });

  return clusters;
}

export function findMatch3Hint(
  state: Pick<Match3State, 'cells' | 'gridSize'>
): [number, number] | null {
  const size = state.gridSize;
  const cells = state.cells;

  const tryPair = (a: number, b: number): boolean => {
    const ca = cells[a];
    const cb = cells[b];
    if (!ca || !cb) return false;
    if (ca.special === 'bomb' || cb.special === 'bomb') return true;
    if (ca.special !== 'normal' && cb.special !== 'normal') return true;
    if (ca.color === cb.color) return false;

    const test = [...cells];
    test[a] = cb;
    test[b] = ca;
    return detectMatchClusters(test, size).length > 0;
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const idx = r * size + c;
      if (c + 1 < size && tryPair(idx, idx + 1)) return [idx, idx + 1];
      if (r + 1 < size && tryPair(idx, idx + size)) return [idx, idx + size];
    }
  }
  return null;
}

function buildGuaranteedPlayableMatch3Board(
  colorCount: 4 | 5,
  rng: () => number
): CandyCell[] {
  const size = MATCH3_GRID_SIZE;
  const palette = getPalette(colorCount);
  const cells: CandyCell[] = new Array(size * size);

  for (let attempt = 0; attempt < 15; attempt++) {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const forbidden = new Set<CandyColor>();
        if (c >= 2) {
          const left1 = cells[r * size + (c - 1)];
          const left2 = cells[r * size + (c - 2)];
          if (left1 && left2 && left1.color === left2.color) {
            forbidden.add(left1.color);
          }
        }
        if (r >= 2) {
          const up1 = cells[(r - 1) * size + c];
          const up2 = cells[(r - 2) * size + c];
          if (up1 && up2 && up1.color === up2.color) {
            forbidden.add(up1.color);
          }
        }
        const choices = palette.filter((col) => !forbidden.has(col));
        const chosen = choices[Math.floor(rng() * choices.length)] || palette[0];
        cells[r * size + c] = {
          id: allocCandyId(),
          color: chosen,
          special: 'normal',
          bonusPlus5: false,
        };
      }
    }

    // Seed 1 inviting striped candy on the board on start so it looks rich right away
    const seedIdx = Math.floor(rng() * (size * size));
    cells[seedIdx] = {
      ...cells[seedIdx],
      special: rng() < 0.5 ? 'striped_h' : 'striped_v',
    };
    const plusIdx = (seedIdx + 17) % (size * size);
    cells[plusIdx] = {
      ...cells[plusIdx],
      bonusPlus5: true,
    };

    if (findMatch3Hint({ cells, gridSize: size })) {
      return cells;
    }
  }

  return cells;
}

export function createInitialMatch3State(
  mode: CandyMatchMode = 'candy_moves',
  colorCount: 4 | 5 = 4,
  rng: () => number = Math.random
): Match3State {
  const cells = buildGuaranteedPlayableMatch3Board(colorCount, rng);
  return {
    gridSize: MATCH3_GRID_SIZE,
    mode,
    colorCount,
    cells,
    score: 0,
    targetScore: colorCount === 5 ? 18000 : 15000,
    movesLeft: mode === 'candy_moves' ? 28 : 99,
    combo: 0,
    lollipops: 2,
    level: 1,
    finished: false,
    won: false,
    cascading: false,
    lastClearedCells: [],
    lastCallout: null,
    lastEvent: 'idle',
  };
}

function expandClearQueue(
  cells: (CandyCell | null)[],
  initialIndices: number[],
  size = MATCH3_GRID_SIZE
): Set<number> {
  const cleared = new Set<number>();
  const queue = [...initialIndices];

  while (queue.length > 0) {
    const idx = queue.pop()!;
    if (idx < 0 || idx >= size * size || cleared.has(idx)) continue;
    const cell = cells[idx];
    if (!cell) continue;
    cleared.add(idx);

    const r = Math.floor(idx / size);
    const c = idx % size;

    if (cell.special === 'striped_h') {
      for (let cc = 0; cc < size; cc++) queue.push(r * size + cc);
    } else if (cell.special === 'striped_v') {
      for (let rr = 0; rr < size; rr++) queue.push(rr * size + c);
    } else if (cell.special === 'wrapped') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
            queue.push(nr * size + nc);
          }
        }
      }
    } else if (cell.special === 'bomb') {
      for (let k = 0; k < size * size; k++) {
        if (cells[k]?.color === cell.color) queue.push(k);
      }
    }
  }

  return cleared;
}

function applyGravityAndFill(
  cells: (CandyCell | null)[],
  colorCount: 4 | 5,
  rng: () => number
): (CandyCell | null)[] {
  const size = MATCH3_GRID_SIZE;
  const next = [...cells];

  for (let c = 0; c < size; c++) {
    let writeRow = size - 1;
    for (let r = size - 1; r >= 0; r--) {
      const cell = next[r * size + c];
      if (cell) {
        if (writeRow !== r) {
          next[writeRow * size + c] = cell;
          next[r * size + c] = null;
        }
        writeRow--;
      }
    }
    while (writeRow >= 0) {
      next[writeRow * size + c] = makeRandomCandy(colorCount, rng, true);
      writeRow--;
    }
  }
  return next;
}

function getSweetCallout(combo: number, clearedLen: number, usedSpecial: boolean): string | null {
  if (usedSpecial && clearedLen >= 10) return 'Divine Blast!';
  if (combo >= 4) return 'Sugar Crush!';
  if (combo === 3) return 'Delicious!';
  if (combo === 2 || clearedLen >= 5) return 'Sweet!';
  return null;
}

function resolveClearPass(
  state: Match3State,
  cells: (CandyCell | null)[],
  clearIndices: Set<number>,
  spawns: { index: number; cell: CandyCell }[],
  nextCombo: number,
  movesDelta: number,
  usedSpecial: boolean,
  rng: () => number
): Match3State {
  const burstEvents: MatchBurstEvent[] = [];
  let extraMoves = 0;
  let scoreGain = 0;

  for (const idx of clearIndices) {
    const c = cells[idx];
    if (!c) continue;
    burstEvents.push({ index: idx, color: c.color });
    if (c.bonusPlus5) extraMoves += 5;
    scoreGain += (c.special !== 'normal' ? 180 : 90) * nextCombo;
  }

  const working = [...cells];
  for (const idx of clearIndices) {
    working[idx] = null;
  }
  for (const sp of spawns) {
    working[sp.index] = sp.cell;
  }

  let refilled = applyGravityAndFill(working, state.colorCount, rng);
  let hasFollowUpMatches = detectMatchClusters(refilled, MATCH3_GRID_SIZE).length > 0;
  let eventType: Match3State['lastEvent'] = usedSpecial ? 'special' : 'pop';

  if (!hasFollowUpMatches && !findMatch3Hint({ cells: refilled, gridSize: MATCH3_GRID_SIZE })) {
    refilled = buildGuaranteedPlayableMatch3Board(state.colorCount, rng);
    eventType = 'reshuffle';
  }

  const nextScore = state.score + scoreGain + (spawns.length > 0 ? 150 : 0);
  const nextMoves =
    state.mode === 'candy_moves'
      ? Math.max(0, state.movesLeft + movesDelta + extraMoves)
      : state.movesLeft;

  const willFinish =
    !hasFollowUpMatches && state.mode === 'candy_moves' && nextMoves <= 0;

  return {
    ...state,
    cells: refilled,
    score: nextScore,
    movesLeft: nextMoves,
    combo: nextCombo,
    cascading: hasFollowUpMatches,
    finished: willFinish,
    won: nextScore >= state.targetScore,
    lastClearedCells: burstEvents,
    lastCallout:
      extraMoves > 0
        ? `+${extraMoves} Moves!`
        : getSweetCallout(nextCombo, burstEvents.length, usedSpecial),
    lastEvent: eventType,
  };
}

export function swapMatch3Candies(
  state: Match3State,
  idxA: number,
  idxB: number,
  rng: () => number = Math.random
): { nextState: Match3State; valid: boolean } {
  if (state.finished || state.cascading) {
    return { nextState: state, valid: false };
  }
  const size = state.gridSize;
  const r1 = Math.floor(idxA / size);
  const c1 = idxA % size;
  const r2 = Math.floor(idxB / size);
  const c2 = idxB % size;
  if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) {
    return { nextState: state, valid: false };
  }

  const cellA = state.cells[idxA];
  const cellB = state.cells[idxB];
  if (!cellA || !cellB) return { nextState: state, valid: false };

  const swapped = [...state.cells];
  swapped[idxA] = cellB;
  swapped[idxB] = cellA;

  // 1. Bomb + Anything special swap
  if (cellA.special === 'bomb' || cellB.special === 'bomb') {
    const clearSet = new Set<number>([idxA, idxB]);
    if (cellA.special === 'bomb' && cellB.special === 'bomb') {
      for (let i = 0; i < size * size; i++) clearSet.add(i);
    } else {
      const targetColor = cellA.special === 'bomb' ? cellB.color : cellA.color;
      for (let i = 0; i < size * size; i++) {
        if (swapped[i]?.color === targetColor) clearSet.add(i);
      }
    }
    const expanded = expandClearQueue(swapped, Array.from(clearSet), size);
    return {
      valid: true,
      nextState: resolveClearPass(state, swapped, expanded, [], 1, -1, true, rng),
    };
  }

  // 2. Two Specials swapped together -> instant cross/mega blast
  if (cellA.special !== 'normal' && cellB.special !== 'normal') {
    const seed = new Set<number>([idxA, idxB]);
    for (let cc = 0; cc < size; cc++) seed.add(r2 * size + cc);
    for (let rr = 0; rr < size; rr++) seed.add(rr * size + c2);
    const expanded = expandClearQueue(swapped, Array.from(seed), size);
    return {
      valid: true,
      nextState: resolveClearPass(state, swapped, expanded, [], 1, -1, true, rng),
    };
  }

  // 3. Standard Match-3 detection
  const clusters = detectMatchClusters(swapped, size);
  if (clusters.length === 0) {
    return {
      valid: false,
      nextState: {
        ...state,
        lastEvent: 'invalid',
        lastClearedCells: [],
        lastCallout: null,
      },
    };
  }

  const initialClear: number[] = [];
  const spawns: { index: number; cell: CandyCell }[] = [];

  for (const cl of clusters) {
    for (const idx of cl.indices) initialClear.push(idx);
    if (cl.spawnSpecial !== 'normal') {
      const preferredIdx = cl.indices.includes(idxB)
        ? idxB
        : cl.indices.includes(idxA)
        ? idxA
        : cl.spawnIndex;
      spawns.push({
        index: preferredIdx,
        cell: {
          id: allocCandyId(),
          color: cl.color,
          special: cl.spawnSpecial,
        },
      });
    }
  }

  const expanded = expandClearQueue(swapped, initialClear, size);
  return {
    valid: true,
    nextState: resolveClearPass(
      state,
      swapped,
      expanded,
      spawns,
      1,
      -1,
      spawns.length > 0 || expanded.size > initialClear.length,
      rng
    ),
  };
}

export function stepMatch3Cascade(
  state: Match3State,
  rng: () => number = Math.random
): Match3State {
  if (!state.cascading || state.finished) return state;

  const clusters = detectMatchClusters(state.cells, MATCH3_GRID_SIZE);
  if (clusters.length === 0) {
    const finished = state.mode === 'candy_moves' && state.movesLeft <= 0;
    return {
      ...state,
      cascading: false,
      finished,
      won: state.score >= state.targetScore,
      lastClearedCells: [],
      lastEvent: 'idle',
    };
  }

  const nextCombo = state.combo + 1;
  const initialClear: number[] = [];
  const spawns: { index: number; cell: CandyCell }[] = [];

  for (const cl of clusters) {
    for (const idx of cl.indices) initialClear.push(idx);
    if (cl.spawnSpecial !== 'normal') {
      spawns.push({
        index: cl.spawnIndex,
        cell: {
          id: allocCandyId(),
          color: cl.color,
          special: cl.spawnSpecial,
        },
      });
    }
  }

  const expanded = expandClearQueue(state.cells, initialClear, MATCH3_GRID_SIZE);
  return resolveClearPass(
    state,
    state.cells,
    expanded,
    spawns,
    nextCombo,
    0,
    spawns.length > 0 || expanded.size > initialClear.length,
    rng
  );
}

export function applyLollipopBooster(
  state: Match3State,
  targetIdx: number,
  rng: () => number = Math.random
): Match3State {
  if (state.finished || state.cascading || state.lollipops <= 0) return state;
  if (!state.cells[targetIdx]) return state;

  const expanded = expandClearQueue(state.cells, [targetIdx], MATCH3_GRID_SIZE);
  const next = resolveClearPass(state, state.cells, expanded, [], 1, 0, true, rng);
  return {
    ...next,
    lollipops: state.lollipops - 1,
    lastCallout: 'Lollipop Smash!',
  };
}
