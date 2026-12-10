export type RacingMode = 'single' | 'computer' | 'online';
export type RacingDifficulty = 'easy' | 'pro' | 'championship';

export const RACE_FINISH_METERS = 3000;
export const RACE_LANE_COUNT = 4;

export interface TrafficEntity {
  id: number;
  kind: 'traffic' | 'barrier' | 'nitro';
  lane: number;
  distance: number; // world meters ahead of start
  speedKmh: number;
  color: string;
  consumed?: boolean;
}

export interface RivalRacer {
  id: string;
  name: string;
  laneX: number; // 0 .. 3
  targetLane: number;
  distance: number;
  baseSpeedKmh: number;
  speedKmh: number;
  color: string;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface RacingInputState {
  left: boolean;
  right: boolean;
  nitro: boolean;
  brake: boolean;
}

export interface RacingEngineState {
  mode: RacingMode;
  difficulty: RacingDifficulty;
  playerLaneX: number; // continuous 0 .. 3
  playerSpeedKmh: number;
  playerDistance: number; // meters
  nitroCharge: number; // 0 .. 100
  nitroActiveMs: number;
  shields: number;
  invulnerableMs: number;
  score: number;
  overtakes: number;
  elapsedMs: number;
  targetMeters: number;
  traffic: TrafficEntity[];
  rivals: RivalRacer[];
  nextEntityId: number;
  nextSpawnDistance: number;
  finished: boolean;
  crashedOut: boolean;
  rank: number;
  lastEvent: 'none' | 'nitro' | 'hit' | 'finish' | 'crash';
}

const TRAFFIC_COLORS = ['#38BDF8', '#F43F5E', '#A855F7', '#F97316', '#22C55E'];

export function getDifficultySpeedConfig(diff: RacingDifficulty) {
  switch (diff) {
    case 'championship':
      return { maxKmh: 265, cruiseKmh: 165, rivalMin: 158, rivalMax: 215, spawnGap: 88 };
    case 'pro':
      return { maxKmh: 240, cruiseKmh: 145, rivalMin: 138, rivalMax: 188, spawnGap: 105 };
    case 'easy':
    default:
      return { maxKmh: 215, cruiseKmh: 125, rivalMin: 112, rivalMax: 155, spawnGap: 125 };
  }
}

export function createInitialRacingState(
  mode: RacingMode,
  difficulty: RacingDifficulty = 'pro',
  onlineRivals: { id: string; name: string }[] = []
): RacingEngineState {
  const cfg = getDifficultySpeedConfig(difficulty);
  let rivals: RivalRacer[] = [];

  if (mode === 'computer') {
    const botSpecs = [
      { id: 'ai-1', name: 'Apex AI', color: '#F43F5E', factor: 1.02 },
      { id: 'ai-2', name: 'Vortex AI', color: '#38BDF8', factor: 0.96 },
      { id: 'ai-3', name: 'Nova AI', color: '#A855F7', factor: 0.9 },
    ];
    rivals = botSpecs.map((b, idx) => ({
      id: b.id,
      name: b.name,
      laneX: idx === 0 ? 0 : idx === 1 ? 2 : 3,
      targetLane: idx === 0 ? 0 : idx === 1 ? 2 : 3,
      distance: 10 + idx * 8,
      baseSpeedKmh: Math.round((cfg.rivalMin + (cfg.rivalMax - cfg.rivalMin) * b.factor * 0.7)),
      speedKmh: 100,
      color: b.color,
      finished: false,
      finishTimeMs: null,
    }));
  } else if (mode === 'online') {
    const rivalColors = ['#F43F5E', '#38BDF8', '#A855F7', '#FB923C'];
    rivals = onlineRivals.map((r, idx) => ({
      id: r.id,
      name: r.name,
      laneX: (idx + 1) % RACE_LANE_COUNT,
      targetLane: (idx + 1) % RACE_LANE_COUNT,
      distance: 0,
      baseSpeedKmh: 140,
      speedKmh: 0,
      color: rivalColors[idx % rivalColors.length],
      finished: false,
      finishTimeMs: null,
    }));
  }

  return {
    mode,
    difficulty,
    playerLaneX: 1,
    playerSpeedKmh: 90,
    playerDistance: 0,
    nitroCharge: 100,
    nitroActiveMs: 0,
    shields: 3,
    invulnerableMs: 0,
    score: 0,
    overtakes: 0,
    elapsedMs: 0,
    targetMeters: RACE_FINISH_METERS,
    traffic: [],
    rivals,
    nextEntityId: 1,
    nextSpawnDistance: 120,
    finished: false,
    crashedOut: false,
    rank: 1,
    lastEvent: 'none',
  };
}

export function stepRacingFrame(
  state: RacingEngineState,
  dtSec: number,
  input: RacingInputState,
  rng: () => number = Math.random
): RacingEngineState {
  if (state.finished || state.crashedOut) {
    return { ...state, lastEvent: 'none' };
  }

  const dt = Math.min(0.05, Math.max(0.001, dtSec));
  const dtMs = dt * 1000;
  const cfg = getDifficultySpeedConfig(state.difficulty);

  // 1. Steering (smooth continuous lane coordinate 0 .. 3)
  let laneX = state.playerLaneX;
  const steerSpeed = 4.6;
  if (input.left) laneX -= steerSpeed * dt;
  if (input.right) laneX += steerSpeed * dt;
  laneX = Math.max(0, Math.min(RACE_LANE_COUNT - 1, laneX));

  // 2. Speed, Nitro & Braking physics
  let nitroCharge = state.nitroCharge;
  let nitroActiveMs = Math.max(0, state.nitroActiveMs - dtMs);
  let lastEvent: RacingEngineState['lastEvent'] = 'none';

  if (input.nitro && nitroCharge > 8 && nitroActiveMs <= 0) {
    nitroActiveMs = 1400;
    nitroCharge = Math.max(0, nitroCharge - 34);
    lastEvent = 'nitro';
  } else if (nitroActiveMs <= 0) {
    nitroCharge = Math.min(100, nitroCharge + dt * 9);
  }

  const targetSpeed = input.brake
    ? 75
    : nitroActiveMs > 0
    ? cfg.maxKmh + 55
    : Math.min(cfg.maxKmh, cfg.cruiseKmh + (state.playerDistance / state.targetMeters) * 55);

  let speedKmh = state.playerSpeedKmh;
  const accelRate = targetSpeed > speedKmh ? (nitroActiveMs > 0 ? 180 : 72) : 165;
  if (speedKmh < targetSpeed) {
    speedKmh = Math.min(targetSpeed, speedKmh + accelRate * dt);
  } else {
    speedKmh = Math.max(targetSpeed, speedKmh - accelRate * dt);
  }

  // World progression: scale m/s visually briskly (~28 m/s at 180 km/h)
  const metersPerSec = speedKmh * 0.16;
  const playerDistance = state.playerDistance + metersPerSec * dt;
  const elapsedMs = state.elapsedMs + dtMs;
  let invulnerableMs = Math.max(0, state.invulnerableMs - dtMs);
  let shields = state.shields;
  let score = state.score + metersPerSec * dt * (nitroActiveMs > 0 ? 1.8 : 1.0);
  let overtakes = state.overtakes;

  // 3. Spawn upcoming traffic & nitro pads ahead
  let nextSpawnDistance = state.nextSpawnDistance;
  let nextEntityId = state.nextEntityId;
  const traffic: TrafficEntity[] = [];

  for (const entity of state.traffic) {
    if (entity.consumed) continue;
    const movedDist =
      entity.kind === 'traffic'
        ? entity.distance + entity.speedKmh * 0.13 * dt
        : entity.distance;

    // Count clean overtake
    if (
      entity.kind === 'traffic' &&
      entity.distance >= state.playerDistance &&
      movedDist < playerDistance
    ) {
      overtakes += 1;
      score += 25;
    }

    if (movedDist > playerDistance - 35) {
      traffic.push({ ...entity, distance: movedDist });
    }
  }

  while (nextSpawnDistance < playerDistance + 260) {
    const lane = Math.floor(rng() * RACE_LANE_COUNT);
    const roll = rng();
    if (roll < 0.22) {
      traffic.push({
        id: nextEntityId++,
        kind: 'nitro',
        lane,
        distance: nextSpawnDistance,
        speedKmh: 0,
        color: '#FACC15',
      });
    } else if (roll < 0.42) {
      traffic.push({
        id: nextEntityId++,
        kind: 'barrier',
        lane,
        distance: nextSpawnDistance,
        speedKmh: 0,
        color: '#EF4444',
      });
    } else {
      traffic.push({
        id: nextEntityId++,
        kind: 'traffic',
        lane,
        distance: nextSpawnDistance,
        speedKmh: 65 + Math.floor(rng() * 45),
        color: TRAFFIC_COLORS[Math.floor(rng() * TRAFFIC_COLORS.length)],
      });
    }
    nextSpawnDistance += cfg.spawnGap * (0.78 + rng() * 0.45);
  }

  // 4. Collision detection against traffic, barriers, and nitro pads
  for (const entity of traffic) {
    const dz = Math.abs(entity.distance - playerDistance);
    const dx = Math.abs(entity.lane - laneX);
    if (dz < 7.2 && dx < 0.52) {
      if (entity.kind === 'nitro') {
        entity.consumed = true;
        nitroCharge = Math.min(100, nitroCharge + 40);
        nitroActiveMs = Math.max(nitroActiveMs, 1500);
        score += 45;
        lastEvent = 'nitro';
      } else if (invulnerableMs <= 0) {
        entity.consumed = true;
        shields -= 1;
        invulnerableMs = 1500;
        speedKmh = Math.max(70, speedKmh * 0.48);
        nitroActiveMs = 0;
        lastEvent = shields <= 0 ? 'crash' : 'hit';
      }
    }
  }

  // 5. Update AI Rivals (in computer mode; online rivals update from WS frames)
  const rivals = state.rivals.map((rival, idx) => {
    if (state.mode !== 'computer' || rival.finished) return rival;
    const wave = Math.sin(elapsedMs / 1700 + idx * 2.1) * 14;
    const rSpeed = Math.max(95, rival.baseSpeedKmh + wave);
    const rDist = rival.distance + rSpeed * 0.16 * dt;

    let nextTargetLane = rival.targetLane;
    if (rng() < 0.015) {
      nextTargetLane = Math.floor(rng() * RACE_LANE_COUNT);
    }
    const diffLane = nextTargetLane - rival.laneX;
    const nextLaneX =
      Math.abs(diffLane) < 0.04 ? nextTargetLane : rival.laneX + Math.sign(diffLane) * dt * 2.2;

    const didFinish = rDist >= state.targetMeters;
    return {
      ...rival,
      laneX: Math.max(0, Math.min(RACE_LANE_COUNT - 1, nextLaneX)),
      targetLane: nextTargetLane,
      distance: didFinish ? state.targetMeters : rDist,
      speedKmh: rSpeed,
      finished: didFinish,
      finishTimeMs: didFinish ? elapsedMs : null,
    };
  });

  const crashedOut = shields <= 0;
  const finished = !crashedOut && playerDistance >= state.targetMeters;
  if (finished) {
    lastEvent = 'finish';
    score += 300 + shields * 75;
  }

  // Compute rank among rivals + player
  const aheadCount = rivals.filter((r) => r.distance > playerDistance).length;
  const rank = aheadCount + 1;

  return {
    ...state,
    playerLaneX: laneX,
    playerSpeedKmh: speedKmh,
    playerDistance: finished ? state.targetMeters : playerDistance,
    nitroCharge,
    nitroActiveMs,
    shields,
    invulnerableMs,
    score: Math.round(score),
    overtakes,
    elapsedMs,
    traffic: traffic.filter((t) => !t.consumed),
    rivals,
    nextEntityId,
    nextSpawnDistance,
    finished,
    crashedOut,
    rank,
    lastEvent,
  };
}
