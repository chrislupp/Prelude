// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp

import UIKit
import Capacitor
import WebKit

/// Forwards a trackpad pinch to the renderer.
///
/// WebKit fires its GestureEvent only for pinches made on the screen, so a
/// trackpad pinch is invisible to web content. Enabling the web view's own zoom
/// makes the gesture do something, but the wrong thing: it scales the whole
/// interface, toolbar included, instead of the diagram.
///
/// UIKit does receive the gesture. Observing it here and handing the scale to
/// the renderer lets a trackpad pinch take the same path a screen pinch already
/// takes, so both zoom the diagram and neither touches the chrome.
class PreludeViewController: CAPBridgeViewController, UIGestureRecognizerDelegate {

    private let menuPlugin = PreludeMenuPlugin()

    /// Capacitor only auto-registers plugins named in the generated
    /// capacitor.config.json, which `cap sync` fills from installed npm
    /// packages. A plugin that lives in this app has no package to be listed
    /// from, so it has to introduce itself here or the renderer is told it is
    /// "not implemented".
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(PreludeFilesPlugin())
        bridge?.registerPluginInstance(PreludeAppIconPlugin())
        bridge?.registerPluginInstance(PreludeCloudPlugin())
        bridge?.registerPluginInstance(menuPlugin)
    }

    // MARK: Menu bar

    /// Every command in the renderer's menu ends here: this controller sits
    /// on the responder chain behind the web view, whichever element of the
    /// page has focus.
    @objc func performPreludeMenuCommand(_ sender: UICommand) {
        guard let id = sender.propertyList as? String else { return }
        if let url = PreludeMenuModel.shared.urls[id] {
            UIApplication.shared.open(url)
        } else {
            menuPlugin.send(id)
        }
    }

    override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
        if action == PreludeMenuModel.action {
            guard let id = (sender as? UICommand)?.propertyList as? String else { return false }
            return PreludeMenuModel.shared.canPerform(id)
        }
        return super.canPerformAction(action, withSender: sender)
    }

    override func validate(_ command: UICommand) {
        super.validate(command)
        guard command.action == PreludeMenuModel.action, let id = command.propertyList as? String else { return }
        command.state = PreludeMenuModel.shared.checked.contains(id) ? .on : .off
    }

    override func viewDidLoad() {
        super.viewDidLoad()

        let pinch = UIPinchGestureRecognizer(target: self, action: #selector(handlePinch(_:)))
        pinch.delegate = self
        // The web view's own recognizers still need the touches for scrolling,
        // selection, and the on-screen pinch.
        pinch.cancelsTouchesInView = false
        // Trackpad pinches arrive as indirect events; without this the
        // recognizer only ever sees direct screen touches.
        pinch.allowedTouchTypes = [
            NSNumber(value: UITouch.TouchType.direct.rawValue),
            NSNumber(value: UITouch.TouchType.indirect.rawValue),
            NSNumber(value: UITouch.TouchType.indirectPointer.rawValue)
        ]
        webView?.addGestureRecognizer(pinch)
    }

    func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
    ) -> Bool {
        true
    }

    @objc private func handlePinch(_ recognizer: UIPinchGestureRecognizer) {
        let phase: String
        switch recognizer.state {
        case .began: phase = "start"
        case .changed: phase = "change"
        case .ended, .cancelled, .failed: phase = "end"
        default: return
        }

        // A screen pinch reports its touches and already reaches the renderer as
        // a GestureEvent; forwarding it here too would zoom twice. A trackpad
        // pinch is indirect and reports none.
        //
        // The end phase is forwarded whatever the touch count. A real gesture
        // was observed ending with a touch still down, and dropping that leaves
        // the renderer believing a pinch is still running — which suppresses
        // wheel panning until the diagram remounts.
        if phase != "end" && recognizer.numberOfTouches != 0 { return }

        let point = recognizer.location(in: webView)
        // scale is cumulative against the gesture's start, matching the
        // semantics of GestureEvent.scale on the web side.
        let script = String(
            format: "window.__preludePinch && window.__preludePinch('%@', %f, %f, %f)",
            phase, recognizer.scale, point.x, point.y
        )
        webView?.evaluateJavaScript(script)
    }
}
