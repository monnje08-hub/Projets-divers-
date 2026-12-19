import { useState } from 'react';
import type { BoardLayout, ColorCount } from '../engine/gameEngine';
import {
  getScoresForMode,
  type HighScoreBoardMap,
  type ScoreVariant,
} from '../engine/storage';

interface HighScoresModalProps {
  boards: HighScoreBoardMap;
  initialColorCount: ColorCount;
  initialLayout: BoardLayout;
  initialVariant: ScoreVariant;
  onClose: () => void;
  onClearMode: (
    colorCount: ColorCount,
    layout: BoardLayout,
    variant: ScoreVariant,
  ) => void;
}

const numberFormatter = new Intl.NumberFormat('fr-FR');
const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function HighScoresModal({
  boards,
  initialColorCount,
  initialLayout,
  initialVariant,
  onClose,
  onClearMode,
}: HighScoresModalProps) {
  const [selectedVariant, setSelectedVariant] =
    useState<ScoreVariant>(initialVariant);
  const [selectedColorCount, setSelectedColorCount] =
    useState<ColorCount>(initialColorCount);
  const [selectedLayout, setSelectedLayout] =
    useState<BoardLayout>(initialLayout);
  const [confirmClear, setConfirmClear] = useState(false);

  const scores = getScoresForMode(
    boards,
    selectedColorCount,
    selectedLayout,
    selectedVariant,
  );

  const handleSelectVariant = (variant: ScoreVariant) => {
    setSelectedVariant(variant);
    setConfirmClear(false);
  };

  const handleSelectColorCount = (count: ColorCount) => {
    setSelectedColorCount(count);
    setConfirmClear(false);
  };

  const handleSelectLayout = (layout: BoardLayout) => {
    setSelectedLayout(layout);
    setConfirmClear(false);
  };

  const formatDurationShort = (sec: number): string => {
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s > 0 ? `${m}m${s}s` : `${m}m`;
  };

  const modeLabel = `${
    selectedVariant === 'infinite'
      ? 'Infini · '
      : selectedVariant === 'futuristic'
        ? 'Vaporwave 3D · '
        : ''
  }${selectedColorCount} couleurs · ${
    selectedLayout === 'portrait' ? 'Vertical (10×20)' : 'Horizontal (20×10)'
  }`;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="highscores-modal-title"
      onClick={onClose}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="highscores-modal-title" className="modal-title">
            Meilleurs scores
          </h2>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Fermer"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

        <div className="modal-body">
          {/* Classic vs Vaporwave 3D vs Infinite leaderboard separation */}
          <div className="scores-filters">
            <div
              className="segmented-control"
              role="tablist"
              aria-label="Filtrer par variante de jeu"
            >
              <button
                id="scores-tab-classic"
                type="button"
                role="tab"
                aria-selected={selectedVariant === 'classic'}
                className={`segmented-btn ${selectedVariant === 'classic' ? 'is-active' : ''}`}
                onClick={() => handleSelectVariant('classic')}
              >
                Classique
              </button>
              <button
                id="scores-tab-futuristic"
                type="button"
                role="tab"
                aria-selected={selectedVariant === 'futuristic'}
                className={`segmented-btn ${selectedVariant === 'futuristic' ? 'is-active' : ''}`}
                onClick={() => handleSelectVariant('futuristic')}
              >
                Vaporwave 3D
              </button>
              <button
                id="scores-tab-infinite"
                type="button"
                role="tab"
                aria-selected={selectedVariant === 'infinite'}
                className={`segmented-btn ${selectedVariant === 'infinite' ? 'is-active' : ''}`}
                onClick={() => handleSelectVariant('infinite')}
              >
                Infini ∞
              </button>
            </div>

            <div
              className="segmented-control"
              role="tablist"
              aria-label="Filtrer par orientation de grille"
            >
              <button
                id="scores-tab-landscape"
                type="button"
                role="tab"
                aria-selected={selectedLayout === 'landscape'}
                className={`segmented-btn ${selectedLayout === 'landscape' ? 'is-active' : ''}`}
                onClick={() => handleSelectLayout('landscape')}
              >
                20×10
              </button>
              <button
                id="scores-tab-portrait"
                type="button"
                role="tab"
                aria-selected={selectedLayout === 'portrait'}
                className={`segmented-btn ${selectedLayout === 'portrait' ? 'is-active' : ''}`}
                onClick={() => handleSelectLayout('portrait')}
              >
                10×20
              </button>
            </div>

            <div
              className="segmented-control"
              role="tablist"
              aria-label="Filtrer par nombre de couleurs"
            >
              {([3, 4, 5] as const).map((count) => {
                const countEntries = getScoresForMode(
                  boards,
                  count,
                  selectedLayout,
                  selectedVariant,
                ).length;
                return (
                  <button
                    key={count}
                    id={`scores-tab-color-${count}`}
                    type="button"
                    role="tab"
                    aria-selected={selectedColorCount === count}
                    className={`segmented-btn ${selectedColorCount === count ? 'is-active' : ''}`}
                    onClick={() => handleSelectColorCount(count)}
                  >
                    {count} coul.{countEntries > 0 ? ` (${countEntries})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {scores.length === 0 ? (
            <div className="empty-scores">
              Aucun score enregistré pour le mode
              <br />
              <strong>{modeLabel}</strong>.
            </div>
          ) : (
            <table className="scores-list">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Nom</th>
                  <th>Score</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {scores.map((entry, idx) => (
                  <tr key={entry.id}>
                    <td className={`score-rank ${idx < 3 ? 'is-top' : ''}`}>
                      {idx + 1}
                    </td>
                    <td className="score-player">
                      <span>{entry.playerName}</span>
                      {entry.clearedBoard && (
                        <span
                          className="score-tag is-cleared"
                          style={{ marginLeft: 6 }}
                        >
                          Vidé
                        </span>
                      )}
                      {selectedVariant === 'infinite' && entry.durationSec && (
                        <span className="score-tag" style={{ marginLeft: 5 }}>
                          {formatDurationShort(entry.durationSec)}
                        </span>
                      )}
                      {(selectedVariant === 'futuristic' ||
                        selectedVariant === 'infinite') &&
                        entry.maxCombo &&
                        entry.maxCombo >= 2 && (
                          <span
                            className="score-tag"
                            style={{ marginLeft: 5 }}
                          >
                            ×{entry.maxCombo}
                          </span>
                        )}
                    </td>
                    <td className="score-num">
                      {numberFormatter.format(entry.score)}
                    </td>
                    <td className="score-date">
                      {dateFormatter.format(new Date(entry.dateIso))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <div>
            {scores.length > 0 &&
              (confirmClear ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    id="btn-confirm-clear-scores"
                    type="button"
                    className="text-danger-btn"
                    onClick={() => {
                      onClearMode(
                        selectedColorCount,
                        selectedLayout,
                        selectedVariant,
                      );
                      setConfirmClear(false);
                    }}
                  >
                    Confirmer ({selectedColorCount}c ·{' '}
                    {selectedLayout === 'portrait' ? '10×20' : '20×10'})
                  </button>
                  <button
                    type="button"
                    className="apply-banner-btn"
                    onClick={() => setConfirmClear(false)}
                  >
                    Non
                  </button>
                </div>
              ) : (
                <button
                  id="btn-clear-scores"
                  type="button"
                  className="text-danger-btn"
                  onClick={() => setConfirmClear(true)}
                >
                  Effacer cette liste
                </button>
              ))}
          </div>

          <button
            type="button"
            className="tactile-btn"
            style={{ width: 'auto', minWidth: 94, minHeight: 34 }}
            onClick={onClose}
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
