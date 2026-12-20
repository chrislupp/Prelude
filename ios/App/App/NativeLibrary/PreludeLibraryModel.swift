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

/// Exact feature DTO validation precedes decoding. No arbitrary UI, script, URL or path fields.
enum LibraryWire {
    typealias Check = (Any) -> Bool
    static let kinds = ["explicit", "implicit", "solver", "driver", "datablock"]
    static let statuses = ["applied", "blocked", "stale", "invalid", "cancelled", "decision", "written", "written-refresh-failed", "persistence-failed", "unsupported", "catalog-error", "committed", "unchanged", "failed", "preview"]
    static func string(_ max: Int) -> Check { { ($0 as? String).map { $0.utf16.count <= max } ?? false } }
    static func one(_ values: [String]) -> Check { { ($0 as? String).map(values.contains) ?? false } }
    static func regex(_ pattern: String) -> Check { { ($0 as? String).map { $0.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil } ?? false } }
    static let uuid: Check = { string(36)($0) && (($0 as? String)?.utf16.count == 36) && regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\z")($0) }
    static let id = regex("^[a-zA-Z0-9-]{1,80}\\z")
    static let number: Check = {
        guard let n = $0 as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return false }
        let d = n.doubleValue
        return d.isFinite && d >= 0 && d <= 9_007_199_254_740_991 && d.rounded(.down) == d
    }
    static let bool: Check = { guard let n = $0 as? NSNumber else { return false }; return CFGetTypeID(n) == CFBooleanGetTypeID() }
    static func nullable(_ check: @escaping Check) -> Check { { $0 is NSNull || check($0) } }
    static func array(_ check: @escaping Check, _ max: Int) -> Check { { raw in guard let items = raw as? [Any], items.count <= max else { return false }; return items.allSatisfy(check) } }
    static func shape(_ fields: [String: Check]) -> Check { { raw in
        guard let obj = raw as? [String: Any], Set(obj.keys) == Set(fields.keys) else { return false }
        return fields.allSatisfy { key, check in obj[key].map(check) ?? false }
    } }
    static let section = one(["types", "groups"])
    static let typeValues = shape(["name": string(4096), "type": one(kinds), "inputs": array(string(4096), 512), "outputs": array(string(4096), 512)])
    static let groupValues = shape(["name": string(4096), "description": string(65536)])
    static func draft(_ values: @escaping Check) -> Check { shape(["id": id, "revision": number, "values": values, "dirty": bool, "errors": array(string(65536), 1024), "editable": bool, "canSave": bool, "canDelete": bool, "canDuplicate": bool]) }
    static let groupRow = shape(["rowId": uuid, "name": string(4096), "description": string(65536), "elementCount": number, "connectionCount": number, "previewKey": uuid])
    static let state = shape([
        "appearance": one(["light", "dark", "system"]), "revision": number, "intentRevision": number, "section": section, "writable": bool, "busy": bool,
        "typeFilter": one(["all"] + kinds), "typeSearch": string(4096), "groupSearch": string(4096), "typeStatus": one(["idle", "loading", "ready", "error"]), "groupStatus": one(["idle", "loading", "ready", "error"]),
        "messages": array(string(65536), 1024), "types": array(shape(["rowId": uuid, "source": one(["saved", "builtin"]), "name": string(4096), "type": one(kinds), "inputCount": number, "outputCount": number]), 10000), "groups": array(groupRow, 10000),
        "selectedType": nullable(uuid), "selectedGroup": nullable(groupRow), "typeDraft": nullable(draft(typeValues)), "groupDraft": nullable(draft(groupValues)),
        "members": array(shape(["name": string(4096), "type": string(4096), "depth": number]), 10000),
        "decision": nullable(shape(["id": id, "kind": one(["discard", "delete"]), "name": string(4096), "section": section]))
    ])
    static func command(_ raw: Any) -> Bool {
        guard let obj = raw as? [String: Any], let kind = obj["kind"] as? String else { return false }
        var fields: [String: Check] = ["kind": one([kind])]
        switch kind {
        case "back": break
        case "section": fields.merge(["section": section, "expectedRevision": number]) { _, new in new }
        case "selectType", "selectGroup": fields.merge(["rowId": uuid, "expectedRevision": number]) { _, new in new }
        case "newType", "closeType", "closeGroup": fields["expectedRevision"] = number
        case "editType", "editGroup": fields.merge(["draftId": id, "expectedRevision": number, "values": kind == "editType" ? typeValues : groupValues]) { _, new in new }
        case "save", "revert", "delete", "duplicate": fields.merge(["section": section, "draftId": id, "expectedRevision": number]) { _, new in new }
        case "filterTypes": fields.merge(["filter": one(["all"] + kinds), "search": string(4096)]) { _, new in new }
        case "searchGroups": fields["search"] = string(4096)
        case "resolveDecision": fields.merge(["decisionId": id, "approve": bool]) { _, new in new }
        case "preview": fields.merge(["rowId": uuid, "key": uuid]) { _, new in new }
        default: return false
        }
        return shape(fields)(raw)
    }
    static let png: Check = { raw in
        guard let text = raw as? String, text.utf8.count <= 2_000_000,
              let data = Data(base64Encoded: text), data.starts(with: [137, 80, 78, 71, 13, 10, 26, 10]),
              let source = CGImageSourceCreateWithData(data as CFData, nil), CGImageSourceGetCount(source) == 1,
              let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = props[kCGImagePropertyPixelWidth] as? Int, let height = props[kCGImagePropertyPixelHeight] as? Int,
              (1...640).contains(width), (1...480).contains(height) else { return false }
        return true
    }
    static let result = shape(["status": one(statuses), "error": nullable(string(65536)), "preview": nullable(shape(["rowId": uuid, "key": uuid, "png": nullable(png)]))])
    static func decode<T: Decodable>(_ type: T.Type, _ raw: Any) throws -> T { try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: raw)) }
}
struct LibraryTypeValues: Codable, Equatable { var name: String; var type: String; var inputs: [String]; var outputs: [String]
    var wire: [String: Any] { ["name": name, "type": type, "inputs": inputs, "outputs": outputs] }
}
struct LibraryGroupValues: Codable, Equatable { var name: String; var description: String
    var wire: [String: Any] { ["name": name, "description": description] }
}
struct LibraryDraft<Values: Decodable>: Decodable { let id: String; let revision: Double; let values: Values; let dirty: Bool; let errors: [String]; let editable: Bool; let canSave: Bool; let canDelete: Bool; let canDuplicate: Bool }
struct LibraryTypeRow: Decodable { let rowId: String; let source: String; let name: String; let type: String; let inputCount: Double; let outputCount: Double }
struct LibraryGroupRow: Decodable { let rowId: String; let name: String; let description: String; let elementCount: Double; let connectionCount: Double; let previewKey: String }
struct LibraryMember: Decodable { let name: String; let type: String; let depth: Double }
struct LibraryQuestion: Decodable { let id: String; let kind: String; let name: String; let section: String }
struct LibraryState: Decodable {
    let appearance: String; let revision: Double; let intentRevision: Double; let section: String; let writable: Bool; let busy: Bool
    let typeFilter: String; let typeSearch: String; let groupSearch: String; let typeStatus: String; let groupStatus: String
    let messages: [String]; let types: [LibraryTypeRow]; let groups: [LibraryGroupRow]; let selectedType: String?; let selectedGroup: LibraryGroupRow?
    let typeDraft: LibraryDraft<LibraryTypeValues>?; let groupDraft: LibraryDraft<LibraryGroupValues>?; let members: [LibraryMember]; let decision: LibraryQuestion?
}
struct LibraryMutation {
    let ownerId: String; let revision: Double; let state: LibraryState
    init(_ raw: [String: Any]) throws {
        guard LibraryWire.shape(["ownerId": LibraryWire.uuid, "revision": LibraryWire.number, "state": LibraryWire.state])(raw), let revision = raw["revision"] as? NSNumber, revision.doubleValue > 0 else { throw LibraryError.invalid }
        ownerId = raw["ownerId"] as! String; self.revision = revision.doubleValue
        state = try LibraryWire.decode(LibraryState.self, raw["state"]!)
        guard Set(state.types.map(\.rowId)).count == state.types.count, Set(state.groups.map(\.rowId)).count == state.groups.count else { throw LibraryError.invalid }
    }
}
struct LibraryPreviewResult: Decodable { let rowId: String; let key: String; let png: String? }
struct LibraryResult: Decodable { let status: String; let error: String?; let preview: LibraryPreviewResult? }
enum LibraryError: String, Error { case invalid = "INVALID_ARGUMENT", owner = "STALE_OWNER", revision = "STALE_REVISION" }

