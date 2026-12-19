import { useEffect, useMemo, useRef, useState } from 'react';
import type { BallPaletteEntry } from '../constants/palette';
import {
  getRetroBallSprite,
  type RetroColorMode,
  type RetroLcdTint,
} from '../constants/retroSprites';
import {
  getDimensionsFromBoard,
  posKey,
  type Board,
  type ColorId,
  type RemovedBall,
} from '../engine/gameEngine';
import { BallGlyph } from './BallGlyph';

export interface GhostBurst {
  readonly burstId: number;
  readonly balls: RemovedBall[];
}

export interface FxParticle {
  readonly id: string;
  readonly x: number; // grid col center (float)
  readonly y: number; // grid row center (float)
  readonly dx: number; // pixel burst offset X
  readonly dy: number; // pixel burst offset Y
  readonly color: string;
  readonly size: number; // px
  readonly kind: 'orb' | 'spark';
  readonly angleDeg: number;
}

export interface FxShockwave {
  readonly id: number;
  readonly col: number; // float centroid
  readonly row: number; // float centroid
  readonly color: string;
  readonly size: number; // scale multiplier
  readonly mega?: boolean;
}

export interface FxFlash {
  readonly id: number;
  readonly col: number;
  readonly row: number;
  readonly color: string;
  readonly size: number;
}

export interface FxLightningArc {
  readonly id: number;
  readonly fromCol: number;
  readonly fromRow: number;
  readonly toCol: number;
  readonly toRow: number;
  readonly color: string;
}

export interface FloatingPopup {
  readonly id: number;
  readonly col: number; // float centroid
  readonly row: number; // float centroid
  readonly pointsText: string;
  readonly label?: string;
  readonly color: string;
  readonly isChain?: boolean;
}

interface GameBoardProps {
  gameId: string;
  board: Board;
  palette: readonly BallPaletteEntry[];
  isRetro: boolean;
  isFuturistic: boolean;
  retroColorMode: RetroColorMode;
  retroLcdTint: RetroLcdTint;
  selectedKeys: Set<string>;
  hintKeys: Set<string>;
  showPatterns: boolean;
  ghostBursts: GhostBurst[];
  particles: FxParticle[];
  shockwaves: FxShockwave[];
  flashes: FxFlash[];
  lightningArcs: FxLightningArc[];
  popups: FloatingPopup[];
  screenFlash: { id: number; color: string } | null;
  ambientColor: string | null;
  comboStreak: number;
  impactEvent: { id: number; level: 1 | 2 | 3 } | null;
  onCellTap: (row: number, col: number) => void;
  children?: React.ReactNode;
}

interface PositionedBall {
  id: number;
  color: ColorId;
  row: number;
  col: number;
}

/**
 * Builds a jagged multi-segment SVG polyline path between two screen coordinates
 * for Cyberpunk chain-reaction plasma lightning arcs.
 */
function buildLightningPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const segments = Math.max(4, Math.min(9, Math.round(dist / 36)));
  const points: string[] = [`${x1.toFixed(1)},${y1.toFixed(1)}`];

  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const pseudo = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    const jitter = ((pseudo - Math.floor(pseudo)) - 0.5) * 2;
    const amp = Math.min(22, dist * 0.16) * (1 - Math.abs(t - 0.5) * 1.1);
    const px = x1 + dx * t + nx * jitter * amp;
    const py = y1 + dy * t + ny * jitter * amp;
    points.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }

  points.push(`${x2.toFixed(1)},${y2.toFixed(1)}`);
  return points.join(' ');
}

function getOverdriveTier(streak: number): number {
  if (streak >= 10) return 4; // Singularity prismatic
  if (streak >= 7) return 3;  // Superconductor violet/gold
  if (streak >= 4) return 2;  // Hypercharge magenta
  if (streak >= 2) return 1;  // Overdrive cyan
  return 0;
}

