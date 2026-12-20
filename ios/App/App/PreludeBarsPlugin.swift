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
