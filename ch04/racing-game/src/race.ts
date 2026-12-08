export const TRACK = { xRadius: 58, zRadius: 38, inner: 0.83, outer: 1.17 };
export const TOTAL_LAPS = 3;
export const CHECKPOINTS = 7;
const SECTOR = Math.PI / 4;
const CIRCLE = 2 * Math.PI;

export type Point = { x: number; z: number };
export type Controls = { accelerate: boolean; brake: boolean; left: boolean; right: boolean };
export type Race = {
  status: 'ready' | 'countdown' | 'running' | 'finished';
  position: Point;
  heading: number;
  speed: number;
  laps: number;
  checkpoint: number;
  startedAt: number;
  finishedAt: number;
};

export function trackPoint(phase: number, scale = 1): Point {
  return {
    x: TRACK.xRadius * Math.sin(phase) * scale,
    z: -TRACK.zRadius * Math.cos(phase) * scale,
  };
}

export function trackHeading(phase: number) {
  return Math.atan2(TRACK.zRadius * Math.sin(phase), TRACK.xRadius * Math.cos(phase));
}

export function createRace(): Race {
  return {
    status: 'ready',
    position: trackPoint(0),
    heading: trackHeading(0),
    speed: 0,
    laps: 0,
    checkpoint: 0,
    startedAt: 0,
    finishedAt: 0,
  };
}

function phaseOf(point: Point) {
  return Math.atan2(point.x / TRACK.xRadius, -point.z / TRACK.zRadius);
}

export function moveCar(race: Race, next: Point, now: number): 'moved' | 'recovered' {
  if (race.status !== 'running') return 'moved';

  const radius = Math.hypot(next.x / TRACK.xRadius, next.z / TRACK.zRadius);
  if (radius < TRACK.inner || radius > TRACK.outer) {
    const phase = race.checkpoint * SECTOR;
    race.position = trackPoint(phase);
    race.heading = trackHeading(phase);
    race.speed = 0;
    return 'recovered';
  }

  const previousPhase = phaseOf(race.position);
  const nextPhase = phaseOf(next);
  const advance = (nextPhase - previousPhase + 1.5 * CIRCLE) % CIRCLE - CIRCLE / 2;
  const target = (race.checkpoint + 1) * SECTOR;
  const gateDistance = (target - previousPhase + CIRCLE) % CIRCLE;
  race.position = next;
  if (advance <= 0 || gateDistance > advance + 1e-10) return 'moved';

  if (race.checkpoint < CHECKPOINTS) {
    race.checkpoint++;
  } else {
    race.laps++;
    race.checkpoint = 0;
    if (race.laps === TOTAL_LAPS) {
      race.status = 'finished';
      race.finishedAt = now;
      race.speed = 0;
    }
  }
  return 'moved';
}

export function drive(race: Race, controls: Controls, dt: number, now: number) {
  if (race.status !== 'running') return 'moved';

  const acceleration = controls.brake ? -24 : controls.accelerate ? 12 : -5;
  race.speed = Math.max(0, Math.min(25, race.speed + acceleration * dt));
  const steer = Number(controls.right) - Number(controls.left);
  const turnRate = Math.min(race.speed / 6, 1) * 1.15;
  race.heading += steer * turnRate * dt;
  return moveCar(race, {
    x: race.position.x + Math.cos(race.heading) * race.speed * dt,
    z: race.position.z + Math.sin(race.heading) * race.speed * dt,
  }, now);
}
