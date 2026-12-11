import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Dices, Globe, Users } from 'lucide-react';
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
  applyDiceRoll,
  applyTokenMove,
  chooseBestLudoMove,
  createInitialLudoState,
  getMovableTokenIndices,
  LudoColor,
  LudoEngineState,
} from './ludoEngine';
import { Ludo3DViewport } from './Ludo3DViewport';

const COLOR_STYLES: Record<
  LudoColor,
  { fill: string; border: string; light: string; text: string; name: string }
> = {
  red: {
    fill: 'bg-[#ef1a1a] shadow-[0_0_10px_rgba(239,26,26,0.75)]',
    border: 'border-rose-300',
    light: 'bg-[#ef1a1a]/25',
    text: 'text-rose-200',
    name: 'Red',
  },
  green: {
    fill: 'bg-[#009e1b] shadow-[0_0_10px_rgba(0,158,27,0.75)]',
    border: 'border-emerald-300',
    light: 'bg-[#009e1b]/25',
    text: 'text-emerald-200',
    name: 'Green',
  },
  yellow: {
    fill: 'bg-[#f5a600] shadow-[0_0_10px_rgba(245,166,0,0.75)]',
    border: 'border-yellow-200',
    light: 'bg-[#f5a600]/25',
    text: 'text-yellow-200',
    name: 'Yellow',
  },
  blue: {
    fill: 'bg-[#126de0] shadow-[0_0_10px_rgba(18,109,224,0.75)]',
    border: 'border-sky-300',
    light: 'bg-[#126de0]/25',
    text: 'text-sky-200',
    name: 'Blue',
  },
};

function DiceFace({ value, rolling }: { value: number | null; rolling: boolean }) {
  const pipsMap: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const pips = value ? pipsMap[value] || [4] : [4];

  return (
    <div
      className={`relative w-14 h-14 rounded-2xl bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-600 border-2 border-yellow-100 shadow-[0_6px_16px_rgba(245,158,11,0.55),inset_0_2px_4px_rgba(255,255,255,0.85)] p-2 grid grid-cols-3 grid-rows-3 gap-0.5 transition-transform duration-150 ${
        rolling ? 'animate-spin scale-95' : ''
      }`}
    >
      {Array.from({ length: 9 }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-center">
          {value !== null && pips.includes(idx) && (
            <span className="w-2.5 h-2.5 rounded-full bg-slate-950 shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] block" />
          )}
        </div>
      ))}
    </div>
  );
}

