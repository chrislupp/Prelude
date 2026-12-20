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

import { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { useDiagramStyle } from "../context/DiagramStyleContext";
import { diagramFileLabel, peekDiagramFile } from "../utils/diagramFile";
import { renderDiagramPreview, previewDataUrl } from "../utils/diagramPreview";
import { spyMatrixFromContent } from "../utils/spyMatrix";
import type { SpyMatrix } from "../utils/spyMatrix";
import SpyGlyph from "./SpyGlyph";

/**
 * Where a preview stands. `missing` and `empty` are kept apart because they
 * mean different things to the person looking at the tile: one file is gone,
 * the other is there but holds something this app cannot draw.
 */
type PreviewState =
  | { status: "loading" }
  | { status: "ready"; svg: string }
  | { status: "empty" }
  | { status: "missing" };

/**
 * Tail end of a directory path. The leading segments of an absolute path are
 * the least distinguishing part of it, and a tile is too narrow to hold them —
 * the last two folders are what tells two same-named diagrams apart. The full
 * path stays on the tile's tooltip for anyone with a pointer.
 */
export function shortLocation(location: string): string {
  const separator = location.includes("\\") ? "\\" : "/";
  const parts = location.split(separator).filter(Boolean);
  if (parts.length === 0) return "";
  return parts.length > 2 ? ["…", ...parts.slice(-2)].join(separator) : location;
}

interface RecentFilesProps {
  paths: string[];
  onOpen: (path: string) => void;
  /**
   * Offered where the tiles can be deleted, not only forgotten: the cloud
   * shelves. Recent leaves it out, since dropping a file from the list there
   * is not deleting it.
   */
  onDelete?: (path: string) => void;
  /** Names what deleting does to the tile with this name, for its tooltip. */
  deleteTitle?: (name: string) => string;
  /** The tile being deleted, drawn as busy until it is gone. */
  deleting?: string | null;
}

/**
 * The recent diagrams shelf: one tile per entry, each showing the diagram it
 * would open rather than only its name.
 *
 * Previews are strictly best-effort and never touch the stored list. A file
 * that has gone missing keeps its tile until it is tapped, which is when it is
 * dropped — removing tiles while the list animates in would move the target out
 * from under a finger already on its way down.
 */
export default function RecentFiles({ paths, onOpen, onDelete, deleteTitle, deleting }: RecentFilesProps) {
  const { theme, tokens } = useTheme();
  const { styleInput } = useDiagramStyle();
  const [contents, setContents] = useState<Record<string, string | null>>({});
  const contentsRef = useRef(contents);
  contentsRef.current = contents;

  // Read one at a time. Six files is a trivial amount of I/O, but each preview
  // costs a full diagram layout, and doing them in lockstep would hold the main
  // thread for the whole batch instead of letting tiles appear as they finish.
  // Keyed on the list rather than its identity so dropping one stale entry does
  // not re-read the five that are still there.
  const key = paths.join("\n");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const path of paths) {
        if (path in contentsRef.current) continue;
        let content: string | null = null;
        try {
          content = (await peekDiagramFile(path))?.content ?? null;
        } catch {
          content = null;
        }
        if (cancelled) return;
        setContents((current) => ({ ...current, [path]: content }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const previews = useMemo(() => {
    const background = tokens.chrome[950];
    const out: Record<string, PreviewState> = {};
    for (const path of paths) {
      const content = contents[path];
      if (content === undefined) {
        out[path] = { status: "loading" };
        continue;
      }
      if (content === null) {
        out[path] = { status: "missing" };
        continue;
      }
      const svg = renderDiagramPreview(content, {
        style: styleInput,
        background,
        dark: theme === "dark",
      });
      out[path] = svg ? { status: "ready", svg } : { status: "empty" };
    }
    return out;
  }, [paths, contents, styleInput, theme, tokens]);

  // The coupling matrix depends on the file alone, not on the theme or the
  // diagram style, so it is worked out apart from the previews.
  const matrices = useMemo(() => {
    const out: Record<string, SpyMatrix | null> = {};
    for (const path of paths) {
      const content = contents[path];
      out[path] = content ? spyMatrixFromContent(content) : null;
    }
    return out;
  }, [paths, contents]);

  if (paths.length === 0) return null;

  return (
    // Capped rather than full-bleed: past three columns a tile either stretches
    // into a banner or shrinks below the size at which its preview says
    // anything. The room left over is the field the shelf sits on, and it is
    // meant to show. The page above owns the heading and the spacing.
    <div className="max-w-[62rem]" data-testid="recent-files">
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {paths.map((path) => {
          const { name, location } = diagramFileLabel(path);
          const preview = previews[path] ?? { status: "loading" as const };
          const matrix = matrices[path];
          const feedback = matrix ? matrix.cells.filter(([row, col]) => row > col).length : 0;
          const couplingCount = feedback ? `${feedback} feedback ${feedback === 1 ? "coupling" : "couplings"}` : "";
          return (
            <li
              key={path}
              className={`rise-in group/tile relative ${deleting === path ? "pointer-events-none opacity-50" : ""}`}
            >
              {/* The preview is filled with the page's own background, so the
                  outline is the only thing that says where the tile ends. It
                  sits a step clear of the page rather than a step off it —
                  `chrome-800` is near enough to the page in both appearances
                  that the tile dissolves into it. */}
              <button
                onClick={() => onOpen(path)}
                title={[name, location, couplingCount].filter(Boolean).join("\n")}
                className="group flex w-full flex-col overflow-hidden rounded-xl border border-chrome-700 bg-chrome-900 text-left transition-colors hover:border-accent-500 active:border-accent-500"
              >
                <span
                  className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-chrome-800 group-hover:border-accent-500/30"
                  style={{ background: tokens.chrome[950] }}
                >
                  {preview.status === "ready" ? (
                    <img
                      src={previewDataUrl(preview.svg)}
                      alt=""
                      draggable={false}
                      className="h-full w-full object-contain"
                    />
                  ) : preview.status === "loading" ? (
                    <span className="h-full w-full animate-pulse bg-chrome-800/40" data-testid="preview-loading" />
                  ) : (
                    <span
                      className="flex flex-col items-center gap-1.5 text-chrome-600"
                      data-testid={preview.status === "missing" ? "preview-missing" : "preview-empty"}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.25}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className="h-7 w-7"
                      >
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <path d="M3 9h18M9 9v12" />
                        {preview.status === "missing" && <path d="m4 20 16-16" />}
                      </svg>
                      <span className="label-badge">
                        {preview.status === "missing" ? "Missing" : "No preview"}
                      </span>
                    </span>
                  )}
                </span>
                {/* The model's coupling matrix beside its name: the structure
                    is recognisable before the filename is read, and the same
                    glyph names the model in the editor. */}
                <span className="flex w-full min-w-0 items-center gap-3 px-3.5 py-3">
                  {matrix && <SpyGlyph matrix={matrix} size={30} />}
                  <span className="truncate text-sm font-semibold text-chrome-100">{name}</span>
                  {location && <span className="ml-auto max-w-[45%] truncate font-mono text-[11px] text-chrome-400">{shortLocation(location)}</span>}
                  {matrix && <span className="sr-only" data-testid="recent-feedback">{couplingCount}</span>}
                </span>
              </button>
              {onDelete && (
                // A sibling of the tile, not inside it: a button cannot hold
                // another. Revealed by hovering the tile; a finger has no hover,
                // so under one it stays in view.
                <button
                  onClick={() => onDelete(path)}
                  title={deleteTitle ? deleteTitle(name) : `Delete “${name}”`}
                  aria-label={`Delete ${name}`}
                  className="touch-roomy absolute right-2 top-2 flex items-center justify-center rounded-md border border-chrome-700 bg-chrome-900 p-1.5 text-chrome-300 opacity-0 transition hover:border-error-500/60 hover:text-error-400 focus-visible:opacity-100 group-hover/tile:opacity-100 [@media(hover:none)]:opacity-100"
                  data-testid="recent-delete"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="h-4 w-4"
                  >
                    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                  </svg>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
