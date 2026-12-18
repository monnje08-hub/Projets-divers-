import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmNewGameModal } from './components/ConfirmNewGameModal';
import { GameBoard, type GhostBurst } from './components/GameBoard';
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
  posKey,
  type BoardLayout,
  type ColorCount,
  type Position,
} from './engine/gameEngine';
import {
  playCancelSound,
  playGameOverSound,
  playNewGameSound,
  playRemoveSound,
  playSelectSound,
  playUndoSound,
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
} from './engine/storage';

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
    return createInitialGameState(initialSettings.colorCount, initialLayout);
  });

  const [highScoreBoards, setHighScoreBoards] = useState<HighScoreBoardMap>(
    () => loadHighScoreBoards(),
  );
  const [lastPlayerName, setLastPlayerName] = useState<string>(() =>
    loadLastPlayerName(),
  );

  const [selectedGroup, setSelectedGroup] = useState<Position[]>([]);
  const [ghostBursts, setGhostBursts] = useState<GhostBurst[]>([]);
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
  const timersRef = useRef<number[]>([]);

  const isRetro = settings.theme === 'retro';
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
            return createInitialGameState(settings.colorCount, nextVp);
          }
          return prev;
        });
        setSelectedGroup([]);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [settings.orientationMode, settings.colorCount]);

  // Cleanup active animation timers on unmount
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Sync theme, retro LCD tint, orientation, meta theme-color, and Android native bridge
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
        settings.theme === 'dark' ? 'black' : 'default',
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
      bridge.setDarkTheme(settings.theme === 'dark');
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

  const selectionPreview = useMemo(() => {
    if (selectedGroup.length < 2) return null;
    const first = selectedGroup[0];
    const ball = game.board[first.row]?.[first.col];
    if (!ball) return null;
    return {
      count: selectedGroup.length,
      points: calculateGroupScore(selectedGroup.length),
      color: ball.color,
    };
  }, [selectedGroup, game.board]);

  const startFreshGame = useCallback(
    (colorCount: ColorCount, layout: BoardLayout, withSound = true) => {
      setGame(createInitialGameState(colorCount, layout));
      setSelectedGroup([]);
      setGhostBursts([]);
      setLastDelta(null);
      setLastGameRank(null);
      setShowGameOverCard(false);
      setIsConfirmNewOpen(false);
      if (withSound) {
        playNewGameSound(settings.soundEnabled, isRetro);
      }
    },
    [settings.soundEnabled, isRetro],
  );

  const commitMove = useCallback(
    (row: number, col: number) => {
      const result = executeMove(game.board, row, col);
      if (!result) return;

      const burstId = burstCounterRef.current++;
      setGhostBursts((prev) => [...prev, { burstId, balls: result.removed }]);
      const cleanupTimer = window.setTimeout(
        () => {
          setGhostBursts((prev) => prev.filter((b) => b.burstId !== burstId));
        },
        isRetro ? 75 : 165,
      );
      timersRef.current.push(cleanupTimer);

      const nextScore = game.score + result.totalPointsGained;
      const nextMoveCount = game.moveCount + 1;
      const nextHistory = [
        ...game.history,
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
        moveCount: nextMoveCount,
        isGameOver: result.isGameOver,
        isBoardCleared: result.isBoardCleared,
        history: nextHistory,
      });

      setSelectedGroup([]);

      if (result.totalPointsGained > 0) {
        setLastDelta({
          id: deltaCounterRef.current++,
          points: result.totalPointsGained,
        });
      }

      playRemoveSound(settings.soundEnabled, result.groupSize, isRetro);

      if (result.isGameOver) {
        const { boards, rank } = recordHighScore({
          id: game.gameId,
          playerName: lastPlayerName || undefined,
          score: nextScore,
          dateIso: new Date().toISOString(),
          clearedBoard: result.isBoardCleared,
          colorCount: game.colorCount,
          remainingBalls: result.remainingBalls,
          layout: game.layout,
        });
        setHighScoreBoards(boards);
        setLastGameRank(rank);
        setShowGameOverCard(true);

        const soundTimer = window.setTimeout(() => {
          playGameOverSound(
            settings.soundEnabled,
            result.isBoardCleared,
            isRetro,
          );
        }, 125);
        timersRef.current.push(soundTimer);
      }
    },
    [game, settings.soundEnabled, isRetro, lastPlayerName],
  );

  const handleSavePlayerName = useCallback(
    (name: string) => {
      const updated = updateHighScorePlayerName(
        game.gameId,
        game.colorCount,
        game.layout,
        name,
      );
      setHighScoreBoards(updated);
      const trimmed = name.trim();
      if (trimmed) {
        setLastPlayerName(trimmed);
      }
    },
    [game.gameId, game.colorCount, game.layout],
  );

  const handleCellTap = useCallback(
    (row: number, col: number) => {
      if (game.isGameOver) return;

      const group = findConnectedGroup(game.board, row, col);
      if (group.length < 2) {
        if (selectedGroup.length > 0) {
          setSelectedGroup([]);
          playCancelSound(settings.soundEnabled, isRetro);
        }
        return;
      }

      if (settings.tapMode === 'one-tap') {
        commitMove(row, col);
        return;
      }

      // Default 2-tap Psion stylus mode
      if (selectedKeys.has(posKey(row, col))) {
        commitMove(row, col);
      } else {
        setSelectedGroup(group);
        playSelectSound(settings.soundEnabled, isRetro);
      }
    },
    [
      game.board,
      game.isGameOver,
      selectedGroup.length,
      selectedKeys,
      settings.tapMode,
      settings.soundEnabled,
      isRetro,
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
    setGhostBursts([]);
    setShowGameOverCard(false);
    setLastDelta(null);
    playUndoSound(settings.soundEnabled, isRetro);
  }, [game, settings.soundEnabled, isRetro]);

  const handleRequestNewGame = useCallback(() => {
    if (game.moveCount > 0 && !game.isGameOver) {
      setIsConfirmNewOpen(true);
    } else {
      startFreshGame(settings.colorCount, desiredBoardLayout, true);
    }
  }, [
    game.moveCount,
    game.isGameOver,
    settings.colorCount,
    desiredBoardLayout,
    startFreshGame,
  ]);

  const handleUpdateSettings = useCallback(
    (patch: Partial<GameSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (patch.tapMode === 'one-tap') {
          setSelectedGroup([]);
        }
        const nextLayout = resolveDesiredLayout(
          next.orientationMode,
          viewportLayout,
        );
        const shouldRegenerateFreshBoard =
          game.moveCount === 0 &&
          !game.isGameOver &&
          (next.colorCount !== game.colorCount || nextLayout !== game.layout);

        if (shouldRegenerateFreshBoard) {
          setGame(createInitialGameState(next.colorCount, nextLayout));
          setSelectedGroup([]);
        }
        return next;
      });
    },
    [game.moveCount, game.isGameOver, game.colorCount, game.layout, viewportLayout],
  );

  const handleClearScoresForMode = useCallback(
    (colorCount: ColorCount, layout: BoardLayout) => {
      const updated = clearHighScoresForMode(colorCount, layout);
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
          playCancelSound(settings.soundEnabled, isRetro);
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
    isRetro,
    handleUndo,
  ]);

  return (
    <div className="app-shell">
      <GameBoard
        gameId={game.gameId}
        board={game.board}
        palette={palette}
        isRetro={isRetro}
        retroColorMode={settings.retroColorMode}
        retroLcdTint={settings.retroLcdTint}
        selectedKeys={selectedKeys}
        showPatterns={settings.showPatterns}
        ghostBursts={ghostBursts}
        onCellTap={handleCellTap}
      >
        {game.isGameOver && showGameOverCard && (
          <GameOverOverlay
            score={game.score}
            remainingBalls={remainingBalls}
            colorCount={game.colorCount}
            boardLayout={game.layout}
            isBoardCleared={game.isBoardCleared}
            highScoreRank={lastGameRank}
            initialPlayerName={lastPlayerName}
            canUndo={game.history.length > 0}
            onSavePlayerName={handleSavePlayerName}
            onNewGame={() =>
              startFreshGame(settings.colorCount, desiredBoardLayout, true)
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
        retroColorMode={settings.retroColorMode}
        retroLcdTint={settings.retroLcdTint}
        selection={selectionPreview}
        canUndo={game.history.length > 0}
        isGameOver={game.isGameOver}
        isBoardCleared={game.isBoardCleared}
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
            startFreshGame(settings.colorCount, desiredBoardLayout, true)
          }
          onClose={() => setIsOptionsOpen(false)}
        />
      )}

      {isHighScoresOpen && (
        <HighScoresModal
          boards={highScoreBoards}
          initialColorCount={game.colorCount}
          initialLayout={game.layout}
          onClose={() => setIsHighScoresOpen(false)}
          onClearMode={handleClearScoresForMode}
        />
      )}

      {isConfirmNewOpen && (
        <ConfirmNewGameModal
          onConfirm={() =>
            startFreshGame(settings.colorCount, desiredBoardLayout, true)
          }
          onCancel={() => setIsConfirmNewOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
