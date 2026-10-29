// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import type { ReactElement } from "react";
import AppearancePanel from "../components/AppearancePanel";
import CloudPanel from "../components/CloudPanel";
import DiagramStylePanel from "../components/DiagramStylePanel";
import UpdatesPanel from "../components/UpdatesPanel";
import { cloudProviders, unconfiguredCloudProviders } from "../utils/desktop";
import { formatKey } from "../utils/shortcuts";

type SettingsSection = "appearance" | "diagram-style" | "cloud" | "updates";

/**
 * Appearance leads because it is the coarser choice and the one that moves
 * more of the screen: the app's own colors, then the diagram's, then the
 * housekeeping. Picking a diagram style against the wrong app theme means
 * picking it twice.
 */
const ALL_SECTIONS: { id: SettingsSection; label: string }[] = [
  { id: "appearance", label: "Appearance" },
  { id: "diagram-style", label: "Diagram Style" },
  { id: "cloud", label: "Cloud" },
  { id: "updates", label: "Updates" },
];

/** Cloud is listed wherever there is a cloud to manage, or one to explain the absence of. */
const visibleSections = () =>
  ALL_SECTIONS.filter((s) => s.id !== "cloud" || cloudProviders().length + unconfiguredCloudProviders().length > 0);

const PANELS: Record<SettingsSection, ReactElement> = {
  appearance: <AppearancePanel />,
  "diagram-style": <DiagramStylePanel />,
  cloud: <CloudPanel />,
  updates: <UpdatesPanel />,
};

/** Where the settings page was opened from, carried on the navigation itself. */
interface SettingsLocationState {
  from?: string;
}

/**
 * Settings as a screen rather than a dialog. Every panel here is something you
 * come to look at — a theme, a diagram style and the drawing it produces — and
 * a dialog spends most of its area on the page it is covering.
 *
 * There is no title bar across the top. The rail already holds the page's name
 * and the way out of it, and a band spanning the window would only repeat that
 * while taking the height the diagram-style preview is spending on being large
 * enough to decide from.
 *
 * The screen sits on the theme's surface step rather than its page step, so it
 * is one unbroken sheet — white under a light appearance — with the rail marked
 * off by a hairline instead of by a second shade. The page step stays where it
 * belongs: behind the fields, and behind the diagram in the style preview,
 * which has to be the color the editor's canvas is.
 *
 * The way out leads back where you came from. Settings is reachable from the
 * launch screen and from an open diagram, and sending the latter home would
 * make a look at the color controls cost an unsaved diagram.
 */
export default function Settings() {
  const navigate = useNavigate();
  const location = useLocation();
  const [section, setSection] = useState<SettingsSection>("appearance");

  const cameFromDiagram = (location.state as SettingsLocationState | null)?.from === "/diagram";
  const back = cameFromDiagram
    ? { path: "/diagram", label: "Back to Diagram" }
    : { path: "/", label: "Back to Home" };

  const leave = () => navigate(back.path);
  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Escape and the shortcut that opened this both close it, so the chord is
      // a toggle across the two screens rather than a one-way door.
      if (e.key === "Escape" || ((e.metaKey || e.ctrlKey) && e.key === ",")) {
        e.preventDefault();
        leaveRef.current();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div className="flex h-full w-full bg-chrome-900">
      {/* The safe-area helpers set the padding of the edge they name, so they
          have to be the only padding on it — a `px`/`py` beside them is
          silently dropped. The rail's own padding goes on the wrapper inside. */}
      <nav
        aria-label="Settings sections"
        className="safe-pt safe-pb safe-pl w-64 shrink-0 overflow-y-auto border-r border-chrome-700"
      >
        <div className="flex flex-col px-4 py-5">
          {/* The way out sits above the page's own name, the way a back control
              sits above the title of the thing it leaves. Nothing is drawn
              between them — the empty rail is the separation, as it is on the
              launch screen. Everything in the column starts on one axis: the
              arrow, the label, and each row's text. */}
          <button
            onClick={leave}
            title={`Leave settings for the ${cameFromDiagram ? "diagram" : "home screen"} (${formatKey("escape")})`}
            data-testid="settings-back-btn"
            className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm text-chrome-400 transition hover:bg-chrome-800 hover:text-chrome-100"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="h-4 w-4 shrink-0"
            >
              <path d="M19 12H5" />
              <path d="m12 19-7-7 7-7" />
            </svg>
            <span className="truncate">{back.label}</span>
          </button>

          <h1 className="mb-2.5 mt-8 px-3 font-mono text-[10px] uppercase tracking-[0.2em] text-chrome-400">
            Settings
          </h1>

          <div className="flex flex-col gap-1">
            {visibleSections().map((s) => (
              <button
                key={s.id}
                onClick={() => setSection(s.id)}
                data-testid={`settings-section-${s.id}`}
                aria-pressed={section === s.id}
                title={`Show the ${s.label.toLowerCase()} settings`}
                className={`rounded-md px-3 py-2.5 text-left text-sm transition ${
                  section === s.id
                    ? "bg-accent-500/10 font-medium text-accent-300"
                    : "text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
                }`}
              >
                {s.label}
                </button>
              ))}
          </div>
        </div>
      </nav>

      {/* Centred in the space the rail leaves, and capped at the width the
          style preview wants — so a wide window puts the panel in the middle of
          the room rather than banking it against the rail with the rest of the
          screen left empty. */}
      <div className="safe-pt safe-pb safe-pr min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-10 py-10">{PANELS[section]}</div>
      </div>
    </div>
  );
}
