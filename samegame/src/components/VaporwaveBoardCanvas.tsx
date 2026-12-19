import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type { BallPaletteEntry } from '../constants/palette';
import {
  getDimensionsFromBoard,
  posKey,
  SPECIAL_BALL_META,
  type Board,
  type ColorId,
  type Position,
  type SpecialBallType,
  type TriggeredSpecial,
} from '../engine/gameEngine';

export interface VaporwaveFxPayload {
  readonly balls: ReadonlyArray<{ col: number; row: number; color: string }>;
  readonly epicenterCol: number;
  readonly epicenterRow: number;
  readonly mainColor: string;
  readonly brightColor: string;
  readonly groupSize: number;
  readonly streak: number;
  readonly chainDepth: number;
  readonly isBoardCleared: boolean;
  readonly pointsText: string;
  readonly label?: string;
  readonly arcFrom?: { col: number; row: number };
  readonly triggeredSpecials?: readonly TriggeredSpecial[];
  readonly contaminated?: readonly Position[];
  readonly timeBonusSec?: number;
}

export interface FireworkPayload {
  readonly col: number;
  readonly row: number;
  readonly color: string;
}

export interface VaporwaveCanvasHandle {
  spawnFx: (payload: VaporwaveFxPayload) => void;
  spawnFirework: (payload: FireworkPayload) => void;
  clearFx: () => void;
}

interface VisualBall {
  id: number;
  color: ColorId;
  special?: SpecialBallType;
  x: number; // grid col float
  y: number; // grid row float
  targetX: number;
  targetY: number;
  vy: number; // cells/sec
  scale: number;
  popBoost: number; // quick pulse on color contamination
}

interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  age: number;
  life: number;
  kind: 'spark' | 'orb';
}

interface FxWave {
  x: number;
  y: number;
  color: string;
  maxRadius: number;
  age: number;
  life: number;
  lineWidth: number;
  delay: number;
}

interface FxFlash {
  x: number;
  y: number;
  color: string;
  maxRadius: number;
  age: number;
  life: number;
}

interface FxBolt {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  age: number;
  life: number;
  seed: number;
}

interface FxBeam {
  row: number;
  col: number;
  color: string;
  age: number;
  life: number;
}

interface FxScreenTint {
  color: string;
  age: number;
  life: number;
  intensity: number;
}

interface FxPopup {
  x: number; // px
  y: number; // px
  pointsText: string;
  label?: string;
  color: string;
  isBig: boolean;
  age: number;
  life: number;
}

interface VaporwaveBoardCanvasProps {
  gameId: string;
  board: Board;
  palette: readonly BallPaletteEntry[];
  cellSize: number;
  showPatterns: boolean;
  isInfinite: boolean;
  selectedKeys: Set<string>;
  hintKeys: Set<string>;
  onCellTap: (row: number, col: number) => void;
}

const MAX_PARTICLES = 155;
const GRAVITY_CELLS_PER_SEC2 = 54;

/**
 * Draws optional geometric accessibility glyph on an offscreen ball sprite.
 */
