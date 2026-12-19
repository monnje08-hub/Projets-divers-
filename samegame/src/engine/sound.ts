/**
 * Minimalist & Cyberpunk synthesized audio using the Web Audio API.
 * - Modern themes (Clair / Sombre): soft damped mechanical key clicks.
 * - Retro Psion mode: authentic 1999 EPOC32 piezoelectric speaker micro-beeps.
 * - Futuriste 3D mode: plasma explosion booms, electric lightning arcs, and
 *   unbounded ascending pentatonic synth chords for chain combos.
 */

export type SoundStyle = 'modern' | 'retro' | 'futuristic';

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
      audioCtx = new AudioContextClass();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {
      // Ignore autoplay policy rejections
    });
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.35);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    channel[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
  delaySec = 0,
): void {
  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, freqEnd),
      now + durationSec,
    );
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.015);
}

function playFilteredBurst(
  ctx: AudioContext,
  filterType: BiquadFilterType,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  gainPeak: number,
  delaySec = 0,
): void {
  const now = ctx.currentTime + delaySec;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.Q.setValueAtTime(1.6, now);
  filter.frequency.setValueAtTime(freqStart, now);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(60, freqEnd),
    now + durationSec,
  );

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start(now);
  src.stop(now + durationSec + 0.02);
}

// Two-octave pentatonic scale for soaring unbounded futuristic combos
const PENTATONIC = [
  440.0,   // A4
  493.88,  // B4
  523.25,  // C5
  587.33,  // D5
  659.25,  // E5
  783.99,  // G5
  880.0,   // A5
  987.77,  // B5
  1046.5,  // C6
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
  1760.0,  // A6
];

export function playSelectSound(
  enabled: boolean,
  style: SoundStyle = 'modern',
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (style === 'retro') {
      playTone(ctx, 2100, 1850, 0.014, 0.045, 'square');
      return;
    }
    if (style === 'futuristic') {
      playTone(ctx, 760, 1240, 0.045, 0.055, 'sine');
      playTone(ctx, 1520, 1860, 0.06, 0.024, 'triangle', 0.008);
      return;
    }
    playTone(ctx, 1150, 520, 0.026, 0.07, 'triangle');
    playTone(ctx, 640, 480, 0.032, 0.04, 'sine');
  } catch {
    // Ignore audio errors
  }
}

export function playRemoveSound(
  enabled: boolean,
  groupSize: number,
  style: SoundStyle = 'modern',
  comboStreak = 1,
  isChainStep = false,
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (style === 'retro') {
      const pitch = 980 + Math.min(groupSize - 2, 14) * 55;
      playTone(ctx, pitch, pitch * 1.15, 0.028, 0.05, 'square');
      if (groupSize >= 6) {
        playTone(ctx, pitch * 1.35, pitch * 1.35, 0.036, 0.04, 'square', 0.03);
      }
      return;
    }

    if (style === 'futuristic') {
      const noteIdx = Math.min(
        PENTATONIC.length - 1,
        Math.max(0, comboStreak - 1 + Math.floor((groupSize - 2) / 4)),
      );
      const root = PENTATONIC[noteIdx];
      const heavyBlast = groupSize >= 6 || isChainStep || comboStreak >= 4;

      // Deep cyberpunk sub-bass impact boom
      playTone(
        ctx,
        heavyBlast ? 155 : 120,
        38,
        heavyBlast ? 0.24 : 0.14,
        heavyBlast ? 0.13 : 0.09,
        'sine',
      );

      // Filtered plasma explosion burst for big blasts & chain reactions
      if (heavyBlast) {
        playFilteredBurst(ctx, 'lowpass', 1900, 180, 0.22, 0.09);
        playFilteredBurst(ctx, 'bandpass', 3600, 950, 0.14, 0.045, 0.01);
      } else {
        playFilteredBurst(ctx, 'bandpass', 2400, 650, 0.07, 0.03);
      }

      // Crystalline neon synth chord climbing with combo streak
      playTone(ctx, root, root * 1.03, 0.19, 0.062, 'sine', 0.005);
      playTone(ctx, root * 1.5, root * 1.5, 0.24, 0.038, 'triangle', 0.025);

      if (groupSize >= 6 || comboStreak >= 3) {
        playTone(ctx, root * 2, root * 2.02, 0.28, 0.035, 'sawtooth', 0.042);
        playTone(ctx, root * 1.25, root * 1.25, 0.26, 0.034, 'sine', 0.062);
      }
      if (comboStreak >= 6 || groupSize >= 10) {
        // Hyper-overdrive neon shimmer tail
        playTone(ctx, root * 3, root * 2.5, 0.3, 0.024, 'sine', 0.085);
      }
      return;
    }

    const bonusPitch = Math.min(groupSize - 2, 16) * 24;
    const baseFreq = 390 + bonusPitch;
    playTone(ctx, baseFreq * 0.65, baseFreq * 0.42, 0.055, 0.085, 'sine');
    playTone(ctx, baseFreq * 1.4, baseFreq * 0.9, 0.035, 0.055, 'triangle');
    if (groupSize >= 6) {
      playTone(ctx, baseFreq * 1.5, baseFreq * 1.65, 0.09, 0.045, 'sine', 0.025);
    }
  } catch {
    // Ignore audio errors
  }
}

/**
 * High-voltage plasma arc crackle fired right before a chain reaction detonation.
 */
export function playChainArcSound(enabled: boolean, chainDepth: number): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const base = 920 + Math.min(chainDepth, 8) * 180;
    playTone(ctx, base * 0.7, base * 1.85, 0.11, 0.05, 'sawtooth');
    playFilteredBurst(ctx, 'highpass', 2800, 1200, 0.09, 0.04);
  } catch {
    // Ignore
  }
}