/// Controller/scene-scoped ownership, never shared across windows. No domain mutation.
final class PreludeLibraryModel {
    private(set) var ownerId: String?
    private(set) var revision: Double = 0
    private(set) var state: LibraryState?
    private var retired = Set<String>()
    private var pending: [String: [String: Any]] = [:]
    func apply(_ mutation: LibraryMutation, activation: Bool) throws {
        if activation {
            guard mutation.revision == 1 else { throw LibraryError.revision }
            guard ownerId != mutation.ownerId, !retired.contains(mutation.ownerId) else { throw LibraryError.owner }
            invalidate()
            ownerId = mutation.ownerId
        } else {
            guard ownerId == mutation.ownerId else { throw LibraryError.owner }
            guard mutation.revision > revision, mutation.state.revision >= (state?.revision ?? 0) else { throw LibraryError.revision }
        }
        revision = mutation.revision; state = mutation.state
    }
    func invalidate() {
        if let ownerId { retired.insert(ownerId) }
        ownerId = nil; revision = 0; state = nil; pending.removeAll()
    }
    func deactivate(_ owner: String) -> Bool { guard ownerId == owner else { return false }; invalidate(); return true }
    private func current(_ command: [String: Any]) -> Bool {
        guard let state, let kind = command["kind"] as? String else { return false }
        let expected = (command["expectedRevision"] as? NSNumber)?.doubleValue
        switch kind {
        case "resolveDecision": return state.decision?.id == command["decisionId"] as? String
        case "preview":
            let row = state.groups.first { $0.rowId == command["rowId"] as? String } ?? (state.selectedGroup?.rowId == command["rowId"] as? String ? state.selectedGroup : nil)
            return row?.previewKey == command["key"] as? String
        case "filterTypes", "searchGroups": return true
        case "back": return !state.busy
        case "section", "newType", "closeType", "closeGroup", "selectType", "selectGroup":
            guard !state.busy, expected == state.intentRevision else { return false }
            if kind == "newType" { return state.writable }
            if kind == "selectType" { return state.types.contains { $0.rowId == command["rowId"] as? String } }
            if kind == "selectGroup" { return state.groups.contains { $0.rowId == command["rowId"] as? String } }
            return true
        default:
            let type = kind == "editType" || command["section"] as? String == "types"
            guard state.section == (type ? "types" : "groups") else { return false }
            let id = type ? state.typeDraft?.id : state.groupDraft?.id
            let revision = type ? state.typeDraft?.revision : state.groupDraft?.revision
            guard id == command["draftId"] as? String, revision == expected else { return false }
            if kind == "editType" || kind == "editGroup" { return type ? state.typeDraft?.editable == true : state.groupDraft?.editable == true }
            guard !state.busy else { return false }
            switch kind {
            case "save": return type ? state.typeDraft?.canSave == true : state.groupDraft?.canSave == true
            case "delete": return type ? state.typeDraft?.canDelete == true : state.groupDraft?.canDelete == true
            case "duplicate": return type && state.typeDraft?.canDuplicate == true
            case "revert": return type ? state.typeDraft?.dirty == true : state.groupDraft?.dirty == true
            default: return false
            }
        }
    }
    func request(_ command: [String: Any]) -> [String: Any]? {
        guard let ownerId, LibraryWire.command(command), current(command), pending.count < 1024 else { return nil }
        let id = UUID().uuidString.lowercased(); pending[id] = command
        return ["ownerId": ownerId, "requestId": id, "command": command]
    }
    func complete(_ raw: [String: Any]) throws -> (String, LibraryResult)? {
        guard LibraryWire.shape(["ownerId": LibraryWire.uuid, "requestId": LibraryWire.uuid, "result": LibraryWire.result])(raw) else { throw LibraryError.invalid }
        guard raw["ownerId"] as? String == ownerId else { throw LibraryError.owner }
        let id = raw["requestId"] as! String
        guard let command = pending.removeValue(forKey: id) else { return nil }
        let result = try LibraryWire.decode(LibraryResult.self, raw["result"]!)
        if let preview = result.preview {
            guard command["kind"] as? String == "preview", command["rowId"] as? String == preview.rowId, command["key"] as? String == preview.key,
                  let group = state?.groups.first(where: { $0.rowId == preview.rowId }) ?? (state?.selectedGroup?.rowId == preview.rowId ? state?.selectedGroup : nil), group.previewKey == preview.key else { return nil }
        }
        return (id, result)
    }
    var acknowledgement: [String: Any]? { ownerId.map { ["ownerId": $0, "revision": revision, "active": true] } }
}
