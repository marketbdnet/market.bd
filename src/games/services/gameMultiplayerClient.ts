import { MultiplayerGameSlug } from './gameMultiplayerTypes';

export interface OnlinePlayerInfo {
  seatIndex: number;
  playerId: string;
  name: string;
  connected: boolean;
}

export interface OnlineRoomSnapshot {
  code: string;
  gameSlug: MultiplayerGameSlug;
  maxPlayers: number;
  isPublic: boolean;
  status: 'waiting' | 'playing' | 'finished';
  hostPlayerId: string;
  options: Record<string, any>;
  seq: number;
  turnSeat: number;
  lastDice: number | null;
  rematchCount: number;
  players: OnlinePlayerInfo[];
}

export type GamesWsIncomingEvent =
  | { type: 'game:room_state'; room: OnlineRoomSnapshot; yourSeat: number; rematchStarted?: boolean }
  | { type: 'game:ludo_rolled'; code: string; seat: number; dice: number; seq: number }
  | {
      type: 'game:action';
      code: string;
      seat: number;
      seq: number;
      actionType: string;
      payload: any;
      nextTurnSeat: number;
      finished: boolean;
    }
  | { type: 'game:error'; message: string };

export function resolveGamesWebSocketUrl(): string | null {
  if (typeof window === 'undefined') return null;

  const envUrl = String(
    (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
      ?.VITE_GAMES_WS_URL || ''
  ).trim();
  if (envUrl) {
    return envUrl;
  }

  const host = window.location.hostname.toLowerCase();
  // Vercel Serverless hosting cannot hold persistent WebSockets unless VITE_GAMES_WS_URL is pointed to a Node host
  const isVercelStaticHost = host === 'marketbd.net' || host.endsWith('.vercel.app');
  if (isVercelStaticHost) {
    return null;
  }

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/games`;
}

export async function checkGamesMultiplayerCapability(): Promise<{
  available: boolean;
  wsUrl: string | null;
  reason?: string;
}> {
  const wsUrl = resolveGamesWebSocketUrl();
  if (!wsUrl) {
    return {
      available: false,
      wsUrl: null,
      reason:
        'Online multiplayer requires a persistent WebSocket server (not Vercel Serverless). Use Play with Computer or Local Multiplayer, or configure VITE_GAMES_WS_URL.',
    };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    const httpCheckBase = wsUrl.startsWith('ws') && wsUrl.includes(window.location.host)
      ? '/api/games/health'
      : '';
    if (httpCheckBase) {
      const res = await fetch(httpCheckBase, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) {
        return {
          available: false,
          wsUrl: null,
          reason: 'Multiplayer WebSocket server health check failed.',
        };
      }
      const data = await res.json();
      if (!data?.success || data?.transport !== 'persistent_ws') {
        return {
          available: false,
          wsUrl: null,
          reason: 'Multiplayer WebSocket endpoint is unavailable on this host.',
        };
      }
    } else {
      window.clearTimeout(timer);
    }
    return { available: true, wsUrl };
  } catch {
    return {
      available: false,
      wsUrl: null,
      reason: 'Could not reach the multiplayer WebSocket server.',
    };
  }
}

export class GameMultiplayerSession {
  private ws: WebSocket | null = null;
  private onEvent: (ev: GamesWsIncomingEvent) => void;
  private onStatus: (status: 'connecting' | 'connected' | 'disconnected' | 'unavailable', msg?: string) => void;
  private playerId: string;
  private playerName: string;

  constructor(opts: {
    playerId: string;
    playerName: string;
    onEvent: (ev: GamesWsIncomingEvent) => void;
    onStatus: (status: 'connecting' | 'connected' | 'disconnected' | 'unavailable', msg?: string) => void;
  }) {
    this.playerId = opts.playerId;
    this.playerName = opts.playerName;
    this.onEvent = opts.onEvent;
    this.onStatus = opts.onStatus;
  }

  public async connect(): Promise<boolean> {
    const cap = await checkGamesMultiplayerCapability();
    if (!cap.available || !cap.wsUrl) {
      this.onStatus('unavailable', cap.reason);
      return false;
    }

    this.onStatus('connecting');
    return new Promise<boolean>((resolve) => {
      try {
        const ws = new WebSocket(cap.wsUrl!);
        this.ws = ws;
        let settled = false;

        const timeout = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            this.onStatus('disconnected', 'Connection timed out.');
            try {
              ws.close();
            } catch {}
            resolve(false);
          }
        }, 4000);

        ws.onopen = () => {
          window.clearTimeout(timeout);
          if (!settled) {
            settled = true;
            this.onStatus('connected');
            resolve(true);
          }
        };

        ws.onmessage = (msgEv) => {
          try {
            const parsed = JSON.parse(String(msgEv.data || ''));
            if (parsed && typeof parsed === 'object') {
              this.onEvent(parsed as GamesWsIncomingEvent);
            }
          } catch {
            // Ignore malformed JSON frames
          }
        };

        ws.onerror = () => {
          window.clearTimeout(timeout);
          if (!settled) {
            settled = true;
            this.onStatus('disconnected', 'WebSocket error.');
            resolve(false);
          }
        };

        ws.onclose = () => {
          window.clearTimeout(timeout);
          if (this.ws === ws) {
            this.ws = null;
          }
          this.onStatus('disconnected');
        };
      } catch {
        this.onStatus('unavailable', 'WebSocket is not supported in this context.');
        resolve(false);
      }
    });
  }

  public send(payload: Record<string, any>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        playerId: this.playerId,
        playerName: this.playerName,
        ...payload,
      })
    );
  }

  public createRoom(gameSlug: MultiplayerGameSlug, maxPlayers: number, isPublic: boolean, options?: Record<string, any>) {
    this.send({ type: 'game:create_room', gameSlug, maxPlayers, isPublic, options: options || {} });
  }

  public joinRoom(code: string) {
    this.send({ type: 'game:join_room', code: code.trim().toUpperCase() });
  }

  public quickMatch(gameSlug: MultiplayerGameSlug, maxPlayers: number, options?: Record<string, any>) {
    this.send({ type: 'game:quick_match', gameSlug, maxPlayers, options: options || {} });
  }

  public startMatch(code: string) {
    this.send({ type: 'game:start_match', code });
  }

  public rollLudoDice(code: string) {
    this.send({ type: 'game:ludo_roll', code });
  }

  public sendAction(code: string, actionType: string, payload: any, nextTurnSeat?: number, finished?: boolean) {
    this.send({
      type: 'game:action',
      code,
      actionType,
      payload,
      nextTurnSeat,
      finished,
    });
  }

  public requestRematch(code: string) {
    this.send({ type: 'game:rematch', code });
  }

  public leaveRoom(code?: string) {
    this.send({ type: 'game:leave', code });
  }

  public close() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
  }
}
