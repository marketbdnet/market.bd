export type ChessColor = 'w' | 'b';
export type ChessPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type ChessDifficulty = 'easy' | 'medium' | 'hard';

export interface ChessPiece {
  color: ChessColor;
  type: ChessPieceType;
}

export interface ChessSquare {
  row: number;
  col: number;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessMove {
  from: ChessSquare;
  to: ChessSquare;
  promotion?: 'q' | 'r' | 'b' | 'n';
  isCapture?: boolean;
  isCastle?: 'K' | 'Q';
  isEnPassant?: boolean;
  notation: string;
}

export interface ChessState {
  board: (ChessPiece | null)[][];
  turn: ChessColor;
  castling: CastlingRights;
  enPassantTarget: ChessSquare | null;
  halfMoveClock: number;
  fullMoveNumber: number;
  moveHistory: ChessMove[];
  capturedWhite: ChessPiece[];
  capturedBlack: ChessPiece[];
  status: 'playing' | 'check' | 'checkmate' | 'stalemate' | 'draw';
  winner: ChessColor | 'draw' | null;
  inCheckColor: ChessColor | null;
  lastMove: ChessMove | null;
  endReason?: 'checkmate' | 'stalemate' | 'insufficient_material' | 'fifty_move' | 'resign' | 'timeout';
}

const FILES = 'abcdefgh';

export function squareName(sq: ChessSquare): string {
  return `${FILES[sq.col]}${8 - sq.row}`;
}

export function oppositeColor(color: ChessColor): ChessColor {
  return color === 'w' ? 'b' : 'w';
}

function cloneBoard(board: (ChessPiece | null)[][]): (ChessPiece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function createInitialChessState(): ChessState {
  const board: (ChessPiece | null)[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null)
  );

  const backRank: ChessPieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let col = 0; col < 8; col++) {
    board[0][col] = { color: 'b', type: backRank[col] };
    board[1][col] = { color: 'b', type: 'p' };
    board[6][col] = { color: 'w', type: 'p' };
    board[7][col] = { color: 'w', type: backRank[col] };
  }

  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassantTarget: null,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    moveHistory: [],
    capturedWhite: [],
    capturedBlack: [],
    status: 'playing',
    winner: null,
    inCheckColor: null,
    lastMove: null,
  };
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function findKingSquare(
  board: (ChessPiece | null)[][],
  color: ChessColor
): ChessSquare | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (piece && piece.color === color && piece.type === 'k') {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function isSquareAttacked(
  board: (ChessPiece | null)[][],
  sq: ChessSquare,
  byColor: ChessColor
): boolean {
  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = sq.row + pawnDir;
    const pc = sq.col + dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knight attacks
  const knightOffsets = [
    [-2, -1],
    [-2, 1],
    [-1, -2],
    [-1, 2],
    [1, -2],
    [1, 2],
    [2, -1],
    [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = sq.row + dr;
    const nc = sq.col + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const kr = sq.row + dr;
      const kc = sq.col + dc;
      if (inBounds(kr, kc)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Orthogonal (Rook / Queen)
  const orthoDirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dr, dc] of orthoDirs) {
    let r = sq.row + dr;
    let c = sq.col + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Diagonal (Bishop / Queen)
  const diagDirs = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];
  for (const [dr, dc] of diagDirs) {
    let r = sq.row + dr;
    let c = sq.col + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

function isInCheck(board: (ChessPiece | null)[][], color: ChessColor): boolean {
  const king = findKingSquare(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king, oppositeColor(color));
}

function formatBasicNotation(
  piece: ChessPiece,
  from: ChessSquare,
  to: ChessSquare,
  isCapture: boolean,
  isCastle?: 'K' | 'Q',
  promotion?: 'q' | 'r' | 'b' | 'n'
): string {
  if (isCastle === 'K') return 'O-O';
  if (isCastle === 'Q') return 'O-O-O';

  const target = squareName(to);
  if (piece.type === 'p') {
    const base = isCapture ? `${FILES[from.col]}x${target}` : target;
    return promotion ? `${base}=${promotion.toUpperCase()}` : base;
  }

  const pieceLetter = piece.type.toUpperCase();
  return `${pieceLetter}${isCapture ? 'x' : ''}${target}`;
}

function generatePseudoMovesForSquare(
  state: ChessState,
  row: number,
  col: number
): ChessMove[] {
  const piece = state.board[row][col];
  if (!piece) return [];
  const moves: ChessMove[] = [];
  const color = piece.color;
  const enemy = oppositeColor(color);
  const from = { row, col };

  if (piece.type === 'p') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    const promoRow = color === 'w' ? 0 : 7;

    // 1-step forward
    const r1 = row + dir;
    if (inBounds(r1, col) && !state.board[r1][col]) {
      if (r1 === promoRow) {
        for (const promo of ['q', 'r', 'b', 'n'] as const) {
          moves.push({
            from,
            to: { row: r1, col },
            promotion: promo,
            notation: formatBasicNotation(piece, from, { row: r1, col }, false, undefined, promo),
          });
        }
      } else {
        moves.push({
          from,
          to: { row: r1, col },
          notation: formatBasicNotation(piece, from, { row: r1, col }, false),
        });
        // 2-step from start
        const r2 = row + dir * 2;
        if (row === startRow && inBounds(r2, col) && !state.board[r2][col]) {
          moves.push({
            from,
            to: { row: r2, col },
            notation: formatBasicNotation(piece, from, { row: r2, col }, false),
          });
        }
      }
    }

    // Captures + En Passant
    for (const dc of [-1, 1]) {
      const nc = col + dc;
      if (!inBounds(r1, nc)) continue;
      const target = state.board[r1][nc];
      if (target && target.color === enemy) {
        if (r1 === promoRow) {
          for (const promo of ['q', 'r', 'b', 'n'] as const) {
            moves.push({
              from,
              to: { row: r1, col: nc },
              promotion: promo,
              isCapture: true,
              notation: formatBasicNotation(piece, from, { row: r1, col: nc }, true, undefined, promo),
            });
          }
        } else {
          moves.push({
            from,
            to: { row: r1, col: nc },
            isCapture: true,
            notation: formatBasicNotation(piece, from, { row: r1, col: nc }, true),
          });
        }
      } else if (
        state.enPassantTarget &&
        state.enPassantTarget.row === r1 &&
        state.enPassantTarget.col === nc
      ) {
        moves.push({
          from,
          to: { row: r1, col: nc },
          isCapture: true,
          isEnPassant: true,
          notation: formatBasicNotation(piece, from, { row: r1, col: nc }, true),
        });
      }
    }
    return moves;
  }

  if (piece.type === 'n') {
    const offsets = [
      [-2, -1],
      [-2, 1],
      [-1, -2],
      [-1, 2],
      [1, -2],
      [1, 2],
      [2, -1],
      [2, 1],
    ];
    for (const [dr, dc] of offsets) {
      const nr = row + dr;
      const nc = col + dc;
      if (!inBounds(nr, nc)) continue;
      const target = state.board[nr][nc];
      if (!target || target.color === enemy) {
        moves.push({
          from,
          to: { row: nr, col: nc },
          isCapture: Boolean(target),
          notation: formatBasicNotation(piece, from, { row: nr, col: nc }, Boolean(target)),
        });
      }
    }
    return moves;
  }

  if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs: number[][] = [];
    if (piece.type === 'b' || piece.type === 'q') {
      dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    }
    if (piece.type === 'r' || piece.type === 'q') {
      dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    }
    for (const [dr, dc] of dirs) {
      let nr = row + dr;
      let nc = col + dc;
      while (inBounds(nr, nc)) {
        const target = state.board[nr][nc];
        if (!target) {
          moves.push({
            from,
            to: { row: nr, col: nc },
            notation: formatBasicNotation(piece, from, { row: nr, col: nc }, false),
          });
        } else {
          if (target.color === enemy) {
            moves.push({
              from,
              to: { row: nr, col: nc },
              isCapture: true,
              notation: formatBasicNotation(piece, from, { row: nr, col: nc }, true),
            });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
    return moves;
  }

  // King
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = row + dr;
      const nc = col + dc;
      if (!inBounds(nr, nc)) continue;
      const target = state.board[nr][nc];
      if (!target || target.color === enemy) {
        moves.push({
          from,
          to: { row: nr, col: nc },
          isCapture: Boolean(target),
          notation: formatBasicNotation(piece, from, { row: nr, col: nc }, Boolean(target)),
        });
      }
    }
  }

  // Castling
  const homeRow = color === 'w' ? 7 : 0;
  if (row === homeRow && col === 4 && !isSquareAttacked(state.board, from, enemy)) {
    const canKingSide = color === 'w' ? state.castling.wK : state.castling.bK;
    if (
      canKingSide &&
      !state.board[homeRow][5] &&
      !state.board[homeRow][6] &&
      state.board[homeRow][7]?.type === 'r' &&
      state.board[homeRow][7]?.color === color &&
      !isSquareAttacked(state.board, { row: homeRow, col: 5 }, enemy) &&
      !isSquareAttacked(state.board, { row: homeRow, col: 6 }, enemy)
    ) {
      moves.push({
        from,
        to: { row: homeRow, col: 6 },
        isCastle: 'K',
        notation: 'O-O',
      });
    }

    const canQueenSide = color === 'w' ? state.castling.wQ : state.castling.bQ;
    if (
      canQueenSide &&
      !state.board[homeRow][3] &&
      !state.board[homeRow][2] &&
      !state.board[homeRow][1] &&
      state.board[homeRow][0]?.type === 'r' &&
      state.board[homeRow][0]?.color === color &&
      !isSquareAttacked(state.board, { row: homeRow, col: 3 }, enemy) &&
      !isSquareAttacked(state.board, { row: homeRow, col: 2 }, enemy)
    ) {
      moves.push({
        from,
        to: { row: homeRow, col: 2 },
        isCastle: 'Q',
        notation: 'O-O-O',
      });
    }
  }

  return moves;
}

function executeMoveOnBoard(
  board: (ChessPiece | null)[][],
  move: ChessMove
): { nextBoard: (ChessPiece | null)[][]; capturedPiece: ChessPiece | null } {
  const nextBoard = cloneBoard(board);
  const moving = nextBoard[move.from.row][move.from.col];
  if (!moving) return { nextBoard, capturedPiece: null };

  let capturedPiece = nextBoard[move.to.row][move.to.col];
  nextBoard[move.from.row][move.from.col] = null;

  if (move.isEnPassant) {
    capturedPiece = nextBoard[move.from.row][move.to.col];
    nextBoard[move.from.row][move.to.col] = null;
  }

  if (move.isCastle === 'K') {
    const r = move.from.row;
    nextBoard[r][5] = nextBoard[r][7];
    nextBoard[r][7] = null;
  } else if (move.isCastle === 'Q') {
    const r = move.from.row;
    nextBoard[r][3] = nextBoard[r][0];
    nextBoard[r][0] = null;
  }

  nextBoard[move.to.row][move.to.col] = move.promotion
    ? { color: moving.color, type: move.promotion }
    : moving;

  return { nextBoard, capturedPiece };
}

export function getLegalMovesForSquare(
  state: ChessState,
  row: number,
  col: number
): ChessMove[] {
  const piece = state.board[row][col];
  if (!piece || piece.color !== state.turn) return [];
  if (state.status === 'checkmate' || state.status === 'stalemate' || state.status === 'draw') {
    return [];
  }

  const pseudo = generatePseudoMovesForSquare(state, row, col);
  return pseudo.filter((mv) => {
    const { nextBoard } = executeMoveOnBoard(state.board, mv);
    return !isInCheck(nextBoard, piece.color);
  });
}

export function getAllLegalMoves(state: ChessState, color: ChessColor = state.turn): ChessMove[] {
  if (state.status === 'checkmate' || state.status === 'stalemate' || state.status === 'draw') {
    return [];
  }
  const all: ChessMove[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (p && p.color === color) {
        const pseudo = generatePseudoMovesForSquare({ ...state, turn: color }, r, c);
        for (const mv of pseudo) {
          const { nextBoard } = executeMoveOnBoard(state.board, mv);
          if (!isInCheck(nextBoard, color)) {
            all.push(mv);
          }
        }
      }
    }
  }
  return all;
}

function hasInsufficientMaterial(board: (ChessPiece | null)[][]): boolean {
  const minors: { color: ChessColor; type: ChessPieceType; squareColor: number }[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.type === 'k') continue;
      if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
      minors.push({ color: p.color, type: p.type, squareColor: (r + c) % 2 });
    }
  }
  if (minors.length <= 1) return true;
  if (
    minors.length === 2 &&
    minors[0].type === 'b' &&
    minors[1].type === 'b' &&
    minors[0].squareColor === minors[1].squareColor
  ) {
    return true;
  }
  return false;
}

export function applyChessMove(state: ChessState, move: ChessMove): ChessState {
  const movingPiece = state.board[move.from.row][move.from.col];
  if (!movingPiece) return state;

  const { nextBoard, capturedPiece } = executeMoveOnBoard(state.board, move);
  const nextTurn = oppositeColor(state.turn);

  // Update castling rights
  const castling: CastlingRights = { ...state.castling };
  if (movingPiece.type === 'k') {
    if (movingPiece.color === 'w') {
      castling.wK = false;
      castling.wQ = false;
    } else {
      castling.bK = false;
      castling.bQ = false;
    }
  }
  if (movingPiece.type === 'r') {
    if (move.from.row === 7 && move.from.col === 0) castling.wQ = false;
    if (move.from.row === 7 && move.from.col === 7) castling.wK = false;
    if (move.from.row === 0 && move.from.col === 0) castling.bQ = false;
    if (move.from.row === 0 && move.from.col === 7) castling.bK = false;
  }
  if (move.to.row === 7 && move.to.col === 0) castling.wQ = false;
  if (move.to.row === 7 && move.to.col === 7) castling.wK = false;
  if (move.to.row === 0 && move.to.col === 0) castling.bQ = false;
  if (move.to.row === 0 && move.to.col === 7) castling.bK = false;

  // En passant target
  let enPassantTarget: ChessSquare | null = null;
  if (movingPiece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
    enPassantTarget = {
      row: (move.from.row + move.to.row) / 2,
      col: move.from.col,
    };
  }

  const nextCapturedWhite = [...state.capturedWhite];
  const nextCapturedBlack = [...state.capturedBlack];
  if (capturedPiece) {
    if (capturedPiece.color === 'w') nextCapturedWhite.push(capturedPiece);
    else nextCapturedBlack.push(capturedPiece);
  }

  const nextHalfMove =
    movingPiece.type === 'p' || capturedPiece ? 0 : state.halfMoveClock + 1;
  const nextFullMove =
    state.turn === 'b' ? state.fullMoveNumber + 1 : state.fullMoveNumber;

  const opponentInCheck = isInCheck(nextBoard, nextTurn);

  const candidateState: ChessState = {
    board: nextBoard,
    turn: nextTurn,
    castling,
    enPassantTarget,
    halfMoveClock: nextHalfMove,
    fullMoveNumber: nextFullMove,
    moveHistory: state.moveHistory,
    capturedWhite: nextCapturedWhite,
    capturedBlack: nextCapturedBlack,
    status: opponentInCheck ? 'check' : 'playing',
    winner: null,
    inCheckColor: opponentInCheck ? nextTurn : null,
    lastMove: move,
  };

  const nextLegalMoves = getAllLegalMoves(candidateState, nextTurn);
  let status: ChessState['status'] = opponentInCheck ? 'check' : 'playing';
  let winner: ChessState['winner'] = null;
  let endReason: ChessState['endReason'] = undefined;
  let notationSuffix = opponentInCheck ? '+' : '';

  if (nextLegalMoves.length === 0) {
    if (opponentInCheck) {
      status = 'checkmate';
      winner = state.turn;
      endReason = 'checkmate';
      notationSuffix = '#';
    } else {
      status = 'stalemate';
      winner = 'draw';
      endReason = 'stalemate';
    }
  } else if (hasInsufficientMaterial(nextBoard)) {
    status = 'draw';
    winner = 'draw';
    endReason = 'insufficient_material';
  } else if (nextHalfMove >= 100) {
    status = 'draw';
    winner = 'draw';
    endReason = 'fifty_move';
  }

  const recordedMove: ChessMove = {
    ...move,
    notation: `${move.notation}${notationSuffix}`,
  };

  return {
    ...candidateState,
    status,
    winner,
    endReason,
    lastMove: recordedMove,
    moveHistory: [...state.moveHistory, recordedMove],
  };
}

const PIECE_VALUES: Record<ChessPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Positional piece-square bonuses from White's perspective (flipped vertically for Black)
const PAWN_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 27, 27, 10, 5, 5],
  [0, 0, 0, 24, 24, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -22, -22, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 10, 15, 15, 10, 0, -30],
  [-30, 5, 15, 20, 20, 15, 5, -30],
  [-30, 0, 15, 20, 20, 15, 0, -30],
  [-30, 5, 10, 15, 15, 10, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const CENTER_CONTROL_PST = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 5, 5, 5, 5, 0, -10],
  [-10, 5, 10, 12, 12, 10, 5, -10],
  [-5, 5, 12, 16, 16, 12, 5, -5],
  [-5, 5, 12, 16, 16, 12, 5, -5],
  [-10, 5, 10, 12, 12, 10, 5, -10],
  [-10, 0, 5, 5, 5, 5, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

export function evaluateChessBoard(state: ChessState): number {
  if (state.status === 'checkmate') {
    return state.winner === 'w' ? 99999 : -99999;
  }
  if (state.status === 'stalemate' || state.status === 'draw') {
    return 0;
  }

  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      const pstRow = p.color === 'w' ? r : 7 - r;
      let val = PIECE_VALUES[p.type];
      if (p.type === 'p') val += PAWN_PST[pstRow][c];
      else if (p.type === 'n') val += KNIGHT_PST[pstRow][c];
      else if (p.type === 'b' || p.type === 'q') val += CENTER_CONTROL_PST[pstRow][c];
      score += p.color === 'w' ? val : -val;
    }
  }
  return score;
}

