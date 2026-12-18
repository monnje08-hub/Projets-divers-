import type { ColorId } from '../engine/gameEngine';
import { hexToRgb } from './palette';

export type RetroColorMode = 'grayscale' | 'custom';
export type RetroLcdTint = 'neutral' | 'sage';

type Rgb = [number, number, number];

interface RetroBallStyle {
  rim: Rgb;
  fill: Rgb;
  glintOuter: Rgb;
  glintCore: Rgb;
  crescent: Rgb;
  accentRing?: Rgb;
}

interface RetroLcdPalette {
  bg: Rgb;
  ink: Rgb;
  styles: readonly RetroBallStyle[];
}

/**
 * Neutral classic Psion grayscale LCD (default): warm/neutral pale paper-gray
 * LCD background with the exact 24x24 round sphere pixel art and 3-shade contrast.
 */
const NEUTRAL_LCD_PALETTE: RetroLcdPalette = {
  bg: [218, 216, 199], // #DAD8C7
  ink: [31, 32, 27],   // #1F201B
  styles: [
    // 0: Noir / Charbon LCD (darkest solid sphere with light glint & subtle rim-light arc)
    {
      rim: [26, 27, 23],
      fill: [44, 45, 39],
      glintOuter: [148, 146, 133],
      glintCore: [212, 210, 194],
      crescent: [110, 109, 98],
    },
    // 1: Gris moyen LCD (clean flat mid-gray sphere with bright glint & dark lower-right arc)
    {
      rim: [32, 33, 28],
      fill: [126, 125, 113],
      glintOuter: [188, 186, 171],
      glintCore: [224, 222, 206],
      crescent: [66, 66, 58],
    },
    // 2: Clair / Blanc LCD (same bright LCD tone as background, crisp outline & inner arc)
    {
      rim: [36, 37, 31],
      fill: [218, 216, 199],
      glintOuter: [152, 150, 136],
      glintCore: [232, 230, 214],
      crescent: [76, 75, 66],
    },
    // 3: Optional 4th shade — light-mid gray with subtle concentric inner pixel ring
    {
      rim: [32, 33, 28],
      fill: [172, 170, 155],
      glintOuter: [208, 206, 190],
      glintCore: [230, 228, 212],
      crescent: [74, 74, 65],
      accentRing: [96, 95, 84],
    },
    // 4: Optional 5th shade — dark-mid slate with crisp light inner pixel ring
    {
      rim: [26, 27, 23],
      fill: [78, 78, 69],
      glintOuter: [176, 174, 160],
      glintCore: [218, 216, 200],
      crescent: [140, 138, 125],
      accentRing: [182, 180, 165],
    },
  ],
};

/**
 * Optional reflective sage-green STN LCD screen tint matching the photographed glass.
 */
const SAGE_LCD_PALETTE: RetroLcdPalette = {
  bg: [152, 177, 157], // #98B19D
  ink: [26, 35, 28],   // #1A231C
  styles: [
    // 0: Noir / Charbon LCD
    {
      rim: [22, 30, 24],
      fill: [38, 46, 40],
      glintOuter: [116, 138, 120],
      glintCore: [158, 182, 162],
      crescent: [92, 110, 96],
    },
    // 1: Gris moyen LCD
    {
      rim: [26, 35, 28],
      fill: [98, 118, 102],
      glintOuter: [144, 168, 148],
      glintCore: [172, 194, 176],
      crescent: [54, 68, 57],
    },
    // 2: Clair / Blanc LCD
    {
      rim: [28, 38, 30],
      fill: [154, 179, 159],
      glintOuter: [114, 136, 118],
      glintCore: [176, 198, 180],
      crescent: [56, 72, 60],
    },
    // 3: Optional 4th shade
    {
      rim: [26, 35, 28],
      fill: [128, 150, 132],
      glintOuter: [164, 186, 168],
      glintCore: [184, 204, 188],
      crescent: [58, 73, 61],
      accentRing: [74, 91, 78],
    },
    // 4: Optional 5th shade
    {
      rim: [22, 30, 24],
      fill: [64, 79, 67],
      glintOuter: [138, 160, 142],
      glintCore: [170, 192, 174],
      crescent: [112, 132, 116],
      accentRing: [142, 165, 146],
    },
  ],
};

