// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
