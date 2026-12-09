import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { getGameBySlug } from '../config/gamesCatalog';
import { useGameZone } from '../context/GameContext';
import { gameAudioEngine } from '../services/gameAudioEngine';
import { GameAdSlot } from '../components/GameAdSlot';
import { GameSharedHud } from '../components/GameSharedHud';
import { GameState, SnakeDifficulty } from '../types';
import {
  createInitialSnakeState,
  getTickIntervalMs,
  queueSnakeDirection,
  SnakeDirection,
  SnakeEngineState,
  stepSnakeTick,
} from './snakeEngine';

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const DIFFICULTY_META: Record<
  SnakeDifficulty,
  { labelEn: string; labelBn: string; descEn: string; descBn: string; multLabel: string }
> = {
  classic: {
    labelEn: 'Classic',
    labelBn: 'ক্ল্যাসিক',
    descEn: 'Balanced pace • Open arena',
    descBn: 'স্বাভাবিক গতি • খোলা মাঠ',
    multLabel: '1.0x',
  },
  turbo: {
    labelEn: 'Turbo',
    labelBn: 'টার্বো',
    descEn: 'High-speed arcade reflex',
    descBn: 'দ্রুতগতির আর্কেড চ্যালেঞ্জ',
    multLabel: '1.5x',
  },
  arena: {
    labelEn: 'Arena',
    labelBn: 'অ্যারেনা',
    descEn: 'Corner barriers • Tactical turns',
    descBn: 'বাঁধাযুক্ত এরেনা ও বাড়তি স্কোর',
    multLabel: '1.25x',
  },
};

