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

import { barControl } from "./LibraryParts";

interface FilterSearchProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name, e.g. "Filter types by name". */
  label: string;
  testId: string;
}

/**
 * The name filter that heads a library column. Escape clears it rather than
 * reaching the page, where it would close the screen the user is filtering.
 */
export default function FilterSearch({ value, onChange, label, testId }: FilterSearchProps) {
  return (
    <div className={`relative ${barControl} min-w-0 shrink`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        aria-hidden="true"
        className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-chrome-400 pointer-coarse:left-2.5 pointer-coarse:h-4 pointer-coarse:w-4"
      >
        <circle cx="11" cy="11" r="7" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder="Filter"
        aria-label={label}
        data-testid={testId}
        // 16px under a finger: iOS zooms the page into any field set smaller
        // the moment it is focused.
        className={`${barControl} w-44 max-w-full rounded-md border border-chrome-500 bg-chrome-950 pl-7 pr-2 text-[13px] text-chrome-100 placeholder:text-chrome-400 focus:border-accent-500 focus:outline-none focus:ring-1 focus:ring-accent-500 pointer-coarse:w-52 pointer-coarse:pl-8 pointer-coarse:text-base`}
      />
    </div>
  );
}
