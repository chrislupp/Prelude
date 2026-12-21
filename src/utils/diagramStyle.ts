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

import * as d3 from "d3";
import { N2Data, N2_DEFAULT_STYLE, isCollapsedContainer } from "mdo-n2";
import type { N2Style } from "mdo-n2";
import type { GroupTabAnchor, N2ElementWithTab } from "./diagramFile";
import type { DiagramGeometry } from "./diagramMorph";
import { appleEase } from "./diagramMorph";
import { CONTAINER_TYPES, walkElements, walkVisibleElements } from "./elementTree";
import { contrastRatio, parseColor } from "../theme/oklch";

type N2Selection = d3.Selection<SVGGElement, unknown, null, undefined>;
type Rect = { x: number; y: number; width: number; height: number };

/**
 * The single source of truth for how the N2 *diagram* looks — everything the
 * app layers on top of mdo-n2's element rendering. Swap this template (via
 * {@link setDiagramStyle}) and redraw to restyle the diagram everywhere it is
 * drawn: the editor canvas, the export preview, and the exported artifact.
 *
 * It governs the marks only, not the surface they sit on. The backdrop behind
 * the diagram is app chrome and comes from the active theme, like the toolbar
 * and the panels — see `ThemeContext`. Exports carry their own white
 * background, so the theme never reaches the artifact.
 */
export interface DiagramStyle {
  /** Group/partition boundary rects. */
  container: {
    groupStroke: string;
    groupDash: string;
  };
  /** The italic name label that rides a container boundary. */
  nameTab: {
    fontFamily: string;
    fontSize: number;
    inset: number; // clears the boundary's rounded corner
    gap: number; // space between label and boundary line
    hitPad: number; // invisible padding around the label for dragging
  };
  /**
   * Recolor rules for the dark canvas: mdo-n2's element colors are tuned for a
   * white sheet, so on the dark canvas each is lifted to a legible tint.
   *
   * The aim is the paper's hierarchy in the dark, not an inversion of it. On
   * the sheet the process lines lead, the data bands recede to a pale grey, a
   * coupling point is a paper-white hole ringed in ink, and each label wears
   * its type's color. Each value here is that relationship restated for a
   * dark ground.
   */
  dark: {
    /** White-sheet type color → its dark-canvas tint, used for border and label alike. */
    typeTints: Record<string, string>;
    process: string;
    connectionDefault: string;
    /** The data band: just off the canvas, as the light band is just off the sheet. */
    connection: string;
    /** A coupling point: a hole in the band the canvas color, ringed in light ink. */
    coupling: { fill: string; stroke: string };
  };
}

export const DEFAULT_DIAGRAM_STYLE: DiagramStyle = {
  container: {
    groupStroke: "#a9c7e8",
    groupDash: "10 10",
  },
  nameTab: {
    fontFamily: "Arial",
    fontSize: 12,
    inset: 24, // clears the boundary's rounded corner and the "+" that sits on it
    gap: 4,
    hitPad: 6,
  },
  dark: {
    typeTints: {
      // Explicit is the common case, so it is the quiet one: navy on the sheet,
      // near-neutral here. Implicit keeps the blue — the two used to land 1.18:1
      // apart, which on a dark plate read as one type.
      "#00274c": "#c5cfdc", // explicit / group (navy)
      "#2f65a7": "#6fa8f0", // implicit (blue)
      "#702082": "#d7a6e6", // driver (purple)
      "#575294": "#aba6e0", // solver (periwinkle)
      "#9a3324": "#e6a092", // datablock (rust)
      "#00b2a9": "#5fd6ce", // partition (teal)
    },
    process: "#eef1f5",
    connectionDefault: "#d1d3d4",
    // 1.74:1 on the canvas, as the sheet's band is 1.5:1 on white. The process
    // lines it carries then sit at 9.8:1 against it — before, a mid-grey band
    // at 5:1 out-shouted them at 3.4:1.
    connection: "#353c47",
    coupling: { fill: "#11151d", stroke: "#c2cad4" },
  },
};

