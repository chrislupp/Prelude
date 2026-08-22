// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import type { ReactElement } from "react";
import AppearancePanel from "../components/AppearancePanel";
import DiagramStylePanel from "../components/DiagramStylePanel";
import UpdatesPanel from "../components/UpdatesPanel";

type SettingsSection = "appearance" | "diagram-style" | "updates";

/**
 * Appearance leads because it is the coarser choice and the one that moves
 * more of the screen: the app's own colors, then the diagram's, then the
 * housekeeping. Picking a diagram style against the wrong app theme means
 * picking it twice.
 */
const SECTIONS: { id: SettingsSection; label: string }[] = [
  { id: "appearance", label: "Appearance" },
  { id: "diagram-style", label: "Diagram Style" },
  { id: "updates", label: "Updates" },
];

const PANELS: Record<SettingsSection, ReactElement> = {
  appearance: <AppearancePanel />,
  "diagram-style": <DiagramStylePanel />,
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
      <nav
        aria-label="Settings sections"
        className="safe-pt safe-pb safe-pl flex w-60 shrink-0 flex-col overflow-y-auto border-r border-chrome-700 px-4 py-5"
      >
        {/* The way out sits above the page's own name, the way a back control
            sits above the title of the thing it leaves. */}
        <button
          onClick={leave}
          data-testid="settings-back-btn"
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-chrome-400 transition hover:bg-chrome-800 hover:text-chrome-100"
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

        <h1 className="mb-5 mt-6 px-2 text-lg font-semibold text-chrome-100">Settings</h1>

        <div className="flex flex-col gap-1">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              data-testid={`settings-section-${s.id}`}
              aria-pressed={section === s.id}
              className={`rounded-md px-2 py-1.5 text-left text-sm transition ${
                section === s.id
                  ? "bg-accent-500/15 font-medium text-accent-300"
                  : "text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </nav>

      {/* Left-aligned rather than centred in what is left over: the content
          reads as the column the rail opens onto, and the width it is capped
          at is the width the style preview wants. */}
      <div className="safe-pt safe-pb safe-pr min-h-0 flex-1 overflow-y-auto">
        <div className="max-w-5xl px-10 py-8">{PANELS[section]}</div>
      </div>
    </div>
  );
}