function drawCanvasGlyph(
  ctx: CanvasRenderingContext2D,
  color: ColorId,
  cx: number,
  cy: number,
  r: number,
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = Math.max(1.4, r * 0.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = r * 0.42;

  ctx.beginPath();
  if (color === 0) {
    ctx.arc(cx, cy, s * 0.85, 0, Math.PI * 2);
  } else if (color === 1) {
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx + s, cy + s * 0.85);
    ctx.lineTo(cx - s, cy + s * 0.85);
    ctx.closePath();
  } else if (color === 2) {
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx + s, cy);
    ctx.lineTo(cx, cy + s);
    ctx.lineTo(cx - s, cy);
    ctx.closePath();
  } else if (color === 3) {
    ctx.moveTo(cx - s, cy);
    ctx.lineTo(cx + s, cy);
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx, cy + s);
  } else {
    ctx.moveTo(cx - s * 0.8, cy - s * 0.8);
    ctx.lineTo(cx + s * 0.8, cy + s * 0.8);
    ctx.moveTo(cx + s * 0.8, cy - s * 0.8);
    ctx.lineTo(cx - s * 0.8, cy + s * 0.8);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws the distinct glowing icon for each of the 6 Infinite Mode special power balls.
 */
function drawSpecialIcon(
  ctx: CanvasRenderingContext2D,
  type: SpecialBallType,
  cx: number,
  cy: number,
  r: number,
) {
  const accent = SPECIAL_BALL_META[type].accent;
  ctx.save();

  // Crisp glowing inner badge backdrop so symbol pops over any color
  ctx.fillStyle = 'rgba(7, 4, 20, 0.72)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1.5, r * 0.13);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.5, r * 0.14);

  const s = r * 0.36;
  if (type === 'bomb') {
    // Plasma starburst / explosive core
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? s * 1.15 : s * 0.48;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#FF6B8B';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.36, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'laser') {
    // 4-way cross laser arrows
    ctx.strokeStyle = '#00F0FF';
    ctx.lineWidth = Math.max(2, r * 0.17);
    ctx.beginPath();
    ctx.moveTo(cx - s * 1.1, cy);
    ctx.lineTo(cx + s * 1.1, cy);
    ctx.moveTo(cx, cy - s * 1.1);
    ctx.lineTo(cx, cy + s * 1.1);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.34, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'infect') {
    // Bio-mutation cluster (3 spreading neon orbs)
    ctx.fillStyle = '#39FF14';
    const pts: Array<[number, number]> = [
      [0, -s * 0.55],
      [-s * 0.52, s * 0.42],
      [s * 0.52, s * 0.42],
    ];
    for (const [dx, dy] of pts) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, s * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'prism') {
    // Prismatic 4-point diamond star
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 1.15);
    ctx.lineTo(cx + s * 0.42, cy - s * 0.42);
    ctx.lineTo(cx + s * 1.15, cy);
    ctx.lineTo(cx + s * 0.42, cy + s * 0.42);
    ctx.lineTo(cx, cy + s * 1.15);
    ctx.lineTo(cx - s * 0.42, cy + s * 0.42);
    ctx.lineTo(cx - s * 1.15, cy);
    ctx.lineTo(cx - s * 0.42, cy - s * 0.42);
    ctx.closePath();
    ctx.fillStyle = '#FFE14D';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.1, r * 0.08);
    ctx.stroke();
  } else if (type === 'vortex') {
    // Twin spiral vortex arcs
    ctx.strokeStyle = '#F0ABFC';
    ctx.lineWidth = Math.max(1.8, r * 0.15);
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.88, 0.2, Math.PI * 1.25);
    ctx.stroke();
    ctx.strokeStyle = '#00F0FF';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.52, Math.PI + 0.2, Math.PI * 2.25);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'chrono') {
    // Clock dial +5s crystal
    ctx.strokeStyle = '#7DD3FC';
    ctx.lineWidth = Math.max(1.5, r * 0.13);
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.55);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + s * 0.52, cy + s * 0.22);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Pre-renders a crisp glossy Vaporwave 3D crystal sphere onto a tiny offscreen canvas
 * so drawing all 200 balls takes < 0.3ms per frame on mobile GPUs!
 */
function buildBallSprite(
  entry: BallPaletteEntry,
  cellSize: number,
  dpr: number,
  showPatterns: boolean,
  special?: SpecialBallType,
): HTMLCanvasElement {
  const pxSize = Math.max(16, Math.ceil(cellSize * dpr));
  const canvas = document.createElement('canvas');
  canvas.width = pxSize;
  canvas.height = pxSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const cx = pxSize * 0.5;
  const cy = pxSize * 0.5;
  const r = pxSize * 0.43;

  // Soft outer rim shadow
  ctx.save();
  ctx.fillStyle = 'rgba(4, 1, 14, 0.52)';
  ctx.beginPath();
  ctx.arc(cx, cy + pxSize * 0.04, r * 1.02, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Main 3D volumetric sphere gradient
  const bodyGrad = ctx.createRadialGradient(
    cx - r * 0.22,
    cy - r * 0.24,
    r * 0.06,
    cx,
    cy,
    r,
  );
  bodyGrad.addColorStop(0, entry.lightTop);
  bodyGrad.addColorStop(0.55, entry.hex);
  bodyGrad.addColorStop(0.88, entry.shadeBottom);
  bodyGrad.addColorStop(1, 'rgba(6, 2, 18, 0.85)');

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Top-left glossy specular crescent
  ctx.save();
  ctx.translate(cx - r * 0.24, cy - r * 0.34);
  ctx.rotate(-0.35);
  const specGrad = ctx.createLinearGradient(0, -r * 0.24, 0, r * 0.22);
  specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
  specGrad.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
  ctx.fillStyle = specGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.42, r * 0.23, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Bottom-right neon bounce rim light
  const rimGrad = ctx.createRadialGradient(
    cx + r * 0.36,
    cy + r * 0.42,
    0,
    cx + r * 0.36,
    cy + r * 0.42,
    r * 0.55,
  );
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
  rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = rimGrad;
  ctx.fill();

  // Crisp subtle specular edge
  ctx.strokeStyle = special
    ? SPECIAL_BALL_META[special].accent
    : 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = special ? Math.max(1.8, pxSize * 0.055) : Math.max(1, pxSize * 0.02);
  ctx.beginPath();
  ctx.arc(cx, cy, r - ctx.lineWidth * 0.5, 0, Math.PI * 2);
  ctx.stroke();

  if (special) {
    drawSpecialIcon(ctx, special, cx, cy, r);
  } else if (showPatterns) {
    drawCanvasGlyph(ctx, entry.id, cx, cy, r);
  }

  return canvas;
}

function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  bolt: FxBolt,
  progress: number,
) {
  const dx = bolt.x2 - bolt.x1;
  const dy = bolt.y2 - bolt.y1;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const segments = Math.max(5, Math.min(9, Math.round(dist / 36)));
  const phase = Math.floor(progress * 4);

  const pts: Array<[number, number]> = [[bolt.x1, bolt.y1]];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const pseudo =
      Math.sin(bolt.seed * 12.9898 + i * 78.233 + phase * 31.7) * 43758.5453;
    const jitter = (pseudo - Math.floor(pseudo) - 0.5) * 2;
    const amp = Math.min(20, dist * 0.16) * (1 - Math.abs(t - 0.5) * 1.1);
    pts.push([
      bolt.x1 + dx * t + nx * jitter * amp,
      bolt.y1 + dy * t + ny * jitter * amp,
    ]);
  }
  pts.push([bolt.x2, bolt.y2]);

  const flicker =
    progress < 0.2
      ? 1
      : progress < 0.34
        ? 0.55
        : Math.max(0, 1 - (progress - 0.25) / 0.75);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);

  ctx.globalAlpha = flicker * 0.36;
  ctx.strokeStyle = bolt.color;
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.globalAlpha = flicker * 0.9;
  ctx.lineWidth = 3.8;
  ctx.stroke();

  ctx.globalAlpha = flicker;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, h * 0.5, w * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export const VaporwaveBoardCanvas = forwardRef<
  VaporwaveCanvasHandle,
  VaporwaveBoardCanvasProps
