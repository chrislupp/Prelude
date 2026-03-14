export type ExportFormat = "svg" | "pdf";

interface ExportControlsProps {
  figureWidth: number;
  figureHeight: number;
  unit: "in" | "mm" | "cm";
  format: ExportFormat;
  onSizeChange: (w: number, h: number) => void;
  onUnitChange: (unit: "in" | "mm" | "cm") => void;
  onFormatChange: (format: ExportFormat) => void;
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
    <div className="absolute bottom-6 right-6 z-10 rounded-xl bg-white p-4 shadow-lg ring-1 ring-black/5">
      {/* Format toggle */}
      <div className="mb-3 flex rounded-lg bg-gray-100 p-0.5">
        {(["svg", "pdf"] as const).map((f) => (
          <button
            key={f}
            onClick={() => onFormatChange(f)}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              format === f
                ? "bg-white text-gray-900 shadow-sm"
                : "text-gray-500 hover:text-gray-700"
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
          className="w-16 rounded-md border border-gray-200 px-2 py-1.5 text-center text-sm text-gray-700 outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400"
          aria-label="Figure width"
        />
        <span className="text-sm text-gray-400">&times;</span>
        <input
          type="number"
          min={0.1}
          step={step}
          value={figureHeight}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            if (!isNaN(v) && v > 0) onSizeChange(figureWidth, v);
          }}
          className="w-16 rounded-md border border-gray-200 px-2 py-1.5 text-center text-sm text-gray-700 outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400"
          aria-label="Figure height"
        />
        <select
          value={unit}
          onChange={(e) => handleUnitChange(e.target.value as "in" | "mm" | "cm")}
          className="rounded-md border border-gray-200 px-1.5 py-1.5 text-sm text-gray-700 outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400"
          aria-label="Unit"
        >
          <option value="in">in</option>
          <option value="mm">mm</option>
          <option value="cm">cm</option>
        </select>
      </div>

      {/* Action buttons */}
      <div className="flex justify-end gap-2">
        <button
          onClick={onCancel}
          className="rounded-md px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100"
        >
          Cancel
        </button>
        <button
          onClick={onExport}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
          data-testid="export-btn"
        >
          Export
        </button>
      </div>
    </div>
  );
}
