export const BOARD_COLS = 20;
export const BOARD_ROWS = 10;
export const TOTAL_CELLS = BOARD_COLS * BOARD_ROWS;
export const CLEAR_BOARD_BONUS = 1000;

export type BoardLayout = 'landscape' | 'portrait';
export type ColorCount = 3 | 4 | 5;
export type ColorId = 0 | 1 | 2 | 3 | 4;

export interface BoardDimensions {
  readonly cols: number;
  readonly rows: number;
}

export function getBoardDimensions(layout: BoardLayout = 'landscape'): BoardDimensions {
  if (layout === 'portrait') {
    return { cols: 10, rows: 20 };
  }
  return { cols: 20, rows: 10 };
}

export function getDimensionsFromBoard(board: Board): BoardDimensions {
  const rows = board.length;
  const cols = rows > 0 ? board[0].length : 0;
  return { cols, rows };
}

export type SpecialBallType =
  | 'bomb'
  | 'laser'
  | 'infect'
  | 'prism'
  | 'vortex'
  | 'chrono';

export interface Ball {
  readonly id: number;
  readonly color: ColorId;
  readonly special?: SpecialBallType;
}

export type Cell = Ball | null;

/**
 * 2D grid indexed as board[row][col], where row 0 is the top
 * and row rows - 1 is the bottom.
 * Supports 20x10 (landscape Psion Revo) and 10x20 (portrait mobile).
 */
export type Board = Cell[][];

export interface Position {
  readonly row: number;
  readonly col: number;
}

export interface RemovedBall {
  readonly id: number;
  readonly color: ColorId;
  readonly row: number;
  readonly col: number;
  readonly special?: SpecialBallType;
}

export interface MoveResult {
  readonly board: Board;
  readonly removed: RemovedBall[];
  readonly groupSize: number;
  readonly movePoints: number;
  readonly bonusPoints: number;
  readonly totalPointsGained: number;
  readonly remainingBalls: number;
  readonly isGameOver: boolean;
  readonly isBoardCleared: boolean;
}

const ORTHOGONAL_DIRS: readonly [number, number][] = [
  [-1, 0], // haut
  [1, 0],  // bas
  [0, -1], // gauche
  [0, 1],  // droite
];

/**
 * Generates a fresh 200-cell board (20x10 landscape or 10x20 portrait)
 * with random colors in [0, colorCount - 1].
 * Guarantees at least one valid move exists on the generated board.
 */
export function createBoard(
  colorCount: ColorCount = 4,
  layout: BoardLayout = 'landscape',
  rng: () => number = Math.random,
): Board {
  const { cols, rows } = getBoardDimensions(layout);
  let attempt = 0;
  while (attempt < 50) {
    attempt++;
    let nextId = 1;
    const board: Board = [];
    for (let r = 0; r < rows; r++) {
      const row: Cell[] = [];
      for (let c = 0; c < cols; c++) {
        const color = Math.floor(rng() * colorCount) as ColorId;
        row.push({ id: nextId++, color });
      }
      board.push(row);
    }
    if (hasValidMoves(board)) {
      return board;
    }
  }

  // Fallback (statistically unreachable with 200 cells and <= 5 colors)
  let nextId = 1;
  const fallback: Board = [];
  for (let r = 0; r < rows; r++) {
    const row: Cell[] = [];
    for (let c = 0; c < cols; c++) {
      row.push({
        id: nextId++,
        color: (c < 2 && r === 0 ? 0 : ((r + c) % colorCount)) as ColorId,
      });
    }
    fallback.push(row);
  }
  return fallback;
}

/**
 * Deep-clones a board matrix (Ball objects themselves are readonly/immutable).
 */
export function cloneBoard(board: Board): Board {
  return board.map((row) => row.slice());
}

/**
 * Returns true if coordinates are inside the given board dimensions.
 */
export function isInBounds(
  row: number,
  col: number,
  rows: number = BOARD_ROWS,
  cols: number = BOARD_COLS,
): boolean {
  return row >= 0 && row < rows && col >= 0 && col < cols;
}

/**
 * Exact Psion SameGame scoring formula: (n - 2)^2 for n >= 2.
 */
export function calculateGroupScore(groupSize: number): number {
  if (groupSize < 2) {
    return 0;
  }
  const diff = groupSize - 2;
  return diff * diff;
}

