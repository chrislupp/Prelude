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

/// State and geometry tests use the production app module directly.
/// They do not stand in for device/pose or integrated React UI testing.
@MainActor
final class PreludeHomeControlsTests: XCTestCase {
    private let ownerA = "11111111-1111-4111-8111-111111111111"
    private let ownerB = "22222222-2222-4222-9222-222222222222"

    private func fixtures() throws -> [String: [String: Any]] {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "native-home-controls", withExtension: "json"))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: [String: Any]])
    }

    private func raw(owner: String? = nil, revision: Any = 1, enabled: Any = ["new", "open", "library", "settings"],
                     appearance: Any = "system") -> [String: Any] {
        ["ownerId": owner ?? ownerA, "revision": revision, "state": ["enabled": enabled, "appearance": appearance]]
    }

    private func begin(_ model: PreludeHomeControlsModel, _ raw: [String: Any], activation: Bool = true,
                       completion: @escaping PreludeHomeControlsModel.Completion = { _ in }) throws {
        try model.begin(PreludeHomeMutation(raw), activation: activation, completion: completion)
    }

    private func assertError(_ expected: PreludeHomeError, _ work: () throws -> Void,
                             file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertThrowsError(try work(), file: file, line: line) { error in
            XCTAssertEqual(error as? PreludeHomeError, expected, file: file, line: line)
        }
    }

    /// Native presentation is the phone's. On any other idiom every
    /// presentation plugin turns an activation away as unavailable, before it
    /// reads the payload or acquires anything, which is the answer the
    /// transports take as "keep the web presentation". The menu bar and the
    /// other plugins never ask the gate.
    func testEveryPresentationPluginRefusesActivationOffThePhoneIdiom() {
        let device = PreludePresentationGate.idiom
        defer { PreludePresentationGate.idiom = device }
        let home = PreludeHomeControlsPlugin(), shelf = PreludeHomeShelfPlugin(), editor = PreludeEditorPlugin()
        let forms = PreludeEditorFormsPlugin(), library = PreludeLibraryPlugin(), types = PreludeTypesPlugin()
        let settings = PreludeSettingsPlugin()
        let activations: [(String, (CAPPluginCall) -> Void)] = [
            ("PreludeHomeControls", home.activate), ("PreludeHomeShelf", shelf.activate), ("PreludeEditor", editor.activate),
            ("PreludeEditorForms", forms.activate), ("PreludeLibrary", library.activate), ("PreludeTypes", types.activate),
            ("PreludeSettings", settings.activate)
        ]
        func attempt(_ activate: (CAPPluginCall) -> Void) -> (resolved: Bool, code: String?) {
            var resolved = false
            var code: String?
            // Nothing a plugin would accept: a call the gate admits gets as far
            // as validation and is rejected there, synchronously, as invalid.
            let call: CAPPluginCall = CAPPluginCall(callbackId: UUID().uuidString, methodName: "activate", options: [:],
                                                    success: { _, _ in resolved = true }, error: { code = $0?.code })
            activate(call)
            return (resolved, code)
        }
        for idiom in [UIUserInterfaceIdiom.pad, .mac, .unspecified] {
            PreludePresentationGate.idiom = idiom
            XCTAssertFalse(PreludePresentationGate.isPhone)
            for (name, activate) in activations {
                let result = attempt(activate)
                XCTAssertFalse(result.resolved, name)
                XCTAssertEqual(result.code, "UNAVAILABLE", name)
            }
        }
        PreludePresentationGate.idiom = .phone
        XCTAssertTrue(PreludePresentationGate.isPhone)
        for (name, activate) in activations {
            let result = attempt(activate)
            XCTAssertFalse(result.resolved, name)
            XCTAssertEqual(result.code, "INVALID_ARGUMENT", "\(name) reaches validation on the phone")
        }
    }

    func testFrozenFixturesAndAcknowledgementBeforeEvents() throws {
        let fixtures = try fixtures()
        let model = PreludeHomeControlsModel()
        var delivered: [String] = []
        var reply: PreludeHomePresentation?
        model.onPresentation = { _ in delivered.append("event") }
        try begin(model, XCTUnwrap(fixtures["activate"])) { result in
            delivered.append("ack")
            reply = try? result.get()
        }
        let ticket = try XCTUnwrap(model.ticket)
        let insets = PreludeHomeInsets(top: 24, right: 84, bottom: 34, left: 0)
        model.settle(ticket, active: true, insets: insets)
        XCTAssertEqual(delivered, ["ack"])
        XCTAssertTrue(NSDictionary(dictionary: try XCTUnwrap(reply).wire).isEqual(to: try XCTUnwrap(fixtures["activationReply"])))
        model.settle(ticket, active: true, insets: insets)
        XCTAssertEqual(delivered, ["ack"])
        model.settle(ticket, active: true, insets: PreludeHomeInsets(top: 24, right: 0, bottom: 34, left: 84))
        XCTAssertEqual(delivered, ["ack", "event"])
        try begin(model, XCTUnwrap(fixtures["update"]), activation: false) { result in reply = try? result.get() }
        model.settle(try XCTUnwrap(model.ticket), active: true, insets: insets)
        XCTAssertTrue(NSDictionary(dictionary: try XCTUnwrap(reply).wire).isEqual(to: try XCTUnwrap(fixtures["updateReply"])))
        XCTAssertTrue(NSDictionary(dictionary: try XCTUnwrap(model.command(.settings, owner: ownerA))).isEqual(to: try XCTUnwrap(fixtures["command"])))
        var presentation: PreludeHomePresentation?
        model.onPresentation = { presentation = $0 }
        model.settle(try XCTUnwrap(model.ticket), active: true, insets: PreludeHomeInsets(top: 24, right: 0, bottom: 34, left: 84))
        XCTAssertTrue(NSDictionary(dictionary: try XCTUnwrap(presentation).wire).isEqual(to: try XCTUnwrap(fixtures["presentation"])))
        XCTAssertTrue(model.deactivate(try PreludeHomeMutation.deactivation(XCTUnwrap(fixtures["deactivate"]))))
        XCTAssertTrue(NSDictionary(dictionary: try XCTUnwrap(presentation).wire).isEqual(to: try XCTUnwrap(fixtures["inactivePresentation"])))
    }

    func testStrictKeysAndNestedTypes() throws {
        var extra = raw(); extra["extra"] = 1
        var missing = raw(); missing.removeValue(forKey: "state")
        var nested = raw(); nested["state"] = ["enabled": [], "appearance": "system", "extra": 0]
        var array = raw(); array["state"] = []
        var null = raw(); null["state"] = NSNull()
        for payload in [extra, missing, nested, array, null, raw(enabled: "new"), raw(enabled: [true]),
                        raw(enabled: ["new", "bogus"]), raw(enabled: ["new", "new"]),
                        raw(enabled: ["new", "open", "library", "settings", "new"]),
                        raw(appearance: "System"), raw(appearance: true), raw(appearance: NSNull())] {
            assertError(.invalidArgument) { _ = try PreludeHomeMutation(payload) }
        }
        XCTAssertTrue(try PreludeHomeMutation(raw(enabled: [String]())).enabled.isEmpty)
        XCTAssertEqual(try PreludeHomeMutation(raw(enabled: ["settings", "new"])).enabled, [.settings, .new])
    }

    func testUUIDv4AndDeactivationValidation() throws {
        for owner in ["", "not-a-uuid", "11111111-1111-1111-8111-111111111111",
                      "11111111-1111-4111-7111-111111111111", ownerA + "\n"] {
            assertError(.invalidArgument) { _ = try PreludeHomeMutation(raw(owner: owner)) }
            assertError(.invalidArgument) { _ = try PreludeHomeMutation.deactivation(["ownerId": owner]) }
        }
        let upper = "ABCDEFAB-ABCD-4ABC-ABCD-ABCDEFABCDEF"
        XCTAssertEqual(try PreludeHomeMutation(raw(owner: upper)).ownerId, upper)
        for bad in [[String: Any](), ["ownerId": NSNull()], ["ownerId": ownerA, "revision": 1]] {
            assertError(.invalidArgument) { _ = try PreludeHomeMutation.deactivation(bad) }
        }
    }

    func testRevisionIsPositiveSafeIntegerAndNeverBooleanOrString() throws {
        for revision: Any in [0, -1, 1.5, true, false, "1", NSNull(), Double.nan, Double.infinity, 9_007_199_254_740_992.0] {
            assertError(.invalidArgument) { _ = try PreludeHomeMutation(raw(revision: revision)) }
        }
        XCTAssertEqual(try PreludeHomeMutation(raw(revision: 9_007_199_254_740_991.0)).revision, 9_007_199_254_740_991)
        let model = PreludeHomeControlsModel()
        assertError(.invalidArgument) { try begin(model, raw(revision: 2)) }
        XCTAssertNil(model.current)
    }

    func testWrongOwnerAndEqualOrOlderRevisionDoNotMutate() throws {
        let model = PreludeHomeControlsModel()
        try begin(model, raw())
        let ticket = model.ticket
        assertError(.staleOwner) { try begin(model, raw(owner: ownerB, revision: 2), activation: false) }
        assertError(.staleRevision) { try begin(model, raw(), activation: false) }
        XCTAssertEqual(model.ticket, ticket)
        try begin(model, raw(revision: 4), activation: false)
        assertError(.staleRevision) { try begin(model, raw(revision: 3), activation: false) }
        XCTAssertEqual(model.current?.revision, 4)
    }

    func testReplacementCancelsPendingAndOldCleanupCannotRemoveNewOwner() throws {
        let model = PreludeHomeControlsModel()
        var result: Result<PreludeHomePresentation, PreludeHomeError>?
        var losses: [PreludeHomePresentation] = []
        model.onPresentation = { losses.append($0) }
        try begin(model, raw()) { result = $0 }
        let oldTicket = try XCTUnwrap(model.ticket)
        try begin(model, raw(owner: ownerB))
        XCTAssertEqual(result?.failure, .staleOwner)
        XCTAssertEqual(losses.count, 1)
        XCTAssertEqual(losses.first?.ownerId, ownerA)
        XCTAssertEqual(losses.first?.active, false)
        XCTAssertFalse(model.deactivate(ownerA))
        model.settle(oldTicket, active: true, insets: .zero)
        XCTAssertEqual(model.current?.ownerId, ownerB)
        XCTAssertNil(model.command(.new, owner: ownerA))
    }

    func testSupersededUpdateRejectsWithStaleRevisionAndCannotAcknowledge() throws {
        let model = PreludeHomeControlsModel()
        var first: Result<PreludeHomePresentation, PreludeHomeError>?
        var second: Result<PreludeHomePresentation, PreludeHomeError>?
        try begin(model, raw()) { first = $0 }
        let old = try XCTUnwrap(model.ticket)
        try begin(model, raw(revision: 2), activation: false) { second = $0 }
        XCTAssertEqual(first?.failure, .staleRevision)
        model.settle(old, active: true, insets: .zero)
        XCTAssertNil(second)
        model.settle(try XCTUnwrap(model.ticket), active: true, insets: .zero)
        XCTAssertEqual(try second?.get().revision, 2)
    }

    func testLayoutGenerationDiscardsStaleProbeAndDeduplicatesEvents() throws {
        let model = PreludeHomeControlsModel()
        var ackCount = 0
        var eventCount = 0
        model.onPresentation = { _ in eventCount += 1 }
        try begin(model, raw()) { _ in ackCount += 1 }
        let stale = try XCTUnwrap(model.ticket)
        model.layoutChanged()
        model.settle(stale, active: true, insets: .zero)
        XCTAssertEqual(ackCount, 0)
        let latest = try XCTUnwrap(model.ticket)
        model.settle(latest, active: true, insets: .zero)
        XCTAssertEqual(ackCount, 1)
        XCTAssertEqual(eventCount, 0)
        model.settle(latest, active: true, insets: .zero)
        XCTAssertEqual(eventCount, 0)
        model.settle(latest, active: true, insets: PreludeHomeInsets(top: 1.25, right: 0, bottom: 0, left: 0))
        XCTAssertEqual(eventCount, 1)
    }

    func testDisabledPendingAndInactiveTapsAreDropped() throws {
        let model = PreludeHomeControlsModel()
        try begin(model, raw(enabled: ["new"]))
        XCTAssertNil(model.command(.new, owner: ownerA))
        model.settle(try XCTUnwrap(model.ticket), active: true, insets: .zero)
        XCTAssertNotNil(model.command(.new, owner: ownerA))
        XCTAssertNil(model.command(.open, owner: ownerA))
        try begin(model, raw(revision: 2, enabled: ["new"]), activation: false)
        XCTAssertNil(model.command(.new, owner: ownerA))
        model.settle(try XCTUnwrap(model.ticket), active: false, insets: .zero)
        XCTAssertNil(model.command(.new, owner: ownerA))
    }

    func testInactiveOwnershipCanRecoverWithMatchingEvent() throws {
        let model = PreludeHomeControlsModel()
        var result: PreludeHomePresentation?
        var event: PreludeHomePresentation?
        model.onPresentation = { event = $0 }
        try begin(model, raw()) { result = try? $0.get() }
        let ticket = try XCTUnwrap(model.ticket)
        model.settle(ticket, active: false, insets: .zero)
        XCTAssertEqual(result?.active, false)
        XCTAssertEqual(model.current?.ownerId, ownerA)
        model.settle(ticket, active: true, insets: .zero)
        XCTAssertEqual(event?.active, true)
        XCTAssertEqual(event?.revision, 1)
    }

    func testDeactivationAndLifecycleCleanupSettlePendingAndInvalidateTickets() throws {
        for deactivate in [true, false] {
            let model = PreludeHomeControlsModel()
            var result: Result<PreludeHomePresentation, PreludeHomeError>?
            var sequence: [String] = []
            model.onPresentation = { event in
                XCTAssertFalse(event.active)
                XCTAssertEqual(event.insets, .zero)
                sequence.append("loss")
            }
            try begin(model, raw()) { result = $0; sequence.append("reject") }
            let ticket = try XCTUnwrap(model.ticket)
            if deactivate { XCTAssertTrue(model.deactivate(ownerA)) } else { model.invalidate() }
            XCTAssertEqual(result?.failure, .staleOwner)
            XCTAssertEqual(sequence, ["reject", "loss"])
            XCTAssertNil(model.current)
            XCTAssertFalse(model.matches(ticket))
            model.settle(ticket, active: true, insets: .zero)
            XCTAssertFalse(model.deactivate(ownerA))
            XCTAssertEqual(sequence, ["reject", "loss"])
        }
    }

    func testModelDestructionRejectsOutstandingCall() throws {
        var result: Result<PreludeHomePresentation, PreludeHomeError>?
        var model: PreludeHomeControlsModel? = PreludeHomeControlsModel()
        try begin(try XCTUnwrap(model), raw()) { result = $0 }
        model = nil
        XCTAssertEqual(result?.failure, .staleOwner)
    }

    private var viewport: [String: Any] {
        ["ready": true, "viewport": true, "width": 466, "height": 678,
         "visualWidth": 466, "visualHeight": 678, "scale": 1,
         "offsetLeft": 0, "offsetTop": 0, "scrollX": 0, "scrollY": 0]
    }

    func testSafeRectangleTotalsMatchFixturesAndUseCSSRatioNotDPR() throws {
        let bounds = CGRect(x: 0, y: 0, width: 466, height: 678)
        let safe = CGRect(x: 0, y: 24, width: 382, height: 620)
        let expected = PreludeHomeInsets(top: 24, right: 84, bottom: 34, left: 0)
        for dpr in [2, 3] {
            var viewport = self.viewport; viewport["devicePixelRatio"] = dpr
            XCTAssertEqual(PreludeHomeGeometry.insets(bounds: bounds, safe: safe, viewport: viewport), expected)
        }
        var scaled = viewport
        for key in ["width", "height", "visualWidth", "visualHeight"] {
            scaled[key] = try XCTUnwrap(PreludeHomeMutation.number(scaled[key])) * 1.5
        }
        XCTAssertEqual(PreludeHomeGeometry.insets(bounds: bounds, safe: safe, viewport: scaled),
                       PreludeHomeInsets(top: 36, right: 126, bottom: 51, left: 0))
        var keyboard = viewport; keyboard["visualHeight"] = 300; keyboard["height"] = 300
        XCTAssertEqual(PreludeHomeGeometry.insets(bounds: bounds, safe: safe, viewport: keyboard), expected)
    }

    func testRejectsStartupDefaultViewportAndInvalidMapping() throws {
        let bounds = CGRect(x: 0, y: 0, width: 466, height: 678)
        for (key, invalid): (String, Any) in [("width", 0), ("height", Double.nan), ("ready", false),
                ("viewport", false), ("visualWidth", 980), ("scale", 2), ("offsetLeft", 1),
                ("offsetTop", 1), ("scrollY", 1), ("scrollX", 1), ("visualHeight", Double.infinity)] {
            var viewport = self.viewport; viewport[key] = invalid
            XCTAssertNil(PreludeHomeGeometry.insets(bounds: bounds, safe: bounds, viewport: viewport), key)
        }
        var startup = viewport; startup["width"] = 980; startup["viewport"] = false
        XCTAssertNil(PreludeHomeGeometry.insets(bounds: bounds, safe: bounds, viewport: startup))
        startup["viewport"] = true; startup["visualWidth"] = 980
        XCTAssertNil(PreludeHomeGeometry.insets(bounds: bounds, safe: bounds, viewport: startup))
        XCTAssertNil(PreludeHomeGeometry.insets(bounds: .zero, safe: bounds, viewport: viewport))
        XCTAssertNil(PreludeHomeGeometry.insets(bounds: bounds, safe: .null, viewport: viewport))
    }

    func testRejectsInvalidInsetsWithoutSettlingPendingCall() throws {
        let model = PreludeHomeControlsModel()
        var settled = false
        try begin(model, raw()) { _ in settled = true }
        let ticket = try XCTUnwrap(model.ticket)
        for value in [Double.nan, .infinity, -1] {
            model.settle(ticket, active: true, insets: PreludeHomeInsets(top: value, right: 0, bottom: 0, left: 0))
        }
        XCTAssertFalse(settled)
        model.invalidate()
        XCTAssertTrue(settled)
    }

    func testContainerRetainsOneChildAndForwardsPoliciesWithBarsHidden() {
        let child = PolicyController()
        let container = PreludeNavigationController(rootViewController: child)
        container.loadViewIfNeeded()
        XCTAssertEqual(container.viewControllers.count, 1)
        XCTAssertTrue(container.topViewController === child)
        XCTAssertTrue(container.childForStatusBarStyle === child)
        XCTAssertTrue(container.childForStatusBarHidden === child)
        XCTAssertEqual(container.supportedInterfaceOrientations, .landscape)
        XCTAssertEqual(container.preferredInterfaceOrientationForPresentation, .landscapeRight)
        XCTAssertFalse(container.shouldAutorotate)
        XCTAssertTrue(container.isNavigationBarHidden)
        XCTAssertTrue(container.isToolbarHidden)
        XCTAssertFalse(container.interactivePopGestureRecognizer?.isEnabled ?? true)
    }
}

