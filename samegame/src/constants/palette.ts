import type { ColorId } from '../engine/gameEngine';

export type CustomColorsTuple = [string, string, string, string, string];

export interface BallPaletteEntry {
  readonly id: ColorId;
  readonly name: string;
  readonly hex: string;
  readonly lightTop: string;
  readonly shadeBottom: string;
}

export interface ColorPreset {
  readonly id: string;
  readonly label: string;
  readonly colors: CustomColorsTuple;
}

export interface HslColor {
  /** Hue in [0, 360) */
  h: number;
  /** Saturation in [0, 100] */
  s: number;
  /** Lightness in [0, 100] */
  l: number;
}

export const BALL_SLOT_NAMES: readonly [string, string, string, string, string] = [
  'Bille 1',
  'Bille 2',
  'Bille 3',
  'Bille 4',
  'Bille 5',
];

export const DEFAULT_CUSTOM_COLORS: CustomColorsTuple = [
  '#3B5B78', // Bleu ardoise
  '#C26D4F', // Terracotta doux
  '#4E7A65', // Vert sauge profond
  '#C99E48', // Ocre / Or mat
  '#7A5470', // Prune sourd (mode 5 couleurs)
];

export const CYBERPUNK_COLORS: CustomColorsTuple = [
  '#00F0FF', // Cyan laser Vaporwave
  '#FF2E97', // Rose néon Synthwave
  '#00FFA8', // Menthe cyber
  '#FFB830', // Soleil Outrun
  '#B54BFF', // Ultraviolet plasma
];

export const COLOR_PRESETS: readonly ColorPreset[] = [
  {
    id: 'rams',
    label: 'Dieter Rams',
    colors: ['#3B5B78', '#C26D4F', '#4E7A65', '#C99E48', '#7A5470'],
  },
  {
    id: 'cyberpunk',
    label: 'Vaporwave',
    colors: [...CYBERPUNK_COLORS],
  },
  {
    id: 'nordic',
    label: 'Nordique',
    colors: ['#486375', '#B96B55', '#4E7260', '#C6A868', '#7C627A'],
  },
  {
    id: 'mineral',
    label: 'Minéral',
    colors: ['#2E4756', '#A74B3E', '#62794B', '#C98C32', '#6B637A'],
  },
  {
    id: 'contrast',
    label: 'Contraste',
    colors: ['#1F4E79', '#C84B31', '#2D7D5B', '#D4A017', '#8E3B6E'],
  },
];

/**
 * 24 curated harmonious matte & high-contrast swatches for instant 1-tap
 * color picking on mobile (iOS Safari PWA & Android WebView).
 */
export const COLOR_SWATCH_LIBRARY: readonly string[] = [
  // Row 1 — Blues, Teals, Greens
  '#223A52',
  '#3B5B78',
  '#4B7BA6',
  '#2E6F73',
  '#4E7A65',
  '#2D7D5B',
  '#62794B',
  '#7D9A58',
  // Row 2 — Ochres, Oranges, Terracottas, Reds
  '#D4A017',
  '#C99E48',
  '#C98C32',
  '#D47A3A',
  '#C26D4F',
  '#C84B31',
  '#A74B3E',
  '#8C2D38',
  // Row 3 — Roses, Plums, Violets, Neutrals
  '#B86B77',
  '#9E476A',
  '#8E3B6E',
  '#7A5470',
  '#5E4E75',
  '#52565E',
  '#7A786F',
  '#353533',
];

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function normalizeHexInput(raw: string): string | null {
  const trimmed = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const expanded = trimmed
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toUpperCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toUpperCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = isValidHexColor(hex) ? hex.slice(1) : '3B5B78';
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToHsl(hex: string): HslColor {
  const [rRaw, gRaw, bRaw] = hexToRgb(hex);
  const r = rRaw / 255;
  const g = gRaw / 255;
  const b = bRaw / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;

  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r:
        h = ((g - b) / d) % 6;
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function mixRgb(
  rgb: [number, number, number],
  target: [number, number, number],
  amount: number,
): string {
  return rgbToHex(
    rgb[0] + (target[0] - rgb[0]) * amount,
    rgb[1] + (target[1] - rgb[1]) * amount,
    rgb[2] + (target[2] - rgb[2]) * amount,
  );
}

/**
 * Derives subtle matte highlight and bottom-shade tones from any user hex color,
 * preserving the non-glossy ceramic Dieter Rams aesthetic.
 */
export function buildBallPalette(
  colors: readonly string[] = DEFAULT_CUSTOM_COLORS,
): readonly BallPaletteEntry[] {
  return ([0, 1, 2, 3, 4] as const).map((id) => {
    const raw = colors[id];
    const hex = isValidHexColor(raw) ? raw.toUpperCase() : DEFAULT_CUSTOM_COLORS[id];
    const rgb = hexToRgb(hex);
    return {
      id,
      name: BALL_SLOT_NAMES[id],
      hex,
      lightTop: mixRgb(rgb, [255, 255, 255], 0.14),
      shadeBottom: mixRgb(rgb, [0, 0, 0], 0.22),
    };
  });
}

export const BALL_PALETTE: readonly BallPaletteEntry[] = buildBallPalette(
  DEFAULT_CUSTOM_COLORS,
);

/**
 * Neutral classic Psion grayscale LCD swatches (default) and optional sage LCD swatches.
 */
export const RETRO_GRAY_SWATCHES: readonly [string, string, string, string, string] = [
  '#2C2D27', // Noir / Charbon LCD
  '#7E7D71', // Gris moyen LCD
  '#DAD8C7', // Clair / Blanc LCD cerclé
  '#ACAA9B', // Gris clair intermédiaire (4e)
  '#4E4E45', // Gris foncé intermédiaire (5e)
];

export const RETRO_SAGE_SWATCHES: readonly [string, string, string, string, string] = [
  '#262E28', // Noir / Charbon LCD sauge
  '#627666', // Gris moyen LCD sauge
  '#9AB39F', // Clair / Blanc LCD sauge
  '#809684', // Gris clair intermédiaire (4e)
  '#404F43', // Gris foncé intermédiaire (5e)
];

export const THEME_COLORS = {
  light: '#E7E5DE',
  dark: '#121315',
  retro: '#C6C4B2',
  retroSage: '#8BA490',
  futuristic: '#0B0320',
  infinite: '#0B0320',
} as const;