/**
 * Breadth-First Search (BFS) finding all orthogonally connected balls
 * sharing the same color as (startRow, startCol).
 * Returns an empty array if the cell is empty or out of bounds.
 */
export function findConnectedGroup(
  board: Board,
  startRow: number,
  startCol: number,
): Position[] {
  const { cols, rows } = getDimensionsFromBoard(board);
  if (!isInBounds(startRow, startCol, rows, cols)) {
    return [];
  }
  const startCell = board[startRow][startCol];
  if (!startCell) {
    return [];
  }

  const targetColor = startCell.color;
  const visited = new Uint8Array(rows * cols);
  const queue: Position[] = [{ row: startRow, col: startCol }];
  const group: Position[] = [];
  visited[startRow * cols + startCol] = 1;

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    group.push(current);

    for (const [dr, dc] of ORTHOGONAL_DIRS) {
      const nr = current.row + dr;
      const nc = current.col + dc;
      if (!isInBounds(nr, nc, rows, cols)) continue;
      const idx = nr * cols + nc;
      if (visited[idx]) continue;
      const neighbor = board[nr][nc];
      if (neighbor && neighbor.color === targetColor) {
        visited[idx] = 1;
        queue.push({ row: nr, col: nc });
      }
    }
  }

  return group;
}

/**
 * Applies vertical gravity within each column:
 * balls fall downward to fill empty spaces underneath them.
 */
export function applyGravity(board: Board): Board {
  const { cols, rows } = getDimensionsFromBoard(board);
  const next: Board = Array.from({ length: rows }, () =>
    Array<Cell>(cols).fill(null),
  );

  for (let col = 0; col < cols; col++) {
    let writeRow = rows - 1;
    for (let row = rows - 1; row >= 0; row--) {
      const cell = board[row][col];
      if (cell !== null) {
        next[writeRow][col] = cell;
        writeRow--;
      }
    }
  }

  return next;
}

/**
 * Shifts non-empty columns to the left so that any completely empty column
 * is closed and all empty columns gather on the right.
 * Assumes gravity has already been applied (or checks the entire column).
 */
export function shiftEmptyColumnsLeft(board: Board): Board {
  const { cols, rows } = getDimensionsFromBoard(board);
  const next: Board = Array.from({ length: rows }, () =>
    Array<Cell>(cols).fill(null),
  );

  let writeCol = 0;
  for (let col = 0; col < cols; col++) {
    let hasAnyBall = false;
    for (let row = 0; row < rows; row++) {
      if (board[row][col] !== null) {
        hasAnyBall = true;
        break;
      }
    }
    if (hasAnyBall) {
      for (let row = 0; row < rows; row++) {
        next[row][writeCol] = board[row][col];
      }
      writeCol++;
    }
  }

  return next;
}

/**
 * Counts the number of balls remaining on the board.
 */
export function countRemainingBalls(board: Board): number {
  const { cols, rows } = getDimensionsFromBoard(board);
  let count = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c] !== null) {
        count++;
      }
    }
  }
  return count;
}

/**
 * Detects whether at least one valid move (pair of orthogonally adjacent
 * balls of the same color) still exists on the board.
 */