private extension Result {
    var failure: Failure? {
        if case .failure(let error) = self { return error }
        return nil
    }
}

private final class PolicyController: UIViewController {
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .landscapeRight }
    override var shouldAutorotate: Bool { false }
}

/// These cases run the real registered plugin, UIKit container, WebKit viewport
/// script and supported reload hooks. A tiny HTML fixture excludes React owners.
@MainActor
final class PreludeHomePluginTests: XCTestCase {
    private let ownerA = "11111111-1111-4111-8111-111111111111"
    private let ownerB = "22222222-2222-4222-9222-222222222222"
    private struct BridgeFailure: Error { let code: String? }
    @MainActor private struct Harness {
        let window: UIWindow
        let content: PreludeViewController
        let container: PreludeNavigationController
        let webView: WKWebView
        var plugin: PreludeHomeControlsPlugin { content.homeControlsPlugin }
        func close() {
            content.homeControlsPlugin.controllerDidTearDown()
            window.isHidden = true
            window.rootViewController = nil
        }
    }

    private func harness() async throws -> Harness {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        let content = PreludeViewController()
        let container = PreludeNavigationController(rootViewController: content)
        window.rootViewController = container
        window.makeKeyAndVisible()
        container.view.layoutIfNeeded()
        let webView = try XCTUnwrap(content.webView)
        let loaded = expectation(description: "HTML fixture loads")
        var fulfilled = false
        webView.loadHTMLString("""
        <!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover"></head>
        <body><script>window.keydowns = 0; document.addEventListener('keydown', () => window.keydowns++);</script>Home fixture</body></html>
        """, baseURL: URL(string: "capacitor://localhost"))
        let observer = webView.observe(\.isLoading, options: [.initial, .new]) { webView, _ in
            if !webView.isLoading && !fulfilled { fulfilled = true; loaded.fulfill() }
        }
        await fulfillment(of: [loaded], timeout: 30)
        withExtendedLifetime(observer) {}
        let result = Harness(window: window, content: content, container: container, webView: webView)
        guard fulfilled else {
            result.close()
            throw BridgeFailure(code: "FIXTURE_NOT_READY")
        }
        container.view.layoutIfNeeded()
        return result
    }

