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

/// The bridge exposes only Home intentions and presentation. It owns no routes,
/// file operations, keyboard replay, or document state.
@objc(PreludeHomeControlsPlugin)
public final class PreludeHomeControlsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeHomeControlsPlugin"
    public let jsName = "PreludeHomeControls"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "activate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deactivate", returnType: CAPPluginReturnPromise)
    ]

    private let model = PreludeHomeControlsModel()
    private weak var content: PreludeViewController?
    private var loadingObservation: NSKeyValueObservation?
    private var messageHandler: PreludeHomeMessageHandler?
    private var probeQueued = false
    private var observedLayout: Layout?
    private var barsVisible = false
    private var transitioning = false
    private var transitionGeneration: UInt64 = 0
    private var tornDown = false
    // Capacitor invokes methods on its plugin queue. A reload can invalidate a
    // fully validated request before its main-thread mutation gets to run.
    private let lifecycleLock = NSLock()
    private var lifecycleGeneration: UInt64 = 0

    private func lifecycleToken() -> UInt64 {
        lifecycleLock.lock()
        defer { lifecycleLock.unlock() }
        return lifecycleGeneration
    }
    private static let world = WKContentWorld.world(name: "PreludeHomeControls")
    private static let handlerName = "preludeHomeLayout"
    private var container: PreludeNavigationController? { content?.navigationController as? PreludeNavigationController }

    func attach(to content: PreludeViewController) {
        precondition(Thread.isMainThread)
        self.content = content
        model.onPresentation = { [weak self] value in
            self?.notifyListeners("presentation", data: value.wire)
        }
        guard let webView = content.webView else { return }
        let handler = PreludeHomeMessageHandler { [weak self, weak webView] message in
            guard let self, message.frameInfo.isMainFrame, message.webView === webView,
                  let event = message.body as? String else { return }
            if event == "layout" { self.viewportBecameReady() }
        }
        messageHandler = handler
        let messages = webView.configuration.userContentController
        messages.add(handler, contentWorld: Self.world, name: Self.handlerName)
        // Event-driven readiness, including a late meta viewport and a keyboard
        // or window resize. This installs once before Capacitor's first load.
        messages.addUserScript(WKUserScript(source: """
        (() => {
          const send = value => window.webkit.messageHandlers.preludeHomeLayout.postMessage(value);
          const layout = () => send('layout');
          addEventListener('DOMContentLoaded', layout);
          addEventListener('load', layout);
          addEventListener('pageshow', layout);
          addEventListener('resize', layout);
          visualViewport?.addEventListener('resize', layout);
          visualViewport?.addEventListener('scroll', layout);
          const viewportNode = node => node.nodeType === Node.ELEMENT_NODE &&
            (node.matches('meta[name="viewport"]') || node.querySelector('meta[name="viewport"]'));
          new MutationObserver(records => {
            if (records.some(record => record.type === 'attributes'
              ? record.target.matches('meta[name="viewport"]') || record.oldValue === 'viewport'
              : [...record.addedNodes, ...record.removedNodes].some(viewportNode))) layout();
          }).observe(document.head || document.documentElement,
            {subtree: true, childList: true, attributes: true, attributeOldValue: true,
             attributeFilter: ['content', 'name']});
          layout();
        })();
        """, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: Self.world))
        loadingObservation = webView.observe(\.isLoading, options: [.old, .new]) { [weak self] webView, change in
            // WKWebView's documented KVO property also covers Capacitor's own
            // automatic reload after webContentProcessDidTerminate.
            precondition(Thread.isMainThread)
            if change.newValue == true && change.oldValue != true { self?.rendererWillReload() }
            else if !webView.isLoading { self?.viewportBecameReady() }
        }
    }

    /// Phone idiom only: see `PreludePresentationGate`. Off it nothing is acquired.
    @objc func activate(_ call: CAPPluginCall) {
        guard PreludePresentationGate.admits(call) else { return }
        mutate(call, activation: true)
    }
    @objc func update(_ call: CAPPluginCall) { mutate(call, activation: false) }

    private func mutate(_ call: CAPPluginCall, activation: Bool) {
        let mutation: PreludeHomeMutation
        do { mutation = try PreludeHomeMutation(call.options as? [String: Any] ?? [:]) }
        catch { call.reject("Invalid Home controls payload", PreludeHomeError.invalidArgument.rawValue); return }
        let lifecycle = lifecycleToken()
        DispatchQueue.main.async { [self] in
            guard lifecycle == lifecycleToken(), !tornDown, let content, content.webView != nil else {
                call.reject("Home controller or renderer was replaced", PreludeHomeError.staleOwner.rawValue)
                return
            }
            do {
                try model.begin(mutation, activation: activation) { result in
                    switch result {
                    case .success(let value): call.resolve(value.wire)
                    case .failure(let error): call.reject("Home controls mutation cancelled", error.rawValue)
                    }
                }
            } catch let error as PreludeHomeError {
                call.reject("Obsolete Home controls mutation", error.rawValue)
                return
            } catch {
                call.reject("Invalid Home controls payload", PreludeHomeError.invalidArgument.rawValue)
                return
            }
            guard container != nil, content.viewIfLoaded?.window != nil else {
                settleInactive()
                return
            }
            showBars()
            layoutDidChange(force: true)
        }
    }

    @objc func deactivate(_ call: CAPPluginCall) {
        let owner: String
        do { owner = try PreludeHomeMutation.deactivation(call.options as? [String: Any] ?? [:]) }
        catch { call.reject("Invalid Home controls owner", PreludeHomeError.invalidArgument.rawValue); return }
        DispatchQueue.main.async { [self] in
            if model.deactivate(owner) { hideBars() }
            call.resolve()
        }
    }

    // This public Capacitor hook observes main-frame document navigation without
    // taking over its delegate or altering its security/navigation decision.
    // HashRouter changes are same-document navigation and keep the live owner.
    public override func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        if navigationAction.targetFrame?.isMainFrame == true {
            let target = navigationAction.request.url
            let current = webView?.url
            let sameDocument: Bool
            if let target, let current, target.fragment != current.fragment {
                var a = URLComponents(url: target, resolvingAgainstBaseURL: false)
                var b = URLComponents(url: current, resolvingAgainstBaseURL: false)
                a?.fragment = nil
                b?.fragment = nil
                sameDocument = a == b && navigationAction.navigationType != .reload
            } else { sameDocument = false }
            if !sameDocument { rendererWillReload() }
        }
        return nil
    }

    func rendererWillReload() {
        precondition(Thread.isMainThread)
        lifecycleLock.lock()
        lifecycleGeneration &+= 1
        lifecycleLock.unlock()
        model.invalidate()
        hideBars()
    }

    func controllerDidTearDown() {
        precondition(Thread.isMainThread)
        tornDown = true
        rendererWillReload()
        loadingObservation = nil
        content?.webView?.configuration.userContentController.removeScriptMessageHandler(
            forName: Self.handlerName, contentWorld: Self.world)
        messageHandler = nil
        content = nil
    }

    func transitionWillBegin() -> UInt64 {
        transitionGeneration &+= 1
        transitioning = true
        model.layoutChanged()
        return transitionGeneration
    }

    func transitionDidEnd(_ generation: UInt64) {
        guard generation == transitionGeneration, transitioning else { return }
        transitioning = false
        viewportBecameReady()
    }

    func layoutDidChange(force: Bool = false) {
        precondition(Thread.isMainThread)
        let next = layout()
        // UIKit may lay out unchanged geometry while WebKit is evaluating.
        // Those passes must not starve a valid pending acknowledgement or
        // create an evaluate/layout feedback loop.
        guard force || next != observedLayout else { return }
        observedLayout = next
        model.layoutChanged()
        guard model.current != nil, barsVisible, !transitioning else { return }
        queueProbe()
    }

    func viewportBecameReady() {
        precondition(Thread.isMainThread)
        guard model.current != nil, !tornDown, !transitioning else { return }
        guard content?.viewIfLoaded?.window != nil, container != nil else {
            settleInactive()
            return
        }
        if !barsVisible { showBars() }
        layoutDidChange(force: true)
    }

    private func showBars() {
        guard let current = model.current, let content, let container else { return }
        container.loadViewIfNeeded()
        // At the window, so the bars, menus and alerts follow the app's choice too
        PreludeAppearance.apply(current.appearance.rawValue, to: content.view)
        let items = PreludeHomeCommand.allCases.map { command -> UIBarButtonItem in
            let owner = current.ownerId
            let action = UIAction(title: command.title, image: UIImage(systemName: command.symbol)) { [weak self] _ in
                guard let self, let payload = self.model.command(command, owner: owner) else { return }
                self.notifyListeners("command", data: payload)
            }
            let item = UIBarButtonItem(primaryAction: action)
            item.title = command.title
            item.accessibilityLabel = command.title
            item.accessibilityIdentifier = "prelude.home.\(command.rawValue)"
            item.isEnabled = current.enabled.contains(command)
            if #available(iOS 27.0, *), command == .new { item.visibilityPriority = .high }
            // New is Home's one primary action: the system's prominent treatment marks it,
            // in the app's accent; Open and Library stay plain.
            if #available(iOS 26.0, *), command == .new { item.style = .prominent; item.tintColor = EditorAppearance.accentFill
                // The glyph in the fill's own ink, held to 4.5:1 against it, rather than white
                item.image = UIImage(systemName: command.symbol)?.withTintColor(EditorAppearance.onAccent, renderingMode: .alwaysOriginal) }
            if #available(iOS 27.1, *) { item.axisBehavior = .verticalPreferred }
            return item
        }
        barsVisible = true
        // The desktop's rail: New, Open and Library at the top, Settings at the foot. On the
        // Duo these bars are the head and the foot of the system strip.
        content.setToolbarItems([items[3]], animated: false)
        // New in a group of its own, so its prominent glass does not merge with the plain pair
        installed = Array(items.prefix(3))
        if #available(iOS 16.0, *) {
            content.navigationItem.trailingItemGroups = [UIBarButtonItemGroup(barButtonItems: [items[0]], representativeItem: nil),
                                                         UIBarButtonItemGroup(barButtonItems: [items[1], items[2]], representativeItem: nil)]
        } else { content.navigationItem.rightBarButtonItems = Array(items.prefix(3)).reversed() }
        content.navigationItem.hidesBackButton = true
        container.setNavigationBarHidden(false, animated: false)
        container.setToolbarHidden(false, animated: false)
        container.view.setNeedsLayout()
    }

    private func hideBars() {
        barsVisible = false
        content?.setToolbarItems(nil, animated: false)
        // Only Home's own items: the next screen may already have stood its way back
        // and actions in the bar, and the window keeps the app's appearance.
        let mine = installed
        installed = []
        if let content, !mine.isEmpty {
            if #available(iOS 16.0, *) {
                let groups = content.navigationItem.trailingItemGroups
                if groups.flatMap(\.barButtonItems).elementsEqual(mine, by: ===) { content.navigationItem.trailingItemGroups = [] }
            }
            if let items = content.navigationItem.rightBarButtonItems, items.elementsEqual(mine.reversed(), by: ===) {
                content.navigationItem.rightBarButtonItems = nil
            }
        }
        if let content, !PreludeStripItems.occupied(content) { container?.setNavigationBarHidden(true, animated: false) }
        container?.setToolbarHidden(true, animated: false)
    }
    private var installed: [UIBarButtonItem] = []

    private func settleInactive() {
        hideBars()
        model.layoutChanged()
        if let ticket = model.ticket { model.settle(ticket, active: false, insets: .zero) }
    }

    private struct Layout: Equatable {
        let bounds: CGRect
        let safe: CGRect
    }

    private func layout() -> Layout? {
        guard let content, let webView = content.webView, webView.window != nil else { return nil }
        return Layout(bounds: webView.bounds, safe: webView.convert(
            content.view.safeAreaLayoutGuide.layoutFrame, from: content.view))
    }

    private func queueProbe() {
        guard !probeQueued else { return }
        probeQueued = true
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.probeQueued = false
            self.probe()
        }
    }

    private func probe() {
        guard model.current != nil, barsVisible, !transitioning else { return }
        container?.view.layoutIfNeeded()
        content?.view.layoutIfNeeded()
        guard let ticket = model.ticket else { return }
        guard let webView = content?.webView, let sample = layout() else { settleInactive(); return }
        // WebKit can queue evaluation behind an unfinished document load.
        // Acknowledge web fallback immediately rather than wait indefinitely;
        // load/readiness events can promote this same owner once it is ready.
        guard !webView.isLoading else { settleInactive(); return }
        webView.evaluateJavaScript(PreludeHomeGeometry.script, in: nil, in: Self.world) { [weak self] result in
            guard let self, self.model.matches(ticket), self.barsVisible, !self.transitioning else { return }
            guard self.layout() == sample else { self.layoutDidChange(force: true); return }
            switch result {
            case .success(let raw):
                guard let viewport = raw as? [String: Any],
                      let insets = PreludeHomeGeometry.insets(bounds: sample.bounds, safe: sample.safe, viewport: viewport) else {
                    // Unsupported viewport mapping: keep ownership but return
                    // web fallback, with no native buttons left visible.
                    self.settleInactive()
                    return
                }
                self.model.settle(ticket, active: true, insets: insets)
            case .failure(let error):
                if (error as? WKError)?.code == .webContentProcessTerminated {
                    self.rendererWillReload()
                } else { self.settleInactive() }
            }
        }
    }

    deinit {
        loadingObservation?.invalidate()
        // Model destruction rejects any pending call, even if the controller
        // disappears before the weak asynchronous viewport callback returns.
    }
}

/// WKUserContentController retains its handler; the callback holds the plugin
/// weakly so controller/bridge teardown can always release and cancel it.
private final class PreludeHomeMessageHandler: NSObject, WKScriptMessageHandler {
    private let receive: (WKScriptMessage) -> Void
    init(_ receive: @escaping (WKScriptMessage) -> Void) { self.receive = receive }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        receive(message)
    }
}

/// Capacitor's supported webView factory supplies this subclass. Its termination
/// handler calls reload(); observing that public call cancels before a new page
/// can run, even when WebKit is unable to start another load. Delegates stay intact.
final class PreludeHomeWebView: WKWebView {
    // iPadOS can take Tab as a text-editing command before WebKit sends a
    // keydown. Claim just Tab and Shift+Tab on the web view's responder
    // chain. The focused field and the page still decide where focus goes.
    override var keyCommands: [UIKeyCommand]? {
        guard PreludePresentationGate.idiom == .pad else { return super.keyCommands }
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
