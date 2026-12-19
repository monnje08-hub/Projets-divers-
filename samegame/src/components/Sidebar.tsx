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
  readonly comboBonus: number;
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
  isFuturistic: boolean;
  retroColorMode: RetroColorMode;
  retroLcdTint: RetroLcdTint;
  selection: SelectionPreview | null;
  comboStreak: number;
  comboTimerKey: number;
  comboWindowMs: number;
  canUndo: boolean;
  isGameOver: boolean;
  isBoardCleared: boolean;
  onHint: () => void;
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
  isFuturistic,
  retroColorMode,
  retroLcdTint,
  selection,
  comboStreak,
  comboTimerKey,
  comboWindowMs,
  canUndo,
  isGameOver,
  isBoardCleared,
  onHint,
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
              title={`${colorCount} couleurs · ${boardLayout === 'portrait' ? '10×20' : '20×10'}${isFuturistic ? ' · 3D' : ''}`}
            >
              {colorCount}c · {boardLayout === 'portrait' ? '10×20' : '20×10'}
              {isFuturistic ? ' · 3D' : ''}
            </span>
          </div>
          <div className="brand-actions">
            {isFuturistic && !isGameOver && (
              <button
                id="btn-hint"
                type="button"
                className="icon-btn"
                onClick={onHint}
                aria-label="Indice : plus grand groupe"
                title="Indice (plus grand groupe)"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 2L14.6 8.6L21 9.4L16.2 13.8L17.6 20.2L12 16.9L6.4 20.2L7.8 13.8L3 9.4L9.4 8.6L12 2Z" />
                </svg>
              </button>
            )}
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
        </div>

        <div className="score-panel" aria-live="polite">
          <div className="score-label-row">
            <span className="panel-label">Score</span>
            {isFuturistic && comboStreak >= 2 && !isGameOver && (
              <span
                key={`combo-${comboTimerKey}`}
                id="combo-badge"
                className={`combo-badge ${
                  comboStreak >= 10
                    ? 'is-tier-4'
                    : comboStreak >= 7
                      ? 'is-tier-3'
                      : comboStreak >= 4
                        ? 'is-tier-2'
                        : 'is-tier-1'
                }`}
              >
                COMBO ×{comboStreak}
              </span>
            )}
          </div>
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
          {isFuturistic && comboStreak >= 2 && !isGameOver && (
            <div className="combo-bar-track" aria-hidden="true">
              <div
                key={`bar-${comboTimerKey}`}
                className={`combo-bar-fill ${
                  comboStreak >= 10
                    ? 'is-tier-4'
                    : comboStreak >= 7
                      ? 'is-tier-3'
                      : comboStreak >= 4
                        ? 'is-tier-2'
                        : 'is-tier-1'
                }`}
                style={
                  {
                    '--combo-duration': `${comboWindowMs}ms`,
                  } as React.CSSProperties
                }
              />
            </div>
          )}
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
                  {selection.count} billes · +
                  {numberFormatter.format(
                    selection.points + selection.comboBonus,
                  )}{' '}
                  {selection.points + selection.comboBonus > 1 ? 'pts' : 'pt'}
                </span>
              </div>
              <div className="status-readout-sub">
                {isFuturistic && selection.count >= 6
                  ? `Réaction en chaîne${selection.comboBonus > 0 ? ` · ×${comboStreak + 1}` : ' !'}`
                  : selection.comboBonus > 0
                    ? `Dont +${selection.comboBonus} combo (×${comboStreak + 1})`
                    : 'Touchez à nouveau pour valider'}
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
