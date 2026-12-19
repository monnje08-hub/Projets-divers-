import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearHighScoresForMode,
  DEFAULT_PLAYER_NAME,
  getScoresForMode,
  loadHighScoreBoards,
  loadLastPlayerName,
  recordHighScore,
  updateHighScorePlayerName,
} from './storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('storage - per-mode Top 10 leaderboards & player names', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('keeps Top 10 leaderboards strictly separated by (colorCount, layout)', () => {
    recordHighScore({
      id: 'g1',
      score: 1200,
      dateIso: '2026-12-18T10:00:00.000Z',
      clearedBoard: false,
      colorCount: 3,
      remainingBalls: 4,
      layout: 'landscape',
      playerName: 'Éric',
    });

    recordHighScore({
      id: 'g2',
      score: 950,
      dateIso: '2026-12-18T10:05:00.000Z',
      clearedBoard: false,
      colorCount: 3,
      remainingBalls: 8,
      layout: 'portrait',
      playerName: 'Alice',
    });

    const { boards, rank } = recordHighScore({
      id: 'g3',
      score: 2100,
      dateIso: '2026-12-18T10:10:00.000Z',
      clearedBoard: true,
      colorCount: 4,
      remainingBalls: 0,
      layout: 'landscape',
      playerName: 'Paul',
    });

    expect(rank).toBe(1);
    expect(getScoresForMode(boards, 3, 'landscape')).toHaveLength(1);
    expect(getScoresForMode(boards, 3, 'landscape')[0].playerName).toBe('Éric');
    expect(getScoresForMode(boards, 3, 'portrait')).toHaveLength(1);
    expect(getScoresForMode(boards, 3, 'portrait')[0].playerName).toBe('Alice');
    expect(getScoresForMode(boards, 4, 'landscape')).toHaveLength(1);
    expect(getScoresForMode(boards, 4, 'landscape')[0].playerName).toBe('Paul');
    expect(getScoresForMode(boards, 5, 'portrait')).toHaveLength(0);
  });

  it('updates player name on a recorded Top 10 entry and remembers it', () => {
    const { rank } = recordHighScore({
      id: 'g10',
      score: 500,
      dateIso: '2026-12-18T11:00:00.000Z',
      clearedBoard: false,
      colorCount: 4,
      remainingBalls: 6,
      layout: 'portrait',
    });
    expect(rank).toBe(1);
    expect(getScoresForMode(loadHighScoreBoards(), 4, 'portrait')[0].playerName).toBe(
      DEFAULT_PLAYER_NAME,
    );

    const updated = updateHighScorePlayerName('g10', 4, 'portrait', '  Camille  ');
    expect(getScoresForMode(updated, 4, 'portrait')[0].playerName).toBe('Camille');
    expect(loadLastPlayerName()).toBe('Camille');
  });

  it('clears only the targeted mode bucket without affecting other modes', () => {
    recordHighScore({
      id: 'a',
      score: 400,
      dateIso: '2026-12-18T12:00:00.000Z',
      clearedBoard: false,
      colorCount: 3,
      remainingBalls: 5,
      layout: 'landscape',
      playerName: 'Léo',
    });
    recordHighScore({
      id: 'b',
      score: 800,
      dateIso: '2026-12-18T12:01:00.000Z',
      clearedBoard: false,
      colorCount: 4,
      remainingBalls: 3,
      layout: 'landscape',
      playerName: 'Léo',
    });

    const afterClear = clearHighScoresForMode(3, 'landscape');
    expect(getScoresForMode(afterClear, 3, 'landscape')).toHaveLength(0);
    expect(getScoresForMode(afterClear, 4, 'landscape')).toHaveLength(1);
  });

  it('separates Futuristic 3D combo scores from Classic Psion leaderboards', () => {
    recordHighScore({
      id: 'c1',
      score: 600,
      dateIso: '2026-12-19T12:00:00.000Z',
      clearedBoard: false,
      colorCount: 4,
      remainingBalls: 5,
      layout: 'portrait',
      variant: 'classic',
      playerName: 'Éric',
    });
    const { boards } = recordHighScore({
      id: 'f1',
      score: 1450,
      dateIso: '2026-12-19T12:05:00.000Z',
      clearedBoard: false,
      colorCount: 4,
      remainingBalls: 2,
      layout: 'portrait',
      variant: 'futuristic',
      maxCombo: 4,
      playerName: 'Éric',
    });

    expect(getScoresForMode(boards, 4, 'portrait', 'classic')).toHaveLength(1);
    expect(getScoresForMode(boards, 4, 'portrait', 'classic')[0].score).toBe(600);
    expect(getScoresForMode(boards, 4, 'portrait', 'futuristic')).toHaveLength(1);
    expect(getScoresForMode(boards, 4, 'portrait', 'futuristic')[0].maxCombo).toBe(4);
  });
});
