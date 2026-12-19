import type { SpecialBallType } from '../engine/gameEngine';

interface SpecialBallIconProps {
  type: SpecialBallType;
}

/**
 * Crisp high-contrast white emblem rendered inside normal-colored balls
 * in Classic (Clair/Sombre) and Retro Psion modes when Special Balls are enabled.
 */
export function SpecialBallIcon({ type }: SpecialBallIconProps) {
  return (
    <svg
      className="special-ball-svg"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {type === 'bomb' && (
        <>
          <path
            d="M12 3.5L14 8.8L19.5 7.5L15.8 12L19.5 16.5L14 15.2L12 20.5L10 15.2L4.5 16.5L8.2 12L4.5 7.5L10 8.8Z"
            fill="currentColor"
          />
        </>
      )}
      {type === 'laser' && (
        <>
          <line
            x1="4"
            y1="12"
            x2="20"
            y2="12"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <line
            x1="12"
            y1="4"
            x2="12"
            y2="20"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2.8" fill="currentColor" />
        </>
      )}
      {type === 'infect' && (
        <>
          <circle cx="12" cy="7.5" r="2.6" fill="currentColor" />
          <circle cx="8" cy="15" r="2.6" fill="currentColor" />
          <circle cx="16" cy="15" r="2.6" fill="currentColor" />
        </>
      )}
      {type === 'prism' && (
        <path
          d="M12 3.5L14.8 9.2L20.5 12L14.8 14.8L12 20.5L9.2 14.8L3.5 12L9.2 9.2Z"
          fill="currentColor"
        />
      )}
      {type === 'vortex' && (
        <>
          <path
            d="M18.5 12A6.5 6.5 0 0 1 6.4 15.2"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M5.5 12A6.5 6.5 0 0 1 17.6 8.8"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </>
      )}
      {type === 'chrono' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="6.8"
            stroke="currentColor"
            strokeWidth="2.3"
          />
          <path
            d="M12 8.2V12L14.8 13.8"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
