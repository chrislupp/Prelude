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

import { convert, validateInput } from "mdo-n2";
import type { N2Data, N2Input } from "mdo-n2";
import { CONTAINER_TYPES, walkElements } from "./elementTree";

/**
 * A model's coupling structure as a sparsity pattern — the "spy plot" an MDO
 * engineer reads a Jacobian by. Row `i`, column `j` is set when element `i`
 * feeds element `j`, in the order the elements run down the diagonal. A cell
 * above the diagonal is feed-forward; one below it is feedback, the coupling
 * a solver has to converge.
 *
 * It is the one picture of a model that is the same at every size, which is
 * why the app uses it to say which model something is.
 */
export interface SpyMatrix {
  /** Elements on the diagonal: leaves only, since containers carry no I/O. */
  n: number;
  /** `[row, column]` of each coupling, off the diagonal. */
  cells: [number, number][];
}

/** Larger than this and the text is not parsed just to draw a glyph. */
const MAX_SPY_BYTES = 2_000_000;

export function spyMatrixOf(data: N2Data): SpyMatrix {
  const leaves = walkElements(data.disciplines)
    .map(({ el }) => el)
    .filter((el) => !CONTAINER_TYPES.has(el.type));
  const index = new Map(leaves.map((el, i) => [el.id, i]));
  const seen = new Set<string>();
  const cells: [number, number][] = [];
  leaves.forEach((el, row) => {
    for (const conn of el.conn) {
      const col = index.get(conn.targetElementId);
      if (col === undefined || col === row) continue;
      const key = `${row}:${col}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cells.push([row, col]);
    }
  });
  return { n: leaves.length, cells };
}

/** The pattern of a diagram file's text, or null when it is not one this app can read. */
export function spyMatrixFromContent(content: string): SpyMatrix | null {
  if (content.length > MAX_SPY_BYTES) return null;
  try {
    const json = JSON.parse(content);
    if (!validateInput(json).valid) return null;
    const matrix = spyMatrixOf(convert(json as N2Input).data);
    return matrix.n > 0 ? matrix : null;
  } catch {
    return null;
  }
}