    private func payload(owner: String? = nil, revision: Int = 1, enabled: [String] = ["new", "open", "library", "settings"],
                         appearance: String = "system") -> [String: Any] {
        ["ownerId": owner ?? ownerA, "revision": revision, "state": ["enabled": enabled, "appearance": appearance]]
    }

    private func call(_ method: String, options: [String: Any],
                      success: @escaping ([String: Any]) -> Void,
                      failure: @escaping (String?) -> Void) -> CAPPluginCall {
        CAPPluginCall(callbackId: UUID().uuidString, methodName: method, options: options,
                      success: { result, _ in success(result?.data ?? [:]) },
                      error: { error in failure(error?.code) })
    }

    private func invoke(_ plugin: PreludeHomeControlsPlugin, _ method: String,
                        options: [String: Any]) async throws -> [String: Any] {
        // Bound test failures only. Production has no timeout; harness teardown
        // always cancels the real pending call if this expectation fails.
        let settled = expectation(description: method + " native promise settles")
        settled.assertForOverFulfill = true
        var reply: [String: Any]?
        var failure: BridgeFailure?
        let call = call(method, options: options,
                        success: { reply = $0; settled.fulfill() },
                        failure: { failure = BridgeFailure(code: $0); settled.fulfill() })
        switch method {
        case "activate": plugin.activate(call)
        case "update": plugin.update(call)
        default: plugin.deactivate(call)
        }
        await fulfillment(of: [settled], timeout: 10)
        if let failure { throw failure }
        guard let reply else { throw BridgeFailure(code: "NATIVE_CALL_DID_NOT_SETTLE") }
        return reply
    }

