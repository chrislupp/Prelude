// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import Foundation
import Capacitor
import UIKit

/**
 * Switches the Home Screen icon between the light tile and the dark one.
 *
 * The light icon is the primary set, AppIcon. The dark one is the alternate
 * set AppIcon-Dark, which ships only because the target's
 * ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES names it — an alternate set the
 * setting does not list is left out of the build, and asking for it fails.
 *
 * The system keeps the choice across launches, so nothing is stored here:
 * getAppIcon reads it back from UIKit.
 */
@objc(PreludeAppIconPlugin)
public class PreludeAppIconPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeAppIconPlugin"
    public let jsName = "PreludeAppIcon"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getAppIcon", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setAppIcon", returnType: CAPPluginReturnPromise)
    ]

    private static let darkIconName = "AppIcon-Dark"

    @objc func getAppIcon(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let dark = UIApplication.shared.alternateIconName == Self.darkIconName
            call.resolve(["icon": dark ? "dark" : "light"])
        }
    }

    @objc func setAppIcon(_ call: CAPPluginCall) {
        guard let icon = call.getString("icon"), icon == "light" || icon == "dark" else {
            call.reject("setAppIcon needs an icon of light or dark")
            return
        }
        // nil is the primary set.
        let name = icon == "dark" ? Self.darkIconName : nil

        DispatchQueue.main.async {
            let application = UIApplication.shared
            guard application.supportsAlternateIcons else {
                call.reject("This device cannot change the app icon")
                return
            }
            // Already in place: skip the call, and the system notice with it.
            if application.alternateIconName == name {
                call.resolve(["icon": icon])
                return
            }
            application.setAlternateIconName(name) { error in
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["icon": icon])
                }
            }
        }
    }
}
