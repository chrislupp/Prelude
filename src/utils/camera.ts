// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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

/** The smallest box holding all of them, or null for none. */
export function unionBoxes(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
