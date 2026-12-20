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
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        // Capacitor builds this controller here rather than from Main.storyboard,
        // so the subclass has to be named here too — pointing the storyboard at
        // it does nothing, because nothing loads the storyboard.
        window?.rootViewController = PreludeNavigationController(rootViewController: PreludeViewController())
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    private var preludeController: PreludeViewController? {
        (window?.rootViewController as? PreludeNavigationController)?.topViewController as? PreludeViewController
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        preludeController?.homeControlsPlugin.rendererWillReload()
        preludeController?.libraryPlugin.rendererWillReload()
        preludeController?.settingsPlugin.rendererWillReload()
        preludeController?.editorFormsPlugin.rendererWillReload()
        preludeController?.editorPlugin.rendererWillReload()
        preludeController?.typesPlugin.rendererWillReload()
        preludeController?.homeShelfPlugin.rendererWillReload()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        preludeController?.homeControlsPlugin.viewportBecameReady()
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
