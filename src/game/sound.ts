class SgsSoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFreq?: number,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(duration: number, volume: number, highpass = 800, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.35));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(highpass, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  playCardFlick() {
    this.playNoise(0.08, 0.14, 1400);
    this.playTone(340 + Math.random() * 40, 0.08, 'triangle', 0.08, 170);
  }

  playSlash() {
    // Classic SGS war drum + blade whoosh
    this.playNoise(0.18, 0.24, 1800);
    this.playTone(150, 0.22, 'sawtooth', 0.14, 48);
    this.playTone(110, 0.28, 'sine', 0.22, 42);
  }

  playDamage() {
    this.playTone(115, 0.26, 'sine', 0.28, 36);
    this.playNoise(0.14, 0.2, 400);
    this.playTone(210, 0.16, 'sawtooth', 0.1, 70, 0.03);
  }

  playBlock() {
    // Jade/bronze clang
    this.playTone(680, 0.22, 'triangle', 0.14, 520);
    this.playTone(1040, 0.3, 'sine', 0.1, 880, 0.02);
  }

  playHeal() {
    // Chinese pentatonic guzheng chime (C5-D5-E5-G5)
    const notes = [523.25, 587.33, 659.25, 783.99];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.35, 'triangle', 0.09, n * 0.995, idx * 0.055);
    });
  }

  playSkill() {
    // Deep bronze gong + rising fifth
    this.playTone(130.8, 0.55, 'sine', 0.22, 98);
    this.playTone(392, 0.42, 'triangle', 0.12, 587.3, 0.04);
    this.playNoise(0.16, 0.12, 1200, 0.02);
  }

  playLegend() {
    // Imperial war drum + resonant bell chord
    this.playTone(98, 0.65, 'sine', 0.3, 46);
    this.playTone(293.66, 0.85, 'triangle', 0.14, 290, 0.05);
    this.playTone(440, 0.85, 'sine', 0.12, 436, 0.1);
    this.playTone(587.33, 0.9, 'triangle', 0.12, 582, 0.16);
  }

  playVictory() {
    const notes = [392, 440, 523.25, 659.25, 783.99];
    notes.forEach((n, i) => {
      this.playTone(n, 0.48, 'triangle', 0.13, n, i * 0.09);
    });
  }

  playDefeat() {
    const notes = [329.63, 293.66, 220, 146.83];
    notes.forEach((n, i) => {
      this.playTone(n, 0.55, 'sine', 0.16, n * 0.96, i * 0.13);
    });
  }
}

export const soundEngine = new SgsSoundEngine();
