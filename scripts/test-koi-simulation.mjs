import assert from 'node:assert/strict';
import { KoiPondSimulation } from '../src/lib/koiSimulation.ts';

function snapshot(sim, time, width, height) {
  return sim.sample(time, width, height).map(({ x, y, heading, speed, goalX, goalY, finPhase }) =>
    ({ x, y, heading, speed, goalX, goalY, finPhase }));
}

const sameSeedA = new KoiPondSimulation(1024);
const sameSeedB = new KoiPondSimulation(1024);
const otherSeed = new KoiPondSimulation(2048);
const first = snapshot(sameSeedA, 0, 800, 1280);
assert.equal(first.length, 5, 'portrait has five independent koi');
assert.deepEqual(first, snapshot(sameSeedB, 0, 800, 1280), 'same seed produces repeatable simulation');
assert.notDeepEqual(first, snapshot(otherSeed, 0, 800, 1280), 'different seeds generate different ponds');

const differentFish = new Set(first.map(fish => fish.heading.toFixed(2) + ':' + fish.speed.toFixed(1)));
assert.equal(differentFish.size, first.length, 'fish must not begin synchronized');
const previous = new Map(first.map((fish, id) => [id, fish]));
const headingChanges = Array(first.length).fill(0);
let variableSteering = false;
for (let frame = 1; frame < 8000; frame++) {
  const time = frame * 0.04;
  const agents = sameSeedA.sample(time, 800, 1280);
  assert.equal(agents.length, 5);
  for (const fish of agents) {
    assert.ok(Number.isFinite(fish.x + fish.y + fish.heading + fish.finPhase), 'no NaN or infinity');
    assert.ok(fish.x >= 0 && fish.x <= 800 && fish.y >= 0 && fish.y <= 1280, 'fish stay in pond');
    assert.ok(fish.speed >= 0, 'speed is nonnegative');
    const last = previous.get(fish.id);
    const displacement = Math.hypot(fish.x - last.x, fish.y - last.y);
    assert.ok(displacement < 800 * 0.145 * 0.04 + 0.1, 'fish must not jump between frames');
    const turn = Math.abs(Math.atan2(Math.sin(fish.heading - last.heading), Math.cos(fish.heading - last.heading)));
    assert.ok(turn <= 1.31 * 0.04 + 1e-6, 'steering cannot snap to a new heading');
    if (turn > 0.001) headingChanges[fish.id]++;
    previous.set(fish.id, { x: fish.x, y: fish.y, heading: fish.heading });
  }
  if (frame % 113 === 0) {
    const distinctGoals = new Set(agents.map(fish => Math.round(fish.goalX) + ':' + Math.round(fish.goalY)));
    if (distinctGoals.size === 5) variableSteering = true;
  }
}
assert.ok(headingChanges.every(count => count > 50), 'every koi chooses independent turns');
assert.ok(variableSteering, 'agents independently change targets');

// Browser can rotate the app or resize the canvas without transporting koi
// offscreen or stretching a landscape simulation across a portrait view.
const reshaped = snapshot(sameSeedA, 321, 600, 900);
assert.equal(reshaped.length, 5);
assert.ok(reshaped.every(fish => fish.x >= 0 && fish.x <= 600 && fish.y >= 0 && fish.y <= 900));
const rotated = snapshot(sameSeedA, 322, 1280, 800);
assert.equal(rotated.length, 6, 'landscape gets a separate six-fish composition');
assert.ok(rotated.every(fish => fish.x >= 0 && fish.x <= 1280 && fish.y >= 0 && fish.y <= 800));

const sleepy = new KoiPondSimulation(987);
snapshot(sleepy, 0, 800, 1280);
const before = snapshot(sleepy, 0.08, 800, 1280);
const after = snapshot(sleepy, 2000, 800, 1280);
assert.ok(after.every((fish, i) => Math.hypot(fish.x - before[i].x, fish.y - before[i].y) < 15),
  'returning from sleep cannot teleport fish');
console.log('Koi simulation tests passed: seeded individuality, smooth swimming, borders, rotation, sleep');