export function getMaterialAdvantage(state: ChessState): number {
  const matVal: Record<ChessPieceType, number> = {
    p: 1,
    n: 3,
    b: 3,
    r: 5,
    q: 9,
    k: 0,
  };
  let whiteMat = 0;
  let blackMat = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      if (p.color === 'w') whiteMat += matVal[p.type];
      else blackMat += matVal[p.type];
    }
  }
  return whiteMat - blackMat;
}

function orderMoves(state: ChessState, moves: ChessMove[]): ChessMove[] {
  return [...moves].sort((a, b) => {
    const scoreA =
      (a.promotion ? 900 : 0) +
      (a.isCapture ? 200 + (PIECE_VALUES[state.board[a.to.row][a.to.col]?.type || 'p'] || 100) : 0) +
      (a.isCastle ? 60 : 0);
    const scoreB =
      (b.promotion ? 900 : 0) +
      (b.isCapture ? 200 + (PIECE_VALUES[state.board[b.to.row][b.to.col]?.type || 'p'] || 100) : 0) +
      (b.isCastle ? 60 : 0);
    return scoreB - scoreA;
  });
}

function minimaxAlphaBeta(
  state: ChessState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean
): number {
  if (
    depth === 0 ||
    state.status === 'checkmate' ||
    state.status === 'stalemate' ||
    state.status === 'draw'
  ) {
    const baseEval = evaluateChessBoard(state);
    // Prefer faster checkmate
    if (state.status === 'checkmate') {
      return state.winner === 'w' ? 99000 + depth * 50 : -99000 - depth * 50;
    }
    return baseEval;
  }

  const moves = orderMoves(state, getAllLegalMoves(state, state.turn));
  if (moves.length === 0) {
    return evaluateChessBoard(state);
  }

  if (maximizingWhite) {
    let best = -Infinity;
    for (const mv of moves) {
      const next = applyChessMove(state, mv);
      const val = minimaxAlphaBeta(next, depth - 1, alpha, beta, false);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const mv of moves) {
      const next = applyChessMove(state, mv);
      const val = minimaxAlphaBeta(next, depth - 1, alpha, beta, true);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function chooseBestChessMove(
  state: ChessState,
  difficulty: ChessDifficulty = 'medium',
  rng: () => number = Math.random
): ChessMove | null {
  const legal = orderMoves(state, getAllLegalMoves(state, state.turn));
  if (legal.length === 0) return null;

  const maximizingWhite = state.turn === 'w';
  const depth = difficulty === 'hard' ? 3 : difficulty === 'medium' ? 2 : 1;

  const scored: { move: ChessMove; score: number }[] = [];
  for (const mv of legal) {
    const next = applyChessMove(state, mv);
    const val = minimaxAlphaBeta(
      next,
      depth - 1,
      -Infinity,
      Infinity,
      !maximizingWhite
    );
    scored.push({ move: mv, score: val });
  }

  scored.sort((a, b) => (maximizingWhite ? b.score - a.score : a.score - b.score));

  if (difficulty === 'easy' && scored.length > 1) {
    const pool = scored.slice(0, Math.min(3, scored.length));
    return pool[Math.floor(rng() * pool.length)].move;
  }

  const topScore = scored[0].score;
  const tiedBest = scored.filter((item) => Math.abs(item.score - topScore) <= 4);
  return tiedBest[Math.floor(rng() * tiedBest.length)].move;
}
