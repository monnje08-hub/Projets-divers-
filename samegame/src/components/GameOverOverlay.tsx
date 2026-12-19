import { useState } from 'react';
import type { BoardLayout, ColorCount } from '../engine/gameEngine';
import { MAX_PLAYER_NAME_LENGTH } from '../engine/storage';

interface GameOverOverlayProps {
  score: number;
  remainingBalls: number;
  colorCount: ColorCount;
  boardLayout: BoardLayout;
  isFuturistic: boolean;
  isInfinite?: boolean;
  durationSec?: number;
  maxCombo: number;
  isBoardCleared: boolean;
  highScoreRank: number | null;
  initialPlayerName: string;
  canUndo: boolean;
  onSavePlayerName: (name: string) => void;
  onNewGame: () => void;
  onUndo: () => void;
  onDismiss: () => void;
}

const numberFormatter = new Intl.NumberFormat('fr-FR');

function formatDurationBadge(sec: number): string {
  if (sec < 60) return `Chrono ${sec} s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `Chrono ${m} min ${s} s` : `Chrono ${m} min`;
}

export function GameOverOverlay({
  score,
  remainingBalls,
  colorCount,
  boardLayout,
  isFuturistic,
  isInfinite = false,
  durationSec,
  maxCombo,
  isBoardCleared,
  highScoreRank,
  initialPlayerName,
  canUndo,
  onSavePlayerName,
  onNewGame,
  onUndo,
  onDismiss,
}: GameOverOverlayProps) {
  const [nameInput, setNameInput] = useState(initialPlayerName);
  const [savedNotice, setSavedNotice] = useState(false);

  const modeSummary = `${
    isInfinite
      ? 'Infini ∞ · '
      : isFuturistic
        ? 'Vaporwave 3D · '
        : ''
  }${colorCount}c · ${
    boardLayout === 'portrait' ? 'Vertical 10×20' : 'Horizontal 20×10'
  }`;

  const commitName = () => {
    if (highScoreRank === null) return;
    onSavePlayerName(nameInput);
    setSavedNotice(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    commitName();
  };

  return (
    <div className="gameover-backdrop" role="status" aria-live="polite">
      <div className="gameover-card">
        <div className="gameover-header">
          <span className="gameover-kicker">
            {isInfinite
              ? 'Chrono terminé'
              : isBoardCleared
                ? 'Félicitations'
                : 'Plus aucun coup possible'}{' '}
            · {modeSummary}
          </span>
          <h2 className="gameover-title">
            {isInfinite
              ? 'Temps écoulé !'
              : isBoardCleared
                ? 'Plateau entièrement vidé'
                : 'Partie terminée'}
          </h2>
        </div>

        <div className="gameover-score">{numberFormatter.format(score)}</div>

        <div className="gameover-badges">
          {isInfinite ? (
            durationSec ? (
              <span className="pill-badge">{formatDurationBadge(durationSec)}</span>
            ) : null
          ) : isBoardCleared ? (
            <span className="pill-badge is-success">Bonus +1 000 pts</span>
          ) : (
            <span className="pill-badge">
              {remainingBalls}{' '}
              {remainingBalls > 1 ? 'billes restantes' : 'bille restante'}
            </span>
          )}

          {(isFuturistic || isInfinite) && maxCombo >= 2 && (
            <span className="pill-badge is-accent">
              Combo max ×{maxCombo}
            </span>
          )}

          {highScoreRank !== null && (
            <span className="pill-badge is-accent">
              {highScoreRank === 1
                ? 'Nouveau record (#1)'
                : `Top 10 · #${highScoreRank}`}
            </span>
          )}
        </div>

        {highScoreRank !== null && (
          <form className="highscore-name-form" onSubmit={handleSubmit}>
            <label
              htmlFor="highscore-name-input"
              className="highscore-name-label"
            >
              Nom pour le Top 10
              {savedNotice && (
                <span className="highscore-saved-tag">Enregistré</span>
              )}
            </label>
            <div className="highscore-name-row">
              <input
                id="highscore-name-input"
                type="text"
                className="highscore-name-input"
                value={nameInput}
                maxLength={MAX_PLAYER_NAME_LENGTH}
                placeholder="Votre nom (optionnel)"
                autoComplete="nickname"
                onChange={(e) => {
                  setNameInput(e.target.value);
                  setSavedNotice(false);
                }}
              />
              <button
                id="btn-save-highscore-name"
                type="submit"
                className="tactile-btn"
                style={{ width: 'auto', minHeight: 34, padding: '4px 12px' }}
              >
                OK
              </button>
            </div>
          </form>
        )}

        <div className="gameover-actions">
          <button
            id="btn-gameover-new"
            type="button"
            className="tactile-btn is-primary gameover-primary-btn"
            onClick={() => {
              if (highScoreRank !== null) {
                onSavePlayerName(nameInput);
              }
              onNewGame();
            }}
          >
            Nouvelle partie
          </button>
          <div className="gameover-secondary-actions">
            {canUndo && (
              <button
                id="btn-gameover-undo"
                type="button"
                className="tactile-btn gameover-sec-btn"
                onClick={onUndo}
              >
                Annuler
              </button>
            )}
            <button
              id="btn-gameover-grid"
              type="button"
              className="tactile-btn gameover-sec-btn"
              onClick={() => {
                if (highScoreRank !== null) {
                  onSavePlayerName(nameInput);
                }
                onDismiss();
              }}
              title="Inspecter la grille finale"
            >
              Grille
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
