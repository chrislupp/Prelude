// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
