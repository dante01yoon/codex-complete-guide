import assert from 'node:assert/strict';
import test from 'node:test';
import { createRace, drive, moveCar, trackHeading, trackPoint } from '../src/race.ts';

function start() {
  return { ...createRace(), status: 'running', startedAt: 100 };
}

test('eight ordered crossings per lap finish the third lap and freeze the record', () => {
  const race = start();
  const steps = 160;
  for (let step = 1; step <= steps * 3; step++) {
    const angle = step / steps * Math.PI * 2 + .001;
    moveCar(race, trackPoint(angle), 100 + step * 50);
    assert.equal(race.laps, Math.floor(step / steps));
  }
  assert.equal(race.status, 'finished');
  assert.equal(race.finishedAt, 24100);
  drive(race, { accelerate: true, brake: false, left: false, right: false }, 1 / 120, 26000);
  assert.equal(race.finishedAt, 24100);
  assert.equal(race.speed, 0);
});

test('missing or crossing a gate backwards and repeating the finish cannot award laps', () => {
  const race = start();
  race.position = trackPoint(Math.PI / 2 - .01);
  moveCar(race, trackPoint(Math.PI / 2 + .01), 200);
  assert.equal(race.checkpoint, 0);

  race.position = trackPoint(Math.PI / 4 + .01);
  moveCar(race, trackPoint(Math.PI / 4 - .01), 300);
  assert.equal(race.checkpoint, 0);
  moveCar(race, trackPoint(Math.PI / 4 + .01), 400);
  assert.equal(race.checkpoint, 1);

  for (const phase of [-.01, .01, -.01, .01]) {
    moveCar(race, trackPoint(phase), 500);
  }
  assert.equal(race.checkpoint, 1);
  assert.equal(race.laps, 0);
});

test('exiting either edge returns to the last gate without resetting the clock', () => {
  const race = start();
  assert.equal(moveCar(race, trackPoint(.1, 1.2), 200), 'recovered');
  assert.deepEqual(race.position, trackPoint(0));
  race.position = trackPoint(Math.PI / 4 - .01);
  moveCar(race, trackPoint(Math.PI / 4 + .01), 300);
  race.speed = 12;
  assert.equal(moveCar(race, trackPoint(1, .75), 400), 'recovered');
  assert.deepEqual(race.position, trackPoint(Math.PI / 4));
  assert.equal(race.heading, trackHeading(Math.PI / 4));
  assert.equal(race.speed, 0);
  assert.equal(race.checkpoint, 1);
  assert.equal(race.startedAt, 100);
});
