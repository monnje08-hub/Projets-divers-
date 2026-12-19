import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmNewGameModal } from './components/ConfirmNewGameModal';
import { GameBoard, type GhostBurst } from './components/GameBoard';
import { GameOverOverlay } from './components/GameOverOverlay';
import { HighScoresModal } from './components/HighScoresModal';
import { OptionsModal } from './components/OptionsModal';
import { Sidebar } from './components/Sidebar';
import type { VaporwaveCanvasHandle } from './components/VaporwaveBoardCanvas';
import {
  buildBallPalette,
  CYBERPUNK_COLORS,
  THEME_COLORS,
} from './constants/palette';
import {
  calculateGroupScore,
  countRemainingBalls,
  createBoard,
  createInfiniteBoard,
  executeInfiniteMove,
  executeMove,
  executeStandardMoveWithSpecials,
  findChainReactionTarget,
  findLargestGroup,
  getComboWindowMs,
  INFINITE_DEFAULT_DURATION_SEC,
  posKey,
  previewMoveSelection,
  seedSpecialBalls,
  SPECIAL_BALL_META,
  STARTER_SPECIAL_COUNT,
  stripSpecialBalls,
  type Board,
  type BoardLayout,
  type ColorCount,
  type Position,
  type SpecialBallType,
  type TriggeredSpecial,
} from './engine/gameEngine';
import {
  playCancelSound,
  playChainArcSound,
  playGameOverSound,
  playHintSound,
  playNewGameSound,
  playRemoveSound,
  playSelectSound,
  playSpecialAbilitySound,
  playTimerTickSound,
  playUndoSound,
  type SoundStyle,
} from './engine/sound';
import {
  clampInfiniteDuration,
  clearHighScoresForMode,
  loadHighScoreBoards,
  loadLastPlayerName,
  loadSavedGame,
  loadSettings,
  recordHighScore,
  saveGameState,
  saveSettings,
  updateHighScorePlayerName,
  type GameSettings,
  type HighScoreBoardMap,
  type OrientationMode,
  type SavedGameState,
  type ScoreVariant,
} from './engine/storage';

const CHAIN_STEP_DELAY_MS = 270;
const MAX_CHAIN_WAVES_PER_MOVE = 2;

interface AndroidBridge {
  setThemeMode?: (mode: string) => void;
  setDarkTheme?: (isDark: boolean) => void;
  setOrientationMode?: (mode: OrientationMode) => void;
}

function getAndroidBridge(): AndroidBridge | undefined {
  return (window as unknown as { AndroidThemeBridge?: AndroidBridge })
    .AndroidThemeBridge;
}

function detectViewportLayout(): BoardLayout {
  if (typeof window === 'undefined') return 'landscape';
  return window.innerHeight > window.innerWidth ? 'portrait' : 'landscape';
}

function resolveDesiredLayout(
  orientationMode: OrientationMode,
  viewportLayout: BoardLayout,
): BoardLayout {
  if (orientationMode === 'portrait') return 'portrait';
  if (orientationMode === 'landscape') return 'landscape';
  return viewportLayout;
}