>(function VaporwaveBoardCanvas(
  {
    gameId,
    board,
    palette,
    cellSize,
    showPatterns,
    isInfinite,
    selectedKeys,
    hintKeys,
    onCellTap,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spriteCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const ballsMapRef = useRef<Map<number, VisualBall>>(new Map());
  const lastGameIdRef = useRef<string>('');

  const particlesRef = useRef<FxParticle[]>([]);
  const wavesRef = useRef<FxWave[]>([]);
  const flashesRef = useRef<FxFlash[]>([]);
  const boltsRef = useRef<FxBolt[]>([]);
  const beamsRef = useRef<FxBeam[]>([]);
  const tintsRef = useRef<FxScreenTint[]>([]);
  const popupsRef = useRef<FxPopup[]>([]);

  const rafIdRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const seedCounterRef = useRef<number>(1);
  const startLoopRef = useRef<() => void>(() => {});

  const { cols, rows } = getDimensionsFromBoard(board);
  const boardW = cols * cellSize;
  const boardH = rows * cellSize;

  // Store latest reactive render inputs in refs so the RAF loop reads fresh data with zero rebinds
  const stateRef = useRef({
    cols,
    rows,
    cellSize,
    boardW,
    boardH,
    palette,
    showPatterns,
    selectedKeys,
    hintKeys,
  });

  useEffect(() => {
    stateRef.current = {
      cols,
      rows,
      cellSize,
      boardW,
      boardH,
      palette,
      showPatterns,
      selectedKeys,
      hintKeys,
    };
  }, [
    cols,
    rows,
    cellSize,
    boardW,
    boardH,
    palette,
    showPatterns,
    selectedKeys,
    hintKeys,
  ]);

  // Rebuild cached offscreen 3D sphere sprites ONLY when palette, cellSize, or showPatterns changes
  useEffect(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cache = new Map<string, HTMLCanvasElement>();
    const specials: Array<SpecialBallType | undefined> = [
      undefined,
      'bomb',
      'laser',
      'infect',
      'prism',
      'vortex',
      'chrono',
    ];
    for (const entry of palette) {
      for (const sp of specials) {
        const key = sp ? `${entry.id}_${sp}` : `${entry.id}`;
        cache.set(key, buildBallSprite(entry, cellSize, dpr, showPatterns, sp));
      }
    }
    spriteCacheRef.current = cache;

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = Math.max(1, Math.round(boardW * dpr));
      canvas.height = Math.max(1, Math.round(boardH * dpr));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
    startLoopRef.current();
  }, [palette, cellSize, boardW, boardH, showPatterns]);

  // Synchronize React board matrix into smooth visual physics entities (preserving IDs!)
  useEffect(() => {
    const map = ballsMapRef.current;
    const isFreshGame = lastGameIdRef.current !== gameId;
    if (isFreshGame) {
      map.clear();
      lastGameIdRef.current = gameId;
    }

    const nextIds = new Set<number>();
    // Count new balls per column so Infinite top-drop spawns stagger smoothly above the top edge!
    const newCountPerCol = new Int32Array(cols);
    if (!isFreshGame) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = board[r][c];
          if (cell && !map.has(cell.id)) {
            newCountPerCol[c]++;
          }
        }
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        nextIds.add(cell.id);
        const existing = map.get(cell.id);
        if (existing) {
          const mutated =
            existing.color !== cell.color || existing.special !== cell.special;
          existing.targetX = c;
          existing.targetY = r;
          existing.color = cell.color;
          existing.special = cell.special;
          if (mutated) {
            existing.popBoost = 0.28;
          }
        } else {
          // Newly generated ball (top drop in Infinite mode, or instant placement on fresh game)
          const startY =
            !isFreshGame && isInfinite
              ? r - Math.max(1.5, newCountPerCol[c] + 0.65)
              : r;
          map.set(cell.id, {
            id: cell.id,
            color: cell.color,
            special: cell.special,
            x: c,
            y: startY,
            targetX: c,
            targetY: r,
            vy: 0,
            scale: 1,
            popBoost: 0,
          });
        }
      }
    }

    for (const id of map.keys()) {
      if (!nextIds.has(id)) {
        map.delete(id);
      }
    }

    startLoopRef.current();
  }, [gameId, board, cols, rows, isInfinite]);

  // Kick redraw when selection or hint changes
  useEffect(() => {
    startLoopRef.current();
  }, [selectedKeys, hintKeys]);

  // Core 60/120 FPS render & physics loop (zero idle CPU when settled!)
  useEffect(() => {
    const startLoop = () => {
      if (rafIdRef.current !== null) return;
      lastTimeRef.current = performance.now();

      const tick = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000));
        lastTimeRef.current = now;

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) {
          rafIdRef.current = null;
          return;
        }

        const {
          cols: cCount,
          rows: rCount,
          cellSize: cs,
          boardW: w,
          boardH: h,
          palette: pal,
          selectedKeys: selKeys,
          hintKeys: hKeys,
        } = stateRef.current;
        const sprites = spriteCacheRef.current;
        const balls = ballsMapRef.current;

        ctx.clearRect(0, 0, w, h);

        // 1. Subtle Vaporwave grid lines
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.09)';
        ctx.beginPath();
        for (let c = 1; c < cCount; c++) {
          const gx = Math.floor(c * cs) + 0.5;
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 46, 151, 0.095)';
        ctx.beginPath();
        for (let r = 1; r < rCount; r++) {
          const gy = Math.floor(r * cs) + 0.5;
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
        }
        ctx.stroke();
        ctx.restore();

        // 2. Step physics & draw all active 3D balls via pre-rendered sprites (< 0.3ms!)
        let anyMoving = false;
        let anySpecial = false;
        const hasSelection = selKeys.size > 0;
        const hasHint = hKeys.size > 0;
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.0075);
        const slideLerp = 1 - Math.exp(-22 * dt);

        // Draw non-selected balls first, then selected/hinted on top
        const highlightedBalls: VisualBall[] = [];

        for (const ball of balls.values()) {
          if (ball.special) anySpecial = true;

          // Vertical spring-gravity fall
          if (ball.y < ball.targetY - 0.002) {
            ball.vy += GRAVITY_CELLS_PER_SEC2 * dt;
            ball.y += ball.vy * dt;
            if (ball.y >= ball.targetY) {
              ball.y = ball.targetY;
              // Crisp micro-bounce on hard landing
              if (ball.vy > 7) {
                ball.vy = -ball.vy * 0.16;
                ball.y = ball.targetY - 0.01;
              } else {
                ball.vy = 0;
              }
            }
            anyMoving = true;
          } else if (ball.vy !== 0) {
            ball.vy += GRAVITY_CELLS_PER_SEC2 * dt;
            ball.y += ball.vy * dt;
            if (ball.y >= ball.targetY) {
              ball.y = ball.targetY;
              ball.vy = 0;
            } else {
              anyMoving = true;
            }
          } else if (ball.y > ball.targetY + 0.002) {
            ball.y += (ball.targetY - ball.y) * slideLerp;
            if (Math.abs(ball.targetY - ball.y) < 0.005) ball.y = ball.targetY;
            else anyMoving = true;
          }

          // Horizontal column glide (Classic Futuriste 3D)
          if (Math.abs(ball.targetX - ball.x) > 0.002) {
            ball.x += (ball.targetX - ball.x) * slideLerp;
            if (Math.abs(ball.targetX - ball.x) < 0.005) ball.x = ball.targetX;
            else anyMoving = true;
          }

          // Contamination / mutation pop decay
          if (ball.popBoost > 0.004) {
            ball.popBoost *= Math.exp(-10 * dt);
            anyMoving = true;
          } else {
            ball.popBoost = 0;
          }

          const key = posKey(ball.targetY, ball.targetX);
          const isSel = selKeys.has(key);
          const isHint = hKeys.has(key);
          if (isSel || isHint) {
            highlightedBalls.push(ball);
            continue;
          }

          const spKey = ball.special ? `${ball.color}_${ball.special}` : `${ball.color}`;
          const sprite = sprites.get(spKey);
          if (!sprite) continue;

          const drawScale = 1 + ball.popBoost;
          const drawSize = cs * drawScale;
          const px = ball.x * cs + (cs - drawSize) * 0.5;
          const py = ball.y * cs + (cs - drawSize) * 0.5;

          if (hasSelection) {
            ctx.globalAlpha = 0.44;
          } else {
            ctx.globalAlpha = 1;
          }

          // Subtle rotating pulse aura behind special balls
          if (ball.special) {
            const spAccent = SPECIAL_BALL_META[ball.special].accent;
            ctx.save();
            ctx.globalAlpha = (hasSelection ? 0.25 : 0.42) + pulse * 0.25;
            ctx.strokeStyle = spAccent;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(
              ball.x * cs + cs * 0.5,
              ball.y * cs + cs * 0.5,
              cs * (0.44 + pulse * 0.045),
              0,
              Math.PI * 2,
            );
            ctx.stroke();
            ctx.restore();
          }

          ctx.drawImage(sprite, px, py, drawSize, drawSize);
        }

        // Draw selected & hinted balls brightly on top
        ctx.globalAlpha = 1;
        for (const ball of highlightedBalls) {
          const key = posKey(ball.targetY, ball.targetX);
          const isSel = selKeys.has(key);
          const spKey = ball.special ? `${ball.color}_${ball.special}` : `${ball.color}`;
          const sprite = sprites.get(spKey);
          if (!sprite) continue;

          const boost = isSel ? 1.07 + pulse * 0.04 : 1.02 + pulse * 0.07;
          const drawSize = cs * boost;
          const cx = ball.x * cs + cs * 0.5;
          const cy = ball.y * cs + cs * 0.5;
          const px = cx - drawSize * 0.5;
          const py = cy - drawSize * 0.5 - (isSel ? 1.2 : 0);

          // Glowing selection / hint halo
          ctx.save();
          ctx.strokeStyle = isSel ? '#ffffff' : '#00F0FF';
          ctx.lineWidth = isSel ? 2.2 : 2.4;
          ctx.globalAlpha = isSel ? 0.92 : 0.65 + pulse * 0.35;
          ctx.beginPath();
          ctx.arc(cx, cy - (isSel ? 1.2 : 0), drawSize * 0.45, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = isSel
            ? pal[ball.color]?.hex ?? '#00F0FF'
            : '#00F0FF';
          ctx.lineWidth = 5;
          ctx.globalAlpha = 0.28 + pulse * 0.2;
          ctx.stroke();
          ctx.restore();

          ctx.drawImage(sprite, px, py, drawSize, drawSize);
        }

        // 3. Additive Vaporwave Lighting & Explosions FX Layer
        const tints = tintsRef.current;
        const flashes = flashesRef.current;
        const waves = wavesRef.current;
        const beams = beamsRef.current;
        const bolts = boltsRef.current;
        const particles = particlesRef.current;

        const hasAdditive =
          tints.length > 0 ||
          flashes.length > 0 ||
          waves.length > 0 ||
          beams.length > 0 ||
          bolts.length > 0 ||
          particles.length > 0;

        if (hasAdditive) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';

          // Board-wide blast glow tint
          for (let i = tints.length - 1; i >= 0; i--) {
            const st = tints[i];
            st.age += dt;
            if (st.age >= st.life) {
              tints.splice(i, 1);
              continue;
            }
            const t = st.age / st.life;
            ctx.globalAlpha = (1 - t) * (1 - t) * st.intensity;
            ctx.fillStyle = st.color;
            ctx.fillRect(0, 0, w, h);
          }

          // Twin Laser Cross Beams (Horizontal + Vertical full-board plasma slices!)
          for (let i = beams.length - 1; i >= 0; i--) {
            const b = beams[i];
            b.age += dt;
            if (b.age >= b.life) {
              beams.splice(i, 1);
              continue;
            }
            const t = b.age / b.life;
            const alpha = Math.max(0, 1 - t);
            const thick = cs * (0.72 * (1 - t * 0.55));
            const by = (b.row + 0.5) * cs;
            const bx = (b.col + 0.5) * cs;

            // Outer neon beam
            ctx.globalAlpha = alpha * 0.52;
            ctx.fillStyle = b.color;
            ctx.fillRect(0, by - thick * 0.6, w, thick * 1.2);
            ctx.fillRect(bx - thick * 0.6, 0, thick * 1.2, h);

            // White-hot plasma core
            ctx.globalAlpha = alpha * 0.95;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, by - thick * 0.2, w, thick * 0.4);
            ctx.fillRect(bx - thick * 0.2, 0, thick * 0.4, h);
          }

          // Core detonation radial flashes
          for (let i = flashes.length - 1; i >= 0; i--) {
            const f = flashes[i];
            f.age += dt;
            if (f.age >= f.life) {
              flashes.splice(i, 1);
              continue;
            }
            const t = f.age / f.life;
            const easeOut = 1 - Math.pow(1 - t, 3);
            const radius = Math.max(4, f.maxRadius * (0.25 + easeOut * 0.95));
            const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, radius);
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(0.36, f.color);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.globalAlpha = (1 - t) * 0.9;
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(f.x, f.y, radius, 0, Math.PI * 2);
            ctx.fill();
          }

          // Double expanding shockwave rings
          for (let i = waves.length - 1; i >= 0; i--) {
            const wave = waves[i];
            if (wave.delay > 0) {
              wave.delay -= dt;
              continue;
            }
            wave.age += dt;
            if (wave.age >= wave.life) {
              waves.splice(i, 1);
              continue;
            }
            const t = wave.age / wave.life;
            const ease = 1 - Math.pow(1 - t, 3);
            const r = Math.max(4, wave.maxRadius * (0.18 + ease * 0.92));

            ctx.globalAlpha = (1 - t) * 0.92;
            ctx.strokeStyle = wave.color;
            ctx.lineWidth = Math.max(1, wave.lineWidth * (1 - t * 0.55));
            ctx.beginPath();
            ctx.arc(wave.x, wave.y, r, 0, Math.PI * 2);
            ctx.stroke();

            ctx.globalAlpha = (1 - t) * 0.28;
            ctx.lineWidth = wave.lineWidth * 3.1 * (1 - t * 0.5);
            ctx.stroke();
          }

          // Crackling plasma lightning bolts
          for (let i = bolts.length - 1; i >= 0; i--) {
            const bolt = bolts[i];
            bolt.age += dt;
            if (bolt.age >= bolt.life) {
              bolts.splice(i, 1);
              continue;
            }
            drawLightningBolt(ctx, bolt, bolt.age / bolt.life);
          }

          // High-velocity motion-streak sparks & glowing orbs
          const drag = Math.pow(0.06, dt);
          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.age += dt;
            if (p.age >= p.life) {
              particles.splice(i, 1);
              continue;
            }
            p.vx *= drag;
            p.vy = p.vy * drag + 92 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;

            const t = p.age / p.life;
            const alpha = 1 - t * t;

            if (p.kind === 'spark') {
              const tailX = p.x - p.vx * 0.032;
              const tailY = p.y - p.vy * 0.032;
              ctx.globalAlpha = alpha;
              ctx.strokeStyle = p.color;
              ctx.lineWidth = Math.max(1.2, p.size * (1 - t * 0.45));
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(tailX, tailY);
              ctx.lineTo(p.x, p.y);
              ctx.stroke();
            } else {
              const r = Math.max(1.2, p.size * (1 - t * 0.65));
              ctx.globalAlpha = alpha * 0.38;
              ctx.fillStyle = p.color;
              ctx.beginPath();
              ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2);
              ctx.fill();

              ctx.globalAlpha = alpha;
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(p.x, p.y, r * 0.72, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          ctx.restore();
        }

        // 4. Crisp Anti-Overlap Canvas Score & Ability Popups
        const popups = popupsRef.current;
        if (popups.length > 0) {
          ctx.save();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          for (let i = popups.length - 1; i >= 0; i--) {
            const pop = popups[i];
            pop.age += dt;
            if (pop.age >= pop.life) {
              popups.splice(i, 1);
              continue;
            }
            const t = pop.age / pop.life;
            const alpha =
              t < 0.14 ? t / 0.14 : t > 0.74 ? Math.max(0, (1 - t) / 0.26) : 1;
            const rise = (1 - Math.pow(1 - t, 2.2)) * 34;
            const scale = t < 0.16 ? 0.75 + (t / 0.16) * 0.32 : 1.07 - Math.min(0.07, (t - 0.16) * 0.2);

            const px = pop.x;
            const py = pop.y - rise;

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(px, py);
            ctx.scale(scale, scale);

            const ptFontSize = pop.isBig ? 21 : 17;
            ctx.font = `800 ${ptFontSize}px Inter, system-ui, -apple-system, sans-serif`;

            // Dark crisp outline for instant readability over bright neon balls
            ctx.lineWidth = 4;
            ctx.strokeStyle = 'rgba(7, 3, 20, 0.9)';
            ctx.strokeText(pop.pointsText, 0, 0);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(pop.pointsText, 0, 0);

            if (pop.label) {
              ctx.font = '800 10px Inter, system-ui, -apple-system, sans-serif';
              const textW = ctx.measureText(pop.label).width;
              const pillW = textW + 16;
              const pillH = 18;
              const pillY = ptFontSize * 0.55 + 3;

              drawRoundedPill(ctx, -pillW * 0.5, pillY, pillW, pillH, 9);
              ctx.fillStyle = 'rgba(11, 4, 28, 0.92)';
              ctx.fill();
              ctx.lineWidth = 1.4;
              ctx.strokeStyle = pop.color;
              ctx.stroke();

              ctx.fillStyle = '#f8f5ff';
              ctx.fillText(pop.label, 0, pillY + pillH * 0.5 + 0.5);
            }
            ctx.restore();
          }

          ctx.restore();
        }

        const needsNextFrame =
          anyMoving ||
          hasSelection ||
          hasHint ||
          anySpecial ||
          particles.length > 0 ||
          waves.length > 0 ||
          flashes.length > 0 ||
          bolts.length > 0 ||
          beams.length > 0 ||
          tints.length > 0 ||
          popups.length > 0;

        if (needsNextFrame) {
          rafIdRef.current = window.requestAnimationFrame(tick);
        } else {
          rafIdRef.current = null;
        }
      };

      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    startLoopRef.current = startLoop;
    startLoop();

    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      spawnFx(payload: VaporwaveFxPayload) {
        const { cellSize: cs, boardW: w, boardH: h } = stateRef.current;
        const cx = payload.epicenterCol * cs;
        const cy = payload.epicenterRow * cs;
        const isMega =
          payload.groupSize >= 6 ||
          payload.chainDepth >= 1 ||
          payload.streak >= 5 ||
          (payload.triggeredSpecials?.length ?? 0) > 0;

        // Core blast flash
        flashesRef.current.push({
          x: cx,
          y: cy,
          color: payload.brightColor,
          maxRadius:
            cs *
            Math.min(4.4, (isMega ? 1.9 : 1.15) + payload.groupSize * 0.14),
          age: 0,
          life: isMega ? 0.3 : 0.22,
        });

        // Double neon shockwaves
        const waveRadius =
          cs *
          Math.min(
            5.0,
            (isMega ? 1.85 : 1.25) +
              payload.groupSize * 0.17 +
              payload.chainDepth * 0.35,
          );
        wavesRef.current.push({
          x: cx,
          y: cy,
          color: payload.mainColor,
          maxRadius: waveRadius,
          age: 0,
          life: 0.42,
          lineWidth: isMega ? 3.5 : 2.3,
          delay: 0,
        });
        if (isMega) {
          wavesRef.current.push({
            x: cx,
            y: cy,
            color: payload.brightColor,
            maxRadius: waveRadius * 1.4,
            age: 0,
            life: 0.48,
            lineWidth: 2,
            delay: 0.045,
          });
          tintsRef.current.push({
            color: payload.mainColor,
            age: 0,
            life: 0.24,
            intensity: payload.chainDepth >= 1 ? 0.22 : 0.14,
          });
        }

        // Chain lightning arc from previous wave epicenter
        if (payload.arcFrom) {
          boltsRef.current.push({
            x1: payload.arcFrom.col * cs,
            y1: payload.arcFrom.row * cs,
            x2: cx,
            y2: cy,
            color: payload.mainColor,
            age: 0,
            life: 0.38,
            seed: seedCounterRef.current++,
          });
        }

        // Special-ability signature VFX!
        if (payload.triggeredSpecials) {
          for (const sp of payload.triggeredSpecials) {
            const sx = (sp.col + 0.5) * cs;
            const sy = (sp.row + 0.5) * cs;
            const accent = SPECIAL_BALL_META[sp.type].accent;

            if (sp.type === 'laser') {
              beamsRef.current.push({
                row: sp.row,
                col: sp.col,
                color: '#00F0FF',
                age: 0,
                life: 0.36,
              });
            } else if (sp.type === 'infect') {
              wavesRef.current.push({
                x: sx,
                y: sy,
                color: '#39FF14',
                maxRadius: cs * 3.4,
                age: 0,
                life: 0.52,
                lineWidth: 4,
                delay: 0,
              });
            } else if (sp.type === 'prism') {
              ['#00F0FF', '#FF2E97', '#FFE14D'].forEach((c, idx) => {
                wavesRef.current.push({
                  x: sx,
                  y: sy,
                  color: c,
                  maxRadius: cs * (2.6 + idx * 0.9),
                  age: 0,
                  life: 0.48,
                  lineWidth: 3,
                  delay: idx * 0.04,
                });
              });
            } else if (sp.type === 'vortex') {
              // Converging lightning arcs from destroyed matching balls to vortex epicenter
              const arcTargets = payload.balls.slice(0, 10);
              for (const b of arcTargets) {
                boltsRef.current.push({
                  x1: (b.col + 0.5) * cs,
                  y1: (b.row + 0.5) * cs,
                  x2: sx,
                  y2: sy,
                  color: accent,
                  age: 0,
                  life: 0.36,
                  seed: seedCounterRef.current++,
                });
              }
            } else if (sp.type === 'bomb' || sp.type === 'chrono') {
              wavesRef.current.push({
                x: sx,
                y: sy,
                color: accent,
                maxRadius: cs * 3.1,
                age: 0,
                life: 0.45,
                lineWidth: 4,
                delay: 0,
              });
            }
          }
        }

        // Particles (sparks + orbs)
        const sampled =
          payload.balls.length > 14 ? payload.balls.slice(0, 14) : payload.balls;
        const perBall = isMega
          ? sampled.length > 8
            ? 3
            : 4
          : sampled.length > 6
            ? 2
            : 3;

        const particles = particlesRef.current;
        for (const b of sampled) {
          const bx = (b.col + 0.5) * cs;
          const by = (b.row + 0.5) * cs;
          for (let i = 0; i < perBall; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = isMega
              ? 170 + Math.random() * 255
              : 105 + Math.random() * 160;
            const isSpark = i % 2 === 0;
            particles.push({
              x: bx,
              y: by,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed - (isMega ? 35 : 18),
              color: isSpark && Math.random() > 0.55 ? '#ffffff' : b.color,
              size: isSpark ? 2.2 + Math.random() * 1.8 : 2.5 + Math.random() * 2.3,
              age: 0,
              life: 0.34 + Math.random() * 0.2,
              kind: isSpark ? 'spark' : 'orb',
            });
          }
        }
        if (particles.length > MAX_PARTICLES) {
          particles.splice(0, particles.length - MAX_PARTICLES);
        }

        // Anti-overlap floating popup on Canvas!
        if (payload.pointsText || payload.label) {
          const popups = popupsRef.current;
          let px = Math.min(w - 72, Math.max(72, cx));
          let py = Math.min(h - 38, Math.max(36, cy));
          // Stagger cleanly away from any recent overlapping popup
          for (const existing of popups) {
            if (Math.abs(existing.x - px) < 92 && Math.abs(existing.y - py) < 42) {
              py = Math.max(34, existing.y - 44);
              if (py <= 36) {
                py = Math.min(h - 36, existing.y + 44);
              }
            }
          }
          popups.push({
            x: px,
            y: py,
            pointsText: payload.pointsText,
            label: payload.label,
            color: payload.mainColor,
            isBig: isMega,
            age: 0,
            life: isMega ? 0.96 : 0.82,
          });
          if (popups.length > 4) {
            popups.shift();
          }
        }

        // Extra "+5 SEC !" chrono popup if a Chrono crystal fired
        if (payload.timeBonusSec && payload.timeBonusSec > 0) {
          popupsRef.current.push({
            x: Math.min(w - 64, Math.max(64, cx)),
            y: Math.max(34, cy - 42),
            pointsText: `+${payload.timeBonusSec} s`,
            label: 'CRISTAL CHRONO',
            color: '#38BDF8',
            isBig: true,
            age: 0,
            life: 1.05,
          });
        }

        startLoopRef.current();
      },

      spawnFirework(payload: FireworkPayload) {
        const { cellSize: cs } = stateRef.current;
        const cx = payload.col * cs;
        const cy = payload.row * cs;
        flashesRef.current.push({
          x: cx,
          y: cy,
          color: payload.color,
          maxRadius: cs * 2.4,
          age: 0,
          life: 0.34,
        });
        wavesRef.current.push({
          x: cx,
          y: cy,
          color: payload.color,
          maxRadius: cs * 3.5,
          age: 0,
          life: 0.48,
          lineWidth: 3,
          delay: 0,
        });
        const particles = particlesRef.current;
        for (let i = 0; i < 20; i++) {
          const angle = (Math.PI * 2 * i) / 20 + Math.random() * 0.18;
          const speed = 150 + Math.random() * 210;
          particles.push({
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            color: i % 3 === 0 ? '#ffffff' : payload.color,
            size: 2.5 + Math.random() * 2,
            age: 0,
            life: 0.45 + Math.random() * 0.2,
            kind: i % 2 === 0 ? 'spark' : 'orb',
          });
        }
        if (particles.length > MAX_PARTICLES) {
          particles.splice(0, particles.length - MAX_PARTICLES);
        }
        startLoopRef.current();
      },

      clearFx() {
        particlesRef.current = [];
        wavesRef.current = [];
        flashesRef.current = [];
        boltsRef.current = [];
        beamsRef.current = [];
        tintsRef.current = [];
        popupsRef.current = [];
        startLoopRef.current();
      },
    }),
    [],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const col = Math.floor(x / cellSize);
    const row = Math.floor(y / cellSize);
    if (row >= 0 && row < rows && col >= 0 && col < cols) {
      onCellTap(row, col);
    }
  };

  return (
    <canvas
      id="samegame-board"
      ref={canvasRef}
      className="vaporwave-board-canvas"
      style={{ width: boardW, height: boardH }}
      onPointerDown={handlePointerDown}
      role="grid"
      aria-label={`Grille SameGame ${cols} colonnes par ${rows} lignes`}
      data-renderer="canvas-60fps"
      data-selected-count={selectedKeys.size}
      data-hint-count={hintKeys.size}
    />
  );
});
