/**
 * Minimalist synthesized tactile audio using the Web Audio API.
 * - Modern themes: soft damped mechanical key clicks (Dieter Rams inspired).
 * - Retro Psion mode: authentic 1999 EPOC32 piezoelectric speaker micro-beeps.
 */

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
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.01);
}

/**
 * Crisp key click when selecting a valid group (1st tap).
 */
export function playSelectSound(enabled: boolean, retro = false): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (retro) {
      // Classic Psion EPOC32 piezo stylus click
      playTone(ctx, 2100, 1850, 0.014, 0.045, 'square');
      return;
    }
    playTone(ctx, 1150, 520, 0.026, 0.07, 'triangle');
    playTone(ctx, 640, 480, 0.032, 0.04, 'sine');
  } catch {
    // Ignore audio errors
  }
}

/**
 * Confirmation sound when clearing a group (2nd tap / 1-tap).
 */
export function playRemoveSound(
  enabled: boolean,
  groupSize: number,
  retro = false,
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (retro) {
      const pitch = 980 + Math.min(groupSize - 2, 14) * 55;
      playTone(ctx, pitch, pitch * 1.15, 0.028, 0.05, 'square');
      if (groupSize >= 6) {
        playTone(ctx, pitch * 1.35, pitch * 1.35, 0.036, 0.04, 'square', 0.03);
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
 * Subtle muted tick when deselecting or tapping an isolated ball.
 */
export function playCancelSound(enabled: boolean, retro = false): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (retro) {
      playTone(ctx, 640, 520, 0.014, 0.035, 'square');
      return;
    }
    playTone(ctx, 310, 220, 0.022, 0.04, 'sine');
  } catch {
    // Ignore
  }
}

/**
 * Reverse two-step tick when undoing a move.
 */
export function playUndoSound(enabled: boolean, retro = false): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (retro) {
      playTone(ctx, 1180, 1180, 0.018, 0.04, 'square', 0);
      playTone(ctx, 880, 880, 0.022, 0.04, 'square', 0.022);
      return;
    }
    playTone(ctx, 560, 440, 0.03, 0.055, 'triangle', 0);
    playTone(ctx, 430, 340, 0.035, 0.045, 'sine', 0.028);
  } catch {
    // Ignore
  }
}

/**
 * Chime when starting a new game.
 */
export function playNewGameSound(enabled: boolean, retro = false): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (retro) {
      playTone(ctx, 880, 880, 0.022, 0.04, 'square', 0);
      playTone(ctx, 1320, 1320, 0.03, 0.04, 'square', 0.028);
      return;
    }
    playTone(ctx, 440, 440, 0.04, 0.05, 'sine', 0);
    playTone(ctx, 587.33, 587.33, 0.055, 0.055, 'sine', 0.045);
  } catch {
    // Ignore
  }
}

/**
 * End-of-game sound: warm chord (or classic Psion piezo fanfare) on clear board.
 */
export function playGameOverSound(
  enabled: boolean,
  clearedBoard: boolean,
  retro = false,
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (retro) {
      const notes = clearedBoard
        ? [1046.5, 1318.5, 1568, 2093]
        : [784, 659.25, 523.25];
      notes.forEach((freq, i) => {
        playTone(ctx, freq, freq, 0.075, 0.045, 'square', i * 0.08);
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
