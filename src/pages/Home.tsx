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

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { validateInput, convert, N2Data } from "mdo-n2";
import type { N2Input } from "mdo-n2";
import type { NavigationRoute } from "../application/navigation";
import { useNavigation, useNavigationGuard } from "../context/NavigationContext";
import { useDiagram } from "../context/DiagramContext";
import { useTheme } from "../context/ThemeContext";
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
import { askNativeDialog, canAskNativeDialog, CloudError, hasFileStorage, type HomeControlCommand } from "../utils/desktop";
import { ariaKeyShortcut, formatActionShortcut, isActionChord } from "../utils/shortcuts";
import { useNativeHomeControls } from "../hooks/useNativeHomeControls";
import { useHomeShelf } from "../hooks/useHomeShelf";
import { useStatusBand } from "../hooks/useStatusBand";
import { useBarStrip, type BarStrip } from "../hooks/useBarStrip";
import ErrorDialog from "../components/ErrorDialog";
import RecentFiles from "../components/RecentFiles";
import RecoveredDiagrams, { recoveryName } from "../components/RecoveredDiagrams";
import CloudShelf from "../components/CloudShelf";
import { decodeCloudPath, documentIdentity, isCloudPath } from "../utils/cloudDocuments";
import { connectedCloudProviders } from "../utils/cloudAccounts";
import { useCloudAccounts } from "../hooks/useCloudAccounts";
import { endTour, firstRunTutorialSeen, markFirstRunTutorialSeen, requestTour } from "../utils/tour";
import { TUTORIALS, type Tutorial } from "../tutorials";

const HOME_COMMANDS: HomeControlCommand[] = ["new", "open", "library", "settings"];

