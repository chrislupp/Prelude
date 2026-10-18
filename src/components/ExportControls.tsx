// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { formatKey } from "../utils/shortcuts";

export type ExportFormat = "svg" | "pdf";

interface ExportControlsProps {
  figureWidth: number;
  figureHeight: number;
  unit: "in" | "mm" | "cm";
  format: ExportFormat;
  diagramScale: number;
  fontSize: number;
  linkFontToScale: boolean;
  onSizeChange: (w: number, h: number) => void;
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

function convertUnits(value: number, from: string, to: string): number {
  // Convert to inches first, then to target
  const toInches: Record<string, number> = { in: 1, mm: 1 / 25.4, cm: 1 / 2.54 };
  const fromInches: Record<string, number> = { in: 1, mm: 25.4, cm: 2.54 };
  return value * toInches[from] * fromInches[to];
}

export default function ExportControls({
  figureWidth,
  figureHeight,
  unit,
  format,
  onSizeChange,
  onUnitChange,
  onFormatChange,
  diagramScale,
  fontSize,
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
  const precision = unit === "in" ? 1 : unit === "cm" ? 1 : 0;

  const handleUnitChange = (newUnit: "in" | "mm" | "cm") => {
    if (newUnit === unit) return;
    const newW = parseFloat(convertUnits(figureWidth, unit, newUnit).toFixed(precision === 0 ? 0 : 2));
    const newH = parseFloat(convertUnits(figureHeight, unit, newUnit).toFixed(precision === 0 ? 0 : 2));
    onUnitChange(newUnit);
    onSizeChange(newW, newH);
  };

  return (
    // Clear of the toolbar where it stands in a strip on the right; the safe
    // area is already inside the strip's inset
    <div
      style={{ right: "max(1.5rem, calc(var(--strip-right, 0px) - var(--safe-right)))" }}
      className="touch-roomy safe-b safe-r absolute bottom-6 z-10 rounded-xl border border-chrome-700 bg-chrome-900/95 p-4 shadow-2xl shadow-black/50 backdrop-blur">
      {/* Format toggle */}
      <div className="mb-3 flex rounded-lg bg-chrome-950 p-0.5">
        {(["svg", "pdf"] as const).map((f) => (
          <button
            key={f}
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

      {/* Size inputs */}
      <div className="mb-3 flex items-center gap-1.5">
        <input
          type="number"
          min={0.1}
          step={step}
          value={figureWidth}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (!isNaN(v) && v > 0) onSizeChange(v, figureHeight);
          }}
          className="w-16 rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1.5 text-center font-mono text-sm text-chrome-100 outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
          aria-label="Figure width"
        />
        <span className="text-sm text-chrome-400">&times;</span>
        <input
          type="number"
          min={0.1}
          step={step}
          value={figureHeight}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (!isNaN(v) && v > 0) onSizeChange(figureWidth, v);
          }}
          className="w-16 rounded-md border border-chrome-700 bg-chrome-950 px-2 py-1.5 text-center font-mono text-sm text-chrome-100 outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
          aria-label="Figure height"
        />
        <select
          value={unit}
          onChange={(e) => handleUnitChange(e.target.value as "in" | "mm" | "cm")}
          className="rounded-md border border-chrome-700 bg-chrome-950 px-1.5 py-1.5 text-sm text-chrome-100 outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
          aria-label="Unit"
        >
          <option value="in">in</option>
          <option value="mm">mm</option>
          <option value="cm">cm</option>
        </select>
      </div>

      {/* Scale slider */}
      <div className="mb-3 flex items-center gap-2">
        <label className="text-xs text-chrome-400" htmlFor="export-scale">Scale</label>
        <input
          id="export-scale"
          type="range"
          min={10}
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
        <label className="text-xs text-chrome-400" htmlFor="export-font">Font</label>
        <input
          id="export-font"
          type="number"
          min={1}
          step={0.1}
          value={fontSize}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (!isNaN(v) && v >= 1) onFontSizeChange(v);
          }}
          className="w-16 rounded-md border border-chrome-700 bg-chrome-950 px-1.5 py-1.5 text-center font-mono text-sm text-chrome-100 outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
          aria-label="Font size"
        />
        <span className="text-xs text-chrome-400">pt</span>
        <button
          onClick={() => onLinkChange(!linkFontToScale)}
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

      {/* Align buttons */}
      <div className="mb-3 flex items-center gap-1">
        <span className="mr-1 text-xs text-chrome-400">Align</span>
        <button
          onClick={onAlignH}
          aria-label="Center horizontally"
          title="Center diagram horizontally"
          className="rounded-md border border-chrome-700 p-1.5 text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" className="h-3.5 w-3.5">
            <line x1="8" y1="1" x2="8" y2="15" />
            <line x1="3" y1="5" x2="8" y2="5" />
            <line x1="13" y1="5" x2="8" y2="5" />
            <polyline points="5,3.5 3,5 5,6.5" />
            <polyline points="11,3.5 13,5 11,6.5" />
            <line x1="3" y1="11" x2="8" y2="11" />
            <line x1="13" y1="11" x2="8" y2="11" />
            <polyline points="5,9.5 3,11 5,12.5" />
            <polyline points="11,9.5 13,11 11,12.5" />
          </svg>
        </button>
        <button
          onClick={onAlignV}
          aria-label="Center vertically"
          title="Center diagram vertically"
          className="rounded-md border border-chrome-700 p-1.5 text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" className="h-3.5 w-3.5">
            <line x1="1" y1="8" x2="15" y2="8" />
            <line x1="5" y1="3" x2="5" y2="8" />
            <line x1="5" y1="13" x2="5" y2="8" />
            <polyline points="3.5,5 5,3 6.5,5" />
            <polyline points="3.5,11 5,13 6.5,11" />
            <line x1="11" y1="3" x2="11" y2="8" />
            <line x1="11" y1="13" x2="11" y2="8" />
            <polyline points="9.5,5 11,3 12.5,5" />
            <polyline points="9.5,11 11,13 12.5,11" />
          </svg>
        </button>
      </div>

      {/* Action buttons */}
      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          title={`Leave export mode (${formatKey("escape")})`}
          className="rounded-md px-3 py-1.5 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
        >
          Cancel
        </button>
        <button
          onClick={onExport}
          title={`Save the figure as ${format.toUpperCase()}`}
          className="rounded-md bg-accent-500 px-3 py-1.5 text-sm font-medium text-chrome-950 hover:bg-accent-400"
          data-testid="export-btn"
        >
          Export
        </button>
      </div>
    </div>
  );
}
