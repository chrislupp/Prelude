// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import Foundation
import UIKit
import Capacitor

/// Where the system puts its vertical bar, so the renderer can put its own
/// toolbar there.
///
/// On iPhone Duo the system moves toolbars into a strip along one edge,
/// beneath its own status bar. A web view gets no toolbar from the system, so
/// the page draws one; this tells it which edge (`left`, `right`, or `none`)
/// and how far the system's own items reach into the strip (`top`, in points
/// down from the top of the web view, and `bottom`, up from its foot), so it
/// can stand clear of them. `statusItems` are the system's items in the band
/// across the top of the screen, as rectangles, for a page that sits in that
/// band beside them.
@objc(PreludeBarsPlugin)
public class PreludeBarsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeBarsPlugin"
    public let jsName = "PreludeBars"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getLayout", returnType: CAPPluginReturnPromise)
    ]

    private var layout: [String: Any] = ["edge": "none", "top": 0, "bottom": 0, "statusItems": [[String: Double]]()]

    @objc func getLayout(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(self.layout) }
    }

    /// Sent only when something changed: layout passes run far more often
    /// than the bar moves.
    func update(edge: String, top: Double, bottom: Double, statusItems: [[String: Double]]) {
        let next: [String: Any] = ["edge": edge, "top": top, "bottom": bottom, "statusItems": statusItems]
        if NSDictionary(dictionary: next).isEqual(to: layout) { return }
        layout = next
        notifyListeners("layout", data: next)
    }
}

/// Takes the app theme's colors from the web side, which resolves the chosen
/// theme, so the native controls draw with it as the desktop's do. Both
/// appearances arrive together; each value must be `#rrggbb`.
@objc(PreludeThemePlugin)
public class PreludeThemePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeThemePlugin"
    public let jsName = "PreludeTheme"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "apply", returnType: CAPPluginReturnPromise)
    ]

    @objc func apply(_ call: CAPPluginCall) {
        func tokens(_ raw: JSObject?) -> PreludeThemeTokens? {
            guard let raw, raw.count == 5,
                  let mark = (raw["mark"] as? String).flatMap(PreludeTheme.parse), let fill = (raw["fill"] as? String).flatMap(PreludeTheme.parse),
                  let onFill = (raw["onFill"] as? String).flatMap(PreludeTheme.parse), let page = (raw["page"] as? String).flatMap(PreludeTheme.parse),
                  let surface = (raw["surface"] as? String).flatMap(PreludeTheme.parse) else { return nil }
            return PreludeThemeTokens(mark: mark, fill: fill, onFill: onFill, page: page, surface: surface)
        }
        guard let light = tokens(call.getObject("light")), let dark = tokens(call.getObject("dark")) else { call.reject("Invalid theme"); return }
        DispatchQueue.main.async {
            PreludeTheme.light = light; PreludeTheme.dark = dark
            NotificationCenter.default.post(name: PreludeTheme.changed, object: nil)
            call.resolve()
        }
    }
}
