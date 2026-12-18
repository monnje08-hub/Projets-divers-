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

interface GameBoardProps {
  gameId: string;
  board: Board;
  palette: readonly BallPaletteEntry[];
  isRetro: boolean;
  retroColorMode: RetroColorMode;
  retroLcdTint: RetroLcdTint;
  selectedKeys: Set<string>;
  showPatterns: boolean;
  ghostBursts: GhostBurst[];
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
  retroColorMode,
  retroLcdTint,
  selectedKeys,
  showPatterns,
  ghostBursts,
  onCellTap,
  children,
}: GameBoardProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [cellSize, setCellSize] = useState<number>(32);

  const { cols, rows } = useMemo(() => getDimensionsFromBoard(board), [board]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const computeSize = () => {
      const style = window.getComputedStyle(el);
      const padX =
        parseFloat(style.paddingLeft || '0') +
        parseFloat(style.paddingRight || '0');
      const padY =
        parseFloat(style.paddingTop || '0') +
        parseFloat(style.paddingBottom || '0');
      const borderSlack = isRetro ? 4 : 2;
      const availW = Math.max(120, el.clientWidth - padX - borderSlack);
      const availH = Math.max(120, el.clientHeight - padY - borderSlack);
      const nextCell = Math.max(
        10,
        Math.floor(Math.min(availW / cols, availH / rows)),
      );
      setCellSize(nextCell);
    };

    computeSize();

    const observer = new ResizeObserver(computeSize);
    observer.observe(el);
    window.addEventListener('orientationchange', computeSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('orientationchange', computeSize);
    };
  }, [cols, rows, isRetro]);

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
  const frameBorderPx = isRetro ? 4 : 2;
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
    <main className="board-zone" ref={stageRef} aria-label="Plateau de jeu SameGame">
      <div
        className={`board-frame ${hasSelection ? 'board-has-selection' : ''}`}
        style={{
          width: boardW + frameBorderPx,
          height: boardH + frameBorderPx,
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
          {/* Ultra-fine precision grid (hidden in Retro mode to match authentic Psion Revo LCD) */}
          <div
            className="board-grid-bg"
            style={{ backgroundSize: `${cellSize}px ${cellSize}px` }}
          />

          {/* Active balls layer keyed by gameId so new games mount cleanly */}
          <div key={gameId} style={{ position: 'absolute', inset: 0 }}>
            {activeBalls.map((ball) => {
              const entry = palette[ball.color];
              const isSelected = selectedKeys.has(posKey(ball.row, ball.col));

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
                        className={`ball-disc ${isSelected ? 'is-selected' : ''}`}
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

        {/* Optional game-over overlay inside the board frame */}
        {children}
      </div>
    </main>
  );
}
