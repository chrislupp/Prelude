// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import { useNavigate } from "react-router";
import { useCompactLayout } from "../hooks/useCompactLayout";

/**
 * Covers an editor page while the screen is too small to edit on. A cover, not
 * a replacement: the page stays mounted underneath, so folding an iPhone Duo
 * halfway through a form and unfolding it again finds the form as it was left.
 */
export default function LargerScreenNotice({ what }: { what: string }) {
  const compact = useCompactLayout();
  const navigate = useNavigate();
  if (!compact) return null;
  return (
    <div
      className="safe-pt safe-pb safe-pl safe-pr fixed inset-0 z-[55] bg-chrome-950"
      role="dialog"
      aria-modal="true"
      aria-labelledby="larger-screen-heading"
      data-testid="larger-screen-notice"
    >
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
        <h2 id="larger-screen-heading" className="text-base font-semibold text-chrome-100">
          {what} needs a larger screen
        </h2>
        <p className="max-w-xs text-sm text-chrome-400">
          Unfold your iPhone Duo, or give Prelude more of the screen, to keep editing. Nothing is lost in the meantime.
        </p>
        <button
          onClick={() => navigate("/")}
          title="Go to the home screen"
          className="touch-roomy mt-2 rounded-md px-4 py-2 text-sm text-chrome-300 hover:bg-chrome-800 hover:text-chrome-100"
        >
          Home
        </button>
      </div>
    </div>
  );
}