/**
 * The surface a group's name label is judged against: the export sheet in
 * light mode, and in dark mode the lightest canvas any palette draws on.
 */
const LABEL_GROUND = { light: "#ffffff", dark: "#2a2e36" };
const LABEL_CONTRAST_FLOOR = 4.5;

/**
 * A group's name label follows its boundary's color, but a boundary is a
 * dashed hairline and can afford to be pale — the stock #a9c7e8 is 1.75:1 on
 * the sheet — while the label is 12px italic text that ends up in printed
 * figures. So the label keeps the boundary's hue and moves only in lightness,
 * away from the ground, until it reads. Returned as hex, since this color is
 * written into exported SVG.
 */
export function legibleGroupLabel(stroke: string, dark: boolean): string {
  const start = d3.hcl(stroke);
  if (isNaN(start.l)) return stroke;
  const ground = parseColor(dark ? LABEL_GROUND.dark : LABEL_GROUND.light);
  const reads = (hex: string) => contrastRatio(parseColor(hex), ground) >= LABEL_CONTRAST_FLOOR;
  const original = d3.rgb(stroke).formatHex();
  if (reads(original)) return original;
  const color = d3.hcl(start.h, start.c, start.l);
  for (let i = 0; i < 100 && !reads(color.formatHex()); i++) color.l += dark ? 1 : -1;
  return color.formatHex();
}

let active: DiagramStyle = DEFAULT_DIAGRAM_STYLE;

/**
 * The active theme's dark gray ramp, which the dark canvas's neutral marks
 * are drawn from: element plates, data bands, coupling points, and process
 * lines. Without it they stayed Prelude's blue-gray under every theme, so a
 * forest or rust theme showed blue-gray plates on a green or brown canvas.
 */
export interface DarkCanvasChrome {
  /** Element plates, a step above the canvas. */
  plate: string;
  /** Data bands, just off the canvas. */
  band: string;
  /** A coupling point's hole, the color of the panel. */
  couplingFill: string;
  /** A coupling point's ring. */
  couplingStroke: string;
  /** Process lines, the strongest ink. */
  process: string;
}

let darkChrome: DarkCanvasChrome | null = null;

/** Sets the ramp the dark canvas draws its neutral marks from; null restores the defaults. */
export function setDarkCanvasChrome(chrome: DarkCanvasChrome | null): void {
  darkChrome = chrome;
}

/** The active diagram style template. */
export function getDiagramStyle(): DiagramStyle {
  return active;
}

/** Swap the active diagram style template; redraw the diagram to apply it. */
export function setDiagramStyle(style: DiagramStyle): void {
  active = style;
}

function normalizeColor(c: string | null | undefined): string | null {
  if (!c) return null;
  const m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return "#" + [1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, "0")).join("");
  return c.toLowerCase();
}

// ── Dark-canvas recolor ────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * The legible dark-canvas tint for a white-sheet color: hand-tuned tints for
 * the stock palette, an HSL lift for custom colors, and colors that are
 * already light pass through unchanged.
 */
export function tintForDarkCanvas(color: string): string {
  const normalized = normalizeColor(color) ?? color;
  const handTuned = active.dark.typeTints[normalized];
  if (handTuned) return handTuned;
  const rgb = hexToRgb(normalized);
  if (!rgb) return color;
  const { h, s, l } = d3.hsl(d3.rgb(...rgb));
  if (l >= 0.6) return color;
  return d3.hsl(isNaN(h) ? 0 : h, Math.min(isNaN(s) ? 0 : s, 0.55), 0.75).formatHex();
}

/** Dark tints keyed by each of the active style's element colors. */
function buildDarkTints(resolved: N2Style): Record<string, string> {
  const tints: Record<string, string> = {};
  const add = (color: string) => {
    const key = normalizeColor(color);
    if (key && !(key in tints)) tints[key] = tintForDarkCanvas(color);
  };
  for (const { strokeColor } of Object.values(resolved.elements)) add(strokeColor);
  add(active.container.groupStroke);
  return tints;
}

