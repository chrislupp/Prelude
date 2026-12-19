// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useMemo, type ReactNode, type Ref } from "react";
import type { N2Data } from "mdo-n2";
import { spyMatrixOf } from "../utils/spyMatrix";
import SpyGlyph from "./SpyGlyph";

interface DocumentChipProps {
  /** The diagram's display name, without its extension. */
  name: string;
  data: N2Data | null;
  dirty: boolean;
  ref?: Ref<HTMLDivElement>;
  children?: ReactNode;
}

/** The name lets gestures through to the canvas. Only the actions take input. */
export default function DocumentChip({ name, data, dirty, ref, children }: DocumentChipProps) {
  const matrix = useMemo(() => (data ? spyMatrixOf(data) : null), [data]);
  return (
    <div
      ref={ref}
      className={`safe-t safe-l pointer-events-none absolute left-4 top-4 flex items-center gap-2.5 rounded-xl bg-chrome-900 pl-2 shadow-float ${
        children ? "max-w-[min(max(20rem,40vw),100%-2rem-var(--safe-left)-var(--safe-right))] py-1 pr-1" : "max-w-[40vw] py-1.5 pr-3"
      }`}
      data-testid="document-chip"
    >
      {matrix && matrix.n > 0 && <SpyGlyph matrix={matrix} size={22} />}
      <span className="truncate text-[13px] font-semibold text-chrome-100">{name}</span>
      {/* Reserve the dot's space so the controls stay put after a save. */}
      {(dirty || children) && (
        <span className="size-1.5 shrink-0">
          {dirty && <span className="block size-full rounded-full bg-accent-500" aria-label="Unsaved changes" role="img" />}
        </span>
      )}
      {children && (
        <div role="group" aria-label="Document actions" className="touch-roomy pointer-events-auto flex shrink-0 items-center gap-0.5">
          <span className="mr-1 h-5 w-px bg-chrome-700" />
          {children}
        </div>
      )}
    </div>
  );
}
