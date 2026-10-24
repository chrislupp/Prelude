// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useHomeShelf } from "../hooks/useHomeShelf";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { NavigationRoute } from "../application/navigation";
import { useNavigation, useNavigationGuard } from "../context/NavigationContext";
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
import { hasFileStorage, type HomeControlCommand } from "../utils/desktop";
import { useTheme } from "../context/ThemeContext";
import { useNativeHomeControls } from "../hooks/useNativeHomeControls";
import { ariaKeyShortcut, formatActionShortcut, isActionChord } from "../utils/shortcuts";
import { useStatusBand } from "../hooks/useStatusBand";
import { useBarStrip, type BarStrip } from "../hooks/useBarStrip";
import ErrorDialog from "../components/ErrorDialog";
import RecentFiles from "../components/RecentFiles";
import RecoveredDiagrams, { recoveryName } from "../components/RecoveredDiagrams";

const HOME_COMMANDS: HomeControlCommand[] = ["new", "open", "library", "settings"];

interface HomeOperation {
  visit: symbol;
  leaving: boolean;
}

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
  disabled: boolean;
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
function RailAction({ label, hint, shortcutKey, primary, disabled, onClick, delay, icon }: RailActionProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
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
  disabled: boolean;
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
function HomeStrip({ strip, disabled, onNew, onOpen, onLibrary, onSettings }: HomeStripProps) {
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
      disabled={disabled}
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
  const navigation = useNavigation();
  const { setN2Data, setFilePath, markUnsaved } = useDiagram();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(true), [loadingRecovery, setLoadingRecovery] = useState(true);
  const [recoveries, setRecoveries] = useState<RecoveryEntry[]>([]);
  const [fileError, setFileErrorState] = useState<FileError | null>(null);
  const fileErrorRef = useRef<FileError | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const visitRef = useRef<symbol | null>(null);
  const operationRef = useRef<HomeOperation | null>(null);
  const pickerRef = useRef<HomeOperation | null>(null);
  const { appearanceMode } = useTheme();

  const setFileError = (error: FileError | null) => {
    fileErrorRef.current = error;
    setFileErrorState(error);
  };
  // Ref guards take effect before React renders disabled controls. Each async
  // continuation also belongs to one visit, including StrictMode re-entry.
  const isCurrent = (operation: HomeOperation) =>
    visitRef.current === operation.visit && operationRef.current === operation;
  const begin = (): HomeOperation | null => {
    if (!visitRef.current || busyRef.current || fileErrorRef.current) return null;
    const operation = { visit: visitRef.current, leaving: false };
    operationRef.current = operation;
    busyRef.current = true;
    setBusy(true);
    return operation;
  };
  const finish = (operation: HomeOperation) => {
    if (!isCurrent(operation) || operation.leaving) return;
    operationRef.current = null;
    busyRef.current = false;
    setBusy(false);
  };
  const leave = (operation: HomeOperation, path: NavigationRoute) => {
    if (!isCurrent(operation)) return;
    operation.leaving = true;
    void navigation.request({ kind: "route", to: path }).then((result) => {
      if (result !== "committed" && isCurrent(operation)) {
        operation.leaving = false;
        finish(operation);
      }
    });
  };

  useNavigationGuard("home", {
    revision: () => visitRef.current,
    blocked: () => (busyRef.current && !operationRef.current?.leaving) || fileErrorRef.current !== null,
  });

  useLayoutEffect(() => {
    visitRef.current = Symbol("Home visit");
    return () => {
      visitRef.current = null;
      operationRef.current = null;
      pickerRef.current = null;
    };
  }, []);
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
  useEffect(() => {
    const visit = visitRef.current;
    loadRecentFiles().then((files) => {
      if (visitRef.current === visit) setRecentFiles(files);
    }).catch(() => {}).finally(() => { if (visitRef.current === visit) setLoadingRecent(false); });
    listRecoveries().then((entries) => {
      if (visitRef.current === visit) setRecoveries(entries);
    }).catch(() => {}).finally(() => { if (visitRef.current === visit) setLoadingRecovery(false); });
  }, []);

  /**
   * Reattach to the original file when it is still reachable; otherwise restore
   * untitled. Carry the snapshot forward before retiring the old copy, and only
   * replace the document if this Home visit still owns the operation.
   */
  const handleRestore = async (entry: RecoveryEntry) => {
    const operation = begin();
    if (!operation) return;
    try {
      let path: string | null = null;
      if (entry.filePath) {
        try { path = (await peekDiagramFile(entry.filePath))?.path ?? null; }
        catch { path = null; }
      }
      if (!isCurrent(operation)) return;
      const { data, warnings } = convert(entry.diagram as N2Input);
      applyExtraFields(data, entry.diagram);
      const dropped = droppedConnections(entry.diagram as N2Input, data);
      let carriedForward = false;
      try {
        await writeRecovery(entry.diagram, path);
        carriedForward = true;
      } catch {
        // Keep offering the old snapshot if carrying it forward failed.
      }
      if (!isCurrent(operation)) return;
      setN2Data(data, warnings, dropped);
      markUnsaved();
      setFilePath(path);
      leave(operation, "/diagram");
      // Install the document and navigate before starting source deletion.
      // The session copy alone is not durable: another document can replace it.
      // Nothing after deletion starts may replace a newer document or route.
      if (carriedForward) void discardRecovery(entry.id).catch(() => {});
    } catch (err) {
      if (isCurrent(operation)) setFileError({
        title: "Could not restore",
        message: `The unsaved changes to “${recoveryName(entry)}” could not be read.`,
        detail: (err as Error).message,
      });
    } finally { finish(operation); }
  };

  const handleDiscardRecovery = async (entry: RecoveryEntry) => {
    const operation = begin();
    if (!operation) return;
    try {
      if (!window.confirm(`Discard the unsaved changes to “${recoveryName(entry)}”? This can’t be undone.`)) return;
      if (!isCurrent(operation)) return;
      await discardRecovery(entry.id);
      if (isCurrent(operation)) setRecoveries((current) => current.filter((e) => e.id !== entry.id));
    } catch (error) {
      if (isCurrent(operation)) setFileError({ title: "Could not discard recovery", message: "The unsaved changes are still available. Try again.", detail: error instanceof Error ? error.message : String(error) });
    } finally { finish(operation); }
  };

  const loadContent = (operation: HomeOperation, content: string, path: string | null, name?: string) => {
    if (!isCurrent(operation)) return;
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
      // Keep the existing validation/repair path and editor diagnostics.
      const { data, warnings } = convert(json as N2Input);
      applyExtraFields(data, json);
      setN2Data(data, warnings, droppedConnections(json as N2Input, data));
      setFilePath(path);
      leave(operation, "/diagram");
    } catch (err) {
      setFileError({
        title: "Could not read file",
        message: `${subject} is not valid JSON.`,
        detail: (err as Error).message,
      });
    }
  };

  const handleOpen = async (operation: HomeOperation) => {
    if (!hasFileStorage()) {
      pickerRef.current = operation;
      try { fileInputRef.current?.click(); }
      catch { pickerRef.current = null; finish(operation); }
      return;
    }
    try {
      const result = await openDiagramDialog();
      if (result && isCurrent(operation)) {
        loadContent(operation, result.content, result.path, diagramFileLabel(result.path).name);
      }
    } catch (err) {
      if (isCurrent(operation)) setFileError({
        title: "Could not open file",
        message: "That file could not be opened.",
        detail: (err as Error).message,
      });
    } finally { finish(operation); }
  };

  const dispatch = (command: HomeControlCommand) => {
    const operation = begin();
    if (!operation) return;
    switch (command) {
      case "new":
        setN2Data(new N2Data());
        setFilePath(null);
        leave(operation, "/diagram");
        break;
      case "open": void handleOpen(operation); break;
      case "library": leave(operation, "/library"); break;
      case "settings": leave(operation, "/settings"); break;
    }
  };
  const dispatchRef = useRef(dispatch);
  useLayoutEffect(() => { dispatchRef.current = dispatch; });
  const unavailable = busy || fileError !== null;
  const native = useNativeHomeControls({
    enabled: unavailable ? [] : HOME_COMMANDS,
    appearance: appearanceMode,
  }, dispatch);
  const nativeInsets = native.active ? Object.fromEntries(
    Object.entries(native.insets).map(([edge, value]) => [`--safe-${edge}`, `${value}px`]),
  ) as CSSProperties : undefined;

  /** A missing or unreadable recent file is pruned; invalid content stays. */
  const forgetRecent = (path: string) => {
    setRecentFiles((current) => current.filter((p) => p !== path));
    removeRecentFile(path).catch(() => {});
  };
  const handleOpenRecent = async (path: string) => {
    const operation = begin();
    if (!operation) return;
    const { name } = diagramFileLabel(path);
    try {
      const result = await readDiagramFile(path);
      if (!isCurrent(operation)) return;
      if (!result) {
        forgetRecent(path);
        setFileError({ message: `“${name}” could not be found. It may have been moved or deleted.` });
        return;
      }
      loadContent(operation, result.content, result.path, name);
    } catch (err) {
      if (!isCurrent(operation)) return;
      forgetRecent(path);
      setFileError({
        title: "Could not open file",
        message: `“${name}” could not be opened.`,
        detail: (err as Error).message,
      });
    } finally { finish(operation); }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Keep standard chord checks and existing menu key replay on this path.
      if (e.defaultPrevented || e.repeat || e.isComposing || fileErrorRef.current) return;
      const command = HOME_COMMANDS.find((id) => isActionChord(e, id === "settings" ? "," : id[0]));
      if (!command) return;
      e.preventDefault();
      dispatchRef.current(command);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    // React's input events do not expose the file picker's cancel event.
    const input = fileInputRef.current;
    const cancel = () => {
      const operation = pickerRef.current;
      pickerRef.current = null;
      if (operation) finish(operation);
    };
    input?.addEventListener("cancel", cancel);
    return () => input?.removeEventListener("cancel", cancel);
  }, []);
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const operation = pickerRef.current ?? begin();
    pickerRef.current = null;
    if (!operation || !isCurrent(operation)) return;
    const file = e.target.files?.[0];
    if (!file) { finish(operation); return; }
    if (file.size > MAX_DIAGRAM_FILE_BYTES) {
      setFileError({ title: "File too large", message: `“${file.name}” is over the 10 MB limit.` });
      e.target.value = "";
      finish(operation);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      loadContent(operation, reader.result as string, null, file.name);
      finish(operation);
    };
    reader.onerror = () => {
      if (isCurrent(operation)) setFileError({
        title: "Could not read file",
        message: `“${file.name}” could not be read.`,
      });
      finish(operation);
    };
    reader.onabort = () => finish(operation);
    try { reader.readAsText(file); }
    catch {
      if (isCurrent(operation)) setFileError({ title: "Could not read file", message: `“${file.name}” could not be read.` });
      finish(operation);
    }
    // Reset so the same file can be re-selected.
    e.target.value = "";
  };

  const shelf = useHomeShelf(native.active, recentFiles, recoveries, { busy, loading: loadingRecent || loadingRecovery, error: fileError ? { title: fileError.title ?? "Could not open diagram", message: fileError.message, detail: fileError.detail ?? "" } : null }, { open: handleOpenRecent, restore: handleRestore, discard: handleDiscardRecovery, dismiss: () => setFileError(null) });

  return (
    // Two panes, each scrolling itself: the rail holds what you can do, the
    // shelf holds what you have already done. Below `md` the rail stacks on top
    // as a single slim row — the actions without their hints, Settings as a
    // gear — so on a phone it takes a strip beside the status items rather
    // than a third of the screen. The screen edges each pane meets change with
    // it, so the insets do too.
    <div data-testid="home-root" style={nativeInsets} className="relative flex h-full w-full flex-col overflow-hidden bg-chrome-950 md:flex-row">
      {!shelf.active && fileError && (
        <ErrorDialog
          title={fileError.title}
          message={fileError.message}
          detail={fileError.detail}
          onDismiss={() => setFileError(null)}
        />
      )}

      {!native.active && <aside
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
              disabled={unavailable}
              label="New"
              hint="Start a blank diagram"
              shortcutKey="n"
              primary
              onClick={() => dispatch("new")}
              delay={0}
              icon={ICONS.new}
            />
            <RailAction
              disabled={unavailable}
              label="Open"
              hint="Open a saved diagram"
              shortcutKey="o"
              onClick={() => dispatch("open")}
              delay={50}
              icon={ICONS.open}
            />
            <RailAction
              disabled={unavailable}
              label="Library"
              hint="Element types and saved groups"
              shortcutKey="l"
              onClick={() => dispatch("library")}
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
            onClick={() => dispatch("settings")}
            disabled={unavailable}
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
      </aside>}

      {!native.active && strip && (
        <HomeStrip
          disabled={unavailable}
          strip={strip}
          onNew={() => dispatch("new")}
          onOpen={() => dispatch("open")}
          onLibrary={() => dispatch("library")}
          onSettings={() => dispatch("settings")}
        />
      )}

      {!shelf.active && <main className="min-h-0 flex-1">
        <div data-testid="home-shelf" className={`safe-pb safe-pr h-full overflow-y-auto ${native.active || strip ? "safe-pt safe-pl" : "max-md:safe-pl md:safe-pt"}`}>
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
      </main>}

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