export function GameBoard({
  gameId,
  board,
  palette,
  isRetro,
  isFuturistic,
  retroColorMode,
  retroLcdTint,
  selectedKeys,
  hintKeys,
  showPatterns,
  ghostBursts,
  particles,
  shockwaves,
  flashes,
  lightningArcs,
  popups,
  screenFlash,
  ambientColor,
  comboStreak,
  impactEvent,
  onCellTap,
  children,
}: GameBoardProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [cellSize, setCellSize] = useState<number>(20);

  const { cols, rows } = useMemo(() => getDimensionsFromBoard(board), [board]);
  const frameBorderPx = isRetro ? 4 : 2;
  const overdriveTier = isFuturistic ? getOverdriveTier(comboStreak) : 0;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const computeSize = (contentW?: number, contentH?: number) => {
      const style = window.getComputedStyle(el);
      const padX =
        parseFloat(style.paddingLeft || '0') +
        parseFloat(style.paddingRight || '0');
      const padY =
        parseFloat(style.paddingTop || '0') +
        parseFloat(style.paddingBottom || '0');
      const rect = el.getBoundingClientRect();
      const innerW = contentW !== undefined ? contentW : rect.width - padX;
      const innerH = contentH !== undefined ? contentH : rect.height - padY;

      const availW = Math.max(100, innerW - frameBorderPx - 2);
      const availH = Math.max(100, innerH - frameBorderPx - 2);
      const nextCell = Math.max(
        8,
        Math.floor(Math.min(availW / cols, availH / rows)),
      );
      setCellSize(nextCell);
    };

    computeSize();

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        computeSize(entry.contentRect.width, entry.contentRect.height);
      } else {
        computeSize();
      }
    });
    observer.observe(el);

    const onViewportResize = () => computeSize();
    window.addEventListener('orientationchange', onViewportResize);
    window.visualViewport?.addEventListener('resize', onViewportResize);
    return () => {
      observer.disconnect();
      window.removeEventListener('orientationchange', onViewportResize);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
    };
  }, [cols, rows, frameBorderPx]);

  const activeBalls = useMemo<PositionedBall[]>(() => {
    const list: PositionedBall[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = board[r][c];
        if (cell) {
          list.push({ id: cell.id, color: cell.color, row: r, col: c });
        }
      }
    }
    list.sort((a, b) => a.id - b.id);
    return list;
  }, [board, rows, cols]);

  const boardW = cellSize * cols;
  const boardH = cellSize * rows;
  const hasSelection = selectedKeys.size > 0;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const surface = surfaceRef.current;
    if (!surface) return;
    const rect = surface.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const col = Math.floor(x / cellSize);
    const row = Math.floor(y / cellSize);
    if (row >= 0 && row < rows && col >= 0 && col < cols) {
      onCellTap(row, col);
    }
  };

  const impactClass =
    isFuturistic && impactEvent ? `is-impact-${impactEvent.level}` : '';

  return (
    <main
      className={`board-zone ${overdriveTier > 0 ? `overdrive-tier-${overdriveTier}` : ''}`}
      ref={stageRef}
      aria-label="Plateau de jeu SameGame"
      style={
        isFuturistic && ambientColor
          ? ({ '--fx-ambient': ambientColor } as React.CSSProperties)
          : undefined
      }
    >
      {isFuturistic && (
        <>
          <div className="futuristic-aura" aria-hidden="true" />
          <div className="futuristic-scan-beam" aria-hidden="true" />
        </>
      )}

      {isFuturistic && screenFlash && (
        <div
          key={`sflash-${screenFlash.id}`}
          className="fx-screen-flash"
          style={
            { '--flash-color': screenFlash.color } as React.CSSProperties
          }
          aria-hidden="true"
        />
      )}

      <div
        key={isFuturistic && impactEvent ? `impact-${impactEvent.id}` : 'frame'}
        className={`board-frame ${hasSelection ? 'board-has-selection' : ''} ${impactClass} ${
          overdriveTier > 0 ? `is-overdrive-${overdriveTier}` : ''
        }`}
        style={{
          width: boardW,
          height: boardH,
        }}
      >
        <div
          id="samegame-board"
          ref={surfaceRef}
          className="board-interactive-surface"
          style={{ width: boardW, height: boardH }}
          onPointerDown={handlePointerDown}
          role="grid"
          aria-label={`Grille SameGame ${cols} colonnes par ${rows} lignes`}
        >
          {/* Ultra-fine precision grid (hidden in Retro mode) */}
          <div
            className="board-grid-bg"
            style={{ backgroundSize: `${cellSize}px ${cellSize}px` }}
          />

          {/* Active balls layer keyed by gameId so new games mount cleanly */}
          <div key={gameId} style={{ position: 'absolute', inset: 0 }}>
            {activeBalls.map((ball) => {
              const entry = palette[ball.color];
              const key = posKey(ball.row, ball.col);
              const isSelected = selectedKeys.has(key);
              const isHinted = isFuturistic && hintKeys.has(key);

              return (
                <div
                  key={ball.id}
                  className="ball-track-x"
                  style={{
                    width: cellSize,
                    height: cellSize,
                    transform: `translate3d(${ball.col * cellSize}px, 0, 0)`,
                  }}
                >
                  <div
                    className="ball-track-y"
                    style={{
                      transform: `translate3d(0, ${ball.row * cellSize}px, 0)`,
                    }}
                  >
                    {isRetro ? (
                      <div
                        className={`retro-ball-wrap ${isSelected ? 'is-selected' : ''}`}
                        data-row={ball.row}
                        data-col={ball.col}
                        data-color={ball.color}
                      >
                        <img
                          className="retro-ball-sprite"
                          src={getRetroBallSprite(
                            ball.color,
                            isSelected,
                            retroColorMode,
                            entry.hex,
                            retroLcdTint,
                          )}
                          alt=""
                          draggable={false}
                        />
                        {showPatterns && <BallGlyph color={ball.color} />}
                      </div>
                    ) : (
                      <div
                        className={`ball-disc ${isFuturistic ? 'is-3d' : ''} ${
                          isSelected ? 'is-selected' : ''
                        } ${isHinted ? 'is-hinted' : ''}`}
                        data-row={ball.row}
                        data-col={ball.col}
                        data-color={ball.color}
                        style={
                          {
                            '--ball-base': entry.hex,
                            '--ball-light': entry.lightTop,
                            '--ball-shade': entry.shadeBottom,
                          } as React.CSSProperties
                        }
                      >
                        {showPatterns && <BallGlyph color={ball.color} />}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ephemeral pop-out / LCD-flash ghost layer for cleared balls */}
          {ghostBursts.map((burst) =>
            burst.balls.map((ball) => {
              const entry = palette[ball.color];
              return (
                <div
                  key={`${burst.burstId}-${ball.id}`}
                  className="ball-ghost"
                  style={
                    {
                      width: cellSize,
                      height: cellSize,
                      '--gx': `${ball.col * cellSize}px`,
                      '--gy': `${ball.row * cellSize}px`,
                    } as React.CSSProperties
                  }
                >
                  {isRetro ? (
                    <img
                      className="retro-ball-sprite"
                      src={getRetroBallSprite(
                        ball.color,
                        true,
                        retroColorMode,
                        entry.hex,
                        retroLcdTint,
                      )}
                      alt=""
                      draggable={false}
                    />
                  ) : (
                    <div
                      className={`ball-disc ${isFuturistic ? 'is-3d' : ''}`}
                      style={
                        {
                          '--ball-base': entry.hex,
                          '--ball-light': entry.lightTop,
                          '--ball-shade': entry.shadeBottom,
                        } as React.CSSProperties
                      }
                    >
                      {showPatterns && <BallGlyph color={ball.color} />}
                    </div>
                  )}
                </div>
              );
            }),
          )}

          {/* Cyberpunk Core Detonation Flashes */}
          {isFuturistic &&
            flashes.map((flash) => (
              <div
                key={`flash-${flash.id}`}
                className="fx-core-flash"
                style={
                  {
                    left: flash.col * cellSize,
                    top: flash.row * cellSize,
                    width: cellSize * flash.size,
                    height: cellSize * flash.size,
                    '--flash-color': flash.color,
                  } as React.CSSProperties
                }
              />
            ))}

          {/* Double Expanding Neon Shockwaves */}
          {isFuturistic &&
            shockwaves.map((wave) => (
              <div key={`wave-wrap-${wave.id}`}>
                <div
                  className={`fx-shockwave ${wave.mega ? 'is-mega' : ''}`}
                  style={
                    {
                      left: wave.col * cellSize,
                      top: wave.row * cellSize,
                      width: cellSize * wave.size,
                      height: cellSize * wave.size,
                      '--wave-color': wave.color,
                    } as React.CSSProperties
                  }
                />
                <div
                  className="fx-shockwave-outer"
                  style={
                    {
                      left: wave.col * cellSize,
                      top: wave.row * cellSize,
                      width: cellSize * (wave.size * 1.45),
                      height: cellSize * (wave.size * 1.45),
                      '--wave-color': wave.color,
                    } as React.CSSProperties
                  }
                />
              </div>
            ))}

          {/* High-Voltage Plasma Lightning Arcs linking Chain Reactions */}
          {isFuturistic && lightningArcs.length > 0 && (
            <svg
              className="fx-lightning-svg"
              width={boardW}
              height={boardH}
              viewBox={`0 0 ${boardW} ${boardH}`}
              aria-hidden="true"
            >
              {lightningArcs.map((arc) => {
                const pts = buildLightningPath(
                  arc.fromCol * cellSize,
                  arc.fromRow * cellSize,
                  arc.toCol * cellSize,
                  arc.toRow * cellSize,
                  arc.id,
                );
                return (
                  <g key={`arc-${arc.id}`} className="fx-lightning-group">
                    <polyline
                      points={pts}
                      fill="none"
                      stroke={arc.color}
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity="0.45"
                    />
                    <polyline
                      points={pts}
                      fill="none"
                      stroke={arc.color}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polyline
                      points={pts}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}
            </svg>
          )}

          {/* Glowing Plasma Orbs & High-Velocity Directional Explosion Sparks */}
          {isFuturistic &&
            particles.map((p) => (
              <span
                key={p.id}
                className={p.kind === 'spark' ? 'fx-spark' : 'fx-particle'}
                style={
                  {
                    left: p.x * cellSize,
                    top: p.y * cellSize,
                    width: p.kind === 'spark' ? p.size * 3.1 : p.size,
                    height: p.kind === 'spark' ? Math.max(2, p.size * 0.45) : p.size,
                    backgroundColor: p.color,
                    '--pdx': `${p.dx}px`,
                    '--pdy': `${p.dy}px`,
                    '--pcolor': p.color,
                    '--pangle': `${p.angleDeg}deg`,
                  } as React.CSSProperties
                }
              />
            ))}

          {/* Floating Score, Chain & Combo Callout Popups */}
          {isFuturistic &&
            popups.map((pop) => (
              <div
                key={`pop-${pop.id}`}
                className={`fx-popup ${pop.isChain ? 'is-chain' : ''}`}
                style={
                  {
                    left: Math.min(
                      boardW - 56,
                      Math.max(56, pop.col * cellSize),
                    ),
                    top: Math.min(
                      boardH - 26,
                      Math.max(26, pop.row * cellSize),
                    ),
                    '--pop-color': pop.color,
                  } as React.CSSProperties
                }
              >
                <span className="fx-popup-points">{pop.pointsText}</span>
                {pop.label && (
                  <span className="fx-popup-label">{pop.label}</span>
                )}
              </div>
            ))}
        </div>
      </div>

      {/* Optional game-over overlay spans the full board zone */}
      {children}
    </main>
  );
}
