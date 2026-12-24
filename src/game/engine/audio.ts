import { PickupKind, RobotKind, WeaponId } from '../types';

/**
 * 100% procedural Web Audio API sound engine. Zero external .mp3 dependencies.
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  private ambientGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private pulseTimer: number | null = null;
  private waveActive = false;
  private pulseStep = 0;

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
    this.startTensionPulse();
  }

  public setWaveActive(active: boolean): void {
    this.waveActive = active;
  }

  private startTensionPulse(): void {
    if (this.pulseTimer !== null) return;
    const scale = [55, 55, 65.4, 55, 51.9, 55, 61.7, 49];
    const step = () => {
      if (!this.ctx || this.ctx.state !== 'running') {
        this.pulseTimer = window.setTimeout(step, 800);
        return;
      }
      if (!this.muted && this.masterGain) {
        const now = this.ctx.currentTime;
        const freq = scale[this.pulseStep % scale.length];
        this.pulseStep++;
        const o = this.ctx.createOscillator();
        const f = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(freq, now);
        f.type = 'lowpass';
        f.frequency.setValueAtTime(this.waveActive ? 220 : 120, now);
        const peak = this.waveActive ? 0.048 : 0.022;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + (this.waveActive ? 0.42 : 0.65));
        o.connect(f);
        f.connect(g);
        g.connect(this.masterGain);
        o.start(now);
        o.stop(now + 0.7);
      }
      this.pulseTimer = window.setTimeout(step, this.waveActive ? 480 : 920);
    };
    this.pulseTimer = window.setTimeout(step, 600);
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
    } else if (weaponId === 'ak47') {
      dur = 0.22; bodyFreq = 112; vol = 0.44; filterFreq = 1700;
    } else if (weaponId === 'vector') {
      dur = 0.09; bodyFreq = 210; vol = 0.24; filterFreq = 2800;
    } else if (weaponId === 'benelli') {
      dur = 0.36; bodyFreq = 92; vol = 0.56; filterFreq = 1150;
    } else if (weaponId === 'awp') {
      dur = 0.55; bodyFreq = 78; vol = 0.62; filterFreq = 1450;
    } else if (weaponId === 'mg4') {
      dur = 0.2; bodyFreq = 115; vol = 0.38; filterFreq = 1650;
    } else if (weaponId === 'mgl') {
      dur = 0.32; bodyFreq = 72; vol = 0.52; filterFreq = 860;
    } else if (weaponId === 'plasma') {
      // Sci-fi plasma pulse chirp
      const pOsc = this.ctx.createOscillator();
      const pG = this.ctx.createGain();
      pOsc.type = 'sawtooth';
      pOsc.frequency.setValueAtTime(920 * pitchJitter, now);
      pOsc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
      pG.gain.setValueAtTime(0.28, now);
      pG.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      pOsc.connect(pG);
      pG.connect(this.masterGain);
      pOsc.start(now);
      pOsc.stop(now + 0.19);
      return;
    } else if (weaponId === 'railgun') {
      // Electromagnetic hyper-rail snap + deep charge boom
      const rOsc = this.ctx.createOscillator();
      const rG = this.ctx.createGain();
      rOsc.type = 'square';
      rOsc.frequency.setValueAtTime(1850, now);
      rOsc.frequency.exponentialRampToValueAtTime(52, now + 0.42);
      rG.gain.setValueAtTime(0.32, now);
      rG.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      rOsc.connect(rG);
      rG.connect(this.masterGain);
      rOsc.start(now);
      rOsc.stop(now + 0.48);
      dur = 0.42; bodyFreq = 64; vol = 0.55; filterFreq = 3200;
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

  public playZombieGroan(distance: number): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const vol = Math.max(0.02, Math.min(0.18, 0.22 / Math.max(2, distance * 0.45)));
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    const base = 78 + Math.random() * 28;
    o.frequency.setValueAtTime(base, now);
    o.frequency.exponentialRampToValueAtTime(base * 0.62, now + 0.58);
    f.type = 'bandpass';
    f.frequency.setValueAtTime(340, now);
    f.Q.value = 3.2;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    o.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.65);
  }

  public playBossSiren(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      const t = now + i * 0.65;
      o.frequency.setValueAtTime(190, t);
      o.frequency.linearRampToValueAtTime(420, t + 0.3);
      o.frequency.linearRampToValueAtTime(160, t + 0.6);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(t);
      o.stop(t + 0.64);
    }
  }

  public playEraUpgrade(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [392, 493.8, 587.3, 784].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      const t = now + idx * 0.1;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(t);
      o.stop(t + 0.58);
    });
  }

  public playPickup(kind: PickupKind): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = kind === 'cash' ? [880, 1175] : kind === 'medkit' ? [523, 784] : [440, 660];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, now + idx * 0.06);
      g.gain.setValueAtTime(0.11, now + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.16);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + idx * 0.06);
      o.stop(now + idx * 0.06 + 0.18);
    });
  }

  public playRobotShot(kind: RobotKind): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = kind === 'mech' ? 'square' : 'sine';
    o.frequency.setValueAtTime(kind === 'mech' ? 280 : 1200, now);
    o.frequency.exponentialRampToValueAtTime(kind === 'mech' ? 68 : 340, now + (kind === 'mech' ? 0.14 : 0.08));
    g.gain.setValueAtTime(kind === 'mech' ? 0.12 : 0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'mech' ? 0.16 : 0.09));
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.18);
  }

  public playMinePlace(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(640, now);
    o.frequency.exponentialRampToValueAtTime(980, now + 0.07);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.13);
  }

  public playAirstrikeIncoming(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(980, now);
    o.frequency.exponentialRampToValueAtTime(140, now + 1.1);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.85);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 1.18);
  }

  public dispose(): void {
    if (this.pulseTimer !== null) {
      window.clearTimeout(this.pulseTimer);
      this.pulseTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
