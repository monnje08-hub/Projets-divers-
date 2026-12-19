import {
  DEFAULT_CUSTOM_COLORS,
  isValidHexColor,
  type CustomColorsTuple,
} from '../constants/palette';
import type {
  RetroColorMode,
  RetroLcdTint,
} from '../constants/retroSprites';
import {
  INFINITE_DEFAULT_DURATION_SEC,
  INFINITE_MAX_DURATION_SEC,
  INFINITE_MIN_DURATION_SEC,
  type Board,
  type BoardLayout,
  type ColorCount,
} from './gameEngine';

export type TapMode = 'two-tap' | 'one-tap';
export type ThemeMode = 'light' | 'dark' | 'retro' | 'futuristic' | 'infinite';
export type OrientationMode = 'landscape' | 'portrait' | 'auto';
export type ScoreVariant = 'classic' | 'futuristic' | 'infinite';

export interface GameSettings {
  colorCount: ColorCount;
  tapMode: TapMode;
  showPatterns: boolean;
  theme: ThemeMode;
  soundEnabled: boolean;
  orientationMode: OrientationMode;
  customColors: CustomColorsTuple;
  retroColorMode: RetroColorMode;
  retroLcdTint: RetroLcdTint;
  infiniteDurationSec: number;
  specialBallsEnabled: boolean;
}

export type ScoreBucketKey =
  | `${ColorCount}_${BoardLayout}`
  | `f_${ColorCount}_${BoardLayout}`
  | `i_${ColorCount}_${BoardLayout}`;

export interface HighScoreEntry {
  id: string;
  playerName: string;
  score: number;
  dateIso: string;
  clearedBoard: boolean;
  colorCount: ColorCount;
  remainingBalls: number;
  layout: BoardLayout;
  variant?: ScoreVariant;
  maxCombo?: number;
  durationSec?: number;
}

export type HighScoreBoardMap = Partial<Record<ScoreBucketKey, HighScoreEntry[]>>;

export interface HistorySnapshot {
  board: Board;
  score: number;
  moveCount: number;
}

export interface SavedGameState {
  gameId: string;
  board: Board;
  layout: BoardLayout;
  score: number;
  colorCount: ColorCount;
  moveCount: number;
  isGameOver: boolean;
  isBoardCleared: boolean;
  history: HistorySnapshot[];
  variant?: ScoreVariant;
  maxCombo?: number;
  durationSec?: number;
  timeLeftSec?: number;
}

export const DEFAULT_PLAYER_NAME = 'Anonyme';
export const MAX_PLAYER_NAME_LENGTH = 18;

export function clampInfiniteDuration(seconds: unknown): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
    return INFINITE_DEFAULT_DURATION_SEC;
  }
  const rounded = Math.round(seconds);
  return Math.max(
    INFINITE_MIN_DURATION_SEC,
    Math.min(INFINITE_MAX_DURATION_SEC, rounded),
  );
}

export const DEFAULT_SETTINGS: GameSettings = {
  colorCount: 4,
  tapMode: 'two-tap',
  showPatterns: false,
  theme: 'light',
  soundEnabled: true,
  orientationMode: 'landscape',
  customColors: [...DEFAULT_CUSTOM_COLORS],
  retroColorMode: 'grayscale',
  retroLcdTint: 'neutral',
  infiniteDurationSec: INFINITE_DEFAULT_DURATION_SEC,
  specialBallsEnabled: false,
};

const KEYS = {
  SETTINGS: 'psion_samegame_settings_v1',
  HIGH_SCORES_V1: 'psion_samegame_highscores_v1',
  HIGH_SCORES_V2: 'psion_samegame_highscores_v2',
  LAST_PLAYER_NAME: 'psion_samegame_player_name_v1',
  SAVED_GAME: 'psion_samegame_state_v1',
} as const;

const MAX_HIGH_SCORES = 10;

export function getScoreBucketKey(
  colorCount: ColorCount,
  layout: BoardLayout,
  variant: ScoreVariant = 'classic',
): ScoreBucketKey {
  if (variant === 'infinite') {
    return `i_${colorCount}_${layout}`;
  }
  return variant === 'futuristic'
    ? `f_${colorCount}_${layout}`
    : `${colorCount}_${layout}`;
}

