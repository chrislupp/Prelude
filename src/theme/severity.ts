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
