export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';

export interface LudoCoord {
  row: number;
  col: number;
}

export interface LudoPlayerSlot {
  seatIndex: number;
  color: LudoColor;
  name: string;
  isComputer: boolean;
  startOffset: number;
  tokens: [number, number, number, number]; // -1 = yard, 0..50 = main track steps, 51..55 = home stretch, 56 = home center
  finishedRank: number | null;
}

export interface LudoEngineState {
  players: LudoPlayerSlot[];
  activeSeat: number;
  dice: number | null;
  awaitingMove: boolean;
  consecutiveSixes: number;
  winnerSeat: number | null;
  statusMessage: string;
  moveCount: number;
}

export const LUDO_MAIN_TRACK: readonly LudoCoord[] = [
  // 0..4: Red start straight right (row 6, col 1..5)
  { row: 6, col: 1 },
  { row: 6, col: 2 },
  { row: 6, col: 3 },
  { row: 6, col: 4 },
  { row: 6, col: 5 },
  // 5..10: Up col 6 (row 5..0)
  { row: 5, col: 6 },
  { row: 4, col: 6 },
  { row: 3, col: 6 },
  { row: 2, col: 6 },
  { row: 1, col: 6 },
  { row: 0, col: 6 },
  // 11: Top bridge
  { row: 0, col: 7 },
  // 12..17: Down col 8 (row 0..5; 13 is Green start)
  { row: 0, col: 8 },
  { row: 1, col: 8 },
  { row: 2, col: 8 },
  { row: 3, col: 8 },
  { row: 4, col: 8 },
  { row: 5, col: 8 },
  // 18..23: Right row 6 (col 9..14)
  { row: 6, col: 9 },
  { row: 6, col: 10 },
  { row: 6, col: 11 },
  { row: 6, col: 12 },
  { row: 6, col: 13 },
  { row: 6, col: 14 },
  // 24: Right bridge
  { row: 7, col: 14 },
  // 25..30: Left row 8 (col 14..9; 26 is Yellow start)
  { row: 8, col: 14 },
  { row: 8, col: 13 },
  { row: 8, col: 12 },
  { row: 8, col: 11 },
  { row: 8, col: 10 },
  { row: 8, col: 9 },
  // 31..36: Down col 8 (row 9..14)
  { row: 9, col: 8 },
  { row: 10, col: 8 },
  { row: 11, col: 8 },
  { row: 12, col: 8 },
  { row: 13, col: 8 },
  { row: 14, col: 8 },
  // 37: Bottom bridge
  { row: 14, col: 7 },
  // 38..43: Up col 6 (row 14..9; 39 is Blue start)
  { row: 14, col: 6 },
  { row: 13, col: 6 },
  { row: 12, col: 6 },
  { row: 11, col: 6 },
  { row: 10, col: 6 },
  { row: 9, col: 6 },
  // 44..49: Left row 8 (col 5..0)
  { row: 8, col: 5 },
  { row: 8, col: 4 },
  { row: 8, col: 3 },
  { row: 8, col: 2 },
  { row: 8, col: 1 },
  { row: 8, col: 0 },
  // 50: Left bridge
  { row: 7, col: 0 },
  // 51: Corner entry just before Red start
  { row: 6, col: 0 },
];

export const LUDO_SAFE_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);

export const LUDO_HOME_COLUMNS: Record<LudoColor, readonly LudoCoord[]> = {
  red: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
    { row: 7, col: 6 },
  ],
  green: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
    { row: 6, col: 7 },
  ],
  yellow: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
    { row: 7, col: 8 },
  ],
  blue: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
    { row: 8, col: 7 },
  ],
};

export const LUDO_YARD_COORDS: Record<LudoColor, readonly LudoCoord[]> = {
  red: [
    { row: 1.5, col: 1.5 },
    { row: 1.5, col: 3.5 },
    { row: 3.5, col: 1.5 },
    { row: 3.5, col: 3.5 },
  ],
  green: [
    { row: 1.5, col: 10.5 },
    { row: 1.5, col: 12.5 },
    { row: 3.5, col: 10.5 },
    { row: 3.5, col: 12.5 },
  ],
  yellow: [
    { row: 10.5, col: 10.5 },
    { row: 10.5, col: 12.5 },
    { row: 12.5, col: 10.5 },
    { row: 12.5, col: 12.5 },
  ],
  blue: [
    { row: 10.5, col: 1.5 },
    { row: 10.5, col: 3.5 },
    { row: 12.5, col: 1.5 },
    { row: 12.5, col: 3.5 },
  ],
};