export function hasValidMoves(board: Board): boolean {
  const { cols, rows } = getDimensionsFromBoard(board);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      if (c + 1 < cols) {
        const right = board[r][c + 1];
        if (right && right.color === cell.color) {
          return true;
        }
      }
      if (r + 1 < rows) {
        const down = board[r + 1][c];
        if (down && down.color === cell.color) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Executes a full move by removing the connected group at (row, col),
 * applying vertical gravity, shifting empty columns left, and computing
 * exact move score, clear-board bonus, and game-over state.
 * Returns null if the cell does not belong to a valid group (size < 2).
 */
export function executeMove(
  board: Board,
  row: number,
  col: number,
): MoveResult | null {
  const group = findConnectedGroup(board, row, col);
  if (group.length < 2) {
    return null;
  }

  const working = cloneBoard(board);
  const removed: RemovedBall[] = [];

  for (const pos of group) {
    const ball = working[pos.row][pos.col];
    if (ball) {
      removed.push({
        id: ball.id,
        color: ball.color,
        row: pos.row,
        col: pos.col,
      });
      working[pos.row][pos.col] = null;
    }
  }

  // Strict order: 1. vertical gravity, 2. left shift of empty columns
  const afterGravity = applyGravity(working);
  const afterShift = shiftEmptyColumnsLeft(afterGravity);

  const remainingBalls = countRemainingBalls(afterShift);
  const isBoardCleared = remainingBalls === 0;
  const isGameOver = isBoardCleared || !hasValidMoves(afterShift);
  const movePoints = calculateGroupScore(group.length);
  const bonusPoints = isBoardCleared ? CLEAR_BOARD_BONUS : 0;

  return {
    board: afterShift,
    removed,
    groupSize: group.length,
    movePoints,
    bonusPoints,
    totalPointsGained: movePoints + bonusPoints,
    remainingBalls,
    isGameOver,
    isBoardCleared,
  };
}

/**
 * Helper to create a position key string "row,col" for O(1) lookup in Sets.
 */
export function posKey(row: number, col: number): string {
  return `${row},${col}`;
}

/**
 * Finds the largest orthogonally connected valid group (size >= 2) on the board.
 * Used by the Futuristic mode tactical hint pulse button.
 */
export function findLargestGroup(board: Board): Position[] {
  const { cols, rows } = getDimensionsFromBoard(board);
  const visited = new Uint8Array(rows * cols);
  let best: Position[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (visited[idx]) continue;
      if (!board[r][c]) {
        visited[idx] = 1;
        continue;
      }
      const group = findConnectedGroup(board, r, c);
      for (const p of group) {
        visited[p.row * cols + p.col] = 1;
      }
      if (group.length >= 2 && group.length > best.length) {
        best = group;
      }
    }
  }

  return best;
}

/**
 * Finds the best nearby valid group (size >= minSize) to ignite during a
 * Futuristic 3D chain reaction, balancing proximity to the previous blast
 * epicenter with cluster size for dramatic cascading detonations.
 */
export function findChainReactionTarget(
  board: Board,
  epicenterRow: number,
  epicenterCol: number,
  minSize = 3,
): Position[] {
  const { cols, rows } = getDimensionsFromBoard(board);
  const visited = new Uint8Array(rows * cols);
  let bestGroup: Position[] = [];
  let bestScore = -Infinity;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (visited[idx]) continue;
      if (!board[r][c]) {
        visited[idx] = 1;
        continue;
      }
      const group = findConnectedGroup(board, r, c);
      for (const p of group) {
        visited[p.row * cols + p.col] = 1;
      }
      if (group.length < minSize) continue;

      let sumR = 0;
      let sumC = 0;
      for (const p of group) {
        sumR += p.row;
        sumC += p.col;
      }
      const meanR = sumR / group.length;
      const meanC = sumC / group.length;
      const dist = Math.hypot(meanR - epicenterRow, meanC - epicenterCol);
      // Prefer nearby medium-to-large clusters so the plasma arc jumps organically
      const score = group.length * 1.4 - dist * 1.1;
      if (score > bestScore) {
        bestScore = score;
        bestGroup = group;
      }
    }
  }

  return bestGroup;
}

export const BASE_COMBO_WINDOW_MS = 5000;
export const MIN_COMBO_WINDOW_MS = 1100;
const COMBO_WINDOW_DECAY_RATE = 0.89;

/**
 * Computes the combo timer window (ms) for a given combo streak in Futuristic 3D mode.
 * The higher the combo, the tighter the window (-11% per streak level),
 * down to a high-adrenaline floor of 1.1s so endless combos require real speed.
 */
export function getComboWindowMs(streak: number): number {
  if (streak <= 1) return BASE_COMBO_WINDOW_MS;
  const decayed =
    BASE_COMBO_WINDOW_MS * Math.pow(COMBO_WINDOW_DECAY_RATE, streak - 1);
  return Math.max(MIN_COMBO_WINDOW_MS, Math.round(decayed));
}

/* ==========================================================================
   INFINITE ARCADE MODE (Top-Drop Refill + 6 Special Power Balls)
   ========================================================================== */

export const INFINITE_MIN_DURATION_SEC = 30;
export const INFINITE_MAX_DURATION_SEC = 1200; // 20 minutes
export const INFINITE_DEFAULT_DURATION_SEC = 120; // 2 minutes
export const CHRONO_BONUS_SEC = 5;
const MAX_ACTIVE_SPECIALS = 11;

export interface SpecialBallMeta {
  readonly label: string;
  readonly shortDesc: string;
  readonly accent: string;
}