function themeConnectionLinesForDark(n2: N2Selection, resolved: N2Style) {
  const { connectionDefault } = active.dark;
  const connection = darkChrome?.band ?? active.dark.connection;
  // Only the stock light-gray band is glaring on the dark canvas; a custom
  // connection color is the user's deliberate choice, so it stands.
  if (normalizeColor(resolved.connection.lineColor) !== connectionDefault) return;
  n2.select("#connections").selectAll<SVGElement, unknown>("polyline, path, line").each(function () {
    const el = d3.select(this);
    if (normalizeColor(el.attr("stroke")) === connectionDefault) el.attr("stroke", connection);
  });
}

function themeProcessLinesForDark(n2: N2Selection, resolved: N2Style) {
  const stockProcess = normalizeColor(resolved.process.lineColor) === normalizeColor(N2_DEFAULT_STYLE.process.lineColor);
  const process = stockProcess ? darkChrome?.process ?? active.dark.process : tintForDarkCanvas(resolved.process.lineColor);
  const recolorStroke = (node: SVGElement & { style: CSSStyleDeclaration }) => {
    const el = d3.select(node);
    if (node.style.stroke && node.style.stroke !== "none") node.style.stroke = process;
    if (el.attr("stroke") && el.attr("stroke") !== "none") el.attr("stroke", process);
  };
  const recolorFill = (node: SVGElement & { style: CSSStyleDeclaration }) => {
    const el = d3.select(node);
    if (node.style.fill && node.style.fill !== "none") node.style.fill = process;
    if (el.attr("fill") && el.attr("fill") !== "none") el.attr("fill", process);
  };
  n2.select("#processes").selectAll<SVGElement, unknown>("path, line, polyline").each(function () {
    recolorStroke(this as SVGElement & { style: CSSStyleDeclaration });
  });
  // The arrowhead marker is a filled path in <defs>, outside #processes
  n2.select("defs").select("#process-arrow").selectAll<SVGElement, unknown>("path").each(function () {
    recolorFill(this as SVGElement & { style: CSSStyleDeclaration });
  });
}

function lightenElementColors(n2: N2Selection, typeTints: Record<string, string>) {
  n2.selectAll<SVGTextElement, unknown>("text").each(function () {
    if (this.closest("#processes")) return;
    const current = normalizeColor(this.style.fill || d3.select(this).attr("fill"));
    // Only recolor the dark, white-background type colors; leave anything
    // already light (e.g. connection variable labels) untouched. A label takes
    // its type's tint, as it takes the type's color on the sheet.
    const tint = current ? typeTints[current] : undefined;
    if (tint) d3.select(this).style("fill", tint).attr("fill", tint);
  });
  n2.selectAll<SVGGraphicsElement, unknown>("rect, path, line, polyline, polygon, ellipse, circle").each(function () {
    if (this.closest("#processes")) return;
    const el = d3.select(this);
    const stroke = this.style.stroke || el.attr("stroke");
    const tint = typeTints[normalizeColor(stroke) ?? ""];
    if (tint) {
      if (this.style.stroke) this.style.stroke = tint;
      else el.attr("stroke", tint);
    }
  });
}

function themeCouplingPointsForDark(n2: N2Selection, resolved: N2Style) {
  const stock = N2_DEFAULT_STYLE.couplingPoint;
  const fill = darkChrome?.couplingFill ?? active.dark.coupling.fill;
  const stroke = darkChrome?.couplingStroke ?? active.dark.coupling.stroke;
  // As with the bands, a coupling color the user chose stands.
  const stockFill = normalizeColor(resolved.couplingPoint.fill) === normalizeColor(stock.fill);
  const stockStroke = normalizeColor(resolved.couplingPoint.stroke) === normalizeColor(stock.stroke);
  n2.select("#coupling").selectAll<SVGCircleElement, unknown>("circle").each(function () {
    const el = d3.select(this);
    if (stockFill) el.attr("fill", fill);
    if (stockStroke) el.attr("stroke", stroke);
  });
}

