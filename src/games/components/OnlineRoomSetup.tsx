import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Loader2,
  Play,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  GameMultiplayerSession,
  GamesWsIncomingEvent,
  OnlineRoomSnapshot,
} from '../services/gameMultiplayerClient';
import { MultiplayerGameSlug } from '../services/gameMultiplayerTypes';
import { useGameZone } from '../context/GameContext';

interface OnlineRoomSetupProps {
  gameSlug: MultiplayerGameSlug;
  maxPlayers: number;
  options?: Record<string, any>;
  onMatchReady: (ctx: {
    session: GameMultiplayerSession;
    room: OnlineRoomSnapshot;
    yourSeat: number;
  }) => void;
  onBackToModes: () => void;
}

export const OnlineRoomSetup: React.FC<OnlineRoomSetupProps> = ({
  gameSlug,
  maxPlayers,
  options,
  onMatchReady,
  onBackToModes,
}) => {
  const { player } = useGameZone();
  const [connStatus, setConnStatus] = useState<
    'connecting' | 'connected' | 'disconnected' | 'unavailable'
  >('connecting');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [room, setRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [yourSeat, setYourSeat] = useState<number>(0);
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const sessionRef = useRef<GameMultiplayerSession | null>(null);
  const handedOffRef = useRef(false);

  useEffect(() => {
    handedOffRef.current = false;
    const session = new GameMultiplayerSession({
      playerId: player.userId,
      playerName: player.displayName,
      onStatus: (nextStatus, msg) => {
        setConnStatus(nextStatus);
        if (msg) setErrorMsg(msg);
      },
      onEvent: (ev: GamesWsIncomingEvent) => {
        if (ev.type === 'game:error') {
          setErrorMsg(ev.message);
          return;
        }
        if (ev.type === 'game:room_state') {
          setErrorMsg('');
          setRoom(ev.room);
          setYourSeat(ev.yourSeat);
          if (ev.room.status === 'playing' && !handedOffRef.current) {
            handedOffRef.current = true;
            onMatchReady({
              session,
              room: ev.room,
              yourSeat: ev.yourSeat,
            });
          }
        }
      },
    });

    sessionRef.current = session;
    void session.connect();

    return () => {
      if (!handedOffRef.current) {
        session.leaveRoom();
        session.close();
      }
    };
  }, [player.userId, player.displayName, onMatchReady]);

  const handleCopyCode = () => {
    if (!room?.code) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleBack = () => {
    if (sessionRef.current && !handedOffRef.current) {
      sessionRef.current.leaveRoom(room?.code);
      sessionRef.current.close();
    }
    onBackToModes();
  };

  if (connStatus === 'unavailable') {
    return (
      <div className="rounded-2xl bg-gradient-to-b from-[#1d4ed8] to-[#0f172a] border-2 border-sky-300/50 p-5 text-white space-y-4">
        <div className="flex items-start gap-3">
          <WifiOff className="w-5 h-5 text-yellow-300 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-black text-white">Online Server Not Active on This Host</h3>
            <p className="text-xs text-sky-100 mt-1 leading-relaxed">
              {errorMsg ||
                'Persistent WebSocket server is required for live online rooms. Choose Play with Computer or Local Multiplayer to play immediately.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleBack}
          className="px-4 py-2 rounded-xl bg-gradient-to-b from-yellow-300 to-amber-500 text-xs font-black text-slate-950 border border-yellow-100 cursor-pointer"
        >
          Choose Another Mode
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-gradient-to-b from-[#1d4ed8] to-[#0f172a] border-2 border-sky-300/50 p-5 text-white space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-yellow-300" />
          <h3 className="text-sm font-black">Online Multiplayer Room</h3>
        </div>
        <span className="text-xs font-semibold text-slate-400">
          {connStatus === 'connecting'
            ? 'Connecting...'
            : connStatus === 'connected'
            ? `Signed in as ${player.displayName}`
            : 'Disconnected'}
        </span>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 font-medium">
          {errorMsg}
        </div>
      )}

      {connStatus === 'connecting' ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
          <span>Connecting to multiplayer server...</span>
        </div>
      ) : !room ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => sessionRef.current?.quickMatch(gameSlug, maxPlayers, options)}
              className="p-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm text-left transition cursor-pointer active:scale-98"
            >
              <div>Quick Matchmaking</div>
              <div className="text-[11px] font-medium text-emerald-100 mt-1">
                Match with live waiting players ({maxPlayers}P)
              </div>
            </button>

            <button
              type="button"
              onClick={() => sessionRef.current?.createRoom(gameSlug, maxPlayers, false, options)}
              className="p-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-black text-xs sm:text-sm text-left transition cursor-pointer active:scale-98"
            >
              <div>Create Private Room</div>
              <div className="text-[11px] font-medium text-slate-300 mt-1">
                Generate invite code for friends
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter 6-char room code"
              maxLength={8}
              className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold tracking-widest uppercase text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => {
                if (joinCodeInput.trim().length >= 4) {
                  sessionRef.current?.joinRoom(joinCodeInput);
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
            >
              Join Room
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-slate-400 font-semibold">
                {room.isPublic ? 'Public Matchmaking Queue' : 'Private Room Code'}
              </div>
              <div className="text-xl font-black tracking-widest text-amber-300 tabular-nums mt-0.5">
                {room.code}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyCode}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Code'}</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-300">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  Players Joined ({room.players.length}/{room.maxPlayers})
                </span>
              </span>
              <span className="text-slate-400">
                {room.players.length < 2 ? 'Waiting for real player(s)...' : 'Ready to start'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {room.players.map((p) => (
                <div
                  key={p.playerId}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs"
                >
                  <span className="font-bold text-white truncate">
                    Seat {p.seatIndex + 1}: {p.name}
                    {p.seatIndex === yourSeat ? ' (You)' : ''}
                  </span>
                  <span className="text-emerald-400 font-semibold text-[11px]">
                    {p.connected ? 'Connected' : 'Offline'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {room.hostPlayerId === player.userId && room.players.length >= 2 && (
              <button
                type="button"
                onClick={() => sessionRef.current?.startMatch(room.code)}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-slate-950" />
                <span>Start Match Now</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                sessionRef.current?.leaveRoom(room.code);
                setRoom(null);
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-700 cursor-pointer"
            >
              Leave Room
            </button>
          </div>
        </div>
      )}

      <div className="pt-2 border-t border-slate-800">
        <button
          type="button"
          onClick={handleBack}
          className="text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
        >
          ← Back to Modes
        </button>
      </div>
    </div>
  );
};
