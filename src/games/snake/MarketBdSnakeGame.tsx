import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Camera,
  Flame,
  Pause,
  Play,
  Shield,
  User,
  Zap,
} from 'lucide-react';
import { getGameBySlug } from '../config/gamesCatalog';
import { useGameZone } from '../context/GameContext';
import { ViewportBrandSeal } from '../components/GameBrandIcons';
import { GameIntroScreen, GameOverPanel } from '../components/GameFlowShell';
import { GameSharedHud } from '../components/GameSharedHud';
import { gameAudioEngine } from '../services/gameAudioEngine';
import { GameFlowStage, SnakeDifficulty } from '../types';
import {
  createInitialSnakeState,
  getTickIntervalMs,
  queueSnakeDirection,
  SnakeDirection,
  SnakeEngineState,
  SnakePlayMode,
  stepSnakeTick,
} from './snakeEngine';
import { Snake3DViewport } from './Snake3DViewport';

const DIFFICULTY_META: Record<
  SnakeDifficulty,
  { label: string; desc: string; multLabel: string }
> = {
  classic: {
    label: 'Classic',
    desc: 'Balanced pace · Open 3D temple',
    multLabel: '1.0x',
  },
  turbo: {
    label: 'Turbo',
    desc: 'High-speed arcade reflex',
    multLabel: '1.5x',
  },
  arena: {
    label: 'Arena',
    desc: '3D stone pillars · Tactical turns',
    multLabel: '1.25x',
  },
};

