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

/**
 * How much of the window the on-screen keyboard is covering, kept on the root
 * as `--keyboard-inset`.
 *
 * iPadOS draws its keyboard over the web view without resizing it: a panel
 * pinned to the bottom of the window keeps its footer where it was, which is
 * now under the keys. The visual viewport is the part still showing, so the
 * difference between it and the window is what a bottom-anchored panel has to
 * stand clear of. With no keyboard up — every desktop, and a tablet with a
 * hardware one — the two agree and the inset is 0px.
 */
export function installKeyboardInset(): void {
  if (typeof window === "undefined") return;
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  const update = () => {
    const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    // A few pixels of difference is a toolbar or rounding, not a keyboard.
    root.style.setProperty("--keyboard-inset", covered > 40 ? `${Math.round(covered)}px` : "0px");
  };
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  update();
}
