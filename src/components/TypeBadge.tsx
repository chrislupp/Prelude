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

import { N2_DEFAULT_STYLE } from "mdo-n2";
import { useOptionalDiagramStyle } from "../context/DiagramStyleContext";
import { useOptionalTheme } from "../context/ThemeContext";
import { tintForDarkCanvas } from "../utils/diagramStyle";
import { elementTypeLabel } from "../utils/elementTypeLabels";

/**
 * The color the diagram draws an element type in, under the diagram style and
 * appearance in force: the paper's own color on a light surface, its lifted
 * tint on a dark one. Outside the providers it is the stock light color.
 */
export function useTypeColor(type: string): string {
  const style = useOptionalDiagramStyle();
  const theme = useOptionalTheme();
  const elements = (style?.resolved ?? N2_DEFAULT_STYLE).elements;
  const stroke = (elements[type as keyof typeof elements] ?? elements.explicit).strokeColor;
  return theme?.theme === "dark" ? tintForDarkCanvas(stroke) : stroke;
}

/** The square of a type's own color that stands beside its name. */
export function TypeSwatch({ type }: { type: string }) {
  const color = useTypeColor(type);
  return <span aria-hidden="true" className="h-2 w-2 shrink-0" style={{ backgroundColor: color }} />;
}

interface TypeNameProps {
  type: string;
  /** Replaces the short label, e.g. "Explicit Discipline" over "Explicit". */
  label?: string;
  className?: string;
  testId?: string;
}

/**
 * An element type named in running text: its swatch, then its label, with no
 * plate behind them. This is the form a table cell or a heading takes; the
 * plated `TypeBadge` is for a type named inside a menu row.
 */
export function TypeName({ type, label, className = "", testId }: TypeNameProps) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`} data-testid={testId}>
      <TypeSwatch type={type} />
      <span className="truncate">{label ?? elementTypeLabel(type)}</span>
    </span>
  );
}

interface TypeBadgeProps {
  type: string;
  className?: string;
  testId?: string;
}

/**
 * An element type, named: a swatch in the color the diagram draws that type
 * in, then its label. Wherever the app says "driver" or "implicit" it says it
 * with the same color the canvas does, so the notation's palette is learned
 * once. The label carries the meaning; the swatch is never the only cue.
 */
export default function TypeBadge({ type, className = "", testId }: TypeBadgeProps) {
  const color = useTypeColor(type);
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded bg-chrome-800 px-1.5 py-0.5 label-badge text-chrome-300 ${className}`}
      data-testid={testId}
    >
      <span aria-hidden="true" className="h-2 w-2 rounded-[2px]" style={{ backgroundColor: color }} />
      {elementTypeLabel(type)}
    </span>
  );
}
