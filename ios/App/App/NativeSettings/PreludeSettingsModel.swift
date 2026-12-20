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

import Foundation
import CoreFoundation
import ImageIO

/// Feature-specific DTO checks. These are transport bounds, never Settings decisions.
enum SettingsWire {
    typealias Check = (Any) -> Bool
    static func string(_ max: Int = 4096) -> Check { { ($0 as? String).map { $0.utf16.count <= max } ?? false } }
    static func one(_ values: [String]) -> Check { { ($0 as? String).map(values.contains) ?? false } }
    static let uuid: Check = { guard let s = $0 as? String else { return false }; return s.range(of: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\z", options: [.regularExpression, .caseInsensitive]) != nil }
    static let finite: Check = { guard let n = $0 as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return false }; return n.doubleValue.isFinite }
    static let integer: Check = { finite($0) && ($0 as! NSNumber).doubleValue >= 0 && ($0 as! NSNumber).doubleValue <= 9_007_199_254_740_991 && ($0 as! NSNumber).doubleValue.rounded(.down) == ($0 as! NSNumber).doubleValue }
    static let bool: Check = { guard let n = $0 as? NSNumber else { return false }; return CFGetTypeID(n) == CFBooleanGetTypeID() }
    static func nullable(_ check: @escaping Check) -> Check { { $0 is NSNull || check($0) } }
    static func array(_ check: @escaping Check, _ max: Int) -> Check { { guard let a = $0 as? [Any], a.count <= max else { return false }; return a.allSatisfy(check) } }
    static func shape(_ fields: [String: Check]) -> Check { { guard let o = $0 as? [String: Any], Set(o.keys) == Set(fields.keys) else { return false }; return fields.allSatisfy { key, check in o[key].map(check) ?? false } } }
    static func fields(_ keys: [String], _ check: @escaping Check) -> Check { shape(Dictionary(uniqueKeysWithValues: keys.map { ($0, check) })) }
    static let colorFields = ["explicit", "implicit", "group", "partition", "driver", "solver", "datablock", "boundary", "connection", "coupling", "process"]
    static let numberFields = ["minWidth", "maxWidth", "paddingHorizontal", "paddingVertical", "cornerRadius", "strokeWidth", "connectionWidth", "pointRadius", "processWidth", "arrowScale", "fontSize"]
    static let mode = one(["system", "light", "dark"])
    static let error = nullable(shape(["code": one(["invalid", "failed"]), "message": string(65536)]))
    static let preset = shape(["kind": one(["preset"]), "id": string(), "revision": integer, "name": string(), "validation": nullable(one(["blank", "duplicate", "too-long"])), "error": error])
    static let color = shape(["kind": one(["color"]), "id": string(), "revision": integer, "field": one(colorFields), "label": string(), "original": string(128), "current": string(128), "rgb": fields(["r", "g", "b"], finite), "cmyk": fields(["c", "m", "y", "k"], finite), "hsv": fields(["h", "s", "v"], finite), "fieldRevision": string(), "owned": bool])
    static let tones = shape(["chrome": fields(["950","900","800","700","600","400","300","200","100"], string(128)), "accent": fields(["600","500","400","300"], string(128)), "accentForeground": string(128)])
    static let state = shape([
        "schemaVersion": { integer($0) && ($0 as! NSNumber).intValue == 1 }, "controllerId": string(128), "revision": integer, "active": bool, "section": one(["appearance", "diagram-style", "updates"]),
        "navigation": shape(["origin": nullable(one(["/diagram"])), "returnRoute": one(["/", "/diagram"]), "busy": bool]),
        "appearance": shape(["mode": mode, "resolved": one(["light", "dark"]), "paletteId": string(), "palettes": array(shape(["id": string(), "label": string(), "modes": shape(["light": tones, "dark": tones])]), 128), "icon": shape(["capability": one(["none", "running", "installed"]), "current": nullable(one(["light", "dark"])), "busy": bool, "error": error])]),
        "style": shape(["revision": integer, "basePresetId": string(), "custom": bool, "presetsLoading": bool, "colors": fields(colorFields, string(128)), "numbers": fields(numberFields, finite), "fontFamily": string(), "boundary": shape(["groupStroke": string(128), "groupDash": string(128)]), "ranges": fields(numberFields, shape(["min": finite, "max": finite, "step": finite])), "presets": array(shape(["id": string(), "name": string(), "builtin": bool]), 10000), "preview": shape(["revision": integer, "state": one(["renderer-required"])])]),
        "updates": shape(["version": string(), "supported": bool, "state": shape(["status": one(["idle", "checking", "available", "downloading", "downloaded", "up-to-date", "unavailable", "error", "unsupported"]), "currentVersion": string(), "availableVersion": nullable(string()), "releaseName": nullable(string()), "releaseNotes": nullable(string(1000000)), "releaseDate": nullable(string()), "percent": finite, "transferred": finite, "total": finite, "bytesPerSecond": finite, "message": nullable(string(65536)), "trigger": nullable(one(["auto", "manual"])), "checkedAt": nullable(finite)]), "preferences": fields(["autoCheck", "allowPrerelease"], bool), "busy": bool, "error": error]),
        "modal": nullable { preset($0) || color($0) }, "presetDraft": nullable(preset), "operation": nullable(shape(["id": string(), "kind": one(["save-preset", "delete-preset"]), "targetId": string()])), "error": error
    ])
    static func command(_ raw: Any) -> Bool {
        guard let o = raw as? [String: Any], let kind = o["kind"] as? String else { return false }
        var f: [String: Check] = ["kind": one([kind])]
        switch kind {
        case "back", "reset-style", "begin-preset", "check-updates", "download-update", "install-update", "open-releases": break
        case "select-section": f["section"] = one(["appearance", "diagram-style", "updates"])
        case "set-appearance": f["mode"] = mode
        case "set-palette": f["paletteId"] = string()
        case "set-icon": f["icon"] = one(["light", "dark"])
        case "apply-preset", "delete-preset": f["presetId"] = string()
        case "set-number": f["field"] = one(numberFields); f["value"] = finite
        case "set-font-family": f["value"] = string()
        case "set-color": f["field"] = one(colorFields); f["value"] = string()
        case "begin-color": f["field"] = one(colorFields)
        case "commit-color", "cancel-color", "save-preset", "cancel-preset", "set-preset-name", "preview-color":
            f["draftId"] = string(); f["revision"] = integer
            if kind == "set-preset-name" { f["name"] = string() }
            if kind == "preview-color" {
                f["color"] = { raw in
                    guard let c = raw as? [String: Any], let space = c["space"] as? String else { return false }
                    let value: Check
                    switch space { case "hex": value = string(); case "rgb": value = fields(["r", "g", "b"], finite); case "cmyk": value = fields(["c", "m", "y", "k"], finite); case "hsv": value = fields(["h", "s", "v"], finite); default: return false }
                    return shape(["space": one([space]), "value": value])(raw)
                }
            }
        case "set-update-preference": f["preference"] = one(["autoCheck", "allowPrerelease"]); f["value"] = bool
        case "preview": f["subject"] = string(); f["previewRevision"] = integer; f["width"] = { integer($0) && (64...1024).contains(($0 as! NSNumber).intValue) }; f["height"] = { integer($0) && (64...768).contains(($0 as! NSNumber).intValue) }
        default: return false
        }
        return shape(f)(raw)
    }
    static func decode<T: Decodable>(_ type: T.Type, _ raw: Any) throws -> T { try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: raw)) }
    static let png: Check = { raw in
        guard let text = raw as? String, text.utf8.count <= 2_000_000, let data = Data(base64Encoded: text), data.starts(with: [137,80,78,71,13,10,26,10]), let source = CGImageSourceCreateWithData(data as CFData, nil), CGImageSourceGetCount(source) == 1, let p = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any], let w = p[kCGImagePropertyPixelWidth] as? Int, let h = p[kCGImagePropertyPixelHeight] as? Int else { return false }
        return (64...1024).contains(w) && (64...768).contains(h)
    }
    static let result = shape(["outcome": shape(["status": one(["applied", "invalid", "blocked", "unsupported", "stale", "failed"]), "error": error, "navigation": nullable(one(["committed", "unchanged", "blocked", "cancelled", "stale", "failed"]))]), "snapshot": state, "preview": nullable(shape(["subject": string(), "previewRevision": integer, "width": integer, "height": integer, "png": nullable(png)]))])
}
struct SettingsFailure: Decodable { let code: String; let message: String }
struct SettingsDraft: Decodable { let kind: String; let id: String; let revision: Double; let name: String?; let validation: String?; let error: SettingsFailure?; let field: String?; let label: String?; let original: String?; let current: String?; let rgb: [String: Double]?; let cmyk: [String: Double]?; let hsv: [String: Double]?; let fieldRevision: String?; let owned: Bool? }
struct SettingsTones: Decodable { let chrome: [String: String]; let accent: [String: String]; let accentForeground: String }
struct SettingsPaletteRow: Decodable { let id: String; let label: String; let modes: [String: SettingsTones] }
struct SettingsAppearance: Decodable {
    struct Icon: Decodable { let capability: String; let current: String?; let busy: Bool; let error: SettingsFailure? }
    let mode: String; let resolved: String; let paletteId: String; let palettes: [SettingsPaletteRow]; let icon: Icon
}
struct SettingsStyle: Decodable {
    struct Range: Decodable { let min: Double; let max: Double; let step: Double }
    struct Preset: Decodable { let id: String; let name: String; let builtin: Bool }
    struct Preview: Decodable { let revision: Double; let state: String }
    let revision: Double; let basePresetId: String; let custom: Bool; let presetsLoading: Bool; let colors: [String: String]; let numbers: [String: Double]; let fontFamily: String; let boundary: [String: String]; let ranges: [String: Range]; let presets: [Preset]; let preview: Preview
}
struct SettingsUpdates: Decodable {
    struct State: Decodable { let status: String; let currentVersion: String; let availableVersion: String?; let releaseName: String?; let releaseNotes: String?; let releaseDate: String?; let percent: Double; let transferred: Double; let total: Double; let bytesPerSecond: Double; let message: String?; let trigger: String?; let checkedAt: Double? }
    let version: String; let supported: Bool; let state: State; let preferences: [String: Bool]; let busy: Bool; let error: SettingsFailure?
}
struct SettingsState: Decodable {
    struct Navigation: Decodable { let origin: String?; let returnRoute: String; let busy: Bool }
    struct Operation: Decodable { let id: String; let kind: String; let targetId: String }
    let schemaVersion: Int; let controllerId: String; let revision: Double; let active: Bool; let section: String; let navigation: Navigation; let appearance: SettingsAppearance; let style: SettingsStyle; let updates: SettingsUpdates; let modal: SettingsDraft?; let presetDraft: SettingsDraft?; let operation: Operation?; let error: SettingsFailure?
}
struct SettingsMutation {
    let ownerId: String; let revision: Double; let state: SettingsState
    init(_ raw: [String: Any]) throws {
        guard SettingsWire.shape(["ownerId": SettingsWire.uuid, "revision": SettingsWire.integer, "state": SettingsWire.state])(raw), (raw["revision"] as! NSNumber).doubleValue > 0 else { throw SettingsTransportError.invalid }
        ownerId = raw["ownerId"] as! String; revision = (raw["revision"] as! NSNumber).doubleValue; state = try SettingsWire.decode(SettingsState.self, raw["state"]!)
    }
}
struct SettingsPreview: Decodable { let subject: String; let previewRevision: Double; let width: Double; let height: Double; let png: String? }
struct SettingsResult: Decodable {
    struct Outcome: Decodable { let status: String; let error: SettingsFailure?; let navigation: String? }
    let outcome: Outcome; let snapshot: SettingsState; let preview: SettingsPreview?
}
enum SettingsTransportError: String, Error { case invalid = "INVALID_ARGUMENT", owner = "STALE_OWNER", revision = "STALE_REVISION" }