    func testActualBarsGeometryAppearanceRegistrationAndDirectTap() async throws {
        let harness = try await harness()
        defer { harness.close() }
        let plugin = harness.plugin
        XCTAssertTrue(harness.content.bridge?.plugin(withName: "PreludeHomeControls") === plugin)
        for name in ["PreludeFiles", "PreludeAppIcon", "PreludeMenu", "PreludeBars"] {
            XCTAssertNotNil(harness.content.bridge?.plugin(withName: name), name)
        }
        let navigationDelegate = harness.webView.navigationDelegate
        XCTAssertEqual(harness.webView.scrollView.contentInsetAdjustmentBehavior, .never)
        XCTAssertEqual(harness.content.edgesForExtendedLayout, .all)
        XCTAssertTrue(harness.content.extendedLayoutIncludesOpaqueBars)
        XCTAssertTrue(harness.webView.gestureRecognizers?.contains { $0 is UIPinchGestureRecognizer } ?? false)
        var commands: [[String: Any]] = []
        let listener = call("addListener", options: ["eventName": "command"], success: { commands.append($0) }, failure: { _ in XCTFail() })
        plugin.addListener(listener)
        defer { plugin.removeEventListener("command", listener: listener) }
        let reply = try await invoke(plugin, "activate", options: payload(enabled: ["new", "settings"], appearance: "dark"))
        XCTAssertEqual(reply["ownerId"] as? String, ownerA)
        XCTAssertEqual(reply["revision"] as? Double, 1)
        XCTAssertEqual(reply["active"] as? Bool, true)
        XCTAssertFalse(harness.container.isNavigationBarHidden)
        XCTAssertFalse(harness.container.isToolbarHidden)
        XCTAssertEqual(harness.window.overrideUserInterfaceStyle, .dark)
        XCTAssertTrue(harness.webView.navigationDelegate === navigationDelegate)
        let safe = harness.webView.convert(harness.content.view.safeAreaLayoutGuide.layoutFrame, from: harness.content.view)
        let bounds = harness.webView.bounds
        XCTAssertEqual(bounds.size, harness.window.bounds.size, "Native bars must not shrink the full web view")
        let evidence: [String: Any] = [
            "os": UIDevice.current.systemVersion,
            "orientation": harness.window.windowScene?.interfaceOrientation.rawValue ?? 0,
            "bounds": NSCoder.string(for: bounds), "safe": NSCoder.string(for: safe), "reply": reply
        ]
        let attachment = XCTAttachment(string: String(data: try JSONSerialization.data(withJSONObject: evidence, options: [.sortedKeys]), encoding: .utf8)!)
        attachment.name = "Native Home geometry"
        attachment.lifetime = .keepAlways
        add(attachment)
        let insets = try XCTUnwrap(reply["insets"] as? [String: Double])
        XCTAssertEqual(try XCTUnwrap(insets["top"]), safe.minY - bounds.minY, accuracy: 0.01)
        XCTAssertEqual(try XCTUnwrap(insets["right"]), bounds.maxX - safe.maxX, accuracy: 0.01)
        XCTAssertEqual(try XCTUnwrap(insets["bottom"]), bounds.maxY - safe.maxY, accuracy: 0.01)
        XCTAssertEqual(try XCTUnwrap(insets["left"]), safe.minX - bounds.minX, accuracy: 0.01)
        // The desktop's rail: the actions at the top, Settings at the foot
        let items = harness.content.homeActionItems
        XCTAssertEqual(items.map(\.title), ["New Diagram", "Open", "Library"])
        XCTAssertEqual(items.map(\.isEnabled), [true, false, false])
        XCTAssertEqual(items.map(\.accessibilityIdentifier), ["prelude.home.new", "prelude.home.open", "prelude.home.library"])
        XCTAssertEqual(try XCTUnwrap(harness.content.toolbarItems).map(\.title), ["Settings"])
        // Public UIAction dispatch; invoking a disabled item's handler directly
        // must still be refused by native state validation.
        UIButton(type: .system, primaryAction: items[0].primaryAction).sendActions(for: .touchUpInside)
        UIButton(type: .system, primaryAction: items[1].primaryAction).sendActions(for: .touchUpInside)
        XCTAssertEqual(commands.count, 1)
        XCTAssertEqual(commands.first?["id"] as? String, "new")
        XCTAssertEqual(commands.first?["ownerId"] as? String, ownerA)
        XCTAssertEqual(Set(try XCTUnwrap(commands.first).keys), ["ownerId", "id"])
        let keys = try await harness.webView.evaluateJavaScript("window.keydowns")
        XCTAssertEqual(keys as? Int, 0)
        let updated = try await invoke(plugin, "update", options: payload(revision: 2, appearance: "system"))
        XCTAssertEqual(updated["revision"] as? Double, 2)
        XCTAssertEqual(harness.window.overrideUserInterfaceStyle, .unspecified)
        _ = try await invoke(plugin, "deactivate", options: ["ownerId": ownerA])
        XCTAssertTrue(harness.container.isNavigationBarHidden)
        XCTAssertTrue(harness.container.isToolbarHidden)
        XCTAssertNil(harness.content.toolbarItems)
        XCTAssertNil(harness.content.navigationItem.rightBarButtonItem)
        if #available(iOS 16.0, *) { XCTAssertTrue(harness.content.navigationItem.trailingItemGroups.isEmpty) }
        _ = try await invoke(plugin, "deactivate", options: ["ownerId": ownerA])
    }

