import {
  RETRO_GRAY_SWATCHES,
  RETRO_SAGE_SWATCHES,
  type BallPaletteEntry,
} from '../constants/palette';
import type {
  RetroColorMode,
  RetroLcdTint,
} from '../constants/retroSprites';
import type { BoardLayout, ColorCount, ColorId } from '../engine/gameEngine';

interface SelectionPreview {
  readonly count: number;
  readonly points: number;
  readonly color: ColorId;
}

interface SidebarProps {
  score: number;
  lastDelta: { id: number; points: number } | null;
  remainingBalls: number;
  colorCount: ColorCount;
  boardLayout: BoardLayout;
  palette: readonly BallPaletteEntry[];
  isRetro: boolean;
  retroColorMode: RetroColorMode;
  retroLcdTint: RetroLcdTint;
  selection: SelectionPreview | null;
  canUndo: boolean;
  isGameOver: boolean;
  isBoardCleared: boolean;
  onNewGame: () => void;
  onUndo: () => void;
  onOpenHighScores: () => void;
  onOpenOptions: () => void;
}

const numberFormatter = new Intl.NumberFormat('fr-FR');
const FRENCH_WEEKDAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

function getEpocShortDate(): string {
  const now = new Date();
  const day = FRENCH_WEEKDAYS[now.getDay()] ?? 'Ven';
  return `${day} ${now.getDate()}`;
}

export function Sidebar({
  score,
  lastDelta,
  remainingBalls,
  colorCount,
  boardLayout,
  palette,
  isRetro,
  retroColorMode,
  retroLcdTint,
  selection,
  canUndo,
  isGameOver,
  isBoardCleared,
  onNewGame,
  onUndo,
  onOpenHighScores,
  onOpenOptions,
}: SidebarProps) {
  const retroSwatches =
    retroLcdTint === 'sage' ? RETRO_SAGE_SWATCHES : RETRO_GRAY_SWATCHES;
  const selectionDotColor = selection
    ? isRetro && retroColorMode === 'grayscale'
      ? retroSwatches[selection.color]
      : palette[selection.color].hex
    : undefined;

  return (
    <aside className="sidebar" aria-label="Panneau de contrôle et score">
      <div className="sidebar-top">
        <div className="sidebar-brand-row">
          <div className="brand-title-group">
            <h1 className="brand-title">SameGame</h1>
            <span
              className="brand-meta"
              title={`${colorCount} couleurs · ${boardLayout === 'portrait' ? '10×20' : '20×10'}`}
            >
              {colorCount}c · {boardLayout === 'portrait' ? '10×20' : '20×10'}
            </span>
          </div>
          <button
            id="btn-options"
            type="button"
            className="icon-btn"
            onClick={onOpenOptions}
            aria-label="Options"
            title="Options"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="4" y1="7" x2="20" y2="7" />
              <circle cx="9" cy="7" r="2.2" fill="var(--btn-bg)" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <circle cx="15.5" cy="12" r="2.2" fill="var(--btn-bg)" />
              <line x1="4" y1="17" x2="20" y2="17" />
              <circle cx="10.5" cy="17" r="2.2" fill="var(--btn-bg)" />
            </svg>
          </button>
        </div>

        <div className="score-panel" aria-live="polite">
          <span className="panel-label">Score</span>
          <div className="score-value-row">
            <span id="score-display" className="score-value">
              {numberFormatter.format(score)}
            </span>
            {lastDelta && lastDelta.points > 0 && (
              <span key={lastDelta.id} className="score-delta">
                +{numberFormatter.format(lastDelta.points)}
              </span>
            )}
          </div>
        </div>

        <div
          id="selection-readout"
          className={`status-readout ${isBoardCleared ? 'is-cleared' : ''}`}
          aria-live="polite"
        >
          {selection ? (
            <>
              <div className="status-readout-line">
                <span
                  className="status-color-dot"
                  style={{ backgroundColor: selectionDotColor }}
                />
                <span>
                  {selection.count} billes · +{numberFormatter.format(selection.points)}{' '}
                  {selection.points > 1 ? 'pts' : 'pt'}
                </span>
              </div>
              <div className="status-readout-sub">
                Touchez à nouveau pour valider
              </div>
            </>
          ) : isGameOver ? (
            <>
              <div className="status-readout-line">
                {isBoardCleared ? 'Plateau vidé' : 'Fin de partie'}
              </div>
              <div className="status-readout-sub">
                {isBoardCleared
                  ? 'Bonus +1 000 pts inclus'
                  : `${remainingBalls} ${remainingBalls > 1 ? 'billes restantes' : 'bille restante'}`}
              </div>
            </>
          ) : (
            <>
              <div className="status-readout-line">
                {remainingBalls} {remainingBalls > 1 ? 'billes' : 'bille'}
              </div>
              <div className="status-readout-sub">
                {remainingBalls > 1 ? 'restantes' : 'restante'}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="sidebar-actions">
        <button
          id="btn-high-scores"
          type="button"
          className="tactile-btn is-compact-label"
          onClick={onOpenHighScores}
        >
          Meilleurs scores
        </button>

        <button
          id="btn-new-game"
          type="button"
          className="tactile-btn"
          onClick={onNewGame}
        >
          {isRetro ? 'Nouv.' : 'Nouv'}
        </button>

        <button
          id="btn-undo"
          type="button"
          className="tactile-btn"
          onClick={onUndo}
          disabled={!canUndo}
        >
          Annuler
        </button>

        {isRetro && (
          <div className="retro-epoc-footer" aria-hidden="true">
            <span>{getEpocShortDate()}</span>
            <span className="retro-battery-icon">
              <span className="retro-battery-tip" />
              <span className="retro-battery-body">
                <span className="retro-battery-bar" />
                <span className="retro-battery-bar" />
                <span className="retro-battery-bar" />
              </span>
            </span>
          </div>
        )}
      </div>
    </aside>
  );
}
