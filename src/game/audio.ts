class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private ambientGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private volume = 0.45;
  private initialized = false;

  unlock() {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;
      this.masterGain.connect(this.ctx.destination);

      // Gentle ambient city wind + distant traffic bed
      const bufferSize = this.ctx.sampleRate * 3;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 1.8;
      }

      const source = this.ctx.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.08;

      source.connect(filter);
      filter.connect(this.ambientGain);
      this.ambientGain.connect(this.masterGain);
      source.start();

      this.initialized = true;
    } catch {
      // audio unavailable
    }
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? this.volume : 0, this.ctx.currentTime, 0.08);
    }
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && this.enabled) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
    }
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.14,
  ) {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') void this.ctx.resume();

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.unlock();
    this.playTone(540, 420, 0.06, 'triangle', 0.08);
  }

  playPlace(isRoad = false) {
    this.unlock();
    if (isRoad) {
      this.playTone(160, 85, 0.11, 'triangle', 0.14);
    } else {
      this.playTone(130, 58, 0.2, 'sine', 0.22);
      setTimeout(() => this.playTone(392, 523, 0.16, 'triangle', 0.09), 50);
    }
  }

  playUpgrade() {
    this.unlock();
    this.playTone(392, 392, 0.16, 'triangle', 0.11);
    setTimeout(() => this.playTone(523.25, 523.25, 0.18, 'triangle', 0.11), 85);
    setTimeout(() => this.playTone(659.25, 784, 0.28, 'sine', 0.12), 170);
  }

  playMilestone() {
    this.unlock();
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, n, 0.34, 'triangle', 0.12), i * 110);
    });
  }

  playDemolish() {
    this.unlock();
    this.playTone(120, 38, 0.28, 'sawtooth', 0.12);
  }

  playCoin() {
    this.unlock();
    this.playTone(880, 1175, 0.12, 'sine', 0.08);
  }

  playError() {
    this.unlock();
    this.playTone(180, 130, 0.14, 'square', 0.06);
  }
}

export const soundEngine = new ProceduralAudio();