export const MarketBdSnakeGame: React.FC = () => {
  const gameMeta = getGameBySlug('snake')!;
  const { brandLogoUrl, personalStats, recordCompletedRun, navigateToLobby } = useGameZone();

  const [stage, setStage] = useState<GameFlowStage>('INTRO');
  const [difficulty, setDifficulty] = useState<SnakeDifficulty>('classic');
  const [playMode, setPlayMode] = useState<SnakePlayMode>('single');
  const [cameraPreset, setCameraPreset] = useState<'iso' | 'top'>('iso');
  const [engine, setEngine] = useState<SnakeEngineState>(() =>
    createInitialSnakeState('classic', false, Math.random, 'single')
  );

  const arenaStageRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SnakeEngineState>(engine);
  const roundStartMsRef = useRef<number>(Date.now());
  const roundRecordedRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  engineRef.current = engine;
  const personalBest = personalStats.bestScoresByGame.snake ?? 0;

  const startNewGame = useCallback(
    (selectedDiff: SnakeDifficulty = difficulty, selectedMode: SnakePlayMode = playMode) => {
      gameAudioEngine.playButtonClick();
      roundStartMsRef.current = Date.now();
      roundRecordedRef.current = false;
      setDifficulty(selectedDiff);
      setPlayMode(selectedMode);
      setEngine(createInitialSnakeState(selectedDiff, true, Math.random, selectedMode));
      setStage('PLAYING');
    },
    [difficulty, playMode]
  );

  const togglePause = useCallback(() => {
    if (stage !== 'PLAYING') return;
    setEngine((prev) => {
      if (prev.status === 'PLAYING') {
        gameAudioEngine.playButtonClick();
        return { ...prev, status: 'PAUSED' };
      }
      if (prev.status === 'PAUSED') {
        gameAudioEngine.playButtonClick();
        return { ...prev, status: 'PLAYING' };
      }
      return prev;
    });
  }, [stage]);

  const enqueueDirection = useCallback(
    (dir: SnakeDirection) => {
      if (stage !== 'PLAYING') return;
      setEngine((prev) => {
        if (prev.status !== 'PLAYING') return prev;
        const queued = queueSnakeDirection(prev, dir);
        if (queued !== prev) {
          gameAudioEngine.playTurnTick();
        }
        return queued;
      });
    },
    [stage]
  );

  // Fixed-rate simulation tick
  useEffect(() => {
    if (stage !== 'PLAYING' || engine.status !== 'PLAYING') return;

    const intervalMs = getTickIntervalMs(engine.level, engine.difficulty);
    const timerId = window.setInterval(() => {
      setEngine((prev) => {
        if (prev.status !== 'PLAYING') return prev;
        const next = stepSnakeTick(prev);

        if (next.lastEvent === 'eat_food') {
          gameAudioEngine.playEatFruit(next.level);
        } else if (next.lastEvent === 'eat_bonus') {
          gameAudioEngine.playBonusCollect();
        } else if (next.lastEvent === 'level_up') {
          gameAudioEngine.playLevelUp();
        } else if (next.lastEvent === 'game_over') {
          if (next.winner === 'player') {
            gameAudioEngine.playVictory();
          } else {
            gameAudioEngine.playGameOver();
          }
          setStage('GAME_OVER');
        }

        return next;
      });
    }, intervalMs);

    return () => window.clearInterval(timerId);
  }, [stage, engine.status, engine.level, engine.difficulty]);

  // Persist completed Snake run once
  useEffect(() => {
    if (stage !== 'GAME_OVER' || roundRecordedRef.current) return;
    roundRecordedRef.current = true;
    const durationMs = Math.max(1000, Date.now() - roundStartMsRef.current);
    void recordCompletedRun({
      slug: 'snake',
      score: engine.score,
      level: engine.level,
      durationMs,
      difficulty: `${playMode}-${engine.difficulty}`,
    });
  }, [stage, engine.score, engine.level, engine.difficulty, playMode, recordCompletedRun]);

  // Keyboard Controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (stage !== 'PLAYING') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const key = e.key;
      const lower = key.toLowerCase();

      if (key === 'ArrowUp' || lower === 'w') {
        e.preventDefault();
        enqueueDirection('UP');
      } else if (key === 'ArrowDown' || lower === 's') {
        e.preventDefault();
        enqueueDirection('DOWN');
      } else if (key === 'ArrowLeft' || lower === 'a') {
        e.preventDefault();
        enqueueDirection('LEFT');
      } else if (key === 'ArrowRight' || lower === 'd') {
        e.preventDefault();
        enqueueDirection('RIGHT');
      } else if (key === ' ' || lower === 'p') {
        e.preventDefault();
        togglePause();
      } else if (lower === 'r') {
        e.preventDefault();
        startNewGame(engineRef.current.difficulty, engineRef.current.mode);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stage, enqueueDirection, startNewGame, togglePause]);

  // Non-passive touch swipe lock inside 3D viewport
  useEffect(() => {
    const stageEl = arenaStageRef.current;
    if (!stageEl || stage !== 'PLAYING') return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      const t = e.touches[0];
      touchStartRef.current = { x: t.clientX, y: t.clientY };
    };

    const handleTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      if (!touchStartRef.current || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - touchStartRef.current.x;
      const dy = t.clientY - touchStartRef.current.y;
      if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;

      if (Math.abs(dx) > Math.abs(dy)) {
        enqueueDirection(dx > 0 ? 'RIGHT' : 'LEFT');
      } else {
        enqueueDirection(dy > 0 ? 'DOWN' : 'UP');
      }
      touchStartRef.current = { x: t.clientX, y: t.clientY };
    };

    const handleTouchEnd = (e: TouchEvent) => {
      e.preventDefault();
      touchStartRef.current = null;
    };

    stageEl.addEventListener('touchstart', handleTouchStart, { passive: false });
    stageEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    stageEl.addEventListener('touchend', handleTouchEnd, { passive: false });
    stageEl.addEventListener('touchcancel', handleTouchEnd, { passive: false });

    return () => {
      stageEl.removeEventListener('touchstart', handleTouchStart);
      stageEl.removeEventListener('touchmove', handleTouchMove);
      stageEl.removeEventListener('touchend', handleTouchEnd);
      stageEl.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [stage, enqueueDirection]);

  if (stage === 'INTRO') {
    return (
      <GameIntroScreen
        game={gameMeta}
        bestScore={personalBest}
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
          subtitle="Choose Speed & Mode"
          onExitToLobby={navigateToLobby}
        />

        <div className="rounded-3xl bg-gradient-to-b from-[#131926] via-[#090d16] to-[#04060b] border border-emerald-400/35 p-6 text-white space-y-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_50px_rgba(0,0,0,0.65)]">
          <div>
            <h2 className="text-xl font-black">3D Snake Arena Setup</h2>
            <p className="text-xs text-slate-400 mt-1">
              Select arena pace and choose Single Player or AI Serpent Duel.
            </p>
          </div>

          <div>
            <div className="text-xs font-bold text-slate-300 mb-2">Arena Speed & Rules</div>
            <div className="grid grid-cols-3 gap-2">
              {(['classic', 'turbo', 'arena'] as SnakeDifficulty[]).map((key) => {
                const meta = DIFFICULTY_META[key];
                const selected = difficulty === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      gameAudioEngine.playButtonClick();
                      setDifficulty(key);
                    }}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-emerald-600/25 border-emerald-400 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-black">
                      <span className="flex items-center gap-1">
                        {key === 'turbo' && <Zap className="w-3.5 h-3.5 text-amber-300" />}
                        {key === 'arena' && <Shield className="w-3.5 h-3.5 text-rose-400" />}
                        {key === 'classic' && <Flame className="w-3.5 h-3.5 text-emerald-400" />}
                        <span>{meta.label}</span>
                      </span>
                      <span className="text-amber-300">{meta.multLabel}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">{meta.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => startNewGame(difficulty, 'single')}
              className="p-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-left transition cursor-pointer active:scale-98"
            >
              <User className="w-5 h-5 mb-2" />
              <div className="font-black text-sm">Single Player</div>
              <div className="text-[11px] text-emerald-100 mt-1">
                Solo 3D serpent run with ruby apples & star orbs
              </div>
            </button>

            <button
              type="button"
              onClick={() => startNewGame(difficulty, 'computer')}
              className="p-4 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white text-left transition cursor-pointer active:scale-98"
            >
              <Bot className="w-5 h-5 mb-2" />
              <div className="font-black text-sm">Play with Computer</div>
              <div className="text-[11px] text-sky-100 mt-1">
                3D Duel against rival sapphire AI cobra
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-3 select-none">
      <GameSharedHud
        game={gameMeta}
        subtitle={`${playMode === 'computer' ? 'vs 3D AI Viper' : '3D Single Player'} · ${
          DIFFICULTY_META[engine.difficulty].label
        } · Lvl ${engine.level}`}
        primaryMetricLabel="Score"
        primaryMetricValue={engine.score}
        secondaryMetricLabel={playMode === 'computer' ? 'AI Score' : 'Best'}
        secondaryMetricValue={
          playMode === 'computer' ? engine.aiScore : Math.max(personalBest, engine.score)
        }
        isPaused={engine.status === 'PAUSED'}
        onTogglePause={togglePause}
        onRestart={() => startNewGame(engine.difficulty, playMode)}
        onExitToLobby={navigateToLobby}
      />

      <div className="bg-gradient-to-b from-[#111927] via-[#080d16] to-[#03050a] border border-white/15 rounded-3xl p-3 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_50px_rgba(0,0,0,0.7)] space-y-3">
        <div className="flex items-center justify-between max-w-[520px] mx-auto px-1">
          <span className="text-[11px] font-bold text-emerald-400">
            3D WebGL Serpent Arena · Length {engine.snake.length}
          </span>
          <button
            type="button"
            onClick={() => setCameraPreset((c) => (c === 'iso' ? 'top' : 'iso'))}
            className="px-2.5 py-1 rounded-lg bg-[#0d1422] hover:bg-[#162033] border border-white/15 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer shadow-sm"
          >
            <Camera className="w-3.5 h-3.5 text-amber-300" />
            <span>{cameraPreset === 'iso' ? '3D Iso' : 'Overhead'}</span>
          </button>
        </div>

        <div
          ref={arenaStageRef}
          className="relative w-full max-w-[520px] aspect-square mx-auto rounded-2xl overflow-hidden border-2 border-emerald-400/50 shadow-[0_0_25px_rgba(0,230,118,0.2)] touch-none overscroll-none select-none bg-[#031c15]"
        >
          <Snake3DViewport
            engine={engine}
            cameraPreset={cameraPreset}
            brandLogoUrl={brandLogoUrl}
          />
          <ViewportBrandSeal src={brandLogoUrl} label="Snake" />

          {engine.status === 'PAUSED' && (
            <div className="absolute inset-0 bg-slate-950/85 flex flex-col items-center justify-center p-6 text-center z-20">
              <Pause className="w-10 h-10 text-amber-400 mb-2" />
              <h3 className="text-xl font-black text-white">Paused</h3>
              <button
                type="button"
                onClick={togglePause}
                className="mt-4 py-2.5 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                <span>Resume</span>
              </button>
            </div>
          )}
        </div>

        {/* Ergonomic On-Screen Touch D-Pad */}
        <div className="flex flex-col items-center gap-1.5 touch-none overscroll-none select-none">
          <div className="grid grid-cols-3 gap-2 w-[184px] touch-none overscroll-none">
            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                enqueueDirection('UP');
              }}
              className="h-14 rounded-2xl bg-slate-800/95 hover:bg-slate-700 active:bg-emerald-600 text-white border border-slate-700 flex items-center justify-center shadow-md touch-none cursor-pointer"
              aria-label="Move Up"
            >
              <ArrowUp className="w-6 h-6" />
            </button>
            <div />

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                enqueueDirection('LEFT');
              }}
              className="h-14 rounded-2xl bg-slate-800/95 hover:bg-slate-700 active:bg-emerald-600 text-white border border-slate-700 flex items-center justify-center shadow-md touch-none cursor-pointer"
              aria-label="Move Left"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                togglePause();
              }}
              className="h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 text-amber-400 border border-amber-500/40 flex items-center justify-center shadow-md touch-none cursor-pointer"
              aria-label="Pause or Resume"
            >
              {engine.status === 'PLAYING' ? (
                <Pause className="w-5 h-5" />
              ) : (
                <Play className="w-5 h-5 fill-amber-400" />
              )}
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                enqueueDirection('RIGHT');
              }}
              className="h-14 rounded-2xl bg-slate-800/95 hover:bg-slate-700 active:bg-emerald-600 text-white border border-slate-700 flex items-center justify-center shadow-md touch-none cursor-pointer"
              aria-label="Move Right"
            >
              <ArrowRight className="w-6 h-6" />
            </button>

            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                enqueueDirection('DOWN');
              }}
              className="h-14 rounded-2xl bg-slate-800/95 hover:bg-slate-700 active:bg-emerald-600 text-white border border-slate-700 flex items-center justify-center shadow-md touch-none cursor-pointer"
              aria-label="Move Down"
            >
              <ArrowDown className="w-6 h-6" />
            </button>
            <div />
          </div>
        </div>
      </div>

      {stage === 'GAME_OVER' && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <GameOverPanel
            title={
              playMode === 'computer'
                ? engine.winner === 'player'
                  ? 'You Outlasted the AI!'
                  : engine.winner === 'draw'
                  ? 'Head-On Draw!'
                  : 'Computer Serpent Wins'
                : 'Game Over'
            }
            subtitle={
              engine.deathReason === 'rival_eliminated'
                ? 'Rival AI crashed — +100 victory bonus awarded!'
                : engine.deathReason === 'rival'
                ? 'Collided with the rival serpent.'
                : engine.deathReason === 'wall'
                ? 'Hit the arena boundary.'
                : engine.deathReason === 'obstacle'
                ? 'Hit an arena pillar.'
                : 'Collided with serpent body.'
            }
            stats={[
              { label: 'Score', value: engine.score },
              {
                label: playMode === 'computer' ? 'AI Score' : 'Best',
                value:
                  playMode === 'computer'
                    ? engine.aiScore
                    : Math.max(personalBest, engine.score),
              },
              { label: 'Level', value: engine.level },
            ]}
            onPlayAgain={() => startNewGame(engine.difficulty, playMode)}
            onChangeMode={() => setStage('MODE_SELECT')}
            onExit={navigateToLobby}
          />
        </div>
      )}
    </div>
  );
};
