import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Flag,
  Flame,
  Gauge,
  Globe,
  Shield,
  User,
  Zap,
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
import { GameFlowStage } from '../types';
import {
  createInitialRacingState,
  RACE_FINISH_METERS,
  RacingDifficulty,
  RacingEngineState,
  RacingInputState,
  RacingMode,
  stepRacingFrame,
} from './racingEngine';
import { Racing3DViewport } from './Racing3DViewport';

export const RacingGame: React.FC = () => {
  const gameMeta = getGameBySlug('racing')!;
  const { player, brandLogoUrl, personalStats, recordCompletedRun, navigateToLobby } =
    useGameZone();

  const [stage, setStage] = useState<GameFlowStage>('INTRO');
  const [selectedMode, setSelectedMode] = useState<RacingMode>('computer');
  const [difficulty, setDifficulty] = useState<RacingDifficulty>('pro');
  const [showOnlineSetup, setShowOnlineSetup] = useState(false);

  const [engine, setEngine] = useState<RacingEngineState>(() =>
    createInitialRacingState('computer', 'pro')
  );
  const engineRef = useRef<RacingEngineState>(engine);
  engineRef.current = engine;

  const inputRef = useRef<RacingInputState>({
    left: false,
    right: false,
    nitro: false,
    brake: false,
  });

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

  const launchOfflineRace = useCallback(
    (mode: 'single' | 'computer', diff: RacingDifficulty = difficulty) => {
      cleanupMpSession();
      gameAudioEngine.playButtonClick();
      inputRef.current = { left: false, right: false, nitro: false, brake: false };
      roundStartMsRef.current = Date.now();
      roundSavedRef.current = false;
      setSelectedMode(mode);
      setDifficulty(diff);
      setEngine(createInitialRacingState(mode, diff));
      setShowOnlineSetup(false);
      setStage('PLAYING');
    },
    [cleanupMpSession, difficulty]
  );

  const handleOnlineMatchReady = useCallback(
    (ctx: { session: GameMultiplayerSession; room: OnlineRoomSnapshot; yourSeat: number }) => {
      mpSessionRef.current = ctx.session;
      setOnlineRoom(ctx.room);
      setYourSeat(ctx.yourSeat);
      setSelectedMode('online');
      setShowOnlineSetup(false);
      inputRef.current = { left: false, right: false, nitro: false, brake: false };

      const rivals = ctx.room.players
        .filter((p) => p.seatIndex !== ctx.yourSeat)
        .map((p) => ({ id: p.playerId, name: p.name }));

      roundStartMsRef.current = Date.now();
      roundSavedRef.current = false;
      setEngine(createInitialRacingState('online', difficulty, rivals));
      setStage('PLAYING');
    },
    [difficulty]
  );

  // Online WebSocket sync listener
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
          const rivals = ev.room.players
            .filter((p) => p.seatIndex !== ev.yourSeat)
            .map((p) => ({ id: p.playerId, name: p.name }));
          roundStartMsRef.current = Date.now();
          roundSavedRef.current = false;
          setEngine(createInitialRacingState('online', difficulty, rivals));
          setStage('PLAYING');
        }
        return;
      }

      if (ev.type === 'game:action' && ev.actionType === 'race_progress') {
        const senderId = String(ev.payload?.playerId || '');
        if (!senderId || senderId === player.userId) return;
        setEngine((prev) => ({
          ...prev,
          rivals: prev.rivals.map((r) =>
            r.id === senderId
              ? {
                  ...r,
                  distance: Number(ev.payload?.distance ?? r.distance),
                  laneX: Number(ev.payload?.laneX ?? r.laneX),
                  speedKmh: Number(ev.payload?.speedKmh ?? r.speedKmh),
                  finished: Boolean(ev.payload?.finished),
                  finishTimeMs: ev.payload?.finishTimeMs ?? r.finishTimeMs,
                }
              : r
          ),
        }));
      }
    };

    return () => {
      wired.onEvent = prevHandler;
    };
  }, [selectedMode, stage, player.userId, difficulty]);

  // Broadcast live player progress every 90ms in Online race
  useEffect(() => {
    if (stage !== 'PLAYING' || selectedMode !== 'online') return;
    const timer = window.setInterval(() => {
      const s = engineRef.current;
      if (mpSessionRef.current && onlineRoom) {
        mpSessionRef.current.sendAction(
          onlineRoom.code,
          'race_progress',
          {
            playerId: player.userId,
            distance: Math.round(s.playerDistance),
            laneX: Number(s.playerLaneX.toFixed(2)),
            speedKmh: Math.round(s.playerSpeedKmh),
            finished: s.finished,
            finishTimeMs: s.finished ? Math.round(s.elapsedMs) : null,
          },
          yourSeat,
          false
        );
      }
    }, 90);
    return () => window.clearInterval(timer);
  }, [stage, selectedMode, onlineRoom, player.userId, yourSeat]);

  // Keyboard Controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (stage !== 'PLAYING') return;
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') {
        e.preventDefault();
        inputRef.current.left = true;
      } else if (e.key === 'ArrowRight' || k === 'd') {
        e.preventDefault();
        inputRef.current.right = true;
      } else if (e.key === ' ' || e.key === 'ArrowUp' || k === 'w') {
        e.preventDefault();
        inputRef.current.nitro = true;
      } else if (e.key === 'ArrowDown' || k === 's') {
        e.preventDefault();
        inputRef.current.brake = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') inputRef.current.left = false;
      else if (e.key === 'ArrowRight' || k === 'd') inputRef.current.right = false;
      else if (e.key === ' ' || e.key === 'ArrowUp' || k === 'w') inputRef.current.nitro = false;
      else if (e.key === 'ArrowDown' || k === 's') inputRef.current.brake = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [stage]);

  // 60FPS Simulation Loop (3D viewport reads engineRef at full frame rate)
  useEffect(() => {
    if (stage !== 'PLAYING') return;

    let rafId = 0;
    let lastTime = performance.now();
    let uiSyncAccum = 0;

    const tickSimulation = (now: number) => {
      const dtSec = (now - lastTime) / 1000;
      lastTime = now;

      const nextState = stepRacingFrame(engineRef.current, dtSec, inputRef.current);
      engineRef.current = nextState;

      if (nextState.lastEvent === 'nitro') {
        gameAudioEngine.playBonusCollect();
      } else if (nextState.lastEvent === 'hit') {
        gameAudioEngine.playGameOver();
      } else if (nextState.lastEvent === 'crash') {
        gameAudioEngine.playGameOver();
        setEngine(nextState);
        setStage('GAME_OVER');
        return;
      } else if (nextState.lastEvent === 'finish') {
        gameAudioEngine.playVictory();
        setEngine(nextState);
        setStage('GAME_OVER');
        return;
      }

      uiSyncAccum += dtSec;
      if (uiSyncAccum >= 0.08) {
        uiSyncAccum = 0;
        setEngine(nextState);
      }

      rafId = window.requestAnimationFrame(tickSimulation);
    };

    rafId = window.requestAnimationFrame(tickSimulation);
    return () => window.cancelAnimationFrame(rafId);
  }, [stage]);

  // Save completed Racing score once
  useEffect(() => {
    if (stage !== 'GAME_OVER' || roundSavedRef.current) return;
    roundSavedRef.current = true;
    const durationMs = Math.max(1000, Date.now() - roundStartMsRef.current);
    void recordCompletedRun({
      slug: 'racing',
      score: engine.score,
      level: engine.rank,
      durationMs,
      difficulty: `${selectedMode}-${difficulty}`,
    });
  }, [stage, engine.score, engine.rank, selectedMode, difficulty, recordCompletedRun]);

  if (stage === 'INTRO') {
    return (
      <GameIntroScreen
        game={gameMeta}
        bestScore={personalStats.bestScoresByGame.racing}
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
          subtitle="Select Race Mode"
          onExitToLobby={() => {
            cleanupMpSession();
            navigateToLobby();
          }}
        />

        {showOnlineSetup ? (
          <OnlineRoomSetup
            gameSlug="racing"
            maxPlayers={2}
            options={{ difficulty }}
            onMatchReady={handleOnlineMatchReady}
            onBackToModes={() => setShowOnlineSetup(false)}
          />
        ) : (
          <div className="rounded-3xl bg-gradient-to-b from-[#131926] via-[#090d16] to-[#04060b] border border-sky-400/35 p-6 text-white space-y-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_50px_rgba(0,0,0,0.65)]">
            <div>
              <h2 className="text-xl font-black">Circuit Setup</h2>
              <p className="text-xs text-slate-400 mt-1">
                Pick speed tier and race Solo, vs Computer Rivals, or Online.
              </p>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-300 mb-2">Speed Tier</div>
              <div className="grid grid-cols-3 gap-2 max-w-md">
                {(['easy', 'pro', 'championship'] as RacingDifficulty[]).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => {
                      gameAudioEngine.playButtonClick();
                      setDifficulty(diff);
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-black capitalize transition cursor-pointer ${
                      difficulty === diff
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    {diff}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <button
                type="button"
                onClick={() => launchOfflineRace('single', difficulty)}
                className="p-4 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white text-left transition cursor-pointer active:scale-98"
              >
                <User className="w-5 h-5 mb-2" />
                <div className="font-black text-sm">Single Player</div>
                <div className="text-[11px] text-sky-100 mt-1">
                  3,000m solo highway sprint
                </div>
              </button>

              <button
                type="button"
                onClick={() => launchOfflineRace('computer', difficulty)}
                className="p-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-left transition cursor-pointer active:scale-98"
              >
                <Bot className="w-5 h-5 mb-2" />
                <div className="font-black text-sm">Play with Computer</div>
                <div className="text-[11px] text-emerald-100 mt-1">
                  Race 3 AI rivals to the finish
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudioEngine.playButtonClick();
                  setShowOnlineSetup(true);
                }}
                className="p-4 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-left transition cursor-pointer active:scale-98"
              >
                <Globe className="w-5 h-5 text-amber-400 mb-2" />
                <div className="font-black text-sm">Online Multiplayer</div>
                <div className="text-[11px] text-slate-300 mt-1">
                  Live head-to-head sprint
                </div>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const progressPct = Math.min(100, Math.round((engine.playerDistance / RACE_FINISH_METERS) * 100));

  return (
    <div className="max-w-3xl mx-auto space-y-3 select-none">
      <GameSharedHud
        game={gameMeta}
        subtitle={`${
          selectedMode === 'online'
            ? `Online ${onlineRoom?.code || ''}`
            : selectedMode === 'computer'
            ? `Pos #${engine.rank} · vs AI`
            : 'Solo Sprint'
        } · ${Math.round(engine.playerSpeedKmh)} km/h`}
        primaryMetricLabel="Score"
        primaryMetricValue={engine.score}
        secondaryMetricLabel="Best"
        secondaryMetricValue={personalStats.bestScoresByGame.racing ?? 0}
        onExitToLobby={() => {
          cleanupMpSession();
          navigateToLobby();
        }}
      />

      <div className="rounded-3xl bg-gradient-to-b from-[#0b1630] via-[#070d1d] to-[#03060f] border border-sky-400/30 p-3 sm:p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_50px_rgba(0,0,0,0.7)] space-y-3">
        {/* Compact Race Telemetry Strip */}
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="px-3 py-2 rounded-xl bg-[#0d182f] border border-white/15 flex items-center justify-between">
            <span className="flex items-center gap-1 text-sky-300 font-semibold">
              <Gauge className="w-3.5 h-3.5 text-sky-400" />
              <span>Speed</span>
            </span>
            <span className="font-black text-white tabular-nums">
              {Math.round(engine.playerSpeedKmh)}
            </span>
          </div>

          <div className="px-3 py-2 rounded-xl bg-[#0d182f] border border-white/15 flex items-center justify-between">
            <span className="flex items-center gap-1 text-emerald-300 font-semibold">
              <Flag className="w-3.5 h-3.5 text-emerald-400" />
              <span>Dist</span>
            </span>
            <span className="font-black text-emerald-400 tabular-nums">{progressPct}%</span>
          </div>

          <div className="px-3 py-2 rounded-xl bg-[#0d182f] border border-white/15 flex items-center justify-between">
            <span className="flex items-center gap-1 text-amber-300 font-semibold">
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              <span>Armor</span>
            </span>
            <span className="font-black text-amber-300 tabular-nums">{engine.shields}/3</span>
          </div>
        </div>

        {/* 3D Race Track Viewport (touch-locked) */}
        <div className="relative w-full max-w-[560px] h-[380px] sm:h-[430px] mx-auto rounded-2xl overflow-hidden border-2 border-sky-400/45 bg-[#040c1f] shadow-[0_0_25px_rgba(0,123,255,0.2)] touch-none overscroll-none">
          <Racing3DViewport
            stateRef={engineRef}
            isPlaying={stage === 'PLAYING'}
            brandLogoUrl={brandLogoUrl}
          />
          <ViewportBrandSeal src={brandLogoUrl} label="Racing" />
        </div>

        {/* Steering & Nitro Pedals for Android & Touch */}
        <div className="grid grid-cols-4 gap-2 max-w-[440px] mx-auto touch-none overscroll-none">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.left = true;
            }}
            onPointerUp={() => {
              inputRef.current.left = false;
            }}
            onPointerLeave={() => {
              inputRef.current.left = false;
            }}
            onPointerCancel={() => {
              inputRef.current.left = false;
            }}
            className="h-14 rounded-2xl bg-slate-800 hover:bg-slate-700 active:bg-sky-600 text-white border border-slate-700 flex items-center justify-center touch-none cursor-pointer"
            aria-label="Steer Left"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.brake = true;
            }}
            onPointerUp={() => {
              inputRef.current.brake = false;
            }}
            onPointerLeave={() => {
              inputRef.current.brake = false;
            }}
            onPointerCancel={() => {
              inputRef.current.brake = false;
            }}
            className="h-14 rounded-2xl bg-rose-950/70 hover:bg-rose-900 active:bg-rose-600 text-rose-200 border border-rose-700/60 font-black text-xs flex items-center justify-center touch-none cursor-pointer"
          >
            BRAKE
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.nitro = true;
            }}
            onPointerUp={() => {
              inputRef.current.nitro = false;
            }}
            onPointerLeave={() => {
              inputRef.current.nitro = false;
            }}
            onPointerCancel={() => {
              inputRef.current.nitro = false;
            }}
            className="h-14 rounded-2xl bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-black text-xs flex items-center justify-center gap-1 touch-none cursor-pointer"
          >
            {engine.nitroActiveMs > 0 ? (
              <Flame className="w-4 h-4 fill-slate-950" />
            ) : (
              <Zap className="w-4 h-4 fill-slate-950" />
            )}
            <span>{Math.round(engine.nitroCharge)}%</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              inputRef.current.right = true;
            }}
            onPointerUp={() => {
              inputRef.current.right = false;
            }}
            onPointerLeave={() => {
              inputRef.current.right = false;
            }}
            onPointerCancel={() => {
              inputRef.current.right = false;
            }}
            className="h-14 rounded-2xl bg-slate-800 hover:bg-slate-700 active:bg-sky-600 text-white border border-slate-700 flex items-center justify-center touch-none cursor-pointer"
            aria-label="Steer Right"
          >
            <ArrowRight className="w-6 h-6" />
          </button>
        </div>
      </div>

      {stage === 'GAME_OVER' && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <GameOverPanel
            title={
              engine.crashedOut
                ? 'Vehicle Wrecked!'
                : selectedMode === 'single'
                ? 'Circuit Complete!'
                : engine.rank === 1
                ? '1st Place Finish!'
                : `Finished #${engine.rank}`
            }
            subtitle={
              engine.crashedOut
                ? `Covered ${Math.round(engine.playerDistance)}m before armor ran out.`
                : `Crossed the ${RACE_FINISH_METERS}m finish line cleanly!`
            }
            stats={[
              { label: 'Score', value: engine.score },
              {
                label: selectedMode === 'single' ? 'Overtakes' : 'Rank',
                value: selectedMode === 'single' ? engine.overtakes : `#${engine.rank}`,
              },
              {
                label: 'Time',
                value: `${Math.max(1, Math.round(engine.elapsedMs / 1000))}s`,
              },
            ]}
            onPlayAgain={() => {
              if (selectedMode === 'online' && mpSessionRef.current && onlineRoom) {
                mpSessionRef.current.requestRematch(onlineRoom.code);
              } else {
                launchOfflineRace(
                  selectedMode === 'single' ? 'single' : 'computer',
                  difficulty
                );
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
