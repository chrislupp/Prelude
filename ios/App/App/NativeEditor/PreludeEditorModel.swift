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

/// Feature DTOs, never a description of arbitrary native widgets.
enum EditorWire {
    typealias Check = EditorFormsWire.Check
    static let shape = EditorFormsWire.shape
    static let string = EditorFormsWire.string
    static let integer = EditorFormsWire.number
    static let bool = EditorFormsWire.bool
    static let one = EditorFormsWire.one
    static let nullable = EditorFormsWire.nullable
    static let array = EditorFormsWire.array
    static func number(_ min: Double, _ max: Double) -> Check { { raw in
        guard let n = raw as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID() else { return false }
        return n.doubleValue.isFinite && n.doubleValue >= min && n.doubleValue <= max
    } }
    static let document = shape(["documentId": string, "revision": integer])
    static let item = shape(["id": string, "name": string])
    static let snapshot = shape([
        "schemaVersion": { integer($0) && ($0 as? NSNumber)?.intValue == 1 }, "stateRevision": integer,
        "document": nullable(shape(["documentId": string, "revision": integer, "label": string, "dirty": bool, "savedRevision": nullable(integer)])),
        "mode": one(["pan", "select", "connections", "processes", "export"]), "enabled": bool, "canvasAttached": bool, "modal": bool, "busy": bool, "error": nullable(string),
        "canSave": bool, "canSaveAs": bool, "canUndo": bool, "canRedo": bool, "canSetMode": bool, "canNavigate": bool, "selection": array(item), "canWrapGroup": bool, "canWrapPartition": bool, "savableGroupId": nullable(string), "canSaveGroup": bool,
        "processDraft": shape(["steps": array(shape(["id": string, "name": string, "occurrence": integer])), "arrowheads": bool, "canCommit": bool]),
        "problems": shape(["open": bool, "counts": shape(["error": integer, "warning": integer, "note": integer]), "canToggle": bool]), "views": shape(["open": bool, "canToggle": bool]), "canvas": shape(["zoom": nullable(number(0, 1e6)), "activeViewId": nullable(string)])
    ])
    static let point = shape(["x": number(-1e7, 1e7), "y": number(-1e7, 1e7)])
    static let canvas = shape(["width": number(0, 10000), "height": number(0, 10000), "strip": nullable(shape(["side": one(["left", "right"]), "top": number(0, 10000), "bottom": number(0, 10000)])), "anchors": array(shape(["id": string, "x": number(-1e7, 1e7), "y": number(-1e7, 1e7), "label": string, "kind": one(["insert", "delete", "saveGroup", "collapse"])])), "inspections": array(shape(["sourceId": string, "targetId": string, "x": number(-1e7, 1e7), "y": number(-1e7, 1e7), "originX": number(-1e7, 1e7), "originY": number(-1e7, 1e7), "pinned": bool])), "connection": nullable(point), "popup": nullable(point)])
    static func state(_ raw: Any) -> Bool {
        shape(["canvas": canvas, "surfaceId": string, "revision": integer, "appearance": one(["light", "dark", "system"]), "editor": snapshot, "views": array(item), "problems": array(shape(["key": string, "source": one(["model", "open"]), "removal": bool, "severity": one(["error", "warning", "note"]), "text": string, "detail": string, "fix": nullable(string), "open": bool])), "activeProblem": nullable(string), "tools": shape([
            "elements": array(shape(["id": string, "name": string, "container": bool, "collapsed": bool])),
            "insertion": nullable(shape(["choices": array(shape(["id": string, "name": string, "kind": one(["custom", "template", "group"]), "detail": string]))])),
            "deletion": nullable(shape(["id": string, "name": string, "count": integer])),
            "group": nullable(shape(["id": string, "name": string, "elements": integer, "connections": integer, "dropped": integer, "preview": nullable(LibraryWire.png), "error": nullable(string)])),
            "inspections": array(shape(["sourceId": string, "targetId": string, "title": string, "lines": array(string)]))
        ]), "exporting": shape(["available": bool, "width": number(0.01, 100000), "height": number(0.01, 100000), "unit": one(["in", "mm", "cm"]), "format": one(["svg", "pdf"]), "scale": number(0.1, 2), "font": number(0.01, 100000), "linked": bool, "busy": bool, "error": nullable(string)])])(raw) && ((try? JSONSerialization.data(withJSONObject: raw).count).map { $0 <= 4_000_000 } ?? false)
    }
    static func editorCommand(_ raw: Any) -> Bool {
        guard let raw = raw as? [String: Any], let k = raw["kind"] as? String else { return false }
        var fields: [String: Check] = ["kind": one([k])]
        switch k {
        case "save", "saveAs", "undo", "redo", "clearSelection", "requestSaveGroup", "toggleProblems", "toggleViews", "cancelProcess", "commitProcess", "trimProcess": break
        case "setMode": fields["mode"] = one(["pan", "select", "connections", "processes", "export"])
        case "navigate": fields["to"] = one(["home", "settings", "types"])
        case "toggleSelection", "deselect", "addProcessStep", "saveGroup": fields["elementId"] = string
        case "wrap": fields["type"] = one(["group", "partition"])
        case "removeProcessStep": fields["occurrence"] = integer
        case "setProcessArrowheads": fields["value"] = bool
        default: return false
        }
        return shape(fields)(raw)
    }
    static func action(_ raw: Any) -> Bool {
        guard let raw = raw as? [String: Any], let k = raw["kind"] as? String else { return false }
        var fields: [String: Check] = ["kind": one([k])]
        switch k {
        case "canvasAction": fields["id"] = string
        case "pinInspection": fields["sourceId"] = string; fields["targetId"] = string
        case "moveInspection": fields["sourceId"] = string; fields["targetId"] = string; fields["dx"] = number(-1e7, 1e7); fields["dy"] = number(-1e7, 1e7)
        case "insert": fields["targetId"] = nullable(string); fields["placement"] = one(["end", "before", "after", "inside"])
        case "chooseInsert": fields["id"] = string; fields["choice"] = one(["custom", "template", "group"])
        case "cancelTool": break
        case "element": fields["id"] = string; fields["action"] = one(["edit", "delete", "collapse", "saveGroup"])
        case "confirmDelete": fields["id"] = string; fields["keepContents"] = bool
        case "captureGroup", "editGroup": fields["name"] = string; fields["description"] = string
        case "closeInspection": fields["sourceId"] = string; fields["targetId"] = string
        case "editor": fields["intent"] = shape(["document": nullable(document), "stateRevision": integer, "command": editorCommand])
        case "captureView", "homeView", "fitView", "dismissOpened", "alignH", "alignV", "export": break
        case "loadView", "recaptureView", "deleteView": fields["id"] = string
        case "renameView": fields["id"] = string; fields["name"] = { string($0) && !($0 as! String).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        case "zoom": fields["value"] = number(0.3, 5)
        case "problem": fields["key"] = string; fields["action"] = one(["reveal", "expand", "open", "fix"])
        case "exportSize": fields["width"] = number(0.01, 100000); fields["height"] = number(0.01, 100000); fields["unit"] = one(["in", "mm", "cm"])
        case "exportFormat": fields["format"] = one(["svg", "pdf"])
        case "exportScale": fields["value"] = number(0.1, 2)
        case "exportFont": fields["value"] = number(4, 100000)
        case "exportLinked": fields["value"] = bool
        default: return false
        }
        return shape(fields)(raw)
    }
    static let command = shape(["surfaceId": string, "revision": integer, "document": document, "action": action])
    static let result = shape(["status": one(["applied", "unchanged", "blocked", "stale", "cancelled", "failed", "invalid"]), "error": nullable(string), "state": state])
}
struct EditorDocument: Decodable {
    let documentId: String; let revision: Double; let label: String; let dirty: Bool
    var wire: [String: Any] { ["documentId": documentId, "revision": revision] }
}
struct EditorItem: Decodable { let id: String; let name: String }
struct EditorStep: Decodable { let id: String; let name: String; let occurrence: Int }
struct EditorDraft: Decodable { let steps: [EditorStep]; let arrowheads: Bool; let canCommit: Bool }
struct EditorPanel: Decodable { let open: Bool; let canToggle: Bool }
struct EditorCamera: Decodable { let zoom: Double?; let activeViewId: String? }
struct EditorSnapshot: Decodable {
    let stateRevision: Double; let document: EditorDocument?; let mode: String; let enabled: Bool; let modal: Bool; let busy: Bool; let error: String?
    let canSave: Bool; let canSaveAs: Bool; let canUndo: Bool; let canRedo: Bool; let canSetMode: Bool; let canNavigate: Bool
    let selection: [EditorItem]; let canWrapGroup: Bool; let canWrapPartition: Bool; let canSaveGroup: Bool; let savableGroupId: String?
    let processDraft: EditorDraft; let problems: EditorPanel; let views: EditorPanel; let canvas: EditorCamera
}
struct EditorProblem: Decodable { let key: String; let source: String; let removal: Bool; let severity: String; let text: String; let detail: String; let fix: String?; let open: Bool }
struct EditorExport: Decodable { let available: Bool; let width: Double; let height: Double; let unit: String; let format: String; let scale: Double; let font: Double; let linked: Bool; let busy: Bool; let error: String? }
struct EditorToolElement: Decodable { let id: String; let name: String; let container: Bool; let collapsed: Bool }
struct EditorInsertChoice: Decodable { let id: String; let name: String; let kind: String; let detail: String }
struct EditorInsertion: Decodable { let choices: [EditorInsertChoice] }
struct EditorDeletion: Decodable { let id: String; let name: String; let count: Int }
struct EditorGroupCapture: Decodable { let id: String; let name: String; let elements: Int; let connections: Int; let dropped: Int; let preview: String?; let error: String? }
struct EditorInspection: Decodable { let sourceId: String; let targetId: String; let title: String; let lines: [String] }
struct EditorTools: Decodable { let elements: [EditorToolElement]; let insertion: EditorInsertion?; let deletion: EditorDeletion?; let group: EditorGroupCapture?; let inspections: [EditorInspection] }
struct EditorCanvasPoint: Decodable { let x: Double; let y: Double }
struct EditorCanvasStrip: Decodable { let side: String; let top: Double; let bottom: Double }
struct EditorCanvasAnchor: Decodable { let id: String; let x: Double; let y: Double; let label: String; let kind: String }
struct EditorCanvasInspection: Decodable { let sourceId: String; let targetId: String; let x: Double; let y: Double; let originX: Double; let originY: Double; let pinned: Bool }
struct EditorCanvasGeometry: Decodable { let width: Double; let height: Double; let strip: EditorCanvasStrip?; let anchors: [EditorCanvasAnchor]; let inspections: [EditorCanvasInspection]; let connection: EditorCanvasPoint?; let popup: EditorCanvasPoint? }
struct EditorState: Decodable {
    let canvas: EditorCanvasGeometry
    let surfaceId: String; let revision: Double; let appearance: String; let editor: EditorSnapshot
    let tools: EditorTools; let views: [EditorItem]; let problems: [EditorProblem]; let activeProblem: String?; let exporting: EditorExport
    func sameSession(_ other: EditorState) -> Bool { surfaceId == other.surfaceId && editor.document?.documentId == other.editor.document?.documentId }
}
struct EditorMutation {
    let ownerId: String; let revision: Double; let state: EditorState
    init(_ raw: [String: Any]) throws {
        guard EditorWire.shape(["ownerId": EditorFormsWire.uuid, "revision": EditorWire.integer, "state": EditorWire.state])(raw), let n = raw["revision"] as? NSNumber, n.doubleValue > 0 else { throw EditorFormsError.invalid }
        ownerId = raw["ownerId"] as! String; revision = n.doubleValue; state = try EditorFormsWire.decode(EditorState.self, raw["state"]!)
    }
}
struct EditorResult: Decodable { let status: String; let error: String?; let state: EditorState }
final class PreludeEditorModel {
    private(set) var ownerId: String?; private(set) var revision: Double = 0; private(set) var state: EditorState?
    private var retired = Set<String>(); private var pending = Set<String>()
    func apply(_ m: EditorMutation, activation: Bool) throws {
        if activation {
            guard m.revision == 1 else { throw EditorFormsError.revision }
            guard m.state.editor.document != nil, ownerId != m.ownerId, !retired.contains(m.ownerId) else { throw EditorFormsError.owner }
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
        guard let ownerId, let state, pending.count < 1024, EditorWire.command(command), command["surfaceId"] as? String == state.surfaceId,
              (command["revision"] as? NSNumber)?.doubleValue == state.revision, NSDictionary(dictionary: command["document"] as? [String: Any] ?? [:]).isEqual(to: state.editor.document?.wire ?? [:]) else { return nil }
        let id = UUID().uuidString.lowercased(); pending.insert(id)
        return ["ownerId": ownerId, "requestId": id, "command": command]
    }
    func complete(_ raw: [String: Any]) throws -> (String, EditorResult)? {
        guard EditorWire.shape(["ownerId": EditorFormsWire.uuid, "requestId": EditorFormsWire.uuid, "result": EditorWire.result])(raw) else { throw EditorFormsError.invalid }
        guard raw["ownerId"] as? String == ownerId else { throw EditorFormsError.owner }
        let id = raw["requestId"] as! String
        guard pending.remove(id) != nil else { return nil }
        let result = try EditorFormsWire.decode(EditorResult.self, raw["result"]!)
        guard let state, state.sameSession(result.state) else { return nil }
        if result.state.revision >= state.revision { self.state = result.state }
        return (id, result)
    }
    var acknowledgement: [String: Any]? { guard let ownerId, let state else { return nil }; return ["ownerId": ownerId, "revision": revision, "surfaceId": state.surfaceId, "active": true, "insets": ["top": 0, "right": 0, "bottom": 0, "left": 0]] }
}