function mixColor(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function buildCustomRetroStyle(hex: string): RetroBallStyle {
  const base = hexToRgb(hex);
  const lum = (0.299 * base[0] + 0.587 * base[1] + 0.114 * base[2]) / 255;
  return {
    rim: mixColor(base, [18, 22, 19], 0.68),
    fill: base,
    glintOuter: mixColor(base, [236, 244, 238], 0.48),
    glintCore: mixColor(base, [248, 252, 249], 0.78),
    crescent:
      lum < 0.35
        ? mixColor(base, [220, 232, 222], 0.34)
        : mixColor(base, [16, 22, 18], 0.42),
  };
}

function invertLcdTone(rgb: Rgb, bg: Rgb, ink: Rgb): Rgb {
  return [
    Math.max(18, Math.min(234, bg[0] + ink[0] - rgb[0])),
    Math.max(20, Math.min(234, bg[1] + ink[1] - rgb[1])),
    Math.max(18, Math.min(220, bg[2] + ink[2] - rgb[2])),
  ];
}

const spriteCache = new Map<string, string>();

/**
 * Generates and caches a crisp 24x24 pixel-art PNG Data URL reproducing the exact
 * round, flat-toned, highlighted Psion Revo (EPOC32) SameGame spheres.
 */
export function getRetroBallSprite(
  colorId: ColorId,
  selected: boolean,
  retroColorMode: RetroColorMode,
  customHex: string,
  lcdTint: RetroLcdTint = 'neutral',
): string {
  const key = `v3|${lcdTint}|${colorId}|${selected ? 1 : 0}|${retroColorMode}|${
    retroColorMode === 'custom' ? customHex : 'gray'
  }`;
  const cached = spriteCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return '';
  }

  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  const lcd = lcdTint === 'sage' ? SAGE_LCD_PALETTE : NEUTRAL_LCD_PALETTE;
  const style =
    retroColorMode === 'custom'
      ? buildCustomRetroStyle(customHex)
      : lcd.styles[colorId];

  const cx = 11.5;
  const cy = 11.5;
  const outerR = 11.35;
  const innerR = 10.15;

  // Upper-left specular glint center (~10:30 o'clock)
  const gx = 7.4;
  const gy = 7.2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      // Selected state: crisp EPOC32 corner bracket ticks
      if (selected) {
        const nearCorner =
          (x <= 3 || x >= size - 4) &&
          (y <= 3 || y >= size - 4) &&
          (x === 0 || x === size - 1 || y === 0 || y === size - 1);
        if (nearCorner) {
          data[idx] = lcd.ink[0];
          data[idx + 1] = lcd.ink[1];
          data[idx + 2] = lcd.ink[2];
          data[idx + 3] = 255;
          continue;
        }
      }

      if (dist > outerR) {
        data[idx + 3] = 0;
        continue;
      }

      let pixel: Rgb;

      if (dist >= innerR) {
        // Smooth, razor-sharp 1px dark circular pixel outline
        pixel = style.rim;
      } else {
        pixel = style.fill;

        // Optional concentric pixel ring for 4th/5th shades in grayscale mode
        if (style.accentRing && dist >= 4.2 && dist <= 5.2) {
          pixel = style.accentRing;
        }

        // Delicate bottom-right inner crescent arc (~3:30 to 6:00 o'clock)
        if (dist >= 7.75 && dist <= 8.85) {
          const angle = Math.atan2(dy, dx);
          if (angle >= 0.25 && angle <= 1.38) {
            pixel = style.crescent;
          }
        }

        // Crisp small specular glint dot at ~10:30 o'clock
        const gdist = Math.hypot(x - gx, y - gy);
        if (gdist <= 1.05) {
          pixel = style.glintCore;
        } else if (gdist <= 1.75) {
          pixel = style.glintOuter;
        }
      }

      if (selected) {
        pixel = invertLcdTone(pixel, lcd.bg, lcd.ink);
      }

      data[idx] = pixel[0];
      data[idx + 1] = pixel[1];
      data[idx + 2] = pixel[2];
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const url = canvas.toDataURL('image/png');
  spriteCache.set(key, url);
  return url;
}