/**
 * One thing Home is in the middle of: opening, restoring, leaving. It belongs
 * to the visit that started it, so a file that finishes reading after Home has
 * been left, or left and come back to, changes nothing.
 */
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
  tour: (
    // A spotlight: the plate the tour draws, lit at one corner
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <rect x="7" y="7" width="5" height="5" rx="1" />
      <path d="M12 14.5h5M7 17.5h10" />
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
  /** The letter of the action chord, e.g. "n" for ⌘N. The tour has none. */
  shortcutKey?: string;
  /** The one action the page is really offering; every other row stays quiet. */
  primary?: boolean;
  /** Home is in the middle of something else; see `HomeOperation`. */
  disabled: boolean;
  /**
   * Below `md`, one of a single row of actions with no hints. Only on a device
   * that keeps its bars in a side strip; see `slim` in `Home`.
   */
  slim: boolean;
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
function RailAction({ label, hint, shortcutKey, primary, disabled, slim, onClick, icon }: RailActionProps) {
  const hintId = useId();
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-describedby={hintId}
      title={shortcutKey ? `${label} (${formatActionShortcut(shortcutKey)})` : hint}
      aria-keyshortcuts={shortcutKey ? ariaKeyShortcut(shortcutKey) : undefined}
      className={`rise-in group flex items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors ${
        slim ? "max-md:min-w-0 max-md:flex-1 max-md:justify-center max-md:gap-2 max-md:py-2 " : ""
      }${
        primary
          ? "bg-accent-solid text-accent-ink hover:bg-accent-solid-hover"
          : "text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
      }`}
    >
      {/* The icon sits on the row itself, on the same axis as Settings' gear
          below; the one filled row is the page's primary action. */}
      <span className="flex h-5 w-5 shrink-0 items-center justify-center">{icon}</span>
      <span className={`min-w-0 truncate text-sm font-semibold ${primary ? "text-accent-ink" : "text-chrome-100"}`}>{label}</span>
      <span id={hintId} className={slim ? "sr-only max-md:hidden" : "sr-only"}>{hint}</span>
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
 * the foot, in place of the rail at any width. This is what an iPhone Duo
 * shows while the native controls are not presenting; no other host has a
 * strip to put it in.
 *
 * Each group is a plate like the editor's: the panel color, opaque, under the
 * one float shadow, with New as the solid key it is in the rail.
 */
function HomeStrip({ strip, disabled, onNew, onOpen, onLibrary, onSettings }: HomeStripProps) {
  const edge = strip.side;
  // The Duo's status centerline sits 6pt inward from the strip's midpoint.
  // Move the wider Home controls 2pt toward the edge for optical alignment.
  const column: CSSProperties = { [edge]: 4, width: `var(--safe-${edge})` };
  const plate = "flex flex-col gap-0.5 bg-chrome-900 p-1 shadow-float";
  const base = "rounded-md p-2 transition-colors [&>svg]:h-5 [&>svg]:w-5";
  const btn = `${base} text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100 active:bg-chrome-700`;
  const primary = `${base} bg-accent-solid text-accent-ink hover:bg-accent-solid-hover`;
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
        <div className={`${plate} rounded-xl`}>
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
        <div className={`${plate} rounded-full [&>button]:rounded-full`}>{action("Settings", ",", onSettings, ICONS.settings)}</div>
      </div>
    </>
  );
}

const discardPrompt = (entry: RecoveryEntry) => `Discard the unsaved changes to “${recoveryName(entry)}”? This can’t be undone.`;

export default function Home() {
  const navigation = useNavigation();
  const { filePath, dirty, setN2Data, openTutorial, setFilePath, markUnsaved } = useDiagram();
  const { appearanceMode } = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  // A cloud's diagrams are shown only while that cloud is connected, in
  // Recent as on its own shelf. One kept in Recent stays in the stored list
  // while the cloud is not, and comes back with it; this page never offers to
  // connect one, which is Settings' to do.
  const cloudAccounts = useCloudAccounts();
  const connectedClouds = useMemo(() => connectedCloudProviders(cloudAccounts), [cloudAccounts]);
  const visibleRecents = useMemo(
    () =>
      recentFiles.filter((path) => {
        if (!isCloudPath(path)) return true;
        const cloud = decodeCloudPath(path);
        return cloud !== null && connectedClouds.includes(cloud.provider);
      }),
    [recentFiles, connectedClouds],
  );
  const [recoveries, setRecoveries] = useState<RecoveryEntry[]>([]);
  // The native shelf says "loading" until both lists have answered; the page
  // itself draws the same either way.
  const [loadingRecent, setLoadingRecent] = useState(true);
  const [loadingRecovery, setLoadingRecovery] = useState(true);
  const [fileError, setFileErrorState] = useState<FileError | null>(null);
  const fileErrorRef = useRef<FileError | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const visitRef = useRef<symbol | null>(null);
  const operationRef = useRef<HomeOperation | null>(null);
  const pickerRef = useRef<HomeOperation | null>(null);

  const setFileError = (error: FileError | null) => {
    fileErrorRef.current = error;
    setFileErrorState(error);
  };

  // One operation at a time, whoever asks: a row, a chord, a native control, a
  // tile. The refs take effect before React has drawn anything as disabled, so
  // two requests in the same turn cannot both get through. Each continuation
  // also belongs to one visit, including StrictMode's re-entry.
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
  const leave = (operation: HomeOperation, path: NavigationRoute, onRefused?: () => void) => {
    if (!isCurrent(operation)) return;
    operation.leaving = true;
    void navigation.request({ kind: "route", to: path }).then((result) => {
      if (result !== "committed") onRefused?.();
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
    // A tour belongs to the editor visit it was started for.
    endTour();
    return () => {
      visitRef.current = null;
      operationRef.current = null;
      pickerRef.current = null;
    };
  }, []);

  // What follows is for a device that keeps its bars in a strip down one side
  // (iPhone Duo), while the native controls are not presenting. No other host
  // reports a strip, so all three are off everywhere else and the page below
  // is drawn as it always is.
  //
  // Where the system shows the strip (the folded display, and the unfolded
  // one in landscape) the actions stand in it as icons the way the editor's
  // tools do, leaving the whole screen to the diagrams.
  const barStrip = useBarStrip();
  const strip = barStrip && barStrip.systemTop !== null ? barStrip : null;
  // The unfolded display in portrait has no strip, so there the actions are
  // one slim row across the top instead of a column of actions…
  const slim = barStrip !== null && strip === null;
  // …and that row fits in the band the status items stand in when they leave
  // it room: it goes beside them rather than beneath, and the band is all the
  // header there is.
  const band = useStatusBand();
  const beside = slim && band !== null && band.height >= 44 && window.innerWidth - band.left - band.right >= 320;

  useEffect(() => {
    const visit = visitRef.current;
    loadRecentFiles()
      .then((files) => {
        if (visitRef.current === visit) setRecentFiles(files);
      })
      .catch(() => {})
      .finally(() => {
        if (visitRef.current === visit) setLoadingRecent(false);
      });
    listRecoveries()
      .then((entries) => {
        if (visitRef.current === visit) setRecoveries(entries);
      })
      .catch(() => {})
      .finally(() => {
        if (visitRef.current === visit) setLoadingRecovery(false);
      });
  }, []);

  /**
   * Opens a recovery snapshot as an unsaved diagram. It is reattached to the
   * file it came from when that file is still there, so Save writes the
   * changes back where they belong; reading it again is what regains access
   * after a relaunch. A file that has gone leaves the diagram untitled.
   *
   * The snapshot is carried over to this session's own before the old one
   * goes, and the document is only replaced if this visit to Home still owns
   * the operation.
   */
  const handleRestore = async (entry: RecoveryEntry) => {
    const operation = begin();
    if (!operation) return;
    try {
      let path: string | null = null;
      if (entry.filePath) {
        try {
          path = (await peekDiagramFile(entry.filePath))?.path ?? null;
        } catch {
          path = null;
        }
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
        // The old snapshot stays and is offered again; better twice than never.
      }
      if (!isCurrent(operation)) return;
      setN2Data(data, warnings, dropped);
      markUnsaved();
      setFilePath(path);
      leave(operation, "/diagram");
      // The document is installed and the route asked for before the old
      // snapshot starts to go. This session's copy alone is not durable:
      // another document can replace it. Nothing after the deletion starts may
      // replace a newer document or route.
      if (carriedForward) void discardRecovery(entry.id).catch(() => {});
    } catch (err) {
      if (isCurrent(operation)) {
        setFileError({
          title: "Could not restore",
          message: `The unsaved changes to “${recoveryName(entry)}” could not be read.`,
          detail: (err as Error).message,
        });
      }
    } finally {
      finish(operation);
    }
  };

  const handleDiscardRecovery = async (entry: RecoveryEntry) => {
    const operation = begin();
    if (!operation) return;
    try {
      // Desktop and phone ask with a native alert; elsewhere, or if it cannot be shown, the confirm as before.
      const confirmed = canAskNativeDialog()
        ? await askNativeDialog({ kind: "discardRecovery", name: recoveryName(entry).replace(/\.json$/i, "") }).then((choice) =>
          choice === null ? window.confirm(discardPrompt(entry)) : choice === "discard")
        : window.confirm(discardPrompt(entry));
      if (!confirmed) return;
      if (!isCurrent(operation)) return;
      await discardRecovery(entry.id);
      if (isCurrent(operation)) setRecoveries((current) => current.filter((e) => e.id !== entry.id));
    } catch (error) {
      if (isCurrent(operation)) {
        setFileError({
          title: "Could not discard recovery",
          message: "The unsaved changes are still available. Try again.",
          detail: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      finish(operation);
    }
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

      // What mdo-n2 repaired or dropped on the way in goes to the editor's
      // Problems panel, under When opened.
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
      // The browser's picker answers through the input's own events, so the
      // operation waits there for `change` or `cancel`.
      pickerRef.current = operation;
      try {
        fileInputRef.current?.click();
      } catch {
        pickerRef.current = null;
        finish(operation);
      }
      return;
    }
    try {
      const result = await openDiagramDialog();
      if (result && isCurrent(operation)) {
        loadContent(operation, result.content, result.path, diagramFileLabel(result.path).name);
      }
    } catch (err) {
      if (isCurrent(operation)) {
        setFileError({
          title: "Could not open file",
          message: "That file could not be opened.",
          detail: (err as Error).message,
        });
      }
    } finally {
      finish(operation);
    }
  };

  /**
   * The one way a Home action starts, whether it was a row, a chord, a menu
   * command replayed as a chord, or a native control.
   */
  const dispatch = (command: HomeControlCommand) => {
    const operation = begin();
    if (!operation) return;
    switch (command) {
      case "new":
        setN2Data(new N2Data());
        setFilePath(null);
        leave(operation, "/diagram");
        break;
      case "open":
        void handleOpen(operation);
        break;
      case "library":
        leave(operation, "/library");
        break;
      case "settings":
        leave(operation, "/settings");
        break;
    }
  };

  /**
   * Both first launch and a tutorial chosen on Home use a temporary diagram.
   * The phone presents its own controls and has no tutorials.
   */
  const startTutorial = (tutorial: Tutorial, automatic = false): boolean => {
    const operation = begin();
    if (!operation) return false;
    openTutorial(tutorial.diagram());
    requestTour(tutorial.id, automatic);
    leave(operation, "/diagram", endTour);
    return true;
  };

  const dispatchRef = useRef(dispatch);
  useLayoutEffect(() => {
    dispatchRef.current = dispatch;
  });

  const unavailable = busy || fileError !== null;
  // Whether Home's page is its own to draw: null until the host has said
  // whether it presents Home itself, then whether it declined.
  const [homeOwnPage, setHomeOwnPage] = useState<boolean | null>(null);
  const native = useNativeHomeControls(
    { enabled: unavailable ? [] : HOME_COMMANDS, appearance: appearanceMode },
    dispatch,
    (presents) => setHomeOwnPage(!presents),
  );
  // The first time the app is opened, the first-run tutorial starts by itself
  // and offers Skip. It waits until Home knows it is drawing its own page
  // (the system has answered whether it presents Home, and there is no phone
  // strip) and that nothing is waiting to be restored, and it never replaces
  // a document with unsaved changes. Once started it is remembered, so a
  // skipped tour is not offered again; the Tutorials section has it.
  const firstRunTriedRef = useRef(false);
  useEffect(() => {
    if (firstRunTriedRef.current || firstRunTutorialSeen()) return;
    if (homeOwnPage !== true || native.active || slim || strip) return;
    if (loadingRecent || loadingRecovery || recoveries.length > 0 || dirty || unavailable) return;
    const tutorial = TUTORIALS.find((t) => t.firstRun);
    if (!tutorial) return;
    firstRunTriedRef.current = true;
    if (startTutorial(tutorial, true)) markFirstRunTutorialSeen();
  });

  // While the system draws the controls, the edges it reports replace the
  // safe-area insets for this page alone: its bars are already counted in them.
  const nativeInsets = native.active
    ? (Object.fromEntries(
        Object.entries(native.insets).map(([edge, value]) => [`--safe-${edge}`, `${value}px`]),
      ) as CSSProperties)
    : undefined;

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
    const operation = begin();
    if (!operation) return;
    const { name } = diagramFileLabel(path);
    try {
      const result = await readDiagramFile(path);
      if (!isCurrent(operation)) return;
      if (!result) {
        forgetRecent(path);
        setFileError({
          message: `“${name}” could not be found. It may have been moved or deleted.`,
        });
        return;
      }
      loadContent(operation, result.content, result.path, name);
    } catch (err) {
      if (!isCurrent(operation)) return;
      // A cloud that could not be reached says nothing about whether the
      // diagram is still there, so its entry stays for next time.
      if (!(err instanceof CloudError)) forgetRecent(path);
      setFileError({
        title: "Could not open file",
        message: `“${name}” could not be opened.`,
        detail: (err as Error).message,
      });
    } finally {
      finish(operation);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // The error dialog is modal: it handles its own keys and swallows the rest.
      if (e.defaultPrevented || e.repeat || e.isComposing || fileErrorRef.current) return;
      // These carry the action modifier, so no text field has a claim on them
      // and none of them can be typed into one by accident. In a plain browser
      // the chords the browser reserves for itself (⌘N above all) never reach
      // the page at all; the buttons are the way in there. A menu command on
      // iPadOS arrives here too, replayed as the chord it names.
      const command = HOME_COMMANDS.find((id) => isActionChord(e, id === "settings" ? "," : id[0]));
      if (!command) return;
      e.preventDefault();
      dispatchRef.current(command);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    // React's input events do not include the file picker's `cancel`.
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
    if (!file) {
      finish(operation);
      return;
    }
    if (file.size > MAX_DIAGRAM_FILE_BYTES) {
      setFileError({
        title: "File too large",
        message: `“${file.name}” is over the 10 MB limit.`,
      });
      e.target.value = "";
      finish(operation);
      return;
    }

    const unreadable = () => {
      if (isCurrent(operation)) {
        setFileError({
          title: "Could not read file",
          message: `“${file.name}” could not be read.`,
        });
      }
      finish(operation);
    };
    const reader = new FileReader();
    reader.onload = () => {
      loadContent(operation, reader.result as string, null, file.name);
      finish(operation);
    };
    reader.onerror = unreadable;
    reader.onabort = () => finish(operation);
    try {
      reader.readAsText(file);
    } catch {
      unreadable();
    }

    // Reset so the same file can be re-selected
    e.target.value = "";
  };

  // The shelf as the system draws it on a phone: the same recent diagrams,
  // unsaved changes, and opening errors, answered by the same handlers.
  const shelf = useHomeShelf(
    native.active,
    visibleRecents,
    recoveries,
    {
      busy,
      loading: loadingRecent || loadingRecovery,
      error: fileError
        ? { title: fileError.title ?? "Could not open diagram", message: fileError.message, detail: fileError.detail ?? "" }
        : null,
    },
    { open: handleOpenRecent, restore: handleRestore, discard: handleDiscardRecovery, dismiss: () => setFileError(null) },
  );

  return (
    // Two panes, each scrolling itself: the rail holds what you can do, the
    // shelf holds what you have already done. Below `md` the rail stacks on top,
    // where its actions spread across the width instead of down it.
    //
    // Where the system presents Home's controls itself, the rail is not drawn;
    // where it presents the shelf too, neither pane is, and what is left is the
    // page that owns the operations.
    <div data-testid="home-root" style={nativeInsets} className="relative flex h-full w-full flex-col overflow-hidden bg-chrome-950 md:flex-row">
      {!shelf.active && fileError && (
        <ErrorDialog
          title={fileError.title}
          message={fileError.message}
          detail={fileError.detail}
          onDismiss={() => setFileError(null)}
        />
      )}

      {/* Tips open beside the column: below a row they cover the next row's
          name, which keyboard focus walks straight into. */}
      {!native.active && (
        <aside
          data-tooltip-side="right"
          className={`ink ${
            beside
              ? "md:safe-pt md:safe-pl max-md:pl-(--band-left) max-md:pr-(--band-right)"
              : slim
                ? "safe-pt safe-pl max-md:safe-pr"
                : "safe-pt safe-pl"
          } ${strip ? "hidden " : ""}max-md:max-h-[55%] shrink-0 overflow-y-auto border-chrome-700 bg-chrome-900 md:w-64 md:border-r`}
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
          {/* The bottom padding takes the home-indicator inset as part of the
              gap under Settings rather than on top of it. Added to it, the inset
              and the column's own padding stacked up and Settings floated a good
              36pt off the bottom of an iPad, with nothing in between: the
              indicator is centered, nowhere near this column. The inset still
              wins where it is the larger of the two. */}
          <div
            className={
              slim
                ? // One row below `md`, so the column's own padding is kept to
                  // `md` and up. Beside the status items the row sits low in
                  // their band, where the clock is, rather than at its middle,
                  // which reads as riding above it; and it has no padding of
                  // its own between the gear and the clock.
                  `touch-roomy flex h-full flex-col max-md:flex-row max-md:gap-2 md:px-4 md:pb-[max(calc(var(--safe-bottom)+1rem),2rem)] md:pt-8 ${
                    beside
                      ? "max-md:h-(--band-height) max-md:items-end max-md:pb-3 max-md:pl-6 max-md:pr-0 max-md:pt-0"
                      : "max-md:items-center max-md:px-6 max-md:py-3"
                  }`
                : "touch-roomy flex h-full flex-col px-4 pb-[max(calc(var(--safe-bottom)+1rem),1.75rem)] pt-7 md:pb-[max(calc(var(--safe-bottom)+1rem),2rem)] md:pt-8"
            }
          >
            <nav
              className={`grid grid-cols-1 gap-1 sm:grid-cols-3 md:grid-cols-1${
                slim ? " max-md:flex max-md:min-w-0 max-md:flex-1 max-md:gap-2" : ""
              }`}
            >
              <RailAction
                label="New"
                hint="Start a blank diagram"
                shortcutKey="n"
                primary
                disabled={unavailable}
                slim={slim}
                onClick={() => dispatch("new")}
                icon={ICONS.new}
              />
              <RailAction
                label="Open"
                hint="Open a saved diagram"
                shortcutKey="o"
                disabled={unavailable}
                slim={slim}
                onClick={() => dispatch("open")}
                icon={ICONS.open}
              />
              <RailAction
                label="Library"
                hint="Element types and saved groups"
                shortcutKey="l"
                disabled={unavailable}
                slim={slim}
                onClick={() => dispatch("library")}
                icon={ICONS.library}
              />
            </nav>

            {/* The tutorials, under a label as a group of their own: the rows
                above make something, these show how. Not in a phone's slim
                row: there the editor is the system's, and a tutorial walks
                the desktop and iPad toolbar. */}
            {!slim && TUTORIALS.length > 0 && (
              <div role="group" aria-labelledby="home-tutorials" className="mt-6">
                <p id="home-tutorials" className="rise-in label-section mb-1 px-3 text-chrome-400">
                  Tutorials
                </p>
                <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-1">
                  {TUTORIALS.map((tutorial) => (
                    <RailAction
                      key={tutorial.id}
                      label={tutorial.name}
                      hint={tutorial.description}
                      disabled={unavailable}
                      slim={slim}
                      onClick={() => startTutorial(tutorial)}
                      icon={ICONS.tour}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Last in the column and close to its bottom edge, with nothing
                drawn around it. The empty rail between here and the actions is
                the separation; a rule across it made a footer band out of a
                single quiet row. The negative margin spends part of the column's
                own bottom padding to sit lower than the rhythm would otherwise
                put it, and the transparent border pays for the one the action
                rows draw, which is what keeps this icon and label on the same
                two axes as the column above. Below `md` the rail is only as tall
                as its contents, so it simply follows the actions; in the slim
                row it closes the row as a square gear. */}
            <button
              onClick={() => dispatch("settings")}
              disabled={unavailable}
              aria-label="Settings"
              title={`Settings (${formatActionShortcut(",")})`}
              aria-keyshortcuts={ariaKeyShortcut(",")}
              className={
                slim
                  ? "rise-in flex items-center gap-3 rounded-md text-left text-chrome-400 transition-colors hover:bg-chrome-800 hover:text-chrome-100 max-md:h-11 max-md:w-11 max-md:shrink-0 max-md:justify-center max-md:px-0 md:-mb-4 md:mt-auto md:w-full md:px-3 md:py-2"
                  : "rise-in -mb-4 mt-8 flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-chrome-400 transition-colors hover:bg-chrome-800 hover:text-chrome-100 md:mt-auto"
              }
            >
              {/* Only as tall as the gear, but the full 32px wide the action rows
                  give their icon plates, which is what holds the column's icon
                  axis while keeping this row shorter than they are. */}
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">{ICONS.settings}</span>
              <span className={slim ? "text-sm max-md:hidden" : "text-sm"}>Settings</span>
            </button>
          </div>
        </aside>
      )}

      {!native.active && strip && (
        <HomeStrip
          strip={strip}
          disabled={unavailable}
          onNew={() => dispatch("new")}
          onOpen={() => dispatch("open")}
          onLibrary={() => dispatch("library")}
          onSettings={() => dispatch("settings")}
        />
      )}

      {!shelf.active && (
        <div className="min-h-0 flex-1">
          {/* The shelf takes the inset of each screen edge it meets. With the
              rail beside or above it that is the top, right, and bottom; with
              the rail gone, to the system's controls or into the side strip,
              the left edge is its own too; under the slim row the top is the
              row's and the left is not. */}
          <div
            data-testid="home-shelf"
            className={
              native.active || strip
                ? "safe-pt safe-pb safe-pr safe-pl h-full overflow-y-auto"
                : slim
                  ? "safe-pb safe-pr h-full overflow-y-auto max-md:safe-pl md:safe-pt"
                  : "safe-pt safe-pb safe-pr h-full overflow-y-auto"
            }
          >
            <div className="px-6 py-7 md:px-8 md:py-8">
              <RecoveredDiagrams entries={recoveries} onRestore={handleRestore} onDiscard={handleDiscardRecovery} />
              <h2 className="rise-in mb-4 title-display text-xl text-chrome-100">Recent</h2>

              {visibleRecents.length > 0 ? (
                <RecentFiles paths={visibleRecents} onOpen={handleOpenRecent} />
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
                  <p className="text-sm font-medium text-chrome-200">No recent diagrams</p>
                </div>
              )}

              {connectedClouds.map((provider) => (
                <CloudShelf key={provider} provider={provider} onOpen={handleOpenRecent} onDeleted={handleCloudDeleted} />
              ))}
            </div>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        aria-label="Open a diagram file"
        accept=".json"
        className="hidden"
        onChange={handleFileChange}
        data-testid="file-input"
      />
    </div>
  );
}
