// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import XCTest
import UIKit
import WebKit
@testable import App

@MainActor final class PreludeEditorTests: XCTestCase {
    private let owner = "11111111-1111-4111-8111-111111111111"
    private func raw() throws -> [String: Any] {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "native-editor-surface", withExtension: "json"))
        return try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as! [String: Any]
    }
    private func show(_ controller: UIViewController) throws -> UIWindow {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene); window.rootViewController = controller; window.makeKeyAndVisible(); controller.view.layoutIfNeeded(); return window
    }
    private func until(_ message: String, _ check: () async throws -> Bool) async throws {
        for _ in 0..<200 { if try await check() { return }; try await Task.sleep(nanoseconds: 50_000_000) }
        XCTFail(message); throw NSError(domain: "EditorTests", code: 1)
    }
    func testContractAndRevisionOwnership() throws {
        let raw = try raw(); XCTAssertTrue(EditorWire.state(raw))
        let model = PreludeEditorModel(), mutation = try EditorMutation(["ownerId": owner, "revision": 1, "state": raw])
        try model.apply(mutation, activation: true)
        let command: [String: Any] = ["surfaceId": "doc-1", "revision": 1, "document": ["documentId": "doc-1", "revision": 1], "action": ["kind": "captureView"]]
        XCTAssertNotNil(model.request(command))
        var stale = command; stale["revision"] = 0; XCTAssertNil(model.request(stale))
        stale = command; stale["document"] = ["documentId": "new", "revision": 1]; XCTAssertNil(model.request(stale))
        XCTAssertFalse(EditorWire.action(["kind": "exportScale", "value": true]))
        XCTAssertFalse(EditorWire.action(["kind": "exportSize", "width": -1, "height": 5, "unit": "in"]))
        XCTAssertFalse(EditorWire.action(["kind": "zoom", "value": 6]))
        XCTAssertThrowsError(try model.apply(mutation, activation: false))
        XCTAssertFalse(model.deactivate(UUID().uuidString)); XCTAssertTrue(model.deactivate(owner))
        XCTAssertThrowsError(try model.apply(mutation, activation: true))
    }
    func testPanelsReserveCanvasAndPendingRequestsCannotRepeat() throws {
        var raw = try raw(), editor = raw["editor"] as! [String: Any]
        editor["views"] = ["open": true, "canToggle": true]; raw["editor"] = editor
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw))
        var count = 0; controller.send = { _ in count += 1; return "one" }
        let host = UIViewController(), window = try show(host)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        host.addChild(controller); host.view.addSubview(controller.view); controller.didMove(toParent: host)
        for width: CGFloat in [390, 1024] {
            controller.view.frame = CGRect(x: 0, y: 0, width: width, height: 800); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
            let top = controller.insets["top"]!, bottom = controller.insets["bottom"]!, right = controller.insets["right"]!, left = controller.insets["left"]!
            XCTAssertLessThan(top + bottom, 800); XCTAssertLessThan(right + left, Double(width))
            if width < 700 { XCTAssertGreaterThan(bottom, 50) } else { XCTAssertGreaterThanOrEqual(right, 320) }
        }
        controller.perform(["kind": "captureView"]); controller.perform(["kind": "captureView"]); XCTAssertEqual(count, 1)
        controller.complete("one", EditorResult(status: "stale", error: nil, state: controller.state))
        controller.perform(["kind": "captureView"]); XCTAssertEqual(count, 2)
        controller.invalidate(); controller.perform(["kind": "captureView"]); XCTAssertEqual(count, 2)
    }
    func testProductionEditorViewsExportGeometryAndFallback() async throws {
        let content = PreludeViewController(), container = PreludeNavigationController()
        container.setViewControllers([content], animated: false)
        let window = try show(container), web = try XCTUnwrap(content.webView)
        defer { content.editorPlugin.controllerDidTearDown(); content.editorFormsPlugin.controllerDidTearDown(); content.settingsPlugin.controllerDidTearDown(); content.libraryPlugin.controllerDidTearDown(); content.homeControlsPlugin.controllerDidTearDown(); web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
        try await until("Home ready") {
            let ready = (try? await web.evaluateJavaScript("!!document.querySelector('[data-testid=home-root]') && !document.querySelector('button[aria-label=Settings]')")) as? Bool
            return content.toolbarItems?.first?.primaryAction != nil && ready == true && !web.isLoading
        }
        UIButton(type: .system, primaryAction: content.toolbarItems!.first!.primaryAction).sendActions(for: .touchUpInside)
        try await until("Native editor acknowledged") {
            let hidden = (try? await web.evaluateJavaScript("!document.querySelector('[data-testid=view-controls]') && !!document.querySelector('svg.touch-canvas')")) as? Bool
            return content.editorPlugin.controller != nil && hidden == true
        }
        let editor = try XCTUnwrap(content.editorPlugin.controller)
        func command(_ value: [String: Any]) {
            editor.perform(["kind": "editor", "intent": ["document": editor.state.editor.document!.wire, "stateRevision": editor.state.editor.stateRevision, "command": value]])
        }
        try await until("Native insertion enabled") { editor.acceptsCommand && editor.state.editor.enabled }
        editor.perform(["kind": "insert", "targetId": NSNull(), "placement": "end"])
        try await until("Insertion catalog") { editor.state.tools.insertion?.choices.contains(where: { $0.kind == "template" }) == true && editor.acceptsCommand }
        let choice = try XCTUnwrap(editor.state.tools.insertion?.choices.first(where: { $0.kind == "template" }))
        editor.perform(["kind": "chooseInsert", "id": choice.id, "choice": "template"])
        try await until("Element ready for export") { !editor.state.tools.elements.isEmpty && editor.state.tools.insertion == nil && editor.acceptsCommand && editor.state.editor.enabled }
        // Insertion follows the new element with a 700 ms camera animation.
        try await Task.sleep(nanoseconds: 850_000_000)
        editor.perform(["kind": "captureView"])
        try await until("View captured") { editor.state.views.count == 1 }
        // Completion follows the state update; wait for the next run-loop turn before the next native event.
        try await Task.sleep(nanoseconds: 150_000_000)
        let id = editor.state.views[0].id
        editor.perform(["kind": "renameView", "id": id, "name": "Native overview"])
        try await until("View renamed") { editor.state.views.first?.name == "Native overview" }
        try await Task.sleep(nanoseconds: 150_000_000)
        let centerScript = "(()=>{const s=document.querySelector('svg.touch-canvas'),t=s.__zoom;return {x:(s.clientWidth/2-t.x)/t.k,y:(s.clientHeight/2-t.y)/t.k}})()"
        let beforePanel = try await web.evaluateJavaScript(centerScript) as! [String: Double]
        command(["kind": "toggleViews"])
        try await until("Views shown") { editor.state.editor.views.open }
        try await Task.sleep(nanoseconds: 150_000_000)
        let afterPanel = try await web.evaluateJavaScript(centerScript) as! [String: Double]
        XCTAssertEqual(beforePanel["x"]!, afterPanel["x"]!, accuracy: 1, "Native panels preserve the center of the diagram viewport")
        XCTAssertEqual(beforePanel["y"]!, afterPanel["y"]!, accuracy: 1)
        let metrics = try await web.evaluateJavaScript("(()=>{const s=document.querySelector('svg.touch-canvas'),r=s.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,left:r.left,windowWidth:innerWidth,windowHeight:innerHeight}})()") as! [String: Double]
        XCTAssertGreaterThan(metrics["width"]!, 0); XCTAssertGreaterThan(metrics["height"]!, 0)
        XCTAssertEqual(metrics["top"]!, editor.insets["top"]!, accuracy: 1)
        XCTAssertEqual(metrics["height"]!, metrics["windowHeight"]! - editor.insets["top"]! - editor.insets["bottom"]!, accuracy: 1)
        command(["kind": "setMode", "mode": "export"])
        try await until("Export ready") { editor.state.editor.mode == "export" && editor.state.exporting.available }
        try await Task.sleep(nanoseconds: 150_000_000)
        editor.perform(["kind": "exportSize", "width": 165.1, "height": 114.3, "unit": "mm"])
        try await until("Unit and dimensions acknowledged atomically") { editor.state.exporting.unit == "mm" && editor.state.exporting.width == 165.1 }
        try await Task.sleep(nanoseconds: 250_000_000)
        XCTAssertTrue(content.view.subviews.last === editor.view, "Native chrome must be above Capacitor’s web host")
        let image = UIGraphicsImageRenderer(size: content.view.bounds.size).image { _ in content.view.drawHierarchy(in: content.view.bounds, afterScreenUpdates: true) }
        let attachment = XCTAttachment(image: image); attachment.name = "Native editor export"; attachment.lifetime = .keepAlways; add(attachment)
        for format in ["svg", "pdf"] {
            editor.perform(["kind": "exportFormat", "format": format])
            try await until("Export format ready") { editor.state.exporting.format == format && editor.acceptsCommand }
            editor.perform(["kind": "export"])
            try await until("Native export picker") { guard let picker = content.presentedViewController as? UIDocumentPickerViewController else { return false }; return !picker.isBeingPresented && picker.view.window != nil }
            let picker = try XCTUnwrap(content.presentedViewController as? UIDocumentPickerViewController)
            let staged = FileManager.default.temporaryDirectory.appendingPathComponent("n2-diagram.\(format)")
            let bytes = try Data(contentsOf: staged)
            XCTAssertGreaterThan(bytes.count, 100)
            if format == "pdf" { XCTAssertTrue(String(decoding: bytes.prefix(5), as: UTF8.self).hasPrefix("%PDF")) }
            else { XCTAssertTrue(String(decoding: bytes, as: UTF8.self).contains("<svg")) }
            picker.delegate?.documentPickerWasCancelled?(picker); picker.dismiss(animated: false)
            try await until("Cancelled export releases busy state") { content.presentedViewController == nil && !editor.state.exporting.busy && editor.acceptsCommand }
            XCTAssertNil(editor.state.exporting.error); XCTAssertFalse(FileManager.default.fileExists(atPath: staged.path))
        }
        content.editorPlugin.rendererWillReload()
        try await until("Fallback returns after loss of native presentation") { (try? await web.evaluateJavaScript("!!document.querySelector('button[aria-label=Pan]') || !!document.querySelector('[data-testid=toolbar]') || !!document.querySelector('input[aria-label=\"Figure width\"]')")) as? Bool == true }
        XCTAssertNil(content.editorPlugin.controller)
    }
    func testProductionNativeTypesAddEditDeleteAndBack() async throws {
        let content = PreludeViewController(), container = PreludeNavigationController()
        container.setViewControllers([content], animated: false)
        let window = try show(container), web = try XCTUnwrap(content.webView)
        defer { content.typesPlugin.controllerDidTearDown(); content.editorPlugin.controllerDidTearDown(); content.editorFormsPlugin.controllerDidTearDown(); content.settingsPlugin.controllerDidTearDown(); content.libraryPlugin.controllerDidTearDown(); content.homeControlsPlugin.controllerDidTearDown(); web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
        try await until("Home ready") {
            let ready = (try? await web.evaluateJavaScript("!!document.querySelector('[data-testid=home-root]') && !document.querySelector('button[aria-label=Settings]')")) as? Bool
            return content.toolbarItems?.first?.primaryAction != nil && ready == true && !web.isLoading
        }
        UIButton(type: .system, primaryAction: content.toolbarItems!.first!.primaryAction).sendActions(for: .touchUpInside)
        try await until("Editor ready") { content.editorPlugin.controller?.acceptsCommand == true }
        try await Task.sleep(nanoseconds: 200_000_000)
        let editor = try XCTUnwrap(content.editorPlugin.controller)
        editor.perform(["kind": "editor", "intent": ["document": editor.state.editor.document!.wire, "stateRevision": editor.state.editor.stateRevision, "command": ["kind": "navigate", "to": "types"]]])

        try await until("Native Types ready") { content.typesPlugin.controller?.acceptsCommand == true }
        try await Task.sleep(nanoseconds: 150_000_000)
        let types = try XCTUnwrap(content.typesPlugin.controller)
        let hidden = try await web.evaluateJavaScript("!document.querySelector('[data-testid=diagram-list]')") as? Bool
        XCTAssertEqual(hidden, true)
        types.perform(["kind": "add"])
        try await until("Add draft") { types.state.form != nil && types.acceptsCommand }
        types.perform(["kind": "setValues", "values": ["name": "Native type", "type": "explicit", "inputs": ["speed"], "outputs": ["lift"]]])
        try await until("Type values accepted") { types.state.form?.values.name == "Native type" && types.state.form?.errors.isEmpty == true && types.acceptsCommand }
        types.perform(["kind": "commit"])
        try await until("Type created") { types.state.templates.count == 1 && types.state.form == nil && types.acceptsCommand }
        let id = types.state.templates[0].id
        types.perform(["kind": "detail", "id": id])
        try await until("Type detail") { types.state.detailId == id && types.acceptsCommand }
        types.perform(["kind": "edit", "id": id])
        try await until("Edit draft") { types.state.form?.id == id && types.acceptsCommand }
        types.perform(["kind": "setValues", "values": ["name": "Edited type", "type": "implicit", "inputs": ["speed", "alpha"], "outputs": ["lift"]]])
        try await until("Edit accepted") { types.state.form?.values.name == "Edited type" && types.acceptsCommand }
        types.perform(["kind": "commit"])
        try await until("Type edit committed") { types.state.form == nil && types.state.templates.first?.inputs == ["speed", "alpha"] && types.acceptsCommand }
        let image = UIGraphicsImageRenderer(size: content.view.bounds.size).image { _ in content.view.drawHierarchy(in: content.view.bounds, afterScreenUpdates: true) }
        let attachment = XCTAttachment(image: image); attachment.name = "Native diagram types"; attachment.lifetime = .keepAlways; add(attachment)
        types.perform(["kind": "delete", "id": id])
        try await until("Unused type removed") { types.state.templates.isEmpty && types.acceptsCommand }
        types.perform(["kind": "back"])
        try await until("Returned to native editor") { content.typesPlugin.controller == nil && content.editorPlugin.controller != nil }
    }

    func testHomeShelfOwnershipAndCrash() throws {
        let state: [String: Any] = ["surfaceId": "test-home", "revision": 1, "appearance": "system", "crash": NSNull(), "recent": [], "recovery": [], "loading": false, "busy": false, "error": NSNull()]
        XCTAssertTrue(HomeShelfWire.state(state))
        let model = PreludeHomeShelfModel()
        try model.apply(HomeShelfMutation(["ownerId": owner, "revision": 1, "state": state]), activation: true)
        XCTAssertNotNil(model.request(["surfaceId": "test-home", "revision": 1, "action": ["kind": "dismissError"]]))
        XCTAssertNil(model.request(["surfaceId": "test-home", "revision": 0, "action": ["kind": "dismissError"]]))
        var malformed = state; malformed["busy"] = 1; XCTAssertFalse(HomeShelfWire.state(malformed))
        var crash = state; crash["crash"] = ["message": "Test failure", "canSave": true, "saved": NSNull(), "saveError": NSNull()]
        let screen = PreludeHomeShelfController(state: try EditorFormsWire.decode(HomeShelfState.self, crash))
        let window = try show(screen)
        defer { screen.invalidate(); window.isHidden = true; window.rootViewController = nil }
        let table = try XCTUnwrap(screen.view.subviews.first as? UITableView)
        XCTAssertEqual(screen.tableView(table, numberOfRowsInSection: 0), 4)
        var commands: [[String: Any]] = []; screen.send = { commands.append($0); return "one" }
        screen.tableView(table, didSelectRowAt: IndexPath(row: 3, section: 0))
        XCTAssertEqual((commands.first?["action"] as? [String: Any])?["kind"] as? String, "saveCopy")
        XCTAssertFalse(model.deactivate(UUID().uuidString)); XCTAssertTrue(model.deactivate(owner))
        XCTAssertThrowsError(try model.apply(HomeShelfMutation(["ownerId": owner, "revision": 1, "state": state]), activation: true))
    }

    func testProductionHomeShelfPreviewMissingFileAndRecovery() async throws {
        let fm = FileManager.default, id = UUID().uuidString.lowercased()
        let library = fm.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("Prelude")
        let recoveryDir = library.appendingPathComponent("recovery")
        try fm.createDirectory(at: recoveryDir, withIntermediateDirectories: true)
        let documents = fm.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let name = "native-shelf-\(id).json", missing = "native-missing-\(id).json"
        let file = documents.appendingPathComponent(name), recoveryFile = recoveryDir.appendingPathComponent("\(id).json"), recentFile = library.appendingPathComponent("recent.json")
        let previous = try? Data(contentsOf: recentFile)
        let diagram: [String: Any] = ["disciplines": [["id": "shelf-fixture", "name": "Recovered simulator analysis", "type": "explicit"]]]
        try JSONSerialization.data(withJSONObject: diagram).write(to: file)
        try JSONSerialization.data(withJSONObject: ["version": 1, "savedAt": "2099-01-01T00:00:00Z", "filePath": name, "diagram": diagram]).write(to: recoveryFile)
        try JSONSerialization.data(withJSONObject: [missing, name]).write(to: recentFile)
        defer { try? fm.removeItem(at: file); try? fm.removeItem(at: recoveryFile); if let previous { try? previous.write(to: recentFile) } else { try? fm.removeItem(at: recentFile) } }
        let content = PreludeViewController(), container = PreludeNavigationController()
        container.setViewControllers([content], animated: false)
        let window = try show(container), web = try XCTUnwrap(content.webView)
        defer { content.homeShelfPlugin.controllerDidTearDown(); content.editorPlugin.controllerDidTearDown(); content.homeControlsPlugin.controllerDidTearDown(); web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
        try await until("Native recent and recovery previews") {
            guard let shelf = content.homeShelfPlugin.controller else { return false }
            return shelf.state.recent.contains { $0.name.contains(id) && $0.status == "ready" } && shelf.state.recovery.contains { $0.name.contains(id) && $0.preview != nil } && shelf.acceptsCommand
        }
        let shelf = try XCTUnwrap(content.homeShelfPlugin.controller)
        let duplicate = try await web.evaluateJavaScript("!!document.querySelector('[data-testid=recovered-diagrams]')") as? Bool
        XCTAssertEqual(duplicate, false)
        let image = UIGraphicsImageRenderer(size: content.view.bounds.size).image { _ in content.view.drawHierarchy(in: content.view.bounds, afterScreenUpdates: true) }
        let attachment = XCTAttachment(image: image); attachment.name = "Native Home shelf"; attachment.lifetime = .keepAlways; add(attachment)
        let bad = try XCTUnwrap(shelf.state.recent.first { $0.status == "missing" })
        shelf.perform(["kind": "open", "id": bad.id])
        try await until("Native missing-file error") { shelf.state.error != nil && shelf.acceptsCommand }
        shelf.perform(["kind": "dismissError"])
        try await until("Error dismissal restores actions") { shelf.state.error == nil && shelf.acceptsCommand }
        let recovery = try XCTUnwrap(shelf.state.recovery.first { $0.name.contains(id) })
        shelf.perform(["kind": "restore", "id": recovery.id])
        try await until("Recovered document in native editor") { content.editorPlugin.controller?.state.tools.elements.contains { $0.id == "shelf-fixture" } == true }
        XCTAssertFalse(fm.fileExists(atPath: recoveryFile.path))
        XCTAssertTrue(content.editorPlugin.controller?.state.editor.document?.dirty == true)
    }

    func testTypesEmptyCatalogAndDraftWireRoundTrip() throws {
        var raw: [String: Any] = ["surfaceId": "doc", "revision": 1, "document": ["documentId": "doc", "revision": 1], "appearance": "light", "templates": [], "detailId": NSNull(), "form": NSNull(), "deletion": NSNull(), "busy": false, "error": NSNull()]
        XCTAssertTrue(TypesWire.state(raw))
        let model = PreludeTypesModel()
        try model.apply(TypesMutation(["ownerId": owner, "revision": 1, "state": raw]), activation: true)
        let values: [String: Any] = ["name": "Example", "type": "explicit", "inputs": ["x"], "outputs": []]
        raw["form"] = ["id": NSNull(), "values": values, "errors": []]; raw["revision"] = 2
        try model.apply(TypesMutation(["ownerId": owner, "revision": 2, "state": raw]), activation: false)
        XCTAssertEqual(model.state?.form?.values.inputs, ["x"])
        XCTAssertNotNil(model.request(["surfaceId": "doc", "revision": 2, "document": ["documentId": "doc", "revision": 1], "action": ["kind": "setValues", "values": values]]))
        raw["templates"] = [values.merging(["id": "t", "instances": 0, "saved": false]) { _, n in n }]
        XCTAssertTrue(TypesWire.state(raw))
        raw["busy"] = 0; XCTAssertFalse(TypesWire.state(raw))
    }
    func testNativeTextFieldKeepsMenuShortcuts() throws {
        let content = PreludeViewController(), container = PreludeNavigationController()
        container.setViewControllers([content], animated: false)
        let window = try show(container), model = PreludeMenuModel.shared
        let enabled = model.enabled, checked = model.checked
        defer { model.setState(enabled: enabled, checked: checked); content.webView?.stopLoading(); window.isHidden = true; window.rootViewController = nil }
        model.setState(enabled: ["new"], checked: [])
        let command = UICommand(title: "New", action: PreludeMenuModel.action, propertyList: "new")
        XCTAssertTrue(content.canPerformAction(PreludeMenuModel.action, withSender: command))
        let field = UITextField(frame: CGRect(x: 20, y: 100, width: 200, height: 44)); content.view.addSubview(field)
        XCTAssertTrue(field.becomeFirstResponder())
        XCTAssertFalse(content.canPerformAction(PreludeMenuModel.action, withSender: command))
        field.resignFirstResponder()
        XCTAssertTrue(content.canPerformAction(PreludeMenuModel.action, withSender: command))
    }

    func testRendererReloadShowsIndependentRecoveryUntilPageReturns() async throws {
        let content = PreludeViewController(), container = PreludeNavigationController(rootViewController: content)
        let window = try show(container), web = try XCTUnwrap(content.webView as? PreludeHomeWebView)
        defer { web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
        try await until("Initial Home") { content.homeShelfPlugin.controller != nil }
        web.onReload?() // Same native cancellation path used by Capacitor termination recovery.
        XCTAssertTrue(content.view.subviews.contains { $0.accessibilityIdentifier == "native-renderer-recovery" })
        XCTAssertNil(content.homeShelfPlugin.controller)
        web.reload()
        try await until("Reloaded native Home dismisses recovery") { content.homeShelfPlugin.controller != nil && !content.view.subviews.contains { $0.accessibilityIdentifier == "native-renderer-recovery" } }
    }

}
