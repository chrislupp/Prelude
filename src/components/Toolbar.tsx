import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";

interface ToolbarProps {
  zoomLevel?: number;
  onZoomChange?: (zoom: number) => void;
  onFitToScreen?: () => void;
}

export default function Toolbar({ zoomLevel = 1, onZoomChange, onFitToScreen }: ToolbarProps) {
  const navigate = useNavigate();
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomInput, setZoomInput] = useState("");
  const zoomPanelRef = useRef<HTMLDivElement>(null);
  const zoomButtonRef = useRef<HTMLButtonElement>(null);

  const zoomPercent = Math.round(zoomLevel * 100);

  // Sync text input when zoom changes externally (slider, wheel, +/- buttons)
  useEffect(() => {
    if (!zoomOpen) return;
    setZoomInput(String(zoomPercent));
  }, [zoomPercent, zoomOpen]);

  // Close slider when clicking outside (capture phase to beat d3's stopPropagation)
  useEffect(() => {
    if (!zoomOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (
        zoomPanelRef.current &&
        !zoomPanelRef.current.contains(e.target as Node) &&
        zoomButtonRef.current &&
        !zoomButtonRef.current.contains(e.target as Node)
      ) {
        setZoomOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleClick, true);
    return () => document.removeEventListener("pointerdown", handleClick, true);
  }, [zoomOpen]);

  return (
    <div className="absolute left-4 top-1/2 -translate-y-1/2 flex flex-col gap-1 rounded-full bg-white p-1.5 shadow-lg ring-1 ring-black/5">
      <button
        onClick={() => navigate("/")}
        aria-label="Home"
        className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M3 12L12 3l9 9" />
          <path d="M9 21V12h6v9" />
        </svg>
      </button>
      <hr className="mx-2 border-gray-200" />
      <div className="relative">
        <button
          ref={zoomButtonRef}
          onClick={() => setZoomOpen(!zoomOpen)}
          aria-label="Zoom"
          className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </button>
        {zoomOpen && (
          <div
            ref={zoomPanelRef}
            className="absolute left-full top-1/2 ml-2 -translate-y-1/2 flex items-center gap-2 rounded-full bg-white px-3 py-2 shadow-lg ring-1 ring-black/5"
          >
            <button
              aria-label="Zoom out"
              onClick={() => onZoomChange?.(Math.max(0.3, zoomLevel / 1.2))}
              className="rounded-full p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
            <input
              type="range"
              min={30}
              max={500}
              value={zoomPercent}
              onChange={(e) => onZoomChange?.(Number(e.target.value) / 100)}
              aria-label="Zoom level"
              className="h-1 w-24 cursor-pointer accent-gray-600"
            />
            <button
              aria-label="Zoom in"
              onClick={() => onZoomChange?.(Math.min(5, zoomLevel * 1.2))}
              className="rounded-full p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Zoom percentage"
              value={zoomInput}
              onChange={(e) => setZoomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const parsed = parseInt(zoomInput, 10);
                  if (!isNaN(parsed) && parsed >= 30 && parsed <= 500) {
                    onZoomChange?.(parsed / 100);
                  } else {
                    setZoomInput(String(zoomPercent));
                  }
                  (e.target as HTMLInputElement).blur();
                }
              }}
              onBlur={() => setZoomInput(String(zoomPercent))}
              className="w-10 rounded bg-transparent text-center text-xs text-gray-500 outline-none focus:ring-1 focus:ring-gray-300"
            />
            <span className="text-xs text-gray-400">%</span>
            <button
              aria-label="Reset zoom"
              onClick={() => onZoomChange?.(1)}
              className="rounded-full p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              title="Reset to 100%"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                <path d="M1 4v6h6" />
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
              </svg>
            </button>
          </div>
        )}
      </div>
      <button
        aria-label="Fit to screen"
        onClick={onFitToScreen}
        className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M8 3H5a2 2 0 0 0-2 2v3" />
          <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
          <path d="M3 16v3a2 2 0 0 0 2 2h3" />
          <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
        </svg>
      </button>
      <hr className="mx-2 border-gray-200" />
      <button
        aria-label="Collapse all"
        className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <polyline points="4 14 10 14 10 20" />
          <polyline points="20 10 14 10 14 4" />
          <line x1="14" y1="10" x2="21" y2="3" />
          <line x1="3" y1="21" x2="10" y2="14" />
        </svg>
      </button>
      <button
        aria-label="Expand all"
        className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <polyline points="15 3 21 3 21 9" />
          <polyline points="9 21 3 21 3 15" />
          <line x1="21" y1="3" x2="14" y2="10" />
          <line x1="3" y1="21" x2="10" y2="14" />
        </svg>
      </button>
      <button
        aria-label="Export"
        className="rounded-full p-2 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      </button>
    </div>
  );
}
