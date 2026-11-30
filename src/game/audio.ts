import { VehicleType, WeaponId } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  public muted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const length = this.ctx.sampleRate * 1.0;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  public playWeapon(weapon: WeaponId, distanceScale = 1): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.05, Math.min(1, distanceScale));

    if (weapon === 'fists') {
      // Snappy whoosh
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(160, now + 0.11);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.13);
      return;
    }

    // Gunshot noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const gain = this.ctx.createGain();

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();

    if (weapon === 'pistol') {
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.14);
      gain.gain.setValueAtTime(0.32 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.08);
      oscGain.gain.setValueAtTime(0.24 * vol, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    } else if (weapon === 'smg') {
      filter.frequency.setValueAtTime(2600, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.09);
      gain.gain.setValueAtTime(0.24 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.06);
      oscGain.gain.setValueAtTime(0.18 * vol, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    } else if (weapon === 'shotgun') {
      // Shotgun boom
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(160, now + 0.28);
      gain.gain.setValueAtTime(0.45 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
      oscGain.gain.setValueAtTime(0.35 * vol, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    } else {
      // High-velocity bolt-action sniper crack + deep resonant tail
      filter.frequency.setValueAtTime(3600, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.38);
      gain.gain.setValueAtTime(0.5 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);
      oscGain.gain.setValueAtTime(0.36 * vol, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    }

    src.connect(filter).connect(gain).connect(this.ctx.destination);
    osc.connect(oscGain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.42);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playCrash(intensity = 0.7): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.1, Math.min(1, intensity));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.26);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.36 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.3);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);
    og.gain.setValueAtTime(0.3 * vol, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(og).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playExplosion(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 0.85);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.95);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(20, now + 0.55);
    og.gain.setValueAtTime(0.45, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(og).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playImpact(isMelee: boolean): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isMelee ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isMelee ? 150 : 680, now);
    osc.frequency.exponentialRampToValueAtTime(isMelee ? 42 : 240, now + 0.09);
    gain.gain.setValueAtTime(isMelee ? 0.28 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playReload(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.18].forEach((offset, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 0 ? 520 : 780, now + offset);
      gain.gain.setValueAtTime(0.06, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.05);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.06);
    });
  }

  public playBikeBell(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [1680, 2520].forEach((freq) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  public playCheckpoint(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [660, 990].forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.16, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

  public playMissionComplete(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.095;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.17, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.44);
    });
  }

  public updateVehicleEngine(vehicleType: VehicleType | null, speedAbs: number, throttle: number): void {
    if (!this.ctx) return;
    if (!vehicleType || this.muted || vehicleType === 'bicycle') {
      if (this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }

    if (!this.engineOsc || !this.engineGain || !this.engineFilter || !this.engineSubOsc) {
      this.engineOsc = this.ctx.createOscillator();
      this.engineSubOsc = this.ctx.createOscillator();
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineGain = this.ctx.createGain();

      this.engineOsc.type = 'sawtooth';
      this.engineSubOsc.type = 'triangle';
      this.engineFilter.type = 'lowpass';
      this.engineGain.gain.value = 0;

      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);

      this.engineOsc.start();
      this.engineSubOsc.start();
    }

    const now = this.ctx.currentTime;
    let baseFreq = 58;
    let subFreq = 29;
    let cutoff = 280;
    let targetGain = 0.065;

    if (vehicleType === 'motorcycle') {
      baseFreq = 75 + speedAbs * 3.8 + Math.abs(throttle) * 28;
      subFreq = baseFreq * 0.5;
      cutoff = 420 + speedAbs * 14;
      targetGain = 0.075;
    } else if (vehicleType === 'car') {
      baseFreq = 50 + speedAbs * 2.5 + Math.abs(throttle) * 18;
      subFreq = baseFreq * 0.5;
      cutoff = 290 + speedAbs * 9;
      targetGain = 0.065;
    } else if (vehicleType === 'plane') {
      baseFreq = 68 + Math.max(0, throttle) * 85 + speedAbs * 1.1;
      subFreq = baseFreq * 0.5;
      cutoff = 480 + Math.max(0, throttle) * 420;
      targetGain = 0.085;
    } else if (vehicleType === 'helicopter') {
      // Choppy turbine + low blade beat
      baseFreq = 86 + Math.max(0, throttle) * 26 + speedAbs * 0.6;
      subFreq = 16 + Math.max(0, throttle) * 6;
      cutoff = 360 + Math.max(0, throttle) * 180;
      targetGain = 0.09;
    }

    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.07);
    this.engineSubOsc.frequency.setTargetAtTime(subFreq, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.1);
  }

  public dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSubOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore cleanup errors
    }
    this.ctx = null;
  }
}
