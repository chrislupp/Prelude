import { useState, useEffect } from "react";

export type ExportFormat = "svg" | "pdf";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  onExport: (format: ExportFormat) => void;
}

export default function ExportModal({ open, onClose, onExport }: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>("svg");

  useEffect(() => {
    if (open) setFormat("svg");
  }, [open]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  };

  const handleExport = () => {
    onExport(format);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
      onKeyDown={handleKeyDown}
      data-testid="export-modal-backdrop"
    >
      <div
        className="w-80 rounded-lg bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-gray-800">Export Diagram</h2>

        <label className="mb-2 block text-sm font-medium text-gray-600">Format</label>
        <div className="mb-5 flex flex-col gap-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 transition hover:border-blue-300 hover:bg-blue-50 has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
            <input
              type="radio"
              name="export-format"
              value="svg"
              checked={format === "svg"}
              onChange={() => setFormat("svg")}
              className="accent-blue-600"
              data-testid="format-svg"
            />
            <div>
              <div className="text-sm font-medium text-gray-800">SVG</div>
              <div className="text-xs text-gray-500">Scalable vector graphics</div>
            </div>
          </label>
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-4 py-3 transition hover:border-blue-300 hover:bg-blue-50 has-[:checked]:border-blue-500 has-[:checked]:bg-blue-50">
            <input
              type="radio"
              name="export-format"
              value="pdf"
              checked={format === "pdf"}
              onChange={() => setFormat("pdf")}
              className="accent-blue-600"
              data-testid="format-pdf"
            />
            <div>
              <div className="text-sm font-medium text-gray-800">PDF</div>
              <div className="text-xs text-gray-500">Portable document format</div>
            </div>
          </label>
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded px-4 py-2 text-sm text-gray-600 hover:bg-gray-100"
          >
            Cancel
          </button>
          <button
            onClick={handleExport}
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            data-testid="export-btn"
          >
            Export
          </button>
        </div>
      </div>
    </div>
  );
}
