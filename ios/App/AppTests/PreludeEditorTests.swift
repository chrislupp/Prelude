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
    /// Where the system stands its status items in a right-hand strip: the camera's axis.
    private func statusAxis(_ view: UIView) -> CGFloat? {
        let inset = view.safeAreaInsets.right
        guard inset >= 52, #available(iOS 27.1, *) else { return nil }
        let strip = CGRect(x: view.bounds.maxX - inset, y: 0, width: inset, height: view.bounds.height)
        return view.reservedRegions(kind: .occlusion).first { $0.isActive && strip.contains($0.frame) && $0.frame.width < strip.width - 1 }?.frame.midX
    }
    private func find(_ view: UIView, _ id: String) -> UIView? { if view.accessibilityIdentifier == id { return view }; return view.subviews.lazy.compactMap { self.find($0, id) }.first }
    private func capture(_ view: UIView, _ name: String) { let image = UIGraphicsImageRenderer(size: view.bounds.size).image { _ in view.drawHierarchy(in: view.bounds, afterScreenUpdates: true) }; let attachment = XCTAttachment(image: image); attachment.name = name; attachment.lifetime = .keepAlways; add(attachment) }
    private func until(_ message: String, _ check: () async throws -> Bool) async throws {
        for _ in 0..<200 { if try await check() { return }; try await Task.sleep(nanoseconds: 50_000_000) }
        XCTFail(message); throw NSError(domain: "EditorTests", code: 1)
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
    func testFloatingPaletteAndPanelsKeepCanvasUnchangedAndPendingRequestsCannotRepeat() throws {
        var raw = try raw(), editor = raw["editor"] as! [String: Any]
        editor["views"] = ["open": true, "canToggle": true]; raw["editor"] = editor
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw))
        var count = 0; controller.send = { _ in count += 1; return "one" }
        let host = UIViewController(), window = try show(host)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        host.addChild(controller); host.view.addSubview(controller.view); controller.didMove(toParent: host)
        host.view.backgroundColor = .systemBackground
        for width: CGFloat in [390, 1024] {
            controller.view.frame = CGRect(x: 0, y: 0, width: width, height: 800); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
            let top = controller.insets["top"]!, bottom = controller.insets["bottom"]!, right = controller.insets["right"]!, left = controller.insets["left"]!
            XCTAssertLessThan(top + bottom, 800); XCTAssertLessThan(right + left, Double(width))
            // Nothing across the top; the zoom bar at the foot keeps the camera above it. Away from a
            // system strip the zoom bar stays, and there is no round view button
            let zoom = try XCTUnwrap(find(controller.view, "native-editor-zoom"))
            XCTAssertFalse(zoom.isHidden); XCTAssertTrue(try XCTUnwrap(find(controller.view, "native-editor-view-button")).isHidden)
            // The open Views panel above the zoom bar keeps the camera above it in turn
            let views = try XCTUnwrap(find(controller.view, "native-editor-views"))
            XCTAssertEqual(top, Double(controller.view.safeAreaInsets.top)); XCTAssertEqual(bottom, Double(controller.view.bounds.height - views.frame.minY + 8), accuracy: 0.5)
            // 10 pt above the home indicator
            XCTAssertEqual(zoom.frame.maxY, controller.view.bounds.height - controller.view.safeAreaInsets.bottom - 10, accuracy: 0.5)
            let palette = try XCTUnwrap(find(controller.view, "native-editor-palette")), panel = try XCTUnwrap(find(controller.view, "native-editor-views"))
            XCTAssertLessThanOrEqual(palette.frame.width, 60)
            XCTAssertFalse(panel.isHidden); XCTAssertTrue(try XCTUnwrap(find(controller.view, "native-editor-panel")).isHidden)
            XCTAssertLessThanOrEqual(panel.frame.width, 256)
            XCTAssertLessThan(panel.frame.height, controller.view.bounds.height * 0.65)
            // Grows out of the zoom bar, kept clear of the palette column as the desktop's flyout is
            XCTAssertGreaterThanOrEqual(panel.frame.minX, zoom.frame.minX); XCTAssertFalse(panel.frame.intersects(palette.frame))
            XCTAssertEqual(panel.frame.maxY, zoom.frame.minY - 8, accuracy: 0.5)
            // The desktop's order: the Views header and its close, the numbered views, then Add View
            let close = try XCTUnwrap(find(panel, "native-editor-views-close")), row = try XCTUnwrap(find(panel, "native-editor-view-0") as? UIButton), add = try XCTUnwrap(find(panel, "native-editor-views-add"))
            let y = { (v: UIView) in v.convert(v.bounds, to: panel).midY }
            XCTAssertLessThan(y(close), y(row)); XCTAssertLessThan(y(row), y(add))
            XCTAssertEqual(row.configuration?.title, "Overview")
            XCTAssertNotNil(find(panel, "native-editor-view-0")?.superview?.subviews.first { $0.accessibilityLabel == "Delete Overview" })
            XCTAssertNil(find(controller.view, "native-editor-modes"))
            capture(controller.view, "Floating native controls width \(width)")
            host.overrideUserInterfaceStyle = .dark
            controller.overrideUserInterfaceStyle = .dark
            controller.view.layoutIfNeeded(); capture(controller.view, "Floating native controls dark width \(width)")
            controller.overrideUserInterfaceStyle = .unspecified
            host.overrideUserInterfaceStyle = .unspecified
        }
        controller.perform(["kind": "captureView"]); controller.perform(["kind": "captureView"]); XCTAssertEqual(count, 1)
        controller.complete("one", EditorResult(status: "stale", error: nil, state: controller.state))
        controller.perform(["kind": "captureView"]); XCTAssertEqual(count, 2)
        controller.invalidate(); controller.perform(["kind": "captureView"]); XCTAssertEqual(count, 2)
    }
    func testPaletteKeepsControlsAndSlidesHighlightAcrossAcknowledgedModes() async throws {
        var value = try raw()
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, value))
        let host = UIViewController(), window = try show(host)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        host.addChild(controller); host.view.addSubview(controller.view); controller.didMove(toParent: host)
        controller.view.frame = CGRect(x: 0, y: 0, width: 1024, height: 800); controller.view.layoutIfNeeded()
        let pan = try XCTUnwrap(find(controller.view, "native-editor-Pan") as? UIButton)
        let edit = try XCTUnwrap(find(controller.view, "native-editor-Edit Mode") as? UIButton)
        let connections = try XCTUnwrap(find(controller.view, "native-editor-Edit Connections") as? UIButton)
        let save = try XCTUnwrap(find(controller.view, "native-editor-Save"))
        let zoom = try XCTUnwrap(find(controller.view, "native-editor-Zoom in") as? UIButton)
        let percent = try XCTUnwrap(find(controller.view, "native-editor-action-100%"))
        let palette = try XCTUnwrap(find(controller.view, "native-editor-palette"))
        let marker = try XCTUnwrap(find(palette, "native-editor-mode-highlight"))
        XCTAssertEqual(marker.frame, pan.convert(pan.bounds, to: marker.superview))
        var sent: [[String: Any]] = []
        controller.send = { sent.append($0); return "request-\(sent.count)" }
        edit.sendActions(for: .touchUpInside)
        XCTAssertTrue(edit === find(controller.view, "native-editor-Edit Mode"))
        XCTAssertTrue(edit.isEnabled); XCTAssertTrue((save as! UIButton).isEnabled)
        connections.sendActions(for: .touchUpInside)
        XCTAssertEqual(sent.count, 1, "Rapid mode taps must not send overlapping requests")
        func state(_ mode: String, _ revision: Int) throws -> EditorState {
            var editor = value["editor"] as! [String: Any]
            editor["mode"] = mode; editor["stateRevision"] = revision + 10
            value["revision"] = revision; value["editor"] = editor
            return try EditorFormsWire.decode(EditorState.self, value)
        }
        // Let Core Animation commit the initial placement before changing the selection.
        try await Task.sleep(nanoseconds: 50_000_000)
        controller.complete("request-1", EditorResult(status: "applied", error: nil, state: try state("select", 2)))
        controller.view.layoutIfNeeded()
        XCTAssertEqual(sent.count, 2)
        XCTAssertEqual(sent[1]["revision"] as? Double, 2)
        let action = sent[1]["action"] as! [String: Any], intent = action["intent"] as! [String: Any]
        XCTAssertEqual(intent["stateRevision"] as? Double, 12)
        XCTAssertEqual((intent["command"] as! [String: Any])["mode"] as? String, "connections")
        XCTAssertTrue(save === find(controller.view, "native-editor-Save")); XCTAssertTrue(zoom === find(controller.view, "native-editor-Zoom in"))
        XCTAssertEqual(marker.frame, edit.convert(edit.bounds, to: marker.superview))
        if !UIAccessibility.isReduceMotionEnabled {
            try await Task.sleep(nanoseconds: 70_000_000)
            let moving = try XCTUnwrap(marker.layer.presentation()).convert(marker.bounds, to: marker.superview?.layer.presentation())
            XCTAssertGreaterThan(moving.minY, pan.convert(pan.bounds, to: marker.superview).minY)
            XCTAssertLessThan(moving.minY, marker.frame.minY)
        }
        // Retarget the in-flight highlight instead of replacing it or the buttons.
        controller.complete("request-2", EditorResult(status: "applied", error: nil, state: try state("connections", 3)))
        controller.view.layoutIfNeeded()
        XCTAssertTrue(marker === find(palette, "native-editor-mode-highlight"))
        XCTAssertTrue(connections === find(controller.view, "native-editor-Edit Connections"))
        XCTAssertFalse(pan.accessibilityTraits.contains(.selected)); XCTAssertTrue(connections.accessibilityTraits.contains(.selected))
        try await Task.sleep(nanoseconds: 400_000_000)
        XCTAssertEqual(marker.layer.presentation()?.convert(marker.bounds, to: marker.superview?.layer.presentation()) ?? marker.frame, connections.convert(connections.bounds, to: marker.superview))
        // Reused controls must also get fresh values and closures after camera/document changes.
        var updatedEditor = value["editor"] as! [String: Any]
        var camera = updatedEditor["canvas"] as! [String: Any], document = updatedEditor["document"] as! [String: Any]
        camera["zoom"] = 2; document["dirty"] = true
        updatedEditor["canvas"] = camera; updatedEditor["document"] = document; value["editor"] = updatedEditor; value["revision"] = 4
        controller.apply(try EditorFormsWire.decode(EditorState.self, value)); controller.view.layoutIfNeeded()
        XCTAssertTrue(save === find(controller.view, "native-editor-Save changes"))
        XCTAssertTrue(percent === find(controller.view, "native-editor-action-200%"))
        zoom.sendActions(for: .touchUpInside)
        XCTAssertEqual(sent.count, 3)
        XCTAssertEqual((sent[2]["action"] as! [String: Any])["value"] as? Double, 2.4)
        controller.complete("request-3", EditorResult(status: "applied", error: nil, state: controller.state))
        controller.view.layoutIfNeeded()
        capture(controller.view, "Persistent palette after sliding selection")
        // Resize during another transition: no animation may carry the old rail geometry forward.
        controller.apply(try state("select", 5)); controller.view.layoutIfNeeded()
        try await Task.sleep(nanoseconds: 30_000_000)
        controller.view.frame.size.height = 600; controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let secondary = try XCTUnwrap(find(controller.view, "native-editor-secondary-palette"))
        let secondMarker = try XCTUnwrap(find(secondary, "native-editor-mode-highlight"))
        XCTAssertTrue(connections === find(controller.view, "native-editor-Edit Connections"))
        XCTAssertEqual(secondMarker.frame, edit.convert(edit.bounds, to: secondMarker.superview))
        try await Task.sleep(nanoseconds: 30_000_000)
        XCTAssertEqual(secondMarker.layer.presentation()?.convert(secondMarker.bounds, to: secondMarker.superview?.layer.presentation()), secondMarker.frame)
        XCTAssertTrue(marker.isHidden); XCTAssertFalse(secondMarker.isHidden)
    }
    func testRejectedModeDiscardsQueuedSelectionAndHandlersDoNotAccumulate() throws {
        let state = try EditorFormsWire.decode(EditorState.self, raw())
        let controller = PreludeEditorController(state: state)
        controller.loadViewIfNeeded(); controller.view.frame = CGRect(x: 0, y: 0, width: 1024, height: 800); controller.view.layoutIfNeeded()
        defer { controller.invalidate() }
        var count = 0; controller.send = { _ in count += 1; return "request" }
        let edit = try XCTUnwrap(find(controller.view, "native-editor-Edit Mode") as? UIButton)
        let pan = try XCTUnwrap(find(controller.view, "native-editor-Pan") as? UIButton)
        for _ in 0..<4 {
            edit.sendActions(for: .touchUpInside); pan.sendActions(for: .touchUpInside)
            let before = count
            controller.complete("request", EditorResult(status: "blocked", error: nil, state: state))
            XCTAssertEqual(count, before); XCTAssertTrue(controller.acceptsCommand)
            XCTAssertTrue(edit === find(controller.view, "native-editor-Edit Mode"))
        }
        XCTAssertEqual(count, 4)
        controller.invalidate(); edit.sendActions(for: .touchUpInside); XCTAssertEqual(count, 4)
    }
    func testShortDuoRailDoesNotOverlapAndProcessActionsStayVisible() throws {
        var raw = try raw(), editor = raw["editor"] as! [String: Any], canvas = raw["canvas"] as! [String: Any]
        editor["mode"] = "processes"; editor["processDraft"] = ["steps": [["id": "a", "name": "A long first element name", "occurrence": 0], ["id": "b", "name": "Another long element name", "occurrence": 1]], "arrowheads": true, "canCommit": true]; raw["editor"] = editor
        canvas["strip"] = ["side": "right", "top": 170, "bottom": 10]; raw["canvas"] = canvas
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw)), host = UIViewController(), window = try show(host)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        host.addChild(controller); host.view.addSubview(controller.view); controller.didMove(toParent: host)
        controller.view.frame = CGRect(x: 0, y: 0, width: 390, height: 600); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let top = try XCTUnwrap(find(controller.view, "native-editor-palette")), bottom = try XCTUnwrap(find(controller.view, "native-editor-secondary-palette"))
        XCTAssertLessThanOrEqual(top.frame.maxY + 16, bottom.frame.minY)
        let bar = try XCTUnwrap(find(controller.view, "native-editor-context"))
        for id in ["Add process", "Cancel"] { let action = try XCTUnwrap(find(bar, "native-editor-action-" + id)); let rect = action.convert(action.bounds, to: bar); XCTAssertGreaterThanOrEqual(rect.minX, 0); XCTAssertLessThanOrEqual(rect.maxX, bar.bounds.width + 1); XCTAssertLessThanOrEqual(rect.maxY, bar.bounds.height + 1) }
        capture(controller.view, "Short Duo rail and visible process actions")
    }
    func testStripPaletteStandsOnTheStatusItemsAxis() throws {
        var raw = try raw(), canvas = raw["canvas"] as! [String: Any]
        canvas["strip"] = ["side": "right", "top": 174, "bottom": 0]; raw["canvas"] = canvas
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw)), window = try show(controller)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        RunLoop.main.run(until: Date().addingTimeInterval(0.5)); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let axis = try XCTUnwrap(statusAxis(controller.view), "No camera region in a system strip")
        for id in ["native-editor-palette", "native-editor-secondary-palette"] {
            XCTAssertEqual(try XCTUnwrap(find(controller.view, id)).frame.midX, axis, accuracy: 0.5, id)
        }
        XCTAssertNotEqual(axis, controller.view.bounds.maxX - controller.view.safeAreaInsets.right / 2, accuracy: 1)
        // Beside the strip, one round view button replaces the zoom bar. It stands on the status axis
        // in the free corner, on the foot line inside the safe area
        let lower = try XCTUnwrap(find(controller.view, "native-editor-secondary-palette")), zoom = try XCTUnwrap(find(controller.view, "native-editor-zoom"))
        let round = try XCTUnwrap(find(controller.view, "native-editor-view-button") as? UIButton)
        XCTAssertTrue(zoom.isHidden); XCTAssertFalse(round.isHidden)
        XCTAssertEqual(round.frame.size, CGSize(width: 52, height: 52))
        XCTAssertEqual(round.frame.midX, axis, accuracy: 0.5)
        let foot = controller.view.bounds.maxY - controller.view.safeAreaInsets.bottom
        XCTAssertEqual(round.frame.maxY, min(foot, controller.view.bounds.maxY - (controller.view.bounds.maxX - round.frame.maxX)), accuracy: 0.5)
        XCTAssertLessThanOrEqual(round.frame.maxY, foot + 0.5)
        // Problems is a panel, not a mode: its own round button, a fixed 8 pt above the view
        // button; the tools follow the document commands 8 pt below them, and end above it
        let problemsRound = try XCTUnwrap(find(controller.view, "native-editor-problems-button") as? UIButton)
        XCTAssertFalse(problemsRound.isHidden); XCTAssertEqual(problemsRound.frame.size, CGSize(width: 52, height: 52))
        XCTAssertEqual(problemsRound.frame.midX, axis, accuracy: 0.5); XCTAssertEqual(problemsRound.frame.maxY, round.frame.minY - 8, accuracy: 0.5)
        let upperGroup = try XCTUnwrap(find(controller.view, "native-editor-palette"))
        XCTAssertEqual(lower.frame.minY, upperGroup.frame.maxY + 8, accuracy: 0.5)
        XCTAssertLessThanOrEqual(lower.frame.maxY, problemsRound.frame.minY - 8 + 1)
        XCTAssertEqual(problemsRound.accessibilityLabel, "Problems (1)"); XCTAssertEqual((find(problemsRound, "native-editor-problems-badge") as? UILabel)?.text, "1")
        // The desktop's Views glyph rather than the zoom percentage, which the panel's row and VoiceOver carry
        XCTAssertNil(round.configuration?.title); XCTAssertNotNil(round.configuration?.image)
        XCTAssertEqual(round.accessibilityLabel, "Views and zoom, 100 percent")
        // It opens the docked panel rather than a menu
        XCTAssertNil(round.menu); XCTAssertFalse(round.showsMenuAsPrimaryAction)
        // With the zoom bar gone, only the home indicator covers the canvas's foot
        XCTAssertEqual(controller.insets["bottom"]!, Double(controller.view.safeAreaInsets.bottom))
        // All four tools fit in the lower group on the Duo's outer display, with Home, Save and More above
        for tool in ["Pan", "Edit Mode", "Edit Connections", "Edit Processes"] { XCTAssertNotNil(find(lower, "native-editor-" + tool), tool) }
        for item in ["Home", "Save", "More"] { XCTAssertNotNil(find(upperGroup, "native-editor-" + item), item) }
        XCTAssertNil(find(lower, "native-editor-Problems (1)"))
        // The current tool stands on the accent lens, its glyph in the accent's foreground
        let pan = try XCTUnwrap(find(lower, "native-editor-Pan") as? UIButton), lens = try XCTUnwrap(find(lower, "native-editor-mode-highlight"))
        XCTAssertFalse(lens.isHidden); XCTAssertEqual(lens.frame, pan.convert(pan.bounds, to: lens.superview))
        XCTAssertEqual(pan.configuration?.baseForegroundColor, EditorAppearance.onAccent)
        // In Export, the one mode More holds, More itself is the prominent item
        var exporting = try self.raw(), editor = exporting["editor"] as! [String: Any], strip = exporting["canvas"] as! [String: Any]
        editor["mode"] = "export"; exporting["editor"] = editor; strip["strip"] = ["side": "right", "top": 174, "bottom": 0]; exporting["canvas"] = strip; exporting["revision"] = 99
        controller.apply(try EditorFormsWire.decode(EditorState.self, exporting)); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        if #available(iOS 26.0, *) { XCTAssertEqual((find(controller.view, "native-editor-More") as? UIButton)?.configuration?.baseForegroundColor, EditorAppearance.onAccent) }
        // The Duo's strip has room for Undo but not Redo: the pair leaves together
        let palette = try XCTUnwrap(find(controller.view, "native-editor-palette"))
        XCTAssertEqual(find(palette, "native-editor-Undo") != nil, find(palette, "native-editor-Redo") != nil)
        let more = try XCTUnwrap(find(palette, "native-editor-More") as? UIButton)
        let spilled = more.menu?.children.map(\.title) ?? []
        XCTAssertEqual(spilled.contains("Undo"), spilled.contains("Redo"))
    }
    func testContextBarShowsNoInstructionsWithoutSomethingToActOn() throws {
        for mode in ["select", "connections", "processes", "pan"] {
            var raw = try raw(), editor = raw["editor"] as! [String: Any]; editor["mode"] = mode; raw["editor"] = editor
            let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw))
            controller.loadViewIfNeeded(); controller.view.frame = CGRect(x: 0, y: 0, width: 390, height: 600); controller.view.layoutIfNeeded()
            defer { controller.invalidate() }
            XCTAssertTrue(try XCTUnwrap(find(controller.view, "native-editor-context")).isHidden, mode)
        }
    }
    func testSelectionBarIsOneRowWithTheRestInItsMenu() throws {
        // A tap selects, so the selection bar is the only place a finger can edit or delete.
        var raw = try raw(), editor = raw["editor"] as! [String: Any], canvas = raw["canvas"] as! [String: Any]
        editor["mode"] = "select"; editor["canWrapGroup"] = true; editor["canWrapPartition"] = true; editor["canSaveGroup"] = true; editor["savableGroupId"] = "g"
        editor["selection"] = [["id": "g", "name": "Aerostructural"]]; raw["editor"] = editor
        canvas["strip"] = ["side": "right", "top": 174, "bottom": 0]; raw["canvas"] = canvas
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw)), window = try show(controller)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        var sent: [[String: Any]] = []; controller.send = { sent.append($0); return "one" }
        RunLoop.main.run(until: Date().addingTimeInterval(0.3)); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let bar = try XCTUnwrap(find(controller.view, "native-editor-context"))
        // One row, inside the safe area, never under the strip
        XCTAssertEqual(bar.frame.height, 54)
        let safe = controller.view.bounds.inset(by: controller.view.safeAreaInsets)
        XCTAssertLessThanOrEqual(bar.frame.maxY, safe.maxY + 0.5); XCTAssertLessThanOrEqual(bar.frame.maxX, safe.maxX + 0.5)
        // The element's name, then Edit first and prominent, Delete in red, and the rest in the menu
        XCTAssertEqual((find(bar, "native-editor-context-label") as? UILabel)?.text, "Aerostructural")
        let edit = try XCTUnwrap(find(bar, "native-editor-action-Edit") as? UIButton), delete = try XCTUnwrap(find(bar, "native-editor-action-Delete") as? UIButton)
        let shown = try XCTUnwrap(edit.superview as? UIStackView).arrangedSubviews
        let actions = shown.compactMap { $0 as? UIButton }.filter { $0.accessibilityIdentifier != "native-editor-action-Clear" }
        XCTAssertTrue(actions.first === edit)
        XCTAssertEqual(edit.tintColor, EditorAppearance.accentFill)
        XCTAssertEqual(delete.configuration?.baseForegroundColor, .systemRed)
        let more = try XCTUnwrap(find(bar, "native-editor-action-more") as? UIButton)
        XCTAssertTrue(actions.last === more); XCTAssertTrue(more.showsMenuAsPrimaryAction)
        let inBar = Set(actions.compactMap(\.accessibilityIdentifier)), inMenu = Set(more.menu?.children.map(\.title) ?? [])
        for id in ["Group", "Partition", "Save Group"] { XCTAssertTrue(inBar.contains("native-editor-action-" + id) != inMenu.contains(id), id) }
        // Nothing is cut: every action shown keeps its whole title, and the row fits its bar
        for action in actions { XCTAssertGreaterThanOrEqual(action.bounds.width + 1, action.intrinsicContentSize.width, action.accessibilityIdentifier ?? "") }
        XCTAssertLessThanOrEqual(more.convert(more.bounds, to: bar).maxX, bar.bounds.width - 9)
        delete.sendActions(for: .touchUpInside)
        let action = try XCTUnwrap((sent.last?["action"]) as? [String: Any])
        XCTAssertEqual(action["kind"] as? String, "element"); XCTAssertEqual(action["id"] as? String, "g"); XCTAssertEqual(action["action"] as? String, "delete")
        capture(controller.view, "Selection bar, one element")
        // Several: a count, not a row of names; Group first and prominent
        editor["selection"] = [["id": "a", "name": "Aerodynamics"], ["id": "b", "name": "Structures"], ["id": "c", "name": "Performance"]]; editor["canSaveGroup"] = false; raw["editor"] = editor; raw["revision"] = 50
        controller.complete("one", EditorResult(status: "applied", error: nil, state: try EditorFormsWire.decode(EditorState.self, raw)))
        controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let label = try XCTUnwrap(find(bar, "native-editor-context-label") as? UILabel)
        XCTAssertEqual(label.text, "3 selected"); XCTAssertEqual(label.accessibilityLabel, "3 selected: Aerodynamics, Structures, Performance")
        XCTAssertNil(find(bar, "native-editor-action-Edit"))
        XCTAssertEqual((find(bar, "native-editor-action-Group") as? UIButton)?.tintColor, EditorAppearance.accentFill)
        XCTAssertEqual(bar.frame.height, 54)
        capture(controller.view, "Selection bar, three elements")
    }
    func testProcessBarIsOneRowAndStepsStayRemovable() throws {
        var raw = try raw(), editor = raw["editor"] as! [String: Any], canvas = raw["canvas"] as! [String: Any]
        editor["mode"] = "processes"; editor["processDraft"] = ["steps": [["id": "a", "name": "Optimizer", "occurrence": 0], ["id": "b", "name": "Solver", "occurrence": 1], ["id": "c", "name": "Aerodynamics", "occurrence": 2]], "arrowheads": true, "canCommit": true]; raw["editor"] = editor
        canvas["strip"] = ["side": "right", "top": 174, "bottom": 0]; raw["canvas"] = canvas
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw)), window = try show(controller)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        var sent: [[String: Any]] = []; controller.send = { sent.append($0); return "one" }
        RunLoop.main.run(until: Date().addingTimeInterval(0.3)); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let bar = try XCTUnwrap(find(controller.view, "native-editor-context"))
        XCTAssertEqual(bar.frame.height, 54)
        XCTAssertEqual((find(bar, "native-editor-context-label") as? UILabel)?.text, "3 steps")
        let add = try XCTUnwrap(find(bar, "native-editor-action-Add process") as? UIButton)
        XCTAssertEqual(add.tintColor, EditorAppearance.accentFill)
        XCTAssertNotNil(find(bar, "native-editor-action-Cancel"))
        let more = try XCTUnwrap(find(bar, "native-editor-action-more") as? UIButton), entries = more.menu?.children ?? []
        // Arrows is in the row or the menu, never both, and each step can be taken out from the menu
        XCTAssertTrue((find(bar, "native-editor-action-Arrows") != nil) != entries.contains { $0.title == "Arrows" })
        let remove = try XCTUnwrap(entries.compactMap { $0 as? UIMenu }.first { $0.title == "Remove Step" })
        XCTAssertEqual(remove.children.map(\.title), ["1. Optimizer", "2. Solver", "3. Aerodynamics"])
        capture(controller.view, "Process bar")
    }
    func testStripOverflowKeepsTheCurrentToolAndABadgedProblems() {
        func run(_ height: CGFloat, mode: String = "pan", badged: Bool = false, problems: Bool = false) -> (top: [String], bottom: [String], overflow: [String]) {
            var top = ["home", "undo", "redo", "save"], bottom = ["pan", "select", "connections", "processes"] + (problems ? ["problems"] : [])
            let overflow = PreludeEditorController.overflow(top: &top, bottom: &bottom, height: height, mode: mode, problemsBadged: badged)
            return (top, bottom, overflow)
        }
        // The Duo's outer display in portrait: 182 to 524, 342 pt, holds Home, Save, More and the four tools
        let portrait = run(342)
        XCTAssertEqual(portrait.top, ["home", "save"]); XCTAssertEqual(portrait.bottom, ["pan", "select", "connections", "processes"])
        XCTAssertEqual(portrait.overflow, ["undo", "redo"])
        XCTAssertEqual(PreludeEditorController.groupHeight(3) + PreludeEditorController.groupGap + PreludeEditorController.groupHeight(4), 342)
        // Shorter: the document command goes before any tool, then tools from the last, never the current one
        XCTAssertEqual(run(296).overflow, ["undo", "redo", "save"])
        let short = run(250, mode: "processes")
        XCTAssertTrue(short.bottom.contains("processes")); XCTAssertEqual(short.overflow, ["undo", "redo", "save", "connections"])
        // Problems with a badge stays; without one it goes before the tools
        XCTAssertTrue(run(296, badged: true, problems: true).bottom.contains("problems"))
        XCTAssertEqual(run(296, problems: true).overflow, ["undo", "redo", "save", "problems"])
    }
    func testDeletingAGroupWithContentsAsksInASystemAlert() throws {
        var raw = try raw(), tools = raw["tools"] as! [String: Any]
        tools["deletion"] = ["id": "g", "name": "Aerostructural", "count": 3]; raw["tools"] = tools
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw)), window = try show(controller)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        var sent: [[String: Any]] = []; controller.send = { sent.append($0); return "one" }
        RunLoop.main.run(until: Date().addingTimeInterval(0.3)); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let alert = try XCTUnwrap(controller.presentedViewController as? UIAlertController)
        XCTAssertEqual(alert.title, "Delete “Aerostructural”?"); XCTAssertEqual(alert.preferredStyle, .alert)
        XCTAssertEqual(alert.message, "It holds 3 elements. Ungroup keeps them in the diagram; Delete All deletes them too.")
        XCTAssertEqual(alert.preferredAction?.title, "Ungroup")
        XCTAssertEqual(alert.actions.map(\.title), ["Ungroup", "Delete All", "Cancel"])
        XCTAssertEqual(alert.actions.map(\.style), [.default, .destructive, .cancel])
        // No table is drawn for it
        XCTAssertTrue(try XCTUnwrap(find(controller.view, "native-editor-panel")).isHidden)
        // Once the question is answered or withdrawn, the alert goes
        tools["deletion"] = NSNull(); raw["tools"] = tools; raw["revision"] = 50
        controller.apply(try EditorFormsWire.decode(EditorState.self, raw))
        for _ in 0..<40 where controller.presentedViewController != nil { RunLoop.main.run(until: Date().addingTimeInterval(0.1)) }
        XCTAssertNil(controller.presentedViewController)
    }
    func testSaveFeedbackDoesNotReportCancelledOrFailedWritesAsSaved() throws {
        let state = try EditorFormsWire.decode(EditorState.self, raw())
        let controller = PreludeEditorController(state: state)
        controller.loadViewIfNeeded(); controller.send = { _ in "save-request" }
        defer { controller.invalidate() }
        let action: [String: Any] = ["kind": "editor", "intent": ["command": ["kind": "save"]]]
        for status in ["cancelled", "failed", "stale", "blocked"] {
            controller.perform(action)
            XCTAssertEqual((find(controller.view, "native-editor-save-status") as? UILabel)?.text, "Saving…")
            controller.complete("save-request", EditorResult(status: status, error: status == "failed" ? "Disk write failed" : nil, state: state))
            XCTAssertNil((find(controller.view, "native-editor-save-status") as? UILabel)?.text)
        }
        var dirtyRaw = try raw(), editor = dirtyRaw["editor"] as! [String: Any], document = editor["document"] as! [String: Any]
        document["dirty"] = true; editor["document"] = document; dirtyRaw["editor"] = editor
        controller.perform(action)
        controller.complete("save-request", EditorResult(status: "applied", error: nil, state: try EditorFormsWire.decode(EditorState.self, dirtyRaw)))
        XCTAssertEqual((find(controller.view, "native-editor-save-status") as? UILabel)?.text, "Saved; newer edits remain unsaved")
    }
    func testDuoViewButtonOpensADockedViewsAndZoomPanel() throws {
        var raw = try raw(), canvas = raw["canvas"] as! [String: Any], editor = raw["editor"] as! [String: Any]
        canvas["strip"] = ["side": "right", "top": 174, "bottom": 0]; raw["canvas"] = canvas
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw)), window = try show(controller)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        var sent: [String: Any]?; controller.send = { sent = $0; return "toggle" }
        RunLoop.main.run(until: Date().addingTimeInterval(0.5)); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        try XCTSkipIf(statusAxis(controller.view) == nil, "No system strip on this device")
        let round = try XCTUnwrap(find(controller.view, "native-editor-view-button") as? UIButton)
        round.sendActions(for: .touchUpInside)
        let command = ((sent?["action"] as? [String: Any])?["intent"] as? [String: Any])?["command"] as? [String: Any]
        XCTAssertEqual(command?["kind"] as? String, "toggleViews")
        // Open, the panel docks beside the button and stays while views are chosen
        editor["views"] = ["open": true, "canToggle": true]; editor["canvas"] = ["zoom": 1, "activeViewId": "view-1"]; raw["editor"] = editor
        controller.complete("toggle", EditorResult(status: "applied", error: nil, state: try EditorFormsWire.decode(EditorState.self, raw)))
        controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let panel = try XCTUnwrap(find(controller.view, "native-editor-views")), palette = try XCTUnwrap(find(controller.view, "native-editor-secondary-palette"))
        XCTAssertFalse(panel.isHidden)
        XCTAssertEqual(panel.frame.maxY, round.frame.maxY, accuracy: 0.5)
        XCTAssertEqual(panel.frame.maxX, palette.frame.minX - 10, accuracy: 0.5)
        XCTAssertTrue(round.accessibilityTraits.contains(.selected))
        // No view is ever marked as current, even the one the camera last jumped to
        let current = try XCTUnwrap(find(panel, "native-editor-view-0") as? UIButton)
        XCTAssertNil(current.superview.flatMap { find($0, "native-editor-view-lens") }); XCTAssertFalse(current.accessibilityTraits.contains(.selected))
        XCTAssertEqual(current.configuration?.baseForegroundColor, .label)
        if #available(iOS 26.0, *) {
            XCTAssertTrue((find(controller.view, "native-editor-mode-highlight") as? UIVisualEffectView)?.effect is UIGlassEffect)
            XCTAssertEqual(((palette as? UIVisualEffectView)?.effect as? UIGlassEffect)?.isInteractive, true)
        }
        XCTAssertEqual(round.configuration?.background.backgroundColor?.cgColor.alpha ?? 0, 0)
        // Views, then Add View, then the zoom bar's row at the foot nearest the button
        let y = { (id: String) throws -> CGFloat in let v = try XCTUnwrap(self.find(panel, id), id); return v.convert(v.bounds, to: panel).midY }
        XCTAssertLessThan(try y("native-editor-view-0"), try y("native-editor-views-add"))
        XCTAssertLessThan(try y("native-editor-views-add"), try y("native-editor-views-zoom-in"))
        let row = ["zoom-out", "zoom-percent", "zoom-in", "home-view", "fit"].map { self.find(panel, "native-editor-views-" + $0) }
        XCTAssertFalse(row.contains { $0 == nil })
        let xs = row.compactMap { $0.map { $0.convert($0.bounds, to: panel).midX } }
        XCTAssertEqual(xs, xs.sorted())
        XCTAssertEqual((row[1] as? UIButton)?.configuration?.title, "100%")
        // The close button is a 30 pt circle 15 pt from the panel's top and right edges, still
        // taking a 44 pt touch, in the same column as the rows' Delete buttons
        let close = try XCTUnwrap(find(panel, "native-editor-views-close") as? UIButton), closeFrame = close.convert(close.bounds, to: panel)
        XCTAssertEqual(closeFrame.size, CGSize(width: 30, height: 30))
        XCTAssertEqual(closeFrame.minY, 15, accuracy: 0.5); XCTAssertEqual(panel.bounds.maxX - closeFrame.maxX, 15, accuracy: 0.5)
        XCTAssertTrue(close.point(inside: CGPoint(x: -6.5, y: 36.5), with: nil)); XCTAssertFalse(close.point(inside: CGPoint(x: -8, y: 15), with: nil))
        let delete = try XCTUnwrap(find(panel, "native-editor-view-0")?.superview?.subviews.first { $0.accessibilityLabel == "Delete Overview" })
        XCTAssertEqual(delete.convert(delete.bounds, to: panel).midX, closeFrame.midX, accuracy: 0.5)
    }
    func testProblemsPanelFollowsTheDesktopAndDocksBesideTheDuoStrip() throws {
        var raw = try raw(), editor = raw["editor"] as! [String: Any], problems = editor["problems"] as! [String: Any]
        problems["open"] = true; editor["problems"] = problems; raw["editor"] = editor; raw["activeProblem"] = "example"
        // Away from a strip: beside the palette, header first, the finding with its own Open and Fix
        let plain = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw))
        var sent: [String: Any]?; plain.send = { sent = $0; return "one" }
        plain.loadViewIfNeeded(); plain.view.frame = CGRect(x: 0, y: 0, width: 1024, height: 800); plain.view.layoutIfNeeded()
        defer { plain.invalidate() }
        let panel = try XCTUnwrap(find(plain.view, "native-editor-problems"))
        XCTAssertFalse(panel.isHidden); XCTAssertTrue(try XCTUnwrap(find(plain.view, "native-editor-panel")).isHidden)
        let y = { (id: String) throws -> CGFloat in let v = try XCTUnwrap(self.find(panel, id), id); return v.convert(v.bounds, to: panel).midY }
        XCTAssertLessThan(try y("native-editor-problems-close"), try y("native-editor-problems-section-warnings"))
        XCTAssertLessThan(try y("native-editor-problems-section-warnings"), try y("native-editor-problem-example"))
        XCTAssertNotNil(find(panel, "native-editor-problem-open-example")); XCTAssertNotNil(find(panel, "native-editor-problem-fix-example"))
        XCTAssertNotNil(find(panel, "native-editor-problem-lens"))
        let count = try XCTUnwrap(find(panel, "native-editor-problems-count-warnings") as? UILabel)
        XCTAssertEqual(count.text, "1"); XCTAssertGreaterThanOrEqual(count.bounds.width, count.intrinsicContentSize.width - 0.5)
        XCTAssertEqual(plain.insets["left"]!, Double(panel.frame.maxX + 8), accuracy: 0.5)
        // A tap shows the finding on the diagram, as the desktop's row does
        try XCTUnwrap(find(panel, "native-editor-problem-example") as? UIButton).sendActions(for: .touchUpInside)
        let action = sent?["action"] as? [String: Any]
        XCTAssertEqual(action?["kind"] as? String, "problem"); XCTAssertEqual(action?["action"] as? String, "expand")
        // Beside the Duo's strip: docked at the foot beside the palette, the diagram kept above it
        var canvas = raw["canvas"] as! [String: Any]; canvas["strip"] = ["side": "right", "top": 174, "bottom": 0]; raw["canvas"] = canvas
        let duo = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw)), window = try show(duo)
        defer { duo.invalidate(); window.isHidden = true; window.rootViewController = nil }
        RunLoop.main.run(until: Date().addingTimeInterval(0.5)); duo.view.setNeedsLayout(); duo.view.layoutIfNeeded()
        try XCTSkipIf(statusAxis(duo.view) == nil, "No system strip on this device")
        let docked = try XCTUnwrap(find(duo.view, "native-editor-problems")), lower = try XCTUnwrap(find(duo.view, "native-editor-secondary-palette"))
        let problemsRound = try XCTUnwrap(find(duo.view, "native-editor-problems-button"))
        XCTAssertEqual(docked.frame.maxX, lower.frame.minX - 10, accuracy: 0.5); XCTAssertEqual(docked.frame.maxY, problemsRound.frame.maxY, accuracy: 0.5)
        XCTAssertLessThanOrEqual(docked.frame.height, duo.view.bounds.height * 0.5 + 0.5)
        XCTAssertEqual(duo.insets["bottom"]!, Double(duo.view.bounds.height - docked.frame.minY + 8), accuracy: 0.5)
        let upper = try XCTUnwrap(find(duo.view, "native-editor-palette"))
        XCTAssertEqual(duo.insets["right"]!, Double(duo.view.bounds.width - upper.frame.minX + 8), accuracy: 0.5)
    }
    func testCameraCommandsKeepEveryControlInPlace() throws {
        var raw = try raw(), canvas = raw["canvas"] as! [String: Any], editor = raw["editor"] as! [String: Any]
        canvas["strip"] = ["side": "right", "top": 174, "bottom": 0]; raw["canvas"] = canvas
        editor["views"] = ["open": true, "canToggle": true]; raw["editor"] = editor
        let state = try EditorFormsWire.decode(EditorState.self, raw)
        let controller = PreludeEditorController(state: state), window = try show(controller)
        defer { controller.invalidate(); window.isHidden = true; window.rootViewController = nil }
        var sent: [String: Any]?; controller.send = { sent = $0; return "camera" }
        RunLoop.main.run(until: Date().addingTimeInterval(0.3)); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        try XCTSkipIf(statusAxis(controller.view) == nil, "No system strip on this device")
        let panel = try XCTUnwrap(find(controller.view, "native-editor-views"))
        let ids = ["native-editor-Home", "native-editor-Edit Mode", "native-editor-views-home-view", "native-editor-views-zoom-in", "native-editor-view-0", "native-editor-views-close"]
        let before = try ids.map { try XCTUnwrap(find(controller.view, $0) as? UIButton, $0) }
        let home = try XCTUnwrap(find(panel, "native-editor-views-home-view") as? UIButton)
        home.sendActions(for: .touchUpInside)
        XCTAssertEqual((sent?["action"] as? [String: Any])?["kind"] as? String, "homeView")
        // In flight: nothing dims
        for (id, b) in zip(ids, before) { XCTAssertTrue(b.isEnabled, id) }
        var next = raw; next["revision"] = (raw["revision"] as! Double) + 1
        controller.complete("camera", EditorResult(status: "applied", error: nil, state: try EditorFormsWire.decode(EditorState.self, next)))
        controller.view.layoutIfNeeded()
        // Done: the very same buttons, still enabled
        for (id, b) in zip(ids, before) {
            XCTAssertTrue(find(controller.view, id) === b, id); XCTAssertTrue(b.isEnabled, id)
        }
        // A command that edits the diagram still holds the controls until it lands
        try XCTUnwrap(find(panel, "native-editor-views-add") as? UIButton).sendActions(for: .touchUpInside)
        XCTAssertFalse(try XCTUnwrap(find(controller.view, "native-editor-Home") as? UIButton).isEnabled)
    }
    func testSaveNoticeAndCameraMarginsStandClearOfTheExportPanel() throws {
        var raw = try raw(), editor = raw["editor"] as! [String: Any]; editor["mode"] = "export"; raw["editor"] = editor
        let state = try EditorFormsWire.decode(EditorState.self, raw), controller = PreludeEditorController(state: state)
        controller.loadViewIfNeeded(); controller.send = { _ in "save-request" }
        defer { controller.invalidate() }
        controller.view.frame = CGRect(x: 0, y: 0, width: 390, height: 700)
        controller.perform(["kind": "editor", "intent": ["command": ["kind": "save"]]])
        controller.complete("save-request", EditorResult(status: "applied", error: nil, state: state))
        controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let panel = try XCTUnwrap(find(controller.view, "native-editor-export")), notice = try XCTUnwrap(find(controller.view, "native-editor-save-status")?.superview?.superview)
        XCTAssertFalse(panel.isHidden); XCTAssertFalse(notice.isHidden)
        XCTAssertLessThanOrEqual(notice.frame.maxY, panel.frame.minY - 8 + 0.5)
        XCTAssertEqual(controller.insets["bottom"]!, Double(controller.view.bounds.height - panel.frame.minY + 8), accuracy: 0.5)
    }
    func testSelectionBarStandsAtTheFootOnAPhoneWithoutAStrip() throws {
        var raw = try raw(), editor = raw["editor"] as! [String: Any]
        editor["mode"] = "select"; editor["selection"] = [["id": "a", "name": "Optimizer"]]; raw["editor"] = editor
        // Upright: the zoom bar fills the foot line, so the bar stands on it, never across the top
        let upright = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw))
        upright.loadViewIfNeeded(); defer { upright.invalidate() }
        upright.view.frame = CGRect(x: 0, y: 0, width: 390, height: 844); upright.view.setNeedsLayout(); upright.view.layoutIfNeeded()
        var bar = try XCTUnwrap(find(upright.view, "native-editor-context")), zoom = try XCTUnwrap(find(upright.view, "native-editor-zoom"))
        XCTAssertFalse(bar.isHidden); XCTAssertFalse(zoom.isHidden)
        XCTAssertEqual(bar.frame.maxY, zoom.frame.minY - 8, accuracy: 0.5)
        XCTAssertEqual(upright.insets["bottom"]!, Double(upright.view.bounds.height - bar.frame.minY + 8), accuracy: 0.5)
        XCTAssertEqual(upright.insets["top"]!, Double(upright.view.safeAreaInsets.top))
        // On its side: one foot line, the bar beside the zoom bar, what does not fit in its menu
        let sideways = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw))
        sideways.loadViewIfNeeded(); defer { sideways.invalidate() }
        sideways.view.frame = CGRect(x: 0, y: 0, width: 844, height: 390); sideways.view.setNeedsLayout(); sideways.view.layoutIfNeeded()
        bar = try XCTUnwrap(find(sideways.view, "native-editor-context")); zoom = try XCTUnwrap(find(sideways.view, "native-editor-zoom"))
        XCTAssertFalse(bar.isHidden)
        XCTAssertEqual(bar.frame.minY, zoom.frame.minY, accuracy: 0.5)
        XCTAssertGreaterThanOrEqual(bar.frame.minX, zoom.frame.maxX + 8 - 0.5)
        XCTAssertLessThanOrEqual(bar.frame.maxX, sideways.view.bounds.maxX - 10 + 0.5)
        XCTAssertNotNil(find(bar, "native-editor-action-Edit"))
    }
    func testExportPanelCountsAgainstItsSideOnAPhoneTurnedSideways() throws {
        var raw = try raw(), editor = raw["editor"] as! [String: Any]; editor["mode"] = "export"; raw["editor"] = editor
        let controller = PreludeEditorController(state: try EditorFormsWire.decode(EditorState.self, raw))
        controller.loadViewIfNeeded(); defer { controller.invalidate() }
        controller.view.frame = CGRect(x: 0, y: 0, width: 844, height: 390); controller.view.setNeedsLayout(); controller.view.layoutIfNeeded()
        let panel = try XCTUnwrap(find(controller.view, "native-editor-export"))
        XCTAssertFalse(panel.isHidden)
        // The page is framed beside the panel, with the canvas's whole height, not in the sliver above it
        XCTAssertEqual(controller.insets["right"]!, Double(controller.view.bounds.width - panel.frame.minX + 8), accuracy: 0.5)
        XCTAssertEqual(controller.insets["bottom"]!, Double(controller.view.safeAreaInsets.bottom))
    }
    func testProductionEditorViewsExportGeometryAndFallback() async throws {
        let content = PreludeViewController(), container = PreludeNavigationController()
        container.setViewControllers([content], animated: false)
        let window = try show(container), web = try XCTUnwrap(content.webView)
        defer { content.editorPlugin.controllerDidTearDown(); content.editorFormsPlugin.controllerDidTearDown(); content.settingsPlugin.controllerDidTearDown(); content.libraryPlugin.controllerDidTearDown(); content.homeControlsPlugin.controllerDidTearDown(); web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
        try await until("Home ready") {
            let ready = (try? await web.evaluateJavaScript("!!document.querySelector('[data-testid=home-root]') && !document.querySelector('button[aria-label=Settings]')")) as? Bool
            return content.homeActionItems.first?.primaryAction != nil && ready == true && !web.isLoading
        }
        UIButton(type: .system, primaryAction: content.homeActionItems.first!.primaryAction).sendActions(for: .touchUpInside)
        try await until("Native editor acknowledged") {
            let hidden = (try? await web.evaluateJavaScript("!document.querySelector('[data-testid=view-controls]') && !!document.querySelector('svg.touch-canvas')")) as? Bool
            return content.editorPlugin.controller != nil && hidden == true
        }
        let editor = try XCTUnwrap(content.editorPlugin.controller)
        func command(_ value: [String: Any]) {
            editor.perform(["kind": "editor", "intent": ["document": editor.state.editor.document!.wire, "stateRevision": editor.state.editor.stateRevision, "command": value]])
        }
        try await until("Native insertion enabled") { editor.acceptsCommand && editor.state.editor.enabled }
        let editMode = try XCTUnwrap(find(editor.view, "native-editor-Edit Mode") as? UIButton)
        editMode.sendActions(for: .touchUpInside)
        try await until("Canvas insertion anchor appears") { editor.state.editor.mode == "select" && editor.state.canvas.anchors.contains(where: { $0.kind == "insert" }) && editor.acceptsCommand }
        let anchor = try XCTUnwrap(editor.state.canvas.anchors.first(where: { $0.kind == "insert" }))
        let plus = try XCTUnwrap(find(editor.view, "native-canvas-" + anchor.id) as? UIButton)
        XCTAssertEqual(plus.center.x, anchor.x, accuracy: 1); XCTAssertEqual(plus.center.y, anchor.y, accuracy: 1)
        plus.sendActions(for: .touchUpInside)
        try await until("Insertion catalog") { editor.state.tools.insertion?.choices.contains(where: { $0.kind == "template" }) == true && editor.acceptsCommand }
        let choice = try XCTUnwrap(editor.state.tools.insertion?.choices.first(where: { $0.kind == "template" }))
        editor.perform(["kind": "chooseInsert", "id": choice.id, "choice": "template"])
        try await until("Element ready for export") { !editor.state.tools.elements.isEmpty && editor.state.tools.insertion == nil && editor.acceptsCommand && editor.state.editor.enabled }
        // Insertion follows the new element with a 700 ms camera animation.
        try await Task.sleep(nanoseconds: 850_000_000)
        // Corner actions are hover-revealed, so only for a pointer that can hover (a mouse or
        // trackpad); a finger selects instead and finds them on the selection bar.
        _ = try await web.evaluateJavaScript("(()=>{const s=document.querySelector('svg.touch-canvas'),r=s.querySelector('.edit-click-handle').getBoundingClientRect();s.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:r.right,clientY:r.bottom}));s.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:r.right,clientY:r.bottom}));return true})()")
        try await until("Native element actions stay on the diagram") { editor.state.canvas.anchors.contains(where: { $0.kind == "delete" }) }
        let deleteAnchor = try XCTUnwrap(editor.state.canvas.anchors.first(where: { $0.kind == "delete" }))
        let deleteButton = try XCTUnwrap(find(editor.view, "native-canvas-" + deleteAnchor.id))
        XCTAssertEqual(deleteButton.center.x, deleteAnchor.x, accuracy: 1); XCTAssertEqual(deleteButton.center.y, deleteAnchor.y, accuracy: 1)
        if editor.state.canvas.strip?.side == "right", editor.view.safeAreaInsets.right >= 52 {
            let palette = try XCTUnwrap(find(editor.view, "native-editor-palette"))
            if let axis = statusAxis(editor.view) { XCTAssertEqual(palette.frame.midX, axis, accuracy: 1) }
        }
        capture(content.view, "Native restored diagram editing")
        // Exercise the down-arrow Save button, including the first-save picker.
        let saveButton = try XCTUnwrap(find(editor.view, "native-editor-Save changes") as? UIButton)
        let saveCenter = saveButton.convert(CGPoint(x: saveButton.bounds.midX, y: saveButton.bounds.midY), to: window)
        let saveHit = window.hitTest(saveCenter, with: nil)
        XCTAssertTrue(saveHit === saveButton || saveHit?.isDescendant(of: saveButton) == true, "Save must receive taps, got \(String(describing: saveHit))")
        XCTAssertTrue(saveButton.isEnabled)
        saveButton.sendActions(for: .touchUpInside)
        try await until("Save button opens the document picker") { content.presentedViewController is UIDocumentPickerViewController }
        let savePicker = try XCTUnwrap(content.presentedViewController as? UIDocumentPickerViewController)
        try await until("Save picker settled") { !savePicker.isBeingPresented }
        let stagedDiagram = FileManager.default.temporaryDirectory.appendingPathComponent("diagram.json")
        let savedDiagram = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("save-button-test-\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: savedDiagram) }
        try FileManager.default.copyItem(at: stagedDiagram, to: savedDiagram)
        savePicker.delegate?.documentPicker?(savePicker, didPickDocumentsAt: [savedDiagram]); savePicker.dismiss(animated: false)
        try await until("Save acknowledged") { content.presentedViewController == nil && editor.acceptsCommand && !editor.state.editor.busy && editor.state.editor.document?.dirty == false }
        XCTAssertTrue(try String(contentsOf: savedDiagram, encoding: .utf8).contains(editor.state.tools.elements[0].id))
        XCTAssertEqual((find(editor.view, "native-editor-save-status") as? UILabel)?.text, "Saved")
        content.view.layoutIfNeeded(); capture(content.view, "Native Save confirmation")
        // A subsequent save writes the existing bookmark without opening another picker.
        let firstBytes = try Data(contentsOf: savedDiagram)
        editor.perform(["kind": "captureView"])
        try await until("Changed diagram ready to save again") { editor.acceptsCommand && editor.state.editor.document?.dirty == true }
        let saveAgain = try XCTUnwrap(find(editor.view, "native-editor-Save changes") as? UIButton)
        saveAgain.sendActions(for: .touchUpInside)
        XCTAssertEqual((find(editor.view, "native-editor-save-status") as? UILabel)?.text, "Saving…")
        try await until("Existing file save acknowledged") { editor.acceptsCommand && !editor.state.editor.busy && editor.state.editor.document?.dirty == false }
        XCTAssertNil(content.presentedViewController)
        XCTAssertNotEqual(try Data(contentsOf: savedDiagram), firstBytes)
        XCTAssertEqual((find(editor.view, "native-editor-save-status") as? UILabel)?.text, "Saved")
        editor.perform(["kind": "captureView"])
        try await until("View captured") { editor.state.views.count == 2 }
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
        XCTAssertEqual(metrics["top"]!, 0, accuracy: 1)
        XCTAssertEqual(metrics["height"]!, metrics["windowHeight"]!, accuracy: 1)
        XCTAssertEqual(metrics["width"]!, metrics["windowWidth"]!, accuracy: 1)
        content.view.layoutIfNeeded()
        if let share = find(editor.view, "native-editor-Export") as? UIButton {
            XCTAssertTrue(share.isEnabled)
            let center = share.convert(CGPoint(x: share.bounds.midX, y: share.bounds.midY), to: content.view)
            let hit = content.view.hitTest(center, with: nil)
            XCTAssertTrue(hit === share || hit?.isDescendant(of: share) == true, "The visible Share/Export button must receive taps, got \(String(describing: hit))")
            share.sendActions(for: .touchUpInside)
        } else {
            let more = try XCTUnwrap(find(editor.view, "native-editor-More") as? UIButton)
            let share = try XCTUnwrap(more.menu?.children.compactMap { $0 as? UIAction }.first { $0.title == "Export" })
            UIButton(type: .system, primaryAction: share).sendActions(for: .touchUpInside)
        }
        try await until("Export ready") { editor.state.editor.mode == "export" && editor.state.exporting.available }
        try await Task.sleep(nanoseconds: 150_000_000)
        editor.perform(["kind": "exportSize", "width": 165.1, "height": 114.3, "unit": "mm"])
        try await until("Unit and dimensions acknowledged atomically") { editor.state.exporting.unit == "mm" && editor.state.exporting.width == 165.1 }
        let widthField = try XCTUnwrap(find(editor.view, "native-export-Figure width") as? UITextField)
        XCTAssertTrue(widthField.becomeFirstResponder()); widthField.text = "180"
        XCTAssertFalse((find(editor.view, "native-editor-action-Export") as? UIButton)?.isEnabled ?? true, "Finish the active dimension before exporting")
        widthField.resignFirstResponder()
        try await until("Native dimension accepted") { editor.state.exporting.width == 180 && editor.acceptsCommand && (self.find(editor.view, "native-editor-action-Export") as? UIButton)?.isEnabled == true }
        try await Task.sleep(nanoseconds: 250_000_000)
        XCTAssertTrue(content.view.subviews.last === editor.view, "Native chrome must be above Capacitor’s web host")
        let image = UIGraphicsImageRenderer(size: content.view.bounds.size).image { _ in content.view.drawHierarchy(in: content.view.bounds, afterScreenUpdates: true) }
        let attachment = XCTAttachment(image: image); attachment.name = "Native editor export"; attachment.lifetime = .keepAlways; add(attachment)
        for format in ["svg", "pdf"] {
            editor.perform(["kind": "exportFormat", "format": format])
            try await until("Export format ready") { editor.state.exporting.format == format && editor.acceptsCommand }
            content.view.layoutIfNeeded()
            let exportButton = try XCTUnwrap(find(editor.view, "native-editor-action-Export") as? UIButton)
            XCTAssertTrue(exportButton.isEnabled)
            let center = exportButton.convert(CGPoint(x: exportButton.bounds.midX, y: exportButton.bounds.midY), to: content.view)
            let hit = content.view.hitTest(center, with: nil)
            XCTAssertTrue(hit === exportButton || hit?.isDescendant(of: exportButton) == true, "The export button must receive taps, got \(String(describing: hit))")
            exportButton.sendActions(for: .touchUpInside)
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
        command(["kind": "setMode", "mode": "select"])
        try await until("Return to diagram editing") { editor.state.editor.mode == "select" && editor.acceptsCommand }
        try await Task.sleep(nanoseconds: 250_000_000)
        let visibleDiagram = "(()=>{const n=document.querySelector('svg.touch-canvas g#n2'),r=n?.getBoundingClientRect();return !!r && r.width>0 && r.height>0 && r.right>0 && r.left<innerWidth && r.bottom>0 && r.top<innerHeight})()"
        let visibleNative = try await web.evaluateJavaScript(visibleDiagram) as? Bool
        XCTAssertEqual(visibleNative, true)
        capture(content.view, "Native diagram comparison")
        content.editorPlugin.rendererWillReload()
        try await until("Fallback returns after loss of native presentation") { (try? await web.evaluateJavaScript("!!document.querySelector('button[aria-label=Pan]') || !!document.querySelector('[data-testid=toolbar]') || !!document.querySelector('input[aria-label=\"Figure width\"]')")) as? Bool == true }
        XCTAssertNil(content.editorPlugin.controller)
        try await Task.sleep(nanoseconds: 850_000_000)
        let visibleFallback = try await web.evaluateJavaScript(visibleDiagram) as? Bool
        XCTAssertEqual(visibleFallback, true)
        capture(content.view, "Original React diagram reference")
    }
    func testProductionNativeTypesAddEditDeleteAndBack() async throws {
        let content = PreludeViewController(), container = PreludeNavigationController()
        container.setViewControllers([content], animated: false)
        let window = try show(container), web = try XCTUnwrap(content.webView)
        defer { content.typesPlugin.controllerDidTearDown(); content.editorPlugin.controllerDidTearDown(); content.editorFormsPlugin.controllerDidTearDown(); content.settingsPlugin.controllerDidTearDown(); content.libraryPlugin.controllerDidTearDown(); content.homeControlsPlugin.controllerDidTearDown(); web.stopLoading(); window.isHidden = true; window.rootViewController = nil }
        try await until("Home ready") {
            let ready = (try? await web.evaluateJavaScript("!!document.querySelector('[data-testid=home-root]') && !document.querySelector('button[aria-label=Settings]')")) as? Bool
            return content.homeActionItems.first?.primaryAction != nil && ready == true && !web.isLoading
        }
        UIButton(type: .system, primaryAction: content.homeActionItems.first!.primaryAction).sendActions(for: .touchUpInside)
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
        let grid = try XCTUnwrap(screen.view.subviews.first as? UICollectionView)
        XCTAssertEqual(screen.collectionView(grid, numberOfItemsInSection: 0), 4)
        var commands: [[String: Any]] = []; screen.send = { commands.append($0); return "one" }
        screen.collectionView(grid, didSelectItemAt: IndexPath(item: 3, section: 0))
        XCTAssertEqual((commands.first?["action"] as? [String: Any])?["kind"] as? String, "saveCopy")
        XCTAssertFalse(model.deactivate(UUID().uuidString)); XCTAssertTrue(model.deactivate(owner))
        XCTAssertThrowsError(try model.apply(HomeShelfMutation(["ownerId": owner, "revision": 1, "state": state]), activation: true))
    }

    func testHomeShelfShowsRecentsAsTilesLikeTheDesktop() throws {
        let row: (Int) -> [String: Any] = { ["id": "r\($0)", "name": "Diagram \($0).json", "detail": "Documents", "status": "ready", "preview": NSNull()] }
        let state: [String: Any] = ["surfaceId": "home", "revision": 1, "appearance": "system", "crash": NSNull(), "recent": (0..<4).map(row), "recovery": [], "loading": false, "busy": false, "error": NSNull()]
        let screen = PreludeHomeShelfController(state: try EditorFormsWire.decode(HomeShelfState.self, state)), window = try show(screen)
        defer { screen.invalidate(); window.isHidden = true; window.rootViewController = nil }
        screen.view.frame = CGRect(x: 0, y: 0, width: 900, height: 700); screen.view.layoutIfNeeded()
        let grid = try XCTUnwrap(screen.view.subviews.first as? UICollectionView); grid.layoutIfNeeded()
        let tiles = (0..<4).compactMap { grid.cellForItem(at: IndexPath(item: $0, section: 0)) }
        XCTAssertEqual(tiles.count, 4)
        // Three to a row at this width, each a 4:3 preview above the name
        XCTAssertEqual(tiles[0].frame.minY, tiles[2].frame.minY, accuracy: 0.5); XCTAssertGreaterThan(tiles[3].frame.minY, tiles[0].frame.maxY)
        XCTAssertGreaterThanOrEqual(tiles[0].frame.width, 220); XCTAssertEqual(tiles[0].frame.height, (tiles[0].frame.width * 0.75).rounded() + 54, accuracy: 0.5)
        XCTAssertEqual(tiles[1].accessibilityLabel, "Diagram 1")
        var commands: [[String: Any]] = []; screen.send = { commands.append($0); return "one" }
        screen.collectionView(grid, didSelectItemAt: IndexPath(item: 2, section: 0))
        XCTAssertEqual((commands.first?["action"] as? [String: Any])?["id"] as? String, "r2")
        // Narrow, one to a row
        screen.view.frame = CGRect(x: 0, y: 0, width: 360, height: 700); screen.view.layoutIfNeeded(); grid.layoutIfNeeded()
        let narrow = (0..<2).compactMap { grid.cellForItem(at: IndexPath(item: $0, section: 0)) }
        XCTAssertGreaterThan(narrow.count, 0); if narrow.count == 2 { XCTAssertGreaterThan(narrow[1].frame.minY, narrow[0].frame.maxY) }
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
