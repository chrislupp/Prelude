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
