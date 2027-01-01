// Plays the quality controller against pretend computers: how long each step takes to draw, on a display with vsync.
import assert from 'node:assert/strict';
import { Pacer, STEPS } from '../resources/app/game/js/pacing.js';

function play({ cost, hz = 60, seconds = 60, pacer, step = 0, refresh = 1000 / hz }) {
  const changes = [], interval = 1000 / hz;
  pacer ??= new Pacer({ step, refresh, onStep: () => {} });
  pacer.onStep = to => changes.push(to);
  for (let t = 0; t < seconds * 1000;) {
    const work = cost(pacer.step, t), ms = Math.ceil(work / interval - .001) * interval;
    pacer.frame(ms);
    t += ms;
  }
  return { pacer, changes };
}
const pixels = i => STEPS[i].scale ** 2 * (1 - STEPS[i].detail * .1);

for (let i = 1; i < STEPS.length; i++) assert(pixels(i) < pixels(i - 1), 'every step is lighter than the one before');

assert.equal(play({ cost: () => 8 }).changes.length, 0, 'a fast computer stays at the best step');

{ // needs about half the work of the best step for 60 Hz
  const { pacer, changes } = play({ cost: i => 30 * pixels(i), seconds: 20 });
  assert(30 * pixels(pacer.step) <= 1000 / 60, 'reaches the speed of the display');
  assert(changes.length <= 4, 'without wandering');
  const later = play({ cost: i => 30 * pixels(i), seconds: 1800, pacer });
  assert(later.changes.length < 20, `half an hour without oscillating, ${later.changes.length} changes`);
}

{ // a heavy minute, then the load goes away
  const { pacer } = play({ cost: (i, t) => t < 60000 ? 40 * pixels(i) : 6, seconds: 600 });
  assert.equal(pacer.step, 0, 'comes back to the best step');
}

{ // 120 Hz is used when the computer can, and a quicker display is noticed
  const { pacer } = play({ cost: i => 12 * pixels(i), hz: 120, seconds: 30 });
  assert(12 * pixels(pacer.step) <= 1000 / 120);
  assert(play({ cost: () => 2, hz: 120, refresh: 1000 / 60 }).pacer.refresh < 8.4);
}

{ // moved from a 120 Hz to a 60 Hz display
  const { pacer } = play({ cost: () => 3, hz: 60, refresh: 1000 / 120, seconds: 400 });
  assert(Math.abs(pacer.refresh - 1000 / 60) < .1);
  assert.equal(pacer.step, 0);
}

{ // single hitches and a long pause change nothing, a slideshow steps down at once
  const changes = [], pacer = new Pacer({ onStep: to => changes.push(to) });
  for (let i = 0; i < 600; i++) pacer.frame(i % 200 === 0 ? 400 : i === 250 ? 60000 : 1000 / 60);
  assert.equal(changes.length, 0);
  for (let i = 0; i < 3; i++) pacer.frame(500);
  assert.deepEqual(changes, [4]);
}

{ // menus are light and must not raise the quality of the race
  const changes = [], pacer = new Pacer({ step: 5, onStep: to => changes.push(to) });
  for (let i = 0; i < 6000; i++) pacer.frame(1000 / 60, false);
  assert.equal(changes.length, 0);
}
console.log('Graphics quality settles without oscillating');
