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
    @MainActor
    private final class EditHarness {
        var raw: [String: Any]
        let controller: PreludeLibraryController
        let window: UIWindow
        var requests: [(id: String, command: [String: Any])] = []
        var rejectSends = false
        var edits: [(id: String, command: [String: Any])] { requests.filter { ($0.command["kind"] as? String)?.hasPrefix("edit") == true } }
        init(_ raw: [String: Any]) throws {
            self.raw = raw
            controller = PreludeLibraryController(state: try LibraryWire.decode(LibraryState.self, raw))
            let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
            window = UIWindow(windowScene: scene)
            controller.send = { [weak self] command in
                guard let self, !self.rejectSends else { return nil }
                XCTAssertTrue(LibraryWire.command(command))
                let id = UUID().uuidString; self.requests.append((id, command)); return id
            }
            window.rootViewController = controller; window.makeKeyAndVisible(); controller.view.layoutIfNeeded()
        }
        func view<T: UIView>(_ suffix: String, as type: T.Type = T.self) throws -> T {
            func find(_ v: UIView) -> UIView? {
                if v.accessibilityIdentifier == "prelude.library.\(suffix)" { return v }
                return v.subviews.lazy.compactMap(find).first
            }
            return try XCTUnwrap(find(controller.view) as? T)
        }
        func typeName(_ value: String) throws {
            let name: UITextField = try view("name"); name.text = value; name.sendActions(for: .editingChanged)
        }
        func publish(_ revision: Double, name: String? = nil, busy: Bool = false, id: String? = nil, dirty: Bool = true) throws {
            let key = raw["section"] as? String == "types" ? "typeDraft" : "groupDraft"
            var draft = raw[key] as! [String: Any], values = draft["values"] as! [String: Any]
            if let name { values["name"] = name }
            if let id { draft["id"] = id }
            draft["values"] = values; draft["revision"] = revision; draft["dirty"] = dirty; draft["canSave"] = dirty
            raw[key] = draft; raw["revision"] = (raw["revision"] as! Double) + 1; raw["busy"] = busy
            controller.apply(try LibraryWire.decode(LibraryState.self, raw))
        }
        func assertRecovery(_ text: String, file: StaticString = #filePath, line: UInt = #line) throws {
            let status: UILabel = try view("editstatus"), discard: UIButton = try view("discardpendinginput"), save: UIButton = try view("save")
            XCTAssertFalse(status.isHidden, file: file, line: line)
            XCTAssertTrue(status.text?.contains(text) == true, status.text ?? "", file: file, line: line)
            XCTAssertFalse(discard.isHidden, file: file, line: line); XCTAssertTrue(discard.isEnabled, file: file, line: line)
            XCTAssertFalse(save.isEnabled, file: file, line: line)
        }
        func close() { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
    }
    func testFocusedCoalescedInputReconcilesAfterSaveRevisionRaceAndCanSaveAgain() throws {
        let h = try EditHarness(fixtures()["activate"]!["state"] as! [String: Any]); defer { h.close() }
        let name: UITextField = try h.view("name"), save: UIButton = try h.view("save")
        try h.typeName("Before save")
        try h.publish(1, name: "Before save")
        h.controller.complete(h.edits[0].id, try result())
        XCTAssertTrue(save.isEnabled); save.sendActions(for: .touchUpInside)
        let saveID = try XCTUnwrap(h.requests.last).id
        XCTAssertEqual(h.requests.last?.command["kind"] as? String, "save")
        try h.publish(1, busy: true)
        XCTAssertTrue(name.becomeFirstResponder())
        try h.typeName("First during save"); try h.typeName("Newest during save")
        // The first edit is accepted, releasing the coalesced edit at revision 2.
        try h.publish(2, name: "First during save", busy: true)
        h.controller.complete(h.edits[1].id, try result())
        XCTAssertEqual(h.edits.count, 3)
        // Save settlement advances that same draft before the coalesced edit arrives.
        try h.publish(3, name: "First during save")
        h.controller.complete(saveID, try result("written"))
        h.controller.complete(h.edits[2].id, try result("stale"))
        XCTAssertEqual(name.text, "Newest during save"); XCTAssertTrue(name.isFirstResponder)
        XCTAssertEqual(h.edits.count, 4)
        let recovered = try XCTUnwrap(h.edits.dropFirst(3).first)
        XCTAssertEqual(recovered.command["expectedRevision"] as? Double, 3)
        XCTAssertEqual((recovered.command["values"] as? [String: Any])?["name"] as? String, "Newest during save")
        XCTAssertFalse(save.isEnabled)
        h.controller.complete(recovered.id, try result())
        XCTAssertFalse(save.isEnabled, "Wait for the matching shared draft publication")
        try h.publish(4, name: "Newest during save")
        XCTAssertTrue(save.isEnabled)
        save.sendActions(for: .touchUpInside)
        XCTAssertEqual(h.requests.last?.command["kind"] as? String, "save")
        XCTAssertEqual(h.requests.last?.command["expectedRevision"] as? Double, 4)
        h.controller.complete(try XCTUnwrap(h.requests.last).id, try result("written"))
        try h.publish(5, name: "Newest during save", dirty: false)
        XCTAssertEqual(name.text, "Newest during save"); XCTAssertFalse(save.isEnabled)
        XCTAssertTrue(h.controller.backItem.isEnabled, "The way back in the bar")
    }
    func testStaleCompletionWaitsForFreshSameDraftSnapshotAndStopsAfterOneRetry() throws {
        let h = try EditHarness(fixtures()["activate"]!["state"] as! [String: Any]); defer { h.close() }
        try h.typeName("Recover this")
        h.controller.complete(h.edits[0].id, try result("stale"))
        try h.assertRecovery("Waiting for its latest state")
        try h.publish(0)
        XCTAssertEqual(h.edits.count, 1, "A publication without a newer draft revision cannot rebase")
        try h.publish(1)
        XCTAssertEqual(h.edits.count, 2)
        XCTAssertEqual(h.edits[1].command["expectedRevision"] as? Double, 1)
        try h.publish(2)
        h.controller.complete(h.edits[1].id, try result("stale"))
        try h.assertRecovery("Your input is kept")
        for revision in 3...5 { try h.publish(Double(revision)) }
        XCTAssertEqual(h.edits.count, 2, "Repeated stale outcomes/publications must not form a retry loop")
        let name: UITextField = try h.view("name"), retry: UIButton = try h.view("retryedit")
        XCTAssertEqual(name.text, "Recover this")
        retry.sendActions(for: .touchUpInside)
        XCTAssertEqual(h.edits.count, 3); XCTAssertEqual(h.edits[2].command["expectedRevision"] as? Double, 5)
        try h.publish(6, name: "Recover this")
        h.controller.complete(h.edits[2].id, try result())
        let save: UIButton = try h.view("save"); XCTAssertTrue(save.isEnabled)
    }
    func testRejectedEditsRetainCoalescedInputAcrossPublicationsForRetryOrDiscard() throws {
        for status in ["invalid", "blocked"] {
            let h = try EditHarness(fixtures()["activate"]!["state"] as! [String: Any]); defer { h.close() }
            let name: UITextField = try h.view("name"); XCTAssertTrue(name.becomeFirstResponder())
            try h.typeName("Sent"); try h.typeName("Kept after rejection")
            h.controller.complete(h.edits[0].id, try result(status))
            try h.assertRecovery("\(status)")
            try h.publish(1)
            XCTAssertEqual(name.text, "Kept after rejection"); XCTAssertEqual(h.edits.count, 1)
            let retry: UIButton = try h.view("retryedit"); retry.sendActions(for: .touchUpInside)
            XCTAssertEqual((h.edits[1].command["values"] as? [String: Any])?["name"] as? String, "Kept after rejection")
            h.controller.complete(h.edits[1].id, try result(status))
            let discard: UIButton = try h.view("discardpendinginput"); discard.sendActions(for: .touchUpInside)
            XCTAssertEqual(name.text, "Aerodynamics")
            let revert: UIButton = try h.view("revert")
            XCTAssertTrue(h.controller.backItem.isEnabled); XCTAssertTrue(revert.isEnabled)
            XCTAssertEqual(h.edits.count, 2)
        }
    }
    func testOversizedInputIsVisibleAndRecoverableWithoutAnyPublication() throws {
        let h = try EditHarness(fixtures()["activate"]!["state"] as! [String: Any]); defer { h.close() }
        let name: UITextField = try h.view("name"); XCTAssertTrue(name.becomeFirstResponder())
        let oversized = String(repeating: "x", count: 4097)
        try h.typeName(oversized)
        XCTAssertEqual(name.text, oversized); XCTAssertEqual(h.edits.count, 0)
        try h.assertRecovery("transport limits")
        let discard: UIButton = try h.view("discardpendinginput"); discard.sendActions(for: .touchUpInside)
        XCTAssertEqual(name.text, "Aerodynamics")
        XCTAssertTrue(h.controller.backItem.isEnabled, "The way back in the bar")
        try h.typeName(oversized)
        // Editing the retained input into the existing wire limit recovers directly.
        try h.typeName("Corrected")
        XCTAssertEqual(h.edits.count, 1)
        try h.publish(1, name: "Corrected")
        h.controller.complete(h.edits[0].id, try result())
        let save: UIButton = try h.view("save"); XCTAssertTrue(save.isEnabled)
    }
    func testNilRequestIDShowsImmediateRecoveryAndRetainsInputUntilExplicitRetry() throws {
        let h = try EditHarness(fixtures()["activate"]!["state"] as! [String: Any]); defer { h.close() }
        h.rejectSends = true
        try h.typeName("Not sent")
        try h.assertRecovery("could not be sent")
        let name: UITextField = try h.view("name"); XCTAssertEqual(name.text, "Not sent")
        h.rejectSends = false
        let retry: UIButton = try h.view("retryedit"); retry.sendActions(for: .touchUpInside)
        XCTAssertEqual(h.edits.count, 1)
        XCTAssertEqual((h.edits[0].command["values"] as? [String: Any])?["name"] as? String, "Not sent")
        h.controller.complete(h.edits[0].id, try result())
        try h.publish(1, name: "Not sent")
        XCTAssertTrue(h.controller.backItem.isEnabled, "The way back in the bar")
    }
    func testReplacementDraftNeverReceivesRetiredOrRejectedInput() throws {
        for rejectionFirst in [false, true] {
            let h = try EditHarness(fixtures()["activate"]!["state"] as! [String: Any]); defer { h.close() }
            let name: UITextField = try h.view("name"); XCTAssertTrue(name.becomeFirstResponder())
            try h.typeName("Old draft input")
            let old = h.edits[0].id
            if rejectionFirst { h.controller.complete(old, try result("stale")) }
            try h.publish(0, name: "Replacement", id: "library-replacement")
            if !rejectionFirst { h.controller.complete(old, try result("stale")) }
            XCTAssertEqual(name.text, "Replacement"); XCTAssertEqual(h.edits.count, 1)
            let discard: UIButton = try h.view("discardpendinginput"); XCTAssertTrue(discard.isHidden)
            try h.typeName("New draft input")
            XCTAssertEqual(h.edits.count, 2)
            XCTAssertEqual(h.edits[1].command["draftId"] as? String, "library-replacement")
            XCTAssertEqual((h.edits[1].command["values"] as? [String: Any])?["name"] as? String, "New draft input")
        }
    }
    func testGroupDescriptionWireLimitRetainsInputAndDiscardUnlocksNavigation() throws {
        var raw = try fixtures()["groupUpdate"]!["state"] as! [String: Any]
        raw["busy"] = false; raw["decision"] = NSNull()
        let h = try EditHarness(raw); defer { h.close() }
        let description: UITextView = try h.view("description")
        let oversized = String(repeating: "x", count: 65537)
        description.text = oversized; h.controller.textViewDidChange(description)
        try h.assertRecovery("transport limits")
        XCTAssertEqual(description.text, oversized); XCTAssertEqual(h.edits.count, 0)
        let discard: UIButton = try h.view("discardpendinginput"); discard.sendActions(for: .touchUpInside)
        XCTAssertEqual(description.text, h.controller.state.groupDraft?.values.description)
        XCTAssertTrue(h.controller.backItem.isEnabled, "The way back in the bar")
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
    func testProductionRootNativeFormRecoveryAndNavigationAcrossWidths() async throws {
        let h = try await harness(actualApp: true); defer { h.close() }
        try await until("Production root ready") { (try? await h.web.evaluateJavaScript("!!document.querySelector('#root')?.firstElementChild")) as? Bool == true }
        _ = try await h.web.evaluateJavaScript("location.hash = '/library'; true")
        try await until("Production native Library ready") { h.plugin.controller != nil && h.plugin.controller?.state.typeStatus == "ready" }
        let screen = try XCTUnwrap(h.plugin.controller)
        let list = try XCTUnwrap(find(screen.view, "prelude.library.list") as? UITableView)
        let listPane = try XCTUnwrap(list.superview)
        func capture(_ title: String) {
            screen.view.layoutIfNeeded()
            let image = UIGraphicsImageRenderer(bounds: screen.view.bounds).image { _ in screen.view.drawHierarchy(in: screen.view.bounds, afterScreenUpdates: true) }
            let attachment = XCTAttachment(image: image); attachment.name = title; attachment.lifetime = .keepAlways; add(attachment)
        }
        func resize(_ width: CGFloat) {
            h.window.frame = CGRect(x: 0, y: 0, width: width, height: 800)
            h.container.view.frame = h.window.bounds
            for _ in 0..<2 { h.container.view.setNeedsLayout(); h.container.view.layoutIfNeeded(); screen.view.setNeedsLayout(); screen.view.layoutIfNeeded() }
            XCTAssertEqual(screen.view.bounds.width, width, accuracy: 1)
        }
        capture("Native Library normal production list")
        _ = screen.send?(["kind": "newType", "expectedRevision": screen.state.intentRevision])
        try await until("New production draft") { screen.state.typeDraft != nil }
        resize(950)
        // The bar's way back and actions now stand in the strip, whose inset the panes leave clear
        XCTAssertFalse(listPane.isHidden); XCTAssertGreaterThan(list.bounds.width, 280)
        XCTAssertEqual(list.bounds.width, (listPane.superview?.bounds.width ?? 0) * 0.38, accuracy: 1)
        capture("Native Library wide production form")
        resize(390)
        XCTAssertTrue(listPane.isHidden)
        let name = try XCTUnwrap(find(screen.view, "prelude.library.name") as? UITextField)
        XCTAssertTrue(name.becomeFirstResponder())
        name.text = "Simulator form edit"; name.sendActions(for: .editingChanged)
        try await until("Focused input acknowledged by production service") { screen.state.typeDraft?.values.name == "Simulator form edit" && (self.find(screen.view, "prelude.library.save") as? UIButton)?.isEnabled == true }
        XCTAssertTrue(name.isFirstResponder)
        capture("Native Library compact focused production form")
        let revision = screen.state.revision
        name.text = String(repeating: "x", count: 4097); name.sendActions(for: .editingChanged)
        let status = try XCTUnwrap(find(screen.view, "prelude.library.editstatus") as? UILabel)
        let discard = try XCTUnwrap(find(screen.view, "prelude.library.discardpendinginput") as? UIButton)
        XCTAssertTrue(status.text?.contains("transport limits") == true)
        XCTAssertFalse(discard.isHidden); XCTAssertTrue(discard.isEnabled)
        XCTAssertEqual(screen.state.revision, revision, "Native validation must be visible before any TS publication")
        screen.view.endEditing(true)
        let scroll = try XCTUnwrap(status.superview?.superview as? UIScrollView)
        screen.view.layoutIfNeeded(); scroll.scrollRectToVisible(discard.convert(discard.bounds, to: scroll), animated: false)
        capture("Native Library compact oversized input recovery")
        discard.sendActions(for: .touchUpInside)
        XCTAssertEqual(name.text, "Simulator form edit")
        // The way back in the bar goes back one level: out of the detail the list covers
        XCTAssertTrue(screen.backItem.isEnabled); screen.goBack()
        try await until("Shared discard decision after the native way back") { screen.state.decision != nil }
        XCTAssertTrue(screen.presentedViewController is UIAlertController)
        _ = screen.send?(["kind": "resolveDecision", "decisionId": screen.state.decision!.id, "approve": true])
        try await until("Native list restored after guarded discard") { screen.state.typeDraft == nil && screen.state.decision == nil && !screen.state.busy && screen.presentedViewController == nil }
        XCTAssertFalse(listPane.isHidden)
        capture("Native Library compact list after guarded discard")
        _ = screen.send?(["kind": "back"])
        try await until("Production Home exit acknowledged") { h.plugin.controller == nil }
    }
}
