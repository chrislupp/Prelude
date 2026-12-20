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
    private struct Harness {
        let window: UIWindow
        let content: PreludeViewController
        let webView: WKWebView
        func close() {
            window.isHidden = true
            window.rootViewController = nil
        }
    }

    private func harness() async throws -> Harness {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        let content = PreludeViewController()
        window.rootViewController = content
        window.makeKeyAndVisible()
        content.view.layoutIfNeeded()
        let webView = try XCTUnwrap(content.webView)
        webView.loadHTMLString("""
        <!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"></head>
        <body><script>window.keydowns = 0; document.addEventListener('keydown', () => window.keydowns++);</script>Fixture</body></html>
        """, baseURL: URL(string: "capacitor://localhost"))
        let result = Harness(window: window, content: content, webView: webView)
        do {
            try await until("HTML fixture did not load") { !webView.isLoading }
        } catch {
            result.close()
            throw error
        }
        return result
    }

    private func until(_ message: String, _ check: () async throws -> Bool) async throws {
        for _ in 0..<200 { if try await check() { return }; try await Task.sleep(nanoseconds: 50_000_000) }
        XCTFail(message); throw NSError(domain: "PreludeIPadTests", code: 1)
    }

    private func find(_ view: UIView, _ id: String) -> UIView? {
        if view.accessibilityIdentifier == id { return view }
        return view.subviews.lazy.compactMap { self.find($0, id) }.first
    }

    func testIPadTabCommandsReachTheFocusedWebField() async throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "Tab forwarding is claimed on iPad only")
        let host = try await harness()
        defer { host.close() }
        let web = host.webView
        _ = try await web.evaluateJavaScript("""
            document.body.innerHTML = '<input id="name"><input id="id">'
            document.querySelector('#name').focus()
            document.addEventListener('keydown', event => {
                if (event.key !== 'Tab' || event.target !== document.activeElement || !event.cancelable) return
                event.preventDefault()
                document.querySelector(event.shiftKey ? '#name' : '#id').focus()
            })
            """)
        for (modifiers, destination) in [(UIKeyModifierFlags(), "id"), (.shift, "name")] {
            let command = try XCTUnwrap(web.keyCommands?.first { $0.input == "\t" && $0.modifierFlags == modifiers })
            XCTAssertTrue(command.wantsPriorityOverSystemBehavior)
            let action = try XCTUnwrap(command.action)
            XCTAssertTrue(UIApplication.shared.sendAction(action, to: web, from: command, for: nil))
            let focused = try await web.evaluateJavaScript("document.activeElement.id")
            XCTAssertEqual(focused as? String, destination)
        }
        let count = try await web.evaluateJavaScript("window.keydowns")
        XCTAssertEqual(count as? Int, 2)
    }

    func testMenuCommandsReachTheControllerBehindTheWebView() async throws {
        let host = try await harness()
        defer { host.close() }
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
        defer { host.close() }
        XCTAssertNil(find(host.content.view, "native-renderer-recovery"))
        host.webView.reload()
        XCTAssertNotNil(find(host.content.view, "native-renderer-recovery"))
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
