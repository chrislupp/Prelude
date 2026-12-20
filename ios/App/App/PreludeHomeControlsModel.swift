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

/// Frozen Home wire contract. No coercion, unknown keys, or partial updates.
enum PreludeHomeCommand: String, CaseIterable {
    case new, open, library, settings

    var title: String {
        switch self {
        case .new: return "New Diagram"
        case .open: return "Open"
        case .library: return "Library"
        case .settings: return "Settings"
        }
    }

    var symbol: String {
        switch self {
        case .new: return "plus"
        case .open: return "folder"
        case .library: return "square.grid.2x2"
        case .settings: return "gearshape"
        }
    }
}

enum PreludeHomeAppearance: String { case light, dark, system }

enum PreludeHomeError: String, Error {
    case invalidArgument = "INVALID_ARGUMENT"
    case staleOwner = "STALE_OWNER"
    case staleRevision = "STALE_REVISION"
}

struct PreludeHomeMutation {
    let ownerId: String
    let revision: Double
    let enabled: Set<PreludeHomeCommand>
    let appearance: PreludeHomeAppearance

    static func owner(_ raw: [String: Any]) throws -> String {
        guard let owner = raw["ownerId"] as? String,
              owner.range(of: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
                          options: [.regularExpression, .caseInsensitive]) != nil,
              owner.utf8.count == 36 else { throw PreludeHomeError.invalidArgument }
        return owner
    }

    static func deactivation(_ raw: [String: Any]) throws -> String {
        guard Set(raw.keys) == ["ownerId"] else { throw PreludeHomeError.invalidArgument }
        return try owner(raw)
    }

    init(_ raw: [String: Any]) throws {
        guard Set(raw.keys) == ["ownerId", "revision", "state"],
              let revision = Self.number(raw["revision"]), revision > 0,
              revision <= 9_007_199_254_740_991, revision.rounded(.down) == revision,
              let state = raw["state"] as? [String: Any],
              Set(state.keys) == ["enabled", "appearance"],
              let enabled = state["enabled"] as? [String], enabled.count <= 4,
              let appearance = state["appearance"] as? String,
              let mode = PreludeHomeAppearance(rawValue: appearance) else { throw PreludeHomeError.invalidArgument }
        let commands = enabled.compactMap(PreludeHomeCommand.init(rawValue:))
        guard commands.count == enabled.count, Set(commands).count == enabled.count else {
            throw PreludeHomeError.invalidArgument
        }
        self.ownerId = try Self.owner(raw)
        self.revision = revision
        self.enabled = Set(commands)
        self.appearance = mode
    }

    /// Swift bridging otherwise accepts a JSON boolean as the number 1 or 0.
    static func number(_ value: Any?) -> Double? {
        guard let value = value as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID(),
              value.doubleValue.isFinite else { return nil }
        return value.doubleValue
    }
}

struct PreludeHomeInsets: Equatable {
    let top: Double
    let right: Double
    let bottom: Double
    let left: Double
    static let zero = PreludeHomeInsets(top: 0, right: 0, bottom: 0, left: 0)
    var valid: Bool { [top, right, bottom, left].allSatisfy { $0.isFinite && $0 >= 0 } }
    var wire: [String: Any] { ["top": top, "right": right, "bottom": bottom, "left": left] }
}

struct PreludeHomePresentation: Equatable {
    let ownerId: String
    let revision: Double
    let active: Bool
    let insets: PreludeHomeInsets
    var wire: [String: Any] {
        ["ownerId": ownerId, "revision": revision, "active": active, "insets": insets.wire]
    }
}

/// All access is on the main thread. The owner/revision/generation ticket travels
/// with each asynchronous viewport probe; obsolete work can neither ack nor emit.
final class PreludeHomeControlsModel {
    struct Ticket: Equatable {
        let ownerId: String
        let revision: Double
        let generation: UInt64
    }
    typealias Completion = (Result<PreludeHomePresentation, PreludeHomeError>) -> Void
    private(set) var current: PreludeHomeMutation?
    private(set) var generation: UInt64 = 0
    private var pending: Completion?
    private var last: PreludeHomePresentation?
    var onPresentation: ((PreludeHomePresentation) -> Void)?

    var ticket: Ticket? {
        current.map { Ticket(ownerId: $0.ownerId, revision: $0.revision, generation: generation) }
    }

    func begin(_ mutation: PreludeHomeMutation, activation: Bool, completion: @escaping Completion) throws {
        precondition(Thread.isMainThread)
        if activation {
            guard mutation.revision == 1 else { throw PreludeHomeError.invalidArgument }
            invalidate()
        } else {
            guard current?.ownerId == mutation.ownerId else { throw PreludeHomeError.staleOwner }
            guard mutation.revision > current!.revision else { throw PreludeHomeError.staleRevision }
            let superseded = pending
            pending = nil
            superseded?(.failure(.staleRevision))
        }
        current = mutation
        last = nil
        pending = completion
        layoutChanged()
    }

    func layoutChanged() {
        precondition(Thread.isMainThread)
        generation &+= 1
    }

    func matches(_ ticket: Ticket) -> Bool { self.ticket == ticket }

    func settle(_ ticket: Ticket, active: Bool, insets: PreludeHomeInsets) {
        precondition(Thread.isMainThread)
        guard matches(ticket), insets.valid else { return }
        let next = PreludeHomePresentation(ownerId: ticket.ownerId, revision: ticket.revision,
                                           active: active, insets: active ? insets : .zero)
        let completion = pending
        pending = nil
        let changed = last != next
        last = next
        // The mutation is resolved first. Subsequent changed samples may emit.
        if let completion { completion(.success(next)) }
        else if changed { onPresentation?(next) }
    }

    @discardableResult func deactivate(_ owner: String) -> Bool {
        precondition(Thread.isMainThread)
        guard current?.ownerId == owner else { return false }
        invalidate()
        return true
    }

    func invalidate() {
        precondition(Thread.isMainThread)
        layoutChanged()
        let old = current
        let previous = last
        let completion = pending
        pending = nil
        // Cancel before loss events, including a not-yet-acknowledged revision.
        completion?(.failure(.staleOwner))
        if let old {
            let inactive = PreludeHomePresentation(ownerId: old.ownerId, revision: old.revision,
                                                   active: false, insets: .zero)
            if previous != inactive { onPresentation?(inactive) }
        }
        current = nil
        last = nil
    }

    func command(_ command: PreludeHomeCommand, owner: String) -> [String: Any]? {
        precondition(Thread.isMainThread)
        guard let current, current.ownerId == owner, pending == nil, last?.active == true,
              current.enabled.contains(command) else { return nil }
        return ["ownerId": current.ownerId, "id": command.rawValue]
    }

    deinit {
        // No UIKit or plugin is retained by this state helper.
        pending?(.failure(.staleOwner))
    }
}
