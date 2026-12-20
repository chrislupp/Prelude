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

enum EditorFormsWire {
    typealias Check = (Any) -> Bool
    static func string(_ v: Any) -> Bool { (v as? String).map { $0.utf16.count <= 10000 } ?? false }
    static func one(_ values: [String]) -> Check { { ($0 as? String).map(values.contains) ?? false } }
    static let uuid: Check = { ($0 as? String).map { $0.utf16.count == 36 && $0.range(of: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\z", options: [.regularExpression, .caseInsensitive]) != nil } ?? false }
    static let number: Check = { guard let n = $0 as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return false }; let d = n.doubleValue; return d.isFinite && d >= 0 && d <= 9_007_199_254_740_991 && d.rounded(.down) == d }
    static let bool: Check = { guard let n = $0 as? NSNumber else { return false }; return CFGetTypeID(n) == CFBooleanGetTypeID() }
    static func nullable(_ check: @escaping Check) -> Check { { $0 is NSNull || check($0) } }
    static func array(_ check: @escaping Check) -> Check { { guard let a = $0 as? [Any], a.count <= 10000 else { return false }; return a.allSatisfy(check) } }
    static func shape(_ fields: [String: Check]) -> Check { { guard let o = $0 as? [String: Any], Set(o.keys) == Set(fields.keys) else { return false }; return fields.allSatisfy { k, c in o[k].map(c) ?? false } } }
    static func errors(_ keys: [String]) -> Check { { guard let o = $0 as? [String: Any], Set(o.keys).isSubset(of: Set(keys)) else { return false }; return o.values.allSatisfy(string) } }
    static let version = nullable(shape(["documentId": string, "revision": number]))
    static let item = shape(["id": string, "name": string])
    static let kinds = ["explicit", "implicit", "solver", "driver", "datablock", "group", "partition"]
    static let meta: [String: Check] = ["schemaVersion": { number($0) && ($0 as? NSNumber)?.intValue == 1 }, "draftId": string, "draftRevision": number, "document": version, "open": bool, "stale": bool]
    static let element = shape(meta.merging([
        "mode": one(["add", "edit"]), "elementId": nullable(string), "values": shape(["name": string, "id": string, "type": string, "inputs": array(string), "outputs": array(string), "parentId": nullable(string)]),
        "idManuallyEdited": bool, "inputText": string, "outputText": string, "memberToAdd": string, "linkedType": nullable(item), "legalKinds": array(one(kinds)), "parents": array(item), "members": array(item), "addableMembers": array(item), "supportsIO": bool, "isContainer": bool, "fieldErrors": errors(["name", "id", "type", "parentId", "document"]), "canCommit": bool
    ]) { _, n in n })
    static let port = shape(["name": string, "undeclared": bool, "wireCount": number, "armed": bool])
    static let endpoint = shape(["id": string, "name": string, "type": string])
    static let connection = shape(meta.merging([
        "source": nullable(endpoint), "target": nullable(endpoint), "driverSide": nullable(one(["out", "in"])), "outputs": array(port), "inputs": array(port), "connections": array(shape(["outputName": string, "inputName": string])), "selected": nullable(shape(["side": one(["out", "in"]), "name": string])), "fieldErrors": errors(["document", "target", "port"])
    ]) { _, n in n })
    static let process = shape(meta.merging([
        "processId": nullable(string), "steps": array(string), "arrow": bool, "choices": array(item), "rows": array(shape(["id": string, "issue": nullable(one(["empty", "missing", "container", "adjacent-repeat"])), "container": nullable(shape(["id": string, "name": string, "type": string, "memberCount": number]))])), "fieldErrors": errors(["steps", "document"]), "canCommit": bool
    ]) { _, n in n })
    static func state(_ raw: Any) -> Bool {
        guard let o = raw as? [String: Any], let form = o["form"] as? String, let check = ["element": element, "connection": connection, "process": process][form], shape(["appearance": one(["light", "dark", "system"]), "form": one([form]), "draft": check])(raw),
              let data = try? JSONSerialization.data(withJSONObject: raw, options: [.withoutEscapingSlashes]), data.count <= 4_000_000 else { return false }
        if form == "process", let draft = o["draft"] as? [String: Any] { return (draft["steps"] as? [Any])?.count == (draft["rows"] as? [Any])?.count }
        return true
    }
    static func command(_ raw: Any, form: String) -> Bool {
        guard let o = raw as? [String: Any], let k = o["kind"] as? String else { return false }
        var fields: [String: Check] = ["kind": one([k])]
        if k == "cancel" { return shape(fields)(raw) }
        switch (form, k) {
        case ("element", "commit"), ("element", "unlink"), ("process", "commit"), ("process", "delete"), ("process", "addStep"), ("connection", "escape"): break
        case ("element", "setName"), ("element", "setId"), ("element", "setInputText"), ("element", "setOutputText"), ("element", "setMemberToAdd"): fields["value"] = string
        case ("element", "setKind"): fields["value"] = one(kinds)
        case ("element", "setParent"): fields["parentId"] = nullable(string)
        case ("element", "addPort"), ("element", "removePort"): fields["side"] = one(["input", "output"]); fields["name"] = string
        case ("element", "moveMember"): fields["memberId"] = string; fields["intoContainer"] = bool
        case ("connection", "selectPort"): fields["side"] = one(["out", "in"]); fields["name"] = string
        case ("connection", "removePair"): fields["outputName"] = string; fields["inputName"] = string
        case ("process", "setArrow"): fields["value"] = bool
        case ("process", "setStep"): fields["occurrence"] = number; fields["elementId"] = string
        case ("process", "removeStep"), ("process", "expandStep"): fields["occurrence"] = number
        case ("process", "moveStep"): fields["occurrence"] = number; fields["to"] = number
        default: return false
        }
        return shape(fields)(raw)
    }
    static func requestCommand(_ raw: Any) -> Bool {
        guard let o = raw as? [String: Any], let form = o["form"] as? String, ["element", "connection", "process"].contains(form) else { return false }
        return shape(["form": one([form]), "intent": shape(["draftId": string, "draftRevision": number, "document": version, "command": { command($0, form: form) }])])(raw)
    }
    static let result = shape(["status": one(["applied", "unchanged", "cancelled", "invalid", "stale", "failed"]), "state": state, "error": nullable(string)])
    static func decode<T: Decodable>(_ type: T.Type, _ raw: Any) throws -> T { try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: raw)) }
}
struct EditorFormsVersion: Codable, Equatable { let documentId: String; let revision: Double
    var wire: [String: Any] { ["documentId": documentId, "revision": revision] }
}
struct EditorFormsItem: Decodable { let id: String; let name: String }
struct EditorFormsValues: Decodable { let name: String; let id: String; let type: String; let inputs: [String]; let outputs: [String]; let parentId: String? }
struct EditorFormsEndpoint: Decodable { let id: String; let name: String; let type: String }
struct EditorFormsPort: Decodable { let name: String; let undeclared: Bool; let wireCount: Int; let armed: Bool }
struct EditorFormsPair: Decodable { let outputName: String; let inputName: String }
struct EditorFormsSelected: Decodable { let side: String; let name: String }
struct EditorFormsContainer: Decodable { let id: String; let name: String; let type: String; let memberCount: Int }
struct EditorFormsRow: Decodable { let id: String; let issue: String?; let container: EditorFormsContainer? }
struct EditorFormsDraft: Decodable {
    let schemaVersion: Int; let draftId: String; let draftRevision: Double; let document: EditorFormsVersion?; let open: Bool; let stale: Bool; let fieldErrors: [String: String]
    let mode: String?; let elementId: String?; let values: EditorFormsValues?; let idManuallyEdited: Bool?; let inputText: String?; let outputText: String?; let memberToAdd: String?; let linkedType: EditorFormsItem?; let legalKinds: [String]?; let parents: [EditorFormsItem]?; let members: [EditorFormsItem]?; let addableMembers: [EditorFormsItem]?; let supportsIO: Bool?; let isContainer: Bool?; let canCommit: Bool?
    let source: EditorFormsEndpoint?; let target: EditorFormsEndpoint?; let driverSide: String?; let outputs: [EditorFormsPort]?; let inputs: [EditorFormsPort]?; let connections: [EditorFormsPair]?; let selected: EditorFormsSelected?
    let processId: String?; let steps: [String]?; let arrow: Bool?; let choices: [EditorFormsItem]?; let rows: [EditorFormsRow]?
    var envelope: [String: Any] { ["draftId": draftId, "draftRevision": draftRevision, "document": document?.wire as Any? ?? NSNull()] }
}
struct EditorFormsState: Decodable { let appearance: String; let form: String; let draft: EditorFormsDraft
    func sameSession(_ other: EditorFormsState) -> Bool { form == other.form && draft.draftId == other.draft.draftId && draft.document?.documentId == other.draft.document?.documentId }
}
struct EditorFormsMutation {
    let ownerId: String; let revision: Double; let state: EditorFormsState
    init(_ raw: [String: Any]) throws {
        guard EditorFormsWire.shape(["ownerId": EditorFormsWire.uuid, "revision": EditorFormsWire.number, "state": EditorFormsWire.state])(raw), let n = raw["revision"] as? NSNumber, n.doubleValue > 0 else { throw EditorFormsError.invalid }
        ownerId = raw["ownerId"] as! String; revision = n.doubleValue; state = try EditorFormsWire.decode(EditorFormsState.self, raw["state"]!)
    }
}
struct EditorFormsResult: Decodable { let status: String; let state: EditorFormsState; let error: String? }
enum EditorFormsError: String, Error { case invalid = "INVALID_ARGUMENT", owner = "STALE_OWNER", revision = "STALE_REVISION" }
final class PreludeEditorFormsModel {
    private(set) var ownerId: String?; private(set) var revision: Double = 0; private(set) var state: EditorFormsState?
    private var retired = Set<String>(); private var pending = Set<String>()
    func apply(_ m: EditorFormsMutation, activation: Bool) throws {
        if activation {
            guard m.revision == 1 else { throw EditorFormsError.revision }
            guard m.state.draft.open, ownerId != m.ownerId, !retired.contains(m.ownerId) else { throw EditorFormsError.owner }
            invalidate(); ownerId = m.ownerId
        } else {
            guard ownerId == m.ownerId, let state, state.sameSession(m.state) else { throw EditorFormsError.owner }
            guard m.revision > revision, m.state.draft.draftRevision >= state.draft.draftRevision else { throw EditorFormsError.revision }
        }
        revision = m.revision; state = m.state
    }
    func invalidate() { if let ownerId { retired.insert(ownerId) }; ownerId = nil; revision = 0; state = nil; pending.removeAll() }
    func deactivate(_ owner: String) -> Bool { guard owner == ownerId else { return false }; invalidate(); return true }
    func request(_ command: [String: Any]) -> [String: Any]? {
        guard let ownerId, let state, state.draft.open, pending.count < 1024, EditorFormsWire.requestCommand(command), command["form"] as? String == state.form,
              let intent = command["intent"] as? [String: Any], intent["draftId"] as? String == state.draft.draftId, (intent["draftRevision"] as? NSNumber)?.doubleValue == state.draft.draftRevision,
              NSDictionary(dictionary: intent["document"] as? [String: Any] ?? [:]).isEqual(to: state.draft.document?.wire ?? [:]) else { return nil }
        let id = UUID().uuidString.lowercased(); pending.insert(id)
        return ["ownerId": ownerId, "requestId": id, "command": command]
    }
    func complete(_ raw: [String: Any]) throws -> (String, EditorFormsResult)? {
        guard EditorFormsWire.shape(["ownerId": EditorFormsWire.uuid, "requestId": EditorFormsWire.uuid, "result": EditorFormsWire.result])(raw) else { throw EditorFormsError.invalid }
        guard raw["ownerId"] as? String == ownerId else { throw EditorFormsError.owner }
        let id = raw["requestId"] as! String
        guard pending.remove(id) != nil else { return nil }
        let result = try EditorFormsWire.decode(EditorFormsResult.self, raw["result"]!)
        guard let state, state.sameSession(result.state) else { return nil }
        if result.state.draft.draftRevision >= state.draft.draftRevision { self.state = result.state }
        return (id, result)
    }
    var acknowledgement: [String: Any]? { guard let ownerId, let state else { return nil }; return ["ownerId": ownerId, "revision": revision, "draftId": state.draft.draftId, "active": true, "sheet": 0] }
}
