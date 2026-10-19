// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import Foundation
import Capacitor

/// Where the system puts its vertical bar, so the renderer can put its own
/// toolbar there.
///
/// On iPhone Duo the system moves toolbars into a strip along one edge,
/// beneath its own status bar. A web view gets no toolbar from the system, so
/// the page draws one; this tells it which edge (`left`, `right`, or `none`)
/// and how far the system's own items reach into the strip (`top`, in points
/// down from the top of the web view, and `bottom`, up from its foot), so it
/// can stand clear of them.
@objc(PreludeBarsPlugin)
public class PreludeBarsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeBarsPlugin"
    public let jsName = "PreludeBars"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getLayout", returnType: CAPPluginReturnPromise)
    ]

    private var layout: [String: Any] = ["edge": "none", "top": 0, "bottom": 0]

    @objc func getLayout(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(self.layout) }
    }

    /// Sent only when something changed: layout passes run far more often
    /// than the bar moves.
    func update(edge: String, top: Double, bottom: Double) {
        let next: [String: Any] = ["edge": edge, "top": top, "bottom": bottom]
        if NSDictionary(dictionary: next).isEqual(to: layout) { return }
        layout = next
        notifyListeners("layout", data: next)
    }
}