export function sanitizePlayerName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return DEFAULT_PLAYER_NAME;
  return trimmed.slice(0, MAX_PLAYER_NAME_LENGTH);
}

function isValidColorCount(value: unknown): value is ColorCount {
  return value === 3 || value === 4 || value === 5;
}

function isValidLayout(value: unknown): value is BoardLayout {
  return value === 'landscape' || value === 'portrait';
}

function inferBoardLayout(board: unknown): BoardLayout | null {
  if (!Array.isArray(board)) return null;
  const rows = board.length;
  if (rows !== 10 && rows !== 20) return null;
  const expectedCols = rows === 10 ? 20 : 10;

  for (const row of board) {
    if (!Array.isArray(row) || row.length !== expectedCols) return null;
    for (const cell of row) {
      if (cell !== null) {
        if (
          typeof cell !== 'object' ||
          typeof (cell as { id?: unknown }).id !== 'number' ||
          typeof (cell as { color?: unknown }).color !== 'number'
        ) {
          return false as unknown as null;
        }
      }
    }
  }
  return rows === 10 ? 'landscape' : 'portrait';
}

function sanitizeCustomColors(value: unknown): CustomColorsTuple {
  if (!Array.isArray(value) || value.length !== 5) {
    return [...DEFAULT_CUSTOM_COLORS];
  }
  return [0, 1, 2, 3, 4].map((i) =>
    isValidHexColor(value[i])
      ? value[i].toUpperCase()
      : DEFAULT_CUSTOM_COLORS[i],
  ) as CustomColorsTuple;
}

function sortAndTrimScores(entries: HighScoreEntry[]): HighScoreEntry[] {
  return [...entries]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.clearedBoard !== b.clearedBoard) return a.clearedBoard ? -1 : 1;
      return b.dateIso.localeCompare(a.dateIso);
    })
    .slice(0, MAX_HIGH_SCORES);
}

function normalizeScoreEntry(raw: unknown): HighScoreEntry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const item = raw as Partial<HighScoreEntry>;
  if (
    typeof item.id !== 'string' ||
    typeof item.score !== 'number' ||
    typeof item.dateIso !== 'string' ||
    typeof item.clearedBoard !== 'boolean'
  ) {
    return null;
  }
  return {
    id: item.id,
    playerName:
      typeof item.playerName === 'string' && item.playerName.trim()
        ? sanitizePlayerName(item.playerName)
        : DEFAULT_PLAYER_NAME,
    score: item.score,
    dateIso: item.dateIso,
    clearedBoard: item.clearedBoard,
    colorCount: isValidColorCount(item.colorCount) ? item.colorCount : 4,
    remainingBalls:
      typeof item.remainingBalls === 'number' ? item.remainingBalls : 0,
    layout: isValidLayout(item.layout) ? item.layout : 'landscape',
    variant:
      item.variant === 'infinite'
        ? 'infinite'
        : item.variant === 'futuristic'
          ? 'futuristic'
          : 'classic',
    maxCombo: typeof item.maxCombo === 'number' ? item.maxCombo : undefined,
    durationSec:
      typeof item.durationSec === 'number' ? item.durationSec : undefined,
  };
}

