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
}

export interface FxShockwave {
  readonly id: number;
  readonly col: number; // float centroid
  readonly row: number; // float centroid
  readonly color: string;
  readonly size: number; // scale multiplier
}

export interface FloatingPopup {
  readonly id: number;
  readonly col: number; // float centroid
  readonly row: number; // float centroid
  readonly pointsText: string;
  readonly label?: string;
  readonly color: string;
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
  popups: FloatingPopup[];
  ambientColor: string | null;
  impactKey: number;
  onCellTap: (row: number, col: number) => void;
  children?: React.ReactNode;
}

interface PositionedBall {
  id: number;
  color: ColorId;
  row: number;
  col: number;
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
  popups,
  ambientColor,
  impactKey,
  onCellTap,
  children,
}: GameBoardProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [cellSize, setCellSize] = useState<number>(20);

  const { cols, rows } = useMemo(() => getDimensionsFromBoard(board), [board]);
  const frameBorderPx = isRetro ? 4 : isFuturistic ? 2 : 2;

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

      // Subtract border + 2px subpixel buffer so no cell ever clips on high-DPR phones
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

  return (
    <main
      className="board-zone"
      ref={stageRef}
      aria-label="Plateau de jeu SameGame"
      style={
        isFuturistic && ambientColor
          ? ({ '--fx-ambient': ambientColor } as React.CSSProperties)
          : undefined
      }
    >
      {isFuturistic && <div className="futuristic-aura" aria-hidden="true" />}

      <div
        key={isFuturistic && impactKey > 0 ? `impact-${impactKey}` : 'frame'}
        className={`board-frame ${hasSelection ? 'board-has-selection' : ''} ${
          isFuturistic && impactKey > 0 ? 'is-impacting' : ''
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

          {/* Futuristic shockwaves & burst particles */}
          {isFuturistic &&
            shockwaves.map((wave) => (
              <div
                key={`wave-${wave.id}`}
                className="fx-shockwave"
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
            ))}

          {isFuturistic &&
            particles.map((p) => (
              <span
                key={p.id}
                className="fx-particle"
                style={
                  {
                    left: p.x * cellSize,
                    top: p.y * cellSize,
                    width: p.size,
                    height: p.size,
                    backgroundColor: p.color,
                    '--pdx': `${p.dx}px`,
                    '--pdy': `${p.dy}px`,
                    '--pcolor': p.color,
                  } as React.CSSProperties
                }
              />
            ))}

          {/* Floating score & combo popups */}
          {isFuturistic &&
            popups.map((pop) => (
              <div
                key={`pop-${pop.id}`}
                className="fx-popup"
                style={
                  {
                    left: Math.min(
                      boardW - 44,
                      Math.max(44, pop.col * cellSize),
                    ),
                    top: Math.min(
                      boardH - 22,
                      Math.max(22, pop.row * cellSize),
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

      {/* Optional game-over overlay spans the full board zone instead of clipping inside narrow 10x20 frames */}
      {children}
    </main>
  );
}
