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

@objc(PreludeEditorFormsPlugin)
public final class PreludeEditorFormsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeEditorFormsPlugin"
    public let jsName = "PreludeEditorForms"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "activate", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "deactivate", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "complete", returnType: CAPPluginReturnPromise)]
    let model = PreludeEditorFormsModel()
    private weak var content: PreludeViewController?
    private(set) var controller: PreludeEditorFormsController?
    /// The sheet the form is shown in, and the clear view that keeps the editor
    /// from taking touches above a medium sheet while the form is up.
    private var sheet: UINavigationController?
    private(set) var blocker: UIView?
    /// Sheets still animating away. A new form waits for them, as UIKit cannot
    /// present from a controller that is mid-dismissal.
    private var dismissals = 0
    private var queued: UINavigationController?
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
        let mutation: EditorFormsMutation
        do { mutation = try EditorFormsMutation(call.options as? [String: Any] ?? [:]) }
        catch { call.reject("Invalid Editor forms payload", EditorFormsError.invalid.rawValue); return }
        let lifecycle = token()
        DispatchQueue.main.async { [self] in
            guard lifecycle == token(), !tornDown, let content else { call.reject("Editor forms controller or renderer replaced", EditorFormsError.owner.rawValue); return }
            do {
                // Unsupported presentation acquires no overlay, and explicitly keeps fallback.
                guard mutation.state.draft.open, content.navigationController is PreludeNavigationController, content.viewIfLoaded?.window != nil, content.webView?.isLoading == false else {
                    if activation { try model.apply(mutation, activation: true) }
                    else { try model.apply(mutation, activation: false) }
                    removeOverlay()
                    call.resolve(["ownerId": mutation.ownerId, "revision": mutation.revision, "draftId": mutation.state.draft.draftId, "active": false, "sheet": 0]); return
                }
                // The app's appearance at the window, before the sheet is built, so a form shown
                // first already follows Light or Dark (see PreludeAppearance)
                PreludeAppearance.apply(mutation.state.appearance, to: content.view)
                if activation {
                    try model.apply(mutation, activation: true)
                    removeOverlay()
                    let screen = PreludeEditorFormsController(state: mutation.state)
                    controller = screen
                    screen.send = { [weak self, weak screen] command in
                        guard let self, self.controller === screen, self.model.ownerId == mutation.ownerId,
                              let request = self.model.request(command), let id = request["requestId"] as? String else { return nil }
                        self.notifyListeners("command", data: request)
                        return id
                    }
                    screen.sheetSettled = { [weak self, weak screen] in
                        guard let self, self.controller === screen, var reply = self.model.acknowledgement else { return }
                        reply["sheet"] = self.coveredHeight(); self.notifyListeners("presentation", data: reply)
                    }
                    let nav = screen.makeSheet(); sheet = nav
                    let block = UIView(); block.backgroundColor = .clear; block.isAccessibilityElement = false; block.accessibilityElementsHidden = true
                    content.view.addSubview(block); block.frame = content.view.bounds; block.autoresizingMask = [.flexibleWidth, .flexibleHeight]; blocker = block
                    nav.overrideUserInterfaceStyle = style(mutation.state.appearance)
                    if dismissals > 0 { queued = nav } else { present(nav, from: content) }
                } else {
                    try model.apply(mutation, activation: false)
                    controller?.apply(mutation.state)
                }
                sheet?.overrideUserInterfaceStyle = style(mutation.state.appearance)
                let active = sheet != nil && (queued === sheet || sheet?.presentingViewController != nil)
                if !active { removeOverlay(animated: false) }
                call.resolve(["ownerId": mutation.ownerId, "revision": mutation.revision, "draftId": mutation.state.draft.draftId, "active": active, "sheet": active ? coveredHeight() : 0])
            } catch let error as EditorFormsError { call.reject("Obsolete Editor forms request", error.rawValue) }
            catch { call.reject("Invalid Editor forms request", EditorFormsError.invalid.rawValue) }
        }
    }
    @objc func deactivate(_ call: CAPPluginCall) {
        let raw = call.options as? [String: Any] ?? [:]
        guard EditorFormsWire.shape(["ownerId": EditorFormsWire.uuid])(raw), let owner = raw["ownerId"] as? String else { call.reject("Invalid Editor forms owner", EditorFormsError.invalid.rawValue); return }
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
    /// How far up from the foot of the web view the presented sheet reaches, in points: what
    /// the page keeps the form's subject above. Zero until the sheet is on screen.
    func coveredHeight() -> Double {
        guard let nav = sheet, nav.presentingViewController != nil, !nav.isBeingDismissed,
              let web = content?.webView, web.window != nil, nav.view.window === web.window else { return 0 }
        return Double(Self.covered(by: nav.view.convert(nav.view.bounds, to: web), in: web.bounds))
    }
    /// The height of `bounds` a sheet with this frame covers from the foot, whole points.
    static func covered(by sheet: CGRect, in bounds: CGRect) -> CGFloat {
        guard !sheet.isNull, !sheet.isEmpty, sheet.minY < bounds.maxY else { return 0 }
        return (bounds.maxY - max(bounds.minY, sheet.minY)).rounded()
    }
    private func style(_ appearance: String) -> UIUserInterfaceStyle { appearance == "dark" ? .dark : appearance == "light" ? .light : .unspecified }
    /// Presents over whatever already sits on the navigation controller, so a
    /// form opened from a panel's sheet still shows.
    private func present(_ nav: UINavigationController, from content: PreludeViewController) {
        var host: UIViewController = content.navigationController ?? content
        while let next = host.presentedViewController, !next.isBeingDismissed { host = next }
        host.present(nav, animated: true)
    }
    func rendererWillReload() {
        precondition(Thread.isMainThread)
        lock.lock(); generation &+= 1; lock.unlock()
        if var reply = model.acknowledgement { reply["active"] = false; notifyListeners("presentation", data: reply) }
        model.invalidate(); removeOverlay(animated: false)
    }
    func controllerDidTearDown() { tornDown = true; rendererWillReload(); loading = nil; content = nil }
    private func removeOverlay(animated: Bool = true) {
        controller?.invalidate(); controller = nil
        blocker?.removeFromSuperview(); blocker = nil
        guard let nav = sheet else { return }
        sheet = nil
        if queued === nav { queued = nil; return }
        guard nav.presentingViewController != nil else { return }
        dismissals += 1
        let finish = { [weak self] in
            guard let self else { return }
            self.dismissals -= 1
            // The sheet took the keyboard from the page; give it back so the editor's keys work again.
            if self.dismissals == 0, self.sheet == nil, let web = self.content?.webView, web.window != nil { web.becomeFirstResponder() }
            if self.dismissals == 0, let next = self.queued, next === self.sheet, let content = self.content { self.queued = nil; self.present(next, from: content) }
        }
        if nav.isBeingPresented, let coordinator = nav.transitionCoordinator {
            coordinator.animate(alongsideTransition: nil) { _ in nav.dismiss(animated: animated, completion: finish) }
        } else { nav.dismiss(animated: animated, completion: finish) }
    }
}
