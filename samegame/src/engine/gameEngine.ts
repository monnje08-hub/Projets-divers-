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

export interface Ball {
  readonly id: number;
  readonly color: ColorId;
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

