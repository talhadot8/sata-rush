// Automatic graphics quality: keeps the game at the speed of the display. The picture's size gives way first, its detail
// second, and both come back slowly. A step that proved too heavy is left alone for longer each time.
export const SHARPEST = 1.5; // picture pixels per page pixel at the best step: above this the enlargement hides the difference
// Best first. scale: size of the picture relative to the sharpest this display needs
export const STEPS = [[0, 1], [0, .88], [0, .77], [1, .77], [1, .7], [2, .7], [2, .63], [3, .63], [3, .56], [4, .5], [5, .42]].map(([detail, scale]) => ({ detail, scale }));
const FASTEST = 1000 / 144; // a quicker display is not worth a plainer picture
const SLOWEST_DISPLAY = 21; // ms, just under 50 Hz
const WINDOW = 1000, HITCH = 300, PAUSE = 5000; // ms
const FIRST_WAIT = 8000, LONGEST_WAIT = 600000, TRIAL = 10000;

const at = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

// Time between two frames of this display, from a few empty ones while the game loads
export function measureRefresh(frames = 24) {
  return new Promise(done => {
    const gaps = [];
    let last = 0;
    const tick = now => {
      if (last) gaps.push(now - last);
      last = now;
      if (gaps.length < frames) requestAnimationFrame(tick);
      else done(at(gaps.sort((a, b) => a - b), .25));
    };
    requestAnimationFrame(tick);
  });
}

export class Pacer {
  constructor({ step = 0, refresh = 1000 / 60, onStep }) {
    Object.assign(this, { step: Math.min(STEPS.length - 1, Math.max(0, step | 0)), refresh, onStep });
    this.wait = FIRST_WAIT; // calm time before the next better step is tried
    this.sinceRaise = Infinity;
    this.settle();
  }

  // Forget what was measured: call after anything that has nothing to do with the steady speed of the game
  settle() {
    this.gaps = [];
    this.elapsed = this.calm = this.strikes = this.hitches = 0;
  }

  get target() { return Math.max(this.refresh, FASTEST); }

  // One frame took `ms`. Menus may only step down: they are lighter than a race.
  frame(ms, mayRaise = true) {
    if (ms > PAUSE) return this.settle();
    if (ms > HITCH) {
      if (++this.hitches > 2) this.lower(4);
      return;
    }

    this.hitches = 0;
    this.gaps.push(ms);
    this.elapsed += ms;
    this.sinceRaise += ms;
    if (this.elapsed >= WINDOW && this.gaps.length >= 12) this.judge(mayRaise);
  }

  judge(mayRaise) {
    const gaps = this.gaps.sort((a, b) => a - b), average = this.elapsed / gaps.length, elapsed = this.elapsed;
    this.gaps = [];
    this.elapsed = 0;
    if (at(gaps, .2) < this.refresh * .85) this.refresh = at(gaps, .2);

    const over = average / this.target - 1;
    if (over < .1) return this.rest(elapsed, over, mayRaise);

    this.calm = 0;
    if (this.step === STEPS.length - 1) return this.adoptDisplay(gaps, average);
    if (this.sinceRaise < TRIAL) return this.undoRaise();
    if (over > .5) return this.lower(over > 1 ? 4 : 2);
    if (++this.strikes > 1) this.lower(1);
  }

  rest(elapsed, over, mayRaise) {
    this.strikes = 0;
    if (over > .04) return; // on time, but with nothing to spare

    this.calm += elapsed;
    if (this.sinceRaise !== Infinity && this.sinceRaise > TRIAL) this.trust();
    if (mayRaise && this.step > 0 && this.calm >= this.wait) this.raise();
  }

  // The last better step held: the next one may be tried sooner
  trust() {
    this.sinceRaise = Infinity;
    this.wait = Math.max(FIRST_WAIT, this.wait / 3);
  }

  // Another track is another amount of work
  newTrack() {
    this.settle();
    this.sinceRaise = Infinity;
    this.wait = FIRST_WAIT;
  }

  // Even the plainest picture is late, yet perfectly regular: the window moved to a slower display
  adoptDisplay(gaps, average) {
    if (average > SLOWEST_DISPLAY || at(gaps, .9) - at(gaps, .1) > average * .15) return;

    this.refresh = average;
    this.wait = FIRST_WAIT;
  }

  raise() {
    this.sinceRaise = 0;
    this.change(this.step - 1);
  }

  undoRaise() {
    this.wait = Math.min(LONGEST_WAIT, this.wait * 3);
    this.lower(1);
  }

  lower(count) {
    this.sinceRaise = Infinity;
    this.change(Math.min(STEPS.length - 1, this.step + count));
  }

  change(step) {
    this.settle();
    if (step === this.step) return;

    this.step = step;
    this.onStep(step);
  }
}