    func testPendingActivationSettlesOnDeactivationReloadAndTeardown() async throws {
        for cancellation in ["deactivate", "reload", "navigation", "termination", "scene", "teardown"] {
            let harness = try await harness()
            let cancelled = expectation(description: cancellation + " cancels activation")
            let activation = call("activate", options: payload(), success: { _ in XCTFail("Cancelled activation acknowledged"); cancelled.fulfill() }, failure: {
                XCTAssertEqual($0, "STALE_OWNER"); cancelled.fulfill()
            })
            harness.plugin.activate(activation)
            // Both actions are queued before the asynchronous viewport probe.
            switch cancellation {
            case "deactivate":
                _ = try await invoke(harness.plugin, "deactivate", options: ["ownerId": ownerA])
            case "reload":
                DispatchQueue.main.async { harness.webView.reload() }
            case "navigation":
                DispatchQueue.main.async {
                    harness.webView.loadHTMLString("<html><body>Replacement</body></html>", baseURL: URL(string: "capacitor://localhost"))
                }
            case "termination":
                DispatchQueue.main.async {
                    (harness.webView.navigationDelegate as? WebViewDelegationHandler)?.webViewWebContentProcessDidTerminate(harness.webView)
                }
            case "scene":
                DispatchQueue.main.async {
                    let delegate = SceneDelegate()
                    delegate.window = harness.window
                    if let scene = harness.window.windowScene { delegate.sceneDidDisconnect(scene) }
                }
            default:
                DispatchQueue.main.async { harness.plugin.controllerDidTearDown() }
            }
            await fulfillment(of: [cancelled], timeout: 5)
            XCTAssertTrue(harness.container.isNavigationBarHidden)
            XCTAssertTrue(harness.container.isToolbarHidden)
            XCTAssertNil(harness.content.toolbarItems)
            harness.close()
        }
    }

