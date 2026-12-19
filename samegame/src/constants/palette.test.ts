import { describe, expect, it } from 'vitest';
import {
  COLOR_SWATCH_LIBRARY,
  DEFAULT_CUSTOM_COLORS,
  hexToHsl,
  hslToHex,
  isValidHexColor,
  normalizeHexInput,
} from './palette';

describe('palette color helpers', () => {
  it('normalizes short and full hex color inputs cleanly', () => {
    expect(normalizeHexInput('#f0a')).toBe('#FF00AA');
    expect(normalizeHexInput('3b5b78')).toBe('#3B5B78');
    expect(normalizeHexInput('  #C26D4F  ')).toBe('#C26D4F');
    expect(normalizeHexInput('invalid')).toBeNull();
  });

  it('round-trips hex -> hsl -> hex within perceptual precision', () => {
    for (const hex of DEFAULT_CUSTOM_COLORS) {
      const { h, s, l } = hexToHsl(hex);
      const back = hslToHex(h, s, l);
      expect(isValidHexColor(back)).toBe(true);
      const backHsl = hexToHsl(back);
      expect(Math.abs(backHsl.h - h)).toBeLessThanOrEqual(2);
      expect(Math.abs(backHsl.s - s)).toBeLessThanOrEqual(2);
      expect(Math.abs(backHsl.l - l)).toBeLessThanOrEqual(2);
    }
  });

  it('contains 24 valid unique hex swatches in the mobile picker grid', () => {
    expect(COLOR_SWATCH_LIBRARY).toHaveLength(24);
    expect(new Set(COLOR_SWATCH_LIBRARY).size).toBe(24);
    for (const hex of COLOR_SWATCH_LIBRARY) {
      expect(isValidHexColor(hex)).toBe(true);
    }
  });
});