export const LudoGame: React.FC = () => {
  const gameMeta = getGameBySlug('ludo')!;
  const { player, brandLogoUrl, personalStats, recordCompletedRun, navigateToLobby } =
    useGameZone();

  const [stage, setStage] = useState<GameFlowStage>('INTRO');
  const [selectedMode, setSelectedMode] = useState<GameModeId>('computer');
  const [playerCount, setPlayerCount] = useState<number>(4);
  const [showOnlineSetup, setShowOnlineSetup] = useState(false);

  const [ludo, setLudo] = useState<LudoEngineState>(() =>
    createInitialLudoState([
      { name: 'You', isComputer: false },
      { name: 'Bot 1', isComputer: true },
    ])
  );
  const [isRollingAnim, setIsRollingAnim] = useState(false);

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

  const launchOfflineMatch = useCallback(
    (mode: 'computer' | 'local', count: number) => {
      cleanupMpSession();
      gameAudioEngine.playButtonClick();
      const roster = Array.from({ length: count }).map((_, idx) => {
        if (mode === 'local') {
          return { name: `Player ${idx + 1}`, isComputer: false };
        }
        return idx === 0
          ? { name: player.isGuest ? 'You' : player.displayName, isComputer: false }
          : { name: `Computer ${idx}`, isComputer: true };
      });
      roundStartMsRef.current = Date.now();
      roundSavedRef.current = false;
      setSelectedMode(mode);
      setPlayerCount(count);
      setLudo(createInitialLudoState(roster));
      setShowOnlineSetup(false);
      setStage('PLAYING');
    },
    [cleanupMpSession, player.isGuest, player.displayName]
  );

  const handleOnlineMatchReady = useCallback(
    (ctx: { session: GameMultiplayerSession; room: OnlineRoomSnapshot; yourSeat: number }) => {
      mpSessionRef.current = ctx.session;
      setOnlineRoom(ctx.room);
      setYourSeat(ctx.yourSeat);
      setSelectedMode('online');
      setShowOnlineSetup(false);

      const roster = ctx.room.players.map((p) => ({
        name: p.name,
        isComputer: false,
      }));
      roundStartMsRef.current = Date.now();
      roundSavedRef.current = false;
      setLudo(createInitialLudoState(roster));
      setStage('PLAYING');
    },
    []
  );

  // Wire incoming Online Multiplayer events once match is active
  useEffect(() => {
    const session = mpSessionRef.current;
    if (!session || selectedMode !== 'online' || stage !== 'PLAYING') return;

    const wired = session as unknown as {
      onEvent: (ev: GamesWsIncomingEvent) => void;
    };
    const prevHandler = wired.onEvent;
    wired.onEvent = (ev: GamesWsIncomingEvent) => {
      if (ev.type === 'game:room_state') {
        setOnlineRoom(ev.room);
        setYourSeat(ev.yourSeat);
        if (ev.rematchStarted) {
          roundStartMsRef.current = Date.now();
          roundSavedRef.current = false;
          setLudo(
            createInitialLudoState(
              ev.room.players.map((p) => ({ name: p.name, isComputer: false }))
            )
          );
          setStage('PLAYING');
        }
        return;
      }

      if (ev.type === 'game:ludo_rolled') {
        gameAudioEngine.playDiceRoll();
        setIsRollingAnim(false);
        setLudo((prev) => applyDiceRoll(prev, ev.dice));
        return;
      }

      if (ev.type === 'game:action' && ev.actionType === 'ludo_move') {
        const tokenIdx = Number(ev.payload?.tokenIndex);
        setLudo((prev) => {
          const { nextState, captured, reachedHome } = applyTokenMove(prev, tokenIdx);
          if (captured || reachedHome) {
            gameAudioEngine.playCapture();
          } else {
            gameAudioEngine.playStepHop();
          }
          if (nextState.winnerSeat !== null) {
            gameAudioEngine.playVictory();
            setStage('GAME_OVER');
          }
          return nextState;
        });
      }
    };

    return () => {
      wired.onEvent = prevHandler;
    };
  }, [selectedMode, stage]);

  const currentPlayer = ludo.players[ludo.activeSeat];
  const canLocalInput =
    stage === 'PLAYING' &&
    ludo.winnerSeat === null &&
    !isRollingAnim &&
    !currentPlayer?.isComputer &&
    (selectedMode !== 'online' || ludo.activeSeat === yourSeat);

  const handleRollDice = useCallback(() => {
    if (!canLocalInput || ludo.awaitingMove) return;

    if (selectedMode === 'online' && mpSessionRef.current && onlineRoom) {
      setIsRollingAnim(true);
      gameAudioEngine.playDiceRoll();
      mpSessionRef.current.rollLudoDice(onlineRoom.code);
      return;
    }

    setIsRollingAnim(true);
    gameAudioEngine.playDiceRoll();
    window.setTimeout(() => {
      const rolled = Math.floor(Math.random() * 6) + 1;
      setIsRollingAnim(false);
      setLudo((prev) => applyDiceRoll(prev, rolled));
    }, 240);
  }, [canLocalInput, ludo.awaitingMove, selectedMode, onlineRoom]);

  const handleTokenSelect = useCallback(
    (tokenIdx: number) => {
      if (!canLocalInput || !ludo.awaitingMove) return;
      const legal = getMovableTokenIndices(ludo, ludo.activeSeat, ludo.dice || 0);
      if (!legal.includes(tokenIdx)) return;

      if (selectedMode === 'online' && mpSessionRef.current && onlineRoom) {
        const preview = applyTokenMove(ludo, tokenIdx).nextState;
        mpSessionRef.current.sendAction(
          onlineRoom.code,
          'ludo_move',
          { tokenIndex: tokenIdx },
          preview.activeSeat,
          preview.winnerSeat !== null
        );
        return;
      }

      const { nextState, captured, reachedHome } = applyTokenMove(ludo, tokenIdx);
      if (captured || reachedHome) {
        gameAudioEngine.playCapture();
      } else {
        gameAudioEngine.playStepHop();
      }
      setLudo(nextState);
      if (nextState.winnerSeat !== null) {
        gameAudioEngine.playVictory();
        setStage('GAME_OVER');
      }
    },
    [canLocalInput, ludo, selectedMode, onlineRoom]
  );

  // Computer opponent turn automation (roll + best tactical token pick)
  useEffect(() => {
    if (stage !== 'PLAYING' || ludo.winnerSeat !== null || isRollingAnim) return;
    if (!currentPlayer?.isComputer) return;

    if (!ludo.awaitingMove) {
      const t = window.setTimeout(() => {
        gameAudioEngine.playDiceRoll();
        const rolled = Math.floor(Math.random() * 6) + 1;
        setLudo((prev) => applyDiceRoll(prev, rolled));
      }, 550);
      return () => window.clearTimeout(t);
    }

    const t = window.setTimeout(() => {
      const bestToken = chooseBestLudoMove(ludo);
      if (bestToken === null) return;
      const { nextState, captured, reachedHome } = applyTokenMove(ludo, bestToken);
      if (captured || reachedHome) {
        gameAudioEngine.playCapture();
      } else {
        gameAudioEngine.playStepHop();
      }
      setLudo(nextState);
      if (nextState.winnerSeat !== null) {
        gameAudioEngine.playVictory();
        setStage('GAME_OVER');
      }
    }, 520);
    return () => window.clearTimeout(t);
  }, [stage, ludo, currentPlayer, isRollingAnim]);

  // Save completed Ludo match once
  useEffect(() => {
    if (stage !== 'GAME_OVER' || ludo.winnerSeat === null || roundSavedRef.current) return;
    roundSavedRef.current = true;
    const durationMs = Math.max(1000, Date.now() - roundStartMsRef.current);
    const youWon =
      selectedMode === 'online'
        ? ludo.winnerSeat === yourSeat
        : ludo.winnerSeat === 0;
    const finishedCount = ludo.players[0]?.tokens.filter((t) => t === 56).length ?? 0;
    const score = (youWon ? 250 : finishedCount * 40) + Math.max(0, 60 - Math.floor(ludo.moveCount / 4));

    void recordCompletedRun({
      slug: 'ludo',
      score,
      level: ludo.players.length,
      durationMs,
      difficulty: selectedMode,
    });
  }, [stage, ludo, selectedMode, yourSeat, recordCompletedRun]);

  const movableTokenSet = useMemo(() => {
    if (!ludo.awaitingMove || ludo.dice === null || !canLocalInput) {
      return new Set<number>();
    }
    return new Set(getMovableTokenIndices(ludo, ludo.activeSeat, ludo.dice));
  }, [ludo, canLocalInput]);

  if (stage === 'INTRO') {
    return (
      <GameIntroScreen
        game={gameMeta}
        bestScore={personalStats.bestScoresByGame.ludo}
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
          subtitle="Select Match Mode"
          onExitToLobby={() => {
            cleanupMpSession();
            navigateToLobby();
          }}
        />

        {showOnlineSetup ? (
          <OnlineRoomSetup
            gameSlug="ludo"
            maxPlayers={playerCount}
            onMatchReady={handleOnlineMatchReady}
            onBackToModes={() => setShowOnlineSetup(false)}
          />
        ) : (
          <div className="rounded-3xl bg-gradient-to-b from-[#1d4ed8] via-[#1e3a8a] to-[#0f172a] border-2 border-yellow-300/60 p-6 text-white space-y-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_20px_50px_rgba(15,23,42,0.5)]">
            <div>
              <h2 className="text-xl font-black">Ludo Match Setup</h2>
              <p className="text-xs text-sky-100 mt-1">
                Choose player count and opponent mode.
              </p>
            </div>

            <div>
              <div className="text-xs font-bold text-yellow-200 mb-2">Number of Players</div>
              <div className="grid grid-cols-3 gap-2 max-w-xs">
                {[2, 3, 4].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => {
                      gameAudioEngine.playButtonClick();
                      setPlayerCount(cnt);
                    }}
                    className={`py-2.5 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                      playerCount === cnt
                        ? 'bg-gradient-to-b from-yellow-300 to-amber-500 text-slate-950 border-yellow-100 shadow-lg'
                        : 'bg-blue-950/80 text-sky-100 border-blue-400/35 hover:border-yellow-300/60'
                    }`}
                  >
                    {cnt} Players
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <button
                type="button"
                onClick={() => launchOfflineMatch('computer', playerCount)}
                className="p-4 rounded-2xl bg-gradient-to-b from-emerald-500 to-green-700 hover:brightness-110 border-2 border-emerald-300/60 text-white text-left transition cursor-pointer active:scale-98 shadow-lg"
              >
                <Bot className="w-5 h-5 mb-2" />
                <div className="font-black text-sm">Play with Computer</div>
                <div className="text-[11px] text-emerald-50 mt-1">
                  1 Human vs {playerCount - 1} AI Bots
                </div>
              </button>

              <button
                type="button"
                onClick={() => launchOfflineMatch('local', playerCount)}
                className="p-4 rounded-2xl bg-gradient-to-b from-amber-400 to-orange-600 hover:brightness-110 border-2 border-yellow-200/70 text-slate-950 text-left transition cursor-pointer active:scale-98 shadow-lg"
              >
                <Users className="w-5 h-5 mb-2" />
                <div className="font-black text-sm">Local Multiplayer</div>
                <div className="text-[11px] text-slate-900 font-semibold mt-1">
                  {playerCount} Players Pass & Play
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
                  Invite code or matchmaking ({playerCount}P)
                </div>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const winner = ludo.winnerSeat !== null ? ludo.players[ludo.winnerSeat] : null;

  return (
    <div className="max-w-4xl mx-auto space-y-3 select-none">
      <GameSharedHud
        game={gameMeta}
        subtitle={`${
          selectedMode === 'online'
            ? `Online Room ${onlineRoom?.code || ''}`
            : selectedMode === 'local'
            ? 'Local Pass & Play'
            : 'vs Computer'
        } · Turn: ${currentPlayer?.name || ''}`}
        primaryMetricLabel="Moves"
        primaryMetricValue={ludo.moveCount}
        secondaryMetricLabel="Best"
        secondaryMetricValue={personalStats.bestScoresByGame.ludo ?? 0}
        onExitToLobby={() => {
          cleanupMpSession();
          navigateToLobby();
        }}
      />

      <div className="rounded-3xl bg-gradient-to-b from-[#2563eb] via-[#1d4ed8] to-[#1e3a8a] border-2 border-yellow-300/70 p-3 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_20px_50px_rgba(30,58,138,0.55)]">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-4 items-center">
          {/* 3D Royal Gloss Ludo Board */}
          <div className="relative w-full max-w-[480px] aspect-square mx-auto bg-[#1d4ed8] rounded-2xl border-2 border-yellow-300 overflow-hidden shadow-[0_0_28px_rgba(253,224,71,0.35)] touch-none">
            <Ludo3DViewport
              ludo={ludo}
              movableTokens={movableTokenSet}
              diceRolling={isRollingAnim}
              onSelectToken={handleTokenSelect}
              onRollDice={handleRollDice}
              brandLogoUrl={brandLogoUrl}
            />
            <ViewportBrandSeal src={brandLogoUrl} label="Ludo" />
          </div>

          {/* Right / Bottom Dice & Turn Sidebar */}
          <div className="rounded-2xl bg-gradient-to-b from-[#1e3a8a] to-[#0f172a] border-2 border-yellow-300/40 p-4 text-white space-y-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-yellow-200">
                Active Turn
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span
                  className={`w-3.5 h-3.5 rounded-full ${
                    COLOR_STYLES[currentPlayer.color].fill
                  } inline-block border border-white/70`}
                />
                <span className="text-base font-black text-white">
                  {currentPlayer.name}
                </span>
              </div>
              <p className="text-xs text-sky-100 mt-1 leading-relaxed min-h-[32px]">
                {ludo.statusMessage}
              </p>
            </div>

            <div className="flex items-center justify-between gap-3 py-2.5 border-y border-blue-400/30">
              <DiceFace value={ludo.dice} rolling={isRollingAnim} />

              <button
                type="button"
                disabled={!canLocalInput || ludo.awaitingMove}
                onClick={handleRollDice}
                className={`flex-1 py-3 px-4 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer ${
                  canLocalInput && !ludo.awaitingMove
                    ? 'bg-gradient-to-b from-yellow-300 to-amber-500 hover:brightness-105 text-slate-950 active:scale-95 shadow-lg border border-yellow-100'
                    : 'bg-blue-950/70 text-blue-300/60 border border-blue-400/20 cursor-not-allowed'
                }`}
              >
                <Dices className="w-4 h-4" />
                <span>{ludo.awaitingMove ? 'Pick Token' : 'Roll Dice'}</span>
              </button>
            </div>

            {/* Player Progress Summary */}
            <div className="space-y-2">
              {ludo.players.map((p) => {
                const homeCount = p.tokens.filter((t) => t === 56).length;
                const isTurn = p.seatIndex === ludo.activeSeat;
                return (
                  <div
                    key={p.seatIndex}
                    className={`px-3 py-2 rounded-xl border flex items-center justify-between text-xs transition ${
                      isTurn
                        ? 'bg-blue-700/80 border-yellow-300 shadow-sm'
                        : 'bg-blue-950/70 border-blue-400/25'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 border border-white/60 ${
                          COLOR_STYLES[p.color].fill
                        }`}
                      />
                      <span className="font-bold truncate">
                        {p.name}
                        {selectedMode === 'online' && p.seatIndex === yourSeat ? ' (You)' : ''}
                      </span>
                    </div>
                    <span className="font-black text-yellow-300 tabular-nums shrink-0">
                      {homeCount}/4 Home
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {stage === 'GAME_OVER' && winner && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <GameOverPanel
            title={`${winner.name} Wins!`}
            subtitle={
              selectedMode === 'online' && winner.seatIndex !== yourSeat
                ? 'Better luck next match!'
                : 'All 4 pawns safely reached Home.'
            }
            stats={[
              { label: 'Winner', value: winner.name },
              { label: 'Total Moves', value: ludo.moveCount },
              { label: 'Home Pawns', value: '4 / 4' },
            ]}
            onPlayAgain={() => {
              if (selectedMode === 'online' && mpSessionRef.current && onlineRoom) {
                mpSessionRef.current.requestRematch(onlineRoom.code);
              } else {
                launchOfflineMatch(
                  selectedMode === 'local' ? 'local' : 'computer',
                  playerCount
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
