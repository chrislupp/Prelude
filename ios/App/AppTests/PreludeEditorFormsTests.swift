// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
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
    func testEveryFormFitsCompactAndWideLayouts() throws {
        for form in ["element", "connection", "process"] {
            let controller = PreludeEditorFormsController(state: try EditorFormsWire.decode(EditorFormsState.self, raw(form)))
            let window = try show(controller); defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
            for width: CGFloat in [390, 1024] {
                window.frame = CGRect(x: 0, y: 0, width: width, height: 850); controller.view.frame = window.bounds; controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
                let panel = try XCTUnwrap(find(controller.view, "prelude.forms.sheet")); let safe = controller.view.safeAreaLayoutGuide.layoutFrame
                XCTAssertEqual(panel.bounds.width, min(640, safe.width - 16), accuracy: 1)
                XCTAssertGreaterThanOrEqual(panel.frame.minX, safe.minX); XCTAssertLessThanOrEqual(panel.frame.maxX, safe.maxX)
                let image = UIGraphicsImageRenderer(size: controller.view.bounds.size).image { _ in controller.view.drawHierarchy(in: controller.view.bounds, afterScreenUpdates: true) }
                let attachment = XCTAttachment(image: image); attachment.name = "Native \(form) form width \(width)"; attachment.lifetime = .keepAlways; add(attachment)
            }
        }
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
            return content.toolbarItems?.first?.primaryAction != nil && ready == true && !web.isLoading
        }
        UIButton(type: .system, primaryAction: content.toolbarItems!.first!.primaryAction).sendActions(for: .touchUpInside)
        try await until("Editor route ready") { (try? await web.evaluateJavaScript("location.hash === '#/diagram' && !!document.querySelector('svg')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'a',bubbles:true})); true")
        try await until("Canvas insertion affordance") { (try? await web.evaluateJavaScript("!!document.querySelector('.add-element-btn')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('.add-element-btn').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:180,clientY:200})); true")
        try await until("Custom element choice") { (try? await web.evaluateJavaScript("!!document.querySelector('[data-testid=add-custom-element]')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('[data-testid=add-custom-element]').click(); true")
        try await until("Native element form active") { content.editorFormsPlugin.controller != nil }
        let form = try XCTUnwrap(content.editorFormsPlugin.controller)
        try await until("Acknowledged form hides DOM") { (try? await web.evaluateJavaScript("!document.querySelector('[data-testid=add-element-backdrop]')")) as? Bool == true }
        let field = try XCTUnwrap(find(form.view, "prelude.forms.setName") as? UITextField); field.becomeFirstResponder()
        for value in ["Native", "Native element", "Native element final"] { field.text = value; field.sendActions(for: .editingChanged) }
        try await until("Latest native field acknowledged") { form.state.draft.values?.name == "Native element final" && (self.find(form.view, "prelude.forms.save") as? UIButton)?.isEnabled == true }
        XCTAssertEqual(field.text, "Native element final")
        form.perform(["kind": "addPort", "side": "output", "name": "x"])
        try await until("Native output accepted") { form.state.draft.values?.outputs == ["x"] && (self.find(form.view, "prelude.forms.save") as? UIButton)?.isEnabled == true }
        (find(form.view, "prelude.forms.save") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Native Save updates canvas and closes") { let rendered = (try? await web.evaluateJavaScript("document.querySelector('svg')?.textContent.includes('Native element final')")) as? Bool; return content.editorFormsPlugin.controller == nil && rendered == true }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true})); true")
        try await until("One Undo removes the committed element") { (try? await web.evaluateJavaScript("!document.querySelector('svg')?.textContent.includes('Native element final')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,shiftKey:true,bubbles:true})); true")
        try await until("Redo restores source") { (try? await web.evaluateJavaScript("document.querySelector('svg')?.textContent.includes('Native element final')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('.add-element-btn').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:180,clientY:200})); true")
        try await until("Second custom choice") { (try? await web.evaluateJavaScript("!!document.querySelector('[data-testid=add-custom-element]')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('[data-testid=add-custom-element]').click(); true")
        try await until("Native target form") { content.editorFormsPlugin.controller != nil }
        let target = try XCTUnwrap(content.editorFormsPlugin.controller)
        let targetName = try XCTUnwrap(find(target.view, "prelude.forms.setName") as? UITextField)
        targetName.text = "Native target"; targetName.sendActions(for: .editingChanged)
        try await until("Target named") { target.state.draft.values?.name == "Native target" && (self.find(target.view, "prelude.forms.save") as? UIButton)?.isEnabled == true }
        target.perform(["kind": "addPort", "side": "input", "name": "y"])
        try await until("Native input accepted") { target.state.draft.values?.inputs == ["y"] && (self.find(target.view, "prelude.forms.save") as? UIButton)?.isEnabled == true }
        (find(target.view, "prelude.forms.save") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Target committed") { content.editorFormsPlugin.controller == nil }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'c',bubbles:true})); true")
        let cell = "Array.from(document.querySelectorAll('.connection-cell')).find(e=>e.textContent.includes('Native element final → Native target'))"
        try await until("Connection cell ready") { (try? await web.evaluateJavaScript("!!(" + cell + ")")) as? Bool == true }
        _ = try await web.evaluateJavaScript("(" + cell + ").dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:180,clientY:200})); true")
        try await until("Native connection form") { content.editorFormsPlugin.controller?.state.form == "connection" }
        let connection = try XCTUnwrap(content.editorFormsPlugin.controller)
        (find(connection.view, "prelude.forms.out.x") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Output armed") { connection.state.draft.selected?.name == "x" && (self.find(connection.view, "prelude.forms.in.y") as? UIButton)?.isEnabled == true }
        (find(connection.view, "prelude.forms.in.y") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Native connection created") { connection.state.draft.connections?.count == 1 }
        connection.escapePressed(); try await until("Escape disarms") { connection.state.draft.selected == nil }
        connection.escapePressed(); try await until("Second Escape closes") { content.editorFormsPlugin.controller == nil }
        _ = try await web.evaluateJavaScript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'x',bubbles:true})); true")
        try await until("Process targets ready") { (try? await web.evaluateJavaScript("document.querySelectorAll('.process-step-target').length === 2")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelectorAll('.process-step-target')[0].dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        try await until("First process step") { content.editorPlugin.controller?.state.editor.processDraft.steps.count == 1 }
        _ = try await web.evaluateJavaScript("document.querySelectorAll('.process-step-target')[1].dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        try await until("Process can commit") { content.editorPlugin.controller?.state.editor.processDraft.canCommit == true }
        let chrome = try XCTUnwrap(content.editorPlugin.controller)
        chrome.perform(["kind": "editor", "intent": ["document": chrome.state.editor.document!.wire, "stateRevision": chrome.state.editor.stateRevision, "command": ["kind": "commitProcess"]]])
        try await until("Process path created") { (try? await web.evaluateJavaScript("!!document.querySelector('.process-hit-area')")) as? Bool == true }
        _ = try await web.evaluateJavaScript("document.querySelector('.process-hit-area').dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        try await until("Native process editor") { content.editorFormsPlugin.controller?.state.form == "process" }
        let process = try XCTUnwrap(content.editorFormsPlugin.controller), originalSteps = process.state.draft.steps!
        (find(process.view, "prelude.forms.down.0") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Process reordered") { process.state.draft.steps == Array(originalSteps.reversed()) && (self.find(process.view, "prelude.forms.save") as? UIButton)?.isEnabled == true }
        (find(process.view, "prelude.forms.save") as! UIButton).sendActions(for: .touchUpInside)
        try await until("Process Save closes") { content.editorFormsPlugin.controller == nil }
        _ = try await web.evaluateJavaScript("document.querySelector('.process-hit-area').dispatchEvent(new MouseEvent('click',{bubbles:true})); true")
        try await until("Reordered process persisted") { content.editorFormsPlugin.controller?.state.draft.steps == Array(originalSteps.reversed()) }
        content.editorFormsPlugin.controller?.perform(["kind": "delete"])
        try await until("Native process delete closes") { content.editorFormsPlugin.controller == nil }
        let plugin = content.editorFormsPlugin
        let mutation: [String: Any] = ["ownerId": owner, "revision": 1, "state": try raw("connection")]
        let ack = try await web.callAsyncJavaScript("return await window.Capacitor.nativePromise('PreludeEditorForms','activate',payload)", arguments: ["payload": mutation], in: nil, contentWorld: .page) as? [String: Any]
        XCTAssertEqual(ack?["active"] as? Bool, true); XCTAssertNotNil(plugin.controller)
        plugin.rendererWillReload(); XCTAssertNil(plugin.controller); XCTAssertEqual(container.viewControllers.count, 1)
    }
}
