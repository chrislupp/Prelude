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
import UIKit

enum TypesWire {
    typealias Check = EditorFormsWire.Check
    static let shape = EditorFormsWire.shape, string = EditorFormsWire.string, integer = EditorFormsWire.number, bool = EditorFormsWire.bool
    static let one = EditorFormsWire.one, nullable = EditorFormsWire.nullable
    static func array(_ check: @escaping Check) -> Check { { raw in guard let items = raw as? [Any], items.count <= 10000 else { return false }; return items.allSatisfy(check) } }
    static let kinds = ["explicit", "implicit", "solver", "driver", "datablock"]
    static let fields: [String: Check] = ["name": string, "type": one(kinds), "inputs": array(string), "outputs": array(string)]
    static let values = shape(fields)
    static func state(_ raw: Any) -> Bool {
        let checks: [String: Check] = ["surfaceId": string, "revision": integer, "document": nullable(EditorWire.document), "appearance": one(["light", "dark", "system"]), "templates": array(shape(fields.merging(["id": string, "instances": integer, "saved": bool]) { _, n in n })), "detailId": nullable(string), "form": nullable(shape(["id": nullable(string), "values": values, "errors": array(string)])), "deletion": nullable(shape(["id": string, "name": string, "instanceCount": integer])), "busy": bool, "error": nullable(string)]
        return shape(checks)(raw) && ((try? JSONSerialization.data(withJSONObject: raw).count).map { $0 <= 4_000_000 } ?? false)
    }
    static func action(_ raw: Any) -> Bool {
        guard let raw = raw as? [String: Any], let k = raw["kind"] as? String else { return false }
        var fields: [String: Check] = ["kind": one([k])]
        switch k {
        case "back", "add", "cancel", "commit", "confirmDelete": break
        case "detail", "edit", "delete", "save": fields["id"] = string
        case "setValues": fields["values"] = values
        default: return false
        }
        return shape(fields)(raw)
    }
    static let command = shape(["surfaceId": string, "revision": integer, "document": EditorWire.document, "action": action])
    static let result = shape(["status": one(["applied", "unchanged", "blocked", "stale", "cancelled", "failed", "invalid"]), "error": nullable(string), "state": state])
}
struct TypesValues: Decodable {
    var name: String; var type: String; var inputs: [String]; var outputs: [String]
    var wire: [String: Any] { ["name": name, "type": type, "inputs": inputs, "outputs": outputs] }
}
struct TypesItem: Decodable { let id: String; let name: String; let type: String; let inputs: [String]; let outputs: [String]; let instances: Int; let saved: Bool }
struct TypesForm: Decodable { let id: String?; let values: TypesValues; let errors: [String] }
struct TypesDeletion: Decodable { let id: String; let name: String; let instanceCount: Int }
struct TypesDocument: Decodable { let documentId: String; let revision: Double; var wire: [String: Any] { ["documentId": documentId, "revision": revision] } }
struct TypesState: Decodable {
    let surfaceId: String; let revision: Double; let document: TypesDocument?; let appearance: String; let templates: [TypesItem]; let detailId: String?; let form: TypesForm?; let deletion: TypesDeletion?; let busy: Bool; let error: String?
    func sameSession(_ other: TypesState) -> Bool { surfaceId == other.surfaceId && document?.documentId == other.document?.documentId }
}
struct TypesMutation {
    let ownerId: String; let revision: Double; let state: TypesState
    init(_ raw: [String: Any]) throws {
        guard TypesWire.shape(["ownerId": EditorFormsWire.uuid, "revision": TypesWire.integer, "state": TypesWire.state])(raw), let n = raw["revision"] as? NSNumber, n.doubleValue > 0 else { throw EditorFormsError.invalid }
        ownerId = raw["ownerId"] as! String; revision = n.doubleValue; state = try EditorFormsWire.decode(TypesState.self, raw["state"]!)
    }
}
struct TypesResult: Decodable { let status: String; let error: String?; let state: TypesState }
final class PreludeTypesModel {
    private(set) var ownerId: String?; private(set) var revision: Double = 0; private(set) var state: TypesState?
    private var retired = Set<String>(); private var pending = Set<String>()
    func apply(_ m: TypesMutation, activation: Bool) throws {
        if activation {
            guard m.revision == 1 else { throw EditorFormsError.revision }
            guard m.state.document != nil, ownerId != m.ownerId, !retired.contains(m.ownerId) else { throw EditorFormsError.owner }
            invalidate(); ownerId = m.ownerId
        } else {
            guard ownerId == m.ownerId, let state, state.sameSession(m.state) else { throw EditorFormsError.owner }
            guard m.revision > revision, m.state.revision >= state.revision else { throw EditorFormsError.revision }
        }
        revision = m.revision; state = m.state
    }
    func invalidate() { if let ownerId { retired.insert(ownerId) }; ownerId = nil; revision = 0; state = nil; pending.removeAll() }
    func deactivate(_ owner: String) -> Bool { guard owner == ownerId else { return false }; invalidate(); return true }
    func request(_ command: [String: Any]) -> [String: Any]? {
        guard let ownerId, let state, pending.count < 1024, TypesWire.command(command), command["surfaceId"] as? String == state.surfaceId,
              (command["revision"] as? NSNumber)?.doubleValue == state.revision, NSDictionary(dictionary: command["document"] as? [String: Any] ?? [:]).isEqual(to: state.document?.wire ?? [:]) else { return nil }
        let id = UUID().uuidString.lowercased(); pending.insert(id)
        return ["ownerId": ownerId, "requestId": id, "command": command]
    }
    func complete(_ raw: [String: Any]) throws -> (String, TypesResult)? {
        guard TypesWire.shape(["ownerId": EditorFormsWire.uuid, "requestId": EditorFormsWire.uuid, "result": TypesWire.result])(raw) else { throw EditorFormsError.invalid }
        guard raw["ownerId"] as? String == ownerId else { throw EditorFormsError.owner }
        let id = raw["requestId"] as! String
        guard pending.remove(id) != nil else { return nil }
        let result = try EditorFormsWire.decode(TypesResult.self, raw["result"]!)
        guard let state, state.sameSession(result.state) else { return nil }
        if result.state.revision >= state.revision { self.state = result.state }
        return (id, result)
    }
    var acknowledgement: [String: Any]? { guard let ownerId, let state else { return nil }; return ["ownerId": ownerId, "revision": revision, "surfaceId": state.surfaceId, "active": true, "insets": ["top": 0, "right": 0, "bottom": 0, "left": 0]] }
}
