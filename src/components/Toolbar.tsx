import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";

export type ToolMode = "pan" | "select" | "connections" | "processes" | "export";

interface ToolbarProps {
  zoomLevel?: number;
  onZoomChange?: (zoom: number) => void;
  onFitToScreen?: () => void;
  activeMode?: ToolMode;
  onModeChange?: (mode: ToolMode) => void;
  onSave?: () => void;
  dirty?: boolean;
  onHome?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onSettings?: () => void;
}

const btn = "rounded-lg p-2 text-chrome-300 transition-colors hover:bg-chrome-800 hover:text-chrome-100";
const btnActive = "rounded-lg p-2 bg-accent-500/20 text-accent-400 transition-colors";

export default function Toolbar({ zoomLevel = 1, onZoomChange, onFitToScreen, activeMode = "pan", onModeChange, onSave, dirty = false, onHome, onUndo, onRedo, canUndo = false, canRedo = false, onSettings }: ToolbarProps) {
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
    <div className="absolute left-4 top-1/2 flex -translate-y-1/2 flex-col gap-1 rounded-2xl border border-chrome-700 bg-chrome-900/95 p-1.5 shadow-2xl shadow-black/40 backdrop-blur">
      <button
        onClick={() => (onHome ? onHome() : navigate("/"))}
        aria-label="Home"
        title="Home"
        className={btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M3 12L12 3l9 9" />
          <path d="M9 21V12h6v9" />
        </svg>
      </button>
      <hr className="mx-2 border-chrome-700" />
      <div className="relative">
        <button
          ref={zoomButtonRef}
          onClick={() => setZoomOpen(!zoomOpen)}
          aria-label="Zoom"
          title="Zoom"
          className={btn}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </button>
        {zoomOpen && (
          <div
            ref={zoomPanelRef}
            className="absolute left-full top-1/2 ml-2 flex -translate-y-1/2 items-center gap-2 rounded-xl border border-chrome-700 bg-chrome-900/95 px-3 py-2 shadow-2xl shadow-black/40 backdrop-blur"
          >
            <button
              aria-label="Zoom out"
              title="Zoom out (Shift+Minus)"
              onClick={() => onZoomChange?.(Math.max(0.3, zoomLevel / 1.2))}
              className="rounded-md p-1 text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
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
              className="h-1 w-24 cursor-pointer accent-accent-500"
            />
            <button
              aria-label="Zoom in"
              title="Zoom in (Shift+Plus)"
              onClick={() => onZoomChange?.(Math.min(5, zoomLevel * 1.2))}
              className="rounded-md p-1 text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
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
              className="w-10 rounded bg-transparent text-center font-mono text-xs text-chrome-200 outline-none focus:ring-1 focus:ring-accent-500"
            />
            <span className="font-mono text-xs text-chrome-400">%</span>
            <button
              aria-label="Reset zoom"
              onClick={() => onZoomChange?.(1)}
              className="rounded-md p-1 text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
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
        title="Fit to screen"
        onClick={onFitToScreen}
        className={btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M8 3H5a2 2 0 0 0-2 2v3" />
          <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
          <path d="M3 16v3a2 2 0 0 0 2 2h3" />
          <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
        </svg>
      </button>
      <hr className="mx-2 border-chrome-700" />
      <button
        onClick={() => navigate("/types")}
        aria-label="Types"
        title="Element Types (T)"
        className={btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
        </svg>
      </button>
      <button
        aria-label="Pan"
        title="Pan (V)"
        onClick={() => onModeChange?.("pan")}
        className={activeMode === "pan" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
          <path d="M13 13l6 6" fill="none" />
        </svg>
      </button>
      <button
        aria-label="Select"
        title="Edit Mode (A)"
        onClick={() => onModeChange?.("select")}
        className={activeMode === "select" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z" />
          <path d="M13 13l6 6" />
        </svg>
      </button>
      <button
        aria-label="Edit connections"
        title="Edit connections (C)"
        onClick={() => onModeChange?.("connections")}
        className={activeMode === "connections" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <line x1="4" y1="8" x2="14" y2="8" />
          <line x1="14" y1="8" x2="14" y2="20" />
          <circle cx="14" cy="8" r="2.5" fill="currentColor" />
        </svg>
      </button>
      <button
        aria-label="Edit processes"
        title="Edit processes (X)"
        onClick={() => onModeChange?.("processes")}
        className={activeMode === "processes" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <line x1="4" y1="8" x2="14" y2="8" />
          <line x1="14" y1="8" x2="14" y2="20" />
          <polyline points="11,17 14,20 17,17" />
        </svg>
      </button>
      <hr className="mx-2 border-chrome-700" />
      <button
        aria-label="Undo"
        title="Undo (⌘Z)"
        onClick={onUndo}
        disabled={!canUndo}
        className={`${btn} disabled:pointer-events-none disabled:opacity-30`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M9 14L4 9l5-5" />
          <path d="M4 9h10a6 6 0 0 1 6 6v1" />
        </svg>
      </button>
      <button
        aria-label="Redo"
        title="Redo (⇧⌘Z)"
        onClick={onRedo}
        disabled={!canRedo}
        className={`${btn} disabled:pointer-events-none disabled:opacity-30`}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M15 14l5-5-5-5" />
          <path d="M20 9H10a6 6 0 0 0-6 6v1" />
        </svg>
      </button>
      <button
        aria-label="Save"
        title="Save (⌘S)"
        onClick={onSave}
        className={`relative ${btn}`}
      >
        {dirty && (
          <span
            className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent-400"
            data-testid="dirty-indicator"
          />
        )}
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
          <polyline points="17 21 17 13 7 13 7 21" />
          <polyline points="7 3 7 8 15 8" />
        </svg>
      </button>
      <button
        onClick={() => onModeChange?.("export")}
        aria-label="Export"
        title="Export (E)"
        className={activeMode === "export" ? btnActive : btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      </button>
      <hr className="mx-2 border-chrome-700" />
      <button
        aria-label="Settings"
        title="Settings"
        onClick={onSettings}
        className={btn}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
    </div>
  );
}
