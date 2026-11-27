import type { MusicTrackId, PlayerSettings, SoundEffectId } from '../game/types';

interface TrackPattern {
  bpm: number;
  wave: OscillatorType;
  bassWave: OscillatorType;
  notes: number[]; // MIDI note numbers
  bass: number[];
}

const TRACKS: Record<MusicTrackId, TrackPattern> = {
  menu: {
    bpm: 108,
    wave: 'triangle',
    bassWave: 'sine',
    notes: [60, 64, 67, 72, 71, 67, 64, 62, 60, 64, 69, 72, 67, 64, 62, 67],
    bass: [48, 48, 43, 43, 45, 45, 41, 43],
  },
  classic: {
    bpm: 124,
    wave: 'triangle',
    bassWave: 'triangle',
    notes: [64, 67, 71, 72, 76, 72, 71, 67, 65, 69, 72, 74, 72, 69, 67, 64],
    bass: [48, 48, 45, 45, 41, 41, 43, 43],
  },
  competitive: {
    bpm: 138,
    wave: 'sawtooth',
    bassWave: 'square',
    notes: [62, 65, 69, 74, 72, 69, 67, 65, 62, 69, 72, 74, 77, 74, 72, 69],
    bass: [38, 38, 41, 41, 43, 43, 45, 41],
  },
  relaxed: {
    bpm: 88,
    wave: 'sine',
    bassWave: 'sine',
    notes: [60, 64, 67, 71, 69, 67, 64, 60, 62, 65, 69, 72, 67, 64, 60, 59],
    bass: [48, 48, 45, 45, 41, 41, 43, 43],
  },
  ranked: {
    bpm: 144,
    wave: 'square',
    bassWave: 'sawtooth',
    notes: [60, 63, 67, 70, 72, 70, 67, 63, 58, 62, 65, 70, 67, 65, 62, 60],
    bass: [36, 36, 39, 39, 43, 43, 41, 39],
  },
  victory: {
    bpm: 132,
    wave: 'triangle',
    bassWave: 'sine',
    notes: [60, 64, 67, 72, 76, 72, 76, 79],
    bass: [48, 52, 55, 60],
  },
  defeat: {
    bpm: 78,
    wave: 'sine',
    bassWave: 'sine',
    notes: [64, 62, 60, 57, 55, 53, 52, 48],
    bass: [45, 43, 41, 40],
  },
  results: {
    bpm: 102,
    wave: 'triangle',
    bassWave: 'sine',
    notes: [62, 66, 69, 74, 71, 69, 66, 62],
    bass: [50, 47, 45, 43],
  },
  shop: {
    bpm: 112,
    wave: 'triangle',
    bassWave: 'sine',
    notes: [65, 69, 72, 76, 74, 72, 69, 67, 65, 69, 72, 77, 76, 72, 69, 65],
    bass: [41, 45, 43, 48],
  },
  special_event: {
    bpm: 130,
    wave: 'triangle',
    bassWave: 'triangle',
    notes: [67, 71, 74, 79, 76, 74, 71, 69, 67, 71, 76, 79, 81, 79, 76, 74],
    bass: [43, 43, 48, 48, 45, 45, 50, 50],
  },
  seasonal_event: {
    bpm: 118,
    wave: 'sine',
    bassWave: 'triangle',
    notes: [64, 68, 71, 76, 74, 71, 69, 64, 66, 69, 73, 76, 74, 71, 68, 64],
    bass: [40, 40, 45, 45, 42, 42, 47, 47],
  },
  boss: {
    bpm: 150,
    wave: 'sawtooth',
    bassWave: 'sawtooth',
    notes: [57, 60, 64, 63, 60, 57, 56, 57, 60, 64, 67, 65, 64, 60, 59, 57],
    bass: [33, 33, 36, 36, 38, 38, 35, 33],
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private currentTrack: MusicTrackId | null = null;
  private stepIndex = 0;
  private musicTimer: number | null = null;
  private isFocused = true;

  private settings: Pick<
    PlayerSettings,
    'masterVolume' | 'musicVolume' | 'sfxVolume' | 'muted' | 'musicEnabled'
  > = {
    masterVolume: 0.75,
    musicVolume: 0.45,
    sfxVolume: 0.75,
    muted: false,
    musicEnabled: true,
  };

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.isFocused = !document.hidden;
        this.applyVolumes();
      });
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public updateSettings(
    next: Partial<
      Pick<PlayerSettings, 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'muted' | 'musicEnabled'>
    >,
  ): void {
    this.settings = { ...this.settings, ...next };
    this.applyVolumes();
    if (!this.settings.musicEnabled || this.settings.muted) {
      this.stopMusicLoop();
    } else if (this.currentTrack && this.musicTimer === null) {
      this.startMusicLoop(this.currentTrack);
    }
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const master = this.settings.muted || !this.isFocused ? 0 : this.settings.masterVolume;
    const music = this.settings.musicEnabled ? this.settings.musicVolume : 0;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.musicGain.gain.setTargetAtTime(music * 0.25, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume * 0.45, now, 0.03);
  }

  public setMusicTrack(track: MusicTrackId): void {
    if (this.currentTrack === track && this.musicTimer !== null) return;
    this.currentTrack = track;
    this.stepIndex = 0;
    this.stopMusicLoop();
    if (this.settings.musicEnabled && !this.settings.muted) {
      this.startMusicLoop(track);
    }
  }

  public stopMusic(): void {
    this.currentTrack = null;
    this.stopMusicLoop();
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private startMusicLoop(trackId: MusicTrackId): void {
    if (typeof window === 'undefined') return;
    const pattern = TRACKS[trackId];
    const intervalMs = Math.round((60 / pattern.bpm / 2) * 1000);
    this.musicTimer = window.setInterval(() => {
      if (!this.isFocused || this.settings.muted || !this.settings.musicEnabled) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running' || !this.musicGain) return;

      const noteMidi = pattern.notes[this.stepIndex % pattern.notes.length];
      const bassMidi = pattern.bass[Math.floor(this.stepIndex / 2) % pattern.bass.length];
      const now = ctx.currentTime;

      this.scheduleTone(ctx, this.musicGain, midiToFreq(noteMidi), pattern.wave, now, intervalMs / 1000 * 0.8, 0.22);
      if (this.stepIndex % 2 === 0) {
        this.scheduleTone(ctx, this.musicGain, midiToFreq(bassMidi), pattern.bassWave, now, intervalMs / 1000 * 1.4, 0.28);
      }
      this.stepIndex++;
    }, intervalMs);
  }

  private scheduleTone(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    wave: OscillatorType,
    startTime: number,
    duration: number,
    peakGain: number,
    endFreq?: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  public playSfx(sfx: SoundEffectId, intensity = 1): void {
    if (this.settings.muted || !this.isFocused) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const dest = this.sfxGain;
    const jitter = 0.94 + Math.random() * 0.12;

    switch (sfx) {
      case 'button_tap':
        this.scheduleTone(ctx, dest, 560 * jitter, 'sine', now, 0.055, 0.25, 740);
        break;
      case 'menu_nav':
        this.scheduleTone(ctx, dest, 420 * jitter, 'triangle', now, 0.06, 0.2, 520);
        break;
      case 'skin_select':
        this.scheduleTone(ctx, dest, 520, 'triangle', now, 0.07, 0.25, 680);
        this.scheduleTone(ctx, dest, 780, 'sine', now + 0.04, 0.08, 0.2);
        break;
      case 'purchase_confirm':
        this.scheduleTone(ctx, dest, 523, 'triangle', now, 0.09, 0.3);
        this.scheduleTone(ctx, dest, 659, 'triangle', now + 0.07, 0.09, 0.3);
        this.scheduleTone(ctx, dest, 784, 'triangle', now + 0.14, 0.18, 0.35);
        break;
      case 'move_tick':
        this.scheduleTone(ctx, dest, 180 * jitter, 'sine', now, 0.03, 0.06);
        break;
      case 'trail_start':
        this.scheduleTone(ctx, dest, 330 * jitter, 'triangle', now, 0.09, 0.2, 480);
        break;
      case 'capture_small':
        this.scheduleTone(ctx, dest, 480 * jitter, 'triangle', now, 0.11, 0.3, 660);
        this.scheduleTone(ctx, dest, 720 * jitter, 'sine', now + 0.05, 0.12, 0.22);
        break;
      case 'capture_big': {
        const base = 440 + Math.min(200, intensity * 80);
        this.scheduleTone(ctx, dest, base, 'triangle', now, 0.12, 0.36);
        this.scheduleTone(ctx, dest, base * 1.25, 'triangle', now + 0.06, 0.14, 0.36);
        this.scheduleTone(ctx, dest, base * 1.5, 'sine', now + 0.12, 0.22, 0.34);
        break;
      }
      case 'collision':
        this.scheduleTone(ctx, dest, 190, 'sawtooth', now, 0.24, 0.45, 55);
        break;
      case 'elimination':
        this.scheduleTone(ctx, dest, 280, 'square', now, 0.1, 0.35, 620);
        this.scheduleTone(ctx, dest, 740, 'triangle', now + 0.06, 0.16, 0.35, 920);
        break;
      case 'respawn':
        this.scheduleTone(ctx, dest, 340, 'sine', now, 0.18, 0.3, 680);
        break;
      case 'countdown':
        this.scheduleTone(ctx, dest, 587, 'triangle', now, 0.1, 0.3);
        break;
      case 'match_start':
        this.scheduleTone(ctx, dest, 440, 'triangle', now, 0.09, 0.32);
        this.scheduleTone(ctx, dest, 660, 'triangle', now + 0.08, 0.09, 0.32);
        this.scheduleTone(ctx, dest, 880, 'triangle', now + 0.16, 0.22, 0.38);
        break;
      case 'match_end':
        this.scheduleTone(ctx, dest, 660, 'triangle', now, 0.18, 0.3, 440);
        break;
      case 'victory':
        [523, 659, 784, 1046].forEach((f, idx) => {
          this.scheduleTone(ctx, dest, f, 'triangle', now + idx * 0.09, 0.24, 0.34);
        });
        break;
      case 'defeat':
        [392, 349, 311, 261].forEach((f, idx) => {
          this.scheduleTone(ctx, dest, f, 'sawtooth', now + idx * 0.11, 0.22, 0.24);
        });
        break;
      case 'powerup_activate':
        this.scheduleTone(ctx, dest, 520, 'sine', now, 0.16, 0.35, 1040);
        break;
      case 'powerup_expire':
        this.scheduleTone(ctx, dest, 600, 'sine', now, 0.14, 0.22, 300);
        break;
      case 'reward_collect':
        this.scheduleTone(ctx, dest, 680, 'sine', now, 0.09, 0.32);
        this.scheduleTone(ctx, dest, 960, 'sine', now + 0.07, 0.16, 0.32);
        break;
      case 'level_up':
      case 'achievement_unlock':
        [523, 659, 784, 988, 1046].forEach((f, idx) => {
          this.scheduleTone(ctx, dest, f, 'triangle', now + idx * 0.07, 0.22, 0.32);
        });
        break;
      case 'error':
        this.scheduleTone(ctx, dest, 220, 'sawtooth', now, 0.12, 0.26, 160);
        break;
      case 'net_connect':
        this.scheduleTone(ctx, dest, 520, 'sine', now, 0.08, 0.24, 780);
        break;
      case 'net_disconnect':
        this.scheduleTone(ctx, dest, 440, 'sine', now, 0.12, 0.24, 240);
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
