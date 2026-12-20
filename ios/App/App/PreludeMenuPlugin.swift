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

/// One entry of the menu, as the renderer describes it (src/utils/appMenu.ts).
struct PreludeMenuEntry {
    let id: String
    let title: String
    /// The key equivalent, if any.
    let input: String?
    let modifiers: UIKeyModifierFlags
    /// Opened here rather than sent back as a command.
    let url: URL?
}

struct PreludeMenuGroup {
    /// app, file, view, help — the system's own menus — or a menu of its own.
    let placement: String
    let title: String
    let sections: [[PreludeMenuEntry]]
}

/// What the menu bar shows, and which of its commands apply right now.
///
/// The renderer owns all of it: the commands, their shortcuts, and when each
/// one does anything. This side only draws the menus and reports back what was
/// chosen, so a command can't be offered here that the page doesn't handle.
final class PreludeMenuModel {
    static let shared = PreludeMenuModel()

    private(set) var groups: [PreludeMenuGroup] = []
    private(set) var urls: [String: URL] = [:]
    private(set) var enabled: Set<String> = []
    private(set) var checked: Set<String> = []

    func setGroups(_ groups: [PreludeMenuGroup]) {
        self.groups = groups
        var urls: [String: URL] = [:]
        for entry in groups.flatMap({ $0.sections.flatMap { $0 } }) {
            if let url = entry.url { urls[entry.id] = url }
        }
        self.urls = urls
    }

    func setState(enabled: Set<String>, checked: Set<String>) {
        self.enabled = enabled
        self.checked = checked
    }

    /// Whether a command can run. A disabled command is also passed over when
    /// its key is pressed, so the key reaches the page — which is what lets a
    /// text field keep the letters the single-key commands are bound to.
    func canPerform(_ id: String) -> Bool {
        urls[id] != nil || enabled.contains(id)
    }

    // MARK: Building

    static let action = #selector(PreludeViewController.performPreludeMenuCommand(_:))

    /// Called from the app delegate's buildMenu(with:). Before the renderer has
    /// described anything it only tidies the system menus.
    func build(into builder: UIMenuBuilder) {
        // System menus with nothing to act on here. Find also has to go for
        // its key equivalents: Find Next and Find Previous are ⌘G and ⇧⌘G,
        // which are Group and Partition, and the first command bound to a
        // chord is the only one the system runs. Open is replaced by the
        // renderer's, which knows where diagrams live.
        builder.remove(menu: .format)
        builder.remove(menu: .find)
        builder.remove(menu: .toolbar)
        builder.remove(menu: .sidebar)
        if !groups.isEmpty { builder.remove(menu: .open) }

        var lastOwnMenu: UIMenu.Identifier = .view
        for group in groups {
            let sections = group.sections.map { section in
                UIMenu(title: "", options: .displayInline, children: section.map(element))
            }
            let inline = UIMenu(title: "", options: .displayInline, children: sections)
            switch group.placement {
            case "app":
                // Settings replaces the system's, which would open the Settings app.
                if builder.menu(for: .preferences) != nil {
                    builder.replace(menu: .preferences, with: inline)
                } else {
                    builder.insertChild(inline, atStartOfMenu: .application)
                }
            case "file":
                insert(inline, atStartOf: .file, titled: "File", into: builder, after: &lastOwnMenu)
            case "view":
                insert(inline, atStartOf: .view, titled: "View", into: builder, after: &lastOwnMenu)
            case "help":
                insert(inline, atStartOf: .help, titled: "Help", into: builder, after: &lastOwnMenu)
            default:
                let identifier = UIMenu.Identifier("com.clupp.prelude.menu.\(group.placement)")
                let menu = UIMenu(title: group.title, identifier: identifier, children: sections)
                builder.insertSibling(menu, afterMenu: lastOwnMenu)
                lastOwnMenu = identifier
            }
        }
    }

    /// Adds to a system menu, or stands in for it where this system has none.
    private func insert(
        _ menu: UIMenu,
        atStartOf parent: UIMenu.Identifier,
        titled title: String,
        into builder: UIMenuBuilder,
        after lastOwnMenu: inout UIMenu.Identifier
    ) {
        if builder.menu(for: parent) != nil {
            builder.insertChild(menu, atStartOfMenu: parent)
            return
        }
        let identifier = UIMenu.Identifier("com.clupp.prelude.menu.\(title.lowercased())")
        builder.insertSibling(UIMenu(title: title, identifier: identifier, children: menu.children), afterMenu: lastOwnMenu)
        lastOwnMenu = identifier
    }

    private func element(_ entry: PreludeMenuEntry) -> UIMenuElement {
        guard let input = entry.input else {
            return UICommand(title: entry.title, action: Self.action, propertyList: entry.id)
        }
        return UIKeyCommand(
            title: entry.title,
            action: Self.action,
            input: input,
            modifierFlags: entry.modifiers,
            propertyList: entry.id
        )
    }
}

/**
 * The renderer's side of the menu bar: it describes the menus once and reports
 * which commands apply as the page changes; commands come back as "command"
 * events carrying the chosen id.
 */
@objc(PreludeMenuPlugin)
public class PreludeMenuPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeMenuPlugin"
    public let jsName = "PreludeMenu"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setMenu", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setState", returnType: CAPPluginReturnPromise)
    ]

    @objc func setMenu(_ call: CAPPluginCall) {
        guard let raw = call.getArray("menu") as? [JSObject] else {
            call.reject("setMenu needs a menu")
            return
        }
        let groups = raw.compactMap(Self.group)
        DispatchQueue.main.async {
            PreludeMenuModel.shared.setGroups(groups)
            UIMenuSystem.main.setNeedsRebuild()
            call.resolve()
        }
    }

    @objc func setState(_ call: CAPPluginCall) {
        let enabled = Set((call.getArray("enabled") as? [String]) ?? [])
        let checked = Set((call.getArray("checked") as? [String]) ?? [])
        DispatchQueue.main.async {
            PreludeMenuModel.shared.setState(enabled: enabled, checked: checked)
            UIMenuSystem.main.setNeedsRevalidate()
            call.resolve()
        }
    }

    /// A command chosen from the menu or by its key equivalent.
    func send(_ id: String) {
        notifyListeners("command", data: ["id": id])
    }

    private static func group(_ object: JSObject) -> PreludeMenuGroup? {
        guard let placement = object["placement"] as? String,
              let sections = object["sections"] as? [[JSObject]] else { return nil }
        return PreludeMenuGroup(
            placement: placement,
            title: object["title"] as? String ?? "",
            sections: sections.map { $0.compactMap(entry) }
        )
    }

    private static func entry(_ object: JSObject) -> PreludeMenuEntry? {
        guard let id = object["id"] as? String, let title = object["title"] as? String else { return nil }
        var modifiers: UIKeyModifierFlags = []
        for name in (object["modifiers"] as? [String]) ?? [] {
            switch name {
            case "command": modifiers.insert(.command)
            case "shift": modifiers.insert(.shift)
            case "alternate": modifiers.insert(.alternate)
            default: break
            }
        }
        // Only https links: the renderer is trusted, but a menu is no place
        // for a link into another app's URL scheme.
        let url = (object["url"] as? String).flatMap(URL.init(string:)).flatMap { $0.scheme == "https" ? $0 : nil }
        return PreludeMenuEntry(id: id, title: title, input: object["input"] as? String, modifiers: modifiers, url: url)
    }
}
