import { randomInt } from 'crypto';
import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';

export type MultiplayerGameSlug = 'ludo' | 'chess' | 'racing';

export interface ServerRoomPlayer {
  seatIndex: number;
  playerId: string;
  name: string;
  connected: boolean;
  clientId: string;
}

export interface ServerGameRoom {
  code: string;
  gameSlug: MultiplayerGameSlug;
  maxPlayers: number;
  isPublic: boolean;
  status: 'waiting' | 'playing' | 'finished';
  hostPlayerId: string;
  players: ServerRoomPlayer[];
  options: Record<string, any>;
  seq: number;
  turnSeat: number;
  lastDice: number | null;
  rematchVotes: Set<string>;
  createdAt: number;
  updatedAt: number;
}

interface ConnectedGameClient {
  clientId: string;
  ws: WebSocket;
  playerId: string;
  playerName: string;
  roomCode: string | null;
  isAlive: boolean;
}

const VALID_MULTIPLAYER_GAMES = new Set<MultiplayerGameSlug>(['ludo', 'chess', 'racing']);
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing: Map<string, ServerGameRoom>): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
    }
    if (!existing.has(code)) return code;
  }
  return `GM${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function sendJson(ws: WebSocket | undefined, payload: Record<string, any>) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore closed socket errors
  }
}

export function attachGamesWebSocketServer() {
  const wssGames = new WebSocketServer({ noServer: true });
  const rooms = new Map<string, ServerGameRoom>();
  const clients = new Map<string, ConnectedGameClient>();

  const serializeRoom = (room: ServerGameRoom) => ({
    code: room.code,
    gameSlug: room.gameSlug,
    maxPlayers: room.maxPlayers,
    isPublic: room.isPublic,
    status: room.status,
    hostPlayerId: room.hostPlayerId,
    options: room.options,
    seq: room.seq,
    turnSeat: room.turnSeat,
    lastDice: room.lastDice,
    rematchCount: room.rematchVotes.size,
    players: room.players.map((p) => ({
      seatIndex: p.seatIndex,
      playerId: p.playerId,
      name: p.name,
      connected: p.connected,
    })),
  });

  const broadcastRoom = (room: ServerGameRoom, extra?: Record<string, any>) => {
    const serialized = serializeRoom(room);
    for (const p of room.players) {
      const cli = clients.get(p.clientId);
      if (cli && cli.ws.readyState === WebSocket.OPEN) {
        sendJson(cli.ws, {
          type: 'game:room_state',
          room: serialized,
          yourSeat: p.seatIndex,
          ...extra,
        });
      }
    }
  };

  const broadcastEvent = (room: ServerGameRoom, payload: Record<string, any>) => {
    for (const p of room.players) {
      const cli = clients.get(p.clientId);
      if (cli && cli.ws.readyState === WebSocket.OPEN) {
        sendJson(cli.ws, payload);
      }
    }
  };

  const leaveCurrentRoom = (client: ConnectedGameClient, explicitLeave: boolean) => {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    const player = room.players.find((p) => p.clientId === client.clientId);
    if (!player) return;

    if (room.status === 'waiting' || explicitLeave) {
      room.players = room.players.filter((p) => p.clientId !== client.clientId);
      // Re-index seats only while waiting
      if (room.status === 'waiting') {
        room.players.forEach((p, idx) => {
          p.seatIndex = idx;
        });
        if (room.players.length > 0 && room.hostPlayerId === player.playerId) {
          room.hostPlayerId = room.players[0].playerId;
        }
      }
      if (room.players.length === 0 || room.players.every((p) => !p.connected)) {
        rooms.delete(room.code);
        return;
      }
    } else {
      player.connected = false;
      if (room.players.every((p) => !p.connected)) {
        rooms.delete(room.code);
        return;
      }
    }

    room.updatedAt = Date.now();
    broadcastRoom(room);
  };

  wssGames.on('connection', (ws) => {
    const clientId = `gcli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const client: ConnectedGameClient = {
      clientId,
      ws,
      playerId: `guest-${clientId}`,
      playerName: 'Player',
      roomCode: null,
      isAlive: true,
    };
    clients.set(clientId, client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg: any = null;
      try {
        msg = JSON.parse(String(raw || ''));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      const type = String(msg.type || '');
      if (msg.playerId) {
        client.playerId = String(msg.playerId).slice(0, 120);
      }
      if (msg.playerName) {
        client.playerName = String(msg.playerName).trim().slice(0, 60) || 'Player';
      }

      if (type === 'game:create_room') {
        const gameSlug = String(msg.gameSlug || '') as MultiplayerGameSlug;
        if (!VALID_MULTIPLAYER_GAMES.has(gameSlug)) {
          sendJson(ws, { type: 'game:error', message: 'Invalid multiplayer game.' });
          return;
        }
        leaveCurrentRoom(client, true);

        const maxPlayers =
          gameSlug === 'chess'
            ? 2
            : Math.min(4, Math.max(2, Number(msg.maxPlayers) || 2));
        const code = generateRoomCode(rooms);
        const now = Date.now();
        const room: ServerGameRoom = {
          code,
          gameSlug,
          maxPlayers,
          isPublic: Boolean(msg.isPublic),
          status: 'waiting',
          hostPlayerId: client.playerId,
          players: [
            {
              seatIndex: 0,
              playerId: client.playerId,
              name: client.playerName,
              connected: true,
              clientId,
            },
          ],
          options: msg.options && typeof msg.options === 'object' ? msg.options : {},
          seq: 0,
          turnSeat: 0,
          lastDice: null,
          rematchVotes: new Set<string>(),
          createdAt: now,
          updatedAt: now,
        };
        rooms.set(code, room);
        client.roomCode = code;
        broadcastRoom(room);
        return;
      }

      if (type === 'game:join_room') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'game:error',
            message: 'Room code not found or match has expired.',
          });
          return;
        }

        const existingPlayer = room.players.find((p) => p.playerId === client.playerId);
        if (existingPlayer) {
          if (client.roomCode && client.roomCode !== code) {
            leaveCurrentRoom(client, true);
          }
          existingPlayer.connected = true;
          existingPlayer.clientId = clientId;
          existingPlayer.name = client.playerName;
          client.roomCode = code;
          room.updatedAt = Date.now();
          broadcastRoom(room);
          return;
        }

        if (room.status !== 'waiting') {
          sendJson(ws, { type: 'game:error', message: 'Match already in progress.' });
          return;
        }
        if (room.players.length >= room.maxPlayers) {
          sendJson(ws, { type: 'game:error', message: 'Room is already full.' });
          return;
        }

        leaveCurrentRoom(client, true);
        room.players.push({
          seatIndex: room.players.length,
          playerId: client.playerId,
          name: client.playerName,
          connected: true,
          clientId,
        });
        client.roomCode = code;
        room.updatedAt = Date.now();

        if (room.isPublic && room.players.length >= room.maxPlayers) {
          room.status = 'playing';
          room.turnSeat = 0;
        }
        broadcastRoom(room);
        return;
      }

      if (type === 'game:quick_match') {
        const gameSlug = String(msg.gameSlug || '') as MultiplayerGameSlug;
        if (!VALID_MULTIPLAYER_GAMES.has(gameSlug)) {
          sendJson(ws, { type: 'game:error', message: 'Invalid multiplayer game.' });
          return;
        }

        const desiredMax =
          gameSlug === 'chess'
            ? 2
            : Math.min(4, Math.max(2, Number(msg.maxPlayers) || 2));

        let openRoom: ServerGameRoom | undefined;
        for (const r of rooms.values()) {
          if (
            r.isPublic &&
            r.status === 'waiting' &&
            r.gameSlug === gameSlug &&
            r.maxPlayers === desiredMax &&
            r.players.length < r.maxPlayers &&
            !r.players.some((p) => p.playerId === client.playerId)
          ) {
            openRoom = r;
            break;
          }
        }

        if (openRoom) {
          leaveCurrentRoom(client, true);
          openRoom.players.push({
            seatIndex: openRoom.players.length,
            playerId: client.playerId,
            name: client.playerName,
            connected: true,
            clientId,
          });
          client.roomCode = openRoom.code;
          openRoom.updatedAt = Date.now();
          if (openRoom.players.length >= openRoom.maxPlayers) {
            openRoom.status = 'playing';
            openRoom.turnSeat = 0;
          }
          broadcastRoom(openRoom);
          return;
        }

        // No opponent waiting yet — open a real waiting public room (never a fake bot)
        leaveCurrentRoom(client, true);
        const code = generateRoomCode(rooms);
        const now = Date.now();
        const room: ServerGameRoom = {
          code,
          gameSlug,
          maxPlayers: desiredMax,
          isPublic: true,
          status: 'waiting',
          hostPlayerId: client.playerId,
          players: [
            {
              seatIndex: 0,
              playerId: client.playerId,
              name: client.playerName,
              connected: true,
              clientId,
            },
          ],
          options: msg.options && typeof msg.options === 'object' ? msg.options : {},
          seq: 0,
          turnSeat: 0,
          lastDice: null,
          rematchVotes: new Set<string>(),
          createdAt: now,
          updatedAt: now,
        };
        rooms.set(code, room);
        client.roomCode = code;
        broadcastRoom(room);
        return;
      }

      if (type === 'game:start_match') {
        const code = String(msg.code || client.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room || room.hostPlayerId !== client.playerId) return;
        if (room.players.filter((p) => p.connected).length < 2) {
          sendJson(ws, {
            type: 'game:error',
            message: 'At least 2 connected players are required to start.',
          });
          return;
        }
        room.status = 'playing';
        room.turnSeat = 0;
        room.lastDice = null;
        room.rematchVotes.clear();
        room.updatedAt = Date.now();
        broadcastRoom(room);
        return;
      }

      if (type === 'game:ludo_roll') {
        const code = String(msg.code || client.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room || room.gameSlug !== 'ludo' || room.status !== 'playing') return;
        const sender = room.players.find((p) => p.clientId === clientId);
        if (!sender || sender.seatIndex !== room.turnSeat) return;

        const dice = randomInt(1, 7);
        room.lastDice = dice;
        room.seq += 1;
        room.updatedAt = Date.now();
        broadcastEvent(room, {
          type: 'game:ludo_rolled',
          code: room.code,
          seat: sender.seatIndex,
          dice,
          seq: room.seq,
        });
        return;
      }

      if (type === 'game:action') {
        const code = String(msg.code || client.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) return;
        const sender = room.players.find((p) => p.clientId === clientId);
        if (!sender) return;

        room.seq += 1;
        room.updatedAt = Date.now();
        if (typeof msg.nextTurnSeat === 'number') {
          room.turnSeat = msg.nextTurnSeat;
        }
        if (msg.finished === true) {
          room.status = 'finished';
        }

        broadcastEvent(room, {
          type: 'game:action',
          code: room.code,
          seat: sender.seatIndex,
          seq: room.seq,
          actionType: String(msg.actionType || ''),
          payload: msg.payload ?? null,
          nextTurnSeat: room.turnSeat,
          finished: Boolean(msg.finished),
        });
        return;
      }

      if (type === 'game:rematch') {
        const code = String(msg.code || client.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) return;
        const sender = room.players.find((p) => p.clientId === clientId);
        if (!sender) return;

        room.rematchVotes.add(sender.playerId);
        const connectedCount = room.players.filter((p) => p.connected).length;
        if (connectedCount >= 2 && room.rematchVotes.size >= connectedCount) {
          room.status = 'playing';
          room.turnSeat = 0;
          room.lastDice = null;
          room.seq += 1;
          room.rematchVotes.clear();
          room.updatedAt = Date.now();
          broadcastRoom(room, { rematchStarted: true });
        } else {
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'game:leave') {
        leaveCurrentRoom(client, true);
      }
    });

    ws.on('close', () => {
      clients.delete(clientId);
      leaveCurrentRoom(client, false);
    });
  });

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const [cid, cli] of clients.entries()) {
      if (!cli.isAlive) {
        try {
          cli.ws.terminate();
        } catch {}
        clients.delete(cid);
        leaveCurrentRoom(cli, false);
        continue;
      }
      cli.isAlive = false;
      try {
        cli.ws.ping();
      } catch {}
    }

    for (const [code, room] of rooms.entries()) {
      if (now - room.updatedAt > 2 * 60 * 60 * 1000) {
        rooms.delete(code);
      }
    }
  }, 25000);

  wssGames.on('close', () => clearInterval(heartbeat));

  const handleUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    wssGames.handleUpgrade(request, socket, head, (ws) => {
      wssGames.emit('connection', ws, request);
    });
  };

  const getActiveRoomCount = () => rooms.size;

  return { wssGames, handleUpgrade, getActiveRoomCount };
}
