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
