import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmNewGameModal } from './components/ConfirmNewGameModal';
import {
  GameBoard,
  type FloatingPopup,
  type FxFlash,
  type FxLightningArc,
  type FxParticle,
  type FxShockwave,
  type GhostBurst,
} from './components/GameBoard';
import { GameOverOverlay } from './components/GameOverOverlay';
import { HighScoresModal } from './components/HighScoresModal';
import { OptionsModal } from './components/OptionsModal';
import { Sidebar } from './components/Sidebar';
import {
  buildBallPalette,
  CYBERPUNK_COLORS,
  THEME_COLORS,
} from './constants/palette';
import {
  calculateGroupScore,
  countRemainingBalls,
  createBoard,
  executeMove,
  findChainReactionTarget,
  findConnectedGroup,
  findLargestGroup,
  getComboWindowMs,
  posKey,
  type Board,
  type BoardLayout,
  type ColorCount,
  type Position,
  type RemovedBall,
} from './engine/gameEngine';
import {
  playCancelSound,
  playChainArcSound,
  playGameOverSound,
  playHintSound,
  playNewGameSound,
  playRemoveSound,
  playSelectSound,
  playUndoSound,
  type SoundStyle,
} from './engine/sound';
import {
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
const MAX_CHAIN_WAVES_PER_MOVE = 6;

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
): SavedGameState {
  return {
    gameId: generateGameId(),
    board: createBoard(colorCount, layout),
    layout,
    score: 0,
    colorCount,
    moveCount: 0,
    isGameOver: false,
    isBoardCleared: false,
    history: [],
    variant,
    maxCombo: 0,
  };
}

/**
 * Unbounded combo bonus formula — scales endlessly (×2, ×5, ×10, ×20+!).
 */
function getComboBonusPoints(basePoints: number, streak: number): number {
  if (streak < 2) return 0;
  return Math.round(basePoints * (streak - 1) * 0.25) + streak * 3;
}

function getChainWavesForGroup(groupSize: number): number {
  if (groupSize >= 13) return 3;
  if (groupSize >= 9) return 2;
  if (groupSize >= 6) return 1;
  return 0;
}