function persistScoreMap(map: HighScoreBoardMap): void {
  try {
    localStorage.setItem(KEYS.HIGH_SCORES_V2, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function loadLastPlayerName(): string {
  try {
    const raw = localStorage.getItem(KEYS.LAST_PLAYER_NAME);
    if (!raw) return '';
    return raw.trim().slice(0, MAX_PLAYER_NAME_LENGTH);
  } catch {
    return '';
  }
}

export function saveLastPlayerName(name: string): void {
  try {
    const trimmed = name.trim().slice(0, MAX_PLAYER_NAME_LENGTH);
    if (trimmed) {
      localStorage.setItem(KEYS.LAST_PLAYER_NAME, trimmed);
    } else {
      localStorage.removeItem(KEYS.LAST_PLAYER_NAME);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    if (!raw) {
      return { ...DEFAULT_SETTINGS, customColors: [...DEFAULT_CUSTOM_COLORS] };
    }
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      colorCount: isValidColorCount(parsed.colorCount)
        ? parsed.colorCount
        : DEFAULT_SETTINGS.colorCount,
      tapMode:
        parsed.tapMode === 'one-tap' || parsed.tapMode === 'two-tap'
          ? parsed.tapMode
          : DEFAULT_SETTINGS.tapMode,
      showPatterns:
        typeof parsed.showPatterns === 'boolean'
          ? parsed.showPatterns
          : DEFAULT_SETTINGS.showPatterns,
      theme:
        parsed.theme === 'dark' ||
        parsed.theme === 'light' ||
        parsed.theme === 'retro' ||
        parsed.theme === 'futuristic' ||
        parsed.theme === 'infinite'
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_SETTINGS.soundEnabled,
      orientationMode:
        parsed.orientationMode === 'landscape' ||
        parsed.orientationMode === 'portrait' ||
        parsed.orientationMode === 'auto'
          ? parsed.orientationMode
          : DEFAULT_SETTINGS.orientationMode,
      customColors: sanitizeCustomColors(parsed.customColors),
      retroColorMode:
        parsed.retroColorMode === 'custom' ||
        parsed.retroColorMode === 'grayscale'
          ? parsed.retroColorMode
          : DEFAULT_SETTINGS.retroColorMode,
      retroLcdTint:
        parsed.retroLcdTint === 'sage' || parsed.retroLcdTint === 'neutral'
          ? parsed.retroLcdTint
          : DEFAULT_SETTINGS.retroLcdTint,
      infiniteDurationSec: clampInfiniteDuration(parsed.infiniteDurationSec),
      specialBallsEnabled:
        typeof parsed.specialBallsEnabled === 'boolean'
          ? parsed.specialBallsEnabled
          : parsed.theme === 'infinite',
    };
  } catch {
    return { ...DEFAULT_SETTINGS, customColors: [...DEFAULT_CUSTOM_COLORS] };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

/**
 * Loads all per-mode Top 10 leaderboards (separated by classic/futuristic/infinite x 3/4/5 colors x landscape/portrait).
 * Automatically migrates any legacy v1 flat score list into its respective buckets.
 */
export function loadHighScoreBoards(): HighScoreBoardMap {
  try {
    const rawV2 = localStorage.getItem(KEYS.HIGH_SCORES_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const result: HighScoreBoardMap = {};
        for (const variant of ['classic', 'futuristic', 'infinite'] as const) {
          for (const colorCount of [3, 4, 5] as const) {
            for (const layout of ['landscape', 'portrait'] as const) {
              const key = getScoreBucketKey(colorCount, layout, variant);
              const list = parsed[key];
              if (Array.isArray(list)) {
                const cleaned = list
                  .map(normalizeScoreEntry)
                  .filter((e): e is HighScoreEntry => e !== null)
                  .map((e) => ({ ...e, colorCount, layout, variant }));
                if (cleaned.length > 0) {
                  result[key] = sortAndTrimScores(cleaned);
                }
              }
            }
          }
        }
        return result;
      }
    }

    // Legacy v1 flat list migration
    const rawV1 = localStorage.getItem(KEYS.HIGH_SCORES_V1);
    if (!rawV1) return {};
    const parsedV1 = JSON.parse(rawV1);
    if (!Array.isArray(parsedV1)) return {};

    const migrated: HighScoreBoardMap = {};
    for (const rawItem of parsedV1) {
      const entry = normalizeScoreEntry(rawItem);
      if (!entry) continue;
      const key = getScoreBucketKey(entry.colorCount, entry.layout, 'classic');
      const bucket = migrated[key] ?? [];
      bucket.push({ ...entry, variant: 'classic' });
      migrated[key] = bucket;
    }

    for (const key of Object.keys(migrated) as ScoreBucketKey[]) {
      migrated[key] = sortAndTrimScores(migrated[key] ?? []);
    }

    persistScoreMap(migrated);
    return migrated;
  } catch {
    return {};
  }
}

export function getScoresForMode(
  boards: HighScoreBoardMap,
  colorCount: ColorCount,
  layout: BoardLayout,
  variant: ScoreVariant = 'classic',
): HighScoreEntry[] {
  return boards[getScoreBucketKey(colorCount, layout, variant)] ?? [];
}

/**
 * Records a completed game into the Top 10 leaderboard of its exact
 * (variant, colorCount, layout) mode and returns the updated map + rank (1..10 or null).
 */
export function recordHighScore(
  entry: Omit<HighScoreEntry, 'playerName'> & { playerName?: string },
): { boards: HighScoreBoardMap; rank: number | null } {
  const boards = loadHighScoreBoards();
  const variant: ScoreVariant = entry.variant ?? 'classic';
  const key = getScoreBucketKey(entry.colorCount, entry.layout, variant);
  const existing = (boards[key] ?? []).filter((s) => s.id !== entry.id);

  const normalized: HighScoreEntry = {
    ...entry,
    variant,
    playerName: sanitizePlayerName(entry.playerName ?? ''),
  };

  const top10 = sortAndTrimScores([...existing, normalized]);
  const updated: HighScoreBoardMap = {
    ...boards,
    [key]: top10,
  };
  persistScoreMap(updated);

  const idx = top10.findIndex((item) => item.id === normalized.id);
  return {
    boards: updated,
    rank: idx >= 0 ? idx + 1 : null,
  };
}

/**
 * Updates the player name on an existing Top 10 entry in its bucket.
 */
export function updateHighScorePlayerName(
  entryId: string,
  colorCount: ColorCount,
  layout: BoardLayout,
  playerName: string,
  variant: ScoreVariant = 'classic',
): HighScoreBoardMap {
  const boards = loadHighScoreBoards();
  const key = getScoreBucketKey(colorCount, layout, variant);
  const bucket = boards[key];
  if (!bucket) return boards;

  const cleanName = sanitizePlayerName(playerName);
  const nextBucket = bucket.map((item) =>
    item.id === entryId ? { ...item, playerName: cleanName } : item,
  );
  const updated: HighScoreBoardMap = {
    ...boards,
    [key]: nextBucket,
  };
  persistScoreMap(updated);
  if (playerName.trim()) {
    saveLastPlayerName(playerName);
  }
  return updated;
}

/**
 * Clears only the Top 10 scores for the specified mode bucket.
 */
export function clearHighScoresForMode(
  colorCount: ColorCount,
  layout: BoardLayout,
  variant: ScoreVariant = 'classic',
): HighScoreBoardMap {
  const boards = loadHighScoreBoards();
  const key = getScoreBucketKey(colorCount, layout, variant);
  const updated: HighScoreBoardMap = { ...boards };
  delete updated[key];
  persistScoreMap(updated);
  return updated;
}

export function loadSavedGame(): SavedGameState | null {
  try {
    const raw = localStorage.getItem(KEYS.SAVED_GAME);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedGameState>;
    const inferredLayout = inferBoardLayout(parsed.board);
    if (
      typeof parsed.gameId !== 'string' ||
      !inferredLayout ||
      typeof parsed.score !== 'number' ||
      !isValidColorCount(parsed.colorCount) ||
      typeof parsed.moveCount !== 'number' ||
      typeof parsed.isGameOver !== 'boolean' ||
      typeof parsed.isBoardCleared !== 'boolean' ||
      !Array.isArray(parsed.history)
    ) {
      return null;
    }

    const validHistory: HistorySnapshot[] = parsed.history.filter(
      (snap): snap is HistorySnapshot =>
        typeof snap === 'object' &&
        snap !== null &&
        inferBoardLayout(snap.board) === inferredLayout &&
        typeof snap.score === 'number' &&
        typeof snap.moveCount === 'number',
    );

    return {
      gameId: parsed.gameId,
      board: parsed.board as Board,
      layout: inferredLayout,
      score: parsed.score,
      colorCount: parsed.colorCount,
      moveCount: parsed.moveCount,
      isGameOver: parsed.isGameOver,
      isBoardCleared: parsed.isBoardCleared,
      history: validHistory,
      variant:
        parsed.variant === 'infinite'
          ? 'infinite'
          : parsed.variant === 'futuristic'
            ? 'futuristic'
            : 'classic',
      maxCombo: typeof parsed.maxCombo === 'number' ? parsed.maxCombo : 0,
      durationSec:
        typeof parsed.durationSec === 'number'
          ? clampInfiniteDuration(parsed.durationSec)
          : undefined,
      timeLeftSec:
        typeof parsed.timeLeftSec === 'number' && parsed.timeLeftSec >= 0
          ? parsed.timeLeftSec
          : undefined,
    };
  } catch {
    return null;
  }
}

export function saveGameState(state: SavedGameState): void {
  try {
    localStorage.setItem(KEYS.SAVED_GAME, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
