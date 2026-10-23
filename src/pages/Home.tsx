// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { validateInput, convert, N2Data } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import { useDiagram } from "../context/DiagramContext";
import {
  openDiagramDialog,
  readDiagramFile,
  loadRecentFiles,
  removeRecentFile,
  diagramFileLabel,
  applyExtraFields,
  peekDiagramFile,
} from "../utils/diagramFile";
import { discardRecovery, listRecoveries, writeRecovery } from "../utils/recovery";
import type { RecoveryEntry } from "../utils/recovery";
import { droppedConnections } from "../utils/diagnostics";
import { hasFileStorage } from "../utils/desktop";
import { ariaKeyShortcut, formatActionShortcut, isActionChord } from "../utils/shortcuts";
import { useStatusBand } from "../hooks/useStatusBand";
import { useBarStrip, type BarStrip } from "../hooks/useBarStrip";
import ErrorDialog from "../components/ErrorDialog";
import RecentFiles from "../components/RecentFiles";
import RecoveredDiagrams, { recoveryName } from "../components/RecoveredDiagrams";

const MAX_DIAGRAM_FILE_BYTES = 10 * 1024 * 1024;

/** What the error dialog is currently saying, or null when nothing is wrong. */
interface FileError {
  title?: string;
  message: string;
  detail?: string;
}

/** The four actions' icons, shared by the rail and the side strip. */
const ICONS = {
  new: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4.5 w-4.5">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  ),
  open: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  ),
  library: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
    </svg>
  ),
  settings: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
};

interface RailActionProps {
  label: string;
  hint: string;
  /** The letter of the action chord, e.g. "n" for ⌘N. */
  shortcutKey: string;
  /** The one action the page is really offering; every other row stays quiet. */
  primary?: boolean;
  onClick: () => void;
  delay: number;
  icon: React.ReactNode;
}

/**
 * One row of the rail. The label is also the accessible name: the hint
 * describes the action rather than names it, and folding both into the name
 * would read the row out as a sentence.
 *
 * The shortcut is on the tooltip rather than on a keycap in the row. A keycap
 * is a permanent reminder of something you only need to be told once, and it
 * has to be read every time the row is. `aria-keyshortcuts` keeps it reachable
 * where there is no pointer to hover with.
 */