export const SPECIAL_BALL_META: Record<SpecialBallType, SpecialBallMeta> = {
  bomb: {
    label: 'Bombe Plasma',
    shortDesc: 'Explosion zone 3×3',
    accent: '#FF4B6E',
  },
  laser: {
    label: 'Rayon Croix',
    shortDesc: 'Vaporise ligne + colonne',
    accent: '#00F0FF',
  },
  infect: {
    label: 'Contamination',
    shortDesc: 'Convertit la zone 5×5 en sa couleur',
    accent: '#39FF14',
  },
  prism: {
    label: 'Fusion Prisme',
    shortDesc: 'Fusionne tous les groupes voisins',
    accent: '#FFE14D',
  },
  vortex: {
    label: 'Vortex Couleur',
    shortDesc: 'Détruit toute cette couleur',
    accent: '#D946EF',
  },
  chrono: {
    label: 'Cristal Chrono',
    shortDesc: 'Explosion 3×3 + 5 s',
    accent: '#38BDF8',
  },
};

export interface TriggeredSpecial {
  readonly type: SpecialBallType;
  readonly row: number;
  readonly col: number;
  readonly color: ColorId;
}

export interface InfiniteMoveResult {
  readonly board: Board;
  readonly removed: RemovedBall[];
  readonly contaminated: Position[];
  readonly triggeredSpecials: TriggeredSpecial[];
  readonly timeBonusSec: number;
  readonly groupSize: number;
  readonly movePoints: number;
  readonly wasContaminationOnly: boolean;
}

export function getNextBallId(board: Board): number {
  let maxId = 0;
  for (let r = 0; r < board.length; r++) {
    const row = board[r];
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (cell && cell.id > maxId) {
        maxId = cell.id;
      }
    }
  }
  return maxId + 1;
}

export function countSpecialBalls(board: Board): number {
  let count = 0;
  for (let r = 0; r < board.length; r++) {
    const row = board[r];
    for (let c = 0; c < row.length; c++) {
      if (row[c]?.special) count++;
    }
  }
  return count;
}

export function pickWeightedSpecial(
  rng: () => number = Math.random,
): SpecialBallType {
  const roll = rng();
  if (roll < 0.25) return 'bomb';
  if (roll < 0.46) return 'laser';
  if (roll < 0.67) return 'infect';
  if (roll < 0.81) return 'prism';
  if (roll < 0.92) return 'vortex';
  return 'chrono';
}

/**
 * Creates a fresh Infinite Mode board pre-seeded with 5 varied starter
 * special balls spread across the grid so special mechanics shine immediately.
 */
export function createInfiniteBoard(
  colorCount: ColorCount = 4,
  layout: BoardLayout = 'landscape',
  rng: () => number = Math.random,
): Board {
  const board = createBoard(colorCount, layout, rng);
  const { cols, rows } = getDimensionsFromBoard(board);
  const starters: SpecialBallType[] = ['bomb', 'laser', 'infect', 'prism', 'vortex'];
  const used = new Set<string>();

  for (let i = 0; i < starters.length; i++) {
    let r = Math.floor(((i + 0.5) / starters.length) * rows);
    let c = Math.floor(rng() * cols);
    let tries = 0;
    while (used.has(posKey(r, c)) && tries < 20) {
      r = Math.floor(rng() * rows);
      c = Math.floor(rng() * cols);
      tries++;
    }
    used.add(posKey(r, c));
    const existing = board[r][c];
    if (existing) {
      board[r][c] = { ...existing, special: starters[i] };
    }
  }

  return board;
}

function collectSpecialBlastPositions(
  board: Board,
  row: number,
  col: number,
  type: SpecialBallType,
  color: ColorId,
  comboStreak: number,
): Position[] {
  const { cols, rows } = getDimensionsFromBoard(board);
  const out: Position[] = [];
  const seen = new Set<string>();
  const add = (r: number, c: number) => {
    if (!isInBounds(r, c, rows, cols)) return;
    if (!board[r][c]) return;
    const k = posKey(r, c);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ row: r, col: c });
  };

  if (type === 'bomb' || type === 'chrono') {
    const radius = type === 'bomb' && comboStreak >= 8 ? 2 : 1;
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        add(row + dr, col + dc);
      }
    }
  } else if (type === 'laser') {
    for (let c = 0; c < cols; c++) add(row, c);
    for (let r = 0; r < rows; r++) add(r, col);
  } else if (type === 'vortex') {
    add(row, col);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (board[r][c]?.color === color) {
          add(r, c);
        }
      }
    }
  } else if (type === 'prism') {
    add(row, col);
    for (const [dr, dc] of ORTHOGONAL_DIRS) {
      const nr = row + dr;
      const nc = col + dc;
      if (isInBounds(nr, nc, rows, cols) && board[nr][nc]) {
        const grp = findConnectedGroup(board, nr, nc);
        for (const p of grp) add(p.row, p.col);
      }
    }
  } else if (type === 'infect') {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        add(row + dr, col + dc);
      }
    }
  }

  return out;
}