const COLOR_START_OFFSET: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export function createInitialLudoState(
  roster: { name: string; isComputer: boolean }[]
): LudoEngineState {
  const colors: LudoColor[] =
    roster.length === 2
      ? ['red', 'yellow']
      : roster.length === 3
      ? ['red', 'green', 'yellow']
      : ['red', 'green', 'yellow', 'blue'];

  const players: LudoPlayerSlot[] = roster.slice(0, 4).map((p, idx) => {
    const color = colors[idx];
    return {
      seatIndex: idx,
      color,
      name: p.name,
      isComputer: p.isComputer,
      startOffset: COLOR_START_OFFSET[color],
      tokens: [-1, -1, -1, -1],
      finishedRank: null,
    };
  });

  return {
    players,
    activeSeat: 0,
    dice: null,
    awaitingMove: false,
    consecutiveSixes: 0,
    winnerSeat: null,
    statusMessage: `${players[0]?.name || 'Red'}'s turn — Roll the dice`,
    moveCount: 0,
  };
}

export function getTokenGlobalTrackIndex(
  player: LudoPlayerSlot,
  tokenStep: number
): number | null {
  if (tokenStep < 0 || tokenStep > 50) return null;
  return (player.startOffset + tokenStep) % 52;
}

export function getTokenBoardCoord(
  player: LudoPlayerSlot,
  tokenIdx: number
): LudoCoord {
  const step = player.tokens[tokenIdx];
  if (step < 0) {
    return LUDO_YARD_COORDS[player.color][tokenIdx];
  }
  if (step <= 50) {
    const idx = (player.startOffset + step) % 52;
    return LUDO_MAIN_TRACK[idx];
  }
  const homeIdx = Math.min(5, step - 51);
  return LUDO_HOME_COLUMNS[player.color][homeIdx];
}

export function getMovableTokenIndices(
  state: LudoEngineState,
  seatIndex: number,
  dice: number
): number[] {
  const player = state.players[seatIndex];
  if (!player || player.finishedRank !== null) return [];

  const movable: number[] = [];
  for (let i = 0; i < 4; i++) {
    const step = player.tokens[i];
    if (step === 56) continue;
    if (step === -1) {
      if (dice === 6) movable.push(i);
    } else if (step + dice <= 56) {
      movable.push(i);
    }
  }
  return movable;
}

export function applyDiceRoll(
  state: LudoEngineState,
  rolledValue: number
): LudoEngineState {
  if (state.winnerSeat !== null || state.awaitingMove) return state;

  const currentPlayer = state.players[state.activeSeat];
  const nextSixes = rolledValue === 6 ? state.consecutiveSixes + 1 : 0;

  // Triple six foul rule
  if (nextSixes >= 3) {
    const nextSeat = findNextActiveSeat(state.players, state.activeSeat);
    const nextPlayer = state.players[nextSeat];
    return {
      ...state,
      dice: rolledValue,
      awaitingMove: false,
      consecutiveSixes: 0,
      activeSeat: nextSeat,
      statusMessage: `${currentPlayer.name} rolled three 6s! Turn passes to ${nextPlayer.name}.`,
    };
  }

  const legal = getMovableTokenIndices(state, state.activeSeat, rolledValue);
  if (legal.length === 0) {
    const nextSeat = findNextActiveSeat(state.players, state.activeSeat);
    const nextPlayer = state.players[nextSeat];
    return {
      ...state,
      dice: rolledValue,
      awaitingMove: false,
      consecutiveSixes: 0,
      activeSeat: nextSeat,
      statusMessage: `${currentPlayer.name} rolled ${rolledValue} (no legal move). ${nextPlayer.name}'s turn.`,
    };
  }

  return {
    ...state,
    dice: rolledValue,
    awaitingMove: true,
    consecutiveSixes: nextSixes,
    statusMessage: `${currentPlayer.name} rolled ${rolledValue} — choose a token`,
  };
}

function findNextActiveSeat(players: LudoPlayerSlot[], fromSeat: number): number {
  const total = players.length;
  for (let offset = 1; offset <= total; offset++) {
    const candidate = (fromSeat + offset) % total;
    if (players[candidate].finishedRank === null) {
      return candidate;
    }
  }
  return fromSeat;
}

