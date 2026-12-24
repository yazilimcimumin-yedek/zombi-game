import { WeaponId } from '../types';

/**
 * 100% procedural Web Audio API sound engine. Zero external .mp3 dependencies.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  private ambientGain: GainNode | null = null;
  private masterGain: GainNode | null = null;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      // Build shared white-noise buffer (1.5s)
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.startAmbientWind();
    } catch {
      // Web Audio unavailable in restricted headless context
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  private startAmbientWind(): void {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 185;
    filter.Q.value = 0.85;

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.055;

    src.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    src.start();
  }

  public playShoot(weaponId: WeaponId): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;

    // Noise burst (gunpowder crack)
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    // Low-end punch oscillator
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();

    let dur = 0.18;
    let bodyFreq = 140;
    let vol = 0.36;
    let filterFreq = 1900;

    if (weaponId === 'm9') {
      dur = 0.14; bodyFreq = 175; vol = 0.3; filterFreq = 2400;
    } else if (weaponId === 'mp5') {
      dur = 0.11; bodyFreq = 165; vol = 0.25; filterFreq = 2100;
    } else if (weaponId === 'm4a1') {
      dur = 0.18; bodyFreq = 135; vol = 0.36; filterFreq = 2200;
    } else if (weaponId === 'benelli') {
      dur = 0.36; bodyFreq = 92; vol = 0.56; filterFreq = 1150;
    } else if (weaponId === 'awp') {
      dur = 0.55; bodyFreq = 78; vol = 0.62; filterFreq = 1450;
    } else if (weaponId === 'mg4') {
      dur = 0.2; bodyFreq = 115; vol = 0.38; filterFreq = 1650;
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq * pitchJitter, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + dur);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.type = weaponId === 'awp' || weaponId === 'benelli' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(bodyFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + Math.min(0.18, dur));

    oscGain.gain.setValueAtTime(vol * 0.68, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.2, dur));

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);

    noise.start(now);
    noise.stop(now + dur);
    osc.start(now);
    osc.stop(now + dur);
  }

  public playHitmarker(headshot: boolean, kill: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = headshot ? 'sine' : 'triangle';
    if (headshot) {
      osc.frequency.setValueAtTime(kill ? 1980 : 1620, now);
      osc.frequency.exponentialRampToValueAtTime(kill ? 2520 : 1240, now + 0.085);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    } else {
      osc.frequency.setValueAtTime(kill ? 680 : 980, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.06);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    }
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playReload(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const click = (offset: number, freq: number) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(freq, now + offset);
      o.frequency.exponentialRampToValueAtTime(freq * 0.45, now + offset + 0.04);
      g.gain.setValueAtTime(0.09, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + offset);
      o.stop(now + offset + 0.05);
    };
    click(0.02, 520);
    click(0.38, 340);
    click(0.82, 780);
  }

  public playFootstep(sprinting: boolean): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = sprinting ? 480 : 320;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.09 : 0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playExplosion(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(720, now);
    f.frequency.exponentialRampToValueAtTime(95, now + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.75, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    src.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.98);

    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(98, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    bg.gain.setValueAtTime(0.6, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    boom.connect(bg);
    bg.connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.62);
  }

  public playHurt(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(145, now);
    o.frequency.exponentialRampToValueAtTime(52, now + 0.16);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.19);
  }

  public playShopBuy(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [587.3, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, now + idx * 0.08);
      g.gain.setValueAtTime(0.14, now + idx * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.18);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + idx * 0.08);
      o.stop(now + idx * 0.08 + 0.2);
    });
  }

  public playWaveHorn(clear: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = clear ? [220, 277.2, 329.6] : [130.8, 155.6];
    for (const freq of freqs) {
      const o = this.ctx.createOscillator();
      const f = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, now);
      f.type = 'lowpass';
      f.frequency.value = 540;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.12, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      o.connect(f);
      f.connect(g);
      g.connect(this.masterGain);
      o.start(now);
      o.stop(now + 1.5);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