/**
 * Returns the highlighted preview cells when tapping a cell in Infinite mode
 * (in 2-tap mode). Special balls highlight their exact blast/contamination zone!
 */
export function previewInfiniteSelection(
  board: Board,
  row: number,
  col: number,
  comboStreak = 1,
): Position[] {
  const { cols, rows } = getDimensionsFromBoard(board);
  if (!isInBounds(row, col, rows, cols)) return [];
  const ball = board[row][col];
  if (!ball) return [];
  if (ball.special) {
    return collectSpecialBlastPositions(
      board,
      row,
      col,
      ball.special,
      ball.color,
      comboStreak,
    );
  }
  const group = findConnectedGroup(board, row, col);
  return group.length >= 2 ? group : [];
}

/**
 * Applies downward vertical gravity in every column (no left column shift)
 * and refills all top empty cells with newly generated balls falling from above.
 */
export function refillBoardFromTop(
  board: Board,
  colorCount: ColorCount,
  options?: {
    rewardCol?: number;
    rewardSpecial?: SpecialBallType;
    spawnSpecialChance?: number;
    rng?: () => number;
  },
): Board {
  const rng = options?.rng ?? Math.random;
  const spawnSpecialChance = options?.spawnSpecialChance ?? 0.062;
  const { cols, rows } = getDimensionsFromBoard(board);
  const afterGravity = applyGravity(board);
  let nextId = getNextBallId(afterGravity);
  let activeSpecials = countSpecialBalls(afterGravity);
  let rewardPlaced = false;

  for (let c = 0; c < cols; c++) {
    for (let r = rows - 1; r >= 0; r--) {
      if (afterGravity[r][c] === null) {
        const color = Math.floor(rng() * colorCount) as ColorId;
        let special: SpecialBallType | undefined;

        if (
          !rewardPlaced &&
          options?.rewardSpecial &&
          options.rewardCol === c
        ) {
          special = options.rewardSpecial;
          rewardPlaced = true;
          activeSpecials++;
        } else if (
          activeSpecials < MAX_ACTIVE_SPECIALS &&
          rng() < spawnSpecialChance
        ) {
          special = pickWeightedSpecial(rng);
          activeSpecials++;
        }

        afterGravity[r][c] = special
          ? { id: nextId++, color, special }
          : { id: nextId++, color };
      }
    }
  }

  // Deadlock protection: never let Infinite mode run out of moves before timer ends
  if (!hasValidMoves(afterGravity) && countSpecialBalls(afterGravity) === 0) {
    const midR = Math.floor(rows / 2);
    const midC = Math.floor(cols / 2);
    const b1 = afterGravity[midR][midC];
    if (b1) afterGravity[midR][midC] = { ...b1, special: 'bomb' };
    const b2 = afterGravity[Math.max(0, midR - 1)][Math.max(0, midC - 1)];
    if (b2) afterGravity[Math.max(0, midR - 1)][Math.max(0, midC - 1)] = { ...b2, special: 'infect' };
  }

  return afterGravity;
}

/**
 * Executes a move in Infinite Arcade mode:
 * - Tapping a Contamination ball (`infect`) mutates the 5×5 neighborhood into its color.
 * - Tapping any other special ball (`bomb`, `laser`, `prism`, `vortex`, `chrono`) or a
 *   valid normal group (>= 2) destroys all affected cells, chains into any special balls
 *   caught in the blast, then drops existing balls down and refills from the top.
 */
