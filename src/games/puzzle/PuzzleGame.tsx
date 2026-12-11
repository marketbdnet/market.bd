import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Candy,
  Clock,
  Grid3X3,
  Lightbulb,
  Palette,
  RotateCcw,
  Sparkles,
  Star,
  Timer,
  User,
} from 'lucide-react';
import { getGameBySlug } from '../config/gamesCatalog';
import { useGameZone } from '../context/GameContext';
import { ViewportBrandSeal } from '../components/GameBrandIcons';
import { GameIntroScreen, GameOverPanel } from '../components/GameFlowShell';
import { GameSharedHud } from '../components/GameSharedHud';
import { gameAudioEngine } from '../services/gameAudioEngine';
import { GameFlowStage } from '../types';
import {
  applyLollipopBooster,
  calculatePuzzleScore,
  CandyMatchMode,
  createInitialMatch3State,
  createInitialPuzzleState,
  findMatch3Hint,
  getBestHintTileIndex,
  getMovableIndices,
  getTimedChallengeLimitSec,
  Match3State,
  MATCH3_GRID_SIZE,
  PuzzleEngineState,
  PuzzleGridSize,
  PuzzleMode,
  PuzzleTheme,
  slidePuzzleByDirection,
  slidePuzzleTile,
  stepMatch3Cascade,
  swapMatch3Candies,
} from './puzzleEngine';
import { Puzzle3DViewport } from './Puzzle3DViewport';

type PuzzleStyleFamily = 'candy' | 'sliding';

function formatTimerClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export const PuzzleGame: React.FC = () => {
  const gameMeta = getGameBySlug('puzzle')!;
  const { brandLogoUrl, personalStats, recordCompletedRun, navigateToLobby } = useGameZone();

  const [stage, setStage] = useState<GameFlowStage>('INTRO');
  const [puzzleFamily, setPuzzleFamily] = useState<PuzzleStyleFamily>('candy');

  // Candy Match-3 State
  const [candyMode, setCandyMode] = useState<CandyMatchMode>('candy_moves');
  const [candyColors, setCandyColors] = useState<4 | 5>(4);
  const [match3, setMatch3] = useState<Match3State>(() =>
    createInitialMatch3State('candy_moves', 4)
  );
  const [selectedCandyIdx, setSelectedCandyIdx] = useState<number | null>(null);
  const [hintPair, setHintPair] = useState<[number, number] | null>(null);
  const [lollipopActive, setLollipopActive] = useState(false);
  const [candyTimeLeftSec, setCandyTimeLeftSec] = useState<number>(120);

  // Classic Sliding State
  const [gridSize, setGridSize] = useState<PuzzleGridSize>(4);
  const [playMode, setPlayMode] = useState<PuzzleMode>('single');
  const [theme, setTheme] = useState<PuzzleTheme>('numbers');
  const [puzzle, setPuzzle] = useState<PuzzleEngineState>(() =>
    createInitialPuzzleState(4, 'single')
  );
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState<number>(180);
  const [timedOut, setTimedOut] = useState<boolean>(false);
  const [hintTileIdx, setHintTileIdx] = useState<number | null>(null);

  const roundSavedRef = useRef<boolean>(false);

  const startCandyMatch = useCallback(
    (mode: CandyMatchMode = candyMode, colors: 4 | 5 = candyColors) => {
      gameAudioEngine.playButtonClick();
      roundSavedRef.current = false;
      setPuzzleFamily('candy');
      setCandyMode(mode);
      setCandyColors(colors);
      setSelectedCandyIdx(null);
      setHintPair(null);
      setLollipopActive(false);
      setElapsedSec(0);
      setCandyTimeLeftSec(120);
      setMatch3(createInitialMatch3State(mode, colors));
      setStage('PLAYING');
    },
    [candyMode, candyColors]
  );

  const startNewSliding = useCallback(
    (size: PuzzleGridSize = gridSize, mode: PuzzleMode = playMode) => {
      gameAudioEngine.playButtonClick();
      roundSavedRef.current = false;
      setPuzzleFamily('sliding');
      setGridSize(size);
      setPlayMode(mode);
      setElapsedSec(0);
      setRemainingSec(getTimedChallengeLimitSec(size));
      setTimedOut(false);
      setHintTileIdx(null);
      setPuzzle(createInitialPuzzleState(size, mode));
      setStage('PLAYING');
    },
    [gridSize, playMode]
  );

  // Candy Match-3 Cascading Gravity Loop (smooth juicy step-by-step pops)
  useEffect(() => {
    if (stage !== 'PLAYING' || puzzleFamily !== 'candy' || !match3.cascading) return;
    const t = window.setTimeout(() => {
      setMatch3((prev) => {
        const next = stepMatch3Cascade(prev);
        if (next.lastEvent === 'special') gameAudioEngine.playBonusCollect();
        else if (next.lastEvent === 'pop') gameAudioEngine.playEatFruit(next.combo + 1);
        if (next.finished) {
          if (next.won) gameAudioEngine.playVictory();
          else gameAudioEngine.playGameOver();
          setStage('GAME_OVER');
        }
        return next;
      });
    }, 240);
    return () => window.clearTimeout(t);
  }, [stage, puzzleFamily, match3]);

  // Puzzle Clocks (Candy Timed + Sliding Clock)
  useEffect(() => {
    if (stage !== 'PLAYING') return;
    if (puzzleFamily === 'candy') {
      if (match3.finished) return;
      const timer = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
        if (candyMode === 'candy_timed') {
          setCandyTimeLeftSec((prev) => {
            if (prev <= 1) {
              if (match3.score >= match3.targetScore) gameAudioEngine.playVictory();
              else gameAudioEngine.playGameOver();
              setMatch3((m) => ({ ...m, finished: true, won: m.score >= m.targetScore }));
              setStage('GAME_OVER');
              return 0;
            }
            return prev - 1;
          });
        }
      }, 1000);
      return () => window.clearInterval(timer);
    }

    if (puzzle.solved || timedOut) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      if (playMode === 'timed') {
        setRemainingSec((prev) => {
          if (prev <= 1) {
            gameAudioEngine.playGameOver();
            setTimedOut(true);
            setStage('GAME_OVER');
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [
    stage,
    puzzleFamily,
    candyMode,
    match3.finished,
    match3.score,
    match3.targetScore,
    puzzle.solved,
    timedOut,
    playMode,
  ]);

  // Candy Match-3 Swap & Lollipop Handlers
  const handleCandySwap = useCallback(
    (idxA: number, idxB: number) => {
      if (stage !== 'PLAYING' || puzzleFamily !== 'candy' || match3.cascading || match3.finished) {
        return;
      }
      setHintPair(null);
      setSelectedCandyIdx(null);
      const { nextState, valid } = swapMatch3Candies(match3, idxA, idxB);
      if (!valid) {
        gameAudioEngine.playTurnTick();
        setMatch3(nextState);
        return;
      }
      if (nextState.lastEvent === 'special') gameAudioEngine.playBonusCollect();
      else gameAudioEngine.playEatFruit(2);
      setMatch3(nextState);
      if (nextState.finished) {
        if (nextState.won) gameAudioEngine.playVictory();
        else gameAudioEngine.playGameOver();
        setStage('GAME_OVER');
      }
    },
    [stage, puzzleFamily, match3]
  );

  const handleCandySelect = useCallback(
    (idx: number) => {
      if (stage !== 'PLAYING' || puzzleFamily !== 'candy' || match3.cascading || match3.finished) {
        return;
      }
      setHintPair(null);

      if (lollipopActive) {
        if (match3.lollipops <= 0) {
          setLollipopActive(false);
          return;
        }
        gameAudioEngine.playBonusCollect();
        const next = applyLollipopBooster(match3, idx);
        setLollipopActive(false);
        setSelectedCandyIdx(null);
        setMatch3(next);
        if (next.finished) {
          if (next.won) gameAudioEngine.playVictory();
          else gameAudioEngine.playGameOver();
          setStage('GAME_OVER');
        }
        return;
      }

      if (selectedCandyIdx === null) {
        gameAudioEngine.playButtonClick();
        setSelectedCandyIdx(idx);
        return;
      }
      if (selectedCandyIdx === idx) {
        setSelectedCandyIdx(null);
        return;
      }

      const r1 = Math.floor(selectedCandyIdx / MATCH3_GRID_SIZE);
      const c1 = selectedCandyIdx % MATCH3_GRID_SIZE;
      const r2 = Math.floor(idx / MATCH3_GRID_SIZE);
      const c2 = idx % MATCH3_GRID_SIZE;
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1) {
        handleCandySwap(selectedCandyIdx, idx);
      } else {
        gameAudioEngine.playButtonClick();
        setSelectedCandyIdx(idx);
      }
    },
    [stage, puzzleFamily, match3, lollipopActive, selectedCandyIdx, handleCandySwap]
  );

  // Classic Sliding Handlers
  const handleTileSlide = useCallback(
    (tileIdx: number) => {
      if (stage !== 'PLAYING' || puzzleFamily !== 'sliding' || puzzle.solved || timedOut) return;
      const next = slidePuzzleTile(puzzle, tileIdx);
      if (next === puzzle) return;
      setHintTileIdx(null);
      gameAudioEngine.playTileSlide();
      setPuzzle(next);
      if (next.solved) {
        gameAudioEngine.playVictory();
        setStage('GAME_OVER');
      }
    },
    [stage, puzzleFamily, puzzle, timedOut]
  );

  useEffect(() => {
    if (stage !== 'PLAYING' || puzzleFamily !== 'sliding' || puzzle.solved || timedOut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      let dir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | null = null;
      if (e.key === 'ArrowUp' || k === 'w') dir = 'UP';
      else if (e.key === 'ArrowDown' || k === 's') dir = 'DOWN';
      else if (e.key === 'ArrowLeft' || k === 'a') dir = 'LEFT';
      else if (e.key === 'ArrowRight' || k === 'd') dir = 'RIGHT';
      if (!dir) return;
      e.preventDefault();
      setPuzzle((prev) => {
        const next = slidePuzzleByDirection(prev, dir!);
        if (next === prev) return prev;
        setHintTileIdx(null);
        gameAudioEngine.playTileSlide();
        if (next.solved) {
          gameAudioEngine.playVictory();
          setStage('GAME_OVER');
        }
        return next;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage, puzzleFamily, puzzle.solved, timedOut]);

  const slidingFinalScore = useMemo(() => {
    if (!puzzle.solved) return 0;
    return calculatePuzzleScore(
      puzzle.gridSize,
      puzzle.moves,
      elapsedSec,
      playMode,
      remainingSec
    );
  }, [puzzle.solved, puzzle.gridSize, puzzle.moves, elapsedSec, playMode, remainingSec]);

  // Save completed run once
  useEffect(() => {
    if (stage !== 'GAME_OVER' || roundSavedRef.current) return;
    roundSavedRef.current = true;
    const durationMs = Math.max(1000, elapsedSec * 1000);
    if (puzzleFamily === 'candy') {
      void recordCompletedRun({
        slug: 'puzzle',
        score: match3.score,
        level: match3.colorCount,
        durationMs,
        difficulty: `${candyMode}-${match3.colorCount}c`,
      });
    } else {
      const scoreToSave = puzzle.solved ? slidingFinalScore : Math.min(40, puzzle.moves);
      void recordCompletedRun({
        slug: 'puzzle',
        score: scoreToSave,
        level: puzzle.gridSize,
        durationMs,
        difficulty: `${playMode}-${puzzle.gridSize}x${puzzle.gridSize}`,
      });
    }
  }, [
    stage,
    puzzleFamily,
    match3.score,
    match3.colorCount,
    candyMode,
    puzzle.solved,
    puzzle.gridSize,
    puzzle.moves,
    elapsedSec,
    slidingFinalScore,
    playMode,
    recordCompletedRun,
  ]);

  const movableSet = useMemo(
    () => new Set(getMovableIndices(puzzle.tiles, puzzle.gridSize)),
    [puzzle.tiles, puzzle.gridSize]
  );

  const solvedCount = useMemo(() => {
    let correct = 0;
    for (let i = 0; i < puzzle.tiles.length - 1; i++) {
      if (puzzle.tiles[i] === i + 1) correct++;
    }
    return correct;
  }, [puzzle.tiles]);

  const candyProgressPct = Math.min(100, Math.round((match3.score / match3.targetScore) * 100));
  const candyStars =
    candyProgressPct >= 100 ? 3 : candyProgressPct >= 60 ? 2 : candyProgressPct >= 28 ? 1 : 0;

  if (stage === 'INTRO') {
    return (
      <GameIntroScreen
        game={gameMeta}
        bestScore={personalStats.bestScoresByGame.puzzle}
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
          subtitle="Select Puzzle Style & Mode"
          onExitToLobby={navigateToLobby}
        />

        <div className="rounded-3xl bg-gradient-to-b from-sky-500 via-blue-600 to-indigo-700 border-2 border-pink-300/80 p-5 sm:p-6 text-white space-y-5 shadow-[0_20px_50px_rgba(14,165,233,0.35)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-white drop-shadow">
                Choose Your Puzzle Experience
              </h2>
              <p className="text-xs text-sky-100 mt-0.5">
                Play glossy 3D Candy Match-3 or Classic 3D Sliding Tiles.
              </p>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950/35 p-1 rounded-xl border border-white/25">
              <button
                type="button"
                onClick={() => {
                  gameAudioEngine.playButtonClick();
                  setPuzzleFamily('candy');
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                  puzzleFamily === 'candy'
                    ? 'bg-gradient-to-b from-pink-400 to-rose-500 text-white shadow-md'
                    : 'text-sky-100 hover:bg-white/10'
                }`}
              >
                <Candy className="w-3.5 h-3.5" />
                <span>Candy Match-3</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudioEngine.playButtonClick();
                  setPuzzleFamily('sliding');
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                  puzzleFamily === 'sliding'
                    ? 'bg-amber-400 text-slate-950 shadow-md'
                    : 'text-sky-100 hover:bg-white/10'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>Sliding Grid</span>
              </button>
            </div>
          </div>

          {puzzleFamily === 'candy' ? (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-bold text-sky-100 mb-2 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                  <span>Candy Palette Complexity</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 max-w-md">
                  <button
                    type="button"
                    onClick={() => {
                      gameAudioEngine.playButtonClick();
                      setCandyColors(4);
                    }}
                    className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                      candyColors === 4
                        ? 'bg-white text-blue-700 border-yellow-300 shadow-md'
                        : 'bg-blue-950/50 text-sky-100 border-white/20'
                    }`}
                  >
                    4 Glossy Candies (Combo+)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudioEngine.playButtonClick();
                      setCandyColors(5);
                    }}
                    className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                      candyColors === 5
                        ? 'bg-white text-purple-700 border-yellow-300 shadow-md'
                        : 'bg-blue-950/50 text-sky-100 border-white/20'
                    }`}
                  >
                    5 Candies (Master Challenge)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => startCandyMatch('candy_moves', candyColors)}
                  className="p-4 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 border-2 border-white/50 text-white text-left transition cursor-pointer shadow-lg active:scale-98"
                >
                  <Candy className="w-5 h-5 mb-2" />
                  <div className="font-black text-sm">Sweet Moves Mode (28 Moves)</div>
                  <div className="text-[11px] text-emerald-50 mt-1">
                    Match 3+ glossy candies, trigger striped & +5 boosters to earn 3 Stars!
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => startCandyMatch('candy_timed', candyColors)}
                  className="p-4 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 border-2 border-white/50 text-slate-950 text-left transition cursor-pointer shadow-lg active:scale-98"
                >
                  <Timer className="w-5 h-5 mb-2" />
                  <div className="font-black text-sm">Candy Blitz (120s Clock)</div>
                  <div className="text-[11px] text-amber-950 font-semibold mt-1">
                    Fast 2-minute cascading frenzy—chase massive multi-combo chains!
                  </div>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-bold text-sky-100 mb-2 flex items-center gap-1.5">
                    <Grid3X3 className="w-3.5 h-3.5 text-amber-300" />
                    <span>Grid Size</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { size: 3 as PuzzleGridSize, label: '3×3 Easy' },
                      { size: 4 as PuzzleGridSize, label: '4×4 Classic' },
                      { size: 5 as PuzzleGridSize, label: '5×5 Master' },
                    ]).map((opt) => (
                      <button
                        key={opt.size}
                        type="button"
                        onClick={() => {
                          gameAudioEngine.playButtonClick();
                          setGridSize(opt.size);
                        }}
                        className={`py-2.5 px-2 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                          gridSize === opt.size
                            ? 'bg-amber-400 text-slate-950 border-white'
                            : 'bg-blue-950/50 text-sky-100 border-white/20'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-sky-100 mb-2 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-pink-200" />
                    <span>Tile Style</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        gameAudioEngine.playButtonClick();
                        setTheme('numbers');
                      }}
                      className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                        theme === 'numbers'
                          ? 'bg-white text-slate-950 border-amber-300'
                          : 'bg-blue-950/50 text-sky-100 border-white/20'
                      }`}
                    >
                      Ceramic Numbers
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudioEngine.playButtonClick();
                        setTheme('colors');
                      }}
                      className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                        theme === 'colors'
                          ? 'bg-sky-300 text-slate-950 border-white'
                          : 'bg-blue-950/50 text-sky-100 border-white/20'
                      }`}
                    >
                      Color Matrix
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => startNewSliding(gridSize, 'single')}
                  className="p-4 rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 border-2 border-white/50 text-white text-left transition cursor-pointer shadow-lg"
                >
                  <User className="w-5 h-5 mb-2" />
                  <div className="font-black text-sm">Single Player</div>
                  <div className="text-[11px] text-emerald-50 mt-1">
                    Solve {gridSize}×{gridSize} grid at your own pace
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => startNewSliding(gridSize, 'timed')}
                  className="p-4 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 border-2 border-white/50 text-slate-950 text-left transition cursor-pointer shadow-lg"
                >
                  <Timer className="w-5 h-5 mb-2" />
                  <div className="font-black text-sm">Timed Challenge</div>
                  <div className="text-[11px] text-amber-950 font-semibold mt-1">
                    Beat the {getTimedChallengeLimitSec(gridSize)}s clock for bonus score
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // ACTIVE CANDY MATCH-3 GAMEPLAY (Image 1 Layout: Sky Backdrop + Left Star Meter + 3D Candy Board)
  // ============================================================================
  if (puzzleFamily === 'candy') {
    return (
      <div className="max-w-4xl mx-auto space-y-3 select-none">
        <GameSharedHud
          game={gameMeta}
          subtitle={`Candy Match-3 · ${candyColors} Colors · ${
            candyMode === 'candy_timed' ? 'Timed Blitz' : '28 Moves'
          }`}
          primaryMetricLabel="Score"
          primaryMetricValue={match3.score}
          secondaryMetricLabel="Target"
          secondaryMetricValue={match3.targetScore}
          onRestart={() => startCandyMatch(candyMode, candyColors)}
          onExitToLobby={navigateToLobby}
        />

        <div className="rounded-3xl bg-gradient-to-b from-[#7dd3fc] via-[#bae6fd] to-[#e0f2fe] border-4 border-pink-300 p-3 sm:p-5 shadow-[0_20px_50px_rgba(14,165,233,0.3)]">
          <div className="grid grid-cols-1 md:grid-cols-[172px_1fr] gap-3 sm:gap-4 items-stretch">
            {/* Left Pastel-Pink Wooden Candy HUD + Vertical 3-Star Golden Meter (like Image 1) */}
            <div className="flex md:flex-col gap-2.5 justify-between">
              {/* Top Lollipop Booster + Score Box */}
              <div className="flex-1 md:flex-none rounded-2xl bg-[#fde6ea] border-[3px] border-[#ec4899] p-2.5 shadow-md space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={match3.lollipops <= 0 || match3.cascading}
                    onClick={() => {
                      gameAudioEngine.playButtonClick();
                      setLollipopActive((a) => !a);
                    }}
                    className={`relative w-12 h-12 rounded-xl border-2 flex items-center justify-center transition cursor-pointer shrink-0 ${
                      lollipopActive
                        ? 'bg-pink-500 border-yellow-300 scale-105 shadow-lg'
                        : match3.lollipops > 0
                        ? 'bg-gradient-to-b from-emerald-300 to-emerald-500 border-white shadow hover:scale-105'
                        : 'bg-slate-300 border-slate-400 opacity-60 cursor-not-allowed'
                    }`}
                    title="Lollipop Smash Booster — tap to smash any candy"
                  >
                    <Candy className="w-6 h-6 text-white drop-shadow" />
                    <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-purple-700 border border-white text-white text-[10px] font-black flex items-center justify-center">
                      {match3.lollipops}
                    </span>
                  </button>

                  <div className="text-right min-w-0">
                    <div className="text-[10px] font-black uppercase text-rose-700">Score</div>
                    <div className="text-lg font-black text-slate-900 tabular-nums leading-tight">
                      {match3.score}
                    </div>
                    <div className="text-[10px] font-bold text-rose-600 tabular-nums">
                      Goal {match3.targetScore}
                    </div>
                  </div>
                </div>
              </div>

              {/* Moves / Clock + Golden 3-Star Progress Meter */}
              <div className="flex-1 md:flex-1 rounded-2xl bg-[#fde6ea] border-[3px] border-[#ec4899] p-2.5 shadow-md flex md:flex-col items-center justify-between gap-2.5">
                <div className="text-center w-full">
                  <div className="text-[10px] font-black uppercase text-rose-700">
                    {candyMode === 'candy_timed' ? 'Time Left' : 'Moves Left'}
                  </div>
                  <div className="text-2xl font-black text-slate-900 tabular-nums leading-tight">
                    {candyMode === 'candy_timed'
                      ? formatTimerClock(candyTimeLeftSec)
                      : match3.movesLeft}
                  </div>
                </div>

                {/* Golden Orange 3-Star Progress Tube */}
                <div className="hidden md:flex flex-col items-center gap-1.5 flex-1 w-full py-1">
                  <div className="relative w-8 flex-1 min-h-[140px] rounded-full bg-slate-800/85 border-2 border-rose-500 overflow-hidden shadow-inner">
                    <div
                      className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-orange-500 via-amber-400 to-yellow-300 transition-all duration-300"
                      style={{ height: `${candyProgressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3].map((sIdx) => (
                      <Star
                        key={sIdx}
                        className={`w-5 h-5 transition-transform ${
                          candyStars >= sIdx
                            ? 'text-amber-400 fill-amber-400 scale-110 drop-shadow'
                            : 'text-slate-400 fill-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Action buttons (Hint & New Board) */}
                <div className="flex md:w-full flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      gameAudioEngine.playButtonClick();
                      setHintPair(findMatch3Hint(match3));
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 border border-amber-700/40 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer shadow-sm"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>Hint</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startCandyMatch(candyMode, candyColors)}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 border border-sky-700/40 text-white text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer shadow-sm"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 3D Glossy Candy Match-3 Board */}
            <div className="relative w-full max-w-[520px] aspect-square mx-auto rounded-3xl overflow-hidden bg-[#67c6f7] border-4 border-[#38bdf8] shadow-[0_14px_34px_rgba(3,105,161,0.35)] touch-none">
              <Puzzle3DViewport
                variant="candy"
                match3={match3}
                selectedIdx={selectedCandyIdx}
                hintPair={hintPair}
                lollipopActive={lollipopActive}
                onSwapCandies={handleCandySwap}
                onSelectCandy={handleCandySelect}
                brandLogoUrl={brandLogoUrl}
              />
              <ViewportBrandSeal src={brandLogoUrl} label="Puzzle" />

              {match3.lastCallout && (
                <div className="pointer-events-none absolute top-3 right-3 px-3 py-1 rounded-full bg-gradient-to-b from-amber-300 to-orange-500 border-2 border-white text-slate-950 font-black text-xs shadow-lg">
                  {match3.lastCallout}
                </div>
              )}

              {lollipopActive && (
                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-pink-600 border-2 border-white text-white font-black text-xs shadow-lg">
                  Tap any candy to smash!
                </div>
              )}
            </div>
          </div>

          <p className="text-center text-xs font-bold text-sky-900 mt-3 flex items-center justify-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-pink-600" />
            <span>
              Swipe or tap adjacent candies to match 3+ · Match 4 for Striped · Match 5 for Color Bomb
            </span>
          </p>
        </div>

        {stage === 'GAME_OVER' && (
          <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
            <GameOverPanel
              title={match3.won ? 'Sweet Victory!' : 'Round Complete!'}
              subtitle={
                match3.won
                  ? `You crushed the ${match3.targetScore} goal with ${candyStars} Stars!`
                  : `Scored ${match3.score} points · Earned ${candyStars} Star${
                      candyStars === 1 ? '' : 's'
                    }.`
              }
              stats={[
                { label: 'Score', value: match3.score },
                { label: 'Stars', value: `${candyStars} / 3` },
                { label: 'Time', value: `${elapsedSec}s` },
              ]}
              onPlayAgain={() => startCandyMatch(candyMode, candyColors)}
              onChangeMode={() => setStage('MODE_SELECT')}
              onExit={navigateToLobby}
            />
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // CLASSIC SLIDING PUZZLE GAMEPLAY
  // ============================================================================
  const maxTileNumber = puzzle.gridSize * puzzle.gridSize - 1;

  return (
    <div className="max-w-3xl mx-auto space-y-3 select-none">
      <GameSharedHud
        game={gameMeta}
        subtitle={`${puzzle.gridSize}×${puzzle.gridSize} ${
          playMode === 'timed' ? 'Timed Challenge' : 'Single Player'
        } · ${solvedCount}/${maxTileNumber} Placed`}
        primaryMetricLabel="Moves"
        primaryMetricValue={puzzle.moves}
        secondaryMetricLabel={playMode === 'timed' ? 'Time Left' : 'Time'}
        secondaryMetricValue={
          playMode === 'timed' ? `${remainingSec}s` : `${elapsedSec}s`
        }
        onRestart={() => startNewSliding(puzzle.gridSize, playMode)}
        onExitToLobby={navigateToLobby}
      />

      <div className="rounded-3xl bg-gradient-to-b from-sky-500 via-blue-600 to-indigo-700 border-2 border-amber-300/80 p-4 sm:p-6 shadow-[0_20px_50px_rgba(29,78,216,0.4)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 max-w-[440px] mx-auto">
          <button
            type="button"
            onClick={() => {
              gameAudioEngine.playButtonClick();
              setHintTileIdx(getBestHintTileIndex(puzzle));
            }}
            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 border border-white/60 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>Smart Hint</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'numbers' ? 'colors' : 'numbers'))}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-sky-50 border border-sky-200 text-slate-900 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            <span>{theme === 'numbers' ? 'Numbers' : 'Color Matrix'}</span>
          </button>

          <button
            type="button"
            onClick={() => startNewSliding(puzzle.gridSize, playMode)}
            className="px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 border border-white/60 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Board</span>
          </button>
        </div>

        <div className="relative w-full max-w-[440px] aspect-square mx-auto rounded-2xl overflow-hidden bg-[#1d4ed8] border-2 border-amber-300 shadow-[0_12px_30px_rgba(0,0,0,0.35)] touch-none">
          <Puzzle3DViewport
            variant="sliding"
            puzzle={puzzle}
            theme={theme}
            movableSet={movableSet}
            hintTileIdx={hintTileIdx}
            onSlideTile={handleTileSlide}
            brandLogoUrl={brandLogoUrl}
          />
          <ViewportBrandSeal src={brandLogoUrl} label="Puzzle" />
        </div>

        <p className="text-center text-xs text-sky-100 font-semibold flex items-center justify-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-amber-300" />
          <span>Tap any tile beside the empty space or use Arrow Keys / WASD</span>
        </p>
      </div>

      {stage === 'GAME_OVER' && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <GameOverPanel
            title={puzzle.solved ? 'Puzzle Solved!' : 'Time Up!'}
            subtitle={
              puzzle.solved
                ? `Completed the ${puzzle.gridSize}×${puzzle.gridSize} board in ${puzzle.moves} moves.`
                : `Solved ${solvedCount}/${maxTileNumber} tiles before the timer expired.`
            }
            stats={[
              {
                label: 'Score',
                value: puzzle.solved ? slidingFinalScore : Math.min(40, puzzle.moves),
              },
              { label: 'Moves', value: puzzle.moves },
              { label: 'Time', value: `${elapsedSec}s` },
            ]}
            onPlayAgain={() => startNewSliding(puzzle.gridSize, playMode)}
            onChangeMode={() => setStage('MODE_SELECT')}
            onExit={navigateToLobby}
          />
        </div>
      )}
    </div>
  );
};
