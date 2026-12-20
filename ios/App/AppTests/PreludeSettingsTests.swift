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
import Capacitor
import WebKit
@testable import App

@MainActor
final class PreludeSettingsTests: XCTestCase {
    private let ownerA = "11111111-1111-4111-8111-111111111111", ownerB = "33333333-3333-4333-8333-333333333333"
    private func fixture() throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "native-settings-transport", withExtension: "json"))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
    }
    private func rawState() throws -> [String: Any] { (try fixture()["activate"] as! [String: Any])["state"] as! [String: Any] }
    private func find(_ view: UIView, _ id: String) -> UIView? { if view.accessibilityIdentifier == id { return view }; return view.subviews.lazy.compactMap { self.find($0, id) }.first }
    func testFiniteContractCommandsAndMalformedPayloads() throws {
        let f = try fixture(), activation = f["activate"] as! [String: Any]
        _ = try SettingsMutation(activation)
        for command in f["commands"] as! [[String: Any]] { XCTAssertTrue(SettingsWire.command(command), String(describing: command)) }
        for edit: [String: Any] in [["ownerId": "../store"], ["revision": true], ["revision": 1.5], ["extra": 1]] { var invalid = activation; invalid.merge(edit) { _, n in n }; XCTAssertThrowsError(try SettingsMutation(invalid)) }
        var invalid = activation; var state = try rawState(); state["section"] = "unknown"; invalid["state"] = state; XCTAssertThrowsError(try SettingsMutation(invalid))
        XCTAssertFalse(SettingsWire.command(["kind": "back", "route": "/"])); XCTAssertFalse(SettingsWire.png("https://example.com/a.png")); XCTAssertFalse(SettingsWire.png(Data("<svg/>".utf8).base64EncodedString()))
        XCTAssertTrue(SettingsWire.result((f["complete"] as! [String: Any])["result"]!))
    }
    func testThemeRowsShowEveryThemesSwatchesAndMarkTheChosenOne() throws {
        let state = try SettingsWire.decode(SettingsState.self, try rawState())
        let screen = PreludeSettingsController(state: state); screen.loadViewIfNeeded()
        screen.view.frame = CGRect(x: 0, y: 0, width: 1024, height: 900); screen.view.layoutIfNeeded()
        defer { screen.invalidate() }
        let table = try XCTUnwrap(screen.view.subviews.compactMap { $0 as? UITableView }.first)
        var titles: [String] = []
        for section in 0..<table.numberOfSections { titles.append(table.dataSource?.tableView?(table, titleForHeaderInSection: section) ?? "") }
        XCTAssertTrue(titles.contains("Theme")); XCTAssertFalse(titles.contains("Palette"))
        let themeSection = try XCTUnwrap(titles.firstIndex(of: "Theme"))
        XCTAssertEqual(table.numberOfRows(inSection: themeSection), state.appearance.palettes.count)
        for row in 0..<table.numberOfRows(inSection: themeSection) {
            let cell = try XCTUnwrap(table.dataSource?.tableView(table, cellForRowAt: IndexPath(row: row, section: themeSection)))
            let id = state.appearance.palettes[row].id
            // OKLCH themes get swatches as Prelude's hex one does
            let swatches = try XCTUnwrap((cell.accessoryView as? UIStackView)?.arrangedSubviews.first as? UIStackView)
            XCTAssertEqual(swatches.arrangedSubviews.count, 4, id); XCTAssertTrue(swatches.arrangedSubviews.allSatisfy { $0.backgroundColor != nil }, id)
            // The mark keeps its slot when unchosen, so every row's swatches line up
            XCTAssertEqual(try XCTUnwrap(find(cell.accessoryView!, "prelude.settings.theme-check")).alpha, id == state.appearance.paletteId ? 1 : 0, id)
            cell.accessoryView?.layoutIfNeeded()
            XCTAssertEqual(swatches.arrangedSubviews.last?.bounds.width ?? 0, 14, accuracy: 0.5, id)
        }
        // The page and the selection follow the theme the web side sends
        XCTAssertEqual(screen.view.backgroundColor, EditorAppearance.page)
        XCTAssertNotNil(PreludeTheme.parse("#00b2a9")); XCTAssertNil(PreludeTheme.parse("oklch(0.5 0.1 200)")); XCTAssertNil(PreludeTheme.parse("#00b2a"))
        let red = try XCTUnwrap(settingsDisplayColor("oklch(0.628 0.2577 29.23)")); var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        red.getRed(&r, green: &g, blue: &b, alpha: &a); XCTAssertEqual(r, 1, accuracy: 0.02); XCTAssertEqual(g, 0, accuracy: 0.02); XCTAssertEqual(b, 0, accuracy: 0.02)
    }
    func testOwnerRevisionPendingRequestsAndStalePreview() throws {
        let f = try fixture(), m = PreludeSettingsModel(); var activation = f["activate"] as! [String: Any]
        try m.apply(SettingsMutation(activation), activation: true); XCTAssertThrowsError(try m.apply(SettingsMutation(activation), activation: false))
        let request = try XCTUnwrap(m.request(["kind": "preview", "subject": "current", "previewRevision": m.state!.style.preview.revision, "width": 640, "height": 480]))
        var complete = f["complete"] as! [String: Any]; complete["requestId"] = request["requestId"]
        var update = activation, state = try rawState(), style = state["style"] as! [String: Any], preview = style["preview"] as! [String: Any]
        preview["revision"] = m.state!.style.preview.revision + 1; style["preview"] = preview; state["style"] = style; state["revision"] = m.state!.revision + 1; update["revision"] = 2; update["state"] = state
        try m.apply(SettingsMutation(update), activation: false); XCTAssertNil(try m.complete(complete)?.1.preview); XCTAssertNil(try m.complete(complete))
        activation["ownerId"] = ownerB; try m.apply(SettingsMutation(activation), activation: true); XCTAssertFalse(m.deactivate(ownerA)); XCTAssertEqual(m.ownerId, ownerB)
        XCTAssertNil(try m.complete(complete)); m.invalidate(); XCTAssertNil(m.state)
    }
    private func show(_ form: UIViewController) throws -> UIWindow {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene); window.rootViewController = form; window.makeKeyAndVisible(); form.view.layoutIfNeeded()
        return window
    }
    func testDraftRapidEditsEchoRevisionAndCancelWaitsForDispatchedEdit() throws {
        var state = try rawState(); state["modal"] = ["kind": "preset", "id": "settings-1-1", "revision": 0, "name": "", "validation": "blank", "error": NSNull()]; state["presetDraft"] = state["modal"]
        let decoded = try SettingsWire.decode(SettingsState.self, state), form = SettingsDraftController(state: decoded, draft: decoded.modal!)
        var requests: [([String: Any], (SettingsResult?) -> Void)] = []
        form.send = { requests.append(($0, $1)) }; let window = try show(form); defer { window.isHidden = true; window.rootViewController = nil }
        let name = try XCTUnwrap(find(form.view, "prelude.settings.draft.name") as? UITextField)
        name.text = "A"; name.sendActions(for: .editingChanged); name.text = "AB"; name.sendActions(for: .editingChanged); name.text = "ABC"; name.sendActions(for: .editingChanged)
        XCTAssertEqual(requests.count, 1); XCTAssertEqual(requests[0].0["revision"] as? Double, 0)
        var draft = state["modal"] as! [String: Any]; draft["name"] = "A"; draft["revision"] = 1; draft["validation"] = NSNull(); state["modal"] = draft; state["presetDraft"] = draft; state["revision"] = decoded.revision + 1
        let next = try SettingsWire.decode(SettingsState.self, state)
        requests[0].1(SettingsResult(outcome: SettingsResult.Outcome(status: "applied", error: nil, navigation: nil), snapshot: next, preview: nil))
        XCTAssertEqual(name.text, "ABC", "Old snapshot cannot overwrite buffered text"); XCTAssertEqual(requests.count, 2); XCTAssertEqual(requests[1].0["name"] as? String, "AB"); XCTAssertEqual(requests[1].0["revision"] as? Double, 1)
        form.cancel(); XCTAssertEqual(requests.count, 2, "Cancel awaits only the dispatched edit, dropping queued text")
        draft["name"] = "AB"; draft["revision"] = 2; state["modal"] = draft; state["presetDraft"] = draft; state["revision"] = decoded.revision + 2
        requests[1].1(SettingsResult(outcome: SettingsResult.Outcome(status: "applied", error: nil, navigation: nil), snapshot: try SettingsWire.decode(SettingsState.self, state), preview: nil))
        XCTAssertEqual(requests.count, 3); XCTAssertEqual(requests[2].0["kind"] as? String, "cancel-preset"); XCTAssertEqual(requests[2].0["revision"] as? Double, 2); form.invalidate()
    }
    func testRejectedColorInputCannotCommitAndCanBeCorrectedOrCancelled() throws {
        for rejected: String in ["invalid", "unsent"] {
            var raw = try rawState()
            var color: [String: Any] = ["kind": "color", "id": "color-local", "revision": 0, "field": "explicit", "label": "Explicit", "original": "#ff0000", "current": "#ff0000", "rgb": ["r": 255, "g": 0, "b": 0], "cmyk": ["c": 0, "m": 100, "y": 100, "k": 0], "hsv": ["h": 0, "s": 1, "v": 1], "fieldRevision": "1", "owned": true]
            raw["modal"] = color
            let state = try SettingsWire.decode(SettingsState.self, raw)
            let form = SettingsDraftController(state: state, draft: state.modal!)
            var requests: [([String: Any], (SettingsResult?) -> Void)] = []
            form.send = { requests.append(($0, $1)) }; let window = try show(form); defer { window.isHidden = true; window.rootViewController = nil }
            let field = try XCTUnwrap(find(form.view, "prelude.settings.draft.hex") as? UITextField)
            let bar = try XCTUnwrap(form.view.subviews.compactMap { $0 as? UINavigationBar }.first)
            field.text = "not a color"; field.sendActions(for: .editingChanged)
            XCTAssertFalse(bar.topItem!.rightBarButtonItem!.isEnabled)
            let result = SettingsResult(outcome: SettingsResult.Outcome(status: "invalid", error: nil, navigation: nil), snapshot: state, preview: nil)
            requests[0].1(rejected == "unsent" ? nil : result)
            XCTAssertFalse(bar.topItem!.rightBarButtonItem!.isEnabled)
            XCTAssertEqual(field.text, "not a color")
            let table = try XCTUnwrap(form.view.subviews.compactMap { $0 as? UITableView }.first)
            let statusCell = table.dataSource!.tableView(table, cellForRowAt: IndexPath(row: 0, section: 5))
            let message = try XCTUnwrap(find(statusCell, "prelude.settings.draft.error") as? UILabel)
            XCTAssertFalse(message.isHidden); XCTAssertFalse(message.text?.isEmpty ?? true)
            let done = bar.topItem!.rightBarButtonItem!
            _ = form.perform(done.action)
            XCTAssertEqual(requests.count, 1, "Done cannot silently commit the older color")
            field.text = "#00ff00"; field.sendActions(for: .editingChanged)
            XCTAssertEqual(requests.count, 2)
            color["current"] = "#00ff00"; color["revision"] = 1
            raw["modal"] = color; raw["revision"] = state.revision + 1
            requests[1].1(SettingsResult(outcome: SettingsResult.Outcome(status: "applied", error: nil, navigation: nil), snapshot: try SettingsWire.decode(SettingsState.self, raw), preview: nil))
            XCTAssertTrue(bar.topItem!.rightBarButtonItem!.isEnabled)
            form.cancel(); XCTAssertEqual(requests.last?.0["kind"] as? String, "cancel-color")
            XCTAssertEqual(requests.last?.0["revision"] as? Double, 1); form.invalidate()
        }
    }
    private struct Harness {
        let window: UIWindow; let content: PreludeViewController; let web: WKWebView; let container: PreludeNavigationController
        var plugin: PreludeSettingsPlugin { content.settingsPlugin }
        func close() { content.settingsPlugin.controllerDidTearDown(); content.libraryPlugin.controllerDidTearDown(); content.homeControlsPlugin.controllerDidTearDown(); web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
    }
    private func harness(actualApp: Bool = false) async throws -> Harness {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first), window = UIWindow(windowScene: scene), content = PreludeViewController(), container = PreludeNavigationController(rootViewController: content)
        window.rootViewController = container; window.makeKeyAndVisible(); container.view.layoutIfNeeded(); let web = try XCTUnwrap(content.webView)
        if !actualApp { web.loadHTMLString("<html><head><meta name='viewport' content='width=device-width,initial-scale=1,viewport-fit=cover'></head><body>Settings fixture</body></html>", baseURL: URL(string: "capacitor://localhost")) }
        let loaded = expectation(description: "Settings WebKit ready"); var fulfilled = false
        let observer = web.observe(\.isLoading, options: [.initial, .new]) { web, _ in if !web.isLoading && !fulfilled { fulfilled = true; loaded.fulfill() } }
        await fulfillment(of: [loaded], timeout: 30); withExtendedLifetime(observer) {}; return Harness(window: window, content: content, web: web, container: container)
    }
    private func invoke(_ h: Harness, _ method: String, _ payload: [String: Any]) async throws -> [String: Any] {
        let result = try await h.web.callAsyncJavaScript("return await window.Capacitor.nativePromise('PreludeSettings', method, payload)", arguments: ["method": method, "payload": payload], in: nil, contentWorld: .page); return result as? [String: Any] ?? [:]
    }
    private func until(_ description: String, _ check: () async throws -> Bool) async throws {
        for _ in 0..<200 { if try await check() { return }; try await Task.sleep(nanoseconds: 50_000_000) }; XCTFail(description); throw NSError(domain: "SettingsTests", code: 1)
    }
    private func command(_ screen: PreludeSettingsController, _ command: [String: Any]) async throws -> SettingsResult {
        let done = expectation(description: "Settings command \(command["kind"]!)"); var result: SettingsResult?
        screen.send?(command) { result = $0; done.fulfill() }; await fulfillment(of: [done], timeout: 15); return try XCTUnwrap(result)
    }
    private func capture(_ view: UIView, _ name: String) {
        view.layoutIfNeeded(); let image = UIGraphicsImageRenderer(size: view.bounds.size).image { _ in _ = view.drawHierarchy(in: view.bounds, afterScreenUpdates: true) }
        let attachment = XCTAttachment(image: image); attachment.name = name; attachment.lifetime = .keepAlways; add(attachment)
    }
    func testCapacitorOwnershipReloadAndQueuedCallSettlement() async throws {
        let h = try await harness(); defer { h.close() }; let f = try fixture(); let delegate = h.web.navigationDelegate
        var activation = f["activate"] as! [String: Any]
        XCTAssertTrue(h.content.bridge?.plugin(withName: "PreludeSettings") === h.plugin)
        let ack = try await invoke(h, "activate", activation); XCTAssertEqual(ack["active"] as? Bool, true); XCTAssertEqual(h.container.viewControllers.count, 1); XCTAssertTrue(h.web.navigationDelegate === delegate)
        let old = h.plugin.controller; activation["ownerId"] = ownerB; _ = try await invoke(h, "activate", activation); _ = try await invoke(h, "deactivate", ["ownerId": ownerA]); XCTAssertNotNil(h.plugin.controller); XCTAssertNil(old?.parent)
        let finished = expectation(description: "Outstanding request settled at reload"); h.plugin.controller?.send?(["kind": "back"]) { result in XCTAssertNil(result); finished.fulfill() }
        h.plugin.rendererWillReload(); await fulfillment(of: [finished], timeout: 5); XCTAssertNil(h.plugin.controller)
        let queued = expectation(description: "Queued activation rejected after renderer invalidation")
        activation["ownerId"] = "44444444-4444-4444-8444-444444444444"
        let call = CAPPluginCall(callbackId: "queued", methodName: "activate", options: activation, success: { _, _ in XCTFail("Reactivated obsolete renderer"); queued.fulfill() }, error: { error in XCTAssertEqual(error?.code, "STALE_OWNER"); queued.fulfill() })!
        h.plugin.activate(call); h.plugin.rendererWillReload(); await fulfillment(of: [queued], timeout: 5)
    }
    func testProductionRootNativeSectionsPreviewsColorPresetKeyboardAndBack() async throws {
        let h = try await harness(actualApp: true); defer { h.close() }
        try await until("Production root ready") { (try? await h.web.evaluateJavaScript("!!document.querySelector('#root')?.firstElementChild")) as? Bool == true }
        _ = try await h.web.evaluateJavaScript("location.hash='/settings'; true")
        try await until("Native Settings active") { h.plugin.controller != nil }
        let screen = try XCTUnwrap(h.plugin.controller)
        try await until("DOM controls hidden after ack") { (try? await h.web.evaluateJavaScript("!document.querySelector('[data-testid=settings-back-btn]')")) as? Bool == true }
        capture(screen.view, "Settings native appearance normal")
        _ = try await command(screen, ["kind": "set-appearance", "mode": "light"]); XCTAssertEqual(screen.state.appearance.mode, "light")
        _ = try await command(screen, ["kind": "select-section", "section": "diagram-style"])
        try await until("Current renderer PNG arrives in native image view") { (self.find(screen.view, "prelude.settings.preview.image") as? UIImageView)?.image != nil }
        capture(screen.view, "Settings native diagram style and renderer PNG")
        let original = screen.state.style.colors["explicit"]!
        _ = try await command(screen, ["kind": "begin-color", "field": "explicit"])
        try await until("Native color sheet") { screen.presentedViewController is SettingsDraftController }
        let sheet = try XCTUnwrap(screen.presentedViewController as? SettingsDraftController)
        let hex = try XCTUnwrap(find(sheet.view, "prelude.settings.draft.hex") as? UITextField)
        hex.becomeFirstResponder(); hex.text = "#ff0001"; hex.sendActions(for: .editingChanged)
        try await until("Near-red native text preview acknowledged") { screen.state.style.colors["explicit"] == "#ff0001" }
        XCTAssertEqual(hex.text, "#ff0001"); capture(h.window, "Settings native color form with keyboard")
        sheet.cancel(); try await until("Cancel closes shared color draft") { screen.state.modal == nil }
        XCTAssertEqual(screen.state.style.colors["explicit"]?.lowercased(), original.lowercased(), "Cancel restores the color regardless of hex letter casing")
        try await until("Cancel dismisses native color sheet") { screen.presentedViewController == nil }
        _ = try await command(screen, ["kind": "begin-preset"])
        try await until("Native preset sheet") { screen.presentedViewController is SettingsDraftController }
        let preset = try XCTUnwrap(screen.presentedViewController as? SettingsDraftController), name = try XCTUnwrap(find(preset.view, "prelude.settings.draft.name") as? UITextField)
        name.becomeFirstResponder(); for text in ["Native", "Native rapid", "Native rapid form"] { name.text = text; name.sendActions(for: .editingChanged) }
        try await until("Rapid native name edits are retained") { screen.state.presetDraft?.name == "Native rapid form" }; XCTAssertEqual(name.text, "Native rapid form"); capture(h.window, "Settings native preset naming and keyboard")
        _ = try await command(screen, ["kind": "begin-color", "field": "explicit"])
        try await until("Nested color replaces preset sheet") { (screen.presentedViewController as? SettingsDraftController)?.draftId == screen.state.modal?.id }
        let nested = try XCTUnwrap(screen.presentedViewController as? SettingsDraftController)
        nested.cancel()
        try await until("Nested Cancel returns to retained preset") { screen.state.modal?.kind == "preset" && (screen.presentedViewController as? SettingsDraftController)?.draftId == screen.state.modal?.id }
        let restored = try XCTUnwrap(screen.presentedViewController as? SettingsDraftController)
        XCTAssertEqual(screen.state.presetDraft?.name, "Native rapid form")
        let saveBar = try XCTUnwrap(restored.view.subviews.compactMap { $0 as? UINavigationBar }.first)
        let save = try XCTUnwrap(saveBar.topItem?.rightBarButtonItem); XCTAssertTrue(save.isEnabled)
        _ = restored.perform(save.action)
        try await until("Native preset Save persists and dismisses") { screen.state.modal == nil && screen.presentedViewController == nil && screen.state.style.presets.contains { $0.name == "Native rapid form" } }
        let saved = try XCTUnwrap(screen.state.style.presets.first { $0.name == "Native rapid form" })
        _ = try await command(screen, ["kind": "delete-preset", "presetId": saved.id])
        XCTAssertFalse(screen.state.style.presets.contains { $0.id == saved.id })
        // The App Store updates the app: there is no Updates section to select
        let updates = try await command(screen, ["kind": "select-section", "section": "updates"]); XCTAssertEqual(updates.outcome.status, "unsupported"); XCTAssertNotEqual(screen.state.section, "updates")
        screen.send?(["kind": "back"]) { _ in }; try await until("Authoritative Back returns Home") { let hash = (try? await h.web.evaluateJavaScript("location.hash")) as? String; return h.plugin.controller == nil && hash == "#/" }; XCTAssertEqual(h.container.viewControllers.count, 1)
    }
    func testProductionRootLayoutCompactWideAndLargeText() async throws {
        let h = try await harness(actualApp: true); defer { h.close() }
        try await until("Production root ready") { (try? await h.web.evaluateJavaScript("!!document.querySelector('#root')?.firstElementChild")) as? Bool == true }
        _ = try await h.web.evaluateJavaScript("location.hash='/settings'; true"); try await until("Native Settings") { h.plugin.controller != nil }; let screen = try XCTUnwrap(h.plugin.controller)
        NSLayoutConstraint.deactivate(h.content.view.constraints.filter { ($0.firstItem as? UIView) === screen.view || ($0.secondItem as? UIView) === screen.view }); screen.view.translatesAutoresizingMaskIntoConstraints = true
        for width: CGFloat in [320, 1024] {
            screen.view.frame = CGRect(x: 0, y: 0, width: width, height: 900); screen.view.setNeedsLayout(); screen.view.layoutIfNeeded(); capture(screen.view, "Settings production native width \(Int(width))")
            let table = try XCTUnwrap(screen.view.subviews.compactMap { $0 as? UITableView }.first)
            // The desktop's rail: beside the panel when wide, above it when narrow
            let appearance = try XCTUnwrap(find(screen.view, "prelude.settings.section.appearance") as? UIButton)
            XCTAssertTrue(appearance.accessibilityTraits.contains(.selected)); XCTAssertEqual(appearance.configuration?.title, "Appearance")
            // The way out is the host's bar item, where Home's actions stand, not a drawn button
            XCTAssertNil(find(screen.view, "prelude.settings.back"))
            XCTAssertEqual(h.content.navigationItem.leftBarButtonItem?.accessibilityLabel, "Back to Home")
            XCTAssertEqual(find(screen.view, "prelude.settings.section.updates")?.isHidden, true)
            // One line each, even at the narrowest width
            let style = try XCTUnwrap(find(screen.view, "prelude.settings.section.diagram-style") as? UIButton)
            XCTAssertEqual(style.bounds.height, appearance.bounds.height, accuracy: 0.5)
            XCTAssertEqual(screen.view.tintColor, EditorAppearance.accent)
            if width >= 768 { XCTAssertEqual(table.frame.minX, 256, accuracy: 1); XCTAssertGreaterThan(table.bounds.width, width - 256 - 100); XCTAssertEqual(table.directionalLayoutMargins.leading, 40) }
            else { XCTAssertGreaterThan(table.bounds.width, width - 100); XCTAssertGreaterThan(table.frame.minY, appearance.convert(appearance.bounds, to: screen.view).maxY) }
        }
        h.content.setOverrideTraitCollection(UITraitCollection(preferredContentSizeCategory: .accessibilityExtraExtraExtraLarge), forChild: screen)
        screen.view.frame = CGRect(x: 0, y: 0, width: 320, height: 900); screen.view.setNeedsLayout(); screen.view.layoutIfNeeded(); capture(screen.view, "Settings compact accessibility text")
        _ = try await command(screen, ["kind": "select-section", "section": "diagram-style"])
        let table = try XCTUnwrap(screen.view.subviews.compactMap { $0 as? UITableView }.first)
        // Every numeric field uses a stacked label/input layout at the compact width.
        for section in 0..<table.numberOfSections { for row in 0..<table.numberOfRows(inSection: section) { let path = IndexPath(row: row, section: section); if let c = table.dataSource?.tableView(table, cellForRowAt: path) as? SettingsFieldCell { c.frame = CGRect(x: 0, y: 0, width: 280, height: 180); c.layoutIfNeeded(); XCTAssertGreaterThan(c.field.bounds.width, 80); XCTAssertGreaterThanOrEqual(c.field.bounds.height, 44) } } }
    }
}
