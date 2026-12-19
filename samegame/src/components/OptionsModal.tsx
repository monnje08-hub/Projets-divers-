import { useEffect, useRef, useState } from 'react';
import {
  COLOR_PRESETS,
  CYBERPUNK_COLORS,
  DEFAULT_CUSTOM_COLORS,
  type BallPaletteEntry,
  type CustomColorsTuple,
} from '../constants/palette';
import { getRetroBallSprite } from '../constants/retroSprites';
import type { BoardLayout, ColorCount, ColorId } from '../engine/gameEngine';
import type { GameSettings } from '../engine/storage';
import { BallColorPicker } from './BallColorPicker';
import { BallGlyph } from './BallGlyph';

interface OptionsModalProps {
  settings: GameSettings;
  palette: readonly BallPaletteEntry[];
  activeBoardColorCount: ColorCount;
  activeBoardLayout: BoardLayout;
  desiredBoardLayout: BoardLayout;
  gameInProgress: boolean;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onApplyPendingBoardNow: () => void;
  onClose: () => void;
}

function arraysMatchColors(a: readonly string[], b: readonly string[]): boolean {
  return a.every((c, idx) => c.toUpperCase() === b[idx].toUpperCase());
}

export function OptionsModal({
  settings,
  palette,
  activeBoardColorCount,
  activeBoardLayout,
  desiredBoardLayout,
  gameInProgress,
  onUpdateSettings,
  onApplyPendingBoardNow,
  onClose,
}: OptionsModalProps) {
  const [editingSlot, setEditingSlot] = useState<ColorId | null>(null);
  const editorAnchorRef = useRef<HTMLDivElement | null>(null);

  const isRetro = settings.theme === 'retro';
  const showCustomColorControls =
    !isRetro || settings.retroColorMode === 'custom';

  const activeEditingSlot: ColorId | null =
    showCustomColorControls &&
    editingSlot !== null &&
    editingSlot < settings.colorCount
      ? editingSlot
      : null;

  useEffect(() => {
    if (activeEditingSlot !== null && editorAnchorRef.current) {
      editorAnchorRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [activeEditingSlot]);

  const colorCountPending =
    gameInProgress && settings.colorCount !== activeBoardColorCount;
  const layoutPending =
    gameInProgress && desiredBoardLayout !== activeBoardLayout;
  const hasPendingBoardChange = colorCountPending || layoutPending;

  const isDefaultColors = arraysMatchColors(
    settings.customColors,
    DEFAULT_CUSTOM_COLORS,
  );
  const isCyberpunkColors = arraysMatchColors(
    settings.customColors,
    CYBERPUNK_COLORS,
  );

  const handleSingleColorChange = (slot: ColorId, newHex: string) => {
    const next = [...settings.customColors] as CustomColorsTuple;
    next[slot] = newHex.toUpperCase();
    onUpdateSettings({ customColors: next });
  };

  const handleSelectModernTheme = (targetTheme: 'light' | 'dark') => {
    const patch: Partial<GameSettings> = { theme: targetTheme };
    if (settings.theme === 'retro' && settings.colorCount === 3) {
      patch.colorCount = 4;
    }
    if (
      (settings.theme === 'futuristic' || settings.theme === 'infinite') &&
      isCyberpunkColors
    ) {
      patch.customColors = [...DEFAULT_CUSTOM_COLORS];
    }
    onUpdateSettings(patch);
  };

  const handleSelectVaporwaveTheme = (target: 'futuristic' | 'infinite') => {
    const patch: Partial<GameSettings> = { theme: target };
    if (target === 'infinite') {
      patch.specialBallsEnabled = true;
    }
    if (settings.theme === 'retro' && settings.colorCount === 3) {
      patch.colorCount = 4;
    }
    if (isDefaultColors) {
      patch.customColors = [...CYBERPUNK_COLORS];
    }
    onUpdateSettings(patch);
  };

  const isInfinite = settings.theme === 'infinite';
  const formatDurationLabel = (sec: number): string => {
    if (sec < 60) return `${sec} s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s > 0 ? `${m} min ${s} s` : `${m} min`;
  };
  const DURATION_PRESETS = [30, 60, 120, 300, 600, 1200] as const;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="options-modal-title"
      onClick={onClose}
    >
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="options-modal-title" className="modal-title">
            Options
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
          {/* 1. Style & Mode de jeu */}
          <div className="option-row is-stacked-compact">
            <div className="option-info">
              <span className="option-label">Style &amp; mode de jeu</span>
              <span className="option-hint">
                Mat, Rétro Psion, Vaporwave 3D ou Infini (chrono)
              </span>
            </div>
            <div
              className="segmented-control is-theme-grid"
              role="radiogroup"
              aria-label="Style visuel et mode de jeu"
            >
              <button
                id="opt-theme-light"
                type="button"
                role="radio"
                aria-checked={settings.theme === 'light'}
                className={`segmented-btn ${settings.theme === 'light' ? 'is-active' : ''}`}
                onClick={() => handleSelectModernTheme('light')}
              >
                Clair
              </button>
              <button
                id="opt-theme-dark"
                type="button"
                role="radio"
                aria-checked={settings.theme === 'dark'}
                className={`segmented-btn ${settings.theme === 'dark' ? 'is-active' : ''}`}
                onClick={() => handleSelectModernTheme('dark')}
              >
                Sombre
              </button>
              <button
                id="opt-theme-retro"
                type="button"
                role="radio"
                aria-checked={settings.theme === 'retro'}
                className={`segmented-btn ${settings.theme === 'retro' ? 'is-active' : ''}`}
                onClick={() =>
                  onUpdateSettings({
                    theme: 'retro',
                    colorCount: 3,
                    retroColorMode: 'grayscale',
                  })
                }
              >
                Rétro
              </button>
              <button
                id="opt-theme-futuristic"
                type="button"
                role="radio"
                aria-checked={settings.theme === 'futuristic'}
                className={`segmented-btn ${settings.theme === 'futuristic' ? 'is-active' : ''}`}
                onClick={() => handleSelectVaporwaveTheme('futuristic')}
              >
                Vaporwave 3D
              </button>
              <button
                id="opt-theme-infinite"
                type="button"
                role="radio"
                aria-checked={settings.theme === 'infinite'}
                className={`segmented-btn is-infinite-btn ${settings.theme === 'infinite' ? 'is-active' : ''}`}
                onClick={() => handleSelectVaporwaveTheme('infinite')}
              >
                Infini ∞
              </button>
            </div>
          </div>

          {/* 1b. Interrupteur universel Billes spéciales (disponible dans TOUS les modes) */}
          <div className="option-row">
            <div className="option-info">
              <span className="option-label">Billes spéciales</span>
              <span className="option-hint">
                Pouvoirs tactiques (à déclencher dans un groupe de 2+ de même couleur)
              </span>
            </div>
            <div
              className="segmented-control"
              role="radiogroup"
              aria-label="Billes spéciales"
            >
              <button
                id="opt-specials-off"
                type="button"
                role="radio"
                aria-checked={!settings.specialBallsEnabled}
                className={`segmented-btn ${!settings.specialBallsEnabled ? 'is-active' : ''}`}
                onClick={() =>
                  onUpdateSettings({ specialBallsEnabled: false })
                }
              >
                Désactivé
              </button>
              <button
                id="opt-specials-on"
                type="button"
                role="radio"
                aria-checked={settings.specialBallsEnabled}
                className={`segmented-btn ${settings.specialBallsEnabled ? 'is-active' : ''}`}
                onClick={() =>
                  onUpdateSettings({ specialBallsEnabled: true })
                }
              >
                Activé
              </button>
            </div>
          </div>

          {settings.specialBallsEnabled && (
            <div className="specials-legend" aria-label="Billes spéciales actives">
              <span className="special-pill" style={{ '--sp-accent': '#FF4B6E' } as React.CSSProperties}>
                Bombe 3×3
              </span>
              <span className="special-pill" style={{ '--sp-accent': '#00F0FF' } as React.CSSProperties}>
                Laser Croix
              </span>
              <span className="special-pill" style={{ '--sp-accent': '#39FF14' } as React.CSSProperties}>
                Contamination 5×5
              </span>
              <span className="special-pill" style={{ '--sp-accent': '#FFE14D' } as React.CSSProperties}>
                Fusion Prisme
              </span>
              <span className="special-pill" style={{ '--sp-accent': '#D946EF' } as React.CSSProperties}>
                Vortex Couleur
              </span>
              {isInfinite && (
                <span className="special-pill" style={{ '--sp-accent': '#38BDF8' } as React.CSSProperties}>
                  Chrono +5 s
                </span>
              )}
            </div>
          )}

          {/* 1c. Paramètres du Mode Infini (Timer 30s -> 20min) */}
          {isInfinite && (
            <div className="palette-card infinite-config-card">
              <div className="palette-card-header">
                <span className="option-label" style={{ fontSize: 12 }}>
                  Durée du chrono Infini
                </span>
                <span className="infinite-duration-value">
                  {formatDurationLabel(settings.infiniteDurationSec)}
                </span>
              </div>

              <div className="preset-chips" aria-label="Durées rapides">
                {DURATION_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    id={`opt-duration-${sec}`}
                    type="button"
                    className={`preset-chip ${settings.infiniteDurationSec === sec ? 'is-active' : ''}`}
                    onClick={() =>
                      onUpdateSettings({ infiniteDurationSec: sec })
                    }
                  >
                    {formatDurationLabel(sec)}
                  </button>
                ))}
              </div>

              <label className="hsl-slider-row infinite-slider-row">
                <span className="hsl-label">30 s</span>
                <input
                  id="opt-infinite-duration-slider"
                  type="range"
                  min={30}
                  max={1200}
                  step={30}
                  value={settings.infiniteDurationSec}
                  className="hsl-range infinite-duration-range"
                  onChange={(e) =>
                    onUpdateSettings({
                      infiniteDurationSec: Number(e.target.value),
                    })
                  }
                />
                <span className="hsl-value">20 min</span>
              </label>
            </div>
          )}

          {/* 2. Orientation & format de grille */}
          <div className="option-row">
            <div className="option-info">
              <span className="option-label">Orientation &amp; grille</span>
              <span className="option-hint">
                20×10 paysage (Psion) ou 10×20 vertical
              </span>
            </div>
            <div
              className="segmented-control"
              role="radiogroup"
              aria-label="Orientation et format de grille"
            >
              <button
                id="opt-orient-landscape"
                type="button"
                role="radio"
                aria-checked={settings.orientationMode === 'landscape'}
                className={`segmented-btn ${settings.orientationMode === 'landscape' ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ orientationMode: 'landscape' })}
              >
                20×10
              </button>
              <button
                id="opt-orient-portrait"
                type="button"
                role="radio"
                aria-checked={settings.orientationMode === 'portrait'}
                className={`segmented-btn ${settings.orientationMode === 'portrait' ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ orientationMode: 'portrait' })}
              >
                10×20
              </button>
              <button
                id="opt-orient-auto"
                type="button"
                role="radio"
                aria-checked={settings.orientationMode === 'auto'}
                className={`segmented-btn ${settings.orientationMode === 'auto' ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ orientationMode: 'auto' })}
              >
                Auto
              </button>
            </div>
          </div>

          {/* 3. Nombre de couleurs */}
          <div className="option-row">
            <div className="option-info">
              <span className="option-label">Nombre de couleurs</span>
              <span className="option-hint">4 billes par défaut (Psion)</span>
            </div>
            <div className="segmented-control" role="radiogroup" aria-label="Nombre de couleurs">
              {([3, 4, 5] as const).map((count) => (
                <button
                  key={count}
                  type="button"
                  role="radio"
                  aria-checked={settings.colorCount === count}
                  className={`segmented-btn ${settings.colorCount === count ? 'is-active' : ''}`}
                  onClick={() => onUpdateSettings({ colorCount: count })}
                >
                  {count}
                </button>
              ))}
            </div>
          </div>

          {/* Pending board regeneration notice if a game is currently in progress */}
          {hasPendingBoardChange && (
            <div className="apply-banner">
              <span>
                Appliqué à la prochaine partie ({settings.colorCount}c ·{' '}
                {desiredBoardLayout === 'portrait' ? '10×20' : '20×10'}).
              </span>
              <button
                id="btn-apply-board-now"
                type="button"
                className="apply-banner-btn"
                onClick={() => {
                  onApplyPendingBoardNow();
                  onClose();
                }}
              >
                Nouvelle grille
              </button>
            </div>
          )}

          {/* 4. Palette & sélecteur de couleurs personnalisées */}
          <div className="palette-card">
            {isRetro && (
              <div className="palette-card-header">
                <span className="option-label" style={{ fontSize: 12 }}>
                  Teinte écran LCD
                </span>
                <div
                  className="segmented-control"
                  role="radiogroup"
                  aria-label="Teinte écran LCD"
                >
                  <button
                    id="opt-lcd-neutral"
                    type="button"
                    role="radio"
                    aria-checked={settings.retroLcdTint === 'neutral'}
                    className={`segmented-btn ${settings.retroLcdTint === 'neutral' ? 'is-active' : ''}`}
                    onClick={() =>
                      onUpdateSettings({ retroLcdTint: 'neutral' })
                    }
                  >
                    Gris classique
                  </button>
                  <button
                    id="opt-lcd-sage"
                    type="button"
                    role="radio"
                    aria-checked={settings.retroLcdTint === 'sage'}
                    className={`segmented-btn ${settings.retroLcdTint === 'sage' ? 'is-active' : ''}`}
                    onClick={() => onUpdateSettings({ retroLcdTint: 'sage' })}
                  >
                    Vert sauge LCD
                  </button>
                </div>
              </div>
            )}

            <div className="palette-card-header">
              <span className="option-label" style={{ fontSize: 12 }}>
                {isRetro ? 'Rendu des billes rétro' : 'Couleurs personnalisées'}
              </span>

              {isRetro ? (
                <div className="segmented-control" role="radiogroup" aria-label="Rendu des billes rétro">
                  <button
                    id="opt-retro-gray"
                    type="button"
                    role="radio"
                    aria-checked={settings.retroColorMode === 'grayscale'}
                    className={`segmented-btn ${settings.retroColorMode === 'grayscale' ? 'is-active' : ''}`}
                    onClick={() =>
                      onUpdateSettings({ retroColorMode: 'grayscale' })
                    }
                  >
                    Gris Psion
                  </button>
                  <button
                    id="opt-retro-custom"
                    type="button"
                    role="radio"
                    aria-checked={settings.retroColorMode === 'custom'}
                    className={`segmented-btn ${settings.retroColorMode === 'custom' ? 'is-active' : ''}`}
                    onClick={() =>
                      onUpdateSettings({ retroColorMode: 'custom' })
                    }
                  >
                    Couleurs perso
                  </button>
                </div>
              ) : (
                !isDefaultColors && (
                  <button
                    id="btn-reset-colors"
                    type="button"
                    className="apply-banner-btn"
                    onClick={() =>
                      onUpdateSettings({
                        customColors: [...DEFAULT_CUSTOM_COLORS],
                      })
                    }
                  >
                    Réinitialiser
                  </button>
                )
              )}
            </div>

            {showCustomColorControls ? (
              <>
                <div className="preset-chips" aria-label="Palettes prédéfinies">
                  {COLOR_PRESETS.map((preset) => {
                    const active = arraysMatchColors(
                      settings.customColors,
                      preset.colors,
                    );
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`preset-chip ${active ? 'is-active' : ''}`}
                        onClick={() =>
                          onUpdateSettings({
                            customColors: [...preset.colors],
                          })
                        }
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  {isRetro && !isDefaultColors && (
                    <button
                      id="btn-reset-colors"
                      type="button"
                      className="preset-chip"
                      onClick={() =>
                        onUpdateSettings({
                          customColors: [...DEFAULT_CUSTOM_COLORS],
                        })
                      }
                    >
                      Réinitialiser
                    </button>
                  )}
                </div>

                <div className="color-pickers-row">
                  {palette.slice(0, settings.colorCount).map((entry) => {
                    const isEditing = activeEditingSlot === entry.id;
                    return (
                      <button
                        key={entry.id}
                        id={`color-picker-${entry.id}`}
                        type="button"
                        aria-expanded={isEditing}
                        aria-label={`Modifier la couleur de ${entry.name} (${entry.hex})`}
                        title={`Choisir la couleur de ${entry.name}`}
                        className={`color-swatch-picker ${isEditing ? 'is-editing' : ''}`}
                        onClick={() =>
                          setEditingSlot(isEditing ? null : entry.id)
                        }
                      >
                        <span
                          className="color-swatch-ball"
                          style={
                            isRetro
                              ? undefined
                              : { backgroundColor: entry.hex }
                          }
                        >
                          {isRetro ? (
                            <img
                              className="retro-ball-sprite"
                              src={getRetroBallSprite(
                                entry.id,
                                false,
                                'custom',
                                entry.hex,
                                settings.retroLcdTint,
                              )}
                              alt=""
                            />
                          ) : (
                            settings.showPatterns && (
                              <BallGlyph color={entry.id} />
                            )
                          )}
                        </span>
                        <span className="color-swatch-hex">{entry.hex}</span>
                      </button>
                    );
                  })}
                </div>

                {activeEditingSlot !== null ? (
                  <div ref={editorAnchorRef}>
                    <BallColorPicker
                      entry={palette[activeEditingSlot]}
                      isRetro={isRetro}
                      retroLcdTint={settings.retroLcdTint}
                      showPatterns={settings.showPatterns}
                      onChangeHex={(hex) =>
                        handleSingleColorChange(activeEditingSlot, hex)
                      }
                      onClose={() => setEditingSlot(null)}
                    />
                  </div>
                ) : (
                  <span className="option-hint">
                    Touchez une bille ci-dessus pour ouvrir la palette.
                  </span>
                )}
              </>
            ) : (
              <div className="color-pickers-row">
                <span className="option-hint">
                  Nuances de gris LCD Psion Revo (24×24 px)
                </span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {palette.slice(0, settings.colorCount).map((entry) => (
                    <span
                      key={entry.id}
                      className="color-swatch-ball"
                      style={{ boxShadow: 'none' }}
                    >
                      <img
                        className="retro-ball-sprite"
                        src={getRetroBallSprite(
                          entry.id,
                          false,
                          'grayscale',
                          entry.hex,
                          settings.retroLcdTint,
                        )}
                        alt=""
                      />
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 5. Mode de validation */}
          <div className="option-row">
            <div className="option-info">
              <span className="option-label">Validation</span>
              <span className="option-hint">
                Sélection puis confirmation (Psion) ou immédiat
              </span>
            </div>
            <div className="segmented-control" role="radiogroup" aria-label="Mode de validation">
              <button
                id="opt-tap-2"
                type="button"
                role="radio"
                aria-checked={settings.tapMode === 'two-tap'}
                className={`segmented-btn ${settings.tapMode === 'two-tap' ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ tapMode: 'two-tap' })}
              >
                2 taps (Psion)
              </button>
              <button
                id="opt-tap-1"
                type="button"
                role="radio"
                aria-checked={settings.tapMode === 'one-tap'}
                className={`segmented-btn ${settings.tapMode === 'one-tap' ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ tapMode: 'one-tap' })}
              >
                1 tap
              </button>
            </div>
          </div>

          {/* 6. Repères géométriques */}
          <div className="option-row">
            <div className="option-info">
              <span className="option-label">Repères géométriques</span>
              <span className="option-hint">
                Symboles discrets au centre des billes
              </span>
            </div>
            <div className="segmented-control" role="radiogroup" aria-label="Repères géométriques">
              <button
                type="button"
                role="radio"
                aria-checked={!settings.showPatterns}
                className={`segmented-btn ${!settings.showPatterns ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ showPatterns: false })}
              >
                Désactivé
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={settings.showPatterns}
                className={`segmented-btn ${settings.showPatterns ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ showPatterns: true })}
              >
                Activé
              </button>
            </div>
          </div>

          {/* 7. Retour sonore */}
          <div className="option-row">
            <div className="option-info">
              <span className="option-label">Retour sonore</span>
              <span className="option-hint">
                {isRetro
                  ? 'Bip piézo Psion EPOC32 synthétisé'
                  : settings.theme === 'futuristic' ||
                      settings.theme === 'infinite'
                    ? 'Synthwave, lasers & accords plasma'
                    : 'Clic mécanique synthétisé'}
              </span>
            </div>
            <div className="segmented-control" role="radiogroup" aria-label="Retour sonore">
              <button
                type="button"
                role="radio"
                aria-checked={settings.soundEnabled}
                className={`segmented-btn ${settings.soundEnabled ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ soundEnabled: true })}
              >
                Activé
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!settings.soundEnabled}
                className={`segmented-btn ${!settings.soundEnabled ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ soundEnabled: false })}
              >
                Muet
              </button>
            </div>
          </div>
        </div>

        <div className="modal-footer">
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