function getCalloutLabel(
  groupSize: number,
  comboStreak: number,
  chainDepth: number,
  isBoardCleared: boolean,
): string | undefined {
  if (isBoardCleared) return 'PARFAIT · +1 000';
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

function computeCentroid(balls: readonly RemovedBall[]): {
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
      initialSettings.theme === 'futuristic' ? 'futuristic' : 'classic';
    return createInitialGameState(
      initialSettings.colorCount,
      initialLayout,
      initialVariant,
    );
  });

  const [highScoreBoards, setHighScoreBoards] = useState<HighScoreBoardMap>(
    () => loadHighScoreBoards(),
  );
  const [lastPlayerName, setLastPlayerName] = useState<string>(() =>
    loadLastPlayerName(),
  );

  const [selectedGroup, setSelectedGroup] = useState<Position[]>([]);
  const [hintGroup, setHintGroup] = useState<Position[]>([]);
  const [ghostBursts, setGhostBursts] = useState<GhostBurst[]>([]);
  const [particles, setParticles] = useState<FxParticle[]>([]);
  const [shockwaves, setShockwaves] = useState<FxShockwave[]>([]);
  const [flashes, setFlashes] = useState<FxFlash[]>([]);
  const [lightningArcs, setLightningArcs] = useState<FxLightningArc[]>([]);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [screenFlash, setScreenFlash] = useState<{
    id: number;
    color: string;
  } | null>(null);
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

  const burstCounterRef = useRef(1);
  const deltaCounterRef = useRef(1);
  const fxCounterRef = useRef(1);
  const comboExpireTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const chainTimersRef = useRef<number[]>([]);
  const isChainingRef = useRef<boolean>(false);
  const timersRef = useRef<number[]>([]);

  const isRetro = settings.theme === 'retro';
  const isFuturistic = settings.theme === 'futuristic';
  const activeVariant: ScoreVariant = isFuturistic ? 'futuristic' : 'classic';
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
              settings.theme === 'futuristic' ? 'futuristic' : 'classic',
            );
          }
          return prev;
        });
        setSelectedGroup([]);
        setHintGroup([]);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [settings.orientationMode, settings.colorCount, settings.theme]);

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
    document.documentElement.dataset.theme = settings.theme;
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
        settings.theme === 'dark' || settings.theme === 'futuristic'
          ? 'black'
          : 'default',
      );
    }
    const bridge = getAndroidBridge();
    const androidThemeKey =
      settings.theme === 'retro' && settings.retroLcdTint === 'sage'
        ? 'retro-sage'
        : settings.theme;
    if (bridge?.setThemeMode) {
      bridge.setThemeMode(androidThemeKey);
    } else if (bridge?.setDarkTheme) {
      bridge.setDarkTheme(
        settings.theme === 'dark' || settings.theme === 'futuristic',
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
    const first = selectedGroup[0];
    const ball = game.board[first.row]?.[first.col];
    if (!ball) return null;
    const points = calculateGroupScore(selectedGroup.length);
    const nextStreak = isFuturistic ? comboStreak + 1 : 0;
    const comboBonus =
      isFuturistic && nextStreak >= 2
        ? getComboBonusPoints(points, nextStreak)
        : 0;
    return {
      count: selectedGroup.length,
      points,
      comboBonus,
      color: ball.color,
    };
  }, [selectedGroup, game.board, isFuturistic, comboStreak]);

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

  const startFreshGame = useCallback(
    (
      colorCount: ColorCount,
      layout: BoardLayout,
      variant: ScoreVariant = activeVariant,
      withSound = true,
    ) => {
      cancelPendingChain();
      setGame(createInitialGameState(colorCount, layout, variant));
      setSelectedGroup([]);
      setHintGroup([]);
      setGhostBursts([]);
      setParticles([]);
      setShockwaves([]);
      setFlashes([]);
      setLightningArcs([]);
      setPopups([]);
      setScreenFlash(null);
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
      settings.soundEnabled,
      soundStyle,
      activeVariant,
      resetComboTimer,
    ],
  );

  const spawnExplosionFx = useCallback(
    (
      removed: readonly RemovedBall[],
      pointsGained: number,
      groupSize: number,
      streak: number,
      chainDepth: number,
      isBoardCleared: boolean,
      arcFrom?: { col: number; row: number },
    ): { col: number; row: number } => {
      const centroid = computeCentroid(removed);
      if (removed.length === 0) return centroid;

      const fxId = fxCounterRef.current++;
      const mainHex = palette[removed[0].color]?.hex ?? '#00E8FF';
      const brightHex = palette[removed[0].color]?.lightTop ?? '#7DF5FF';
      setAmbientColor(mainHex);

      const isMega = groupSize >= 6 || chainDepth >= 1 || streak >= 5;
      const sampled = removed.length > 16 ? removed.slice(0, 16) : removed;
      const newParticles: FxParticle[] = [];
      const perBall = isMega
        ? removed.length > 10
          ? 3
          : 5
        : removed.length > 8
          ? 2
          : 3;

      for (const b of sampled) {
        const orbHex = palette[b.color]?.lightTop ?? brightHex;
        for (let i = 0; i < perBall; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = isMega ? 42 + Math.random() * 78 : 26 + Math.random() * 44;
          const isSpark = i % 2 === 0;
          newParticles.push({
            id: `p-${fxId}-${b.id}-${i}`,
            x: b.col + 0.5,
            y: b.row + 0.5,
            dx: Math.cos(angle) * speed,
            dy: Math.sin(angle) * speed - (isMega ? 10 : 5),
            color: isSpark && Math.random() > 0.55 ? '#FFFFFF' : orbHex,
            size: isSpark ? 3.5 + Math.random() * 3.5 : 4 + Math.random() * 4.5,
            kind: isSpark ? 'spark' : 'orb',
            angleDeg: (angle * 180) / Math.PI,
          });
        }
      }

      const wave: FxShockwave = {
        id: fxId,
        col: centroid.col,
        row: centroid.row,
        color: mainHex,
        size: Math.min(6.4, (isMega ? 2.4 : 1.7) + groupSize * 0.28 + chainDepth * 0.55),
        mega: isMega,
      };

      const flash: FxFlash = {
        id: fxId,
        col: centroid.col,
        row: centroid.row,
        color: brightHex,
        size: Math.min(5.5, (isMega ? 2.6 : 1.5) + groupSize * 0.22),
      };

      const label = getCalloutLabel(
        groupSize,
        streak,
        chainDepth,
        isBoardCleared,
      );
      const popup: FloatingPopup = {
        id: fxId,
        col: centroid.col,
        row: centroid.row,
        pointsText: `+${pointsGained}`,
        label,
        color: mainHex,
        isChain: chainDepth > 0 || streak >= 6,
      };

      setParticles((prev) => [...prev, ...newParticles]);
      setShockwaves((prev) => [...prev, wave]);
      setFlashes((prev) => [...prev, flash]);
      setPopups((prev) => [...prev, popup]);

      if (arcFrom) {
        const arc: FxLightningArc = {
          id: fxId,
          fromCol: arcFrom.col,
          fromRow: arcFrom.row,
          toCol: centroid.col,
          toRow: centroid.row,
          color: mainHex,
        };
        setLightningArcs((prev) => [...prev, arc]);
        const arcCleanup = window.setTimeout(() => {
          setLightningArcs((prev) => prev.filter((a) => a.id !== fxId));
        }, 420);
        timersRef.current.push(arcCleanup);
      }

      if (isMega || isBoardCleared) {
        const level: 1 | 2 | 3 =
          chainDepth >= 2 || groupSize >= 10 || isBoardCleared
            ? 3
            : chainDepth >= 1 || groupSize >= 6 || streak >= 5
              ? 2
              : 1;
        setImpactEvent({ id: fxId, level });
        setScreenFlash({ id: fxId, color: mainHex });
        const sfCleanup = window.setTimeout(() => {
          setScreenFlash((curr) => (curr?.id === fxId ? null : curr));
        }, 320);
        timersRef.current.push(sfCleanup);
      }

      const particleIds = new Set(newParticles.map((p) => p.id));
      const fxCleanup = window.setTimeout(() => {
        setParticles((prev) => prev.filter((p) => !particleIds.has(p.id)));
        setShockwaves((prev) => prev.filter((w) => w.id !== fxId));
        setFlashes((prev) => prev.filter((f) => f.id !== fxId));
      }, 560);
      const popupCleanup = window.setTimeout(() => {
        setPopups((prev) => prev.filter((p) => p.id !== fxId));
      }, 940);
      timersRef.current.push(fxCleanup, popupCleanup);

      return centroid;
    },
    [palette],
  );

  const spawnClearFireworks = useCallback(
    (layout: BoardLayout) => {
      const cols = layout === 'portrait' ? 10 : 20;
      const rows = layout === 'portrait' ? 20 : 10;
      CYBERPUNK_COLORS.forEach((hex, idx) => {
        const t = window.setTimeout(() => {
          const cx = cols * (0.2 + Math.random() * 0.6);
          const cy = rows * (0.2 + Math.random() * 0.6);
          const fwId = fxCounterRef.current++;
          const burstParticles: FxParticle[] = [];
          for (let i = 0; i < 14; i++) {
            const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.2;
            const speed = 45 + Math.random() * 65;
            burstParticles.push({
              id: `fw-${fwId}-${i}`,
              x: cx,
              y: cy,
              dx: Math.cos(angle) * speed,
              dy: Math.sin(angle) * speed,
              color: i % 3 === 0 ? '#FFFFFF' : hex,
              size: 4 + Math.random() * 3,
              kind: i % 2 === 0 ? 'spark' : 'orb',
              angleDeg: (angle * 180) / Math.PI,
            });
          }
          setParticles((prev) => [...prev, ...burstParticles]);
          setShockwaves((prev) => [
            ...prev,
            { id: fwId, col: cx, row: cy, color: hex, size: 4.5, mega: true },
          ]);
          setFlashes((prev) => [
            ...prev,
            { id: fwId, col: cx, row: cy, color: hex, size: 3.4 },
          ]);
          const pids = new Set(burstParticles.map((p) => p.id));
          const cleanup = window.setTimeout(() => {
            setParticles((prev) => prev.filter((p) => !pids.has(p.id)));
            setShockwaves((prev) => prev.filter((w) => w.id !== fwId));
            setFlashes((prev) => prev.filter((f) => f.id !== fwId));
          }, 600);
          timersRef.current.push(cleanup);
        }, idx * 140);
        timersRef.current.push(t);
      });
    },
    [],
  );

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
        maxCombo: variant === 'futuristic' ? maxCombo : undefined,
      });
      setHighScoreBoards(boards);
      setLastGameRank(rank);
      setShowGameOverCard(true);

      if (variant === 'futuristic' && isBoardCleared) {
        spawnClearFireworks(layout);
      }

      const soundTimer = window.setTimeout(() => {
        playGameOverSound(settings.soundEnabled, isBoardCleared, soundStyle);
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

  const commitMove = useCallback(
    (row: number, col: number) => {
      if (isChainingRef.current) return;
      const result = executeMove(game.board, row, col);
      if (!result) return;

      setHintGroup([]);

      const burstId = burstCounterRef.current++;
      setGhostBursts((prev) => [...prev, { burstId, balls: result.removed }]);
      const cleanupTimer = window.setTimeout(
        () => {
          setGhostBursts((prev) => prev.filter((b) => b.burstId !== burstId));
        },
        isRetro ? 75 : isFuturistic ? 250 : 165,
      );
      timersRef.current.push(cleanupTimer);

      let nextStreak = 0;
      let comboBonus = 0;
      let nextMaxCombo = game.maxCombo ?? 0;

      if (isFuturistic) {
        // Unbounded combo multiplier!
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

      if (gained > 0) {
        setLastDelta({
          id: deltaCounterRef.current++,
          points: gained,
        });
      }

      let lastEpicenter: { col: number; row: number } | undefined;
      if (isFuturistic) {
        lastEpicenter = spawnExplosionFx(
          result.removed,
          gained,
          result.groupSize,
          nextStreak,
          0,
          result.isBoardCleared,
        );
      }

      playRemoveSound(
        settings.soundEnabled,
        result.groupSize,
        soundStyle,
        nextStreak || 1,
        false,
      );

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

      // Futuristic 3D Cascading Chain Reactions!
      const initialWaves = isFuturistic
        ? getChainWavesForGroup(result.groupSize)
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
            const chainRes = executeMove(currBoard, target[0].row, target[0].col);
            if (!chainRes) {
              isChainingRef.current = false;
              return;
            }

            const cBurstId = burstCounterRef.current++;
            setGhostBursts((prev) => [
              ...prev,
              { burstId: cBurstId, balls: chainRes.removed },
            ]);
            const cClean = window.setTimeout(() => {
              setGhostBursts((prev) =>
                prev.filter((b) => b.burstId !== cBurstId),
              );
            }, 250);
            timersRef.current.push(cClean);

            const stepStreak = currStreak + 1;
            const stepMaxCombo = Math.max(currMaxCombo, stepStreak);
            const stepComboBonus = getComboBonusPoints(
              chainRes.movePoints,
              stepStreak,
            );
            const chainBonus = chainDepth * 15;
            const stepGain =
              chainRes.totalPointsGained + stepComboBonus + chainBonus;
            const updatedScore = currScore + stepGain;

            setComboStreak(stepStreak);
            refreshComboDecay(stepStreak);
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

            const nextCenter = spawnExplosionFx(
              chainRes.removed,
              stepGain,
              chainRes.groupSize,
              stepStreak,
              chainDepth,
              chainRes.isBoardCleared,
              prevCenter,
            );

            playRemoveSound(
              settings.soundEnabled,
              chainRes.groupSize,
              'futuristic',
              stepStreak,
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

            // Bonus chain wave if this explosion itself hit 6+ balls!
            const bonusWave = chainRes.groupSize >= 6 ? 1 : 0;
            const nextWavesLeft = Math.min(
              MAX_CHAIN_WAVES_PER_MOVE - chainDepth,
              wavesLeft - 1 + bonusWave,
            );

            if (nextWavesLeft > 0) {
              runChainStep(
                chainRes.board,
                updatedScore,
                stepStreak,
                stepMaxCombo,
                nextCenter,
                chainDepth + 1,
                nextWavesLeft,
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
      isRetro,
      isFuturistic,
      soundStyle,
      comboStreak,
      refreshComboDecay,
      spawnExplosionFx,
      finalizeGameOver,
    ],
  );

  const handleHint = useCallback(() => {
    if (!isFuturistic || game.isGameOver || isChainingRef.current) return;
    const largest = findLargestGroup(game.board);
    if (largest.length < 2) return;
    setHintGroup(largest);
    setSelectedGroup([]);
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
        game.variant === 'futuristic' ? 'futuristic' : 'classic';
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

      const group = findConnectedGroup(game.board, row, col);
      if (group.length < 2) {
        if (selectedGroup.length > 0) {
          setSelectedGroup([]);
          playCancelSound(settings.soundEnabled, soundStyle);
        }
        return;
      }

      if (settings.tapMode === 'one-tap') {
        commitMove(row, col);
        return;
      }

      if (selectedKeys.has(posKey(row, col))) {
        commitMove(row, col);
      } else {
        setSelectedGroup(group);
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
      selectedGroup.length,
      selectedKeys,
      settings.tapMode,
      settings.soundEnabled,
      soundStyle,
      isFuturistic,
      palette,
      commitMove,
    ],
  );

  const handleUndo = useCallback(() => {
    if (game.history.length === 0) return;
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
    setHintGroup([]);
    setGhostBursts([]);
    setLightningArcs([]);
    setShowGameOverCard(false);
    setLastDelta(null);
    resetComboTimer();
    playUndoSound(settings.soundEnabled, soundStyle);
  }, [
    game,
    cancelPendingChain,
    settings.soundEnabled,
    soundStyle,
    resetComboTimer,
  ]);

  const handleRequestNewGame = useCallback(() => {
    if (game.moveCount > 0 && !game.isGameOver) {
      setIsConfirmNewOpen(true);
    } else {
      startFreshGame(settings.colorCount, desiredBoardLayout, activeVariant, true);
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
        }
        if (patch.theme !== 'futuristic' && prev.theme === 'futuristic') {
          cancelPendingChain();
          setHintGroup([]);
          setParticles([]);
          setShockwaves([]);
          setFlashes([]);
          setLightningArcs([]);
          setPopups([]);
          setScreenFlash(null);
          resetComboTimer();
        }
        const nextLayout = resolveDesiredLayout(
          next.orientationMode,
          viewportLayout,
        );
        const nextVariant: ScoreVariant =
          next.theme === 'futuristic' ? 'futuristic' : 'classic';
        const shouldRegenerateFreshBoard =
          game.moveCount === 0 &&
          !game.isGameOver &&
          (next.colorCount !== game.colorCount || nextLayout !== game.layout);

        if (shouldRegenerateFreshBoard) {
          setGame(
            createInitialGameState(next.colorCount, nextLayout, nextVariant),
          );
          setSelectedGroup([]);
          setHintGroup([]);
        } else if (
          game.moveCount === 0 &&
          !game.isGameOver &&
          game.variant !== nextVariant
        ) {
          setGame((g) => ({ ...g, variant: nextVariant }));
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
    game.variant === 'futuristic' ? 'futuristic' : 'classic';

  return (
    <div className="app-shell">
      <GameBoard
        gameId={game.gameId}
        board={game.board}
        palette={palette}
        isRetro={isRetro}
        isFuturistic={isFuturistic}
        retroColorMode={settings.retroColorMode}
        retroLcdTint={settings.retroLcdTint}
        selectedKeys={selectedKeys}
        hintKeys={hintKeys}
        showPatterns={settings.showPatterns}
        ghostBursts={ghostBursts}
        particles={particles}
        shockwaves={shockwaves}
        flashes={flashes}
        lightningArcs={lightningArcs}
        popups={popups}
        screenFlash={screenFlash}
        ambientColor={ambientColor}
        comboStreak={comboStreak}
        impactEvent={impactEvent}
        onCellTap={handleCellTap}
      >
        {game.isGameOver && showGameOverCard && (
          <GameOverOverlay
            score={game.score}
            remainingBalls={remainingBalls}
            colorCount={game.colorCount}
            boardLayout={game.layout}
            isFuturistic={gameVariant === 'futuristic'}
            maxCombo={game.maxCombo ?? 0}
            isBoardCleared={game.isBoardCleared}
            highScoreRank={lastGameRank}
            initialPlayerName={lastPlayerName}
            canUndo={game.history.length > 0}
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
        retroColorMode={settings.retroColorMode}
        retroLcdTint={settings.retroLcdTint}
        selection={selectionPreview}
        comboStreak={comboStreak}
        comboTimerKey={comboTimerKey}
        comboWindowMs={getComboWindowMs(comboStreak)}
        canUndo={game.history.length > 0}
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
          onConfirm={() =>
            startFreshGame(
              settings.colorCount,
              desiredBoardLayout,
              activeVariant,
              true,
            )
          }
          onCancel={() => setIsConfirmNewOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
