// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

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
