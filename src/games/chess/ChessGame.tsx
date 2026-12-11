import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Camera,
  Clock,
  Flag,
  Globe,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { getGameBySlug } from '../config/gamesCatalog';
import { useGameZone } from '../context/GameContext';
import { ViewportBrandSeal } from '../components/GameBrandIcons';
import { GameIntroScreen, GameOverPanel } from '../components/GameFlowShell';
import { GameSharedHud } from '../components/GameSharedHud';
import { OnlineRoomSetup } from '../components/OnlineRoomSetup';
import { gameAudioEngine } from '../services/gameAudioEngine';
import {
  GameMultiplayerSession,
  GamesWsIncomingEvent,
  OnlineRoomSnapshot,
} from '../services/gameMultiplayerClient';
import { GameFlowStage, GameModeId } from '../types';
import {
  applyChessMove,
  ChessColor,
  ChessDifficulty,
  ChessMove,
  ChessSquare,
  ChessState,
  chooseBestChessMove,
  createInitialChessState,
  getLegalMovesForSquare,
  getMaterialAdvantage,
} from './chessEngine';
import { ChessPieceSvg } from './chessPiecesSvg';
import { Chess3DViewport } from './Chess3DViewport';

type TimeControlOption = 0 | 300 | 600;

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const ChessGame: React.FC = () => {
  const gameMeta = getGameBySlug('chess')!;
  const { player, brandLogoUrl, personalStats, recordCompletedRun, navigateToLobby } =
    useGameZone();

  const [stage, setStage] = useState<GameFlowStage>('INTRO');
  const [selectedMode, setSelectedMode] = useState<GameModeId>('computer');
  const [aiDifficulty, setAiDifficulty] = useState<ChessDifficulty>('medium');
  const [humanSidePref, setHumanSidePref] = useState<ChessColor | 'random'>('w');
  const [humanColor, setHumanColor] = useState<ChessColor>('w');
  const [timeControlSec, setTimeControlSec] = useState<TimeControlOption>(600);
  const [showOnlineSetup, setShowOnlineSetup] = useState(false);

  const [chess, setChess] = useState<ChessState>(() => createInitialChessState());
  const [selectedSq, setSelectedSq] = useState<ChessSquare | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<ChessMove[] | null>(null);
  const [flippedBoard, setFlippedBoard] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<'iso' | 'top'>('iso');

  const [whiteClockSec, setWhiteClockSec] = useState<number>(600);
  const [blackClockSec, setBlackClockSec] = useState<number>(600);
  const [activeTimedSec, setActiveTimedSec] = useState<TimeControlOption>(600);

  const mpSessionRef = useRef<GameMultiplayerSession | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [yourSeat, setYourSeat] = useState<number>(0);
  const roundStartMsRef = useRef<number>(Date.now());
  const roundSavedRef = useRef<boolean>(false);

  const cleanupMpSession = useCallback(() => {
    if (mpSessionRef.current) {
      mpSessionRef.current.leaveRoom(onlineRoom?.code);
      mpSessionRef.current.close();
      mpSessionRef.current = null;
    }
    setOnlineRoom(null);
  }, [onlineRoom?.code]);

  useEffect(() => {
    return () => {
      if (mpSessionRef.current) {
        mpSessionRef.current.close();
        mpSessionRef.current = null;
      }
    };
  }, []);

  const startOfflineChess = useCallback(
    (mode: 'computer' | 'local') => {
      cleanupMpSession();
      gameAudioEngine.playButtonClick();
      const chosenSide: ChessColor =
        mode === 'local'
          ? 'w'
          : humanSidePref === 'random'
          ? Math.random() < 0.5
            ? 'w'
            : 'b'
          : humanSidePref;

      setSelectedMode(mode);
      setHumanColor(chosenSide);
      setFlippedBoard(mode === 'computer' && chosenSide === 'b');
      setSelectedSq(null);
      setPendingPromotion(null);
      setActiveTimedSec(timeControlSec);
      setWhiteClockSec(timeControlSec);
      setBlackClockSec(timeControlSec);
      roundStartMsRef.current = Date.now();
      roundSavedRef.current = false;
      setChess(createInitialChessState());
      setShowOnlineSetup(false);
      setStage('PLAYING');
    },
    [cleanupMpSession, humanSidePref, timeControlSec]
  );

  const handleOnlineMatchReady = useCallback(
    (ctx: { session: GameMultiplayerSession; room: OnlineRoomSnapshot; yourSeat: number }) => {
      mpSessionRef.current = ctx.session;
      setOnlineRoom(ctx.room);
      setYourSeat(ctx.yourSeat);
      setSelectedMode('online');
      setShowOnlineSetup(false);

      const myColor: ChessColor = ctx.yourSeat === 0 ? 'w' : 'b';
      const roomTime = Number(ctx.room.options?.timeControlSec ?? 600) as TimeControlOption;
      const safeTime: TimeControlOption =
        roomTime === 0 || roomTime === 300 || roomTime === 600 ? roomTime : 600;

      setHumanColor(myColor);
      setFlippedBoard(myColor === 'b');
      setSelectedSq(null);
      setPendingPromotion(null);
      setActiveTimedSec(safeTime);
      setWhiteClockSec(safeTime);
      setBlackClockSec(safeTime);
      roundStartMsRef.current = Date.now();
      roundSavedRef.current = false;
      setChess(createInitialChessState());
      setStage('PLAYING');
    },
    []
  );

  // Wire Online WebSocket Chess moves & rematch
  useEffect(() => {
    const session = mpSessionRef.current;
    if (!session || selectedMode !== 'online' || stage === 'INTRO' || stage === 'MODE_SELECT') {
      return;
    }

    const wired = session as unknown as {
      onEvent: (ev: GamesWsIncomingEvent) => void;
    };
    const prevHandler = wired.onEvent;
    wired.onEvent = (ev: GamesWsIncomingEvent) => {
      if (ev.type === 'game:room_state') {
        setOnlineRoom(ev.room);
        setYourSeat(ev.yourSeat);
        if (ev.rematchStarted) {
          const roomTime = Number(ev.room.options?.timeControlSec ?? 600) as TimeControlOption;
          const safeTime: TimeControlOption =
            roomTime === 0 || roomTime === 300 || roomTime === 600 ? roomTime : 600;
          setSelectedSq(null);
          setPendingPromotion(null);
          setActiveTimedSec(safeTime);
          setWhiteClockSec(safeTime);
          setBlackClockSec(safeTime);
          roundStartMsRef.current = Date.now();
          roundSavedRef.current = false;
          setChess(createInitialChessState());
          setStage('PLAYING');
        }
        return;
      }

      if (ev.type === 'game:action') {
        if (ev.actionType === 'chess_move') {
          const mv = ev.payload?.move as ChessMove;
          if (!mv) return;
          if (typeof ev.payload?.whiteClockSec === 'number') {
            setWhiteClockSec(ev.payload.whiteClockSec);
          }
          if (typeof ev.payload?.blackClockSec === 'number') {
            setBlackClockSec(ev.payload.blackClockSec);
          }
          setSelectedSq(null);
          setPendingPromotion(null);
          setChess((prev) => {
            const next = applyChessMove(prev, mv);
            if (mv.isCapture) gameAudioEngine.playCapture();
            else gameAudioEngine.playStepHop();
            if (next.winner !== null) {
              if (next.winner === 'draw') gameAudioEngine.playGameOver();
              else gameAudioEngine.playVictory();
              setStage('GAME_OVER');
            }
            return next;
          });
        } else if (ev.actionType === 'chess_resign') {
          const loserColor = ev.payload?.loserColor as ChessColor;
          const winnerColor: ChessColor = loserColor === 'w' ? 'b' : 'w';
          gameAudioEngine.playVictory();
          setChess((prev) => ({
            ...prev,
            status: 'checkmate',
            winner: winnerColor,
            endReason: 'resign',
          }));
          setStage('GAME_OVER');
        } else if (ev.actionType === 'chess_timeout') {
          const winnerColor = ev.payload?.winnerColor as ChessColor;
          gameAudioEngine.playVictory();
          setChess((prev) => ({
            ...prev,
            status: 'checkmate',
            winner: winnerColor,
            endReason: 'timeout',
          }));
          setStage('GAME_OVER');
        }
      }
    };

    return () => {
      wired.onEvent = prevHandler;
    };
  }, [selectedMode, stage]);

  const isGameEnded =
    chess.status === 'checkmate' || chess.status === 'stalemate' || chess.status === 'draw';

  // Active Countdown Chess Clocks
  useEffect(() => {
    if (stage !== 'PLAYING' || activeTimedSec === 0 || isGameEnded) return;
    const timer = window.setInterval(() => {
      if (chess.turn === 'w') {
        setWhiteClockSec((prev) => {
          if (prev <= 1) {
            if (selectedMode === 'online' && mpSessionRef.current && onlineRoom && yourSeat === 0) {
              mpSessionRef.current.sendAction(
                onlineRoom.code,
                'chess_timeout',
                { winnerColor: 'b' },
                1,
                true
              );
            } else if (selectedMode !== 'online') {
              gameAudioEngine.playGameOver();
              setChess((st) => ({
                ...st,
                status: 'checkmate',
                winner: 'b',
                endReason: 'timeout',
              }));
              setStage('GAME_OVER');
            }
            return 0;
          }
          return prev - 1;
        });
      } else {
        setBlackClockSec((prev) => {
          if (prev <= 1) {
            if (selectedMode === 'online' && mpSessionRef.current && onlineRoom && yourSeat === 1) {
              mpSessionRef.current.sendAction(
                onlineRoom.code,
                'chess_timeout',
                { winnerColor: 'w' },
                0,
                true
              );
            } else if (selectedMode !== 'online') {
              gameAudioEngine.playGameOver();
              setChess((st) => ({
                ...st,
                status: 'checkmate',
                winner: 'w',
                endReason: 'timeout',
              }));
              setStage('GAME_OVER');
            }
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [stage, activeTimedSec, isGameEnded, chess.turn, selectedMode, onlineRoom, yourSeat]);

  const canHumanMoveNow =
    stage === 'PLAYING' &&
    !isGameEnded &&
    !pendingPromotion &&
    (selectedMode === 'local' ||
      (selectedMode === 'computer' && chess.turn === humanColor) ||
      (selectedMode === 'online' && chess.turn === humanColor));

  const commitMove = useCallback(
    (move: ChessMove) => {
      if (selectedMode === 'online' && mpSessionRef.current && onlineRoom) {
        const preview = applyChessMove(chess, move);
        const nextSeat = preview.turn === 'w' ? 0 : 1;
        mpSessionRef.current.sendAction(
          onlineRoom.code,
          'chess_move',
          { move, whiteClockSec, blackClockSec },
          nextSeat,
          preview.winner !== null
        );
        setSelectedSq(null);
        setPendingPromotion(null);
        return;
      }

      const next = applyChessMove(chess, move);
      if (move.isCapture) gameAudioEngine.playCapture();
      else gameAudioEngine.playStepHop();
      setSelectedSq(null);
      setPendingPromotion(null);
      setChess(next);
      if (next.winner !== null) {
        if (next.winner === 'draw') gameAudioEngine.playGameOver();
        else gameAudioEngine.playVictory();
        setStage('GAME_OVER');
      }
    },
    [selectedMode, onlineRoom, chess, whiteClockSec, blackClockSec]
  );

  // Computer opponent AI turn
  useEffect(() => {
    if (stage !== 'PLAYING' || selectedMode !== 'computer' || isGameEnded) return;
    if (chess.turn === humanColor) return;

    const timer = window.setTimeout(() => {
      const aiMove = chooseBestChessMove(chess, aiDifficulty);
      if (!aiMove) return;
      const next = applyChessMove(chess, aiMove);
      if (aiMove.isCapture) gameAudioEngine.playCapture();
      else gameAudioEngine.playStepHop();
      setChess(next);
      if (next.winner !== null) {
        if (next.winner === 'draw') gameAudioEngine.playGameOver();
        else gameAudioEngine.playVictory();
        setStage('GAME_OVER');
      }
    }, 360);

    return () => window.clearTimeout(timer);
  }, [stage, selectedMode, isGameEnded, chess, humanColor, aiDifficulty]);

  // Save completed Chess match once
  useEffect(() => {
    if (stage !== 'GAME_OVER' || chess.winner === null || roundSavedRef.current) return;
    roundSavedRef.current = true;
    const durationMs = Math.max(1000, Date.now() - roundStartMsRef.current);
    const youWon =
      chess.winner === 'draw'
        ? false
        : selectedMode === 'local'
        ? true
        : chess.winner === humanColor;
    const baseScore =
      chess.winner === 'draw' ? 120 : youWon ? 320 : Math.min(140, chess.moveHistory.length * 4);
    const diffBonus =
      selectedMode === 'computer' && youWon
        ? aiDifficulty === 'hard'
          ? 180
          : aiDifficulty === 'medium'
          ? 90
          : 30
        : 0;

    void recordCompletedRun({
      slug: 'chess',
      score: baseScore + diffBonus,
      level: selectedMode === 'computer' ? (aiDifficulty === 'hard' ? 3 : aiDifficulty === 'medium' ? 2 : 1) : 1,
      durationMs,
      difficulty: selectedMode === 'computer' ? `computer-${aiDifficulty}` : selectedMode,
    });
  }, [stage, chess, selectedMode, humanColor, aiDifficulty, recordCompletedRun]);

  const legalMovesFromSelected = useMemo(() => {
    if (!selectedSq || !canHumanMoveNow) return [];
    return getLegalMovesForSquare(chess, selectedSq.row, selectedSq.col);
  }, [chess, selectedSq, canHumanMoveNow]);

  const legalByTargetKey = useMemo(() => {
    const map = new Map<string, ChessMove[]>();
    for (const mv of legalMovesFromSelected) {
      const k = `${mv.to.row},${mv.to.col}`;
      const list = map.get(k) || [];
      list.push(mv);
      map.set(k, list);
    }
    return map;
  }, [legalMovesFromSelected]);

  const handleSquareClick = (row: number, col: number) => {
    if (!canHumanMoveNow) return;

    const targetMoves = legalByTargetKey.get(`${row},${col}`);
    if (targetMoves && targetMoves.length > 0) {
      if (targetMoves.length > 1 && targetMoves[0].promotion) {
        setPendingPromotion(targetMoves);
        return;
      }
      commitMove(targetMoves[0]);
      return;
    }

    const piece = chess.board[row][col];
    if (piece && piece.color === chess.turn) {
      if (selectedSq && selectedSq.row === row && selectedSq.col === col) {
        setSelectedSq(null);
      } else {
        setSelectedSq({ row, col });
      }
    } else {
      setSelectedSq(null);
    }
  };

  const handleResign = () => {
    if (stage !== 'PLAYING' || isGameEnded) return;
    const loserColor: ChessColor =
      selectedMode === 'local' ? chess.turn : humanColor;
    const winnerColor: ChessColor = loserColor === 'w' ? 'b' : 'w';

    if (selectedMode === 'online' && mpSessionRef.current && onlineRoom) {
      mpSessionRef.current.sendAction(
        onlineRoom.code,
        'chess_resign',
        { loserColor },
        winnerColor === 'w' ? 0 : 1,
        true
      );
      return;
    }

    gameAudioEngine.playGameOver();
    setChess((prev) => ({
      ...prev,
      status: 'checkmate',
      winner: winnerColor,
      endReason: 'resign',
    }));
    setStage('GAME_OVER');
  };

  if (stage === 'INTRO') {
    return (
      <GameIntroScreen
        game={gameMeta}
        bestScore={personalStats.bestScoresByGame.chess}
        onStart={() => {
          gameAudioEngine.playButtonClick();
          setStage('MODE_SELECT');
        }}
        onBack={navigateToLobby}
      />
    );
  }

  if (stage === 'MODE_SELECT') {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <GameSharedHud
          game={gameMeta}
          subtitle="Choose Mode & Clock"
          onExitToLobby={() => {
            cleanupMpSession();
            navigateToLobby();
          }}
        />

        {showOnlineSetup ? (
          <OnlineRoomSetup
            gameSlug="chess"
            maxPlayers={2}
            options={{ timeControlSec }}
            onMatchReady={handleOnlineMatchReady}
            onBackToModes={() => setShowOnlineSetup(false)}
          />
        ) : (
          <div className="rounded-3xl bg-gradient-to-b from-[#92400e] via-[#451a03] to-[#1e293b] border-2 border-amber-300/65 p-6 text-white space-y-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_20px_50px_rgba(69,26,3,0.5)]">
            <div>
              <h2 className="text-xl font-black">Chess Match Setup</h2>
              <p className="text-xs text-amber-100 mt-1">
                Configure clock control, AI strength, and side before starting.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-bold text-yellow-200 mb-2">Time Control</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { sec: 300 as TimeControlOption, label: '5m Blitz' },
                    { sec: 600 as TimeControlOption, label: '10m Rapid' },
                    { sec: 0 as TimeControlOption, label: 'No Clock' },
                  ].map((opt) => (
                    <button
                      key={opt.sec}
                      type="button"
                      onClick={() => {
                        gameAudioEngine.playButtonClick();
                        setTimeControlSec(opt.sec);
                      }}
                      className={`py-2 px-2 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                        timeControlSec === opt.sec
                          ? 'bg-gradient-to-b from-yellow-300 to-amber-500 text-slate-950 border-yellow-100 shadow-lg'
                          : 'bg-amber-950/75 text-amber-100 border-amber-400/30 hover:border-yellow-300/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-bold text-yellow-200 mb-2">
                  Computer Strength & Your Side
                </div>
                <div className="grid grid-cols-3 gap-1.5 mb-2">
                  {(['easy', 'medium', 'hard'] as ChessDifficulty[]).map((diff) => (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => {
                        gameAudioEngine.playButtonClick();
                        setAiDifficulty(diff);
                      }}
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-black capitalize transition cursor-pointer ${
                        aiDifficulty === diff
                          ? 'bg-emerald-400 text-slate-950 border-emerald-200 shadow-sm'
                          : 'bg-amber-950/75 text-amber-100 border-amber-400/25'
                      }`}
                    >
                      {diff}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'w' as const, label: 'White' },
                    { id: 'b' as const, label: 'Black' },
                    { id: 'random' as const, label: 'Random' },
                  ].map((side) => (
                    <button
                      key={side.id}
                      type="button"
                      onClick={() => {
                        gameAudioEngine.playButtonClick();
                        setHumanSidePref(side.id);
                      }}
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                        humanSidePref === side.id
                          ? 'bg-white text-slate-950 border-white shadow-sm'
                          : 'bg-amber-950/75 text-amber-100 border-amber-400/25'
                      }`}
                    >
                      {side.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <button
                type="button"
                onClick={() => startOfflineChess('computer')}
                className="p-4 rounded-2xl bg-gradient-to-b from-emerald-500 to-green-700 hover:brightness-110 border-2 border-emerald-300/60 text-white text-left transition cursor-pointer active:scale-98 shadow-lg"
              >
                <Bot className="w-5 h-5 mb-2" />
                <div className="font-black text-sm">Play with Computer</div>
                <div className="text-[11px] text-emerald-50 mt-1 capitalize">
                  {aiDifficulty} Minimax AI
                </div>
              </button>

              <button
                type="button"
                onClick={() => startOfflineChess('local')}
                className="p-4 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-600 hover:brightness-110 border-2 border-yellow-200/70 text-slate-950 text-left transition cursor-pointer active:scale-98 shadow-lg"
              >
                <Users className="w-5 h-5 mb-2" />
                <div className="font-black text-sm">Local Multiplayer</div>
                <div className="text-[11px] text-slate-900 font-semibold mt-1">
                  2-Player Pass & Play
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudioEngine.playButtonClick();
                  setShowOnlineSetup(true);
                }}
                className="p-4 rounded-2xl bg-gradient-to-b from-sky-500 to-blue-700 hover:brightness-110 border-2 border-sky-300/60 text-white text-left transition cursor-pointer active:scale-98 shadow-lg"
              >
                <Globe className="w-5 h-5 text-yellow-200 mb-2" />
                <div className="font-black text-sm">Online Multiplayer</div>
                <div className="text-[11px] text-sky-50 mt-1">
                  1v1 Live Challenge Room
                </div>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const materialDiff = getMaterialAdvantage(chess);

  const topColor: ChessColor = flippedBoard ? 'w' : 'b';
  const bottomColor: ChessColor = flippedBoard ? 'b' : 'w';

  const getPlayerLabel = (color: ChessColor) => {
    if (selectedMode === 'online' && onlineRoom) {
      const seat = color === 'w' ? 0 : 1;
      const p = onlineRoom.players.find((pl) => pl.seatIndex === seat);
      return `${p?.name || (color === 'w' ? 'White' : 'Black')}${seat === yourSeat ? ' (You)' : ''}`;
    }
    if (selectedMode === 'computer') {
      return color === humanColor
        ? `${player.isGuest ? 'You' : player.displayName}`
        : `Computer (${aiDifficulty})`;
    }
    return color === 'w' ? 'White Player' : 'Black Player';
  };

  const getResultHeadline = () => {
    if (chess.winner === 'draw') {
      return chess.endReason === 'stalemate' ? 'Draw — Stalemate' : 'Match Drawn';
    }
    const winSide = chess.winner === 'w' ? 'White' : 'Black';
    if (chess.endReason === 'timeout') return `${winSide} Wins on Time`;
    if (chess.endReason === 'resign') return `${winSide} Wins by Resignation`;
    return `${winSide} Wins by Checkmate!`;
  };

  const movePairs: { num: number; white?: string; black?: string }[] = [];
  for (let i = 0; i < chess.moveHistory.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      white: chess.moveHistory[i]?.notation,
      black: chess.moveHistory[i + 1]?.notation,
    });
  }

  return (
    <div className="max-w-4xl mx-auto space-y-3 select-none">
      <GameSharedHud
        game={gameMeta}
        subtitle={`${
          selectedMode === 'online'
            ? `Online Room ${onlineRoom?.code || ''}`
            : selectedMode === 'local'
            ? 'Local 2P'
            : `vs Computer (${aiDifficulty})`
        } · ${chess.turn === 'w' ? 'White' : 'Black'} to Move`}
        primaryMetricLabel="Moves"
        primaryMetricValue={Math.ceil(chess.moveHistory.length / 2)}
        secondaryMetricLabel="Best"
        secondaryMetricValue={personalStats.bestScoresByGame.chess ?? 0}
        onExitToLobby={() => {
          cleanupMpSession();
          navigateToLobby();
        }}
      />

      <div className="rounded-3xl bg-gradient-to-b from-[#1e3a8a] via-[#172554] to-[#0f172a] border-2 border-amber-300/65 p-3 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_20px_50px_rgba(30,58,138,0.5)]">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4 items-start">
          {/* Tournament Walnut & Cream Board */}
          <div className="w-full max-w-[460px] mx-auto space-y-2">
            {/* Top Player Strip */}
            <div
              className={`px-3 py-2 rounded-xl border-2 flex items-center justify-between gap-2 text-xs ${
                chess.turn === topColor && !isGameEnded
                  ? 'bg-blue-700/80 border-yellow-300 text-white shadow-sm'
                  : 'bg-blue-950/80 border-blue-400/25 text-sky-100'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-3 h-3 rounded-sm border ${
                    topColor === 'w'
                      ? 'bg-amber-50 border-stone-500'
                      : 'bg-stone-900 border-stone-400'
                  }`}
                />
                <span className="font-black truncate">{getPlayerLabel(topColor)}</span>
                {((topColor === 'w' && materialDiff > 0) ||
                  (topColor === 'b' && materialDiff < 0)) && (
                  <span className="text-[11px] font-bold text-emerald-300">
                    +{Math.abs(materialDiff)}
                  </span>
                )}
              </div>

              {activeTimedSec > 0 && (
                <div className="flex items-center gap-1 font-mono font-black text-yellow-300 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatClock(topColor === 'w' ? whiteClockSec : blackClockSec)}</span>
                </div>
              )}
            </div>

            {chess.inCheckColor && !isGameEnded && (
              <div className="px-3 py-1.5 rounded-xl bg-rose-600/90 border border-rose-300 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md">
                <ShieldAlert className="w-4 h-4 text-yellow-200" />
                <span>{chess.inCheckColor === 'w' ? 'White King is in Check!' : 'Black King is in Check!'}</span>
              </div>
            )}

            {/* 3D Staunton Chessboard */}
            <div className="relative aspect-square w-full rounded-xl overflow-hidden border-2 border-yellow-300/80 bg-[#1e3a8a] shadow-[0_0_26px_rgba(253,224,71,0.3)] touch-none">
              <Chess3DViewport
                chess={chess}
                selectedSq={selectedSq}
                legalTargets={legalByTargetKey}
                flippedBoard={flippedBoard}
                cameraPreset={cameraPreset}
                onSquareClick={handleSquareClick}
                brandLogoUrl={brandLogoUrl}
              />
              <ViewportBrandSeal src={brandLogoUrl} label="Chess" />

              {/* Pawn Promotion Picker Overlay */}
              {pendingPromotion && (
                <div className="absolute inset-0 bg-blue-950/90 flex items-center justify-center p-4 z-30">
                  <div className="rounded-2xl bg-blue-900 border-2 border-yellow-300 p-4 text-center text-white space-y-3 shadow-2xl">
                    <div className="text-xs font-black uppercase tracking-wider text-yellow-300">
                      Choose Promotion Piece
                    </div>
                    <div className="flex items-center gap-2">
                      {pendingPromotion.map((mv) => (
                        <button
                          key={mv.promotion}
                          type="button"
                          onClick={() => commitMove(mv)}
                          className="w-14 h-14 rounded-xl bg-blue-800 hover:bg-yellow-400/30 border border-yellow-300/50 flex items-center justify-center cursor-pointer"
                        >
                          <ChessPieceSvg type={mv.promotion!} color={chess.turn} className="w-11 h-11" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Player Strip */}
            <div
              className={`px-3 py-2 rounded-xl border-2 flex items-center justify-between gap-2 text-xs ${
                chess.turn === bottomColor && !isGameEnded
                  ? 'bg-blue-700/80 border-yellow-300 text-white shadow-sm'
                  : 'bg-blue-950/80 border-blue-400/25 text-sky-100'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-3 h-3 rounded-sm border ${
                    bottomColor === 'w'
                      ? 'bg-amber-50 border-stone-500'
                      : 'bg-stone-900 border-stone-400'
                  }`}
                />
                <span className="font-black truncate">{getPlayerLabel(bottomColor)}</span>
                {((bottomColor === 'w' && materialDiff > 0) ||
                  (bottomColor === 'b' && materialDiff < 0)) && (
                  <span className="text-[11px] font-bold text-emerald-300">
                    +{Math.abs(materialDiff)}
                  </span>
                )}
              </div>

              {activeTimedSec > 0 && (
                <div className="flex items-center gap-1 font-mono font-black text-yellow-300 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatClock(bottomColor === 'w' ? whiteClockSec : blackClockSec)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Right Sidebar: Captured Tray, Move Log, Controls */}
          <div className="rounded-2xl bg-gradient-to-b from-[#1e3a8a] to-[#0f172a] border-2 border-blue-300/35 p-4 text-white space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  gameAudioEngine.playButtonClick();
                  setFlippedBoard((f) => !f);
                }}
                className="py-2 px-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold border border-stone-700 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Flip Board</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudioEngine.playButtonClick();
                  setCameraPreset((p) => (p === 'iso' ? 'top' : 'iso'));
                }}
                className="py-2 px-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold border border-stone-700 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-amber-300" />
                <span>{cameraPreset === 'iso' ? '3D Angle' : 'Top View'}</span>
              </button>
              <button
                type="button"
                onClick={handleResign}
                disabled={isGameEnded}
                className="col-span-2 py-2 px-3 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 text-rose-200 text-xs font-bold border border-rose-800/60 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Resign Match</span>
              </button>
            </div>

            {/* Captured Pieces */}
            <div className="space-y-1.5 border-y border-stone-800 py-3">
              <div className="text-[11px] font-bold text-stone-400">Captured Pieces</div>
              <div className="flex flex-wrap items-center gap-1 min-h-[22px]">
                {chess.capturedBlack.length === 0 ? (
                  <span className="text-[11px] text-stone-600">No Black pieces captured</span>
                ) : (
                  chess.capturedBlack.map((p, idx) => (
                    <ChessPieceSvg key={idx} type={p.type} color="b" className="w-5 h-5" />
                  ))
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1 min-h-[22px]">
                {chess.capturedWhite.length === 0 ? (
                  <span className="text-[11px] text-stone-600">No White pieces captured</span>
                ) : (
                  chess.capturedWhite.map((p, idx) => (
                    <ChessPieceSvg key={idx} type={p.type} color="w" className="w-5 h-5" />
                  ))
                )}
              </div>
            </div>

            {/* Algebraic Move History */}
            <div>
              <div className="text-[11px] font-bold text-stone-400 mb-2">Move History</div>
              <div className="max-h-56 overflow-y-auto pr-1 space-y-1 text-xs font-mono">
                {movePairs.length === 0 ? (
                  <p className="text-stone-500 font-sans text-xs">
                    Tap any White piece to begin.
                  </p>
                ) : (
                  movePairs.map((pair) => (
                    <div
                      key={pair.num}
                      className="grid grid-cols-[28px_1fr_1fr] gap-2 px-2 py-1 rounded bg-stone-900/80"
                    >
                      <span className="text-stone-500">{pair.num}.</span>
                      <span className="text-amber-100 font-bold">{pair.white || ''}</span>
                      <span className="text-stone-300 font-bold">{pair.black || ''}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {stage === 'GAME_OVER' && chess.winner !== null && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <GameOverPanel
            title={getResultHeadline()}
            subtitle={
              chess.winner === 'draw'
                ? 'Well played by both sides.'
                : selectedMode === 'online'
                ? chess.winner === humanColor
                  ? 'Victory in online match!'
                  : 'Opponent won this match.'
                : 'Match completed.'
            }
            stats={[
              {
                label: 'Result',
                value:
                  chess.winner === 'draw'
                    ? 'Draw'
                    : chess.winner === 'w'
                    ? 'White'
                    : 'Black',
              },
              { label: 'Plies', value: chess.moveHistory.length },
              {
                label: 'Duration',
                value: `${Math.max(
                  1,
                  Math.round((Date.now() - roundStartMsRef.current) / 1000)
                )}s`,
              },
            ]}
            onPlayAgain={() => {
              if (selectedMode === 'online' && mpSessionRef.current && onlineRoom) {
                mpSessionRef.current.requestRematch(onlineRoom.code);
              } else {
                startOfflineChess(selectedMode === 'local' ? 'local' : 'computer');
              }
            }}
            onChangeMode={() => {
              cleanupMpSession();
              setStage('MODE_SELECT');
            }}
            onExit={() => {
              cleanupMpSession();
              navigateToLobby();
            }}
          />
        </div>
      )}
    </div>
  );
};
