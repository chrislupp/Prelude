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
import Capacitor
import CloudKit

/**
 * Diagrams in iCloud, through CloudKit and the account the device is signed in
 * to.
 *
 * The desktop app reaches the same records through CloudKit Web Services
 * (electron/cloudkit.ts), so the layout here is a contract shared with it:
 * `Diagram` records with `name` and `content` string fields, in a custom
 * `Diagrams` zone of the private database. Change one side and the other stops
 * seeing the diagrams.
 *
 * Failures reject with a code from the renderer's CloudErrorCode — signedOut,
 * conflict, tooLarge, failed — so the UI can act on them.
 */
@objc(PreludeCloudPlugin)
public class PreludeCloudPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeCloudPlugin"
    public let jsName = "PreludeCloud"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "account", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    private static let containerIdentifier = "iCloud.com.clupp.prelude"
    private static let recordType = "Diagram"
    private static let zoneID = CKRecordZone.ID(zoneName: "Diagrams", ownerName: CKCurrentUserDefaultName)
    /// A record holds at most 1 MB; this leaves room for the name and metadata.
    private static let maxContentBytes = 900 * 1024

    private lazy var container = CKContainer(identifier: Self.containerIdentifier)
    private var database: CKDatabase { container.privateCloudDatabase }

    /// Set once the zone is known to exist. Two first calls racing would both
    /// save it, which is harmless: saving an existing zone changes nothing.
    private var zoneReady = false

    private struct Failure: Error {
        let code: String
        let message: String
    }

    // MARK: - Bridged methods

    @objc func account(_ call: CAPPluginCall) {
        Task {
            do {
                call.resolve(Self.describe(try await container.accountStatus()))
            } catch {
                call.resolve(["status": "unavailable", "detail": error.localizedDescription])
            }
        }
    }

    @objc func list(_ call: CAPPluginCall) {
        run(call) {
            try await self.ensureZone()
            var documents: [[String: Any]] = []
            var token: CKServerChangeToken?
            var moreComing = true
            // Change tracking with no starting token returns every record, and
            // needs no queryable index the way a query would.
            while moreComing {
                let changes = try await self.database.recordZoneChanges(
                    inZoneWith: Self.zoneID, since: token, desiredKeys: ["name"])
                for (_, result) in changes.modificationResultsByID {
                    if case .success(let modification) = result, let info = Self.info(modification.record) {
                        documents.append(info)
                    }
                }
                token = changes.changeToken
                moreComing = changes.moreComing
            }
            documents.sort { ($0["modified"] as? Double ?? 0) > ($1["modified"] as? Double ?? 0) }
            return ["documents": documents]
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else {
            call.reject("read needs an id", "failed")
            return
        }
        run(call) {
            let record: CKRecord
            do {
                record = try await self.database.record(for: CKRecord.ID(recordName: id, zoneID: Self.zoneID))
            } catch let error as CKError where error.code == .unknownItem || error.code == .zoneNotFound {
                // Deleted on another device. Not an error: the caller drops it.
                return [:]
            }
            guard var document = Self.info(record), let content = record["content"] as? String else { return [:] }
            document["content"] = content
            return ["document": document]
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), !name.isEmpty, let content = call.getString("content") else {
            call.reject("write needs a name and contents", "failed")
            return
        }
        let id = call.getString("id")
        let changeTag = call.getString("changeTag")

        run(call) {
            guard content.utf8.count <= Self.maxContentBytes else {
                throw Failure(code: "tooLarge", message: "This diagram is too large to save to iCloud.")
            }
            try await self.ensureZone()

            let record: CKRecord
            if let id {
                let recordID = CKRecord.ID(recordName: id, zoneID: Self.zoneID)
                do {
                    record = try await self.database.record(for: recordID)
                } catch let error as CKError where error.code == .unknownItem {
                    // Deleted elsewhere since it was opened: saving brings it back.
                    record = CKRecord(recordType: Self.recordType, recordID: recordID)
                }
                if let changeTag, let current = record.recordChangeTag, current != changeTag {
                    throw Self.conflict
                }
            } else {
                record = CKRecord(
                    recordType: Self.recordType,
                    recordID: CKRecord.ID(recordName: UUID().uuidString, zoneID: Self.zoneID))
            }

            record["name"] = name as CKRecordValue
            record["content"] = content as CKRecordValue

            // ifServerRecordUnchanged closes the gap between the fetch above and
            // this save: a change landing in between is refused, not overwritten.
            let (results, _) = try await self.database.modifyRecords(
                saving: [record], deleting: [], savePolicy: .ifServerRecordUnchanged, atomically: true)
            guard let result = results[record.recordID], let info = Self.info(try result.get()) else {
                throw Failure(code: "failed", message: "iCloud did not confirm the save.")
            }
            return info
        }
    }

    /// Deletes a diagram. With a change tag, one changed elsewhere since that
    /// version is refused as a conflict. One already gone counts as deleted.
    @objc func remove(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else {
            call.reject("remove needs an id", "failed")
            return
        }
        let changeTag = call.getString("changeTag")

        run(call) {
            try await self.ensureZone()
            let recordID = CKRecord.ID(recordName: id, zoneID: Self.zoneID)
            if let changeTag {
                do {
                    let current = try await self.database.record(for: recordID)
                    if let tag = current.recordChangeTag, tag != changeTag { throw Self.conflict }
                } catch let error as CKError where error.code == .unknownItem {
                    return [:]
                }
            }
            do {
                _ = try await self.database.deleteRecord(withID: recordID)
            } catch let error as CKError where error.code == .unknownItem {
                // Already gone: what was asked for is true.
            }
            return [:]
        }
    }

    // MARK: - Helpers

    private static let conflict = Failure(
        code: "conflict", message: "This diagram was changed on another device since it was opened.")

    private func ensureZone() async throws {
        if zoneReady { return }
        _ = try await database.modifyRecordZones(saving: [CKRecordZone(zoneID: Self.zoneID)], deleting: [])
        zoneReady = true
    }

    /// Runs `work` off the main thread and settles the call with its result,
    /// translating every failure into a code the renderer understands.
    private func run(_ call: CAPPluginCall, _ work: @escaping () async throws -> [String: Any]) {
        Task {
            do {
                call.resolve(try await work())
            } catch let failure as Failure {
                call.reject(failure.message, failure.code)
            } catch let error as CKError {
                let failure = Self.translate(error)
                call.reject(failure.message, failure.code, error)
            } catch {
                call.reject(error.localizedDescription, "failed", error)
            }
        }
    }

    private static func translate(_ error: CKError) -> Failure {
        switch error.code {
        case .notAuthenticated:
            return Failure(code: "signedOut", message: "Sign in to iCloud in Settings to keep diagrams there.")
        case .serverRecordChanged:
            return conflict
        case .limitExceeded:
            return Failure(code: "tooLarge", message: "This diagram is too large to save to iCloud.")
        case .quotaExceeded:
            return Failure(code: "failed", message: "Your iCloud storage is full.")
        case .networkUnavailable, .networkFailure, .serviceUnavailable, .requestRateLimited:
            return Failure(code: "failed", message: "iCloud could not be reached. Try again in a moment.")
        default:
            return Failure(code: "failed", message: error.localizedDescription)
        }
    }

    private static func describe(_ status: CKAccountStatus) -> [String: Any] {
        switch status {
        case .available:
            return ["status": "signedIn"]
        case .noAccount:
            return ["status": "signedOut"]
        case .restricted:
            return ["status": "unavailable", "detail": "iCloud is restricted on this device."]
        case .temporarilyUnavailable:
            return ["status": "unavailable", "detail": "iCloud is temporarily unavailable. Check Settings."]
        default:
            return ["status": "unavailable", "detail": "iCloud's status could not be determined."]
        }
    }

    /// Nil for a record missing its name, which no version of the app writes.
    private static func info(_ record: CKRecord) -> [String: Any]? {
        guard let name = record["name"] as? String else { return nil }
        return [
            "id": record.recordID.recordName,
            "name": name,
            "modified": (record.modificationDate ?? record.creationDate ?? Date(timeIntervalSince1970: 0))
                .timeIntervalSince1970 * 1000,
            "changeTag": record.recordChangeTag ?? ""
        ]
    }
}
