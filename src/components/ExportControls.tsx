/*
    Prelude: An augmented N2 diagram editor for multidisciplinary design
    optimization

    SPDX-License-Identifier: Apache-2.0
    Copyright 2026 Christopher Lupp

    Licensed under the Apache License, Version 2.0 (the "License");
    you may not use this file except in compliance with the License.
    You may obtain a copy of the License at

        http://www.apache.org/licenses/LICENSE-2.0

    Unless required by applicable law or agreed to in writing, software
    distributed under the License is distributed on an "AS IS" BASIS,
    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
    See the License for the specific language governing permissions and
    limitations under the License.

    Distribution A: This work has been cleared for public release, distribution
    unlimited, case number: AFRL-2026-2487.

    The views expressed are those of the authors and do not reflect the
    official guidance or position of the United States Government, the
    Department of Defense or of the United States Air Force.

    Statement from DoD: The Appearance of external hyperlinks does not
    constitute endorsement by the United States Department of Defense (DoD) of
    the linked websites, of the information, products, or services contained
    therein. The DoD does not exercise any editorial, security, or other
    control over the information you may find at these locations.
*/

import { useState } from "react";
import { useFormFeedback } from "./FormFeedback";
import { formatKey } from "../utils/shortcuts";
import SelectField from "./SelectField";

export type ExportFormat = "svg" | "pdf";

interface ExportControlsProps {
  /** A figure is being written: every control is held until it is done. */
  busy?: boolean;
  savedName?: string | null;
  onFit?: () => void;
  clipped?: boolean;
  autoFit?: boolean;
  onAutoFitChange?: (enabled: boolean) => void;
  panelRef?: React.Ref<HTMLDivElement>;
  /** Why the last export failed, shown under the buttons until the next one. */
  error?: string | null;
  figureWidth: number;
  figureHeight: number;
  unit: "in" | "mm" | "cm";
  format: ExportFormat;
  diagramScale: number;
  fontSize: number;
  baseFontSize?: number;
  linkFontToScale: boolean;
  onSizeChange: (w: number, h: number) => void;
  /**
   * Names the new unit and nothing else: whoever owns the figure converts its
   * size, so this panel and the native one go through one conversion and the
   * size is never changed twice.
   */
  onUnitChange: (unit: "in" | "mm" | "cm") => void;
  onFormatChange: (format: ExportFormat) => void;
  onScaleChange: (scale: number) => void;
  onFontSizeChange: (size: number) => void;
  onLinkChange: (link: boolean) => void;
  onAlignH: () => void;
  onAlignV: () => void;
  onExport: () => void;
  onCancel: () => void;
}

const UNIT_STEPS: Record<string, number> = { in: 0.1, mm: 1, cm: 0.1 };

