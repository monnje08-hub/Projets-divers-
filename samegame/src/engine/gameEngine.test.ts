import { describe, expect, it } from 'vitest';
import {
  BOARD_COLS,
  BOARD_ROWS,
  CLEAR_BOARD_BONUS,
  applyGravity,
  calculateGroupScore,
  countRemainingBalls,
  createBoard,
  executeMove,
  findConnectedGroup,
  findLargestGroup,
  hasValidMoves,
  shiftEmptyColumnsLeft,
  type Board,
  type ColorId,
} from './gameEngine';

function makeBoardFromPattern(lines: string[]): Board {
  let id = 1;
  const board: Board = Array.from({ length: BOARD_ROWS }, () =>
    Array(BOARD_COLS).fill(null),
  );
  // Align pattern to the bottom-left of the 20x10 board for easy test readability
  const rowOffset = BOARD_ROWS - lines.length;
  for (let r = 0; r < lines.length; r++) {
    const line = lines[r];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch !== '.' && ch !== ' ') {
        const color = Number(ch) as ColorId;
        board[rowOffset + r][c] = { id: id++, color };
      }
    }
  }
  return board;
}

describe('gameEngine - Psion Revo SameGame rules', () => {
  it('creates a 20x10 board with 200 balls within the selected color range', () => {
    for (const colorCount of [3, 4, 5] as const) {
      const board = createBoard(colorCount);
      expect(board.length).toBe(10);
      expect(board.every((row) => row.length === 20)).toBe(true);
      expect(countRemainingBalls(board)).toBe(200);
      for (const row of board) {
        for (const cell of row) {
          expect(cell).not.toBeNull();
          expect(cell!.color).toBeGreaterThanOrEqual(0);
          expect(cell!.color).toBeLessThan(colorCount);
        }
      }
    }
  });

  it('computes exact (n - 2)^2 scoring formula', () => {
    expect(calculateGroupScore(0)).toBe(0);
    expect(calculateGroupScore(1)).toBe(0);
    expect(calculateGroupScore(2)).toBe(0);
    expect(calculateGroupScore(3)).toBe(1);
    expect(calculateGroupScore(4)).toBe(4);
    expect(calculateGroupScore(6)).toBe(16);
    expect(calculateGroupScore(10)).toBe(64);
    expect(calculateGroupScore(20)).toBe(324);
  });

  it('finds orthogonally connected groups and ignores diagonals', () => {
    const board = makeBoardFromPattern([
      '010',
      '101',
      '010',
    ]);
    // Center '0' at bottom-2, col 1 has only diagonal 0s -> group size 1
    const group = findConnectedGroup(board, BOARD_ROWS - 2, 1);
    expect(group.length).toBe(1);

    const connectedBoard = makeBoardFromPattern([
      '00.',
      '.01',
      '.00',
    ]);
    const connected = findConnectedGroup(connectedBoard, BOARD_ROWS - 3, 0);
    expect(connected.length).toBe(5);
  });

  it('rejects single isolated balls and empty cells on executeMove', () => {
    const board = makeBoardFromPattern([
      '01',
      '10',
    ]);
    expect(executeMove(board, BOARD_ROWS - 1, 0)).toBeNull();
    expect(executeMove(board, 0, 0)).toBeNull();
  });

  it('applies vertical gravity preserving top-to-bottom order and ball IDs', () => {
    const board = makeBoardFromPattern([
      '2..',
      '1..',
      '... ',
      '3..',
    ]);
    const topId = board[BOARD_ROWS - 4][0]!.id;
    const midId = board[BOARD_ROWS - 3][0]!.id;
    const botId = board[BOARD_ROWS - 1][0]!.id;

    const after = applyGravity(board);
    expect(after[BOARD_ROWS - 1][0]?.id).toBe(botId);
    expect(after[BOARD_ROWS - 2][0]?.id).toBe(midId);
    expect(after[BOARD_ROWS - 3][0]?.id).toBe(topId);
    expect(after[BOARD_ROWS - 4][0]).toBeNull();
  });

  it('shifts columns left when entire columns become empty', () => {
    const board = makeBoardFromPattern([
      '0..1.2',
      '0..1.2',
    ]);
    const shifted = shiftEmptyColumnsLeft(board);
    expect(shifted[BOARD_ROWS - 1][0]?.color).toBe(0);
    expect(shifted[BOARD_ROWS - 1][1]?.color).toBe(1);
    expect(shifted[BOARD_ROWS - 1][2]?.color).toBe(2);
    expect(shifted[BOARD_ROWS - 1][3]).toBeNull();
  });

  it('applies gravity then column shift in strict order during executeMove', () => {
    // Clearing column 1 ('1's) leaves column 1 completely empty so col 2 ('2') shifts to col 1
    // and connects with col 0 ('2')!
    const board = makeBoardFromPattern([
      '.1.',
      '212',
    ]);
    const result = executeMove(board, BOARD_ROWS - 1, 1);
    expect(result).not.toBeNull();
    expect(result!.groupSize).toBe(2);
    expect(result!.movePoints).toBe(0);
    expect(result!.bonusPoints).toBe(0);
    expect(result!.remainingBalls).toBe(2);
    // The two '2' balls are now adjacent at col 0 and col 1!
    expect(result!.board[BOARD_ROWS - 1][0]?.color).toBe(2);
    expect(result!.board[BOARD_ROWS - 1][1]?.color).toBe(2);
    expect(result!.board[BOARD_ROWS - 1][2]).toBeNull();
    expect(result!.isGameOver).toBe(false);
    expect(hasValidMoves(result!.board)).toBe(true);
  });

  it('awards +1000 clear board bonus and ends game when last group is removed', () => {
    const board = makeBoardFromPattern([
      '000',
    ]);
    const result = executeMove(board, BOARD_ROWS - 1, 0);
    expect(result).not.toBeNull();
    expect(result!.groupSize).toBe(3);
    expect(result!.movePoints).toBe(1);
    expect(result!.bonusPoints).toBe(CLEAR_BOARD_BONUS);
    expect(result!.totalPointsGained).toBe(1001);
    expect(result!.remainingBalls).toBe(0);
    expect(result!.isBoardCleared).toBe(true);
    expect(result!.isGameOver).toBe(true);
  });

  it('detects game over without bonus when isolated balls remain', () => {
    const board = makeBoardFromPattern([
      '001',
      '230',
    ]);
    // Removing top-left '00' leaves '1' at col 2, '2' at col 0, '3' at col 1, '0' at col 2 -> no pairs
    const result = executeMove(board, BOARD_ROWS - 2, 0);
    expect(result).not.toBeNull();
    expect(result!.remainingBalls).toBe(4);
    expect(result!.isBoardCleared).toBe(false);
    expect(result!.bonusPoints).toBe(0);
    expect(result!.isGameOver).toBe(true);
  });

  it('supports vertical 10x20 portrait boards with exact gravity and column shift', () => {
    const portraitBoard = createBoard(4, 'portrait');
    expect(portraitBoard.length).toBe(20);
    expect(portraitBoard.every((row) => row.length === 10)).toBe(true);
    expect(countRemainingBalls(portraitBoard)).toBe(200);

    // Custom 10x20 board test: clear col 1 so col 2 shifts left to join col 0
    const custom: Board = Array.from({ length: 20 }, () => Array(10).fill(null));
    custom[18][1] = { id: 1, color: 1 };
    custom[19][1] = { id: 2, color: 1 };
    custom[19][0] = { id: 3, color: 2 };
    custom[19][2] = { id: 4, color: 2 };

    const res = executeMove(custom, 19, 1);
    expect(res).not.toBeNull();
    expect(res!.board.length).toBe(20);
    expect(res!.board[0].length).toBe(10);
    expect(res!.board[19][0]?.color).toBe(2);
    expect(res!.board[19][1]?.color).toBe(2);
    expect(res!.board[19][2]).toBeNull();
    expect(res!.isGameOver).toBe(false);

    // Clear final pair -> +1000 bonus
    const finalRes = executeMove(res!.board, 19, 0);
    expect(finalRes).not.toBeNull();
    expect(finalRes!.isBoardCleared).toBe(true);
    expect(finalRes!.bonusPoints).toBe(CLEAR_BOARD_BONUS);
  });

  it('finds the largest valid connected group for the hint helper', () => {
    const board = makeBoardFromPattern([
      '00..111',
      '23..1..',
    ]);
    const largest = findLargestGroup(board);
    expect(largest).toHaveLength(4);
    expect(board[largest[0].row][largest[0].col]?.color).toBe(1);
  });
});