/// Scene/renderer ownership and pending request identities only. TS owns every feature rule.
final class PreludeSettingsModel {
    private(set) var ownerId: String?; private(set) var revision: Double = 0; private(set) var state: SettingsState?
    private var retired = Set<String>(), pending: [String: [String: Any]] = [:]
    func apply(_ m: SettingsMutation, activation: Bool) throws {
        if activation { guard m.revision == 1, ownerId != m.ownerId, !retired.contains(m.ownerId) else { throw SettingsTransportError.owner }; invalidate(); ownerId = m.ownerId }
        else { guard ownerId == m.ownerId else { throw SettingsTransportError.owner }; guard m.revision > revision, m.state.controllerId == state?.controllerId, m.state.revision >= (state?.revision ?? 0) else { throw SettingsTransportError.revision } }
        revision = m.revision; state = m.state
    }
    var acknowledgement: [String: Any]? { ownerId.map { ["ownerId": $0, "revision": revision, "active": false] } }
    func invalidate() { if let ownerId { retired.insert(ownerId) }; ownerId = nil; revision = 0; state = nil; pending.removeAll() }
    func deactivate(_ owner: String) -> Bool { guard ownerId == owner else { return false }; invalidate(); return true }
    func request(_ command: [String: Any]) -> [String: Any]? {
        guard let ownerId, let state, state.active, pending.count < 128, SettingsWire.command(command) else { return nil }
        let requestId = UUID().uuidString.lowercased(); pending[requestId] = command
        return ["ownerId": ownerId, "controllerId": state.controllerId, "stateRevision": state.revision, "requestId": requestId, "command": command]
    }
    func complete(_ raw: [String: Any]) throws -> (String, SettingsResult)? {
        guard SettingsWire.shape(["ownerId": SettingsWire.uuid, "requestId": SettingsWire.uuid, "result": SettingsWire.result])(raw) else { throw SettingsTransportError.invalid }
        guard raw["ownerId"] as? String == ownerId, let id = raw["requestId"] as? String, let command = pending.removeValue(forKey: id) else { return nil }
        let result = try SettingsWire.decode(SettingsResult.self, raw["result"]!)
        guard result.snapshot.controllerId == state?.controllerId else { throw SettingsTransportError.owner }
        if let p = result.preview {
            guard command["kind"] as? String == "preview", p.subject == command["subject"] as? String, p.previewRevision == (command["previewRevision"] as? NSNumber)?.doubleValue, p.width == (command["width"] as? NSNumber)?.doubleValue, p.height == (command["height"] as? NSNumber)?.doubleValue else { throw SettingsTransportError.invalid }
            if p.previewRevision != state?.style.preview.revision { return (id, SettingsResult(outcome: result.outcome, snapshot: result.snapshot, preview: nil)) }
            if let png = p.png, let data = Data(base64Encoded: png), let source = CGImageSourceCreateWithData(data as CFData, nil), let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] {
                guard (props[kCGImagePropertyPixelWidth] as? Double) == p.width, (props[kCGImagePropertyPixelHeight] as? Double) == p.height else { throw SettingsTransportError.invalid }
            }
        }
        return (id, result)
    }
}