function generateGameId(): string {
  return `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function createInitialGameState(
  colorCount: ColorCount,
  layout: BoardLayout,
  variant: ScoreVariant,
  infiniteDurationSec = INFINITE_DEFAULT_DURATION_SEC,
  specialBallsEnabled = false,
): SavedGameState {
  const isInf = variant === 'infinite';
  const duration = clampInfiniteDuration(infiniteDurationSec);
  const board = isInf
    ? createInfiniteBoard(colorCount, layout, specialBallsEnabled)
    : specialBallsEnabled
      ? seedSpecialBalls(
          createBoard(colorCount, layout),
          STARTER_SPECIAL_COUNT,
          false,
        )
      : createBoard(colorCount, layout);

  return {
    gameId: generateGameId(),
    board,
    layout,
    score: 0,
    colorCount,
    moveCount: 0,
    isGameOver: false,
    isBoardCleared: false,
    history: [],
    variant,
    maxCombo: 0,
    durationSec: isInf ? duration : undefined,
    timeLeftSec: isInf ? duration : undefined,
  };
}

/**
 * Unbounded combo bonus formula — scales endlessly (×2, ×5, ×10, ×20+!).
 */
function getComboBonusPoints(basePoints: number, streak: number): number {
  if (streak < 2) return 0;
  return Math.round(basePoints * (streak - 1) * 0.22) + streak * 2;
}

function getChainWavesForGroup(groupSize: number): number {
  if (groupSize >= 12) return 2;
  if (groupSize >= 8) return 1;
  return 0;
}

function getCalloutLabel(
  groupSize: number,
  comboStreak: number,
  chainDepth: number,
  isBoardCleared: boolean,
  triggeredSpecials?: readonly TriggeredSpecial[],
): string | undefined {
  if (isBoardCleared) return 'PARFAIT · +1 000';
  if (triggeredSpecials && triggeredSpecials.length >= 2) {
    return `MEGA CHAÎNE ×${triggeredSpecials.length}`;
  }
  if (triggeredSpecials && triggeredSpecials.length === 1) {
    return SPECIAL_BALL_META[triggeredSpecials[0].type].label.toUpperCase();
  }
  if (chainDepth >= 3) return `SUPERNOVA ×${comboStreak}`;
  if (chainDepth === 2) return `SURCHARGE ×${comboStreak}`;
  if (chainDepth === 1) return `CHAÎNE ×${comboStreak}`;
  if (comboStreak >= 10) return `SINGULARITÉ ×${comboStreak}`;
  if (groupSize >= 12) return 'LÉGENDAIRE !';
  if (groupSize >= 9) return 'MEGA NOVA !';
  if (comboStreak >= 7) return `HYPERNOVA ×${comboStreak}`;
  if (groupSize >= 6) return 'RÉACTION EN CHAÎNE';
  if (comboStreak >= 4) return `HYPER ×${comboStreak}`;
  if (comboStreak >= 2) return `COMBO ×${comboStreak}`;
  return undefined;
}

function computeCentroid(balls: readonly { col: number; row: number }[]): {
  col: number;
  row: number;
} {
  let sumCol = 0;
  let sumRow = 0;
  for (const b of balls) {
    sumCol += b.col + 0.5;
    sumRow += b.row + 0.5;
  }
  return {
    col: sumCol / Math.max(1, balls.length),
    row: sumRow / Math.max(1, balls.length),
  };
}

export function App() {
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [viewportLayout, setViewportLayout] = useState<BoardLayout>(() =>
    detectViewportLayout(),
  );

  const [game, setGame] = useState<SavedGameState>(() => {
    const saved = loadSavedGame();
    if (saved) return saved;
    const initialSettings = loadSettings();
    const initialLayout = resolveDesiredLayout(
      initialSettings.orientationMode,
      detectViewportLayout(),
    );
    const initialVariant: ScoreVariant =
      initialSettings.theme === 'infinite'
        ? 'infinite'
        : initialSettings.theme === 'futuristic'
          ? 'futuristic'
          : 'classic';
    return createInitialGameState(
      initialSettings.colorCount,
      initialLayout,
      initialVariant,
      initialSettings.infiniteDurationSec,
      initialSettings.specialBallsEnabled,
    );
  });

  const [highScoreBoards, setHighScoreBoards] = useState<HighScoreBoardMap>(
    () => loadHighScoreBoards(),
  );
  const [lastPlayerName, setLastPlayerName] = useState<string>(() =>
    loadLastPlayerName(),
  );

  const [selectedGroup, setSelectedGroup] = useState<Position[]>([]);
  const [selectedAnchor, setSelectedAnchor] = useState<Position | null>(null);
  const [hintGroup, setHintGroup] = useState<Position[]>([]);
  const [ghostBursts, setGhostBursts] = useState<GhostBurst[]>([]);
  const [ambientColor, setAmbientColor] = useState<string | null>(null);
  const [impactEvent, setImpactEvent] = useState<{
    id: number;
    level: 1 | 2 | 3;
  } | null>(null);

  const [comboStreak, setComboStreak] = useState<number>(0);
  const [comboTimerKey, setComboTimerKey] = useState<number>(0);

  const [lastDelta, setLastDelta] = useState<{
    id: number;
    points: number;
  } | null>(null);
  const [lastGameRank, setLastGameRank] = useState<number | null>(null);
  const [showGameOverCard, setShowGameOverCard] = useState<boolean>(
    () => game.isGameOver,
  );

  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [isHighScoresOpen, setIsHighScoresOpen] = useState(false);
  const [isConfirmNewOpen, setIsConfirmNewOpen] = useState(false);

  const canvasRef = useRef<VaporwaveCanvasHandle | null>(null);
  const burstCounterRef = useRef(1);
  const deltaCounterRef = useRef(1);
  const fxCounterRef = useRef(1);
  const comboExpireTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const chainTimersRef = useRef<number[]>([]);
  const isChainingRef = useRef<boolean>(false);
  const timersRef = useRef<number[]>([]);
  const lastUrgentTickSecRef = useRef<number>(-1);

  const isRetro = settings.theme === 'retro';
  const isInfinite = settings.theme === 'infinite';
  const isFuturistic = settings.theme === 'futuristic' || isInfinite;
  const activeVariant: ScoreVariant = isInfinite
    ? 'infinite'
    : settings.theme === 'futuristic'
      ? 'futuristic'
      : 'classic';
  const isInfiniteGame = game.variant === 'infinite';
  const soundStyle: SoundStyle = isRetro
    ? 'retro'
    : isFuturistic
      ? 'futuristic'
      : 'modern';

  const palette = useMemo(
    () => buildBallPalette(settings.customColors),
    [settings.customColors],
  );
  const desiredBoardLayout = useMemo(
    () => resolveDesiredLayout(settings.orientationMode, viewportLayout),
    [settings.orientationMode, viewportLayout],
  );

  const cancelPendingChain = useCallback(() => {
    chainTimersRef.current.forEach((id) => window.clearTimeout(id));
    chainTimersRef.current = [];
    isChainingRef.current = false;
  }, []);

  // Track screen orientation changes (and adapt fresh boards in Auto mode)
  useEffect(() => {
    const onResize = () => {
      const nextVp = detectViewportLayout();
      setViewportLayout(nextVp);
      if (settings.orientationMode === 'auto') {
        setGame((prev) => {
          if (
            prev.moveCount === 0 &&
            !prev.isGameOver &&
            prev.layout !== nextVp
          ) {
            return createInitialGameState(
              settings.colorCount,
              nextVp,
              activeVariant,
              settings.infiniteDurationSec,
              settings.specialBallsEnabled,
            );
          }
          return prev;
        });
        setSelectedGroup([]);
        setSelectedAnchor(null);
        setHintGroup([]);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [
    settings.orientationMode,
    settings.colorCount,
    settings.infiniteDurationSec,
    settings.specialBallsEnabled,
    activeVariant,
  ]);

  // Cleanup active timers on unmount
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      chainTimersRef.current.forEach((id) => window.clearTimeout(id));
      if (comboExpireTimerRef.current !== null) {
        window.clearTimeout(comboExpireTimerRef.current);
      }
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  // Sync theme, retro LCD tint, orientation, meta theme-color, iOS status bar & Android bridge
  useEffect(() => {
    const cssTheme = settings.theme === 'infinite' ? 'futuristic' : settings.theme;
    document.documentElement.dataset.theme = cssTheme;
    document.documentElement.dataset.retroTint = settings.retroLcdTint;
    const effectiveThemeColor =
      settings.theme === 'retro' && settings.retroLcdTint === 'sage'
        ? THEME_COLORS.retroSage
        : THEME_COLORS[settings.theme];
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', effectiveThemeColor);
    }
    const appleStatusBar = document.querySelector(
      'meta[name="apple-mobile-web-app-status-bar-style"]',
    );
    if (appleStatusBar) {
      appleStatusBar.setAttribute(
        'content',
        settings.theme === 'dark' ||
          settings.theme === 'futuristic' ||
          settings.theme === 'infinite'
          ? 'black'
          : 'default',
      );
    }
    const bridge = getAndroidBridge();
    const androidThemeKey =
      settings.theme === 'retro' && settings.retroLcdTint === 'sage'
        ? 'retro-sage'
        : cssTheme;
    if (bridge?.setThemeMode) {
      bridge.setThemeMode(androidThemeKey);
    } else if (bridge?.setDarkTheme) {
      bridge.setDarkTheme(
        settings.theme === 'dark' ||
          settings.theme === 'futuristic' ||
          settings.theme === 'infinite',
      );
    }
    if (bridge?.setOrientationMode) {
      bridge.setOrientationMode(settings.orientationMode);
    }
    saveSettings(settings);
  }, [settings]);

  // Persist current game state locally
  useEffect(() => {
    saveGameState(game);
  }, [game]);

  const remainingBalls = useMemo(
    () => countRemainingBalls(game.board),
    [game.board],
  );

  const selectedKeys = useMemo(() => {
    const set = new Set<string>();
    for (const pos of selectedGroup) {
      set.add(posKey(pos.row, pos.col));
    }
    return set;
  }, [selectedGroup]);

  const hintKeys = useMemo(() => {
    const set = new Set<string>();
    for (const pos of hintGroup) {
      set.add(posKey(pos.row, pos.col));
    }
    return set;
  }, [hintGroup]);

  const selectionPreview = useMemo(() => {
    if (selectedGroup.length < 2) return null;
    const anchor = selectedAnchor ?? selectedGroup[0];
    const anchorBall = game.board[anchor.row]?.[anchor.col];
    if (!anchorBall) return null;

    let specialInGroup: SpecialBallType | undefined;
    if (settings.specialBallsEnabled) {
      if (anchorBall.special) {
        specialInGroup = anchorBall.special;
      } else {
        for (const p of selectedGroup) {
          const sp = game.board[p.row]?.[p.col]?.special;
          if (sp) {
            specialInGroup = sp;
            break;
          }
        }
      }
    }

    const points =
      calculateGroupScore(selectedGroup.length) + (specialInGroup ? 25 : 0);
    const advancesCombo =
      isFuturistic && (selectedGroup.length >= 3 || Boolean(specialInGroup));
    const nextStreak = advancesCombo ? comboStreak + 1 : 0;
    const comboBonus =
      advancesCombo && nextStreak >= 2
        ? getComboBonusPoints(points, nextStreak)
        : 0;
    return {
      count: selectedGroup.length,
      points,
      comboBonus,
      color: anchorBall.color,
      special: specialInGroup,
    };
  }, [
    selectedGroup,
    selectedAnchor,
    game.board,
    settings.specialBallsEnabled,
    isFuturistic,
    comboStreak,
  ]);

  const resetComboTimer = useCallback(() => {
    if (comboExpireTimerRef.current !== null) {
      window.clearTimeout(comboExpireTimerRef.current);
      comboExpireTimerRef.current = null;
    }
    setComboStreak(0);
  }, []);

  const refreshComboDecay = useCallback((streak: number) => {
    const windowMs = getComboWindowMs(streak);
    setComboTimerKey((k) => k + 1);
    if (comboExpireTimerRef.current !== null) {
      window.clearTimeout(comboExpireTimerRef.current);
    }
    comboExpireTimerRef.current = window.setTimeout(() => {
      setComboStreak(0);
      comboExpireTimerRef.current = null;
    }, windowMs);
  }, []);

  const spawnClearFireworks = useCallback((layout: BoardLayout) => {
    const cols = layout === 'portrait' ? 10 : 20;
    const rows = layout === 'portrait' ? 20 : 10;
    CYBERPUNK_COLORS.forEach((hex, idx) => {
      const t = window.setTimeout(() => {
        canvasRef.current?.spawnFirework({
          col: cols * (0.2 + Math.random() * 0.6),
          row: rows * (0.2 + Math.random() * 0.6),
          color: hex,
        });
      }, idx * 140);
      timersRef.current.push(t);
    });
  }, []);

  const finalizeGameOver = useCallback(
    (
      gameId: string,
      finalScore: number,
      isBoardCleared: boolean,
      colorCount: ColorCount,
      remaining: number,
      layout: BoardLayout,
      variant: ScoreVariant,
      maxCombo: number,
      durationSec?: number,
    ) => {
      resetComboTimer();
      const { boards, rank } = recordHighScore({
        id: gameId,
        playerName: lastPlayerName || undefined,
        score: finalScore,
        dateIso: new Date().toISOString(),
        clearedBoard: isBoardCleared,
        colorCount,
        remainingBalls: remaining,
        layout,
        variant,
        maxCombo:
          variant === 'futuristic' || variant === 'infinite'
            ? maxCombo
            : undefined,
        durationSec: variant === 'infinite' ? durationSec : undefined,
      });
      setHighScoreBoards(boards);
      setLastGameRank(rank);
      setShowGameOverCard(true);

      if (
        (variant === 'futuristic' && isBoardCleared) ||
        variant === 'infinite'
      ) {
        spawnClearFireworks(layout);
      }

      const soundTimer = window.setTimeout(() => {
        playGameOverSound(
          settings.soundEnabled,
          isBoardCleared || variant === 'infinite',
          soundStyle,
        );
      }, 125);
      timersRef.current.push(soundTimer);
    },
    [
      lastPlayerName,
      resetComboTimer,
      settings.soundEnabled,
      soundStyle,
      spawnClearFireworks,
    ],
  );

  // Infinite Mode accurate countdown timer (starts on first move, pauses while any modal is open)
  const isAnyModalOpen = isOptionsOpen || isHighScoresOpen || isConfirmNewOpen;
  const isInfiniteTimerRunning =
    isInfiniteGame &&
    !game.isGameOver &&
    game.moveCount > 0 &&
    !isAnyModalOpen;

  const gameRef = useRef(game);
  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    if (!isInfiniteTimerRunning) return;
    let lastTick = performance.now();

    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const elapsedSec = (now - lastTick) / 1000;
      lastTick = now;

      const curr = gameRef.current;
      if (curr.isGameOver || curr.variant !== 'infinite') return;
      const prevLeft = curr.timeLeftSec ?? curr.durationSec ?? INFINITE_DEFAULT_DURATION_SEC;
      const nextLeft = Math.max(0, prevLeft - elapsedSec);

      const ceilSec = Math.ceil(nextLeft);
      if (ceilSec > 0 && ceilSec <= 5 && ceilSec !== lastUrgentTickSecRef.current) {
        lastUrgentTickSecRef.current = ceilSec;
        playTimerTickSound(settings.soundEnabled, ceilSec <= 3);
      }

      if (nextLeft <= 0) {
        setGame((g) => ({ ...g, timeLeftSec: 0, isGameOver: true }));
        setSelectedGroup([]);
        setSelectedAnchor(null);
        setHintGroup([]);
        finalizeGameOver(
          curr.gameId,
          curr.score,
          false,
          curr.colorCount,
          countRemainingBalls(curr.board),
          curr.layout,
          'infinite',
          curr.maxCombo ?? 0,
          curr.durationSec ?? settings.infiniteDurationSec,
        );
      } else {
        setGame((g) => ({ ...g, timeLeftSec: nextLeft }));
      }
    }, 200);

    return () => window.clearInterval(intervalId);
  }, [
    isInfiniteTimerRunning,
    settings.soundEnabled,
    settings.infiniteDurationSec,
    finalizeGameOver,
  ]);

  const startFreshGame = useCallback(
    (
      colorCount: ColorCount,
      layout: BoardLayout,
      variant: ScoreVariant = activeVariant,
      withSound = true,
      durationSecOverride?: number,
    ) => {
      cancelPendingChain();
      canvasRef.current?.clearFx();
      lastUrgentTickSecRef.current = -1;
      setGame(
        createInitialGameState(
          colorCount,
          layout,
          variant,
          durationSecOverride ?? settings.infiniteDurationSec,
          settings.specialBallsEnabled,
        ),
      );
      setSelectedGroup([]);
      setSelectedAnchor(null);
      setHintGroup([]);
      setGhostBursts([]);
      setAmbientColor(null);
      setImpactEvent(null);
      setLastDelta(null);
      setLastGameRank(null);
      setShowGameOverCard(false);
      setIsConfirmNewOpen(false);
      resetComboTimer();
      if (withSound) {
        playNewGameSound(settings.soundEnabled, soundStyle);
      }
    },
    [
      cancelPendingChain,
      settings.infiniteDurationSec,
      settings.specialBallsEnabled,
      settings.soundEnabled,
      soundStyle,
      activeVariant,
      resetComboTimer,
    ],
  );

  const spawnVaporwaveFx = useCallback(
    (
      balls: ReadonlyArray<{ col: number; row: number; color: number }>,
      pointsGained: number,
      groupSize: number,
      streak: number,
      chainDepth: number,
      isBoardCleared: boolean,
      options?: {
        arcFrom?: { col: number; row: number };
        triggeredSpecials?: readonly TriggeredSpecial[];
        contaminated?: readonly Position[];
        timeBonusSec?: number;
      },
    ): { col: number; row: number } => {
      const centroid = computeCentroid(balls);
      if (balls.length === 0) return centroid;

      const fxId = fxCounterRef.current++;
      const mainHex = palette[balls[0].color]?.hex ?? '#00F0FF';
      const brightHex = palette[balls[0].color]?.lightTop ?? '#7DF5FF';
      setAmbientColor(mainHex);

      const label = getCalloutLabel(
        groupSize,
        streak,
        chainDepth,
        isBoardCleared,
        options?.triggeredSpecials,
      );

      canvasRef.current?.spawnFx({
        balls: balls.map((b) => ({
          col: b.col,
          row: b.row,
          color: palette[b.color]?.lightTop ?? brightHex,
        })),
        epicenterCol: centroid.col,
        epicenterRow: centroid.row,
        mainColor: mainHex,
        brightColor: brightHex,
        groupSize,
        streak,
        chainDepth,
        isBoardCleared,
        pointsText: pointsGained > 0 ? `+${pointsGained}` : '',
        label,
        arcFrom: options?.arcFrom,
        triggeredSpecials: options?.triggeredSpecials,
        contaminated: options?.contaminated,
        timeBonusSec: options?.timeBonusSec,
      });

      const isMega =
        groupSize >= 6 ||
        chainDepth >= 1 ||
        streak >= 5 ||
        (options?.triggeredSpecials?.length ?? 0) > 0;
      if (isMega || isBoardCleared) {
        const level: 1 | 2 | 3 =
          chainDepth >= 2 ||
          groupSize >= 10 ||
          isBoardCleared ||
          (options?.triggeredSpecials?.length ?? 0) >= 2
            ? 3
            : chainDepth >= 1 ||
                groupSize >= 6 ||
                streak >= 5 ||
                (options?.triggeredSpecials?.length ?? 0) >= 1
              ? 2
              : 1;
        setImpactEvent({ id: fxId, level });
      }

      return centroid;
    },
    [palette],
  );

  const commitInfiniteMove = useCallback(
    (row: number, col: number) => {
      if (game.isGameOver) return;
      const result = executeInfiniteMove(
        game.board,
        row,
        col,
        game.colorCount,
        comboStreak + 1,
        settings.specialBallsEnabled,
      );
      if (!result) return;

      setHintGroup([]);
      setSelectedGroup([]);
      setSelectedAnchor(null);

      const advancesCombo =
        result.initialGroupSize >= 3 || result.triggeredSpecials.length > 0;
      const nextStreak = advancesCombo ? comboStreak + 1 : comboStreak;
      const comboBonus = advancesCombo
        ? getComboBonusPoints(result.movePoints, nextStreak)
        : 0;
      const gained = result.movePoints + comboBonus;
      const nextScore = game.score + gained;
      const nextMaxCombo = Math.max(game.maxCombo ?? 0, nextStreak);

      if (advancesCombo) {
        setComboStreak(nextStreak);
        refreshComboDecay(nextStreak);
      }

      const nextTimeLeft =
        (game.timeLeftSec ?? game.durationSec ?? settings.infiniteDurationSec) +
        result.timeBonusSec;

      const nextHistory = [
        ...game.history.slice(-25),
        {
          board: game.board,
          score: game.score,
          moveCount: game.moveCount,
        },
      ];

      setGame({
        ...game,
        board: result.board,
        score: nextScore,
        moveCount: game.moveCount + 1,
        isGameOver: false,
        isBoardCleared: false,
        history: nextHistory,
        variant: 'infinite',
        maxCombo: nextMaxCombo,
        durationSec: game.durationSec ?? settings.infiniteDurationSec,
        timeLeftSec: nextTimeLeft,
      });

      if (gained > 0) {
        setLastDelta({ id: deltaCounterRef.current++, points: gained });
      }

      const fxBalls =
        result.removed.length > 0
          ? result.removed
          : result.contaminated.map((p) => ({
              col: p.col,
              row: p.row,
              color: result.board[p.row]?.[p.col]?.color ?? 0,
            }));

      spawnVaporwaveFx(
        fxBalls,
        gained,
        result.groupSize,
        advancesCombo ? nextStreak : 0,
        0,
        false,
        {
          triggeredSpecials: result.triggeredSpecials,
          contaminated: result.contaminated,
          timeBonusSec: result.timeBonusSec,
        },
      );

      if (result.triggeredSpecials.length > 0) {
        playSpecialAbilitySound(
          settings.soundEnabled,
          result.triggeredSpecials[0].type,
        );
      } else {
        playRemoveSound(
          settings.soundEnabled,
          result.groupSize,
          'futuristic',
          Math.max(1, nextStreak),
          false,
        );
      }
    },
    [
      game,
      comboStreak,
      refreshComboDecay,
      settings.infiniteDurationSec,
      settings.specialBallsEnabled,
      settings.soundEnabled,
      spawnVaporwaveFx,
    ],
  );

  const commitStandardMove = useCallback(
    (row: number, col: number) => {
      if (isChainingRef.current) return;
      const result = executeStandardMoveWithSpecials(
        game.board,
        row,
        col,
        game.colorCount,
        settings.specialBallsEnabled,
        comboStreak + 1,
      );
      if (!result) return;

      setHintGroup([]);

      if (!isFuturistic && result.removed.length > 0) {
        const burstId = burstCounterRef.current++;
        setGhostBursts((prev) => [...prev, { burstId, balls: result.removed }]);
        const cleanupTimer = window.setTimeout(
          () => {
            setGhostBursts((prev) =>
              prev.filter((b) => b.burstId !== burstId),
            );
          },
          isRetro ? 75 : 165,
        );
        timersRef.current.push(cleanupTimer);
      }

      const advancesCombo =
        isFuturistic &&
        (result.initialGroupSize >= 3 || result.triggeredSpecials.length > 0);
      let nextStreak = isFuturistic ? comboStreak : 0;
      let comboBonus = 0;
      let nextMaxCombo = game.maxCombo ?? 0;

      if (advancesCombo) {
        nextStreak = comboStreak + 1;
        comboBonus = getComboBonusPoints(result.movePoints, nextStreak);
        nextMaxCombo = Math.max(nextMaxCombo, nextStreak);
        setComboStreak(nextStreak);
        refreshComboDecay(nextStreak);
      }

      const gained = result.totalPointsGained + comboBonus;
      const nextScore = game.score + gained;
      const nextMoveCount = game.moveCount + 1;
      const nextHistory = [
        ...game.history,
        {
          board: game.board,
          score: game.score,
          moveCount: game.moveCount,
        },
      ];
      const effectiveVariant: ScoreVariant =
        game.variant === 'futuristic' || isFuturistic
          ? 'futuristic'
          : 'classic';

      const baseGameState: SavedGameState = {
        ...game,
        board: result.board,
        score: nextScore,
        moveCount: nextMoveCount,
        isGameOver: result.isGameOver,
        isBoardCleared: result.isBoardCleared,
        history: nextHistory,
        variant: effectiveVariant,
        maxCombo: nextMaxCombo,
      };

      setGame(baseGameState);
      setSelectedGroup([]);
      setSelectedAnchor(null);

      if (gained > 0) {
        setLastDelta({
          id: deltaCounterRef.current++,
          points: gained,
        });
      }

      const fxBalls =
        result.removed.length > 0
          ? result.removed
          : result.contaminated.map((p) => ({
              col: p.col,
              row: p.row,
              color: result.board[p.row]?.[p.col]?.color ?? 0,
            }));

      let lastEpicenter: { col: number; row: number } | undefined;
      if (isFuturistic) {
        lastEpicenter = spawnVaporwaveFx(
          fxBalls,
          gained,
          result.groupSize,
          advancesCombo ? nextStreak : 0,
          0,
          result.isBoardCleared,
          {
            triggeredSpecials: result.triggeredSpecials,
            contaminated: result.contaminated,
          },
        );
      }

      if (result.triggeredSpecials.length > 0) {
        playSpecialAbilitySound(
          settings.soundEnabled,
          result.triggeredSpecials[0].type,
        );
      } else {
        playRemoveSound(
          settings.soundEnabled,
          result.groupSize,
          soundStyle,
          nextStreak || 1,
          false,
        );
      }

      if (result.isGameOver) {
        finalizeGameOver(
          game.gameId,
          nextScore,
          result.isBoardCleared,
          game.colorCount,
          result.remainingBalls,
          game.layout,
          effectiveVariant,
          nextMaxCombo,
        );
        return;
      }

      // Vaporwave 3D Cascading Chain Reactions (only for big 8+ normal clusters, capped at 2 waves, no free combo inflation)
      const initialWaves =
        isFuturistic &&
        result.triggeredSpecials.length === 0 &&
        !result.wasContaminationOnly
          ? getChainWavesForGroup(result.initialGroupSize)
          : 0;
      if (initialWaves > 0 && lastEpicenter) {
        isChainingRef.current = true;
        const runChainStep = (
          currBoard: Board,
          currScore: number,
          currStreak: number,
          currMaxCombo: number,
          prevCenter: { col: number; row: number },
          chainDepth: number,
          wavesLeft: number,
        ) => {
          const timerId = window.setTimeout(() => {
            if (!isChainingRef.current) return;
            const target = findChainReactionTarget(
              currBoard,
              prevCenter.row,
              prevCenter.col,
              3,
            );
            if (target.length < 3) {
              isChainingRef.current = false;
              return;
            }

            playChainArcSound(settings.soundEnabled, chainDepth);
            const chainRes = executeMove(
              currBoard,
              target[0].row,
              target[0].col,
            );
            if (!chainRes) {
              isChainingRef.current = false;
              return;
            }

            // Do not inflate comboStreak for automatic chain steps
            const stepStreak = currStreak;
            const stepMaxCombo = currMaxCombo;
            const stepComboBonus = getComboBonusPoints(
              chainRes.movePoints,
              stepStreak,
            );
            const chainBonus = chainDepth * 15;
            const stepGain =
              chainRes.totalPointsGained + stepComboBonus + chainBonus;
            const updatedScore = currScore + stepGain;

            if (stepStreak >= 1) {
              refreshComboDecay(stepStreak);
            }
            setLastDelta({
              id: deltaCounterRef.current++,
              points: stepGain,
            });

            setGame((prev) => ({
              ...prev,
              board: chainRes.board,
              score: updatedScore,
              isGameOver: chainRes.isGameOver,
              isBoardCleared: chainRes.isBoardCleared,
              maxCombo: stepMaxCombo,
            }));

            const nextCenter = spawnVaporwaveFx(
              chainRes.removed,
              stepGain,
              chainRes.groupSize,
              stepStreak,
              chainDepth,
              chainRes.isBoardCleared,
              { arcFrom: prevCenter },
            );

            playRemoveSound(
              settings.soundEnabled,
              chainRes.groupSize,
              'futuristic',
              Math.max(1, stepStreak),
              true,
            );

            if (chainRes.isGameOver) {
              isChainingRef.current = false;
              finalizeGameOver(
                game.gameId,
                updatedScore,
                chainRes.isBoardCleared,
                game.colorCount,
                chainRes.remainingBalls,
                game.layout,
                effectiveVariant,
                stepMaxCombo,
              );
              return;
            }

            const remainingWaves = wavesLeft - 1;
            if (remainingWaves > 0 && chainDepth < MAX_CHAIN_WAVES_PER_MOVE) {
              runChainStep(
                chainRes.board,
                updatedScore,
                stepStreak,
                stepMaxCombo,
                nextCenter,
                chainDepth + 1,
                remainingWaves,
              );
            } else {
              isChainingRef.current = false;
            }
          }, CHAIN_STEP_DELAY_MS);
          chainTimersRef.current.push(timerId);
        };

        runChainStep(
          result.board,
          nextScore,
          nextStreak,
          nextMaxCombo,
          lastEpicenter,
          1,
          initialWaves,
        );
      }
    },
    [
      game,
      settings.soundEnabled,
      settings.specialBallsEnabled,
      isRetro,
      isFuturistic,
      soundStyle,
      comboStreak,
      refreshComboDecay,
      spawnVaporwaveFx,
      finalizeGameOver,
    ],
  );

  const handleHint = useCallback(() => {
    if (!isFuturistic || game.isGameOver || isChainingRef.current) return;
    const largest = findLargestGroup(game.board);
    if (largest.length < 2) return;
    setHintGroup(largest);
    setSelectedGroup([]);
    setSelectedAnchor(null);
    playHintSound(settings.soundEnabled);
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    hintTimerRef.current = window.setTimeout(() => {
      setHintGroup([]);
      hintTimerRef.current = null;
    }, 2400);
  }, [isFuturistic, game.board, game.isGameOver, settings.soundEnabled]);

  const handleSavePlayerName = useCallback(
    (name: string) => {
      const targetVariant: ScoreVariant =
        game.variant === 'infinite'
          ? 'infinite'
          : game.variant === 'futuristic'
            ? 'futuristic'
            : 'classic';
      const updated = updateHighScorePlayerName(
        game.gameId,
        game.colorCount,
        game.layout,
        name,
        targetVariant,
      );
      setHighScoreBoards(updated);
      const trimmed = name.trim();
      if (trimmed) {
        setLastPlayerName(trimmed);
      }
    },
    [game.gameId, game.colorCount, game.layout, game.variant],
  );

  const handleCellTap = useCallback(
    (row: number, col: number) => {
      if (game.isGameOver || isChainingRef.current) return;

      // Strict tactical rule across ALL modes: even special balls require a connected same-color cluster (>= 2)
      const { group } = previewMoveSelection(game.board, row, col);
      if (group.length < 2) {
        if (selectedGroup.length > 0) {
          setSelectedGroup([]);
          setSelectedAnchor(null);
          playCancelSound(settings.soundEnabled, soundStyle);
        }
        return;
      }

      const commitMove = isInfiniteGame ? commitInfiniteMove : commitStandardMove;

      if (settings.tapMode === 'one-tap') {
        commitMove(row, col);
        return;
      }

      if (selectedKeys.has(posKey(row, col))) {
        commitMove(row, col);
      } else {
        setSelectedGroup(group);
        setSelectedAnchor({ row, col });
        if (isFuturistic) {
          const first = group[0];
          const ball = game.board[first.row]?.[first.col];
          if (ball) setAmbientColor(palette[ball.color].hex);
        }
        playSelectSound(settings.soundEnabled, soundStyle);
      }
    },
    [
      game.board,
      game.isGameOver,
      isInfiniteGame,
      selectedGroup.length,
      selectedKeys,
      settings.tapMode,
      settings.soundEnabled,
      soundStyle,
      isFuturistic,
      palette,
      commitInfiniteMove,
      commitStandardMove,
    ],
  );

  const handleUndo = useCallback(() => {
    if (game.history.length === 0) return;
    if (isInfiniteGame && game.isGameOver) return;
    cancelPendingChain();
    const previous = game.history[game.history.length - 1];
    const nextHistory = game.history.slice(0, -1);

    setGame({
      ...game,
      board: previous.board,
      score: previous.score,
      moveCount: previous.moveCount,
      isGameOver: false,
      isBoardCleared: false,
      history: nextHistory,
    });
    setSelectedGroup([]);
    setSelectedAnchor(null);
    setHintGroup([]);
    setGhostBursts([]);
    canvasRef.current?.clearFx();
    setShowGameOverCard(false);
    setLastDelta(null);
    resetComboTimer();
    playUndoSound(settings.soundEnabled, soundStyle);
  }, [
    game,
    isInfiniteGame,
    cancelPendingChain,
    settings.soundEnabled,
    soundStyle,
    resetComboTimer,
  ]);

  const handleRequestNewGame = useCallback(() => {
    if (game.moveCount > 0 && !game.isGameOver) {
      setIsConfirmNewOpen(true);
    } else {
      startFreshGame(
        settings.colorCount,
        desiredBoardLayout,
        activeVariant,
        true,
      );
    }
  }, [
    game.moveCount,
    game.isGameOver,
    settings.colorCount,
    desiredBoardLayout,
    activeVariant,
    startFreshGame,
  ]);

  const handleUpdateSettings = useCallback(
    (patch: Partial<GameSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (patch.tapMode === 'one-tap') {
          setSelectedGroup([]);
          setSelectedAnchor(null);
        }
        const nextIsInfinite = next.theme === 'infinite';
        const prevIsInfinite = prev.theme === 'infinite';
        const nextIsFuturistic =
          next.theme === 'futuristic' || next.theme === 'infinite';
        const prevIsFuturistic =
          prev.theme === 'futuristic' || prev.theme === 'infinite';

        if (!nextIsFuturistic && prevIsFuturistic) {
          cancelPendingChain();
          canvasRef.current?.clearFx();
          setHintGroup([]);
          resetComboTimer();
        }

        const nextLayout = resolveDesiredLayout(
          next.orientationMode,
          viewportLayout,
        );
        const nextVariant: ScoreVariant = nextIsInfinite
          ? 'infinite'
          : next.theme === 'futuristic'
            ? 'futuristic'
            : 'classic';

        // Switching into or out of Infinite Mode immediately creates the matching board!
        if (nextIsInfinite !== prevIsInfinite) {
          cancelPendingChain();
          canvasRef.current?.clearFx();
          lastUrgentTickSecRef.current = -1;
          setGame(
            createInitialGameState(
              next.colorCount,
              nextLayout,
              nextVariant,
              next.infiniteDurationSec,
              next.specialBallsEnabled,
            ),
          );
          setSelectedGroup([]);
          setSelectedAnchor(null);
          setHintGroup([]);
          setShowGameOverCard(false);
          resetComboTimer();
          return next;
        }

        const shouldRegenerateFreshBoard =
          game.moveCount === 0 &&
          !game.isGameOver &&
          (next.colorCount !== game.colorCount ||
            nextLayout !== game.layout ||
            (nextIsInfinite &&
              patch.infiniteDurationSec !== undefined &&
              patch.infiniteDurationSec !== game.durationSec));

        if (shouldRegenerateFreshBoard) {
          setGame(
            createInitialGameState(
              next.colorCount,
              nextLayout,
              nextVariant,
              next.infiniteDurationSec,
              next.specialBallsEnabled,
            ),
          );
          setSelectedGroup([]);
          setSelectedAnchor(null);
          setHintGroup([]);
        } else {
          const specialToggled =
            patch.specialBallsEnabled !== undefined &&
            patch.specialBallsEnabled !== prev.specialBallsEnabled;
          const variantChanged =
            game.moveCount === 0 &&
            !game.isGameOver &&
            game.variant !== nextVariant;

          if (specialToggled || variantChanged) {
            setGame((g) => {
              let nextBoard = g.board;
              if (specialToggled) {
                nextBoard = next.specialBallsEnabled
                  ? seedSpecialBalls(
                      g.board,
                      STARTER_SPECIAL_COUNT,
                      g.variant === 'infinite',
                    )
                  : stripSpecialBalls(g.board);
              }
              return {
                ...g,
                board: nextBoard,
                variant: variantChanged ? nextVariant : g.variant,
              };
            });
            if (specialToggled) {
              setSelectedGroup([]);
              setSelectedAnchor(null);
            }
          }
        }
        return next;
      });
    },
    [
      cancelPendingChain,
      game.moveCount,
      game.isGameOver,
      game.colorCount,
      game.layout,
      game.variant,
      game.durationSec,
      viewportLayout,
      resetComboTimer,
    ],
  );

  const handleClearScoresForMode = useCallback(
    (colorCount: ColorCount, layout: BoardLayout, variant: ScoreVariant) => {
      const updated = clearHighScoresForMode(colorCount, layout, variant);
      setHighScoreBoards(updated);
    },
    [],
  );

  // Keyboard shortcuts (Escape / Ctrl+Z) — ignore typing inside inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      const isTextInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement;

      if (e.key === 'Escape') {
        if (isOptionsOpen) setIsOptionsOpen(false);
        else if (isHighScoresOpen) setIsHighScoresOpen(false);
        else if (isConfirmNewOpen) setIsConfirmNewOpen(false);
        else if (selectedGroup.length > 0) {
          setSelectedGroup([]);
          setSelectedAnchor(null);
          playCancelSound(settings.soundEnabled, soundStyle);
        }
      } else if (
        !isTextInput &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'z' &&
        !isOptionsOpen &&
        !isHighScoresOpen &&
        !isConfirmNewOpen
      ) {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOptionsOpen,
    isHighScoresOpen,
    isConfirmNewOpen,
    selectedGroup.length,
    settings.soundEnabled,
    soundStyle,
    handleUndo,
  ]);

  const gameVariant: ScoreVariant =
    game.variant === 'infinite'
      ? 'infinite'
      : game.variant === 'futuristic'
        ? 'futuristic'
        : 'classic';

  return (
    <div className="app-shell">
      <GameBoard
        gameId={game.gameId}
        board={game.board}
        palette={palette}
        isRetro={isRetro}
        isFuturistic={isFuturistic}
        isInfinite={isInfiniteGame}
        retroColorMode={settings.retroColorMode}
        retroLcdTint={settings.retroLcdTint}
        selectedKeys={selectedKeys}
        hintKeys={hintKeys}
        showPatterns={settings.showPatterns}
        ghostBursts={ghostBursts}
        ambientColor={ambientColor}
        comboStreak={comboStreak}
        impactEvent={impactEvent}
        canvasRef={canvasRef}
        onCellTap={handleCellTap}
      >
        {game.isGameOver && showGameOverCard && (
          <GameOverOverlay
            score={game.score}
            remainingBalls={remainingBalls}
            colorCount={game.colorCount}
            boardLayout={game.layout}
            isFuturistic={gameVariant === 'futuristic'}
            isInfinite={gameVariant === 'infinite'}
            durationSec={game.durationSec ?? settings.infiniteDurationSec}
            maxCombo={game.maxCombo ?? 0}
            isBoardCleared={game.isBoardCleared}
            highScoreRank={lastGameRank}
            initialPlayerName={lastPlayerName}
            canUndo={gameVariant !== 'infinite' && game.history.length > 0}
            onSavePlayerName={handleSavePlayerName}
            onNewGame={() =>
              startFreshGame(
                settings.colorCount,
                desiredBoardLayout,
                activeVariant,
                true,
              )
            }
            onUndo={handleUndo}
            onDismiss={() => setShowGameOverCard(false)}
          />
        )}
      </GameBoard>

      <Sidebar
        score={game.score}
        lastDelta={lastDelta}
        remainingBalls={remainingBalls}
        colorCount={game.colorCount}
        boardLayout={game.layout}
        palette={palette}
        isRetro={isRetro}
        isFuturistic={isFuturistic}
        isInfinite={isInfiniteGame}
        specialBallsEnabled={settings.specialBallsEnabled}
        timeLeftSec={
          isInfiniteGame
            ? (game.timeLeftSec ??
              game.durationSec ??
              settings.infiniteDurationSec)
            : null
        }
        timerRunning={isInfiniteTimerRunning}
        retroColorMode={settings.retroColorMode}
        retroLcdTint={settings.retroLcdTint}
        selection={selectionPreview}
        comboStreak={comboStreak}
        comboTimerKey={comboTimerKey}
        comboWindowMs={getComboWindowMs(comboStreak)}
        canUndo={
          game.history.length > 0 && !(isInfiniteGame && game.isGameOver)
        }
        isGameOver={game.isGameOver}
        isBoardCleared={game.isBoardCleared}
        onHint={handleHint}
        onNewGame={handleRequestNewGame}
        onUndo={handleUndo}
        onOpenHighScores={() => setIsHighScoresOpen(true)}
        onOpenOptions={() => setIsOptionsOpen(true)}
      />

      {isOptionsOpen && (
        <OptionsModal
          settings={settings}
          palette={palette}
          activeBoardColorCount={game.colorCount}
          activeBoardLayout={game.layout}
          desiredBoardLayout={desiredBoardLayout}
          gameInProgress={game.moveCount > 0 && !game.isGameOver}
          onUpdateSettings={handleUpdateSettings}
          onApplyPendingBoardNow={() =>
            startFreshGame(
              settings.colorCount,
              desiredBoardLayout,
              activeVariant,
              true,
            )
          }
          onClose={() => setIsOptionsOpen(false)}
        />
      )}

      {isHighScoresOpen && (
        <HighScoresModal
          boards={highScoreBoards}
          initialColorCount={game.colorCount}
          initialLayout={game.layout}
          initialVariant={gameVariant}
          onClose={() => setIsHighScoresOpen(false)}
          onClearMode={handleClearScoresForMode}
        />
      )}

      {isConfirmNewOpen && (
        <ConfirmNewGameModal
          onCancel={() => setIsConfirmNewOpen(false)}
          onConfirm={() =>
            startFreshGame(
              settings.colorCount,
              desiredBoardLayout,
              activeVariant,
              true,
            )
          }
        />
      )}
    </div>
  );
}

export default App;
