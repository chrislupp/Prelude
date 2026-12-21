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

import XCTest
import UIKit
import WebKit
@testable import App

/// What the iPad shell adds to the web view it hosts: Tab forwarding, the menu
/// bar's responder chain, renderer recovery, and the bundled stylesheet's
/// selection rules.
@MainActor final class PreludeIPadTests: XCTestCase {
    // Use the scene's live bridge. Loading a fixture into a second controller
    // would replace Capacitor's initial navigation and bypass the app's Tab handler.
    private func harness() async throws -> (content: PreludeViewController, webView: WKWebView) {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let content = try XCTUnwrap(scene.windows.compactMap { $0.rootViewController as? PreludeViewController }.first)
        let webView = try XCTUnwrap(content.webView)
        try await until("Prelude did not render") {
            guard !webView.isLoading else { return false }
            return try await webView.evaluateJavaScript("!!document.getElementById('root')?.firstElementChild") as? Bool == true
        }
        return (content, webView)
    }

    private func until(_ message: String, _ check: () async throws -> Bool) async throws {
        for _ in 0..<200 { if try await check() { return }; try await Task.sleep(nanoseconds: 50_000_000) }
        XCTFail(message); throw NSError(domain: "PreludeIPadTests", code: 1)
    }

    private func find(_ view: UIView, _ id: String) -> UIView? {
        if view.accessibilityIdentifier == id { return view }
        return view.subviews.lazy.compactMap { self.find($0, id) }.first
    }

    func testBridgeLeavesTheNativePromptInPlaceAfterStartup() async throws {
        let host = try await harness()
        let nativePrompt = try await host.webView.evaluateJavaScript(
            "Function.prototype.toString.call(window.prompt).includes('[native code]')"
        )
        XCTAssertEqual(nativePrompt as? Bool, true)
    }

    func testIPadTabCommandsReachTheFocusedWebField() async throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "Tab forwarding is claimed on iPad only")
        let host = try await harness()
        let web = host.webView
        // The first-run tour traps Tab outside dialogs. Give the test fields
        // their own modal focus scope on both fresh and returning launches.
        _ = try await web.evaluateJavaScript("""
            {
                const fields = document.createElement('dialog')
                fields.id = 'tab-fixture'
                fields.innerHTML = '<input id="test-name"><input id="test-id">'
                document.body.append(fields)
                fields.showModal()
                fields.dataset.keydowns = '0'
                fields.addEventListener('keydown', event => {
                    if (event.key === 'Tab' && event.target === document.activeElement && event.cancelable)
                        fields.dataset.keydowns = String(Number(fields.dataset.keydowns) + 1)
                })
            }
            """)
        defer { web.evaluateJavaScript("document.getElementById('tab-fixture')?.remove()", completionHandler: nil) }
        // Wait for the web view to accept focus before sending a hardware key.
        try await until("The first field did not take focus") {
            try await web.evaluateJavaScript("""
                document.getElementById('test-name').focus()
                document.activeElement.id === 'test-name'
                """) as? Bool == true
        }
        for (modifiers, destination) in [(UIKeyModifierFlags(), "test-id"), (.shift, "test-name")] {
            let command = try XCTUnwrap(web.keyCommands?.first { $0.input == "\t" && $0.modifierFlags == modifiers })
            XCTAssertTrue(command.wantsPriorityOverSystemBehavior)
            let action = try XCTUnwrap(command.action)
            XCTAssertTrue(UIApplication.shared.sendAction(action, to: web, from: command, for: nil))
            // forwardTab dispatches into WebKit asynchronously.
            try await until("Tab did not focus \(destination)") {
                try await web.evaluateJavaScript("document.activeElement.id") as? String == destination
            }
        }
        let count = try await web.evaluateJavaScript("Number(document.getElementById('tab-fixture').dataset.keydowns)")
        XCTAssertEqual(count as? Int, 2)
    }

    func testMenuCommandsReachTheControllerBehindTheWebView() async throws {
        let host = try await harness()
        let menu = PreludeMenuModel.shared
        let enabled = menu.enabled
        let checked = menu.checked
        defer { menu.setState(enabled: enabled, checked: checked) }
        menu.setState(enabled: ["new"], checked: [])
        let command = UICommand(title: "New", action: PreludeMenuModel.action, propertyList: "new")
        XCTAssertTrue(host.webView.target(forAction: PreludeMenuModel.action, withSender: command) as? PreludeViewController === host.content)
    }

    func testAReloadCoversThePageUntilTheRendererIsBack() async throws {
        let host = try await harness()
        XCTAssertNil(find(host.content.view, "native-renderer-recovery"))
        host.webView.reload()
        XCTAssertNotNil(find(host.content.view, "native-renderer-recovery"))
        try await until("Recovery cover did not clear after reload") {
            self.find(host.content.view, "native-renderer-recovery") == nil
        }
    }

    // Exercise the bundled stylesheet in WebKit, including the iPad long-press callout.
    func testCanvasAndMenuLabelsDoNotStartTextSelection() async throws {
        let sheets = try XCTUnwrap(Bundle.main.urls(forResourcesWithExtension: "css", subdirectory: "public/assets"))
        XCTAssertFalse(sheets.isEmpty)
        let css = try sheets.map { try String(contentsOf: $0, encoding: .utf8) }.joined(separator: "\n")
        let web = WKWebView()
        web.loadHTMLString("""
            <style>\(css)</style>
            <svg class="touch-canvas"><g><text>Wing</text></g></svg>
            <div role="menu"><span>Library</span><button>Open</button></div>
            <input value="Wing"><textarea>Notes</textarea><p class="select-text">Origin</p>
            """, baseURL: nil)
        try await until("Selection fixture did not load") { !web.isLoading }
        let result = try await web.evaluateJavaScript("""
            Object.fromEntries(["text", "[role=menu] span", "button", "input", "textarea", ".select-text"].map(selector => {
                const style = getComputedStyle(document.querySelector(selector))
                return [selector, [style.webkitUserSelect, style.webkitTouchCallout]]
            }))
            """)
        let styles = try XCTUnwrap(result as? [String: [String]])
        for selector in ["text", "[role=menu] span", "button"] {
            XCTAssertEqual(styles[selector], ["none", "none"], selector)
        }
        for selector in ["input", "textarea", ".select-text"] {
            XCTAssertEqual(styles[selector], ["text", "default"], selector)
        }
    }
}
