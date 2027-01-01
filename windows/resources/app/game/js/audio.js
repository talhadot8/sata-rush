// Engine, wind, tyres and impacts, all synthesised. Starts on the first click, as browsers require.
export class Sound {
  constructor() { this.on = true; this.gear = 1; this.sent = 0; }
  start() {
    if (this.c) { this.c.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C(); c.resume();
    this.master = c.createGain(); this.master.gain.value = this.on ? .5 : 0; const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination);
    this.eng = c.createGain(); this.eng.gain.value = 0; const sh = c.createWaveShaper(), k = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; k[i] = Math.tanh(x * 2.6); } sh.curve = k;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 500; this.lp.Q.value = 1.2; sh.connect(this.lp).connect(this.eng).connect(this.master);
    this.osc = [[.5, 'sawtooth', .34], [1, 'sawtooth', .3], [1.5, 'square', .1], [2.01, 'sawtooth', .16], [.25, 'triangle', .3]].map(([m, t, v]) => { const o = c.createOscillator(), g = c.createGain(); o.type = t; g.gain.value = v; o.connect(g).connect(sh); o.start(); return [o, m]; });
    const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    const loop = (type, f, q) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = n; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.master); s.start(); return { b, g }; };
    this.wind = loop('bandpass', 700, .5); this.slide = loop('bandpass', 1050, 6); this.lock = loop('bandpass', 2150, 9); this.rough = loop('lowpass', 160, 1);
    // The gearbox closes this gain for a moment at every shift.
    this.gate = c.createGain(); this.lp.disconnect(); this.lp.connect(this.gate).connect(this.eng);
    this.ridges = c.createOscillator(); this.ridges.type = 'triangle'; this.kerb = c.createGain(); this.kerb.gain.value = 0; this.ridges.connect(this.kerb).connect(this.master); this.ridges.start();
  }
  mute(m) { this.on = !m; if (this.c) this.master.gain.setTargetAtTime(m ? 0 : .5, this.c.currentTime, .05); }
  // car is the player, or anything with the same speed and drivetrain.
  drive(car, active) {
    if (!this.c) return;

    const { rpm, gear, load } = car.drivetrain;
    if (gear !== this.gear) this.shift(gear);
    if (active && car.thump > 1.1) this.thud(car.thump);

    // Every change queues work for the sound thread: thirty a second are smooth
    const now = this.c.currentTime;
    if (now - this.sent < .033) return;

    this.sent = now;
    const set = (gain, value) => gain.gain.setTargetAtTime(active ? value : 0, now, .05);
    this.engine(rpm, load, set, now, active);
    this.tyres(car, set, now);
    set(this.wind.g, Math.min(.35, (Math.abs(car.u) / 90) ** 2 * .4));
  }
  // The note follows the crankshaft. Under load it is open and loud, on the overrun dark with a few pops.
  engine(rpm, load, set, now, active) {
    const revs = rpm / 8550, pull = Math.max(0, load), note = rpm / 60 * 1.9;
    for (const [oscillator, multiple] of this.osc) oscillator.frequency.setTargetAtTime(note * multiple, now, .02);
    this.lp.frequency.setTargetAtTime(240 + revs * 1300 + pull * (700 + revs * 1500), now, .04);
    set(this.eng, .09 + revs * .06 + pull * .2);
    if (active && load < -.05 && revs > .45 && Math.random() < .16) this.burst({ type: 'bandpass', frequency: 420, volume: .1 + Math.random() * .16, length: .05 });
  }
  // A sliding tyre howls, a locked one screeches higher and one that brakes hard does so softly. Kerbs drum at the speed of their ridges.
  tyres(car, set, now) {
    const { slip = 0, lockup = 0, kerb = 0, off = false, brake = 0 } = car, speed = Math.abs(car.u);
    this.slide.b.frequency.setTargetAtTime(880 + 320 * slip + speed * 2, now, .08);
    set(this.slide.g, Math.max(0, slip - lockup) * .3);
    set(this.lock.g, Math.max(lockup, .35 * brake * Math.min(1, speed / 15)) * .3);
    set(this.rough.g, off ? Math.min(.9, speed / 25) : .05);
    this.ridges.frequency.setTargetAtTime(Math.max(8, speed / 1.1), now, .03);
    set(this.kerb, kerb * Math.min(.4, speed / 60));
  }
  shift(gear) {
    const up = gear > this.gear, now = this.c.currentTime, gate = this.gate.gain;
    this.gear = gear;
    gate.cancelScheduledValues(now);
    gate.setValueAtTime(gate.value, now);
    gate.linearRampToValueAtTime(up ? .12 : .4, now + .015);
    gate.setValueAtTime(up ? .12 : .4, now + .07);
    gate.linearRampToValueAtTime(1, now + .12);
    if (up && this.sent) this.burst({ type: 'bandpass', frequency: 300, volume: .2, length: .07 });
  }
  // The suspension takes a hit.
  thud(speed) {
    const now = this.c.currentTime;
    if (now - (this.thudded ?? -1) < .14) return;

    this.thudded = now;
    this.burst({ type: 'lowpass', frequency: 110, volume: Math.min(.9, speed * .28), length: .16 });
  }
  burst({ type, frequency, volume, length }) {
    const c = this.c, source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    source.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, c.currentTime + length);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(0, Math.random());
    source.stop(c.currentTime + length + .02);
  }
  hit(v) { if (this.c) this.burst({ type: 'lowpass', frequency: 900, volume: v * .9, length: .35 }); }
  beep(hi) { if (!this.c) return; const c = this.c, o = c.createOscillator(), g = c.createGain(); o.frequency.value = hi ? 1046 : 523; g.gain.setValueAtTime(.25, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + (hi ? .7 : .25)); o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + .8); }
}