function themePlatesForDark(n2: N2Selection, resolved: N2Style) {
  const plate = darkChrome?.plate;
  // Only the stock plate follows the theme; a plate color the user chose stands.
  if (!plate || normalizeColor(resolved.fill.darkMode) !== normalizeColor(N2_DEFAULT_STYLE.fill.darkMode)) return;
  const stock = normalizeColor(N2_DEFAULT_STYLE.fill.darkMode);
  n2.selectAll<SVGRectElement, unknown>("g.element-group > rect").each(function () {
    if (normalizeColor(this.style.fill) === stock) this.style.fill = plate;
  });
}

/** Lift the active style's white-sheet element colors to legible tints on the dark canvas. */
export function recolorForDarkCanvas(n2: N2Selection, data: N2Data) {
  const resolved = data.getResolvedStyle();
  themePlatesForDark(n2, resolved);
  themeProcessLinesForDark(n2, resolved);
  themeConnectionLinesForDark(n2, resolved);
  themeCouplingPointsForDark(n2, resolved);
  lightenElementColors(n2, buildDarkTints(resolved));
}

// ── Corner radius ──────────────────────────────────────────────────────────

/**
 * Apply the style's corner radius to every box the layout did not shape itself.
 *
 * mdo-n2 fixes `element.radius` in the N2Element constructor, from the
 * library's own default style rather than from the diagram's. Width and height
 * are recomputed during layout against the real style; the radius never is. So
 * `dimensions.cornerRadius` reaches nothing on its own, and every rect is drawn
 * at the stock 10 whatever the style says.
 *
 * Drivers and solvers are left alone: layout overwrites their radius with half
 * their height to make the pill that identifies them, and that is deliberate.
 */
export function applyCornerRadius(n2: N2Selection, data: N2Data) {
  const { cornerRadius } = data.getResolvedStyle().dimensions;
  const pills = new Set(
    walkElements(data.disciplines)
      .filter(({ el }) => el.type === "driver" || el.type === "solver")
      .map(({ el }) => el.id),
  );
  n2.selectAll<SVGRectElement, unknown>("g.element-group > rect[id]").each(function () {
    if (pills.has(this.id)) return;
    d3.select(this).attr("rx", cornerRadius).attr("ry", cornerRadius);
  });
}

// ── Container boundaries ───────────────────────────────────────────────────

/** Make group boundaries visually distinct from the elements they contain. */
export function styleContainerBoundaries(n2: N2Selection, data: N2Data) {
  const { groupStroke, groupDash } = active.container;
  const groupIds = new Set(
    walkElements(data.disciplines)
      .filter(({ el }) => el.type === "group")
      .map(({ el }) => el.id),
  );
  n2.selectAll<SVGRectElement, unknown>("g.element-group > rect[id]").each(function () {
    if (groupIds.has(this.id)) {
      d3.select(this).style("stroke", groupStroke).style("stroke-dasharray", groupDash);
    }
  });
}

// ── Container name tabs ────────────────────────────────────────────────────

/**
 * Where a container name label docks for each boundary slot: a local frame
 * whose origin is the label's left end and whose +x is the reading direction.
 * `dir` is which side of the line the label sits on (-1 above, +1 below).
 */
function groupTabPlacement(rect: Rect, anchor: GroupTabAnchor, labelWidth: number): { transform: string; dir: 1 | -1 } {
  const inset = active.nameTab.inset;
  const { x, y, width: w, height: h } = rect;
  switch (anchor) {
    case "top-left":
      return { transform: `translate(${x + inset}, ${y})`, dir: -1 };
    case "top-right":
      return { transform: `translate(${x + w - inset - labelWidth}, ${y})`, dir: -1 };
    case "bottom-left":
      return { transform: `translate(${x + inset}, ${y + h})`, dir: 1 };
    case "bottom-right":
      return { transform: `translate(${x + w - inset - labelWidth}, ${y + h})`, dir: 1 };
    // Side labels rotate with the boundary, reading along the edge
    case "left":
      return { transform: `translate(${x}, ${y + h / 2 + labelWidth / 2}) rotate(-90)`, dir: -1 };
    case "right":
      return { transform: `translate(${x + w}, ${y + h / 2 - labelWidth / 2}) rotate(90)`, dir: -1 };
  }
}