export default function ExportControls({
  busy = false, error = null, savedName, onFit, panelRef, clipped, autoFit, onAutoFitChange,
  figureWidth,
  figureHeight,
  unit,
  format,
  onSizeChange,
  onUnitChange,
  onFormatChange,
  diagramScale,
  fontSize,
  baseFontSize,
  linkFontToScale,
  onScaleChange,
  onFontSizeChange,
  onLinkChange,
  onAlignH,
  onAlignV,
  onExport,
  onCancel,
}: ExportControlsProps) {
  const step = UNIT_STEPS[unit];
  // Keep incomplete edits visible without ever sending invalid sizes to the renderer.
  const [invalid, setInvalid] = useState<Record<string, string | undefined>>({});
  // An unlinked font sets the base size. A linked one drives the scale up to 200%.
  const fontMin = linkFontToScale ? Math.max(1, (baseFontSize ?? 0) / 100) : 4;
  const fontMax = linkFontToScale && baseFontSize !== undefined ? baseFontSize * 2 : undefined;
  const dimensionError = (side: "width" | "height", value: number) => {
    const draft = invalid["figure-" + side];
    return draft !== undefined || value < 0.1 ? `Enter a ${side} of at least 0.1 ${unit}.` : undefined;
  };
  const feedback = useFormFeedback(unit, {
    "figure-width": dimensionError("width", figureWidth),
    "figure-height": dimensionError("height", figureHeight),
    "export-font": invalid["export-font"] === undefined ? undefined
      : fontMax !== undefined && Number(invalid["export-font"]) > fontMax
        ? `Use at most ${fontMax} pt while the font is linked to the scale.`
        : `Enter a font size of at least ${fontMin} pt.`,
  });
  const quantity = (id: string, value: number, min: number, change: (n: number) => void, max?: number) => ({
    ...feedback.field(id), required: true, min, max,
    value: invalid[id] ?? value,
    // Conversions yield fractional values even in mm. Keep the keyboard increment
    // independent of HTML step validation so converted sizes are valid.
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const delta = id === "export-font" ? 0.1 : step;
      const current = e.currentTarget.valueAsNumber;
      const next = (Number.isFinite(current) ? current : value) + (e.key === "ArrowUp" ? delta : -delta);
      setInvalid(prev => ({ ...prev, [id]: undefined }));
      change(Math.min(max ?? Infinity, Math.max(min, Number(next.toFixed(6)))));
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const number = e.currentTarget.valueAsNumber;
      const valid = Number.isFinite(number) && number >= min && (max === undefined || number <= max);
      const text = e.currentTarget.value;
      setInvalid(prev => ({ ...prev, [id]: valid ? undefined : text }));
      if (valid) change(number);
    },
  });

  const handleUnitChange = (newUnit: "in" | "mm" | "cm") => {
    // Allow switching back when conversion alone put a dimension below the minimum.
    if (newUnit === unit || (Object.values(invalid).some(text => text !== undefined) && !feedback.validate())) return;
    onUnitChange(newUnit);
  };

  return (
    // Clear of the toolbar where it stands in a strip on the right (iPhone
    // Duo); the safe area is already inside the strip's inset. With no strip
    // this is the `right-6` the class asks for.
    <div
      role="region" aria-label="Export settings"
      ref={panelRef}
      style={{ right: "max(1.5rem, calc(var(--strip-right, 0px) - var(--safe-right)))" }}
      className="touch-roomy safe-b safe-r absolute bottom-6 right-6 z-10 max-h-[calc(100%-3rem)] overflow-y-auto rounded-xl bg-chrome-900 p-4 shadow-float"
    >
      {/* Holds every control while a figure is being written. It adds no box
          of its own: the plate above is the panel. */}
      <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
      {/* Format toggle */}
      <div className="mb-3 flex rounded-lg bg-chrome-950 p-0.5">
        {(["svg", "pdf"] as const).map((f) => (
          <button
            key={f}
            aria-pressed={format === f}
            onClick={() => onFormatChange(f)}
            title={`Set the export format to ${f.toUpperCase()}`}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              format === f
                ? "bg-accent-500/20 text-accent-300 shadow-sm"
                : "text-chrome-400 hover:text-chrome-200"
            }`}
          >
            {f.toUpperCase()}
          </button>
        ))}
      </div>

      <p className="mb-1 text-xs text-chrome-300">Width × height (required)</p>
      <div className="mb-3 flex items-center gap-1.5">
        <input
          type="number"
          step="any"
          {...quantity("figure-width", figureWidth, 0.1, n => onSizeChange(n, figureHeight))}
          className="w-16 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1.5 text-center font-mono text-sm text-chrome-100 outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
          aria-label="Figure width"
        />
        <span className="text-sm text-chrome-400">&times;</span>
        <input
          type="number"
          step="any"
          {...quantity("figure-height", figureHeight, 0.1, n => onSizeChange(figureWidth, n))}
          className="w-16 rounded-md border border-chrome-500 bg-chrome-950 px-2 py-1.5 text-center font-mono text-sm text-chrome-100 outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
          aria-label="Figure height"
        />
        <SelectField
          compact
          wrapperClassName="shrink-0"
          value={unit}
          onChange={(e) => handleUnitChange(e.target.value as "in" | "mm" | "cm")}
          className="rounded-md border border-chrome-500 bg-chrome-950 px-1.5 py-1.5 text-sm text-chrome-100 outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
          aria-label="Unit"
        >
          <option value="in">in</option>
          <option value="mm">mm</option>
          <option value="cm">cm</option>
        </SelectField>
      </div>
      {feedback.error("figure-width")}
      {feedback.error("figure-height")}

      {/* Scale slider */}
      <div className="mb-3 flex items-center gap-2">
        <label className="text-xs text-chrome-400" htmlFor="export-scale">Scale</label>
        <input
          id="export-scale"
          type="range"
          min={1}
          max={200}
          value={Math.round(diagramScale * 100)}
          onChange={(e) => onScaleChange(Number(e.target.value) / 100)}
          className="h-1 flex-1 cursor-pointer accent-accent-500"
          aria-label="Diagram scale"
        />
        <span className="w-10 text-right font-mono text-xs tabular-nums text-chrome-300">{Math.round(diagramScale * 100)}%</span>
      </div>

      {/* Font size — the chain locks it to the scale, so it tracks the
          effective size on paper (Illustrator-style proportional link) */}
      <div className="mb-3 flex items-center gap-1">
        <label className="text-xs text-chrome-400" htmlFor="export-font">Font (required)</label>
        <input
          type="number"
          step="any"
          {...quantity("export-font", fontSize, fontMin, onFontSizeChange, fontMax)}
          className="w-16 rounded-md border border-chrome-500 bg-chrome-950 px-1.5 py-1.5 text-center font-mono text-sm text-chrome-100 outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
          aria-label="Font size"
        />
        <span className="text-xs text-chrome-400">pt</span>
        <button
          onClick={() => { if (feedback.validate()) onLinkChange(!linkFontToScale); }}
          aria-label="Link font size to scale"
          aria-pressed={linkFontToScale}
          title={linkFontToScale ? "Font scales with the diagram — click to unlink" : "Font size is fixed — click to link to scale"}
          className={`ml-1 rounded-md border p-1.5 transition ${
            linkFontToScale
              ? "border-accent-500/40 bg-accent-500/15 text-accent-300"
              : "border-chrome-700 text-chrome-400 hover:bg-chrome-800 hover:text-chrome-200"
          }`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
            <path d="M9 17H7A5 5 0 0 1 7 7h2" />
            <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
            {linkFontToScale ? (
              <line x1="8" y1="12" x2="16" y2="12" />
            ) : (
              <>
                <line x1="8" y1="12" x2="10.5" y2="12" />
                <line x1="13.5" y1="12" x2="16" y2="12" />
              </>
            )}
          </svg>
        </button>
      </div>
      {feedback.error("export-font")}

      {/* Centering, named in words: the two glyphs it used were mirror images
          that said nothing until hovered. */}
      <div className="mb-3 flex items-center gap-2">
        <span className="text-xs text-chrome-400">Center</span>
        <div className="flex rounded-lg bg-chrome-950 p-0.5">
          <button
            onClick={onAlignH}
            aria-label="Center horizontally"
            title="Center the page on the diagram, left to right"
            className="rounded-md px-2.5 py-1 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            Horizontally
          </button>
          <button
            onClick={onAlignV}
            aria-label="Center vertically"
            title="Center the page on the diagram, top to bottom"
            className="rounded-md px-2.5 py-1 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
          >
            Vertically
          </button>
        </div>
      </div>

      {onAutoFitChange && (
        <label className="mb-2 flex min-h-8 cursor-pointer items-center gap-2 text-sm text-chrome-200">
          <input type="checkbox" className="size-4 accent-accent-500" checked={autoFit}
            onChange={e => {
              if (!e.target.checked || feedback.validate()) onAutoFitChange(e.target.checked);
            }} />
          Auto-fit on page resize
        </label>
      )}
      <div aria-live="polite" className="max-w-56 text-xs leading-relaxed text-warning-400">
        {clipped && <p className="mb-2">Part of the diagram is outside the page and will be cropped.</p>}
        {fontSize < 8 && invalid["export-font"] === undefined && (
          <p className="mb-2">{fontSize < 6 ? "Very small text" : "Small text"} at {fontSize} pt. Check readability at print size.</p>
        )}
      </div>
      <div className="sr-only" aria-live="polite">{feedback.summary}</div>
      {/* Action buttons */}
      <div className="flex justify-end gap-2">
        {onFit && (
          <button
            onClick={() => { if (feedback.validate()) onFit(); }}
            title="Center the diagram and scale it with its labels to fit the page"
            className="mr-auto rounded-md px-1 py-1.5 text-sm text-accent-400 hover:bg-chrome-800"
          >
            Fit to page
          </button>
        )}
        <button
          onClick={onCancel}
          title={`Leave export mode (${formatKey("escape")})`}
          className="rounded-md px-3 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
        >
          Cancel
        </button>
        <button
          onClick={() => { if (feedback.validate()) onExport(); }}
          title={`Save the figure as ${format.toUpperCase()}`}
          className="rounded-md bg-accent-solid px-3 py-1.5 text-sm font-medium text-accent-ink hover:bg-accent-solid-hover"
          data-testid="export-btn"
        >
          Export
        </button>
      </div>
      {busy && <p role="status" className="mt-2 text-sm text-chrome-200">Exporting…</p>}
      {savedName && <p role="status" className="mt-2 max-w-56 break-all text-sm text-chrome-200">Saved {savedName}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-error-400">{error}</p>}
      </fieldset>
    </div>
  );
}
