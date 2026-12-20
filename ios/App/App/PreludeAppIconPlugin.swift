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
