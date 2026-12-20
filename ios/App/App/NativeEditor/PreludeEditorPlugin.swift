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

import Capacitor
import UIKit
import WebKit

@objc(PreludeEditorPlugin)
public final class PreludeEditorPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeEditorPlugin"
    public let jsName = "PreludeEditor"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "activate", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "deactivate", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "complete", returnType: CAPPluginReturnPromise)]
    let model = PreludeEditorModel()
    private weak var content: PreludeViewController?
    private(set) var controller: PreludeEditorController?
    private var loading: NSKeyValueObservation?
    private let lock = NSLock()
    private var generation: UInt64 = 0
    private var tornDown = false
    private func token() -> UInt64 { lock.lock(); defer { lock.unlock() }; return generation }
    func attach(to content: PreludeViewController) {
        self.content = content
        loading = content.webView?.observe(\.isLoading, options: [.old, .new]) { [weak self] _, change in
            if change.newValue == true && change.oldValue != true { self?.rendererWillReload() }
        }
    }
    /// Phone idiom only: see `PreludePresentationGate`. Off it nothing is acquired.
    @objc func activate(_ call: CAPPluginCall) {
        guard PreludePresentationGate.admits(call) else { return }
        mutate(call, activation: true)
    }
    @objc func update(_ call: CAPPluginCall) { mutate(call, activation: false) }
    private func mutate(_ call: CAPPluginCall, activation: Bool) {
        let mutation: EditorMutation
        do { mutation = try EditorMutation(call.options as? [String: Any] ?? [:]) }
        catch { call.reject("Invalid Editor forms payload", EditorFormsError.invalid.rawValue); return }
        let lifecycle = token()
        DispatchQueue.main.async { [self] in
            guard lifecycle == token(), !tornDown, let content else { call.reject("Editor forms controller or renderer replaced", EditorFormsError.owner.rawValue); return }
            do {
                // Unsupported presentation acquires no overlay, and explicitly keeps fallback.
                guard mutation.state.editor.document != nil, content.navigationController is PreludeNavigationController, content.viewIfLoaded?.window != nil, content.webView?.isLoading == false else {
                    if activation { try model.apply(mutation, activation: true) }
                    else { try model.apply(mutation, activation: false) }
                    removeOverlay()
                    call.resolve(["ownerId": mutation.ownerId, "revision": mutation.revision, "surfaceId": mutation.state.surfaceId, "active": false, "insets": ["top": 0, "right": 0, "bottom": 0, "left": 0]]); return
                }
                // The app's appearance at the window, before the screen is built, so an editor
                // shown first already follows Light or Dark (see PreludeAppearance)
                PreludeAppearance.apply(mutation.state.appearance, to: content.view)
                if activation {
                    try model.apply(mutation, activation: true)
                    removeOverlay()
                    let screen = PreludeEditorController(state: mutation.state)
                    controller = screen
                    screen.canvasFrame = { [weak content, weak screen] in guard let web = content?.webView, let view = screen?.view else { return .zero }; return web.convert(web.bounds, to: view) }
                    screen.send = { [weak self, weak screen] command in
                        guard let self, self.controller === screen, self.model.ownerId == mutation.ownerId,
                              let request = self.model.request(command), let id = request["requestId"] as? String else { return nil }
                        self.notifyListeners("command", data: request)
                        return id
                    }
                    screen.geometryChanged = { [weak self] insets in
                        guard let self, var reply = self.model.acknowledgement else { return }
                        reply["insets"] = insets; self.notifyListeners("presentation", data: reply)
                    }
                    content.addChild(screen)
                    content.view.addSubview(screen.view)
                    // Capacitor nests WKWebView; inserting at index zero would put
                    // acknowledged controls behind its opaque hosting view. A form is a
                    // presented sheet, above all of this; only the clear view that holds the
                    // canvas while it is up lives here, and these controls stay under it.
                    if let blocker = content.editorFormsPlugin.blocker, blocker.superview === content.view {
                        content.view.insertSubview(screen.view, belowSubview: blocker)
                    }
                     screen.view.translatesAutoresizingMaskIntoConstraints = false
                    NSLayoutConstraint.activate([screen.view.leadingAnchor.constraint(equalTo: content.view.leadingAnchor), screen.view.trailingAnchor.constraint(equalTo: content.view.trailingAnchor), screen.view.topAnchor.constraint(equalTo: content.view.topAnchor), screen.view.bottomAnchor.constraint(equalTo: content.view.bottomAnchor)])
                    screen.didMove(toParent: content)
                } else {
                    try model.apply(mutation, activation: false)
                    controller?.apply(mutation.state)
                }
                controller?.overrideUserInterfaceStyle = mutation.state.appearance == "dark" ? .dark : mutation.state.appearance == "light" ? .light : .unspecified
                content.view.layoutIfNeeded()
                let active = controller?.view.window != nil
                call.resolve(["ownerId": mutation.ownerId, "revision": mutation.revision, "surfaceId": mutation.state.surfaceId, "active": active, "insets": controller?.insets ?? ["top": 0, "right": 0, "bottom": 0, "left": 0]])
            } catch let error as EditorFormsError { call.reject("Obsolete Editor forms request", error.rawValue) }
            catch { call.reject("Invalid Editor forms request", EditorFormsError.invalid.rawValue) }
        }
    }
    @objc func deactivate(_ call: CAPPluginCall) {
        let raw = call.options as? [String: Any] ?? [:]
        guard EditorWire.shape(["ownerId": EditorFormsWire.uuid])(raw), let owner = raw["ownerId"] as? String else { call.reject("Invalid Editor forms owner", EditorFormsError.invalid.rawValue); return }
        DispatchQueue.main.async { [self] in
            if model.deactivate(owner) { removeOverlay() }
            call.resolve()
        }
    }
    @objc func complete(_ call: CAPPluginCall) {
        let raw = call.options as? [String: Any] ?? [:]
        // Validation and PNG limits are checked before any controller changes.
        let lifecycle = token()
        DispatchQueue.main.async { [self] in
            guard lifecycle == token(), !tornDown else { call.reject("Editor forms renderer replaced", EditorFormsError.owner.rawValue); return }
            do { if let (id, result) = try model.complete(raw) { controller?.complete(id, result) }; call.resolve() }
            catch let error as EditorFormsError { call.reject("Invalid Editor forms result", error.rawValue) }
            catch { call.reject("Invalid Editor forms result", EditorFormsError.invalid.rawValue) }
        }
    }
    public override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        if navigationAction.targetFrame?.isMainFrame == true {
            let target = navigationAction.request.url, current = webView?.url
            var a = target.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }
            var b = current.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }
            a?.fragment = nil; b?.fragment = nil
            if target == nil || current == nil || target?.fragment == current?.fragment || a != b || navigationAction.navigationType == .reload { rendererWillReload() }
        }
        return nil // Keep Capacitor's delegate and navigation policy.
    }
    func rendererWillReload() {
        precondition(Thread.isMainThread)
        lock.lock(); generation &+= 1; lock.unlock()
        if var reply = model.acknowledgement { reply["active"] = false; notifyListeners("presentation", data: reply) }
        model.invalidate(); removeOverlay()
    }
    func controllerDidTearDown() { tornDown = true; rendererWillReload(); loading = nil; content = nil }
    private func removeOverlay() {
        guard let controller else { return }
        controller.invalidate(); controller.overrideUserInterfaceStyle = .unspecified
        controller.willMove(toParent: nil); controller.view.removeFromSuperview(); controller.removeFromParent()
        self.controller = nil
    }
}
