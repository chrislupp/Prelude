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
final class PreludeEditorFormsTests: XCTestCase {
    private let owner = "11111111-1111-4111-8111-111111111111"
    private func raw(_ form: String = "element") throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "native-editor-drafts", withExtension: "json"))
        let fixture = try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
        return ["form": form, "appearance": "system", "draft": (fixture["snapshots"] as! [String: Any])[form]!]
    }
    private func find(_ view: UIView, _ id: String) -> UIView? { if view.accessibilityIdentifier == id { return view }; return view.subviews.lazy.compactMap { self.find($0, id) }.first }
    private func show(_ controller: UIViewController) throws -> UIWindow {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene); window.rootViewController = controller; window.makeKeyAndVisible(); controller.view.layoutIfNeeded(); return window
    }
    func testBoundedContractsOwnerReplacementAndExactDraftRequest() throws {
        for form in ["element", "connection", "process"] {
            let state = try raw(form); XCTAssertTrue(EditorFormsWire.state(state))
            let m = PreludeEditorFormsModel(); let mutation = try EditorFormsMutation(["ownerId": owner, "revision": 1, "state": state]); try m.apply(mutation, activation: true)
            var intent = m.state!.draft.envelope; intent["command"] = ["kind": "cancel"]
            XCTAssertNotNil(m.request(["form": form, "intent": intent])); intent["draftRevision"] = 999
            XCTAssertNil(m.request(["form": form, "intent": intent])); XCTAssertThrowsError(try m.apply(mutation, activation: false))
            XCTAssertFalse(m.deactivate("22222222-2222-4222-8222-222222222222")); XCTAssertTrue(m.deactivate(owner)); XCTAssertThrowsError(try m.apply(mutation, activation: true))
            var invalid = state; invalid["extra"] = true; XCTAssertFalse(EditorFormsWire.state(invalid))
        }
        XCTAssertFalse(EditorFormsWire.command(["kind": "setName", "value": String(repeating: "x", count: 10001)], form: "element"))
        XCTAssertTrue(EditorFormsWire.command(["kind": "moveStep", "occurrence": 0, "to": 1], form: "process"))
    }
    func testTextAcknowledgementDoesNotResendAndStaleInputNeedsExplicitRecovery() throws {
        var raw = try raw(); let controller = PreludeEditorFormsController(state: try EditorFormsWire.decode(EditorFormsState.self, raw))
        var sent: [(String, [String: Any])] = []
        controller.send = { command in let id = UUID().uuidString; sent.append((id, command)); return id }
        let window = try show(controller); defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        let field = try XCTUnwrap(find(controller.view, "prelude.forms.setName") as? UITextField); XCTAssertTrue(field.becomeFirstResponder())
        field.text = "First"; field.sendActions(for: .editingChanged); field.text = "Newest"; field.sendActions(for: .editingChanged)
        XCTAssertEqual(sent.count, 1)
        var draft = raw["draft"] as! [String: Any], values = draft["values"] as! [String: Any]
        let revision = (draft["draftRevision"] as! NSNumber).doubleValue
        values["name"] = "First"; draft["values"] = values; draft["draftRevision"] = revision + 1; raw["draft"] = draft
        let first = try EditorFormsWire.decode(EditorFormsState.self, raw)
        controller.apply(first); XCTAssertEqual(sent.count, 1)
        controller.complete(sent[0].0, EditorFormsResult(status: "applied", state: first, error: nil)); XCTAssertEqual(sent.count, 2)
        XCTAssertEqual(((sent[1].1["intent"] as? [String: Any])?["command"] as? [String: Any])?["value"] as? String, "Newest")
        values["name"] = "Newest"; draft["values"] = values; draft["draftRevision"] = revision + 2; raw["draft"] = draft
        let newest = try EditorFormsWire.decode(EditorFormsState.self, raw)
        controller.complete(sent[1].0, EditorFormsResult(status: "applied", state: newest, error: nil))
        XCTAssertEqual(sent.count, 2, "Acknowledgement must not recursively resend its own text")
        XCTAssertEqual(field.text, "Newest"); XCTAssertTrue(field.isFirstResponder)
        field.text = "Recover"; field.sendActions(for: .editingChanged)
        controller.complete(sent[2].0, EditorFormsResult(status: "stale", state: newest, error: nil))
        controller.apply(newest); XCTAssertEqual(sent.count, 3); XCTAssertEqual(field.text, "Recover")
        let message = try XCTUnwrap(find(controller.view, "prelude.forms.validation") as? UILabel); XCTAssertFalse(message.isHidden)
        let retry = try XCTUnwrap(find(controller.view, "prelude.forms.retry") as? UIButton); retry.sendActions(for: .touchUpInside); XCTAssertEqual(sent.count, 4)
        controller.perform(["kind": "cancel"])
        controller.complete(sent[3].0, EditorFormsResult(status: "stale", state: newest, error: nil))
        XCTAssertEqual(((sent.last!.1["intent"] as? [String: Any])?["command"] as? [String: Any])?["kind"] as? String, "cancel")
    }
    func testOversizedInputKeepsCancelAndStaleConnectionKeepsEscape() throws {
        for form in ["element", "connection"] {
            var raw = try raw(form)
            if form == "connection" { var draft = raw["draft"] as! [String: Any]; draft["stale"] = true; raw["draft"] = draft }
            let controller = PreludeEditorFormsController(state: try EditorFormsWire.decode(EditorFormsState.self, raw)); var commands: [[String: Any]] = []
            controller.send = { commands.append($0); return UUID().uuidString }
            let window = try show(controller); defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
            if form == "element" {
                let name = try XCTUnwrap(find(controller.view, "prelude.forms.setName") as? UITextField)
                name.text = String(repeating: "x", count: 10001); name.sendActions(for: .editingChanged)
                XCTAssertTrue(commands.isEmpty)
                XCTAssertFalse((find(controller.view, "prelude.forms.validation") as! UILabel).isHidden)
            }
            controller.escapePressed()
            XCTAssertEqual(((commands.last?["intent"] as? [String: Any])?["command"] as? [String: Any])?["kind"] as? String, form == "connection" ? "escape" : "cancel")
        }
    }
    /// The height the page keeps a form's subject above: what the sheet covers from the foot.
    func testSheetCoverageIsMeasuredFromTheFoot() throws {
        let display = CGRect(x: 0, y: 0, width: 466, height: 678)
        XCTAssertEqual(PreludeEditorFormsPlugin.covered(by: CGRect(x: 0, y: 282, width: 466, height: 396), in: display), 396)
        // Pulled to the large detent it covers nearly everything; the page then leaves the camera alone
        XCTAssertEqual(PreludeEditorFormsPlugin.covered(by: CGRect(x: 0, y: 58, width: 466, height: 620), in: display), 620)
        // Not on screen yet, or not at all
        XCTAssertEqual(PreludeEditorFormsPlugin.covered(by: CGRect(x: 0, y: 678, width: 466, height: 396), in: display), 0)
        XCTAssertEqual(PreludeEditorFormsPlugin.covered(by: .null, in: display), 0)
        XCTAssertEqual(PreludeEditorFormsPlugin.covered(by: CGRect(x: 0, y: -10, width: 466, height: 700), in: display), 678)
        // The sheet tells the plugin when it settles at another detent
        let controller = PreludeEditorFormsController(state: try EditorFormsWire.decode(EditorFormsState.self, try raw("element")))
        let nav = controller.makeSheet(), sheet = try XCTUnwrap(nav.sheetPresentationController)
        XCTAssertTrue(sheet.delegate === controller)
        var settled = 0; controller.sheetSettled = { settled += 1 }
        controller.sheetPresentationControllerDidChangeSelectedDetentIdentifier(sheet)
        XCTAssertEqual(settled, 1)
        controller.invalidate(); controller.sheetPresentationControllerDidChangeSelectedDetentIdentifier(sheet)
        XCTAssertEqual(settled, 1)
    }
    func testEveryFormIsASheetWithBarActionsAndKeys() throws {
        for form in ["element", "connection", "process"] {
            let controller = PreludeEditorFormsController(state: try EditorFormsWire.decode(EditorFormsState.self, raw(form)))
            let nav = controller.makeSheet()
            let sheet = try XCTUnwrap(nav.sheetPresentationController)
            XCTAssertEqual(sheet.detents.count, 2); XCTAssertEqual(sheet.selectedDetentIdentifier, .medium); XCTAssertTrue(sheet.prefersGrabberVisible)
            XCTAssertEqual(nav.modalPresentationStyle, .pageSheet)
            let window = try show(nav); defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
            XCTAssertEqual(controller.navigationItem.leftBarButtonItem?.accessibilityIdentifier, "prelude.forms.cancel")
            XCTAssertEqual(controller.navigationItem.rightBarButtonItem?.accessibilityIdentifier, form == "connection" ? nil : "prelude.forms.save")
            let keys = controller.keyCommands ?? []
            XCTAssertTrue(keys.contains { $0.input == UIKeyCommand.inputEscape && $0.modifierFlags.isEmpty })
            XCTAssertEqual(keys.contains { $0.input == "\r" && $0.modifierFlags == .command }, form != "connection")
            for width: CGFloat in [390, 466] {
                window.frame = CGRect(x: 0, y: 0, width: width, height: 678); nav.view.frame = window.bounds; nav.view.setNeedsLayout(); nav.view.layoutIfNeeded()
                let table = try XCTUnwrap(find(controller.view, "prelude.forms.sheet") as? UITableView)
                XCTAssertGreaterThan(table.visibleCells.count, form == "connection" ? 0 : 3)
                let image = UIGraphicsImageRenderer(size: nav.view.bounds.size).image { _ in nav.view.drawHierarchy(in: nav.view.bounds, afterScreenUpdates: true) }
                let attachment = XCTAttachment(image: image); attachment.name = "Native \(form) form width \(width)"; attachment.lifetime = .keepAlways; add(attachment)
            }
        }
    }
    func testPortsAreMonospacedRowsAndKindShowsItsName() throws {
        let controller = PreludeEditorFormsController(state: try EditorFormsWire.decode(EditorFormsState.self, raw()))
        var commands: [[String: Any]] = []; controller.send = { commands.append($0); return UUID().uuidString }
        let window = try show(controller.makeSheet()); defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        let remove = try XCTUnwrap(find(controller.view, "prelude.forms.input.remove.temperature") as? UIButton)
        XCTAssertEqual(remove.accessibilityLabel, "Remove input temperature")
        let kind = try XCTUnwrap(find(controller.view, "prelude.forms.kind") as? UIButton)
        XCTAssertEqual(kind.accessibilityValue, "Explicit Discipline"); XCTAssertNotNil(kind.menu)
        let add = try XCTUnwrap(find(controller.view, "prelude.forms.setInputText") as? UITextField)
        XCTAssertTrue(add.font?.fontDescriptor.symbolicTraits.contains(.traitMonoSpace) == true)
        remove.sendActions(for: .touchUpInside)
        XCTAssertEqual(((commands.last?["intent"] as? [String: Any])?["command"] as? [String: Any])?["kind"] as? String, "removePort")
    }
    func testValidationWaitsForTheFieldsFirstEdit() throws {
        var raw = try raw(); var draft = raw["draft"] as! [String: Any], values = draft["values"] as! [String: Any]
        values["name"] = ""; draft["values"] = values; draft["fieldErrors"] = ["name": "Enter an element name"]; draft["canCommit"] = false; raw["draft"] = draft
        let controller = PreludeEditorFormsController(state: try EditorFormsWire.decode(EditorFormsState.self, raw))
        var sent: [(String, [String: Any])] = []; controller.send = { let id = UUID().uuidString; sent.append((id, $0)); return id }
        let window = try show(controller.makeSheet()); defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        XCTAssertNil(find(controller.view, "prelude.forms.error.name"), "No message before the field is edited")
        XCTAssertFalse(controller.isSaveEnabled)
        let field = try XCTUnwrap(find(controller.view, "prelude.forms.setName") as? UITextField)
        field.text = "x"; field.sendActions(for: .editingChanged); field.text = ""; field.sendActions(for: .editingChanged)
        draft["draftRevision"] = (draft["draftRevision"] as! NSNumber).doubleValue + 1; raw["draft"] = draft
        let next = try EditorFormsWire.decode(EditorFormsState.self, raw)
        controller.complete(sent[0].0, EditorFormsResult(status: "applied", state: next, error: nil)); controller.view.layoutIfNeeded()
        XCTAssertNotNil(find(controller.view, "prelude.forms.error.name"), "The message follows the first edit")
    }
    private func until(_ message: String, _ check: () async throws -> Bool) async throws {
        for _ in 0..<200 { if try await check() { return }; try await Task.sleep(nanoseconds: 50_000_000) }
        XCTFail(message); throw NSError(domain: "EditorFormsTests", code: 1)
    }
    func testProductionRootNativeAddEditCommitUndoAndReload() async throws {
        let content = PreludeViewController()
        let container = PreludeNavigationController(rootViewController: content)
        let window = try show(container), web = try XCTUnwrap(content.webView)
        defer { content.editorPlugin.controllerDidTearDown(); content.editorFormsPlugin.controllerDidTearDown(); content.settingsPlugin.controllerDidTearDown(); content.libraryPlugin.controllerDidTearDown(); content.homeControlsPlugin.controllerDidTearDown(); web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
        try await until("Native Home acknowledged") {
            let ready = (try? await web.evaluateJavaScript("!!document.querySelector('[data-testid=home-root]') && !document.querySelector('button[aria-label=Settings]')")) as? Bool
            return content.homeActionItems.first?.primaryAction != nil && ready == true && !web.isLoading
        }
        UIButton(type: .system, primaryAction: content.homeActionItems.first!.primaryAction).sendActions(for: .touchUpInside)
        try await until("Editor route ready") { (try? await web.evaluateJavaScript("location.hash === '#/diagram' && !!document.querySelector('svg')")) as? Bool == true }
        func openCustom() async throws {
            try await until("Native insertion ready") { content.editorPlugin.controller?.acceptsCommand == true }
            let chrome = try XCTUnwrap(content.editorPlugin.controller)
            try await until("Editor DOM relinquished") { (try? await web.evaluateJavaScript("!document.querySelector('[data-testid=view-controls]')")) as? Bool == true }
            try await Task.sleep(nanoseconds: 150_000_000)
            chrome.perform(["kind": "insert", "targetId": NSNull(), "placement": "end"])
            try await until("Native insertion choices") { chrome.state.tools.insertion != nil && chrome.acceptsCommand }
            chrome.perform(["kind": "chooseInsert", "id": "custom", "choice": "custom"])
        }
        try await openCustom()
        try await until("Native element form active") { content.editorFormsPlugin.controller != nil }
        let form = try XCTUnwrap(content.editorFormsPlugin.controller)
        try await until("Acknowledged form hides DOM") { (try? await web.evaluateJavaScript("!document.querySelector('[data-testid=add-element-backdrop]')")) as? Bool == true }
        try await until("Element sheet shown") { self.find(form.view, "prelude.forms.setName") != nil }
        let field = try XCTUnwrap(find(form.view, "prelude.forms.setName") as? UITextField); field.becomeFirstResponder()
        for value in ["Native", "Native element", "Native element final"] { field.text = value; field.sendActions(for: .editingChanged) }
        try await until("Latest native field acknowledged") { form.state.draft.values?.name == "Native element final" && form.isSaveEnabled }
        XCTAssertEqual(field.text, "Native element final")
        form.perform(["kind": "addPort", "side": "output", "name": "x"])
        try await until("Native output accepted") { form.state.draft.values?.outputs == ["x"] && form.isSaveEnabled }
        form.savePressed()
        try await until("Native Save updates canvas and closes") { let rendered = (try? await web.evaluateJavaScript("document.querySelector('svg')?.textContent.includes('Native element final')")) as? Bool; return content.editorFormsPlugin.controller == nil && rendered == true }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true})); true")
        try await until("One Undo removes the committed element") { (try? await web.evaluateJavaScript("!document.querySelector('svg')?.textContent.includes('Native element final')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:true,bubbles:true})); true")
        try await until("Redo restores source") { (try? await web.evaluateJavaScript("document.querySelector('svg')?.textContent.includes('Native element final')")) as? Bool == true }
        try await openCustom()
        try await until("Native target form") { content.editorFormsPlugin.controller != nil }
        let target = try XCTUnwrap(content.editorFormsPlugin.controller)
        try await until("Target sheet shown") { self.find(target.view, "prelude.forms.setName") != nil }
        let targetName = try XCTUnwrap(find(target.view, "prelude.forms.setName") as? UITextField)
        targetName.text = "Native target"; targetName.sendActions(for: .editingChanged)
        try await until("Target named") { target.state.draft.values?.name == "Native target" && target.isSaveEnabled }
        target.perform(["kind": "addPort", "side": "input", "name": "y"])
        try await until("Native input accepted") { target.state.draft.values?.inputs == ["y"] && target.isSaveEnabled }
        target.savePressed()
        try await until("Target committed") { content.editorFormsPlugin.controller == nil }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true})); true")
        let cell = "Array.from(document.querySelectorAll('.connection-cell')).find(e=>e.textContent.includes('Native element final → Native target'))"
        try await until("Connection cell ready") { (try? await web.evaluateJavaScript("!!(" + cell + ")")) as? Bool == true }
        _ = try await web.evaluateJavaScript("(" + cell + ").dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:180,clientY:200})); true")
        try await until("Native connection form") { content.editorFormsPlugin.controller?.state.form == "connection" }
        let connection = try XCTUnwrap(content.editorFormsPlugin.controller)
        try await until("Connection sheet shown") { self.find(connection.view, "prelude.forms.out.x") != nil }
        (find(connection.view, "prelude.forms.out.x") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Output armed") { connection.state.draft.selected?.name == "x" && (self.find(connection.view, "prelude.forms.in.y") as? UIButton)?.isEnabled == true }
        (find(connection.view, "prelude.forms.in.y") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Native connection created") { connection.state.draft.connections?.count == 1 }
        connection.view.layoutIfNeeded()
        let output = try XCTUnwrap(find(connection.view, "prelude.forms.out.x")), input = try XCTUnwrap(find(connection.view, "prelude.forms.in.y"))
        XCTAssertLessThan(output.convert(output.bounds, to: connection.view).maxX, input.convert(input.bounds, to: connection.view).minX)
        let bayImage = UIGraphicsImageRenderer(size: content.view.bounds.size).image { _ in content.view.drawHierarchy(in: content.view.bounds, afterScreenUpdates: true) }
        let bayAttachment = XCTAttachment(image: bayImage); bayAttachment.name = "Native anchored connection patch bay"; bayAttachment.lifetime = .keepAlways; add(bayAttachment)
        connection.escapePressed(); try await until("Escape disarms") { connection.state.draft.selected == nil }
        connection.escapePressed(); try await until("Second Escape closes") { content.editorFormsPlugin.controller == nil }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'v',bubbles:true})); true")
        try await until("Connection inspection targets ready") { (try? await web.evaluateJavaScript("!!document.querySelector('.connection-inspect-target')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('.connection-inspect-target').dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        let inspector = try XCTUnwrap(content.editorPlugin.controller)
        try await until("Native pinned inspection follows the canvas") { !inspector.state.canvas.inspections.isEmpty && self.find(inspector.view, "native-connection-inspection") != nil && inspector.acceptsCommand }
        let pin = inspector.state.canvas.inspections[0]
        inspector.perform(["kind": "moveInspection", "sourceId": pin.sourceId, "targetId": pin.targetId, "dx": 30, "dy": 20])
        try await until("Dragged card retains its diagram-relative offset") { guard let next = inspector.state.canvas.inspections.first else { return false }; return abs(next.x - pin.x - 30) < 1 && abs(next.y - pin.y - 20) < 1 && inspector.acceptsCommand }
        let pinImage = UIGraphicsImageRenderer(size: content.view.bounds.size).image { _ in content.view.drawHierarchy(in: content.view.bounds, afterScreenUpdates: true) }
        let pinAttachment = XCTAttachment(image: pinImage); pinAttachment.name = "Native pinned connection inspection"; pinAttachment.lifetime = .keepAlways; add(pinAttachment)
        inspector.perform(["kind": "closeInspection", "sourceId": pin.sourceId, "targetId": pin.targetId])
        try await until("Inspection closes") { inspector.state.canvas.inspections.isEmpty && inspector.acceptsCommand }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'x',bubbles:true})); true")
        try await until("Process targets ready") { (try? await web.evaluateJavaScript("document.querySelectorAll('.process-step-target').length === 2")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelectorAll('.process-step-target')[0].dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        try await until("First process step") { content.editorPlugin.controller?.state.editor.processDraft.steps.count == 1 }
        _ = try await web.evaluateJavaScript("document.querySelectorAll('.process-step-target')[1].dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        try await until("Process can commit") { content.editorPlugin.controller?.state.editor.processDraft.canCommit == true }
        let chrome = try XCTUnwrap(content.editorPlugin.controller)
        let draftImage = UIGraphicsImageRenderer(size: content.view.bounds.size).image { _ in content.view.drawHierarchy(in: content.view.bounds, afterScreenUpdates: true) }
        let draftAttachment = XCTAttachment(image: draftImage); draftAttachment.name = "Native compact process draft"; draftAttachment.lifetime = .keepAlways; add(draftAttachment)
        chrome.perform(["kind": "editor", "intent": ["document": chrome.state.editor.document!.wire, "stateRevision": chrome.state.editor.stateRevision, "command": ["kind": "commitProcess"]]])
        try await until("Process path created") { (try? await web.evaluateJavaScript("!!document.querySelector('.process-hit-area')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('.process-hit-area').dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        try await until("Native process editor") { content.editorFormsPlugin.controller?.state.form == "process" }
        let process = try XCTUnwrap(content.editorFormsPlugin.controller), originalSteps = process.state.draft.steps!
        try await until("Process sheet shown") { self.find(process.view, "prelude.forms.down.0") != nil }
        (find(process.view, "prelude.forms.down.0") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Process reordered") { process.state.draft.steps == Array(originalSteps.reversed()) && process.isSaveEnabled }
        process.savePressed()
        try await until("Process Save closes") { content.editorFormsPlugin.controller == nil }
        _ = try await web.evaluateJavaScript("document.querySelector('.process-hit-area').dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        try await until("Reordered process persisted") { content.editorFormsPlugin.controller?.state.draft.steps == Array(originalSteps.reversed()) }
        content.editorFormsPlugin.controller?.perform(["kind": "delete"])
        try await until("Native process delete closes") { content.editorFormsPlugin.controller == nil }
        try await until("Editor available for grouping") { chrome.acceptsCommand }
        func edit(_ command: [String: Any]) {
            chrome.perform(["kind": "editor", "intent": ["document": chrome.state.editor.document!.wire, "stateRevision": chrome.state.editor.stateRevision, "command": command]])
        }
        edit(["kind": "setMode", "mode": "select"])
        try await until("Selection mode ready") { chrome.state.editor.mode == "select" && chrome.acceptsCommand }
        for element in chrome.state.tools.elements {
            edit(["kind": "toggleSelection", "elementId": element.id])
            try await until("Element selected") { chrome.state.editor.selection.contains(where: { $0.id == element.id }) && chrome.acceptsCommand }
        }
        edit(["kind": "wrap", "type": "group"])
        try await until("Native group created") { chrome.state.tools.elements.contains(where: { $0.container }) && chrome.acceptsCommand }
        let groupId = chrome.state.tools.elements.first(where: { $0.container })!.id
        chrome.perform(["kind": "element", "id": groupId, "action": "saveGroup"])
        try await until("Native captured group preview") { chrome.state.tools.group?.preview != nil && chrome.acceptsCommand }
        let hiddenGroupDOM = try await web.evaluateJavaScript("!document.querySelector('[data-testid=save-group-backdrop]')") as? Bool
        XCTAssertEqual(hiddenGroupDOM, true)
        let firstPreview = chrome.state.tools.group?.preview
        let savedName = "native_group_" + UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "_")
        let groupFile = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("Prelude/groups/\(savedName).json")
        defer { try? FileManager.default.removeItem(at: groupFile) }
        chrome.perform(["kind": "editGroup", "name": savedName, "description": "Native save verification"])
        try await until("Group name changes the renderer preview") { chrome.state.tools.group?.name == savedName && chrome.state.tools.group?.preview != nil && chrome.state.tools.group?.preview != firstPreview && chrome.acceptsCommand }
        chrome.perform(["kind": "captureGroup", "name": savedName, "description": "Native save verification"])
        try await until("Group persisted through shared queue") { chrome.state.tools.group == nil && chrome.acceptsCommand && FileManager.default.fileExists(atPath: groupFile.path) }
        chrome.perform(["kind": "element", "id": groupId, "action": "saveGroup"])
        try await until("Capture reopened") { chrome.state.tools.group?.preview != nil && chrome.acceptsCommand }
        chrome.perform(["kind": "cancelTool"])
        try await until("Group capture cancelled") { chrome.state.tools.group == nil && chrome.acceptsCommand }
        chrome.perform(["kind": "element", "id": groupId, "action": "collapse"])
        try await until("Native collapse") { chrome.state.tools.elements.first(where: { $0.id == groupId })?.collapsed == true && chrome.acceptsCommand }
        chrome.perform(["kind": "element", "id": groupId, "action": "delete"])
        try await until("Native group delete choices") { chrome.state.tools.deletion?.id == groupId && chrome.acceptsCommand }
        chrome.perform(["kind": "confirmDelete", "id": groupId, "keepContents": true])
        try await until("Ungroup preserves children") { chrome.state.tools.elements.count == 2 && chrome.state.tools.deletion == nil && chrome.acceptsCommand }
        let plugin = content.editorFormsPlugin
        let mutation: [String: Any] = ["ownerId": owner, "revision": 1, "state": try raw("connection")]
        let ack = try await web.callAsyncJavaScript("return await window.Capacitor.nativePromise('PreludeEditorForms','activate',payload)", arguments: ["payload": mutation], in: nil, contentWorld: .page) as? [String: Any]
        XCTAssertEqual(ack?["active"] as? Bool, true); XCTAssertNotNil(plugin.controller)
        plugin.rendererWillReload(); XCTAssertNil(plugin.controller); XCTAssertEqual(container.viewControllers.count, 1)
    }
}
