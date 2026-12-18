import type { ColorId } from '../engine/gameEngine';

interface BallGlyphProps {
  color: ColorId;
  className?: string;
}

/**
 * Discreet geometric center marks honoring the Psion Revo monochrome
 * patterns and providing color-blind accessibility.
 */
export function BallGlyph({ color, className = 'ball-pattern-svg' }: BallGlyphProps) {
  switch (color) {
    case 0: // Bleu ardoise — hollow circle
      return (
        <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="4.6" />
        </svg>
      );
    case 1: // Terracotta — diamond
      return (
        <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
          <polygon points="10,4.5 15.5,10 10,15.5 4.5,10" />
        </svg>
      );
    case 2: // Vert sauge — crisp cross / plus
      return (
        <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
          <line x1="10" y1="5" x2="10" y2="15" />
          <line x1="5" y1="10" x2="15" y2="10" />
        </svg>
      );
    case 3: // Ocre mat — minimalist triangle
      return (
        <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
          <polygon points="10,5 15.2,14.2 4.8,14.2" />
        </svg>
      );
    case 4: // Prune sourd (5-color mode) — diagonal cross
      return (
        <svg className={className} viewBox="0 0 20 20" aria-hidden="true">
          <line x1="6" y1="6" x2="14" y2="14" />
          <line x1="14" y1="6" x2="6" y2="14" />
        </svg>
      );
  }
}