    func testHashNavigationPreservesOwnerAndMenuResponderChain() async throws {
        let harness = try await harness()
        defer { harness.close() }
        _ = try await invoke(harness.plugin, "activate", options: payload())
        _ = try await harness.webView.evaluateJavaScript("location.hash = '/diagram'; true")
        let updated = try await invoke(harness.plugin, "update", options: payload(revision: 2))
        XCTAssertEqual(updated["active"] as? Bool, true)
        _ = try await harness.webView.evaluateJavaScript("history.pushState(null, '', '#/'); true")
        let home = try await invoke(harness.plugin, "update", options: payload(revision: 3))
        XCTAssertEqual(home["active"] as? Bool, true)
        XCTAssertEqual(harness.container.viewControllers.count, 1)
        let menu = PreludeMenuModel.shared
        let enabled = menu.enabled
        let checked = menu.checked
        defer { menu.setState(enabled: enabled, checked: checked) }
        menu.setState(enabled: ["new"], checked: [])
        let command = UICommand(title: "New", action: PreludeMenuModel.action, propertyList: "new")
        XCTAssertTrue(harness.webView.target(forAction: PreludeMenuModel.action, withSender: command) as? PreludeViewController === harness.content)
    }

    func testIPadTabCommandsReachTheFocusedWebField() async throws {
        let saved = PreludePresentationGate.idiom
        defer { PreludePresentationGate.idiom = saved }
        PreludePresentationGate.idiom = .pad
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

    func testControllersDoNotShareOwnership() async throws {
        let first = try await harness()
        defer { first.close() }
        _ = try await invoke(first.plugin, "activate", options: payload())
        let second = try await harness()
        defer { second.close() }
        _ = try await invoke(second.plugin, "activate", options: payload(owner: ownerB))
        _ = try await invoke(first.plugin, "deactivate", options: ["ownerId": ownerA])
        XCTAssertTrue(first.container.isToolbarHidden)
        XCTAssertFalse(second.container.isToolbarHidden)
        let reply = try await invoke(second.plugin, "update", options: payload(owner: ownerB, revision: 2))
        XCTAssertEqual(reply["active"] as? Bool, true)
        XCTAssertEqual(reply["ownerId"] as? String, ownerB)
    }

    func testJavaScriptWireMethodsRoundTripExactEnvelope() async throws {
        let harness = try await harness()
        defer { harness.close() }
        let activated = try await harness.webView.callAsyncJavaScript(
            "return await window.Capacitor.nativePromise('PreludeHomeControls', 'activate', payload)",
            arguments: ["payload": payload()], in: nil, contentWorld: .page)
        let first = try XCTUnwrap(activated as? [String: Any])
        XCTAssertEqual(Set(first.keys), ["ownerId", "revision", "active", "insets"])
        XCTAssertEqual(first["ownerId"] as? String, ownerA)
        XCTAssertEqual(first["revision"] as? Int, 1)
        XCTAssertEqual(first["active"] as? Bool, true)
        XCTAssertEqual(Set(try XCTUnwrap(first["insets"] as? [String: Any]).keys), ["top", "right", "bottom", "left"])
        let updated = try await harness.webView.callAsyncJavaScript(
            "return await window.Capacitor.nativePromise('PreludeHomeControls', 'update', payload)",
            arguments: ["payload": payload(revision: 2, appearance: "dark")], in: nil, contentWorld: .page)
        XCTAssertEqual((updated as? [String: Any])?["revision"] as? Int, 2)
        XCTAssertEqual(harness.window.overrideUserInterfaceStyle, .dark)
        var invalid = payload(); invalid["extra"] = true
        let rejected = try await harness.webView.callAsyncJavaScript(
            "try { await window.Capacitor.nativePromise('PreludeHomeControls', 'activate', payload); return 'accepted'; } catch (error) { return error.code; }",
            arguments: ["payload": invalid], in: nil, contentWorld: .page)
        XCTAssertEqual(rejected as? String, "INVALID_ARGUMENT")
        let deactivated = try await harness.webView.callAsyncJavaScript(
            "await window.Capacitor.nativePromise('PreludeHomeControls', 'deactivate', payload); return true",
            arguments: ["payload": ["ownerId": ownerA]], in: nil, contentWorld: .page)
        XCTAssertEqual(deactivated as? Bool, true)
        XCTAssertTrue(harness.container.isToolbarHidden)
        XCTAssertTrue(harness.container.isNavigationBarHidden)
    }

    func testLoadingViewportAcknowledgesInactiveWithoutWaitingForJavaScript() async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        let content = LoadingHomeController()
        let container = PreludeNavigationController(rootViewController: content)
        window.rootViewController = container
        window.makeKeyAndVisible()
        container.view.layoutIfNeeded()
        let harness = Harness(window: window, content: content, container: container, webView: try XCTUnwrap(content.webView))
        defer { harness.close() }
        let reply = try await invoke(harness.plugin, "activate", options: payload())
        XCTAssertEqual(reply["ownerId"] as? String, ownerA)
        XCTAssertEqual(reply["revision"] as? Double, 1)
        XCTAssertEqual(reply["active"] as? Bool, false)
        XCTAssertTrue(container.isToolbarHidden)
        XCTAssertTrue(container.isNavigationBarHidden)
        XCTAssertNil(content.toolbarItems)
        _ = try await invoke(harness.plugin, "deactivate", options: ["ownerId": ownerA])
    }

    func testQueuedMutationCannotReacquireAfterReload() async throws {
        let harness = try await harness()
        defer { harness.close() }
        let rejected = expectation(description: "Queued old renderer mutation rejected")
        let activation = call("activate", options: payload(), success: { _ in XCTFail("Old call acquired bars"); rejected.fulfill() }, failure: {
            XCTAssertEqual($0, "STALE_OWNER"); rejected.fulfill()
        })
        harness.plugin.activate(activation)
        // Invalidate synchronously before the queued UIKit mutation executes.
        harness.plugin.rendererWillReload()
        await fulfillment(of: [rejected], timeout: 5)
        XCTAssertTrue(harness.container.isToolbarHidden)
        XCTAssertTrue(harness.container.isNavigationBarHidden)
    }

    func testReloadTellsLiveRendererItLostPresentation() async throws {
        let harness = try await harness()
        defer { harness.close() }
        _ = try await invoke(harness.plugin, "activate", options: payload())
        var loss: [String: Any]?
        let listener = call("addListener", options: ["eventName": "presentation"], success: { loss = $0 }, failure: { _ in XCTFail() })
        harness.plugin.addListener(listener)
        harness.webView.reload()
        XCTAssertEqual(loss?["ownerId"] as? String, ownerA)
        XCTAssertEqual(loss?["revision"] as? Double, 1)
        XCTAssertEqual(loss?["active"] as? Bool, false)
        XCTAssertTrue(harness.container.isToolbarHidden)
        XCTAssertTrue(harness.container.isNavigationBarHidden)
        XCTAssertNil(harness.content.toolbarItems)
    }

