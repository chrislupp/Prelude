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

import Capacitor
import UIKit

/// Native presentation is for the phone idiom only: iPhone and iPhone Duo.
///
/// An iPad runs the same binary and the same renderer, and there the React
/// presentation is the design. So every presentation plugin asks here before
/// it acquires anything, and off the phone its `activate` is rejected as
/// unavailable. The transports in `src/platform/prelude*.ts` read that code as
/// "no native presentation on this host" and resolve to no session, which
/// leaves the page with every one of its own controls: a page hides them only
/// once a native surface has acknowledged that it is showing.
///
/// This is the one place the decision is made. The renderer does not check the
/// device, and no plugin checks it for itself.
///
/// The menu bar (`PreludeMenuPlugin`), files, cloud, app icon and theme
/// plugins are not presentation and do not ask.
enum PreludePresentationGate {
    /// The idiom this process runs under. It cannot change while the app runs,
    /// so it is read once: on the main thread, when the shell loads its
    /// plugins. A test replaces it to stand in for an iPad.
    nonisolated(unsafe) static var idiom: UIUserInterfaceIdiom = UIDevice.current.userInterfaceIdiom

    /// iPhone or iPhone Duo: where a native surface may replace the page's
    /// controls, and where the page is told about the system's bars so its own
    /// fallback can stand clear of them.
    static var isPhone: Bool { idiom == .phone }

    /// Rejects an activation off the phone idiom, and says whether the caller
    /// may go on. Call it first in `activate`, before the payload is read: a
    /// refused call must not acquire an owner or change any state.
    static func admits(_ call: CAPPluginCall) -> Bool {
        if isPhone { return true }
        call.unavailable("Native presentation is for iPhone; this device keeps the web presentation")
        return false
    }
}