export function applyTokenMove(
  state: LudoEngineState,
  tokenIndex: number
): { nextState: LudoEngineState; captured: boolean; reachedHome: boolean } {
  if (!state.awaitingMove || state.dice === null || state.winnerSeat !== null) {
    return { nextState: state, captured: false, reachedHome: false };
  }

  const dice = state.dice;
  const mover = state.players[state.activeSeat];
  const currentStep = mover.tokens[tokenIndex];
  const legal = getMovableTokenIndices(state, state.activeSeat, dice);
  if (!legal.includes(tokenIndex)) {
    return { nextState: state, captured: false, reachedHome: false };
  }

  const targetStep = currentStep === -1 ? 0 : currentStep + dice;
  const reachedHome = targetStep === 56;
  const nextPlayers: LudoPlayerSlot[] = state.players.map((p) => ({
    ...p,
    tokens: [...p.tokens] as [number, number, number, number],
  }));

  const updatedMover = nextPlayers[state.activeSeat];
  updatedMover.tokens[tokenIndex] = targetStep;

  let captured = false;
  const destGlobal = getTokenGlobalTrackIndex(updatedMover, targetStep);
  if (destGlobal !== null && !LUDO_SAFE_INDICES.has(destGlobal)) {
    for (let s = 0; s < nextPlayers.length; s++) {
      if (s === state.activeSeat) continue;
      const opp = nextPlayers[s];
      for (let t = 0; t < 4; t++) {
        const oppGlobal = getTokenGlobalTrackIndex(opp, opp.tokens[t]);
        if (oppGlobal === destGlobal) {
          opp.tokens[t] = -1;
          captured = true;
        }
      }
    }
  }

  const allHome = updatedMover.tokens.every((t) => t === 56);
  let winnerSeat = state.winnerSeat;
  if (allHome) {
    updatedMover.finishedRank = 1;
    winnerSeat = state.activeSeat;
    return {
      nextState: {
        ...state,
        players: nextPlayers,
        awaitingMove: false,
        winnerSeat,
        moveCount: state.moveCount + 1,
        statusMessage: `${updatedMover.name} wins the match!`,
      },
      captured,
      reachedHome,
    };
  }

  const getsBonusTurn = dice === 6 || captured || reachedHome;
  const nextSeat = getsBonusTurn
    ? state.activeSeat
    : findNextActiveSeat(nextPlayers, state.activeSeat);
  const nextPlayer = nextPlayers[nextSeat];

  const msg = captured
    ? `${updatedMover.name} captured an opponent! Bonus roll!`
    : reachedHome
    ? `${updatedMover.name} reached Home! Bonus roll!`
    : dice === 6
    ? `${updatedMover.name} gets a bonus roll for rolling 6!`
    : `${nextPlayer.name}'s turn — Roll the dice`;

  return {
    nextState: {
      ...state,
      players: nextPlayers,
      activeSeat: nextSeat,
      awaitingMove: false,
      consecutiveSixes: getsBonusTurn ? state.consecutiveSixes : 0,
      winnerSeat: null,
      moveCount: state.moveCount + 1,
      statusMessage: msg,
    },
    captured,
    reachedHome,
  };
}

export function chooseBestLudoMove(state: LudoEngineState): number | null {
  if (!state.awaitingMove || state.dice === null) return null;
  const dice = state.dice;
  const legal = getMovableTokenIndices(state, state.activeSeat, dice);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const mover = state.players[state.activeSeat];
  let bestIdx = legal[0];
  let bestScore = -9999;

  for (const idx of legal) {
    const curStep = mover.tokens[idx];
    const nextStep = curStep === -1 ? 0 : curStep + dice;
    let score = 0;

    if (nextStep === 56) score += 160;
    else if (curStep === -1) score += 85;
    else score += nextStep * 0.8;

    // Check capture bonus
    const destGlobal = getTokenGlobalTrackIndex(mover, nextStep);
    if (destGlobal !== null && !LUDO_SAFE_INDICES.has(destGlobal)) {
      for (const opp of state.players) {
        if (opp.seatIndex === mover.seatIndex) continue;
        if (opp.tokens.some((t) => getTokenGlobalTrackIndex(opp, t) === destGlobal)) {
          score += 130;
        }
      }
    }

    if (destGlobal !== null && LUDO_SAFE_INDICES.has(destGlobal)) {
      score += 55;
    }

    // Escape danger if currently on unsafe square near opponents
    const curGlobal = getTokenGlobalTrackIndex(mover, curStep);
    if (curGlobal !== null && !LUDO_SAFE_INDICES.has(curGlobal)) {
      for (const opp of state.players) {
        if (opp.seatIndex === mover.seatIndex) continue;
        for (const t of opp.tokens) {
          const og = getTokenGlobalTrackIndex(opp, t);
          if (og !== null) {
            const diff = (curGlobal - og + 52) % 52;
            if (diff >= 1 && diff <= 6) {
              score += 45;
            }
          }
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  return bestIdx;
}
