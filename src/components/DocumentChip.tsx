// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useMemo } from "react";
import type { N2Data } from "mdo-n2";
import { spyMatrixOf } from "../utils/spyMatrix";
import SpyGlyph from "./SpyGlyph";

interface DocumentChipProps {
  /** The diagram's display name, without its extension. */
  name: string;
  data: N2Data | null;
  dirty: boolean;
}

/**
 * Says which model is open: its coupling matrix, its name, and its size. The
 * canvas had no way to tell one open diagram from another short of the window
 * title, and the matrix is the same mark the model carries on the home screen.
 *
 * Not a control — nothing on it is pressed — so it takes no pointer events and
 * never gets between a click and the diagram.
 */
export default function DocumentChip({ name, data, dirty }: DocumentChipProps) {
  const matrix = useMemo(() => (data ? spyMatrixOf(data) : null), [data]);
  return (
    <div
      className="safe-t safe-l pointer-events-none absolute left-4 top-4 flex max-w-[40vw] items-center gap-2.5 rounded-xl bg-chrome-900 py-1.5 pl-2 pr-3 shadow-float"
      data-testid="document-chip"
    >
      {matrix && matrix.n > 0 && <SpyGlyph matrix={matrix} size={22} />}
      <span className="truncate text-[13px] font-semibold text-chrome-100">{name}</span>
      {dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-500" aria-label="Unsaved changes" role="img" />}
      {matrix && matrix.n > 0 && (
        <span className="shrink-0 font-mono text-[11px] text-chrome-400">
          {matrix.n} × {matrix.n}
        </span>
      )}
    </div>
  );
}