export const MarketBdSnakeGame: React.FC = () => {
  const gameMeta = getGameBySlug('snake')!;
  const { language, personalStats, recordCompletedRun, navigateToLobby } = useGameZone();

  const [difficulty, setDifficulty] = useState<SnakeDifficulty>('classic');
  const [uiPhase, setUiPhase] = useState<GameState>('TITLE_MENU');
  const [engine, setEngine] = useState<SnakeEngineState>(() =>
    createInitialSnakeState('classic', false)
  );
  const [newBestAchieved, setNewBestAchieved] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SnakeEngineState>(engine);
  const particlesRef = useRef<BurstParticle[]>([]);
  const roundStartMsRef = useRef<number>(Date.now());
  const roundRecordedRef = useRef<boolean>(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  engineRef.current = engine;

  const personalBest = personalStats.bestScoresByGame.snake ?? 0;

  const spawnBurst = useCallback((gridX: number, gridY: number, color: string, count = 10) => {
    const next: BurstParticle[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 0.08 + Math.random() * 0.14;
      next.push({
        x: gridX + 0.5,
        y: gridY + 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 16,
        maxLife: 16,
        color,
        size: 2.5 + Math.random() * 2.5,
      });
    }
    particlesRef.current = [...particlesRef.current, ...next].slice(-48);
  }, []);

  const startNewGame = useCallback(
    (selectedDiff: SnakeDifficulty = difficulty) => {
      gameAudioEngine.playButtonClick();
      const fresh = createInitialSnakeState(selectedDiff, true);
      particlesRef.current = [];
      roundStartMsRef.current = Date.now();
      roundRecordedRef.current = false;
      setNewBestAchieved(false);
      setDifficulty(selectedDiff);
      setEngine(fresh);
      setUiPhase('PLAYING');
    },
    [difficulty]
  );

  const togglePause = useCallback(() => {
    setEngine((prev) => {
      if (prev.status === 'PLAYING') {
        setUiPhase('PAUSED');
        gameAudioEngine.playButtonClick();
        return { ...prev, status: 'PAUSED' };
      }
      if (prev.status === 'PAUSED') {
        setUiPhase('PLAYING');
        gameAudioEngine.playButtonClick();
        return { ...prev, status: 'PLAYING' };
      }
      return prev;
    });
  }, []);

  const enqueueDirection = useCallback((dir: SnakeDirection) => {
    setEngine((prev) => {
      if (prev.status === 'READY') {
        roundStartMsRef.current = Date.now();
        roundRecordedRef.current = false;
        setUiPhase('PLAYING');
        const active = { ...prev, status: 'PLAYING' as const };
        const queued = queueSnakeDirection(active, dir);
        if (queued !== active) {
          gameAudioEngine.playTurnTick();
        }
        return queued;
      }
      if (prev.status !== 'PLAYING') return prev;
      const queued = queueSnakeDirection(prev, dir);
      if (queued !== prev) {
        gameAudioEngine.playTurnTick();
      }
      return queued;
    });
  }, []);

  // Fixed-rate gameplay simulation tick
  useEffect(() => {
    if (engine.status !== 'PLAYING') return;

    const intervalMs = getTickIntervalMs(engine.level, engine.difficulty);
    const timerId = window.setInterval(() => {
      setEngine((prev) => {
        if (prev.status !== 'PLAYING') return prev;
        const next = stepSnakeTick(prev);

        if (next.lastEvent === 'eat_food') {
          gameAudioEngine.playEatFruit(next.level);
          spawnBurst(prev.food.x, prev.food.y, '#EF4444', 10);
        } else if (next.lastEvent === 'eat_bonus') {
          gameAudioEngine.playBonusCollect();
          spawnBurst(
            prev.bonusOrb ? prev.bonusOrb.point.x : prev.snake[0].x,
            prev.bonusOrb ? prev.bonusOrb.point.y : prev.snake[0].y,
            '#FFD000',
            16
          );
        } else if (next.lastEvent === 'level_up') {
          gameAudioEngine.playLevelUp();
          spawnBurst(next.snake[0].x, next.snake[0].y, '#10B981', 14);
        } else if (next.lastEvent === 'game_over') {
          gameAudioEngine.playGameOver();
          spawnBurst(prev.snake[0].x, prev.snake[0].y, '#E60000', 18);
          setUiPhase('GAME_OVER');
        }

        return next;
      });
    }, intervalMs);

    return () => window.clearInterval(timerId);
  }, [engine.status, engine.level, engine.difficulty, spawnBurst]);

  // Persist finished round record once when transitioning to GAME_OVER
  useEffect(() => {
    if (engine.status !== 'GAME_OVER' || roundRecordedRef.current) return;
    roundRecordedRef.current = true;
    const durationMs = Math.max(0, Date.now() - roundStartMsRef.current);
    if (engine.score > personalBest && engine.score > 0) {
      setNewBestAchieved(true);
    }
    void recordCompletedRun({
      slug: 'snake',
      score: engine.score,
      level: engine.level,
      durationMs,
      difficulty: engine.difficulty,
    });
  }, [
    engine.status,
    engine.score,
    engine.level,
    engine.difficulty,
    personalBest,
    recordCompletedRun,
  ]);

  // Desktop keyboard controls (Arrow Keys / WASD / Space / P / R)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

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
        const status = engineRef.current.status;
        if (status === 'READY' || status === 'GAME_OVER') {
          startNewGame(engineRef.current.difficulty);
        } else {
          togglePause();
        }
      } else if (lower === 'r') {
        e.preventDefault();
        startNewGame(engineRef.current.difficulty);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enqueueDirection, startNewGame, togglePause]);

  // Strict non-passive touch listener on stage to prevent Android SwipeRefreshLayout & page overscroll
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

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
      const threshold = 20;

      if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;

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
  }, [enqueueDirection]);

  // HiDPI HTML5 Canvas Render Loop
  useEffect(() => {
    let rafId = 0;

    const renderFrame = (timeMs: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.max(280, Math.floor(rect.width * dpr));
        const targetH = Math.max(280, Math.floor(rect.height * dpr));

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const state = engineRef.current;
          const cellSize = canvas.width / state.gridSize;

          // 1. Arena obsidian backdrop
          ctx.fillStyle = '#090F1C';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // 2. Subtle geometric checkerboard grid
          for (let y = 0; y < state.gridSize; y++) {
            for (let x = 0; x < state.gridSize; x++) {
              if ((x + y) % 2 === 0) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.022)';
                ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
              }
            }
          }

          // 3. Border glow accent
          ctx.strokeStyle =
            state.status === 'GAME_OVER' ? 'rgba(230, 0, 0, 0.7)' : 'rgba(16, 185, 129, 0.25)';
          ctx.lineWidth = Math.max(2, dpr * 2);
          ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

          // 4. Arena obstacles (Arena mode)
          for (const obs of state.obstacles) {
            const ox = obs.x * cellSize + cellSize * 0.1;
            const oy = obs.y * cellSize + cellSize * 0.1;
            const oSize = cellSize * 0.8;
            ctx.fillStyle = '#334155';
            ctx.beginPath();
            ctx.roundRect(ox, oy, oSize, oSize, Math.max(3, cellSize * 0.18));
            ctx.fill();
            ctx.strokeStyle = '#E60000';
            ctx.lineWidth = Math.max(1.2, dpr);
            ctx.stroke();

            ctx.fillStyle = '#FFD000';
            ctx.fillRect(
              obs.x * cellSize + cellSize * 0.36,
              obs.y * cellSize + cellSize * 0.36,
              cellSize * 0.28,
              cellSize * 0.28
            );
          }

          // 5. Ruby Apple food with soft pulse
          const pulse = 1 + Math.sin(timeMs / 170) * 0.08;
          const fx = (state.food.x + 0.5) * cellSize;
          const fy = (state.food.y + 0.5) * cellSize;
          const fRadius = cellSize * 0.34 * pulse;

          ctx.save();
          ctx.shadowColor = 'rgba(239, 68, 68, 0.7)';
          ctx.shadowBlur = cellSize * 0.45;
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(fx, fy, fRadius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Apple highlight & emerald leaf
          ctx.fillStyle = '#FCA5A5';
          ctx.beginPath();
          ctx.arc(fx - fRadius * 0.3, fy - fRadius * 0.3, fRadius * 0.24, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#10B981';
          ctx.beginPath();
          ctx.ellipse(
            fx + fRadius * 0.22,
            fy - fRadius * 0.85,
            fRadius * 0.28,
            fRadius * 0.14,
            -0.5,
            0,
            Math.PI * 2
          );
          ctx.fill();

          // 6. Timed Golden Star Bonus Orb
          if (state.bonusOrb) {
            const bx = (state.bonusOrb.point.x + 0.5) * cellSize;
            const by = (state.bonusOrb.point.y + 0.5) * cellSize;
            const ratio = Math.max(0, state.bonusOrb.ticksRemaining / state.bonusOrb.maxTicks);
            const bRadius = cellSize * 0.38 * (1 + Math.sin(timeMs / 110) * 0.1);

            ctx.save();
            ctx.shadowColor = 'rgba(255, 208, 0, 0.85)';
            ctx.shadowBlur = cellSize * 0.55;
            ctx.fillStyle = '#FFD000';
            ctx.beginPath();
            ctx.arc(bx, by, bRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = Math.max(1.5, dpr * 1.4);
            ctx.beginPath();
            ctx.arc(bx, by, bRadius * 1.15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
            ctx.stroke();
          }

          // 7. MarketBD Serpent segments (tail to head)
          const totalLen = state.snake.length;
          for (let i = totalLen - 1; i >= 0; i--) {
            const seg = state.snake[i];
            const isHead = i === 0;
            const pad = isHead ? cellSize * 0.06 : cellSize * (0.11 + (i / Math.max(totalLen, 1)) * 0.06);
            const sx = seg.x * cellSize + pad;
            const sy = seg.y * cellSize + pad;
            const sSize = cellSize - pad * 2;
            const radius = Math.max(4, sSize * 0.34);

            if (isHead) {
              ctx.fillStyle = state.status === 'GAME_OVER' ? '#E60000' : '#10B981';
              ctx.beginPath();
              ctx.roundRect(sx, sy, sSize, sSize, radius);
              ctx.fill();

              // Gold MarketBD crest stripe on head
              ctx.strokeStyle = '#FFD000';
              ctx.lineWidth = Math.max(1.5, dpr * 1.5);
              ctx.stroke();

              // Directional eyes
              const cx = seg.x * cellSize + cellSize / 2;
              const cy = seg.y * cellSize + cellSize / 2;
              const eyeOffset = cellSize * 0.18;
              const forward = cellSize * 0.16;
              let e1 = { x: cx + forward, y: cy - eyeOffset };
              let e2 = { x: cx + forward, y: cy + eyeOffset };
              if (state.direction === 'LEFT') {
                e1 = { x: cx - forward, y: cy - eyeOffset };
                e2 = { x: cx - forward, y: cy + eyeOffset };
              } else if (state.direction === 'UP') {
                e1 = { x: cx - eyeOffset, y: cy - forward };
                e2 = { x: cx + eyeOffset, y: cy - forward };
              } else if (state.direction === 'DOWN') {
                e1 = { x: cx - eyeOffset, y: cy + forward };
                e2 = { x: cx + eyeOffset, y: cy + forward };
              }

              const eyeR = Math.max(2, cellSize * 0.1);
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath();
              ctx.arc(e1.x, e1.y, eyeR, 0, Math.PI * 2);
              ctx.arc(e2.x, e2.y, eyeR, 0, Math.PI * 2);
              ctx.fill();

              ctx.fillStyle = '#0F172A';
              ctx.beginPath();
              ctx.arc(e1.x, e1.y, eyeR * 0.48, 0, Math.PI * 2);
              ctx.arc(e2.x, e2.y, eyeR * 0.48, 0, Math.PI * 2);
              ctx.fill();
            } else {
              const t = i / Math.max(totalLen - 1, 1);
              ctx.fillStyle =
                i % 3 === 0 ? '#059669' : t > 0.72 ? '#0F766E' : '#34D399';
              ctx.beginPath();
              ctx.roundRect(sx, sy, sSize, sSize, radius);
              ctx.fill();
            }
          }

          // 8. Particle bursts
          if (particlesRef.current.length > 0) {
            const alive: BurstParticle[] = [];
            for (const p of particlesRef.current) {
              p.x += p.vx;
              p.y += p.vy;
              p.life -= 1;
              if (p.life > 0) {
                alive.push(p);
                ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(
                  p.x * cellSize,
                  p.y * cellSize,
                  Math.max(1.5, p.size * dpr),
                  0,
                  Math.PI * 2
                );
                ctx.fill();
              }
            }
            ctx.globalAlpha = 1;
            particlesRef.current = alive;
          }
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const currentModeMeta = DIFFICULTY_META[engine.difficulty];

  return (
    <div className="space-y-3 select-none">
      <GameSharedHud
        game={gameMeta}
        score={engine.score}
        bestScore={personalBest}
        level={engine.level}
        modeLabel={language === 'bn' ? currentModeMeta.labelBn : currentModeMeta.labelEn}
        gameState={uiPhase}
        onTogglePause={togglePause}
        onRestart={() => startNewGame(engine.difficulty)}
      />

      {/* Interactive Game Arena Viewport (touch-locked for Android SwipeRefreshLayout safety) */}
      <div className="bg-slate-950 border border-slate-800 rounded-3xl p-3 sm:p-5 shadow-2xl">
        <div
          ref={stageRef}
          className="relative w-full max-w-[460px] aspect-square mx-auto rounded-2xl overflow-hidden border-2 border-slate-800 shadow-[0_0_40px_rgba(16,185,129,0.12)] touch-none overscroll-none select-none bg-[#090F1C]"
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full block touch-none overscroll-none select-none"
            aria-label="MarketBD Snake Game Board"
          />

          {/* TITLE MENU OVERLAY */}
          {engine.status === 'READY' && (
            <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-sm flex flex-col items-center justify-center p-4 sm:p-6 text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-black mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'অরিজিনাল আর্কেড গেম' : 'Original Arcade'}</span>
              </div>

              <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                {language === 'bn' ? gameMeta.titleBn : gameMeta.titleEn}
              </h3>
              <p className="text-xs text-slate-300 mt-1 max-w-xs">
                {language === 'bn'
                  ? 'আপেল ও গোল্ডেন বোনাস সংগ্রহ করুন। প্রতি ৫টি আপেলে লেভেল ও স্পিড বাড়বে!'
                  : 'Collect ruby apples & golden star orbs. Speed scales every 5 fruits!'}
              </p>

              {/* Mode Selector */}
              <div className="grid grid-cols-3 gap-1.5 w-full max-w-sm mt-4">
                {(['classic', 'turbo', 'arena'] as SnakeDifficulty[]).map((modeKey) => {
                  const meta = DIFFICULTY_META[modeKey];
                  const selected = difficulty === modeKey;
                  return (
                    <button
                      key={modeKey}
                      type="button"
                      onClick={() => {
                        gameAudioEngine.playButtonClick();
                        setDifficulty(modeKey);
                        setEngine(createInitialSnakeState(modeKey, false));
                      }}
                      className={`p-2 rounded-xl border text-center transition cursor-pointer ${
                        selected
                          ? 'bg-emerald-600/25 border-emerald-400 text-white shadow-md'
                          : 'bg-slate-900/90 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1 text-xs font-black">
                        {modeKey === 'turbo' && <Zap className="w-3 h-3 text-[#FFD000]" />}
                        {modeKey === 'arena' && <Shield className="w-3 h-3 text-rose-400" />}
                        {modeKey === 'classic' && <Flame className="w-3 h-3 text-emerald-400" />}
                        <span>{language === 'bn' ? meta.labelBn : meta.labelEn}</span>
                      </div>
                      <div className="text-[10px] font-bold text-[#FFD000] mt-0.5">
                        {meta.multLabel}
                      </div>
                    </button>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-400 mt-2">
                {language === 'bn'
                  ? DIFFICULTY_META[difficulty].descBn
                  : DIFFICULTY_META[difficulty].descEn}
              </p>

              <button
                type="button"
                onClick={() => startNewGame(difficulty)}
                className="mt-4 w-full max-w-xs py-3 px-5 rounded-2xl bg-gradient-to-r from-[#E60000] via-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-sm shadow-[0_8px_24px_rgba(230,0,0,0.45)] border border-red-400/50 flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>{language === 'bn' ? 'খেলা শুরু করুন' : 'Start Game'}</span>
              </button>

              <p className="text-[10px] text-slate-400 mt-3">
                {language === 'bn' ? gameMeta.controlsSummaryBn : gameMeta.controlsSummaryEn}
              </p>
            </div>
          )}

          {/* PAUSED OVERLAY */}
          {engine.status === 'PAUSED' && (
            <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
              <Pause className="w-10 h-10 text-[#FFD000] mb-2" />
              <h3 className="text-xl font-black text-white">
                {language === 'bn' ? 'খেলা বিরতিতে আছে' : 'Game Paused'}
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                {language === 'bn'
                  ? `বর্তমান স্কোর: ${engine.score} • লেভেল ${engine.level}`
                  : `Score: ${engine.score} • Level ${engine.level}`}
              </p>
              <div className="flex flex-col gap-2 w-full max-w-[220px] mt-4">
                <button
                  type="button"
                  onClick={togglePause}
                  className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>{language === 'bn' ? 'চালু করুন' : 'Resume'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => startNewGame(engine.difficulty)}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs border border-slate-700 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'নতুন করে শুরু' : 'Restart Round'}</span>
                </button>
              </div>
            </div>
          )}

          {/* GAME OVER OVERLAY */}
          {engine.status === 'GAME_OVER' && (
            <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-5 text-center">
              {newBestAchieved && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-[#FFD000] text-xs font-black mb-2 animate-bounce">
                  <Trophy className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'নতুন ব্যক্তিগত রেকর্ড!' : 'NEW PERSONAL BEST!'}</span>
                </div>
              )}

              <h3 className="text-2xl font-black text-white">
                {language === 'bn' ? 'গেম ওভার!' : 'Game Over'}
              </h3>
              <p className="text-xs text-rose-300 font-semibold mt-0.5">
                {engine.deathReason === 'wall'
                  ? language === 'bn'
                    ? 'দেয়ালের সাথে ধাক্কা লেগেছে'
                    : 'Hit the arena boundary'
                  : engine.deathReason === 'obstacle'
                  ? language === 'bn'
                    ? 'অ্যারেনা ব্যারিয়ারে ধাক্কা লেগেছে'
                    : 'Hit an arena barrier'
                  : language === 'bn'
                  ? 'নিজের শরীরের সাথে ধাক্কা লেগেছে'
                  : 'Ran into tail'}
              </p>

              <div className="grid grid-cols-3 gap-2 w-full max-w-xs mt-4">
                <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400 font-bold">
                    {language === 'bn' ? 'স্কোর' : 'Score'}
                  </div>
                  <div className="text-lg font-black text-emerald-400 tabular-nums">
                    {engine.score}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400 font-bold">
                    {language === 'bn' ? 'সেরা স্কোর' : 'Best'}
                  </div>
                  <div className="text-lg font-black text-[#FFD000] tabular-nums">
                    {Math.max(personalBest, engine.score)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-400 font-bold">
                    {language === 'bn' ? 'লেভেল' : 'Level'}
                  </div>
                  <div className="text-lg font-black text-sky-400 tabular-nums">
                    {engine.level}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 w-full max-w-xs mt-4">
                <button
                  type="button"
                  onClick={() => startNewGame(engine.difficulty)}
                  className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-[#E60000] to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg transition active:scale-95 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{language === 'bn' ? 'আবার খেলুন' : 'Play Again'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUiPhase('TITLE_MENU');
                    setEngine(createInitialSnakeState(engine.difficulty, false));
                  }}
                  className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-700 transition cursor-pointer"
                >
                  {language === 'bn' ? 'মোড বদলান' : 'Modes'}
                </button>
              </div>

              <button
                type="button"
                onClick={navigateToLobby}
                className="mt-3 text-xs text-slate-400 hover:text-white font-bold underline underline-offset-4 cursor-pointer"
              >
                {language === 'bn' ? 'গেমস লবিতে ফিরে যান' : 'Back to Games Hub'}
              </button>
            </div>
          )}
        </div>

        {/* Ergonomic On-Screen Touch D-Pad (touch-locked to prevent Android pull-to-refresh) */}
        <div className="mt-4 flex flex-col items-center gap-1.5 touch-none overscroll-none select-none">
          <div className="text-[11px] text-slate-400 font-semibold mb-1 text-center">
            {language === 'bn'
              ? 'গেমের ভেতরে সোয়াইপ করুন অথবা নিচের D-Pad / কীবোর্ড ব্যবহার করুন'
              : 'Swipe inside board, tap D-Pad below, or use Arrow Keys / WASD'}
          </div>

          <div className="grid grid-cols-3 gap-2 w-[184px] touch-none overscroll-none">
            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                enqueueDirection('UP');
              }}
              className="h-14 rounded-2xl bg-slate-800/95 hover:bg-slate-700 active:bg-emerald-600 text-white border border-slate-700 flex items-center justify-center shadow-md touch-none cursor-pointer transition active:scale-95"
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
              className="h-14 rounded-2xl bg-slate-800/95 hover:bg-slate-700 active:bg-emerald-600 text-white border border-slate-700 flex items-center justify-center shadow-md touch-none cursor-pointer transition active:scale-95"
              aria-label="Move Left"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                if (engine.status === 'READY' || engine.status === 'GAME_OVER') {
                  startNewGame(engine.difficulty);
                } else {
                  togglePause();
                }
              }}
              className="h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 text-[#FFD000] border border-amber-500/40 flex items-center justify-center shadow-md touch-none cursor-pointer transition active:scale-95"
              aria-label="Start or Pause"
            >
              {engine.status === 'PLAYING' ? (
                <Pause className="w-5 h-5" />
              ) : (
                <Play className="w-5 h-5 fill-[#FFD000]" />
              )}
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                enqueueDirection('RIGHT');
              }}
              className="h-14 rounded-2xl bg-slate-800/95 hover:bg-slate-700 active:bg-emerald-600 text-white border border-slate-700 flex items-center justify-center shadow-md touch-none cursor-pointer transition active:scale-95"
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
              className="h-14 rounded-2xl bg-slate-800/95 hover:bg-slate-700 active:bg-emerald-600 text-white border border-slate-700 flex items-center justify-center shadow-md touch-none cursor-pointer transition active:scale-95"
              aria-label="Move Down"
            >
              <ArrowDown className="w-6 h-6" />
            </button>
            <div />
          </div>
        </div>
      </div>

      <GameAdSlot
        placement="between_rounds"
        gameSlug="snake"
        isActivelyPlaying={engine.status === 'PLAYING'}
      />
    </div>
  );
};
