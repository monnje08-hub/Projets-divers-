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
  type SpecialBallType,
} from '../engine/gameEngine';
import { BallGlyph } from './BallGlyph';
import { SpecialBallIcon } from './SpecialBallIcon';
import {
  VaporwaveBoardCanvas,
  type VaporwaveCanvasHandle,
} from './VaporwaveBoardCanvas';

export interface GhostBurst {
  readonly burstId: number;
  readonly balls: RemovedBall[];
}

interface GameBoardProps {
  gameId: string;
  board: Board;
  palette: readonly BallPaletteEntry[];
  isRetro: boolean;
  isFuturistic: boolean;
  isInfinite: boolean;
  retroColorMode: RetroColorMode;
  retroLcdTint: RetroLcdTint;
  selectedKeys: Set<string>;
  hintKeys: Set<string>;
  showPatterns: boolean;
  ghostBursts: GhostBurst[];
  ambientColor: string | null;
  comboStreak: number;
  impactEvent: { id: number; level: 1 | 2 | 3 } | null;
  canvasRef: React.RefObject<VaporwaveCanvasHandle | null>;
  onCellTap: (row: number, col: number) => void;
  children?: React.ReactNode;
}

interface PositionedBall {
  id: number;
  color: ColorId;
  row: number;
  col: number;
  special?: SpecialBallType;
}

function getOverdriveTier(streak: number): number {
  if (streak >= 10) return 4; // Singularity prismatic
  if (streak >= 7) return 3; // Superconductor gold/pink
  if (streak >= 4) return 2; // Hypercharge magenta
  if (streak >= 2) return 1; // Overdrive cyan
  return 0;
}

export function GameBoard({
  gameId,
  board,
  palette,
  isRetro,
  isFuturistic,
  isInfinite,
  retroColorMode,
  retroLcdTint,
  selectedKeys,
  hintKeys,
  showPatterns,
  ghostBursts,
  ambientColor,
  comboStreak,
  impactEvent,
  canvasRef,
  onCellTap,
  children,
}: GameBoardProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [cellSize, setCellSize] = useState<number>(20);

  const { cols, rows } = useMemo(() => getDimensionsFromBoard(board), [board]);
  const frameBorderPx = isRetro ? 4 : 3;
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

  // Classic / Retro DOM balls (skipped completely in Vaporwave/Infinite since Canvas renders them at 60/120 FPS!)
  const activeBalls = useMemo<PositionedBall[]>(() => {
    if (isFuturistic) return [];
    const list: PositionedBall[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = board[r][c];
        if (cell) {
          list.push({
            id: cell.id,
            color: cell.color,
            row: r,
            col: c,
            special: cell.special,
          });
        }
      }
    }
    list.sort((a, b) => a.id - b.id);
    return list;
  }, [board, rows, cols, isFuturistic]);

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

  // Alternate a/b class names to retrigger micro-shake cleanly WITHOUT unmounting .board-frame
  const impactClass =
    isFuturistic && impactEvent
      ? `is-impact-${impactEvent.level}-${impactEvent.id % 2 === 0 ? 'a' : 'b'}`
      : '';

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
          <div className="vaporwave-sun" aria-hidden="true" />
          <div className="vaporwave-horizon-grid" aria-hidden="true" />
          <div className="futuristic-aura" aria-hidden="true" />
        </>
      )}

      <div
        className={`board-frame ${hasSelection ? 'board-has-selection' : ''} ${impactClass} ${
          overdriveTier > 0 ? `is-overdrive-${overdriveTier}` : ''
        }`}
        style={{
          width: boardW,
          height: boardH,
        }}
      >
        {isFuturistic ? (
          <VaporwaveBoardCanvas
            ref={canvasRef}
            gameId={gameId}
            board={board}
            palette={palette}
            cellSize={cellSize}
            showPatterns={showPatterns}
            isInfinite={isInfinite}
            selectedKeys={selectedKeys}
            hintKeys={hintKeys}
            onCellTap={onCellTap}
          />
        ) : (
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
                          className={`retro-ball-wrap ${isSelected ? 'is-selected' : ''} ${ball.special ? 'is-special' : ''}`}
                          data-row={ball.row}
                          data-col={ball.col}
                          data-color={ball.color}
                          data-special={ball.special}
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
                          {ball.special ? (
                            <SpecialBallIcon type={ball.special} />
                          ) : (
                            showPatterns && <BallGlyph color={ball.color} />
                          )}
                        </div>
                      ) : (
                        <div
                          className={`ball-disc ${isSelected ? 'is-selected' : ''} ${ball.special ? 'is-special' : ''}`}
                          data-row={ball.row}
                          data-col={ball.col}
                          data-color={ball.color}
                          data-special={ball.special}
                          style={
                            {
                              '--ball-base': entry.hex,
                              '--ball-light': entry.lightTop,
                              '--ball-shade': entry.shadeBottom,
                            } as React.CSSProperties
                          }
                        >
                          {ball.special ? (
                            <SpecialBallIcon type={ball.special} />
                          ) : (
                            showPatterns && <BallGlyph color={ball.color} />
                          )}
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
                        className="ball-disc"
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
          </div>
        )}
      </div>

      {/* Optional game-over overlay spans the full board zone */}
      {children}
    </main>
  );
}
