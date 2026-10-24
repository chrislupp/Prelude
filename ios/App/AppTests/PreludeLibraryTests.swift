// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import XCTest
import UIKit
import Capacitor
import WebKit
@testable import App

@MainActor
final class PreludeLibraryTests: XCTestCase {
    private let ownerA = "11111111-1111-4111-8111-111111111111"
    private let ownerB = "22222222-2222-4222-8222-222222222222"
    private func fixtures() throws -> [String: [String: Any]] {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "native-library-transport", withExtension: "json"))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: [String: Any]])
    }
    private func result(_ status: String = "applied") throws -> LibraryResult { try LibraryWire.decode(LibraryResult.self, ["status": status, "error": NSNull(), "preview": NSNull()]) }
    func testExactFeatureValidationAndLimits() throws {
        let f = try fixtures(), activation = f["activate"]!
        _ = try LibraryMutation(activation)
        XCTAssertTrue(LibraryWire.command(f["edit"]!["command"]!))
        for change in [["extra": true], ["revision": true], ["revision": 1.5], ["revision": 9_007_199_254_740_992.0], ["ownerId": "../file"]] {
            var invalid = activation; invalid.merge(change) { _, n in n }; XCTAssertThrowsError(try LibraryMutation(invalid))
        }
        let stateChanges: [[String: Any]] = [["appearance": "auto"], ["busy": 1], ["typeFilter": "group"], ["typeSearch": String(repeating: "x", count: 4097)], ["messages": [false]]]
        for change in stateChanges {
            var raw = activation; var state = raw["state"] as! [String: Any]; state.merge(change) { _, n in n }; raw["state"] = state
            XCTAssertThrowsError(try LibraryMutation(raw))
        }
        XCTAssertFalse(LibraryWire.command(["kind": "back", "to": "/etc"]))
        XCTAssertFalse(LibraryWire.command(["kind": "resolveDecision", "decisionId": "library-3", "approve": "yes"]))
        XCTAssertFalse(LibraryWire.command(["kind": "editType", "draftId": "library-1", "expectedRevision": true, "values": [:]]))
        XCTAssertTrue(LibraryWire.result(f["previewComplete"]!["result"]!))
        XCTAssertFalse(LibraryWire.png("https://example.com/a.png"))
        XCTAssertFalse(LibraryWire.png(Data("<svg/>".utf8).base64EncodedString()))
    }
    func testOwnerReplacementRevisionsDeduplicationAndLateOutcomes() throws {
        let f = try fixtures(); let model = PreludeLibraryModel(); let first = try LibraryMutation(f["activate"]!)
        try model.apply(first, activation: true)
        XCTAssertThrowsError(try model.apply(first, activation: true))
        XCTAssertThrowsError(try model.apply(first, activation: false))
        let request = try XCTUnwrap(model.request(["kind": "back"]))
        let id = request["requestId"] as! String
        let completed: [String: Any] = ["ownerId": ownerA, "requestId": id, "result": ["status": "cancelled", "error": NSNull(), "preview": NSNull()]]
        XCTAssertNotNil(try model.complete(completed)); XCTAssertNil(try model.complete(completed))
        let pending = try XCTUnwrap(model.request(["kind": "back"]))
        var replacement = f["activate"]!; replacement["ownerId"] = ownerB
        try model.apply(LibraryMutation(replacement), activation: true)
        XCTAssertFalse(model.deactivate(ownerA)); XCTAssertEqual(model.ownerId, ownerB)
        XCTAssertThrowsError(try model.apply(first, activation: false))
        XCTAssertThrowsError(try model.complete(["ownerId": ownerA, "requestId": pending["requestId"]!, "result": completed["result"]!]))
        XCTAssertTrue(model.deactivate(ownerB)); XCTAssertThrowsError(try model.apply(first, activation: true))
    }
    func testPreviewCompletionMustMatchPendingRequestAndCurrentContentKey() throws {
        let f = try fixtures(), model = PreludeLibraryModel()
        try model.apply(LibraryMutation(f["activate"]!), activation: true)
        let command = f["previewRequest"]!["command"] as! [String: Any]
        let request = try XCTUnwrap(model.request(command))
        var completion = f["previewComplete"]!; completion["requestId"] = request["requestId"]
        XCTAssertNotNil(try model.complete(completion)); XCTAssertNil(try model.complete(completion))
        let old = try XCTUnwrap(model.request(command)); completion["requestId"] = old["requestId"]
        var update = f["groupUpdate"]!; var state = update["state"] as! [String: Any]
        var groups = state["groups"] as! [[String: Any]]; groups[0]["previewKey"] = UUID().uuidString.lowercased()
        state["groups"] = groups; state["selectedGroup"] = groups[0]; update["state"] = state
        try model.apply(LibraryMutation(update), activation: false)
        XCTAssertNil(try model.complete(completion), "Old renderer image cannot overwrite new content")
    }
    func testNativeFormsCoalesceEditsUntilSnapshotAndOutcomeThenUseNewRevision() throws {
        let f = try fixtures(); let mutation = try LibraryMutation(f["activate"]!)
        let controller = PreludeLibraryController(state: mutation.state)
        var requests: [(String, [String: Any])] = []
        controller.send = { command in let id = UUID().uuidString; requests.append((id, command)); return id }
        controller.loadViewIfNeeded()
        let name = try XCTUnwrap(find(controller.view, "prelude.library.name") as? UITextField)
        name.text = "First"; name.sendActions(for: .editingChanged)
        name.text = "Second"; name.sendActions(for: .editingChanged)
        name.text = "Third"; name.sendActions(for: .editingChanged)
        let edits = requests.filter { $0.1["kind"] as? String == "editType" }
        XCTAssertEqual(edits.count, 1)
        controller.complete(edits[0].0, try result())
        XCTAssertEqual(requests.filter { $0.1["kind"] as? String == "editType" }.count, 1, "Outcome alone must not reuse an old draft revision")
        var raw = f["activate"]!["state"] as! [String: Any]
        var draft = raw["typeDraft"] as! [String: Any]; var values = draft["values"] as! [String: Any]
        values["name"] = "First"; draft["values"] = values; draft["revision"] = 1; raw["typeDraft"] = draft; raw["revision"] = 2
        controller.apply(try LibraryWire.decode(LibraryState.self, raw))
        let all = requests.filter { $0.1["kind"] as? String == "editType" }
        XCTAssertEqual(all.count, 2); XCTAssertEqual(all[1].1["expectedRevision"] as? Double, 1)
        XCTAssertEqual((all[1].1["values"] as? [String: Any])?["name"] as? String, "Third")
        controller.invalidate()
    }
    func testLibraryColumnsKeepReadableWidthsAcrossEmptySelectionAndResize() throws {
        let fixture = try fixtures()["activate"]!
        var raw = fixture["state"] as! [String: Any]
        raw["selectedType"] = NSNull(); raw["typeDraft"] = NSNull()
        let controller = PreludeLibraryController(state: try LibraryWire.decode(LibraryState.self, raw))
        controller.loadViewIfNeeded()
        let list = try XCTUnwrap(find(controller.view, "prelude.library.list") as? UITableView)
        let listPane = try XCTUnwrap(list.superview)
        let panes = try XCTUnwrap(listPane.superview as? UIStackView)
        func resize(_ width: CGFloat) {
            controller.view.frame = CGRect(x: 0, y: 0, width: width, height: 669)
            controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
            controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        }
        resize(950)
        XCTAssertEqual(list.bounds.width, panes.bounds.width * 0.38, accuracy: 1)
        XCTAssertGreaterThan(list.bounds.width, 300, "Empty-detail guidance must wrap without crushing the list")
        resize(390)
        XCTAssertEqual(list.bounds.width, panes.bounds.width, accuracy: 1)
        XCTAssertFalse(listPane.isHidden)
        controller.apply(try LibraryMutation(fixture).state)
        resize(390)
        XCTAssertTrue(listPane.isHidden)
        XCTAssertEqual(panes.arrangedSubviews[1].bounds.width, panes.bounds.width, accuracy: 1)
        resize(950)
        XCTAssertFalse(listPane.isHidden)
        XCTAssertEqual(list.bounds.width, panes.bounds.width * 0.38, accuracy: 1)
    }
    private func find(_ view: UIView, _ id: String) -> UIView? { if view.accessibilityIdentifier == id { return view }; return view.subviews.lazy.compactMap { self.find($0, id) }.first }
    private struct Harness {
        let window: UIWindow; let content: PreludeViewController; let web: WKWebView; let container: PreludeNavigationController
        var plugin: PreludeLibraryPlugin { content.libraryPlugin }
        func close() { content.libraryPlugin.controllerDidTearDown(); content.homeControlsPlugin.controllerDidTearDown(); web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
    }
    private func harness(actualApp: Bool = false) async throws -> Harness {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene), content = PreludeViewController()
        let container = PreludeNavigationController(rootViewController: content)
        window.rootViewController = container; window.makeKeyAndVisible(); container.view.layoutIfNeeded()
        let web = try XCTUnwrap(content.webView)
        if !actualApp { web.loadHTMLString("<html><head><meta name='viewport' content='width=device-width,initial-scale=1,viewport-fit=cover'></head><body>Library fixture</body></html>", baseURL: URL(string: "capacitor://localhost")) }
        let loaded = expectation(description: "WebKit fixture loaded"); var fulfilled = false
        let observer = web.observe(\.isLoading, options: [.initial, .new]) { web, _ in if !web.isLoading && !fulfilled { fulfilled = true; loaded.fulfill() } }
        await fulfillment(of: [loaded], timeout: 30); withExtendedLifetime(observer) {}
        return Harness(window: window, content: content, web: web, container: container)
    }
    private func invoke(_ h: Harness, _ method: String, _ payload: [String: Any]) async throws -> [String: Any] {
        let result = try await h.web.callAsyncJavaScript("return await window.Capacitor.nativePromise('PreludeLibrary', method, payload)", arguments: ["method": method, "payload": payload], in: nil, contentWorld: .page)
        return result as? [String: Any] ?? [:]
    }
    func testActualCapacitorRoundtripOverlayAppearanceOwnerAndDelegate() async throws {
        let h = try await harness(); defer { h.close() }; let f = try fixtures()
        let delegate = h.web.navigationDelegate
        XCTAssertTrue(h.content.bridge?.plugin(withName: "PreludeLibrary") === h.plugin)
        for name in ["PreludeHomeControls", "PreludeFiles", "PreludeAppIcon", "PreludeMenu", "PreludeBars"] { XCTAssertNotNil(h.content.bridge?.plugin(withName: name)) }
        let reply = try await invoke(h, "activate", f["activate"]!)
        XCTAssertEqual(Set(reply.keys), ["ownerId", "revision", "active"]); XCTAssertEqual(reply["active"] as? Bool, true)
        XCTAssertNotNil(h.plugin.controller?.parent); XCTAssertEqual(h.container.viewControllers.count, 1); XCTAssertTrue(h.web.navigationDelegate === delegate)
        var update = f["activate"]!; update["revision"] = 2; var state = update["state"] as! [String: Any]; state["appearance"] = "dark"; update["state"] = state
        _ = try await invoke(h, "update", update); XCTAssertEqual(h.plugin.controller?.overrideUserInterfaceStyle, .dark)
        let oldScreen = try XCTUnwrap(h.plugin.controller)
        var replacement = f["activate"]!; replacement["ownerId"] = ownerB
        _ = try await invoke(h, "activate", replacement)
        _ = try await invoke(h, "deactivate", ["ownerId": ownerA]); XCTAssertNotNil(h.plugin.controller)
        XCTAssertNil(oldScreen.parent); XCTAssertEqual(oldScreen.overrideUserInterfaceStyle, .unspecified)
        _ = try await invoke(h, "deactivate", ["ownerId": ownerB]); XCTAssertNil(h.plugin.controller)
        XCTAssertEqual(h.container.viewControllers.count, 1)
    }
    func testReloadAndQueuedAcquisitionCannotResurrectOverlay() async throws {
        let h = try await harness(); defer { h.close() }; let f = try fixtures()
        _ = try await invoke(h, "activate", f["activate"]!)
        h.plugin.rendererWillReload(); XCTAssertNil(h.plugin.controller); XCTAssertNil(h.plugin.model.ownerId)
        let done = expectation(description: "Queued call settles")
        var fresh = f["activate"]!; fresh["ownerId"] = ownerB
        let call = CAPPluginCall(callbackId: "queued", methodName: "activate", options: fresh, success: { _, _ in XCTFail("Old renderer reacquired"); done.fulfill() }, error: { error in XCTAssertEqual(error?.code, "STALE_OWNER"); done.fulfill() })!
        h.plugin.activate(call); h.plugin.rendererWillReload()
        await fulfillment(of: [done], timeout: 5); XCTAssertNil(h.plugin.controller)
    }
    private func until(_ description: String, _ check: () async throws -> Bool) async throws {
        for _ in 0..<200 { if try await check() { return }; try await Task.sleep(nanoseconds: 50_000_000) }
        XCTFail(description); throw NSError(domain: "LibraryTests", code: 1)
    }
    func testProductionRendererGroupPreviewReachesNativeListAndDetail() async throws {
        let h = try await harness(actualApp: true); defer { h.close() }
        try await until("Production root ready for preview") { (try? await h.web.evaluateJavaScript("!!document.querySelector('#root')?.firstElementChild")) as? Bool == true }
        let path = "Prelude/groups/native-preview-roundtrip.json"
        let group: [String: Any] = ["prelude": ["kind": "group", "version": 1, "description": "Renderer preview test"], "disciplines": [["id": "g", "name": "Native preview fixture", "type": "group", "disciplines": [["id": "a", "name": "Analysis", "type": "explicit"]]]]]
        _ = try await h.web.callAsyncJavaScript("return await window.Capacitor.nativePromise('Filesystem', 'writeFile', {path, directory:'LIBRARY', encoding:'utf8', recursive:true, data:JSON.stringify(group)})", arguments: ["path": path, "group": group], in: nil, contentWorld: .page)
        h.web.reload() // Fresh root provider loads the seeded catalog; no test-only service hook.
        try await until("Reloaded production root ready") {
            guard !h.web.isLoading else { return false }
            return (try? await h.web.evaluateJavaScript("!!document.querySelector('#root')?.firstElementChild")) as? Bool == true
        }
        _ = try await h.web.evaluateJavaScript("location.hash = '/library'; true")
        try await until("Group catalog loaded into native Library") { h.plugin.controller?.state.groups.contains { $0.name == "Native preview fixture" } == true }
        let screen = try XCTUnwrap(h.plugin.controller)
        _ = screen.send?(["kind": "section", "section": "groups", "expectedRevision": screen.state.intentRevision])
        try await until("Native group list") { screen.state.section == "groups" }
        let row = try XCTUnwrap(screen.state.groups.first { $0.name == "Native preview fixture" })
        _ = screen.send?(["kind": "selectGroup", "rowId": row.rowId, "expectedRevision": screen.state.intentRevision])
        try await until("Renderer PNG visible in native group detail") { (self.find(screen.view, "prelude.library.preview") as? UIImageView)?.image != nil }
        XCTAssertEqual(screen.state.members.map(\.name), ["Native preview fixture", "Analysis"])
        let image = try XCTUnwrap((find(screen.view, "prelude.library.preview") as? UIImageView)?.image)
        XCTAssertEqual(image.size, CGSize(width: 640, height: 480))
        let attachment = XCTAttachment(image: image); attachment.name = "Native Library renderer group preview"; attachment.lifetime = .keepAlways; add(attachment)
        _ = try await h.web.callAsyncJavaScript("return await window.Capacitor.nativePromise('Filesystem', 'deleteFile', {path, directory:'LIBRARY'})", arguments: ["path": path], in: nil, contentWorld: .page)
    }
    func testProductionRootRouteNewEditGuardDecisionAndExit() async throws {
        let h = try await harness(actualApp: true); defer { h.close() }
        try await until("Production React root ready") { (try? await h.web.evaluateJavaScript("!!document.querySelector('#root')?.firstElementChild")) as? Bool == true }
        _ = try await h.web.evaluateJavaScript("location.hash = '/library'; true")
        try await until("Root adapter acquired native Library") { h.plugin.controller != nil }
        try await until("DOM Library omitted only after ack") { (try? await h.web.evaluateJavaScript("!document.querySelector('[data-testid=library-list]')")) as? Bool == true }
        let screen = try XCTUnwrap(h.plugin.controller)
        _ = screen.send?(["kind": "newType", "expectedRevision": screen.state.intentRevision])
        try await until("New draft published") { screen.state.typeDraft != nil }
        let name = try XCTUnwrap(find(screen.view, "prelude.library.name") as? UITextField)
        name.text = "Native roundtrip draft"; name.sendActions(for: .editingChanged)
        try await until("Native edit reached root service") { screen.state.typeDraft?.values.name == "Native roundtrip draft" && screen.state.typeDraft?.dirty == true }
        _ = screen.send?(["kind": "back"])
        try await until("Back waits for shared discard question") { screen.state.decision?.kind == "discard" }
        let decision = try XCTUnwrap(screen.state.decision)
        XCTAssertTrue(screen.presentedViewController is UIAlertController)
        _ = screen.send?(["kind": "resolveDecision", "decisionId": decision.id, "approve": false])
        try await until("Cancel retains native Library and draft") { screen.state.decision == nil && screen.state.busy == false }
        XCTAssertEqual(screen.state.typeDraft?.values.name, "Native roundtrip draft")
        _ = screen.send?(["kind": "back"])
        try await until("Second Back decision") { screen.state.decision != nil }
        _ = screen.send?(["kind": "resolveDecision", "decisionId": screen.state.decision!.id, "approve": true])
        try await until("Acknowledged Home route removes overlay") {
            let hash = (try? await h.web.evaluateJavaScript("location.hash")) as? String
            return h.plugin.controller == nil && hash == "#/"
        }
        XCTAssertEqual(h.container.viewControllers.count, 1)
    }
}
