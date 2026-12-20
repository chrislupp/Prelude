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

import type { ComponentPropsWithRef } from "react";

interface SelectFieldProps extends ComponentPropsWithRef<"select"> {
  /** Layout of the field in its row: width, margin, flex. The rest goes on the select. */
  wrapperClassName?: string;
  /** A short field in a dense row (a unit, an inline picker): a smaller chevron, set closer in. */
  compact?: boolean;
}

/**
 * A `<select>` whose chevron is drawn by the app instead of the browser.
 *
 * The native arrow sits a fixed few pixels from the field's edge whatever the
 * field's padding, so the text was inset 11–13px on the left and the arrow 5px
 * on the right, and the control looked pushed against its border. Here the
 * chevron is one of the app's own outline icons, inset as far from the right
 * edge as the text is from the left, in the ramp's secondary text color so it
 * follows the theme and every palette. The menu itself is still the host's.
 * The geometry is in `index.css` (`.select-field`).
 */
export default function SelectField({ wrapperClassName = "", compact = false, children, ...props }: SelectFieldProps) {
  return (
    <span className={`select-field ${compact ? "select-field-compact" : ""} ${wrapperClassName}`}>
      <select {...props}>{children}</select>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  );
}
