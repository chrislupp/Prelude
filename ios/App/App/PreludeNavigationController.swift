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

/// A permanent container for one Capacitor child. React owns all route changes.
final class PreludeNavigationController: UINavigationController {
    override func viewDidLoad() {
        super.viewDidLoad()
        setNavigationBarHidden(true, animated: false)
        setToolbarHidden(true, animated: false)
        interactivePopGestureRecognizer?.isEnabled = false
    }

    override var childForStatusBarStyle: UIViewController? { topViewController }
    override var childForStatusBarHidden: UIViewController? { topViewController }
    override var preferredStatusBarUpdateAnimation: UIStatusBarAnimation {
        topViewController?.preferredStatusBarUpdateAnimation ?? super.preferredStatusBarUpdateAnimation
    }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        topViewController?.supportedInterfaceOrientations ?? super.supportedInterfaceOrientations
    }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation {
        topViewController?.preferredInterfaceOrientationForPresentation ?? super.preferredInterfaceOrientationForPresentation
    }
    override var shouldAutorotate: Bool { topViewController?.shouldAutorotate ?? super.shouldAutorotate }
}

/// The app's own Light / Dark / System choice, applied once at the window.
///
/// Every native view and everything presented from one — sheets, alerts,
/// menus, the bars the system draws in the strip — inherits the window's
/// style, so setting it there is the one place a choice of Dark on a Light
/// system has to be made. A screen that set it on itself left the navigation
/// bar, its back button and the alerts following the system instead.
///
/// Each native screen hands the mode it was given on every update, so a change
/// made in Settings reaches the window as soon as Settings publishes it. It is
/// never reset when a screen goes: the next screen carries the same choice.
enum PreludeAppearance {
    static func style(_ mode: String) -> UIUserInterfaceStyle {
        mode == "dark" ? .dark : mode == "light" ? .light : .unspecified
    }

    static func apply(_ mode: String, to view: UIView?) {
        guard let window = view?.window else { return }
        let next = style(mode)
        if window.overrideUserInterfaceStyle != next { window.overrideUserInterfaceStyle = next }
    }
}

/// The way back, and a screen's own actions, as bar items in the navigation bar
/// Home's actions stand in.
///
/// The system draws them as it draws Home's: at the head of the vertical bar on
/// iPhone Duo, in the top bar on another phone. Every screen puts its way back
/// first, with the same symbol, so it is in one place everywhere; a screen with
/// a detail pushed uses the same control to go back one level.
enum PreludeStripItems {
    /// The way back: the same symbol, title and shape on every screen.
    static func back(label: String, identifier: String, action: @escaping () -> Void) -> UIBarButtonItem {
        let item = UIBarButtonItem(title: "Back", image: UIImage(systemName: "chevron.backward"), primaryAction: UIAction(title: "Back") { _ in action() })
        item.accessibilityLabel = label
        item.accessibilityIdentifier = identifier
        if #available(iOS 27.1, *) { item.axisBehavior = .verticalPreferred }
        return item
    }

    /// A symbol-only action with the title an assistive technology reads.
    static func action(title: String, symbol: String, identifier: String, action: @escaping () -> Void) -> UIBarButtonItem {
        let item = UIBarButtonItem(title: title, image: UIImage(systemName: symbol), primaryAction: UIAction(title: title) { _ in action() })
        item.accessibilityLabel = title
        item.accessibilityIdentifier = identifier
        if #available(iOS 27.1, *) { item.axisBehavior = .verticalPreferred }
        return item
    }

    /// Stands `back` first and `actions` under it on `host`, and shows the bar.
    static func install(back: UIBarButtonItem, actions: [UIBarButtonItem], on host: UIViewController?) {
        guard let host else { return }
        host.navigationItem.hidesBackButton = true
        host.navigationItem.leftBarButtonItem = back
        if #available(iOS 16.0, *) {
            host.navigationItem.trailingItemGroups = actions.isEmpty ? [] : [UIBarButtonItemGroup(barButtonItems: actions, representativeItem: nil)]
        } else { host.navigationItem.rightBarButtonItems = actions.reversed() }
        reveal(on: host)
    }

    /// Takes away only what `install` put there, leaving whatever a later screen has stood in the bar.
    static func remove(back: UIBarButtonItem, actions: [UIBarButtonItem], from host: UIViewController?) {
        guard let host else { return }
        if host.navigationItem.leftBarButtonItem === back { host.navigationItem.leftBarButtonItem = nil }
        if #available(iOS 16.0, *) {
            let groups = host.navigationItem.trailingItemGroups
            if !actions.isEmpty, groups.count == 1, groups[0].barButtonItems.elementsEqual(actions, by: ===) { host.navigationItem.trailingItemGroups = [] }
        } else if let items = host.navigationItem.rightBarButtonItems, items.elementsEqual(actions.reversed(), by: ===) {
            host.navigationItem.rightBarButtonItems = nil
        }
        if !occupied(host) { host.navigationController?.setNavigationBarHidden(true, animated: false) }
    }

    /// Whether anything still stands in the bar.
    static func occupied(_ host: UIViewController) -> Bool {
        var any = host.navigationItem.leftBarButtonItem != nil || !(host.navigationItem.rightBarButtonItems?.isEmpty ?? true)
        if #available(iOS 16.0, *) { any = any || !host.navigationItem.trailingItemGroups.isEmpty }
        return any
    }

    /// Home hides the bar as it goes, which can land after a screen has shown it.
    static func reveal(on host: UIViewController?) {
        guard let nav = host?.navigationController, nav.isNavigationBarHidden else { return }
        nav.setNavigationBarHidden(false, animated: false)
    }
}