    func testReplacementStaleRequestsAndUnsupportedViewportHideBars() async throws {
        let harness = try await harness()
        defer { harness.close() }
        let first = try await invoke(harness.plugin, "activate", options: payload())
        XCTAssertEqual(first["active"] as? Bool, true)
        let second = try await invoke(harness.plugin, "activate", options: payload(owner: ownerB))
        XCTAssertEqual(second["ownerId"] as? String, ownerB)
        _ = try await invoke(harness.plugin, "deactivate", options: ["ownerId": ownerA])
        XCTAssertFalse(harness.container.isToolbarHidden)
        do {
            _ = try await invoke(harness.plugin, "update", options: payload(revision: 2))
            XCTFail("Old owner update accepted")
        } catch { XCTAssertEqual((error as? BridgeFailure)?.code, "STALE_OWNER") }
        do {
            _ = try await invoke(harness.plugin, "update", options: payload(owner: ownerB))
            XCTFail("Equal revision accepted")
        } catch { XCTAssertEqual((error as? BridgeFailure)?.code, "STALE_REVISION") }
        var unknown = payload(owner: ownerA); unknown["extra"] = true
        var booleanRevision = payload(owner: ownerA); booleanRevision["revision"] = true
        for invalid in [unknown, booleanRevision, payload(enabled: ["new", "new"]), payload(owner: "invalid"), payload(appearance: "auto")] {
            do {
                _ = try await invoke(harness.plugin, "activate", options: invalid)
                XCTFail("Invalid payload accepted")
            } catch { XCTAssertEqual((error as? BridgeFailure)?.code, "INVALID_ARGUMENT") }
            XCTAssertFalse(harness.container.isToolbarHidden)
        }
        _ = try await harness.webView.evaluateJavaScript("document.querySelector('meta[name=viewport]').remove()")
        let unsupported = try await invoke(harness.plugin, "update", options: payload(owner: ownerB, revision: 2))
        XCTAssertEqual(unsupported["ownerId"] as? String, ownerB)
        XCTAssertEqual(unsupported["revision"] as? Double, 2)
        XCTAssertEqual(unsupported["active"] as? Bool, false)
        XCTAssertTrue(harness.container.isNavigationBarHidden)
        XCTAssertTrue(harness.container.isToolbarHidden)
        XCTAssertNil(harness.content.toolbarItems)
        XCTAssertEqual(harness.window.overrideUserInterfaceStyle, .unspecified)
    }
}

/// A controlled loading flag verifies the production plugin's unready path
/// without hanging a real WebContent process or using a network dependency.
private final class LoadingHomeController: PreludeViewController {
    override func viewDidLoad() {} // Keep about:blank; loadView still registers the real bridge/plugins.
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        LoadingHomeWebView(frame: frame, configuration: configuration)
    }
}

private final class LoadingHomeWebView: WKWebView {
    override var isLoading: Bool { true }
}

extension UIViewController {
    /// Home's actions, New, Open and Library, in the top bar.
    var homeActionItems: [UIBarButtonItem] {
        if #available(iOS 16.0, *) { return navigationItem.trailingItemGroups.flatMap(\.barButtonItems) }
        return (navigationItem.rightBarButtonItems ?? []).reversed()
    }
}

/// The shell's own alerts, the app's appearance at the window, the way back in
/// the bar, and the shelf's display text. The alerts cannot be answered in a
/// test, so their choices are read from the controller they build.
@MainActor
final class PreludeNativeChromeTests: XCTestCase {
    func testDialogRequestsAcceptOnlyTheirExactShape() {
        XCTAssertEqual(PreludeDialogRequest(["kind": "unsavedChanges", "name": " Specimen "]), .unsavedChanges(name: "Specimen"))
        XCTAssertEqual(PreludeDialogRequest(["kind": "discardRecovery", "name": "A"]), .discardRecovery(name: "A"))
        XCTAssertNil(PreludeDialogRequest(["kind": "unsavedChanges"]))
        XCTAssertNil(PreludeDialogRequest(["kind": "other", "name": "A"]))
        XCTAssertNil(PreludeDialogRequest(["kind": "unsavedChanges", "name": "A", "title": "Injected"]))
        XCTAssertNil(PreludeDialogRequest(["kind": "unsavedChanges", "name": String(repeating: "x", count: 501)]))
        XCTAssertNil(PreludeDialogRequest(["kind": "unsavedChanges", "name": 3]))
    }

    func testLeavingOffersSaveDiscardAndCancelWithSavePreferred() {
        var answers: [String] = []
        let alert = PreludeDialogRequest.unsavedChanges(name: "Specimen").alert { answers.append($0) }
        XCTAssertEqual(alert.preferredStyle, .alert)
        XCTAssertEqual(alert.title, "Save changes to “Specimen” before closing?")
        XCTAssertEqual(alert.actions.map(\.title), ["Save", "Discard Changes", "Cancel"])
        XCTAssertEqual(alert.actions.map(\.style), [.default, .destructive, .cancel])
        XCTAssertEqual(alert.preferredAction?.title, "Save", "Return answers Save")
        XCTAssertEqual(PreludeDialogRequest.unsavedChanges(name: "").title, "Save changes before closing?")
        XCTAssertEqual(PreludeDialogRequest.unsavedChanges(name: "A").choices.map(\.answer), ["save", "discard", "cancel"])
    }

    func testDiscardingARecoveryOffersOnlyDiscardAndCancel() {
        let request = PreludeDialogRequest.discardRecovery(name: "Specimen")
        let alert = request.alert { _ in }
        XCTAssertEqual(alert.actions.map(\.title), ["Discard", "Cancel"])
        XCTAssertEqual(alert.actions.map(\.style), [.destructive, .cancel])
        XCTAssertNil(alert.preferredAction, "Return must not confirm a destructive choice")
        XCTAssertEqual(request.choices.map(\.answer), ["discard", "cancel"])
    }