export function executeInfiniteMove(
  board: Board,
  row: number,
  col: number,
  colorCount: ColorCount,
  comboStreak = 1,
  rng: () => number = Math.random,
): InfiniteMoveResult | null {
  const { cols, rows } = getDimensionsFromBoard(board);
  if (!isInBounds(row, col, rows, cols)) return null;
  const startBall = board[row][col];
  if (!startBall) return null;

  // Special case 1: Direct activation of Contamination (`infect`)
  if (startBall.special === 'infect') {
    const working = cloneBoard(board);
    const targetColor = startBall.color;
    const contaminated: Position[] = [];
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const nr = row + dr;
        const nc = col + dc;
        if (!isInBounds(nr, nc, rows, cols)) continue;
        const cell = working[nr][nc];
        if (!cell) continue;
        if (nr === row && nc === col) {
          working[nr][nc] = { id: cell.id, color: targetColor };
          contaminated.push({ row: nr, col: nc });
        } else if (!cell.special) {
          working[nr][nc] = { id: cell.id, color: targetColor };
          contaminated.push({ row: nr, col: nc });
        }
      }
    }
    return {
      board: working,
      removed: [],
      contaminated,
      triggeredSpecials: [
        { type: 'infect', row, col, color: startBall.color },
      ],
      timeBonusSec: 0,
      groupSize: contaminated.length,
      movePoints: contaminated.length * 4,
      wasContaminationOnly: true,
    };
  }

  // Initial seed positions (either a special ability or a normal >=2 group)
  const initialSeeds: Position[] = startBall.special
    ? [{ row, col }]
    : findConnectedGroup(board, row, col);

  if (!startBall.special && initialSeeds.length < 2) {
    return null;
  }

  const destroyedKeys = new Set<string>();
  const triggeredKeys = new Set<string>();
  const triggeredSpecials: TriggeredSpecial[] = [];
  const queue: Position[] = [];
  let timeBonusSec = 0;

  const markDestroyed = (r: number, c: number) => {
    if (!isInBounds(r, c, rows, cols)) return;
    const cell = board[r][c];
    if (!cell) return;
    const k = posKey(r, c);
    if (!destroyedKeys.has(k)) {
      destroyedKeys.add(k);
      if (cell.special && !triggeredKeys.has(k)) {
        queue.push({ row: r, col: c });
      }
    }
  };

  for (const p of initialSeeds) {
    markDestroyed(p.row, p.col);
  }

  // Chained special cascade: any special ball caught inside a blast also fires!
  while (queue.length > 0) {
    const pos = queue.shift()!;
    const k = posKey(pos.row, pos.col);
    if (triggeredKeys.has(k)) continue;
    const cell = board[pos.row][pos.col];
    if (!cell?.special) continue;

    triggeredKeys.add(k);
    triggeredSpecials.push({
      type: cell.special,
      row: pos.row,
      col: pos.col,
      color: cell.color,
    });

    if (cell.special === 'chrono') {
      timeBonusSec += CHRONO_BONUS_SEC;
    }

    // If an infect ball is caught inside a blast, it pops a 3x3 bio-burst
    const effectiveType: SpecialBallType =
      cell.special === 'infect' ? 'bomb' : cell.special;
    const affected = collectSpecialBlastPositions(
      board,
      pos.row,
      pos.col,
      effectiveType,
      cell.color,
      comboStreak,
    );
    for (const p of affected) {
      markDestroyed(p.row, p.col);
    }
  }

  const working = cloneBoard(board);
  const removed: RemovedBall[] = [];
  for (const key of destroyedKeys) {
    const [rs, cs] = key.split(',');
    const r = Number(rs);
    const c = Number(cs);
    const cell = working[r][c];
    if (cell) {
      removed.push({
        id: cell.id,
        color: cell.color,
        row: r,
        col: c,
        special: cell.special,
      });
      working[r][c] = null;
    }
  }

  // Reward skilled large clears (>= 7 normal balls) with a fresh special ball dropping into that column
  const rewardSpecial: SpecialBallType | undefined =
    !startBall.special && initialSeeds.length >= 7
      ? pickWeightedSpecial(rng)
      : undefined;

  const refilled = refillBoardFromTop(working, colorCount, {
    rewardCol: col,
    rewardSpecial,
    rng,
  });

  // Score: Psion quadratic base + bonus per triggered special
  const baseScore = calculateGroupScore(removed.length);
  const specialBonus = triggeredSpecials.length * 35;

  return {
    board: refilled,
    removed,
    contaminated: [],
    triggeredSpecials,
    timeBonusSec,
    groupSize: removed.length,
    movePoints: baseScore + specialBonus,
    wasContaminationOnly: false,
  };
}


