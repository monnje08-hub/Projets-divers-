import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmNewGameModal } from './components/ConfirmNewGameModal';
import {
  GameBoard,
  type FloatingPopup,
  type FxParticle,
  type FxShockwave,
  type GhostBurst,
} from './components/GameBoard';
import { GameOverOverlay } from './components/GameOverOverlay';
import { HighScoresModal } from './components/HighScoresModal';
import { OptionsModal } from './components/OptionsModal';
import { Sidebar } from './components/Sidebar';
import { buildBallPalette, THEME_COLORS } from './constants/palette';
import {
  calculateGroupScore,
  countRemainingBalls,
  createBoard,
  executeMove,
  findConnectedGroup,
  findLargestGroup,
  posKey,
  type BoardLayout,
  type ColorCount,
  type Position,
} from './engine/gameEngine';
import {
  playCancelSound,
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

const COMBO_WINDOW_MS = 4500;
const MAX_COMBO_STREAK = 5;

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

function getComboBonusPoints(basePoints: number, streak: number): number {
  if (streak < 2) return 0;
  return Math.round(basePoints * (streak - 1) * 0.25) + streak * 2;
}

function getCalloutLabel(
  groupSize: number,
  comboStreak: number,
  isBoardCleared: boolean,
): string | undefined {
  if (isBoardCleared) return 'PARFAIT · +1 000';
  if (groupSize >= 12) return 'LÉGENDAIRE !';
  if (groupSize >= 8) return 'ÉNORME !';
  if (comboStreak >= 4) return `COMBO ×${comboStreak}`;
  if (groupSize >= 6) return 'EXCELLENT';
  if (comboStreak >= 2) return `COMBO ×${comboStreak}`;
  return undefined;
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
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [ambientColor, setAmbientColor] = useState<string | null>(null);
  const [impactKey, setImpactKey] = useState<number>(0);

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

  // Track screen orientation changes (and adapt fresh boards in Auto mode)
  useEffect(() => {
    const onResize = () => {
      const nextVp = detectViewportLayout();
      setViewportLayout(nextVp);
      if (settings.orientationMode === 'auto') {
        setGame((prev) => {
          if (prev.moveCount === 0 && !prev.isGameOver && prev.layout !== nextVp) {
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
    const nextStreak = isFuturistic
      ? Math.min(MAX_COMBO_STREAK, comboStreak + 1)
      : 0;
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

  const startFreshGame = useCallback(
    (
      colorCount: ColorCount,
      layout: BoardLayout,
      variant: ScoreVariant = activeVariant,
      withSound = true,
    ) => {
      setGame(createInitialGameState(colorCount, layout, variant));
      setSelectedGroup([]);
      setHintGroup([]);
      setGhostBursts([]);
      setParticles([]);
      setShockwaves([]);
      setPopups([]);
      setAmbientColor(null);
      setImpactKey(0);
      setLastDelta(null);
      setLastGameRank(null);
      setShowGameOverCard(false);
      setIsConfirmNewOpen(false);
      resetComboTimer();
      if (withSound) {
        playNewGameSound(settings.soundEnabled, soundStyle);
      }
    },
    [settings.soundEnabled, soundStyle, activeVariant, resetComboTimer],
  );

  const spawnFuturisticFx = useCallback(
    (
      removed: { id: number; color: number; row: number; col: number }[],
      pointsGained: number,
      groupSize: number,
      streak: number,
      isBoardCleared: boolean,
    ) => {
      if (removed.length === 0) return;

      const fxId = fxCounterRef.current++;
      const mainHex = palette[removed[0].color]?.hex ?? '#5FA8FF';
      setAmbientColor(mainHex);

      // Compute cluster centroid in grid coordinates
      let sumCol = 0;
      let sumRow = 0;
      for (const b of removed) {
        sumCol += b.col + 0.5;
        sumRow += b.row + 0.5;
      }
      const cx = sumCol / removed.length;
      const cy = sumRow / removed.length;

      // Cap total particles so huge clears stay silky 60fps
      const sampled =
        removed.length > 14 ? removed.slice(0, 14) : removed;
      const newParticles: FxParticle[] = [];
      const perBall = removed.length > 8 ? 2 : 3;

      for (const b of sampled) {
        const hex = palette[b.color]?.lightTop ?? mainHex;
        for (let i = 0; i < perBall; i++) {
          const angle = Math.random() * Math.PI * 2;
          const dist = 24 + Math.random() * 44;
          newParticles.push({
            id: `p-${fxId}-${b.id}-${i}`,
            x: b.col + 0.5,
            y: b.row + 0.5,
            dx: Math.cos(angle) * dist,
            dy: Math.sin(angle) * dist - 6,
            color: hex,
            size: 3.5 + Math.random() * 4,
          });
        }
      }

      const wave: FxShockwave = {
        id: fxId,
        col: cx,
        row: cy,
        color: mainHex,
        size: Math.min(4.8, 1.8 + groupSize * 0.24),
      };

      const label = getCalloutLabel(groupSize, streak, isBoardCleared);
      const popup: FloatingPopup = {
        id: fxId,
        col: cx,
        row: cy,
        pointsText: `+${pointsGained}`,
        label,
        color: mainHex,
      };

      setParticles((prev) => [...prev, ...newParticles]);
      setShockwaves((prev) => [...prev, wave]);
      setPopups((prev) => [...prev, popup]);

      if (groupSize >= 6 || streak >= 3 || isBoardCleared) {
        setImpactKey((prev) => prev + 1);
      }

      const particleIds = new Set(newParticles.map((p) => p.id));
      const cleanup = window.setTimeout(() => {
        setParticles((prev) => prev.filter((p) => !particleIds.has(p.id)));
        setShockwaves((prev) => prev.filter((w) => w.id !== fxId));
      }, 520);
      const popupCleanup = window.setTimeout(() => {
        setPopups((prev) => prev.filter((p) => p.id !== fxId));
      }, 880);
      timersRef.current.push(cleanup, popupCleanup);
    },
    [palette],
  );

  const commitMove = useCallback(
    (row: number, col: number) => {
      const result = executeMove(game.board, row, col);
      if (!result) return;

      setHintGroup([]);

      const burstId = burstCounterRef.current++;
      setGhostBursts((prev) => [...prev, { burstId, balls: result.removed }]);
      const cleanupTimer = window.setTimeout(
        () => {
          setGhostBursts((prev) => prev.filter((b) => b.burstId !== burstId));
        },
        isRetro ? 75 : isFuturistic ? 240 : 165,
      );
      timersRef.current.push(cleanupTimer);

      // Compute combo bonus exclusively in Futuristic mode
      let nextStreak = 0;
      let comboBonus = 0;
      let nextMaxCombo = game.maxCombo ?? 0;

      if (isFuturistic) {
        nextStreak = Math.min(MAX_COMBO_STREAK, comboStreak + 1);
        comboBonus = getComboBonusPoints(result.movePoints, nextStreak);
        nextMaxCombo = Math.max(nextMaxCombo, nextStreak);
        setComboStreak(nextStreak);
        setComboTimerKey((k) => k + 1);

        if (comboExpireTimerRef.current !== null) {
          window.clearTimeout(comboExpireTimerRef.current);
        }
        comboExpireTimerRef.current = window.setTimeout(() => {
          setComboStreak(0);
          comboExpireTimerRef.current = null;
        }, COMBO_WINDOW_MS);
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

      setGame({
        ...game,
        board: result.board,
        score: nextScore,
        moveCount: nextMoveCount,
        isGameOver: result.isGameOver,
        isBoardCleared: result.isBoardCleared,
        history: nextHistory,
        variant: effectiveVariant,
        maxCombo: nextMaxCombo,
      });

      setSelectedGroup([]);

      if (gained > 0) {
        setLastDelta({
          id: deltaCounterRef.current++,
          points: gained,
        });
      }

      if (isFuturistic) {
        spawnFuturisticFx(
          result.removed,
          gained,
          result.groupSize,
          nextStreak,
          result.isBoardCleared,
        );
      }

      playRemoveSound(
        settings.soundEnabled,
        result.groupSize,
        soundStyle,
        nextStreak || 1,
      );

      if (result.isGameOver) {
        resetComboTimer();
        const { boards, rank } = recordHighScore({
          id: game.gameId,
          playerName: lastPlayerName || undefined,
          score: nextScore,
          dateIso: new Date().toISOString(),
          clearedBoard: result.isBoardCleared,
          colorCount: game.colorCount,
          remainingBalls: result.remainingBalls,
          layout: game.layout,
          variant: effectiveVariant,
          maxCombo: effectiveVariant === 'futuristic' ? nextMaxCombo : undefined,
        });
        setHighScoreBoards(boards);
        setLastGameRank(rank);
        setShowGameOverCard(true);

        const soundTimer = window.setTimeout(() => {
          playGameOverSound(
            settings.soundEnabled,
            result.isBoardCleared,
            soundStyle,
          );
        }, 125);
        timersRef.current.push(soundTimer);
      }
    },
    [
      game,
      settings.soundEnabled,
      isRetro,
      isFuturistic,
      soundStyle,
      comboStreak,
      lastPlayerName,
      spawnFuturisticFx,
      resetComboTimer,
    ],
  );

  const handleHint = useCallback(() => {
    if (!isFuturistic || game.isGameOver) return;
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
      if (game.isGameOver) return;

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
    setShowGameOverCard(false);
    setLastDelta(null);
    resetComboTimer();
    playUndoSound(settings.soundEnabled, soundStyle);
  }, [game, settings.soundEnabled, soundStyle, resetComboTimer]);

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
          setHintGroup([]);
          setParticles([]);
          setShockwaves([]);
          setPopups([]);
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
          setGame(createInitialGameState(next.colorCount, nextLayout, nextVariant));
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
        popups={popups}
        ambientColor={ambientColor}
        impactKey={impactKey}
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
        comboWindowMs={COMBO_WINDOW_MS}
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
