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
  home?: ReactNode;
  children?: ReactNode;
}

/** The name lets gestures through to the canvas. Only the actions take input. */
export default function DocumentChip({ name, data, dirty, ref, home, children }: DocumentChipProps) {
  const matrix = useMemo(() => (data ? spyMatrixOf(data) : null), [data]);
  return (
    <div
      ref={ref}
      className={`safe-t safe-l pointer-events-none absolute left-4 top-4 flex items-center gap-2.5 rounded-xl bg-chrome-900 shadow-float ${
        children ? "max-w-[min(max(24rem,40vw),100%-2rem-var(--safe-left)-var(--safe-right))] p-1 max-[400px]:gap-1" : "max-w-[40vw] py-1.5 pl-2 pr-3"
      }`}
      data-testid="document-chip"
    >
      {home && (
        <div className="touch-roomy pointer-events-auto flex shrink-0 items-center gap-0.5">
          {home}
          <span className="ml-1 h-5 w-px bg-chrome-700" />
        </div>
      )}
      {matrix && matrix.n > 0 && <SpyGlyph matrix={matrix} size={22} className={home ? "max-[400px]:hidden" : ""} />}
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