    func testDialogPluginSaysItIsUnavailableOffThePhone() {
        let saved = PreludePresentationGate.idiom
        defer { PreludePresentationGate.idiom = saved }
        PreludePresentationGate.idiom = .pad
        XCTAssertFalse(PreludePresentationGate.isPhone)
        PreludePresentationGate.idiom = .phone
        XCTAssertTrue(PreludePresentationGate.isPhone)
    }

    func testAppearanceIsAppliedAtTheWindowAndKeptForTheNextScreen() throws {
        XCTAssertEqual(PreludeAppearance.style("dark"), .dark)
        XCTAssertEqual(PreludeAppearance.style("light"), .light)
        XCTAssertEqual(PreludeAppearance.style("system"), .unspecified)
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene), root = UIViewController()
        window.rootViewController = root; window.isHidden = false
        defer { window.isHidden = true; window.rootViewController = nil }
        PreludeAppearance.apply("dark", to: root.view)
        XCTAssertEqual(window.overrideUserInterfaceStyle, .dark)
        let alert = PreludeDialogRequest.discardRecovery(name: "A").alert { _ in }
        root.present(alert, animated: false)
        // Traits reach a presented controller when it is laid out, not on the call itself; with
        // the system in Light the alert read Light until then
        RunLoop.main.run(until: Date().addingTimeInterval(0.2)); alert.view.layoutIfNeeded()
        XCTAssertEqual(alert.view.traitCollection.userInterfaceStyle, .dark, "A presented alert follows the app, not the system")
        alert.dismiss(animated: false)
        PreludeAppearance.apply("light", to: root.view)
        XCTAssertEqual(window.overrideUserInterfaceStyle, .light)
        PreludeAppearance.apply("system", to: root.view)
        XCTAssertEqual(window.overrideUserInterfaceStyle, .unspecified)
        PreludeAppearance.apply("dark", to: UIView())  // not in a window: nothing to apply to
        XCTAssertEqual(window.overrideUserInterfaceStyle, .unspecified)
    }

    func testTheWayBackStandsFirstAndLeavesOtherScreensItems() {
        let host = UIViewController(), nav = UINavigationController(rootViewController: host)
        nav.setNavigationBarHidden(true, animated: false)
        let back = PreludeStripItems.back(label: "Back to Home", identifier: "back") {}
        let add = PreludeStripItems.action(title: "New Type", symbol: "plus", identifier: "add") {}
        XCTAssertEqual(back.image, UIImage(systemName: "chevron.backward"))
        XCTAssertEqual(back.accessibilityLabel, "Back to Home")
        XCTAssertEqual(add.accessibilityLabel, "New Type")
        PreludeStripItems.install(back: back, actions: [add], on: host)
        XCTAssertTrue(host.navigationItem.leftBarButtonItem === back)
        XCTAssertFalse(nav.isNavigationBarHidden)
        if #available(iOS 16.0, *) { XCTAssertTrue(host.navigationItem.trailingItemGroups.first?.barButtonItems.first === add) }
        // A later screen's items survive this one's removal
        let other = PreludeStripItems.back(label: "Back", identifier: "other") {}
        host.navigationItem.leftBarButtonItem = other
        PreludeStripItems.remove(back: back, actions: [add], from: host)
        XCTAssertTrue(host.navigationItem.leftBarButtonItem === other)
        XCTAssertFalse(nav.isNavigationBarHidden)
        PreludeStripItems.remove(back: other, actions: [], from: host)
        XCTAssertNil(host.navigationItem.leftBarButtonItem)
        XCTAssertTrue(nav.isNavigationBarHidden, "An empty bar is hidden")
    }

    func testShelfNamesDropJsonAndTimesAreRelative() throws {
        XCTAssertEqual(HomeShelfText.displayName("Aerostructural Specimen.json"), "Aerostructural Specimen")
        XCTAssertEqual(HomeShelfText.displayName("Wing.JSON"), "Wing")
        XCTAssertEqual(HomeShelfText.displayName(".json"), ".json")
        XCTAssertEqual(HomeShelfText.displayName("Notes"), "Notes")
        let en = Locale(identifier: "en_US"), zone = TimeZone.current
        let parser = DateFormatter(); parser.locale = Locale(identifier: "en_US_POSIX"); parser.dateFormat = "M/d/yyyy, h:mm:ss a"
        let now = Date(), today = parser.string(from: now)
        XCTAssertEqual(HomeShelfText.date(today).map { Int($0.timeIntervalSince1970) }, Int(now.timeIntervalSince1970))
        let relative = HomeShelfText.relativeTime(today, locale: en, timeZone: zone)
        XCTAssertTrue(relative.hasPrefix("Today"), relative)
        XCTAssertFalse(relative.contains(":") && relative.split(separator: ":").count > 2, "No seconds: \(relative)")
        let iso = ISO8601DateFormatter().string(from: now.addingTimeInterval(-86_400))
        XCTAssertTrue(HomeShelfText.relativeTime(iso, locale: en, timeZone: zone).hasPrefix("Yesterday"))
        // What the page sends: `Date.toISOString()`, with milliseconds and a Z
        let sent = "2026-12-04T17:10:52.000Z"
        XCTAssertEqual(HomeShelfText.date(sent), ISO8601DateFormatter().date(from: "2026-12-04T17:10:52Z"))
        XCTAssertEqual(HomeShelfText.relativeTime("not a date", locale: en), "not a date")
    }

    func testLibraryEmptyStatesSayWhatHappened() {
        XCTAssertEqual(LibraryEmptyState.text(section: "groups", status: "ready", search: "", filter: "all").0, "No saved groups yet")
        XCTAssertTrue(LibraryEmptyState.text(section: "groups", status: "ready", search: "", filter: "all").1?.contains("Save Group") == true)
        XCTAssertEqual(LibraryEmptyState.text(section: "groups", status: "ready", search: "wing", filter: "all").0, "No matches")
        XCTAssertEqual(LibraryEmptyState.text(section: "types", status: "ready", search: "", filter: "solver").0, "No matches")
        XCTAssertEqual(LibraryEmptyState.text(section: "types", status: "loading", search: "", filter: "all").0, "Loading library…")
        XCTAssertEqual(LibraryEmptyState.text(section: "types", status: "error", search: "", filter: "all").0, "Could not load the library")
    }
}
