// Procedural Web Audio sound effects (zero external assets required)
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.musicStep = 0;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopMusic();
    } else {
      this.startMusic();
    }
    return this.muted;
  }

  startMusic() {
    if (this.muted || this.musicTimer) return;
    // Atmospheric dark-fantasy minor arpeggio loop (zero external files)
    const bassNotes = [110, 110, 98, 98, 87.31, 87.31, 82.41, 82.41];
    const leadNotes = [220, 261.63, 329.63, 293.66, 220, 246.94, 293.66, 261.63];
    this.musicTimer = setInterval(() => {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const idx = this.musicStep % bassNotes.length;
      this.playTone({ freq: bassNotes[idx], type: "triangle", duration: 0.42, gain: 0.032 });
      this.playTone({ freq: leadNotes[idx], type: "sine", duration: 0.34, gain: 0.022, delay: 0.12 });
      this.musicStep += 1;
    }, 460);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playTone({ freq = 440, endFreq = null, type = "sine", duration = 0.1, gain = 0.12, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    vol.gain.setValueAtTime(gain, now);
    vol.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(vol);
    vol.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  slash() {
    this.playTone({ freq: 520, endFreq: 140, type: "triangle", duration: 0.09, gain: 0.14 });
  }

  shot() {
    this.playTone({ freq: 760, endFreq: 260, type: "square", duration: 0.08, gain: 0.07 });
  }

  dash() {
    this.playTone({ freq: 240, endFreq: 680, type: "sine", duration: 0.09, gain: 0.1 });
  }

  jump() {
    this.playTone({ freq: 220, endFreq: 420, type: "sine", duration: 0.08, gain: 0.08 });
  }

  hitBoss() {
    this.playTone({ freq: 180, endFreq: 75, type: "sawtooth", duration: 0.08, gain: 0.11 });
  }

  hitPlayer() {
    this.playTone({ freq: 130, endFreq: 45, type: "sawtooth", duration: 0.22, gain: 0.18 });
  }

  telegraph() {
    this.playTone({ freq: 620, endFreq: 880, type: "sine", duration: 0.12, gain: 0.08 });
  }

  slam() {
    this.playTone({ freq: 110, endFreq: 32, type: "triangle", duration: 0.28, gain: 0.22 });
  }

  laser() {
    this.playTone({ freq: 340, endFreq: 190, type: "sawtooth", duration: 0.35, gain: 0.12 });
  }

  phaseShift() {
    this.playTone({ freq: 220, endFreq: 550, type: "sawtooth", duration: 0.25, gain: 0.14 });
    this.playTone({ freq: 330, endFreq: 880, type: "triangle", duration: 0.3, gain: 0.12, delay: 0.08 });
  }

  victory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((note, idx) => {
      this.playTone({ freq: note, type: "triangle", duration: 0.22, gain: 0.12, delay: idx * 0.09 });
    });
  }

  defeat() {
    [320, 260, 190, 120].forEach((note, idx) => {
      this.playTone({ freq: note, type: "sawtooth", duration: 0.2, gain: 0.1, delay: idx * 0.1 });
    });
  }
}
