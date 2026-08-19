// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { validateInput, convert, N2Data } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import { useDiagram } from "../context/DiagramContext";
import { useTheme } from "../context/ThemeContext";
import {
  openDiagramDialog,
  readDiagramFile,
  loadRecentFiles,
  removeRecentFile,
  diagramFileLabel,
  applyExtraFields,
} from "../utils/diagramFile";
import { hasFileStorage } from "../utils/desktop";
import SettingsModal from "../components/SettingsModal";
import ErrorDialog from "../components/ErrorDialog";
import logo from "../assets/prelude_logo.svg";

const MAX_DIAGRAM_FILE_BYTES = 10 * 1024 * 1024;

/** What the error dialog is currently saying, or null when nothing is wrong. */
interface FileError {
  title?: string;
  message: string;
  detail?: string;
}

// Deterministic pseudo-random starfield so the backdrop is stable per launch
const STARS = Array.from({ length: 90 }, (_, i) => {
  const h = Math.sin(i * 127.1) * 43758.5453;
  const r = (n: number) => {
    const v = Math.sin(i * 311.7 + n * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  return {
    x: (h - Math.floor(h)) * 100,
    y: r(1) * 100,
    size: 1 + r(2) * 1.6,
    delay: r(3) * 6,
    duration: 3 + r(4) * 5,
    bright: r(5) > 0.8,
  };
});

export default function Home() {
  const navigate = useNavigate();
  const { setN2Data, setFilePath } = useDiagram();
  const { theme } = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fileError, setFileError] = useState<FileError | null>(null);
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;
  const fileErrorRef = useRef(fileError);
  fileErrorRef.current = fileError;

  useEffect(() => {
    loadRecentFiles().then(setRecentFiles).catch(() => {});
  }, []);

  const handleNew = () => {
    setN2Data(new N2Data());
    setFilePath(null);
    navigate("/diagram");
  };

  const loadContent = (content: string, path: string | null, name?: string) => {
    const subject = name ? `“${name}”` : "That file";
    try {
      const json = JSON.parse(content);

      const validation = validateInput(json);
      if (!validation.valid) {
        setFileError({
          title: "Not a diagram",
          message: `${subject} is not a valid N2 diagram.`,
          detail: validation.errors.join("\n"),
        });
        return;
      }

      const { data, warnings } = convert(json as N2Input);
      applyExtraFields(data, json);
      if (warnings.length > 0) {
        console.warn("Conversion warnings:", warnings);
      }

      setN2Data(data);
      setFilePath(path);
      navigate("/diagram");
    } catch (err) {
      setFileError({
        title: "Could not read file",
        message: `${subject} is not valid JSON.`,
        detail: (err as Error).message,
      });
    }
  };

  const handleOpen = async () => {
    if (hasFileStorage()) {
      try {
        const result = await openDiagramDialog();
        if (result) loadContent(result.content, result.path, diagramFileLabel(result.path).name);
      } catch (err) {
        setFileError({
          title: "Could not open file",
          message: "That file could not be opened.",
          detail: (err as Error).message,
        });
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  /**
   * A recent entry that no longer opens is dropped from the list rather than
   * left behind to fail again — a file that has been moved, renamed, or deleted
   * cannot be recovered by clicking it a second time.
   */
  const forgetRecent = (path: string) => {
    setRecentFiles((current) => current.filter((p) => p !== path));
    removeRecentFile(path).catch(() => {});
  };

  const handleOpenRecent = async (path: string) => {
    const { name } = diagramFileLabel(path);
    try {
      const result = await readDiagramFile(path);
      if (!result) {
        forgetRecent(path);
        setFileError({
          message: `“${name}” could not be found. It may have been moved or deleted.`,
        });
        return;
      }
      loadContent(result.content, result.path, name);
    } catch (err) {
      forgetRecent(path);
      setFileError({
        title: "Could not open file",
        message: `“${name}” could not be opened.`,
        detail: (err as Error).message,
      });
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // The error dialog is modal: it handles its own keys and swallows the rest.
      if (fileErrorRef.current) return;
      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        setSettingsOpen((o) => !o);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (settingsOpenRef.current) return;
      if (e.key === "n") handleNew();
      if (e.key === "o") handleOpen();
      if (e.key === "l") navigate("/library");
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_DIAGRAM_FILE_BYTES) {
      setFileError({
        title: "File too large",
        message: `“${file.name}” is over the 10 MB limit.`,
      });
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      loadContent(reader.result as string, null, file.name);
    };
    reader.onerror = () => {
      setFileError({
        title: "Could not read file",
        message: `“${file.name}” could not be read.`,
      });
    };
    reader.readAsText(file);

    // Reset so the same file can be re-selected
    e.target.value = "";
  };

  return (
    <div className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-chrome-950">
      {/* Sky gradient: night for dark, hazy morning for light */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            theme === "dark"
              ? "radial-gradient(120% 90% at 50% 110%, #0d2240 0%, #0b1526 45%, #0b0e14 100%)"
              : "radial-gradient(120% 90% at 50% 110%, #dce7f3 0%, #e8eef5 45%, #eef1f5 100%)",
        }}
      />
      {/* Starfield only comes out at night */}
      {theme === "dark" && (
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {STARS.map((s, i) => (
            <span
              key={i}
              className="absolute rounded-full"
              style={{
                left: `${s.x}%`,
                top: `${s.y}%`,
                width: s.size,
                height: s.size,
                background: s.bright ? "var(--color-star)" : "#c2cad4",
                animation: `twinkle ${s.duration}s ease-in-out ${s.delay}s infinite`,
              }}
            />
          ))}
        </div>
      )}
      {/* Faint N2 diagonal motif */}
      <svg
        className="pointer-events-none absolute -right-24 -top-24 h-[28rem] w-[28rem] text-chrome-100 opacity-[0.05]"
        viewBox="0 0 200 200"
        aria-hidden
      >
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={i * 45 + 5} y={i * 45 + 5} width="40" height="22" rx="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
        ))}
        <path d="M70 16 H115 V61" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="115" cy="16" r="4" fill="currentColor" />
        <path d="M50 106 H25 V72" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="25" cy="106" r="4" fill="currentColor" />
      </svg>

      {/* App settings */}
      <button
        onClick={() => setSettingsOpen(true)}
        aria-label="Settings"
        title="Settings"
        className="safe-t safe-r absolute right-4 top-4 rounded-lg p-2 text-chrome-400 transition-colors hover:bg-chrome-800 hover:text-chrome-100"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {fileError && (
        <ErrorDialog
          title={fileError.title}
          message={fileError.message}
          detail={fileError.detail}
          onDismiss={() => setFileError(null)}
        />
      )}

      <div className="relative flex flex-col items-center">
        <img
          src={logo}
          alt=""
          className="rise-in h-20 w-auto"
          style={{ animationDelay: "0ms", filter: "drop-shadow(0 0 24px rgba(99,82,210,0.4))" }}
        />
        <h1
          className="rise-in mt-5 text-5xl font-bold tracking-tight text-chrome-100"
          style={{ animationDelay: "80ms" }}
        >
          Prelude
        </h1>
        <p
          className="rise-in mt-2 font-mono text-sm tracking-[0.25em] text-accent-400 uppercase"
          style={{ animationDelay: "140ms" }}
        >
          N2 Diagram Editor
        </p>

        <div className="rise-in mt-12 flex gap-4" style={{ animationDelay: "220ms" }}>
          <button
            onClick={handleNew}
            aria-label="New"
            className="group flex w-56 flex-col items-start gap-3 rounded-xl border border-chrome-700 bg-chrome-900/80 p-5 text-left backdrop-blur transition hover:border-accent-500/60 hover:bg-chrome-800"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-500/15 text-accent-400 transition group-hover:bg-accent-500/25">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-5 w-5">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </span>
            <span className="text-base font-semibold text-chrome-100">New</span>
            <span className="flex w-full items-center justify-between text-xs text-chrome-400">
              Start a blank diagram
              <kbd className="rounded border border-chrome-700 bg-chrome-950 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300">N</kbd>
            </span>
          </button>

          <button
            onClick={handleOpen}
            aria-label="Open"
            className="group flex w-56 flex-col items-start gap-3 rounded-xl border border-chrome-700 bg-chrome-900/80 p-5 text-left backdrop-blur transition hover:border-accent-500/60 hover:bg-chrome-800"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-500/15 text-accent-400 transition group-hover:bg-accent-500/25">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            </span>
            <span className="text-base font-semibold text-chrome-100">Open</span>
            <span className="flex w-full items-center justify-between text-xs text-chrome-400">
              Load a diagram JSON
              <kbd className="rounded border border-chrome-700 bg-chrome-950 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300">O</kbd>
            </span>
          </button>

          <button
            onClick={() => navigate("/library")}
            aria-label="Library"
            className="group flex w-56 flex-col items-start gap-3 rounded-xl border border-chrome-700 bg-chrome-900/80 p-5 text-left backdrop-blur transition hover:border-accent-500/60 hover:bg-chrome-800"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-500/15 text-accent-400 transition group-hover:bg-accent-500/25">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
              </svg>
            </span>
            <span className="text-base font-semibold text-chrome-100">Library</span>
            <span className="flex w-full items-center justify-between text-xs text-chrome-400">
              Edit element types
              <kbd className="rounded border border-chrome-700 bg-chrome-950 px-1.5 py-0.5 font-mono text-[10px] text-chrome-300">L</kbd>
            </span>
          </button>
        </div>

        {recentFiles.length > 0 && (
          <div className="rise-in mt-8 w-[44rem]" style={{ animationDelay: "280ms" }} data-testid="recent-files">
            <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400">
              Recent
            </p>
            <ul className="flex flex-col gap-1">
              {recentFiles.map((path) => (
                <li key={path}>
                  <button
                    onClick={() => handleOpenRecent(path)}
                    className="group flex w-full items-center gap-2 rounded-lg border border-transparent px-2.5 py-1.5 text-left transition hover:border-chrome-700 hover:bg-chrome-900/80"
                    title={diagramFileLabel(path).name}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 shrink-0 text-chrome-400 group-hover:text-accent-400">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                    <span className="truncate text-xs text-chrome-300 group-hover:text-chrome-100">
                      {diagramFileLabel(path).name}
                    </span>
                    <span className="ml-auto truncate pl-3 font-mono text-[10px] text-chrome-400/70">
                      {diagramFileLabel(path).location}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={handleFileChange}
          data-testid="file-input"
        />
      </div>
    </div>
  );
}