/** The slot whose dock point is closest to a dragged pointer. */
export function nearestTabSlot(rect: Rect, px: number, py: number): GroupTabAnchor {
  const { x, y, width: w, height: h } = rect;
  const docks: [GroupTabAnchor, number, number][] = [
    ["top-left", x + w * 0.25, y],
    ["top-right", x + w * 0.75, y],
    ["bottom-left", x + w * 0.25, y + h],
    ["bottom-right", x + w * 0.75, y + h],
    ["left", x, y + h / 2],
    ["right", x + w, y + h / 2],
  ];
  let best: GroupTabAnchor = docks[0][0];
  let bestDist = Infinity;
  for (const [slot, dx, dy] of docks) {
    const dist = (dx - px) ** 2 + (dy - py) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      best = slot;
    }
  }
  return best;
}

/** The final rendered stroke of a boundary rect, so a label matches its line. */
export function boundaryStroke(n2: N2Selection, id: string): string {
  const rect = n2.select<SVGRectElement>(`g.element-group > rect#${CSS.escape(id)}`).node();
  return rect?.style.stroke || active.container.groupStroke;
}

/** Nearest ancestor of `id` with a box in `elements` — where ghosts shrink to. */
function nearestVisibleAncestor(id: string, parents: Map<string, string | null>, elements: Map<string, Rect>) {
  let p = parents.get(id) ?? null;
  while (p) {
    const rect = elements.get(p);
    if (rect) return rect;
    p = parents.get(p) ?? null;
  }
  return null;
}

/**
 * Appends one container name label docked to the given boundary slot: an italic
 * caption in the boundary's hue (see `legibleGroupLabel`), sitting just outside
 * the edge. The outer
 * group is what morph transitions translate; the inner group carries the slot
 * placement, and a transparent padded rect gives it a comfortable drag target.
 */
export function appendGroupTab(
  n2: N2Selection,
  cls: string,
  id: string,
  name: string,
  rect: Rect,
  anchor: GroupTabAnchor,
  color: string,
) {
  const { fontFamily, fontSize, inset, gap, hitPad } = active.nameTab;
  const g = n2.append("g").attr("class", cls).attr("data-group-id", id).attr("data-anchor", anchor).attr("pointer-events", "none");
  const inner = g.append("g");
  const label = inner
    .append("text")
    .attr("text-anchor", "start")
    .style("font-family", fontFamily)
    .style("font-size", `${fontSize}px`)
    .style("font-style", "italic")
    .style("fill", color)
    .text(name);

  // Fit the label to its edge, truncating on short ones (measurement is
  // unavailable in jsdom, where the character estimate keeps sizes stable)
  const node = label.node();
  const measure = () =>
    node && typeof node.getComputedTextLength === "function"
      ? node.getComputedTextLength()
      : label.text().length * fontSize * 0.55;
  const sideways = anchor === "left" || anchor === "right";
  const edgeLength = sideways ? rect.height : rect.width;
  const maxWidth = Math.max(40, edgeLength - inset * 2);
  let textWidth = measure();
  let short = name;
  while (short.length > 1 && textWidth > maxWidth) {
    short = short.slice(0, -1);
    label.text(`${short}…`);
    textWidth = measure();
  }

  const { transform, dir } = groupTabPlacement(rect, anchor, textWidth);
  inner.attr("transform", transform);
  // dir -1: label above the line (baseline just above it); dir +1: below it
  label.attr("x", 0).attr("y", dir < 0 ? -gap : gap).attr("dominant-baseline", dir < 0 ? "auto" : "hanging");

  const hitTop = dir < 0 ? -(gap + fontSize + hitPad) : -hitPad;
  inner
    .insert("rect", "text")
    .attr("x", -hitPad)
    .attr("y", hitTop)
    .attr("width", textWidth + hitPad * 2)
    .attr("height", gap + fontSize + hitPad * 2)
    .style("fill", "transparent");
  return g;
}

