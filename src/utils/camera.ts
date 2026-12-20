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

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A zoom transform as plain numbers: scale `k`, then translate by (x, y). */
export interface CameraTransform {
  k: number;
  x: number;
  y: number;
}

/** d3.zoom's scale extent on the diagram canvas. */
export const MIN_SCALE = 0.3;
export const MAX_SCALE = 5;

export interface FitOptions {
  /** Width covered on the left by chrome — the toolbar, and a panel beside it. */
  insetLeft?: number;
  /** Width covered on the right: the toolbar where it stands in a strip on that edge. */
  insetRight?: number;
  /** Height covered across the top: a bar standing there. */
  insetTop?: number;
  /** Height covered across the foot: the zoom bar, or a panel standing there. */
  insetBottom?: number;
  /** Clear space kept on every side of the box. */
  padding?: number;
  /**
   * Never zoom in past this. Revealing something passes the current zoom, so a
   * target that already fits keeps the zoom it is being looked at with and only
   * one that doesn't makes the camera pull back.
   */
  maxScale?: number;
}

/** The camera that centers `box` in the part of the viewport right of the inset. */
export function fitTransform(box: Box, viewport: { width: number; height: number }, options: FitOptions = {}): CameraTransform {
  const { insetLeft = 0, insetRight = 0, insetTop = 0, insetBottom = 0, padding = 40, maxScale = MAX_SCALE } = options;
  const availableWidth = Math.max(1, viewport.width - insetLeft - insetRight - padding * 2);
  const availableHeight = Math.max(1, viewport.height - insetTop - insetBottom - padding * 2);
  const fit = Math.min(availableWidth / Math.max(box.width, 1), availableHeight / Math.max(box.height, 1));
  const k = Math.min(Math.max(Math.min(fit, maxScale), MIN_SCALE), MAX_SCALE);
  const offsetX = insetLeft + padding + (availableWidth - box.width * k) / 2;
  const offsetY = insetTop + padding + (availableHeight - box.height * k) / 2;
  return { k, x: offsetX - box.x * k, y: offsetY - box.y * k };
}

export interface AnchorOptions extends FitOptions {
  /** Never zoom out past this to fit: a diagram that needs more is panned instead. */
  minScale?: number;
}

/**
 * The camera a phone opens with: the box's top-left corner at the top-left of
 * the viewport's uncovered part, `padding` in. At 100% where the whole box fits;
 * otherwise zoomed out just enough to fit, but never past `minScale`, below
 * which the labels stop being readable, so a larger box runs on past the edge.
 */
export function anchoredTransform(box: Box, viewport: { width: number; height: number }, options: AnchorOptions = {}): CameraTransform {
  const { insetLeft = 0, insetRight = 0, insetTop = 0, insetBottom = 0, padding = 24, maxScale = 1, minScale = 0.7 } = options;
  const availableWidth = Math.max(1, viewport.width - insetLeft - insetRight - padding * 2);
  const availableHeight = Math.max(1, viewport.height - insetTop - insetBottom - padding * 2);
  const fit = Math.min(availableWidth / Math.max(box.width, 1), availableHeight / Math.max(box.height, 1));
  const k = Math.min(maxScale, Math.max(minScale, fit));
  return { k, x: insetLeft + padding - box.x * k, y: insetTop + padding - box.y * k };
}

/**
 * The least pan that brings `box` into the viewport's uncovered part, at the
 * zoom it is being looked at with, or null where it is already in view. A box
 * too big for that part at this zoom is fitted instead, never zooming in.
 */
export function panIntoView(box: Box, camera: CameraTransform, viewport: { width: number; height: number }, options: FitOptions = {}): CameraTransform | null {
  const { insetLeft = 0, insetRight = 0, insetTop = 0, insetBottom = 0, padding = 40 } = options;
  const { k } = camera;
  const left = insetLeft + padding;
  const right = viewport.width - insetRight - padding;
  const top = insetTop + padding;
  const bottom = viewport.height - insetBottom - padding;
  if (box.width * k > right - left || box.height * k > bottom - top) {
    return fitTransform(box, viewport, { ...options, maxScale: k });
  }
  const x0 = camera.x + box.x * k;
  const y0 = camera.y + box.y * k;
  const dx = x0 < left ? left - x0 : x0 + box.width * k > right ? right - (x0 + box.width * k) : 0;
  const dy = y0 < top ? top - y0 : y0 + box.height * k > bottom ? bottom - (y0 + box.height * k) : 0;
  if (dx === 0 && dy === 0) return null;
  return { k, x: camera.x + dx, y: camera.y + dy };
}

/**
 * The least pan that brings `box` into the viewport's uncovered part without changing the
 * zoom: what is left above a sheet standing over the foot. A box larger than that part
 * has its top-left corner brought in, so as much of it shows as can. Null where the box is
 * already in view, or where the part left is shorter than `minHeight` (a sheet pulled up
 * to fill the window), which shows nothing worth moving the camera for.
 */
export function panIntoViewAtZoom(box: Box, camera: CameraTransform, viewport: { width: number; height: number }, options: FitOptions & { minHeight?: number } = {}): CameraTransform | null {
  const { insetLeft = 0, insetRight = 0, insetTop = 0, insetBottom = 0, padding = 24, minHeight = 96 } = options;
  const { k } = camera;
  const left = insetLeft + padding;
  const right = viewport.width - insetRight - padding;
  const top = insetTop + padding;
  const bottom = viewport.height - insetBottom - padding;
  if (bottom - top < minHeight || right - left <= 0) return null;
  const along = (start: number, size: number, low: number, high: number) =>
    size > high - low ? low - start : start < low ? low - start : start + size > high ? high - (start + size) : 0;
  const dx = along(camera.x + box.x * k, box.width * k, left, right);
  const dy = along(camera.y + box.y * k, box.height * k, top, bottom);
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
  return { k, x: camera.x + dx, y: camera.y + dy };
}

/** The smallest box holding all of them, or null for none. */
export function unionBoxes(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
