import { useState } from 'react';
import {
  COLOR_SWATCH_LIBRARY,
  hexToHsl,
  hslToHex,
  normalizeHexInput,
  type BallPaletteEntry,
  type HslColor,
} from '../constants/palette';
import {
  getRetroBallSprite,
  type RetroLcdTint,
} from '../constants/retroSprites';
import { BallGlyph } from './BallGlyph';

interface BallColorPickerProps {
  entry: BallPaletteEntry;
  isRetro: boolean;
  retroLcdTint: RetroLcdTint;
  showPatterns: boolean;
  onChangeHex: (hex: string) => void;
  onClose: () => void;
}

/**
 * Self-contained, mobile-first color picker that works reliably on iOS Safari
 * standalone PWAs, Android WebView/Capacitor, and desktop browsers (avoiding
 * hidden native <input type="color"> bugs).
 */
export function BallColorPicker({
  entry,
  isRetro,
  retroLcdTint,
  showPatterns,
  onChangeHex,
  onClose,
}: BallColorPickerProps) {
  // Keep local HSL & draft synced with external hex updates without useEffect
  const [hslState, setHslState] = useState<{ sourceHex: string; hsl: HslColor }>(
    () => ({ sourceHex: entry.hex, hsl: hexToHsl(entry.hex) }),
  );
  const [draftState, setDraftState] = useState<{
    sourceHex: string;
    value: string;
  }>(() => ({ sourceHex: entry.hex, value: entry.hex }));

  const hsl =
    hslState.sourceHex === entry.hex ? hslState.hsl : hexToHsl(entry.hex);
  const hexDraft =
    draftState.sourceHex === entry.hex ? draftState.value : entry.hex;

  const applyHsl = (nextH: number, nextS: number, nextL: number) => {
    const nextHsl: HslColor = { h: nextH, s: nextS, l: nextL };
    const nextHex = hslToHex(nextH, nextS, nextL);
    setHslState({ sourceHex: nextHex, hsl: nextHsl });
    setDraftState({ sourceHex: nextHex, value: nextHex });
    onChangeHex(nextHex);
  };

  const handleHexInputChange = (raw: string) => {
    const normalized = normalizeHexInput(raw);
    if (normalized) {
      setHslState({ sourceHex: normalized, hsl: hexToHsl(normalized) });
      setDraftState({ sourceHex: normalized, value: raw });
      onChangeHex(normalized);
    } else {
      setDraftState({ sourceHex: entry.hex, value: raw });
    }
  };

  const handleHexInputBlur = () => {
    const normalized = normalizeHexInput(hexDraft);
    const finalHex = normalized ?? entry.hex;
    setDraftState({ sourceHex: entry.hex, value: finalHex });
  };

  const hueGradient =
    'linear-gradient(to right, #d94a4a, #d99f4a, #cbd94a, #4ad96b, #4ad9cb, #4a6ed9, #a44ad9, #d94a9f, #d94a4a)';
  const satGradient = `linear-gradient(to right, ${hslToHex(hsl.h, 0, hsl.l)}, ${hslToHex(hsl.h, 100, hsl.l)})`;
  const lightGradient = `linear-gradient(to right, #141414, ${hslToHex(hsl.h, hsl.s, 50)}, #f2f2f2)`;

  return (
    <div
      id="ball-color-editor"
      className="color-editor-panel"
      role="region"
      aria-label={`Modifier la couleur de ${entry.name}`}
    >
      <div className="color-editor-header">
        <div className="color-editor-title-group">
          <span
            className="color-swatch-ball color-editor-preview"
            style={
              isRetro
                ? undefined
                : {
                    background: `radial-gradient(circle at 36% 28%, ${entry.lightTop} 0%, ${entry.hex} 58%, ${entry.shadeBottom} 100%)`,
                  }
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
                  retroLcdTint,
                )}
                alt=""
              />
            ) : (
              showPatterns && <BallGlyph color={entry.id} />
            )}
          </span>
          <span className="color-editor-name">{entry.name}</span>
        </div>

        <div className="color-editor-actions">
          <input
            id="color-hex-input"
            type="text"
            className="color-hex-input"
            value={hexDraft}
            maxLength={7}
            spellCheck={false}
            autoCapitalize="characters"
            autoComplete="off"
            aria-label="Code couleur hexadécimal"
            onChange={(e) => handleHexInputChange(e.target.value)}
            onBlur={handleHexInputBlur}
          />
          <button
            id="btn-close-color-editor"
            type="button"
            className="apply-banner-btn"
            onClick={onClose}
          >
            OK
          </button>
        </div>
      </div>

      {/* 24 instant-tap curated swatches */}
      <div className="swatch-grid" role="listbox" aria-label="Nuancier rapide">
        {COLOR_SWATCH_LIBRARY.map((swatchHex) => {
          const isSelected = swatchHex.toUpperCase() === entry.hex.toUpperCase();
          return (
            <button
              key={swatchHex}
              type="button"
              role="option"
              aria-selected={isSelected}
              aria-label={`Couleur ${swatchHex}`}
              className={`swatch-tile ${isSelected ? 'is-selected' : ''}`}
              style={{ backgroundColor: swatchHex }}
              onClick={() => {
                setHslState({
                  sourceHex: swatchHex,
                  hsl: hexToHsl(swatchHex),
                });
                setDraftState({ sourceHex: swatchHex, value: swatchHex });
                onChangeHex(swatchHex);
              }}
            />
          );
        })}
      </div>

      {/* 3 smooth HSL sliders for arbitrary color mixing */}
      <div className="hsl-sliders">
        <label className="hsl-slider-row">
          <span className="hsl-label">Teinte</span>
          <input
            id="color-slider-hue"
            type="range"
            min={0}
            max={359}
            value={hsl.h}
            className="hsl-range"
            style={{ background: hueGradient }}
            onChange={(e) => applyHsl(Number(e.target.value), hsl.s, hsl.l)}
          />
          <span className="hsl-value">{hsl.h}°</span>
        </label>

        <label className="hsl-slider-row">
          <span className="hsl-label">Saturation</span>
          <input
            id="color-slider-sat"
            type="range"
            min={0}
            max={100}
            value={hsl.s}
            className="hsl-range"
            style={{ background: satGradient }}
            onChange={(e) => applyHsl(hsl.h, Number(e.target.value), hsl.l)}
          />
          <span className="hsl-value">{hsl.s}%</span>
        </label>

        <label className="hsl-slider-row">
          <span className="hsl-label">Luminosité</span>
          <input
            id="color-slider-light"
            type="range"
            min={12}
            max={88}
            value={hsl.l}
            className="hsl-range"
            style={{ background: lightGradient }}
            onChange={(e) => applyHsl(hsl.h, hsl.s, Number(e.target.value))}
          />
          <span className="hsl-value">{hsl.l}%</span>
        </label>
      </div>
    </div>
  );
}
