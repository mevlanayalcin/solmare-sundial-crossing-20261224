// All sound is synthesised with Web Audio, nothing is loaded: sea-wind ambience, the rover's engine pitch
// following its speed, footsteps, a chime for each Sun Shard and a chord for each sundial woken.

export class ProceduralAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.engineOsc = null;
    this.engineGain = null;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupAmbience();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setupAmbience() {
    if (!this.ctx) return;
    // Soft rover engine purr oscillator
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'triangle';
    this.engineOsc.frequency.value = 54;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    return this.enabled;
  }

  updateEngine(inVehicle, speed) {
    if (!this.ctx || !this.engineOsc || !this.engineGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (!inVehicle) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const freq = 52 + Math.min(130, Math.abs(speed) * 3.4);
    const vol = 0.025 + Math.min(0.055, Math.abs(speed) * 0.0018);
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.08);
    this.engineGain.gain.setTargetAtTime(vol, now, 0.1);
  }

  playFootstep() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.07);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playShardChime() {
    if (!this.ctx || !this.enabled) return;
    const notes = [587.33, 880, 1174.66];
    this.playArpeggio(notes, 0.07, 0.28, 0.06);
  }

  playSundialChord(stage) {
    if (!this.ctx || !this.enabled) return;
    const base = 261.63 * Math.pow(1.06, stage);
    const notes = [base, base * 1.25, base * 1.5, base * 2.0, base * 2.5];
    this.playArpeggio(notes, 0.09, 0.65, 0.08);
  }

  playArpeggio(freqs, step, dur, volume) {
    const now = this.ctx.currentTime;
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * step);
      gain.gain.setValueAtTime(0.001, now + idx * step);
      gain.gain.linearRampToValueAtTime(volume, now + idx * step + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * step + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * step);
      osc.stop(now + idx * step + dur + 0.05);
    });
  }
}
