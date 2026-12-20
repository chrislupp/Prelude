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

import { useMemo } from "react";
import { useTheme } from "../context/ThemeContext";
import { useDiagramStyle } from "../context/DiagramStyleContext";
import { diagramFileLabel } from "../utils/diagramFile";
import { renderDiagramPreview, previewDataUrl } from "../utils/diagramPreview";
import type { RecoveryEntry } from "../utils/recovery";

interface RecoveredDiagramsProps {
  entries: RecoveryEntry[];
  onRestore: (entry: RecoveryEntry) => void;
  onDiscard: (entry: RecoveryEntry) => void;
}

export function recoveryName(entry: RecoveryEntry): string {
  return entry.filePath ? diagramFileLabel(entry.filePath).name : entry.suggestedName ?? "Untitled diagram";
}

function savedAtLabel(savedAt: string): string {
  return new Date(savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Unsaved changes left behind when Prelude last closed without saving or
 * discarding them — a crash, a force quit, or iPadOS ending the app. Shown
 * above the recent files because it is the one thing on the screen that is
 * lost if it's ignored for long enough to be forgotten.
 */
export default function RecoveredDiagrams({ entries, onRestore, onDiscard }: RecoveredDiagramsProps) {
  const { theme, tokens } = useTheme();
  const { styleInput } = useDiagramStyle();

  const previews = useMemo(() => {
    const background = tokens.chrome[950];
    return Object.fromEntries(
      entries.map((entry) => [
        entry.id,
        renderDiagramPreview(JSON.stringify(entry.diagram), { style: styleInput, background, dark: theme === "dark" }),
      ]),
    );
  }, [entries, styleInput, theme, tokens]);

  if (entries.length === 0) return null;

  return (
    <section className="mb-8 max-w-[62rem]" data-testid="recovered-diagrams" aria-labelledby="recovered-heading">
      <p
        id="recovered-heading"
        className="rise-in mb-4 label-section text-warning-400"
      >
        Unsaved changes
      </p>
      <ul className="flex flex-col gap-3">
        {entries.map((entry) => {
          const name = recoveryName(entry);
          const preview = previews[entry.id];
          return (
            <li
              key={entry.id}
              className="rise-in flex items-center gap-4 rounded-xl border border-warning-500/40 bg-warning-500/5 p-3"
              data-testid="recovered-diagram"
            >
              <span
                className="flex h-16 w-20 shrink-0 items-center justify-center overflow-hidden rounded-md border border-chrome-800"
                style={{ background: tokens.chrome[950] }}
              >
                {preview && (
                  <img src={previewDataUrl(preview)} alt="" draggable={false} className="h-full w-full object-contain" />
                )}
              </span>
              <span className="flex min-w-0 flex-1 items-baseline gap-3">
                <span className="truncate text-sm font-medium text-chrome-100">{name}</span>
                <span className="truncate text-xs text-chrome-400">Last changed {savedAtLabel(entry.savedAt)}</span>
              </span>
              <span className="touch-roomy flex shrink-0 gap-2">
                <button
                  onClick={() => onDiscard(entry)}
                  title={`Throw away the unsaved changes to ${name}`}
                  className="rounded-md px-3 py-1.5 text-xs text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
                >
                  Discard
                </button>
                <button
                  onClick={() => onRestore(entry)}
                  title={`Open the unsaved changes to ${name} as a separate copy`}
                  className="rounded-md bg-accent-solid px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-solid-hover"
                >
                  Restore a copy
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
