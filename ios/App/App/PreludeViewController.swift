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
    private let barsPlugin = PreludeBarsPlugin()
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
    let homeControlsPlugin = PreludeHomeControlsPlugin()
    let libraryPlugin = PreludeLibraryPlugin()
    let settingsPlugin = PreludeSettingsPlugin()
    let homeShelfPlugin = PreludeHomeShelfPlugin()
    let typesPlugin = PreludeTypesPlugin()
    let editorPlugin = PreludeEditorPlugin()
    let editorFormsPlugin = PreludeEditorFormsPlugin()
    let dialogPlugin = PreludeDialogPlugin()

    /// Capacitor only auto-registers plugins named in the generated
    /// capacitor.config.json, which `cap sync` fills from installed npm
    /// packages. A plugin that lives in this app has no package to be listed
    /// from, so it has to introduce itself here or the renderer is told it is
    /// "not implemented".
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        // Read on the main thread, before a plugin can be asked to present.
        _ = PreludePresentationGate.idiom
        bridge?.registerPluginInstance(PreludeFilesPlugin())
        bridge?.registerPluginInstance(PreludeAppIconPlugin())
        bridge?.registerPluginInstance(PreludeCloudPlugin())
        bridge?.registerPluginInstance(menuPlugin)
        bridge?.registerPluginInstance(barsPlugin)
        bridge?.registerPluginInstance(PreludeThemePlugin())
        dialogPlugin.attach(to: self)
        bridge?.registerPluginInstance(dialogPlugin)
        homeControlsPlugin.attach(to: self)
        bridge?.registerPluginInstance(homeControlsPlugin)
        libraryPlugin.attach(to: self)
        bridge?.registerPluginInstance(libraryPlugin)
        settingsPlugin.attach(to: self)
        bridge?.registerPluginInstance(settingsPlugin)
        homeShelfPlugin.attach(to: self)
        bridge?.registerPluginInstance(homeShelfPlugin)
        typesPlugin.attach(to: self)
        bridge?.registerPluginInstance(typesPlugin)
        editorPlugin.attach(to: self)
        bridge?.registerPluginInstance(editorPlugin)
        editorFormsPlugin.attach(to: self)
        bridge?.registerPluginInstance(editorFormsPlugin)
    }

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        let webView = PreludeHomeWebView(frame: frame, configuration: configuration)
        webView.onReload = { [weak self] in
            self?.homeControlsPlugin.rendererWillReload()
            self?.libraryPlugin.rendererWillReload()
            self?.settingsPlugin.rendererWillReload()
            self?.editorFormsPlugin.rendererWillReload()
            self?.editorPlugin.rendererWillReload()
            self?.typesPlugin.rendererWillReload()
            self?.homeShelfPlugin.rendererWillReload()
            self?.showRendererRecovery()
        }
        recoveryObservation = webView.observe(\.isLoading, options: [.new]) { [weak self] _, change in
            if change.newValue == false { self?.checkRendererRecovery() }
        }
        return webView
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        homeControlsPlugin.layoutDidChange()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        homeControlsPlugin.viewportBecameReady()
    }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        let generation = homeControlsPlugin.transitionWillBegin()
        super.viewWillTransition(to: size, with: coordinator)
        let scheduled = coordinator.animate(alongsideTransition: nil) { [weak self] _ in
            self?.homeControlsPlugin.transitionDidEnd(generation)
        }
        if !scheduled { homeControlsPlugin.transitionDidEnd(generation) }
    }

    override func willMove(toParent parent: UIViewController?) {
        // Clear the old container while it is still reachable through parent.
        if parent == nil { homeControlsPlugin.controllerDidTearDown(); libraryPlugin.controllerDidTearDown(); settingsPlugin.controllerDidTearDown(); editorFormsPlugin.controllerDidTearDown(); editorPlugin.controllerDidTearDown(); typesPlugin.controllerDidTearDown(); homeShelfPlugin.controllerDidTearDown() }
        super.willMove(toParent: parent)
    }

    deinit { homeControlsPlugin.controllerDidTearDown(); libraryPlugin.controllerDidTearDown(); settingsPlugin.controllerDidTearDown(); editorFormsPlugin.controllerDidTearDown(); editorPlugin.controllerDidTearDown(); typesPlugin.controllerDidTearDown(); homeShelfPlugin.controllerDidTearDown() }

    // MARK: Vertical bar

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        reportVerticalBar()
        homeControlsPlugin.layoutDidChange()
    }

    /// The edge the system keeps its vertical bar on, and how far its own
    /// items reach into it from the top and from the bottom, for the
    /// renderer's toolbar to follow. Which end they hold depends on the pose:
    /// the outer display in landscape keeps the camera and its status items at
    /// the foot of the strip, not the head.
    ///
    /// `statusBarFrame` says nothing useful once the status bar is vertical,
    /// so the reach is read from the active occlusions that sit in the strip:
    /// the status bar and the camera with its Dynamic Island, which grows down
    /// the strip as Live Activities arrive. Measured on every layout pass,
    /// since the region changes size without changing a trait.
    ///
    /// Reported on the phone idiom only. The strip is an iPhone Duo's, and the
    /// status band is one a phone's page moves into; an iPad's page stays where
    /// it is, so there the plugin keeps answering that there is no bar.
    private func reportVerticalBar() {
        guard PreludePresentationGate.isPhone else { return }
        guard #available(iOS 27.1, *), let webView else { return }
        let ltr = webView.effectiveUserInterfaceLayoutDirection == .leftToRight
        let side: String
        switch traitCollection.verticalBarEdge {
        case .leading: side = ltr ? "left" : "right"
        case .trailing: side = ltr ? "right" : "left"
        default: side = "none"
        }
        let bounds = webView.bounds
        let insets = webView.safeAreaInsets
        // The status items in the band across the top, wherever that band
        // holds them, so a page can sit beside them rather than beneath
        let statusItems: [[String: Double]] = webView.reservedRegions(kind: .occlusion)
            .filter { $0.isActive && $0.frame.minY < insets.top }
            .map { ["x": $0.frame.minX, "y": $0.frame.minY, "width": $0.frame.width, "height": $0.frame.height] }
        var top: CGFloat = 0
        var bottom: CGFloat = 0
        if side != "none" {
            let strip = side == "right"
                ? CGRect(x: bounds.maxX - insets.right, y: 0, width: insets.right, height: bounds.height)
                : CGRect(x: 0, y: 0, width: insets.left, height: bounds.height)
            for region in webView.reservedRegions(kind: .occlusion) where region.isActive && region.frame.intersects(strip) {
                if region.frame.midY < bounds.midY {
                    top = max(top, region.frame.maxY)
                } else {
                    bottom = max(bottom, bounds.height - region.frame.minY)
                }
            }
        }
        barsPlugin.update(edge: side, top: Double(top), bottom: Double(bottom), statusItems: statusItems)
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

        if #available(iOS 27.1, *) {
            registerForTraitChanges(UITraitCollection.systemTraitsAffectingVerticalBarEdge) { (self: Self, _) in
                self.reportVerticalBar()
                self.homeControlsPlugin.layoutDidChange()
            }
        }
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