export interface GroupTabMorph {
  prev: DiagramGeometry;
  next: DiagramGeometry;
  duration: number;
}

/**
 * Name tabs on expanded container boundaries. A collapsed container carries its
 * name in the cell itself, so its tab ceases to exist. Across a layout morph:
 * surviving tabs glide with their boundary, fresh tabs fade in behind the
 * layout motion, and vanished tabs shrink toward the collapsed cell as fading
 * ghosts — mirroring morphDiagram's choreography.
 */
export function drawContainerTabs(n2: N2Selection, data: N2Data, morph?: GroupTabMorph) {
  n2.selectAll(".group-name-tab").remove();

  const visible = walkVisibleElements(data.disciplines).filter(
    ({ el }) => CONTAINER_TYPES.has(el.type) && !isCollapsedContainer(el),
  );

  for (const { el } of visible) {
    const anchor = (el as N2ElementWithTab).tabAnchor ?? "top-left";
    const color = legibleGroupLabel(boundaryStroke(n2, el.id), data.isDarkMode ?? false);
    const tab = appendGroupTab(n2, "group-name-tab", el.id, el.name, el, anchor, color);
    if (!morph) continue;
    const prevRect = morph.prev.elements.get(el.id);
    const hadTab = prevRect && !morph.prev.visuals.get(el.id)?.label;
    if (hadTab) {
      // Boundary moved: keep the tab glued to it through the morph
      const dx = prevRect.x - el.x;
      const dy = prevRect.y - el.y;
      if (dx || dy) {
        tab.attr("transform", `translate(${dx}, ${dy})`);
        tab.transition().duration(morph.duration).ease(appleEase).attr("transform", "translate(0, 0)");
      }
    } else {
      // Newly expanded or newly revealed: fade in behind the layout motion
      tab.style("opacity", 0);
      tab
        .transition()
        .delay(morph.duration * 0.3)
        .duration(morph.duration * 0.55)
        .ease(appleEase)
        .style("opacity", 1);
    }
  }

  if (!morph) return;

  // Ghost tabs for containers that just lost theirs (collapsed or hidden away)
  const live = new Set(visible.map(({ el }) => el.id));
  const groupInfo = new Map(
    walkElements(data.disciplines)
      .filter(({ el }) => CONTAINER_TYPES.has(el.type))
      .map(({ el }) => [el.id, { name: el.name, anchor: (el as N2ElementWithTab).tabAnchor ?? "top-left" }] as const),
  );
  for (const [id, prevRect] of morph.prev.elements) {
    const info = groupInfo.get(id);
    if (info === undefined || live.has(id)) continue;
    const prevVisual = morph.prev.visuals.get(id);
    if (prevVisual?.label) continue; // was collapsed: had no tab
    const ghostColor = legibleGroupLabel(prevVisual?.stroke ?? active.container.groupStroke, data.isDarkMode ?? false);
    const ghost = appendGroupTab(n2, "group-tab-ghost", id, info.name, prevRect, info.anchor, ghostColor);
    const target = morph.next.elements.get(id) ?? nearestVisibleAncestor(id, morph.prev.parents, morph.next.elements);
    ghost
      .transition()
      .duration(morph.duration * 0.6)
      .ease(appleEase)
      .attr("transform", target ? `translate(${target.x - prevRect.x}, ${target.y - prevRect.y})` : "translate(0, 0)")
      .style("opacity", 0)
      .remove();
  }
}

/**
 * Re-apply the full app-level diagram styling after a render: container
 * boundaries, dark-canvas recolor, and name tabs. Use for the non-morph render
 * paths (initial draw, export exit, font relayout) so styling never reverts to
 * mdo-n2's stock output.
 */
export function applyDiagramStyle(n2: N2Selection, data: N2Data, dark: boolean) {
  applyCornerRadius(n2, data);
  styleContainerBoundaries(n2, data);
  if (dark) recolorForDarkCanvas(n2, data);
  drawContainerTabs(n2, data);
}
