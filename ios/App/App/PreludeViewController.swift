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
    private var recoveryObservation: NSKeyValueObservation?
    private var rendererRecovery: UIView?
    private var recoveryGeneration = 0

    /// Independent of JavaScript: retained if WebKit cannot restart the renderer.
    private func showRendererRecovery() {
        recoveryGeneration += 1
        guard rendererRecovery == nil else { return }
        let cover = UIView(); cover.backgroundColor = .systemBackground; cover.accessibilityIdentifier = "native-renderer-recovery"
        let title = UILabel(); title.text = "Reopening Prelude…"; title.font = .preferredFont(forTextStyle: .title2); title.adjustsFontForContentSizeCategory = true; title.numberOfLines = 0
        let detail = UILabel(); detail.text = "The app screen is restarting. Saved recovery snapshots will be available on Home."; detail.font = .preferredFont(forTextStyle: .body); detail.adjustsFontForContentSizeCategory = true; detail.numberOfLines = 0
        let reload = UIButton(type: .system, primaryAction: UIAction(title: "Try Again") { [weak self] _ in self?.webView?.reload() }); reload.accessibilityLabel = "Reload Prelude"
        let stack = UIStackView(arrangedSubviews: [title, detail, reload]); stack.axis = .vertical; stack.spacing = 16
        cover.translatesAutoresizingMaskIntoConstraints = false; stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(cover); cover.addSubview(stack)
        NSLayoutConstraint.activate([cover.leadingAnchor.constraint(equalTo: view.leadingAnchor), cover.trailingAnchor.constraint(equalTo: view.trailingAnchor), cover.topAnchor.constraint(equalTo: view.topAnchor), cover.bottomAnchor.constraint(equalTo: view.bottomAnchor), stack.centerYAnchor.constraint(equalTo: cover.safeAreaLayoutGuide.centerYAnchor), stack.centerXAnchor.constraint(equalTo: cover.safeAreaLayoutGuide.centerXAnchor), stack.widthAnchor.constraint(lessThanOrEqualToConstant: 460), stack.leadingAnchor.constraint(greaterThanOrEqualTo: cover.safeAreaLayoutGuide.leadingAnchor, constant: 24), stack.trailingAnchor.constraint(lessThanOrEqualTo: cover.safeAreaLayoutGuide.trailingAnchor, constant: -24)])
        rendererRecovery = cover
    }
    private func checkRendererRecovery() {
        guard rendererRecovery != nil else { return }
        let generation = recoveryGeneration
        for delay in [0.2, 0.8, 2.0] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
                guard let self, generation == self.recoveryGeneration, self.rendererRecovery != nil, self.webView?.isLoading == false else { return }
                self.webView?.evaluateJavaScript("!!document.getElementById('root')?.firstElementChild") { [weak self] value, _ in
                    guard let self, generation == self.recoveryGeneration, value as? Bool == true else { return }
                    self.rendererRecovery?.removeFromSuperview(); self.rendererRecovery = nil
                }
            }
        }
    }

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

    // On iPadOS 27 WebKit can stall in a synchronous prompt before it
    // finishes loading the first document. Capacitor 8.5.3 uses two such
    // prompts to read plugin flags at document start. Supply the same values
    // before the bridge runs, then give prompt back to the page.
    private var bridgeFlags: WKUserScript?

    override func webViewConfiguration(for config: InstanceConfiguration) -> WKWebViewConfiguration {
        if #available(iOS 27, *) {
            let cookies = config.getPluginConfig("CapacitorCookies").getBoolean("enabled", false)
            let http = config.getPluginConfig("CapacitorHttp").getBoolean("enabled", false)
            bridgeFlags = WKUserScript(source: """
                (() => {
                    const prompt = window.prompt
                    window.prompt = function(message, ...args) {
                        if (message === '{"type":"CapacitorCookies.isEnabled"}') return '\(cookies)'
                        if (message === '{"type":"CapacitorHttp"}') {
                            window.prompt = prompt
                            return '\(http)'
                        }
                        return prompt.call(window, message, ...args)
                    }
                })()
                """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        }
        return super.webViewConfiguration(for: config)
    }

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        // Capacitor installs its content controller after webViewConfiguration.
        if let bridgeFlags { configuration.userContentController.addUserScript(bridgeFlags) }
        let webView = PreludeWebView(frame: frame, configuration: configuration)
        webView.onReload = { [weak self] in self?.showRendererRecovery() }
        recoveryObservation = webView.observe(\.isLoading, options: [.new]) { [weak self] _, change in
            if change.newValue == false { self?.checkRendererRecovery() }
        }
        return webView
    }

    // MARK: Menu bar

    /// Every command in the renderer's menu ends here: this controller sits
    /// on the responder chain behind the web view, whichever element of the
    /// page has focus.
    private func nativeTextEntryActive(_ view: UIView?) -> Bool {
        guard let view else { return false }
        if view.isFirstResponder && (view is UITextField || view is UITextView) { return true }
        return view.subviews.contains { nativeTextEntryActive($0) }
    }

    @objc func performPreludeMenuCommand(_ sender: UICommand) {
        guard let id = sender.propertyList as? String, !nativeTextEntryActive(view.window) else { return }
        if let url = PreludeMenuModel.shared.urls[id] {
            UIApplication.shared.open(url)
        } else {
            menuPlugin.send(id)
        }
    }

    override func canPerformAction(_ action: Selector, withSender sender: Any?) -> Bool {
        if action == PreludeMenuModel.action {
            guard let id = (sender as? UICommand)?.propertyList as? String else { return false }
            return !nativeTextEntryActive(view.window) && PreludeMenuModel.shared.canPerform(id)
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
        edgesForExtendedLayout = .all
        extendedLayoutIncludesOpaqueBars = true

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

/// The app's web view: Tab forwarding on iPad, and a hook for renderer reloads.
final class PreludeWebView: WKWebView {
    // iPadOS can take Tab as a text-editing command before WebKit sends a
    // keydown. Claim just Tab and Shift+Tab on the web view's responder
    // chain. The focused field and the page still decide where focus goes.
    override var keyCommands: [UIKeyCommand]? {
        guard UIDevice.current.userInterfaceIdiom == .pad else { return super.keyCommands }
        let tabs = [UIKeyModifierFlags(), .shift].map { flags in
            let command = UIKeyCommand(input: "\t", modifierFlags: flags, action: #selector(forwardTab(_:)))
            command.wantsPriorityOverSystemBehavior = true
            return command
        }
        return tabs + (super.keyCommands ?? [])
    }

    @objc private func forwardTab(_ command: UIKeyCommand) {
        let backwards = command.modifierFlags.contains(.shift)
        evaluateJavaScript("""
            document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', {
                key: 'Tab', code: 'Tab', shiftKey: \(backwards), bubbles: true, cancelable: true
            }))
            """)
    }

    var onReload: (() -> Void)?
    override func reload() -> WKNavigation? {
        onReload?()
        return super.reload()
    }
    override func reloadFromOrigin() -> WKNavigation? {
        onReload?()
        return super.reloadFromOrigin()
    }
}
