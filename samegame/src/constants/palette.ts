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

export const COLOR_PRESETS: readonly ColorPreset[] = [
  {
    id: 'rams',
    label: 'Dieter Rams',
    colors: ['#3B5B78', '#C26D4F', '#4E7A65', '#C99E48', '#7A5470'],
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

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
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
} as const;
