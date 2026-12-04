// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import type { Appearance } from "./palette";

/**
 * Error and warning colors. Unlike the chrome and accent ramps these are not a
 * palette's to choose — red and amber carry the same meaning under every theme
 * — so they vary with the appearance only, and ThemeContext never writes them.
 * The CSS custom properties behind `text-error-400` and friends live in
 * index.css; this mirrors them for what D3 draws onto the canvas.
 */

export const SEVERITY_STEPS = [500, 400, 300] as const;
export type SeverityStep = (typeof SEVERITY_STEPS)[number];

export type SeverityRamp = "error" | "warning";

export const SEVERITY_COLORS: Record<Appearance, Record<SeverityRamp, Record<SeverityStep, string>>> = {
  dark: {
    error: { 500: "#ef4444", 400: "#f87171", 300: "#fca5a5" },
    warning: { 500: "#f59e0b", 400: "#fbbf24", 300: "#fcd34d" },
  },
  light: {
    error: { 500: "#dc2626", 400: "#c81e1e", 300: "#b91c1c" },
    warning: { 500: "#d97706", 400: "#b45309", 300: "#92400e" },
  },
};