export function playHintSound(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 880, 1320, 0.09, 0.038, 'sine');
    playTone(ctx, 1320, 1760, 0.12, 0.026, 'triangle', 0.05);
  } catch {
    // Ignore
  }
}

export function playCancelSound(
  enabled: boolean,
  style: SoundStyle = 'modern',
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (style === 'retro') {
      playTone(ctx, 640, 520, 0.014, 0.035, 'square');
      return;
    }
    if (style === 'futuristic') {
      playTone(ctx, 420, 260, 0.04, 0.038, 'sine');
      return;
    }
    playTone(ctx, 310, 220, 0.022, 0.04, 'sine');
  } catch {
    // Ignore
  }
}

export function playUndoSound(
  enabled: boolean,
  style: SoundStyle = 'modern',
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (style === 'retro') {
      playTone(ctx, 1180, 1180, 0.018, 0.04, 'square', 0);
      playTone(ctx, 880, 880, 0.022, 0.04, 'square', 0.022);
      return;
    }
    if (style === 'futuristic') {
      playTone(ctx, 660, 440, 0.07, 0.048, 'sine', 0);
      playTone(ctx, 520, 330, 0.08, 0.036, 'triangle', 0.038);
      return;
    }
    playTone(ctx, 560, 440, 0.03, 0.055, 'triangle', 0);
    playTone(ctx, 430, 340, 0.035, 0.045, 'sine', 0.028);
  } catch {
    // Ignore
  }
}

export function playNewGameSound(
  enabled: boolean,
  style: SoundStyle = 'modern',
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (style === 'retro') {
      playTone(ctx, 880, 880, 0.022, 0.04, 'square', 0);
      playTone(ctx, 1320, 1320, 0.03, 0.04, 'square', 0.028);
      return;
    }
    if (style === 'futuristic') {
      playTone(ctx, 392, 392, 0.12, 0.045, 'sine', 0);
      playTone(ctx, 523.25, 523.25, 0.14, 0.048, 'sine', 0.055);
      playTone(ctx, 783.99, 783.99, 0.2, 0.045, 'triangle', 0.11);
      return;
    }
    playTone(ctx, 440, 440, 0.04, 0.05, 'sine', 0);
    playTone(ctx, 587.33, 587.33, 0.055, 0.055, 'sine', 0.045);
  } catch {
    // Ignore
  }
}

export function playGameOverSound(
  enabled: boolean,
  clearedBoard: boolean,
  style: SoundStyle = 'modern',
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (style === 'retro') {
      const notes = clearedBoard
        ? [1046.5, 1318.5, 1568, 2093]
        : [784, 659.25, 523.25];
      notes.forEach((freq, i) => {
        playTone(ctx, freq, freq, 0.075, 0.045, 'square', i * 0.08);
      });
      return;
    }

    if (style === 'futuristic') {
      const notes = clearedBoard
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
        : [523.25, 440, 392, 329.63];
      if (clearedBoard) {
        playFilteredBurst(ctx, 'lowpass', 2400, 200, 0.3, 0.09);
      }
      notes.forEach((freq, i) => {
        playTone(ctx, freq, freq * 1.01, 0.3, 0.055, 'sine', i * 0.075);
        playTone(
          ctx,
          freq * 1.5,
          freq * 1.5,
          0.26,
          0.025,
          'triangle',
          i * 0.075 + 0.02,
        );
      });
      return;
    }

    if (clearedBoard) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        playTone(ctx, freq, freq, 0.18, 0.06, 'sine', i * 0.065);
      });
    } else {
      playTone(ctx, 440, 430, 0.12, 0.05, 'sine', 0);
      playTone(ctx, 349.23, 340, 0.18, 0.055, 'sine', 0.09);
    }
  } catch {
    // Ignore
  }
}

/**
 * Distinct synthwave sound effects for Infinite mode special power balls.
 */
export function playSpecialAbilitySound(
  enabled: boolean,
  type: 'bomb' | 'laser' | 'infect' | 'prism' | 'vortex' | 'chrono',
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (type === 'bomb') {
      playTone(ctx, 180, 34, 0.34, 0.15, 'triangle');
      playFilteredBurst(ctx, 'lowpass', 1600, 140, 0.28, 0.12);
    } else if (type === 'laser') {
      playTone(ctx, 1680, 260, 0.22, 0.085, 'sawtooth');
      playTone(ctx, 2240, 420, 0.18, 0.05, 'sine', 0.02);
      playFilteredBurst(ctx, 'highpass', 3200, 1400, 0.14, 0.05);
    } else if (type === 'infect') {
      playTone(ctx, 280, 620, 0.16, 0.07, 'sine');
      playTone(ctx, 420, 860, 0.2, 0.05, 'triangle', 0.05);
    } else if (type === 'prism') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        playTone(ctx, f, f * 1.05, 0.22, 0.045, 'triangle', idx * 0.028);
      });
    } else if (type === 'vortex') {
      playTone(ctx, 220, 1280, 0.28, 0.075, 'sawtooth');
      playFilteredBurst(ctx, 'bandpass', 600, 3200, 0.26, 0.07);
    } else if (type === 'chrono') {
      playTone(ctx, 880, 880, 0.12, 0.06, 'sine', 0);
      playTone(ctx, 1318.5, 1318.5, 0.16, 0.06, 'sine', 0.06);
      playTone(ctx, 1760, 1760, 0.24, 0.05, 'triangle', 0.12);
    }
  } catch {
    // Ignore
  }
}

export function playTimerTickSound(enabled: boolean, urgent: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, urgent ? 980 : 660, urgent ? 740 : 540, 0.045, urgent ? 0.055 : 0.03, 'triangle');
  } catch {
    // Ignore
  }
}

