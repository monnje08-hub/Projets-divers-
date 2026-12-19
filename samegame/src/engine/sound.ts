/**
 * Minimalist & futuristic synthesized audio using the Web Audio API.
 * - Modern themes (Clair / Sombre): soft damped mechanical key clicks.
 * - Retro Psion mode: authentic 1999 EPOC32 piezoelectric speaker micro-beeps.
 * - Futuriste mode: crystalline glass chimes & ascending pentatonic combo chords.
 */

export type SoundStyle = 'modern' | 'retro' | 'futuristic';

let audioCtx: AudioContext | null = null;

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

// Pentatonic C-major scale (Hz) for lush ascending futuristic combos
const PENTATONIC = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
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
      playTone(ctx, 740, 1110, 0.045, 0.055, 'sine');
      playTone(ctx, 1480, 1480, 0.06, 0.022, 'triangle', 0.008);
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
        Math.max(0, comboStreak - 1 + Math.floor((groupSize - 2) / 3)),
      );
      const root = PENTATONIC[noteIdx];
      // Warm tactile sub-bass impact
      playTone(ctx, 130 + comboStreak * 12, 54, 0.14, 0.095, 'sine');
      // Crisp crystalline harmonic pop
      playTone(ctx, root, root * 1.02, 0.18, 0.06, 'sine', 0.004);
      // Sparkle fifth overtone
      playTone(ctx, root * 1.5, root * 1.5, 0.22, 0.038, 'triangle', 0.028);
      if (groupSize >= 6 || comboStreak >= 3) {
        // Ascending shimmer chord on big clears & high combos
        playTone(ctx, root * 2, root * 2.02, 0.26, 0.034, 'sine', 0.052);
        playTone(ctx, root * 1.25, root * 1.25, 0.24, 0.032, 'sine', 0.072);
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
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : [523.25, 440, 392, 329.63];
      notes.forEach((freq, i) => {
        playTone(ctx, freq, freq * 1.01, 0.28, 0.055, 'sine', i * 0.075);
        playTone(ctx, freq * 1.5, freq * 1.5, 0.24, 0.022, 'triangle', i * 0.075 + 0.02);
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