/// The questions the shell asks with its own alert, in place of the web view's
/// "Cancel / OK" `window.confirm`. The words are built here; only the diagram's
/// name arrives from the page. The decision stays with the page's guard.
enum PreludeDialogRequest: Equatable {
    case unsavedChanges(name: String)
    case discardRecovery(name: String)

    init?(_ raw: [String: Any]) {
        guard raw.count == 2, let kind = raw["kind"] as? String, let name = raw["name"] as? String, name.utf16.count <= 500 else { return nil }
        let shown = name.trimmingCharacters(in: .whitespacesAndNewlines)
        switch kind {
        case "unsavedChanges": self = .unsavedChanges(name: shown)
        case "discardRecovery": self = .discardRecovery(name: shown)
        default: return nil
        }
    }

    struct Choice: Equatable { let title: String; let style: UIAlertAction.Style; let answer: String }

    var title: String {
        switch self {
        case .unsavedChanges(let name): return name.isEmpty ? "Save changes before closing?" : "Save changes to “\(name)” before closing?"
        case .discardRecovery(let name): return name.isEmpty ? "Discard the recovered changes?" : "Discard the recovered changes to “\(name)”?"
        }
    }

    var message: String {
        switch self {
        case .unsavedChanges: return "If you don’t save, your changes will be lost."
        case .discardRecovery: return "This can’t be undone."
        }
    }

    /// In the order they are added. Save is the preferred action, so Return answers it;
    /// Cancel is the cancel action, so Escape answers it.
    var choices: [Choice] {
        switch self {
        case .unsavedChanges:
            return [Choice(title: "Save", style: .default, answer: "save"),
                    Choice(title: "Discard Changes", style: .destructive, answer: "discard"),
                    Choice(title: "Cancel", style: .cancel, answer: "cancel")]
        case .discardRecovery:
            return [Choice(title: "Discard", style: .destructive, answer: "discard"),
                    Choice(title: "Cancel", style: .cancel, answer: "cancel")]
        }
    }

    /// The alert, answering exactly once with one of `choices`' answers.
    func alert(answer: @escaping (String) -> Void) -> UIAlertController {
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.view.accessibilityIdentifier = "prelude.dialog"
        var answered = false
        for choice in choices {
            let action = UIAlertAction(title: choice.title, style: choice.style) { _ in
                guard !answered else { return }
                answered = true; answer(choice.answer)
            }
            alert.addAction(action)
            if choice.answer == "save" { alert.preferredAction = action }
        }
        return alert
    }
}

/// Presents `PreludeDialogRequest` alerts on the phone idiom. Off it (iPad) it
/// says it is unavailable, and the page keeps `window.confirm` as before.
@objc(PreludeDialogPlugin)
public final class PreludeDialogPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeDialogPlugin"
    public let jsName = "PreludeDialog"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]
    private weak var content: UIViewController?

    func attach(to content: UIViewController) { self.content = content }

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": PreludePresentationGate.isPhone])
    }

    @objc func ask(_ call: CAPPluginCall) {
        guard PreludePresentationGate.admits(call) else { return }
        guard let request = PreludeDialogRequest(call.options as? [String: Any] ?? [:]) else {
            call.reject("Invalid dialog request", "INVALID_ARGUMENT"); return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self, let content = self.content, content.viewIfLoaded?.window != nil else {
                call.unavailable("No window to present the dialog in"); return
            }
            var top: UIViewController = content.navigationController ?? content
            while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
            guard !(top is UIAlertController) else { call.unavailable("Another alert is showing"); return }
            top.present(request.alert { call.resolve(["choice": $0]) }, animated: true)
        }
    }
}
