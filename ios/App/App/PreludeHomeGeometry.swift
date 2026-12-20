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

import UIKit

/// A fixed native measurement runs in an isolated content world. DPR is
/// deliberately absent: these are CSS pixels per UIKit point, not device pixels.
enum PreludeHomeGeometry {
    static let script = """
    (() => ({ ready: document.readyState !== 'loading' && location.href !== 'about:blank',
      viewport: !!document.querySelector('meta[name="viewport"][content*="width=device-width"]'),
      width: innerWidth, height: innerHeight, scrollX, scrollY,
      visualWidth: visualViewport?.width, visualHeight: visualViewport?.height,
      scale: visualViewport?.scale, offsetLeft: visualViewport?.offsetLeft,
      offsetTop: visualViewport?.offsetTop }))()
    """

    static func insets(bounds: CGRect, safe: CGRect, viewport: [String: Any]) -> PreludeHomeInsets? {
        guard bounds.width.isFinite, bounds.height.isFinite, bounds.width > 0, bounds.height > 0,
              !safe.isNull, !safe.isInfinite, safe.width > 0, safe.height > 0,
              viewport["ready"] as? Bool == true, viewport["viewport"] as? Bool == true,
              let width = PreludeHomeMutation.number(viewport["width"]), width > 0,
              let height = PreludeHomeMutation.number(viewport["height"]), height > 0,
              let visualWidth = PreludeHomeMutation.number(viewport["visualWidth"]), visualWidth > 0,
              let visualHeight = PreludeHomeMutation.number(viewport["visualHeight"]), visualHeight > 0,
              let scale = PreludeHomeMutation.number(viewport["scale"]), abs(scale - 1) < 0.001,
              let x = PreludeHomeMutation.number(viewport["offsetLeft"]), abs(x) < 0.01,
              let y = PreludeHomeMutation.number(viewport["offsetTop"]), abs(y) < 0.01,
              let scrollX = PreludeHomeMutation.number(viewport["scrollX"]), abs(scrollX) < 0.01,
              let scrollY = PreludeHomeMutation.number(viewport["scrollY"]), abs(scrollY) < 0.01 else { return nil }
        // WebKit can briefly retain its legacy 980px layout even after the
        // viewport meta appears. Accept 980 only when it is the actual full
        // web-view width, rather than acknowledging that startup sample.
        guard abs(width - 980) >= 0.5 || abs(Double(bounds.width) - 980) < 1 else { return nil }
        let ratio = width / Double(bounds.width)
        guard ratio.isFinite, ratio > 0,
              abs(visualWidth / Double(bounds.width) - ratio) < 0.01 else { return nil }
        // Check height only for a full visual viewport. A keyboard-shortened
        // viewport does not imply a different vertical coordinate scale.
        if abs(visualHeight - Double(bounds.height) * ratio) < 1 {
            guard abs(height / Double(bounds.height) - ratio) < 0.01 else { return nil }
        }
        let clipped = safe.intersection(bounds)
        guard !clipped.isNull, clipped.width > 0, clipped.height > 0 else { return nil }
        let result = PreludeHomeInsets(
            top: Double(max(0, clipped.minY - bounds.minY)) * ratio,
            right: Double(max(0, bounds.maxX - clipped.maxX)) * ratio,
            bottom: Double(max(0, bounds.maxY - clipped.maxY)) * ratio,
            left: Double(max(0, clipped.minX - bounds.minX)) * ratio)
        return result.valid ? result : nil
    }
}