function RailAction({ label, hint, shortcutKey, primary, onClick, delay, icon }: RailActionProps) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={`${label} (${formatActionShortcut(shortcutKey)})`}
      aria-keyshortcuts={ariaKeyShortcut(shortcutKey)}
      style={{ animationDelay: `${delay}ms` }}
      className={`rise-in group flex items-center gap-3 rounded-lg border px-3 py-3 text-left transition max-md:min-w-0 max-md:flex-1 max-md:justify-center max-md:gap-2 max-md:py-2 max-md:pl-2 max-md:pr-3 ${
        primary
          ? "border-accent-500/40 bg-accent-500/10 hover:border-accent-500/70 hover:bg-accent-500/20"
          : "border-chrome-800 hover:border-chrome-600 hover:bg-chrome-800"
      }`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition max-md:h-7 max-md:w-7 ${
          primary
            ? "bg-accent-500/25 text-accent-300 group-hover:bg-accent-500/35"
            : "bg-chrome-800 text-chrome-300 group-hover:bg-chrome-700 group-hover:text-accent-400"
        }`}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold text-chrome-100">{label}</span>
        <span className="text-xs leading-snug text-chrome-400 max-md:hidden">{hint}</span>
      </span>
    </button>
  );
}

interface HomeStripProps {
  strip: BarStrip;
  onNew: () => void;
  onOpen: () => void;
  onLibrary: () => void;
  onSettings: () => void;
}

/**
 * The actions as icons in the system's side strip, as the editor's toolbar
 * stands there: New, Open, and Library beneath the status items, Settings at
 * the foot, in place of the rail at any width.
 */
function HomeStrip({ strip, onNew, onOpen, onLibrary, onSettings }: HomeStripProps) {
  const edge = strip.side;
  // The Duo's status centerline sits 6pt inward from the strip's midpoint.
  // Move the wider Home controls 2pt toward the edge for optical alignment.
  const column: CSSProperties = { [edge]: 4, width: `var(--safe-${edge})` };
  const group = "flex flex-col gap-0.5 border border-chrome-700 bg-chrome-900/95 p-1 shadow-2xl shadow-black/40 backdrop-blur";
  const base = "rounded-lg p-2 transition-colors [&>svg]:h-5 [&>svg]:w-5";
  const btn = `${base} text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100`;
  // New keeps the accent it has in the rail, as the one thing most often wanted
  const primary = `${base} bg-accent-500/20 text-accent-300 hover:bg-accent-500/30`;
  const tipSide = edge === "right" ? "left" : "right";
  const action = (label: string, shortcutKey: string, onClick: () => void, icon: ReactNode, className = btn) => (
    <button
      onClick={onClick}
      aria-label={label}
      title={`${label} (${formatActionShortcut(shortcutKey)})`}
      aria-keyshortcuts={ariaKeyShortcut(shortcutKey)}
      className={className}
    >
      {icon}
    </button>
  );
  return (
    <>
      <div
        className="touch-roomy absolute z-10 flex justify-center"
        style={{ ...column, top: (strip.systemTop ?? 0) + 8 }}
        data-tooltip-side={tipSide}
        data-testid="home-strip-top"
      >
        <div className={`${group} rounded-2xl`}>
          {action("New", "n", onNew, ICONS.new, primary)}
          {action("Open", "o", onOpen, ICONS.open)}
          {action("Library", "l", onLibrary, ICONS.library)}
        </div>
      </div>
      <div
        className="touch-roomy absolute z-10 flex justify-center"
        // The circular button can sit closer to the screen's rounded corner;
        // still clear any system items at this end of the strip.
        style={{ ...column, bottom: Math.max(32, (strip.systemBottom ?? 0) + 12) }}
        data-tooltip-side={tipSide}
        data-testid="home-strip-bottom"
      >
        <div className={`${group} rounded-full [&>button]:rounded-full`}>{action("Settings", ",", onSettings, ICONS.settings)}</div>
      </div>
    </>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { setN2Data, setFilePath, markUnsaved } = useDiagram();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryEntry[]>([]);
  const [fileError, setFileError] = useState<FileError | null>(null);
  // Below `md` the actions are one slim row, which fits in the band the status
  // items stand in when they leave it room: the row goes beside them there
  // rather than beneath, and the band is all the header there is
  const band = useStatusBand();
  // Where the system keeps a strip down one side for its bars — the folded
  // display, and the unfolded one in landscape — the actions stand in it as
  // icons the way the editor's tools do, leaving the whole screen to the
  // diagrams instead of spending a rail on the other side as well. Only where
  // the system shows the strip: the unfolded display in portrait has none, so
  // there the row stays.
  const barStrip = useBarStrip();
  const strip = barStrip && barStrip.systemTop !== null ? barStrip : null;
  const beside = band !== null && band.height >= 44 && window.innerWidth - band.left - band.right >= 320;
  const fileErrorRef = useRef(fileError);
  fileErrorRef.current = fileError;

  useEffect(() => {
    loadRecentFiles().then(setRecentFiles).catch(() => {});
    listRecoveries().then(setRecoveries).catch(() => {});
  }, []);

  /**
   * Opens a recovery snapshot as an unsaved diagram. It is reattached to the
   * file it came from when that file is still there, so Save writes the
   * changes back where they belong; reading it again is what regains access
   * after a relaunch. A file that has gone leaves the diagram untitled.
   */
  const handleRestore = async (entry: RecoveryEntry) => {
    let path: string | null = null;
    if (entry.filePath) {
      try {
        path = (await peekDiagramFile(entry.filePath))?.path ?? null;
      } catch {
        path = null;
      }
    }
    try {
      const { data, warnings } = convert(entry.diagram as N2Input);
      applyExtraFields(data, entry.diagram);
      setN2Data(data, warnings, droppedConnections(entry.diagram as N2Input, data));
      markUnsaved();
      setFilePath(path);
    } catch (err) {
      setFileError({
        title: "Could not restore",
        message: `The unsaved changes to “${recoveryName(entry)}” could not be read.`,
        detail: (err as Error).message,
      });
      return;
    }
    // Carried over to this session's own snapshot before the old one goes, so
    // there is no moment at which neither exists.
    try {
      await writeRecovery(entry.diagram, path);
      await discardRecovery(entry.id);
    } catch {
      // The old snapshot stays and is offered again; better twice than never.
    }
    navigate("/diagram");
  };

  const handleDiscardRecovery = (entry: RecoveryEntry) => {
    if (!window.confirm(`Discard the unsaved changes to “${recoveryName(entry)}”? This can’t be undone.`)) return;
    setRecoveries((current) => current.filter((e) => e.id !== entry.id));
    void discardRecovery(entry.id);
  };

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

      // What mdo-n2 repaired or dropped on the way in goes to the editor's
      // Problems panel, under When opened.
      const { data, warnings } = convert(json as N2Input);
      applyExtraFields(data, json);
      setN2Data(data, warnings, droppedConnections(json as N2Input, data));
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
        navigate("/settings");
        return;
      }
      // These carry the action modifier, so no text field has a claim on them
      // and none of them can be typed into one by accident. In a plain browser
      // the chords the browser reserves for itself (⌘N above all) never reach
      // the page at all; the buttons are the way in there.
      if (isActionChord(e, "n")) {
        e.preventDefault();
        handleNew();
        return;
      }
      if (isActionChord(e, "o")) {
        e.preventDefault();
        handleOpen();
        return;
      }
      if (isActionChord(e, "l")) {
        e.preventDefault();
        navigate("/library");
      }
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
    // Two panes, each scrolling itself: the rail holds what you can do, the
    // shelf holds what you have already done. Below `md` the rail stacks on top
    // as a single slim row — the actions without their hints, Settings as a
    // gear — so on a phone it takes a strip beside the status items rather
    // than a third of the screen. The screen edges each pane meets change with
    // it, so the insets do too.
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-chrome-950 md:flex-row">
      {fileError && (
        <ErrorDialog
          title={fileError.title}
          message={fileError.message}
          detail={fileError.detail}
          onDismiss={() => setFileError(null)}
        />
      )}

      <aside
        className={`${
          beside ? "md:safe-pt md:safe-pl max-md:pl-(--band-left) max-md:pr-(--band-right)" : "safe-pt safe-pl max-md:safe-pr"
        } ${strip ? "hidden" : ""} md:safe-pb shrink-0 overflow-y-auto border-b border-chrome-800 bg-chrome-900 md:w-72 md:border-b-0 md:border-r`}
        style={
          band && beside
            ? ({
                "--band-left": `max(var(--safe-left), ${band.left}px)`,
                // To the edge of the status items' area, whose own inset then
                // spaces the row from the clock as the screen edge does the wifi
                "--band-right": `max(var(--safe-right), ${band.right}px)`,
                "--band-height": `${band.height}px`,
              } as CSSProperties)
            : undefined
        }
      >
        {/* No wordmark at the head of the rail: the window title bar already
            carries the app's name, and repeating it here would spend the top of
            the screen saying what the screen is rather than what it offers. The
            padding matches the shelf's, so the first action lines up with the
            heading beside it. */}
        <div
          className={`touch-roomy flex h-full flex-col px-5 py-7 max-md:flex-row max-md:gap-2 md:py-8 ${
            // Beside the status items: low in their band, where the clock sits,
            // rather than at its middle, which reads as riding above it; and no
            // padding of the row's own between the gear and the clock
            beside ? "max-md:h-(--band-height) max-md:items-end max-md:pb-3 max-md:pl-6 max-md:pr-0 max-md:pt-0" : "max-md:items-center max-md:px-6 max-md:py-3"
          }`}
        >
          {/* Dense: the actions are already 44 points tall, and the rail's
              padding for touch would make the slim row a third taller again */}
          <nav className="touch-dense grid grid-cols-1 gap-2 max-md:flex max-md:min-w-0 max-md:flex-1">
            <RailAction
              label="New"
              hint="Start a blank diagram"
              shortcutKey="n"
              primary
              onClick={handleNew}
              delay={0}
              icon={ICONS.new}
            />
            <RailAction
              label="Open"
              hint="Open a saved diagram"
              shortcutKey="o"
              onClick={handleOpen}
              delay={50}
              icon={ICONS.open}
            />
            <RailAction
              label="Library"
              hint="Element types and saved groups"
              shortcutKey="l"
              onClick={() => navigate("/library")}
              delay={100}
              icon={ICONS.library}
            />
          </nav>

          {/* Last in the column and close to its bottom edge, with nothing
              drawn around it. The empty rail between here and the actions is
              the separation; a rule across it made a footer band out of a
              single quiet row. The negative margin spends part of the column's
              own bottom padding to sit lower than the rhythm would otherwise
              put it, and the transparent border pays for the one the action
              rows draw, which is what keeps this icon and label on the same
              two axes as the column above. Below `md` it closes the row as a
              square gear, framed like the actions. */}
          <button
            onClick={() => navigate("/settings")}
            aria-label="Settings"
            title={`Settings (${formatActionShortcut(",")})`}
            aria-keyshortcuts={ariaKeyShortcut(",")}
            className="rise-in flex items-center gap-3 rounded-lg border border-transparent text-left text-chrome-400 transition-colors hover:bg-chrome-800 hover:text-chrome-100 max-md:h-11.5 max-md:w-11.5 max-md:shrink-0 max-md:justify-center max-md:border-chrome-800 max-md:px-0 md:-mb-4 md:mt-auto md:w-full md:px-3 md:py-1.5"
            style={{ animationDelay: "150ms" }}
          >
            {/* Only as tall as the gear, but the full 32px wide the action rows
                give their icon plates, which is what holds the column's icon
                axis while keeping this row shorter than they are. */}
            <span className="flex h-5 w-8 shrink-0 items-center justify-center">
              {ICONS.settings}
            </span>
            <span className="text-sm max-md:hidden">Settings</span>
          </button>
        </div>
      </aside>

      {strip && (
        <HomeStrip
          strip={strip}
          onNew={handleNew}
          onOpen={handleOpen}
          onLibrary={() => navigate("/library")}
          onSettings={() => navigate("/settings")}
        />
      )}

      <main className="min-h-0 flex-1">
        <div className={`safe-pb safe-pr h-full overflow-y-auto ${strip ? "safe-pt safe-pl" : "max-md:safe-pl md:safe-pt"}`}>
          <div className="px-6 py-7 md:px-8 md:py-8">
            <RecoveredDiagrams entries={recoveries} onRestore={handleRestore} onDiscard={handleDiscardRecovery} />
            <p
              className="rise-in mb-4 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400"
              style={{ animationDelay: "120ms" }}
            >
              Recent
            </p>

            {recentFiles.length > 0 ? (
              <RecentFiles paths={recentFiles} onOpen={handleOpenRecent} />
            ) : (
              // An empty shelf is drawn as the thing that would fill it: a
              // matrix with its diagonal laid out and nothing connected yet.
              // It occupies the space a first tile would, so the pane reads as
              // waiting rather than as broken. Below `md` it spans the pane, as
              // the unsaved-changes rows above it do, rather than stopping
              // short of their right edge.
              <div
                className="rise-in flex items-center gap-6 rounded-xl border border-dashed border-chrome-700 px-6 py-8 md:max-w-lg"
                style={{ animationDelay: "180ms" }}
                data-testid="recent-empty"
              >
                <svg viewBox="0 0 96 96" aria-hidden="true" className="h-24 w-24 shrink-0">
                  {[0, 1, 2, 3].map((row) =>
                    [0, 1, 2, 3].map((col) => (
                      <rect
                        key={`${row}-${col}`}
                        x={col * 24 + 0.5}
                        y={row * 24 + 0.5}
                        width={23}
                        height={23}
                        strokeWidth={1}
                        className={
                          row === col
                            ? "fill-accent-500/20 stroke-accent-500/50"
                            : "fill-none stroke-chrome-700"
                        }
                      />
                    )),
                  )}
                </svg>
                <div>
                  <p className="text-sm font-medium text-chrome-200">Nothing here yet</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-chrome-400">
                    New starts a blank diagram. Open loads one you already have.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleFileChange}
        data-testid="file-input"
      />
    </div>
  );
}
