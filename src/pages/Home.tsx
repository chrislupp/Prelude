// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef, useState } from "react";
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
import { CloudError, cloudProviders, hasFileStorage } from "../utils/desktop";
import { ariaKeyShortcut, formatActionShortcut, isActionChord } from "../utils/shortcuts";
import ErrorDialog from "../components/ErrorDialog";
import RecentFiles from "../components/RecentFiles";
import RecoveredDiagrams, { recoveryName } from "../components/RecoveredDiagrams";
import CloudShelf from "../components/CloudShelf";
import { documentIdentity } from "../utils/cloudDocuments";

const MAX_DIAGRAM_FILE_BYTES = 10 * 1024 * 1024;

/** What the error dialog is currently saying, or null when nothing is wrong. */
interface FileError {
  title?: string;
  message: string;
  detail?: string;
}

interface RailActionProps {
  label: string;
  hint: string;
  /** The letter of the action chord, e.g. "n" for ⌘N. */
  shortcutKey: string;
  /** The one action the page is really offering; every other row stays quiet. */
  primary?: boolean;
  onClick: () => void;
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
function RailAction({ label, hint, shortcutKey, primary, onClick, icon }: RailActionProps) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={`${label} (${formatActionShortcut(shortcutKey)})`}
      aria-keyshortcuts={ariaKeyShortcut(shortcutKey)}
      className={`rise-in group flex items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors ${
        primary
          ? "bg-accent-solid text-accent-ink hover:bg-accent-solid-hover"
          : "text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
      }`}
    >
      {/* The icon sits on the row itself, on the same axis as Settings' gear
          below; the one filled row is the page's primary action. */}
      <span className="flex h-5 w-5 shrink-0 items-center justify-center">{icon}</span>
      <span className="flex min-w-0 flex-col">
        <span className={`text-sm font-semibold ${primary ? "text-accent-ink" : "text-chrome-100"}`}>{label}</span>
        <span className={`text-xs leading-snug ${primary ? "text-accent-ink/75" : "text-chrome-400"}`}>{hint}</span>
      </span>
    </button>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { filePath, setN2Data, setFilePath, markUnsaved } = useDiagram();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryEntry[]>([]);
  const [fileError, setFileError] = useState<FileError | null>(null);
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

  /**
   * A cloud diagram deleted from its shelf leaves every list, under whatever
   * name each one holds it by. If it is the diagram still held in the editor,
   * that copy is kept but no longer points at it, so the next save asks where
   * to go instead of failing against a document that is gone.
   */
  const handleCloudDeleted = (path: string) => {
    const identity = documentIdentity(path);
    for (const entry of recentFiles) if (documentIdentity(entry) === identity) forgetRecent(entry);
    if (filePath && documentIdentity(filePath) === identity) setFilePath(null);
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
      // A cloud that could not be reached says nothing about whether the
      // diagram is still there, so its entry stays for next time.
      if (!(err instanceof CloudError)) forgetRecent(path);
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
    // shelf holds what you have already done. Below `md` the rail stacks on top,
    // where its actions spread across the width instead of down it.
    <div className="flex h-full w-full flex-col overflow-hidden bg-chrome-950 md:flex-row">
      {fileError && (
        <ErrorDialog
          title={fileError.title}
          message={fileError.message}
          detail={fileError.detail}
          onDismiss={() => setFileError(null)}
        />
      )}

      {/* Tips open beside the column: below a row they cover the next row's
          name, which keyboard focus walks straight into. */}
      <aside data-tooltip-side="right" className="ink safe-pt safe-pl shrink-0 overflow-y-auto border-chrome-700 bg-chrome-900 md:w-64 md:border-r">
        {/* No wordmark at the head of the rail: the window title bar already
            carries the app's name, and repeating it here would spend the top of
            the screen saying what the screen is rather than what it offers. The
            padding matches the shelf's, so the first action lines up with the
            heading beside it. */}
        {/* The bottom padding takes the home-indicator inset as part of the
            gap under Settings rather than on top of it. Added to it, the inset
            and the column's own padding stacked up and Settings floated a good
            36pt off the bottom of an iPad, with nothing in between: the
            indicator is centered, nowhere near this column. The inset still
            wins where it is the larger of the two. */}
        <div className="touch-roomy flex h-full flex-col px-4 pb-[max(calc(var(--safe-bottom)+1rem),1.75rem)] pt-7 md:pb-[max(calc(var(--safe-bottom)+1rem),2rem)] md:pt-8">
          <nav className="grid grid-cols-1 gap-1 sm:grid-cols-3 md:grid-cols-1">
            <RailAction
              label="New"
              hint="Start a blank diagram"
              shortcutKey="n"
              primary
              onClick={handleNew}
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4.5 w-4.5">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              }
            />
            <RailAction
              label="Open"
              hint="Open a saved diagram"
              shortcutKey="o"
              onClick={handleOpen}
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              }
            />
            <RailAction
              label="Library"
              hint="Element types and saved groups"
              shortcutKey="l"
              onClick={() => navigate("/library")}
              icon={
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                </svg>
              }
            />
          </nav>

          {/* Last in the column and close to its bottom edge, with nothing
              drawn around it. The empty rail between here and the actions is
              the separation; a rule across it made a footer band out of a
              single quiet row. The negative margin spends part of the column's
              own bottom padding to sit lower than the rhythm would otherwise
              put it, and the transparent border pays for the one the action
              rows draw, which is what keeps this icon and label on the same
              two axes as the column above. Below `md` the rail is only as tall
              as its contents, so it simply follows the actions. */}
          <button
            onClick={() => navigate("/settings")}
            aria-label="Settings"
            title={`Settings (${formatActionShortcut(",")})`}
            aria-keyshortcuts={ariaKeyShortcut(",")}
            className="rise-in -mb-4 mt-8 flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-chrome-400 transition-colors hover:bg-chrome-800 hover:text-chrome-100 md:mt-auto"
          >
            {/* Only as tall as the gear, but the full 32px wide the action rows
                give their icon plates, which is what holds the column's icon
                axis while keeping this row shorter than they are. */}
            <span className="flex h-5 w-5 shrink-0 items-center justify-center">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </span>
            <span className="text-sm">Settings</span>
          </button>
        </div>
      </aside>

      <main className="min-h-0 flex-1">
        <div className="safe-pt safe-pb safe-pr h-full overflow-y-auto">
          <div className="px-6 py-7 md:px-8 md:py-8">
            <RecoveredDiagrams entries={recoveries} onRestore={handleRestore} onDiscard={handleDiscardRecovery} />
            <h2 className="rise-in mb-4 title-display text-xl text-chrome-100">Recent</h2>

            {recentFiles.length > 0 ? (
              <RecentFiles paths={recentFiles} onOpen={handleOpenRecent} />
            ) : (
              // An empty shelf is drawn as the thing that would fill it: a
              // matrix with its diagonal laid out and nothing connected yet.
              // It occupies the space a first tile would, so the pane reads as
              // waiting rather than as broken.
              <div
                className="rise-in flex max-w-lg items-center gap-6 rounded-xl border border-dashed border-chrome-700 px-6 py-8"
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

            {cloudProviders().map((provider) => (
              <CloudShelf key={provider} provider={provider} onOpen={handleOpenRecent} onDeleted={handleCloudDeleted} />
            ))}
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
