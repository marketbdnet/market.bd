import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Grid3X3,
  Lightbulb,
  Palette,
  RotateCcw,
  Sparkles,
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
  calculatePuzzleScore,
  createInitialPuzzleState,
  getBestHintTileIndex,
  getMovableIndices,
  getTimedChallengeLimitSec,
  PuzzleEngineState,
  PuzzleGridSize,
  PuzzleMode,
  PuzzleTheme,
  slidePuzzleByDirection,
  slidePuzzleTile,
} from './puzzleEngine';
import { Puzzle3DViewport } from './Puzzle3DViewport';

export const PuzzleGame: React.FC = () => {
  const gameMeta = getGameBySlug('puzzle')!;
  const { brandLogoUrl, personalStats, recordCompletedRun, navigateToLobby } = useGameZone();

  const [stage, setStage] = useState<GameFlowStage>('INTRO');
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

  const startNewPuzzle = useCallback(
    (size: PuzzleGridSize = gridSize, mode: PuzzleMode = playMode) => {
      gameAudioEngine.playButtonClick();
      roundSavedRef.current = false;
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

  // Active Puzzle Clock (counts up in Single Player, counts down in Timed Challenge)
  useEffect(() => {
    if (stage !== 'PLAYING' || puzzle.solved || timedOut) return;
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
  }, [stage, puzzle.solved, timedOut, playMode]);

  const handleTileSlide = useCallback(
    (tileIdx: number) => {
      if (stage !== 'PLAYING' || puzzle.solved || timedOut) return;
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
    [stage, puzzle, timedOut]
  );

  // Keyboard Arrow Keys / WASD Support
  useEffect(() => {
    if (stage !== 'PLAYING' || puzzle.solved || timedOut) return;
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
  }, [stage, puzzle.solved, timedOut]);

  const finalScore = useMemo(() => {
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
    const scoreToSave = puzzle.solved ? finalScore : Math.min(40, puzzle.moves);
    void recordCompletedRun({
      slug: 'puzzle',
      score: scoreToSave,
      level: puzzle.gridSize,
      durationMs,
      difficulty: `${playMode}-${puzzle.gridSize}x${puzzle.gridSize}`,
    });
  }, [
    stage,
    puzzle.solved,
    puzzle.gridSize,
    puzzle.moves,
    elapsedSec,
    finalScore,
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
          subtitle="Select Grid & Challenge"
          onExitToLobby={navigateToLobby}
        />

        <div className="rounded-3xl bg-gradient-to-b from-[#131926] via-[#090d16] to-[#04060b] border border-amber-400/35 p-6 text-white space-y-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_50px_rgba(0,0,0,0.65)]">
          <div>
            <h2 className="text-xl font-black">Puzzle Board Setup</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Every generated board is mathematically verified solvable.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-bold text-zinc-300 mb-2 flex items-center gap-1.5">
                <Grid3X3 className="w-3.5 h-3.5 text-amber-400" />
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
                    className={`py-2.5 px-2 rounded-xl border text-xs font-black transition cursor-pointer ${
                      gridSize === opt.size
                        ? 'bg-amber-400 text-zinc-950 border-amber-200'
                        : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-bold text-zinc-300 mb-2 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-sky-400" />
                <span>Tile Style</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    gameAudioEngine.playButtonClick();
                    setTheme('numbers');
                  }}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-black transition cursor-pointer ${
                    theme === 'numbers'
                      ? 'bg-amber-50 text-zinc-950 border-white'
                      : 'bg-zinc-950 text-zinc-300 border-zinc-800'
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
                  className={`py-2.5 px-3 rounded-xl border text-xs font-black transition cursor-pointer ${
                    theme === 'colors'
                      ? 'bg-sky-400 text-zinc-950 border-sky-200'
                      : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                  }`}
                >
                  Color Matrix
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => startNewPuzzle(gridSize, 'single')}
              className="p-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-left transition cursor-pointer active:scale-98"
            >
              <User className="w-5 h-5 mb-2" />
              <div className="font-black text-sm">Single Player</div>
              <div className="text-[11px] text-emerald-100 mt-1">
                Solve {gridSize}×{gridSize} grid at your own pace
              </div>
            </button>

            <button
              type="button"
              onClick={() => startNewPuzzle(gridSize, 'timed')}
              className="p-4 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-left transition cursor-pointer active:scale-98"
            >
              <Timer className="w-5 h-5 mb-2" />
              <div className="font-black text-sm">Timed Challenge</div>
              <div className="text-[11px] text-amber-100 mt-1">
                Beat the {getTimedChallengeLimitSec(gridSize)}s clock for bonus score
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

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
        onRestart={() => startNewPuzzle(puzzle.gridSize, playMode)}
        onExitToLobby={navigateToLobby}
      />

      <div className="rounded-3xl bg-gradient-to-b from-[#111927] via-[#080d16] to-[#03050a] border border-amber-400/30 p-4 sm:p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_50px_rgba(0,0,0,0.7)] space-y-4">
        {/* Top Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 max-w-[440px] mx-auto">
          <button
            type="button"
            onClick={() => {
              gameAudioEngine.playButtonClick();
              setHintTileIdx(getBestHintTileIndex(puzzle));
            }}
            className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-300 text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>Smart Hint</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'numbers' ? 'colors' : 'numbers'))}
            className="px-3.5 py-2 rounded-xl bg-[#131c2e] hover:bg-[#1a263e] border border-white/15 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-400" />
            <span>{theme === 'numbers' ? 'Numbers' : 'Color Matrix'}</span>
          </button>

          <button
            type="button"
            onClick={() => startNewPuzzle(puzzle.gridSize, playMode)}
            className="px-3.5 py-2 rounded-xl bg-[#131c2e] hover:bg-[#1a263e] border border-white/15 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Board</span>
          </button>
        </div>

        {/* 3D Crystal & 24K Gold Puzzle Board */}
        <div className="relative w-full max-w-[440px] aspect-square mx-auto rounded-2xl overflow-hidden bg-[#050a18] border-2 border-amber-400/45 shadow-[0_0_24px_rgba(251,191,36,0.16)] touch-none">
          <Puzzle3DViewport
            puzzle={puzzle}
            theme={theme}
            movableSet={movableSet}
            hintTileIdx={hintTileIdx}
            onSlideTile={handleTileSlide}
            brandLogoUrl={brandLogoUrl}
          />
          <ViewportBrandSeal src={brandLogoUrl} label="Puzzle" />
        </div>

        <p className="text-center text-xs text-zinc-400 flex items-center justify-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-zinc-500" />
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
                value: puzzle.solved ? finalScore : Math.min(40, puzzle.moves),
              },
              { label: 'Moves', value: puzzle.moves },
              { label: 'Time', value: `${elapsedSec}s` },
            ]}
            onPlayAgain={() => startNewPuzzle(puzzle.gridSize, playMode)}
            onChangeMode={() => setStage('MODE_SELECT')}
            onExit={navigateToLobby}
          />
        </div>
      )}
    </div>
  );
};
