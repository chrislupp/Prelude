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

enum HomeShelfWire {
    static let shape = EditorFormsWire.shape, string = EditorFormsWire.string, integer = EditorFormsWire.number, bool = EditorFormsWire.bool
    static let one = EditorFormsWire.one, nullable = EditorFormsWire.nullable
    static func array(_ check: @escaping EditorFormsWire.Check) -> EditorFormsWire.Check { { raw in guard let a = raw as? [Any], a.count <= 1000 else { return false }; return a.allSatisfy(check) } }
    static let row = shape(["id": string, "name": string, "detail": string, "status": one(["loading", "ready", "empty", "missing"]), "preview": nullable(LibraryWire.png)])
    static func state(_ raw: Any) -> Bool {
        shape(["surfaceId": string, "revision": integer, "appearance": one(["light", "dark", "system"]), "crash": nullable(shape(["message": string, "canSave": bool, "saved": nullable(string), "saveError": nullable(string)])), "recent": array(row), "recovery": array(row), "loading": bool, "busy": bool, "error": nullable(shape(["title": string, "message": string, "detail": string]))])(raw) && ((try? JSONSerialization.data(withJSONObject: raw).count).map { $0 <= 4_000_000 } ?? false)
    }
    static func action(_ raw: Any) -> Bool {
        guard let raw = raw as? [String: Any], let k = raw["kind"] as? String else { return false }
        if ["dismissError", "saveCopy", "home", "reload"].contains(k) { return shape(["kind": one([k])])(raw) }
        return ["open", "restore", "discard"].contains(k) && shape(["kind": one([k]), "id": string])(raw)
    }
    static let command = shape(["surfaceId": string, "revision": integer, "action": action])
    static let result = shape(["status": one(["applied", "unchanged", "blocked", "stale", "cancelled", "failed", "invalid"]), "error": nullable(string), "state": state])
}
struct HomeShelfRow: Decodable { let id: String; let name: String; let detail: String; let status: String; let preview: String? }
struct HomeShelfError: Decodable { let title: String; let message: String; let detail: String }
struct HomeShelfCrash: Decodable { let message: String; let canSave: Bool; let saved: String?; let saveError: String? }
struct HomeShelfState: Decodable {
    let surfaceId: String; let revision: Double; let appearance: String; let crash: HomeShelfCrash?; let recent: [HomeShelfRow]; let recovery: [HomeShelfRow]; let loading: Bool; let busy: Bool; let error: HomeShelfError?
    func sameSession(_ other: HomeShelfState) -> Bool { surfaceId == other.surfaceId }
}
struct HomeShelfMutation {
    let ownerId: String; let revision: Double; let state: HomeShelfState
    init(_ raw: [String: Any]) throws {
        guard HomeShelfWire.shape(["ownerId": EditorFormsWire.uuid, "revision": HomeShelfWire.integer, "state": HomeShelfWire.state])(raw), let n = raw["revision"] as? NSNumber, n.doubleValue > 0 else { throw EditorFormsError.invalid }
        ownerId = raw["ownerId"] as! String; revision = n.doubleValue; state = try EditorFormsWire.decode(HomeShelfState.self, raw["state"]!)
    }
}
struct HomeShelfResult: Decodable { let status: String; let error: String?; let state: HomeShelfState }
final class PreludeHomeShelfModel {
    private(set) var ownerId: String?; private(set) var revision: Double = 0; private(set) var state: HomeShelfState?
    private var retired = Set<String>(); private var pending = Set<String>()
    func apply(_ m: HomeShelfMutation, activation: Bool) throws {
        if activation {
            guard m.revision == 1 else { throw EditorFormsError.revision }
            guard ownerId != m.ownerId, !retired.contains(m.ownerId) else { throw EditorFormsError.owner }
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
        guard let ownerId, let state, pending.count < 1024, HomeShelfWire.command(command), command["surfaceId"] as? String == state.surfaceId,
              (command["revision"] as? NSNumber)?.doubleValue == state.revision else { return nil }
        let id = UUID().uuidString.lowercased(); pending.insert(id)
        return ["ownerId": ownerId, "requestId": id, "command": command]
    }
    func complete(_ raw: [String: Any]) throws -> (String, HomeShelfResult)? {
        guard HomeShelfWire.shape(["ownerId": EditorFormsWire.uuid, "requestId": EditorFormsWire.uuid, "result": HomeShelfWire.result])(raw) else { throw EditorFormsError.invalid }
        guard raw["ownerId"] as? String == ownerId else { throw EditorFormsError.owner }
        let id = raw["requestId"] as! String
        guard pending.remove(id) != nil else { return nil }
        let result = try EditorFormsWire.decode(HomeShelfResult.self, raw["result"]!)
        guard let state, state.sameSession(result.state) else { return nil }
        if result.state.revision >= state.revision { self.state = result.state }
        return (id, result)
    }
    var acknowledgement: [String: Any]? { guard let ownerId, let state else { return nil }; return ["ownerId": ownerId, "revision": revision, "surfaceId": state.surfaceId, "active": true, "insets": ["top": 0, "right": 0, "bottom": 0, "left": 0]] }
}
