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

import { create } from "d3";
import type { Selection } from "d3";
import { convert, validateInput, N2Data } from "mdo-n2";
import type { N2Input, N2StyleInput } from "mdo-n2";
import { applyDiagramStyle, getDiagramStyle, setDiagramStyle } from "./diagramStyle";
import { applyExtraFields } from "./diagramFile";
import { walkVisibleElements } from "./elementTree";

/**
 * A diagram past this size is not laid out for a thumbnail. The whole point of
 * a preview is to be cheaper than opening the file; a multi-megabyte diagram
 * would stall the home screen to draw something the size of a postage stamp.
 */
export const MAX_PREVIEW_BYTES = 2 * 1024 * 1024;

/** Breathing room around the diagram, in diagram units. */
const PREVIEW_PADDING = 24;

/**
 * Smallest canvas a preview is framed against, in diagram units, at the 4:3 the
 * tiles are cut to. Cropping tight to the content would scale every diagram to
 * the same size on screen, so a lone box would loom as large as a full model
 * and its label would dwarf everything around it. Framing against a floor
 * instead gives every diagram small enough to fit one shared scale, and only
 * larger ones are zoomed out — so the shelf reads as a set of drawings rather
 * than a set of unrelated crops.
 */
const MIN_EXTENT_WIDTH = 360;
const MIN_EXTENT_HEIGHT = 270;

export interface PreviewOptions {
  /** The active diagram style, so a thumbnail matches what opening it shows. */
  style?: N2StyleInput;
  /**
   * Container boundary styling, which lives in the `diagramStyle` module
   * singleton rather than in the mdo-n2 style. Passing it swaps the singleton
   * for the length of this one render, so a preview can show a style the app is
   * not currently wearing — a template card has to draw the template it offers,
   * not the one already applied.
   */
  container?: { groupStroke: string; groupDash: string };
  /** Canvas colour the diagram is drawn against — the live canvas uses chrome-950. */
  background: string;
  dark: boolean;
  /**
   * Smallest canvas the diagram is framed against, in diagram units. Defaults
   * to the thumbnail floor, which holds a shelf of tiles to one shared scale.
   * Pass zeroes to crop tight instead, which is what a lone preview wants:
   * there is nothing beside it to keep a scale with.
   */
  minExtent?: { width: number; height: number };
}

/**
 * Lays a diagram out off-screen and returns it as a standalone SVG document.
 *
 * The diagram is built the same way `N2Diagram` builds the live canvas — into a
 * `g#n2` with `applyDiagramStyle` on top — rather than through mdo-n2's
 * `exportSVG`, which emits stock output. A thumbnail that does not match the
 * canvas it stands for is worse than no thumbnail.
 *
 * Returns null when the content is not a diagram this app can draw.
 */
export function renderDiagramPreview(content: string, options: PreviewOptions): string | null {
  if (content.length > MAX_PREVIEW_BYTES) return null;

  let data: N2Data;
  try {
    const json = JSON.parse(content);
    if (!validateInput(json).valid) return null;
    data = convert(json as N2Input).data;
    applyExtraFields(data, json);
  } catch {
    return null;
  }

  if (data.disciplines.length === 0) return null;

  const restoreStyle = getDiagramStyle();
  if (options.container) {
    setDiagramStyle({ ...restoreStyle, container: { ...options.container } });
  }

  try {
    // Deliberately not export mode: that swaps in the fills meant for paper,
    // which is not what opening this file would show. `annotate` only adds the
    // `data-*` hooks the canvas hit-tests with, and nothing here is clickable.
    data.annotate = false;
    data.isDarkMode = options.dark;
    data.style = options.style;

    const svg = create("svg");
    // d3 types a detached root's datum as `undefined`; the styling helpers are
    // written against the live canvas, whose datum is `unknown`.
    const n2 = svg.append("g").attr("id", "n2") as unknown as Selection<
      SVGGElement,
      unknown,
      null,
      undefined
    >;
    data.createDiagram(PREVIEW_PADDING, PREVIEW_PADDING, n2);
    applyDiagramStyle(n2, data, options.dark);

    let maxX = 0;
    let maxY = 0;
    for (const { el } of walkVisibleElements(data.disciplines)) {
      maxX = Math.max(maxX, el.x + el.width);
      maxY = Math.max(maxY, el.y + el.height);
    }
    const contentWidth = maxX + PREVIEW_PADDING;
    const contentHeight = maxY + PREVIEW_PADDING;
    if (!(contentWidth > 0) || !(contentHeight > 0)) return null;

    // Grow the frame around the diagram rather than moving it, so a small
    // diagram sits in the middle of its tile instead of the top-left corner.
    const minWidth = options.minExtent?.width ?? MIN_EXTENT_WIDTH;
    const minHeight = options.minExtent?.height ?? MIN_EXTENT_HEIGHT;
    const width = Math.max(contentWidth, minWidth);
    const height = Math.max(contentHeight, minHeight);
    const x = (contentWidth - width) / 2;
    const y = (contentHeight - height) / 2;

    svg
      .attr("xmlns", "http://www.w3.org/2000/svg")
      .attr("viewBox", `${x} ${y} ${width} ${height}`)
      .attr("width", width)
      .attr("height", height);
    svg
      .insert("rect", ":first-child")
      .attr("x", x)
      .attr("y", y)
      .attr("width", width)
      .attr("height", height)
      .attr("fill", options.background);

    const node = svg.node();
    if (!node) return null;
    return new XMLSerializer().serializeToString(node);
  } catch {
    return null;
  } finally {
    setDiagramStyle(restoreStyle);
  }
}

/**
 * Wraps preview markup as a data URL. Thumbnails are shown through `<img>`
 * rather than injected into the page: the markup is derived from a file on
 * disk, and an image is an inert box for it — no scripts, no external loads,
 * no styles reaching the rest of the app. `img-src` already allows `data:`.
 */
export function previewDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
