// Engine, wind, tyres and impacts, all synthesised. Starts on the first click, as browsers require.
export class Sound {
  constructor() { this.on = true; this.g = 1; this.rpm = 0; this.sent = 0; this.reading = {}; }
  start() {
    if (this.c) { this.c.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C(); c.resume();
    this.master = c.createGain(); this.master.gain.value = this.on ? .5 : 0; const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination);
    this.eng = c.createGain(); this.eng.gain.value = 0; const sh = c.createWaveShaper(), k = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; k[i] = Math.tanh(x * 2.6); } sh.curve = k;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 500; this.lp.Q.value = 1.2; sh.connect(this.lp).connect(this.eng).connect(this.master);
    this.osc = [[.5, 'sawtooth', .34], [1, 'sawtooth', .3], [1.5, 'square', .1], [2.01, 'sawtooth', .16], [.25, 'triangle', .3]].map(([m, t, v]) => { const o = c.createOscillator(), g = c.createGain(); o.type = t; g.gain.value = v; o.connect(g).connect(sh); o.start(); return [o, m]; });
    const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    const loop = (type, f, q) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = n; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(this.master); s.start(); return { b, g }; };
    this.wind = loop('bandpass', 700, .5); this.skid = loop('bandpass', 1500, 5); this.rough = loop('lowpass', 160, 1);
  }
  mute(m) { this.on = !m; if (this.c) this.master.gain.setTargetAtTime(m ? 0 : .5, this.c.currentTime, .05); }
  drive(u, gas, slip, off, active) { // returns gear and rpm for the display too
    const top = [0, 17, 29, 42, 56, 71, 90], sp = Math.abs(u); if (sp > top[this.g] * .97 && this.g < 6) this.g++; else if (this.g > 1 && sp < top[this.g - 1] * .72) this.g--;
    const want = .16 + .84 * Math.min(1, sp / top[this.g]); this.rpm += (Math.max(want, gas * .3) - this.rpm) * .2;
    // Every change queues work for the sound thread: thirty a second are smooth
    if (this.c && this.c.currentTime - this.sent > .033) { const t = this.sent = this.c.currentTime, f = 42 + this.rpm * 150; for (const [o, m] of this.osc) o.frequency.setTargetAtTime(f * m, t, .03); const s = (g, v) => g.gain.setTargetAtTime(active ? v : 0, t, .06);
      this.lp.frequency.setTargetAtTime(260 + this.rpm * 1500 + gas * 1500, t, .05); s(this.eng, .13 + gas * .2); s(this.wind.g, Math.min(.35, (sp / 90) ** 2 * .4)); s(this.skid.g, slip * .22 * Math.min(1, sp / 15)); s(this.rough.g, off ? Math.min(.9, sp / 25) : .05); }
    this.reading.gear = u < -.5 ? 'R' : this.g; this.reading.rpm = this.rpm; return this.reading;
  }
  hit(v) { if (!this.c) return; const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(v * .9, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .35); s.connect(f).connect(g).connect(this.master); s.start(0, Math.random()); s.stop(c.currentTime + .4); }
  beep(hi) { if (!this.c) return; const c = this.c, o = c.createOscillator(), g = c.createGain(); o.frequency.value = hi ? 1046 : 523; g.gain.setValueAtTime(.25, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + (hi ? .7 : .25)); o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + .8); }
}
