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
        editor.perform(["kind": "captureView"])
        try await until("View captured") { editor.state.views.count == 1 }
        // Completion follows the state update; wait for the next run-loop turn before the next native event.
        try await Task.sleep(nanoseconds: 150_000_000)
        let id = editor.state.views[0].id
        editor.perform(["kind": "renameView", "id": id, "name": "Native overview"])
        try await until("View renamed") { editor.state.views.first?.name == "Native overview" }
        try await Task.sleep(nanoseconds: 150_000_000)
        command(["kind": "toggleViews"])
        try await until("Views shown") { editor.state.editor.views.open }
        try await Task.sleep(nanoseconds: 150_000_000)
        let metrics = try await web.evaluateJavaScript("(()=>{const s=document.querySelector('svg.touch-canvas'),r=s.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,left:r.left,windowWidth:innerWidth,windowHeight:innerHeight}})()") as! [String: Double]
        XCTAssertGreaterThan(metrics["width"]!, 0); XCTAssertGreaterThan(metrics["height"]!, 0)
        XCTAssertEqual(metrics["top"]!, editor.insets["top"]!, accuracy: 1)
        XCTAssertEqual(metrics["height"]!, metrics["windowHeight"]! - editor.insets["top"]! - editor.insets["bottom"]!, accuracy: 1)
        command(["kind": "setMode", "mode": "export"])
        try await until("Export ready") { editor.state.editor.mode == "export" }
        try await Task.sleep(nanoseconds: 150_000_000)
        editor.perform(["kind": "exportSize", "width": 165.1, "height": 114.3, "unit": "mm"])
        try await until("Unit and dimensions acknowledged atomically") { editor.state.exporting.unit == "mm" && editor.state.exporting.width == 165.1 }
        try await Task.sleep(nanoseconds: 250_000_000)
        XCTAssertTrue(content.view.subviews.last === editor.view, "Native chrome must be above Capacitor’s web host")
        let image = UIGraphicsImageRenderer(size: content.view.bounds.size).image { _ in content.view.drawHierarchy(in: content.view.bounds, afterScreenUpdates: true) }
        let attachment = XCTAttachment(image: image); attachment.name = "Native editor export"; attachment.lifetime = .keepAlways; add(attachment)
        content.editorPlugin.rendererWillReload()
        try await until("Fallback returns after loss of native presentation") { (try? await web.evaluateJavaScript("!!document.querySelector('button[aria-label=Pan]') || !!document.querySelector('[data-testid=toolbar]') || !!document.querySelector('input[aria-label=\"Figure width\"]')")) as? Bool == true }
        XCTAssertNil(content.editorPlugin.controller)
    }
}
