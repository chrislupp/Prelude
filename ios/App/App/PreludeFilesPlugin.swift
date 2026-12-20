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
import UIKit
import UniformTypeIdentifiers

/**
 * Opening and saving anywhere the user grants access to, rather than only
 * inside the app's own container.
 *
 * A URL from the document picker is security-scoped: it is usable only between
 * startAccessingSecurityScopedResource and its stop, and the path alone is
 * worthless on the next launch. So every call also returns a bookmark, which is
 * what the renderer stores in its recent-files list and hands back later.
 */
@objc(PreludeFilesPlugin)
public class PreludeFilesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PreludeFilesPlugin"
    public let jsName = "PreludeFiles"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openDocument", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveDocument", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readBookmark", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeBookmark", returnType: CAPPluginReturnPromise)
    ]

    /// The picker is presented and dismissed on its own; only one call can be
    /// outstanding, and it is resolved by exactly one delegate callback.
    private var pendingCall: CAPPluginCall?
    private var pendingSaveTempURL: URL?

    private static let jsonTypes: [UTType] = [.json, UTType(filenameExtension: "json") ?? .json]

    // MARK: - Bridged methods

    @objc func openDocument(_ call: CAPPluginCall) {
        guard claim(call) else { return }
        DispatchQueue.main.async {
            // asCopy: false keeps the security-scoped original, which is what a
            // bookmark can be made from; a copy would strand the recent entry.
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: Self.jsonTypes, asCopy: false)
            picker.delegate = self
            picker.allowsMultipleSelection = false
            self.present(picker)
        }
    }

    @objc func saveDocument(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let contents = call.getString("contents") else {
            call.reject("saveDocument needs a name and contents")
            return
        }
        guard claim(call) else { return }

        // The exporting picker moves a file that already exists, so stage it in
        // the container first and let the user choose where it lands.
        let staged = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do {
            // A figure exported as PDF is bytes, which arrive base64-encoded
            if call.getString("encoding") == "base64" {
                guard let data = Data(base64Encoded: contents) else {
                    release()
                    call.reject("saveDocument was given invalid base64")
                    return
                }
                try data.write(to: staged, options: .atomic)
            } else {
                try contents.write(to: staged, atomically: true, encoding: .utf8)
            }
        } catch {
            release()
            call.reject("Could not stage the file for export: \(error.localizedDescription)")
            return
        }
        pendingSaveTempURL = staged

        DispatchQueue.main.async {
            let picker = UIDocumentPickerViewController(forExporting: [staged], asCopy: true)
            picker.delegate = self
            self.present(picker)
        }
    }

    @objc func readBookmark(_ call: CAPPluginCall) {
        guard let encoded = call.getString("bookmark"), let data = Data(base64Encoded: encoded) else {
            call.reject("readBookmark needs a bookmark")
            return
        }

        var stale = false
        guard let url = try? URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale) else {
            // The file was moved or deleted, or access was revoked. Not an
            // error: the renderer drops the entry from its recent list.
            call.resolve(["found": false])
            return
        }

        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }

        guard let contents = try? String(contentsOf: url, encoding: .utf8) else {
            call.resolve(["found": false])
            return
        }

        call.resolve([
            "found": true,
            "name": url.lastPathComponent,
            "contents": contents,
            // A stale bookmark still resolved, but the renderer should store
            // the refreshed one so it does not decay further.
            "bookmark": (stale ? Self.bookmark(for: url) : encoded) ?? encoded
        ])
    }

    /// Saving over a file the user opened from elsewhere, without asking again.
    @objc func writeBookmark(_ call: CAPPluginCall) {
        guard let encoded = call.getString("bookmark"), let data = Data(base64Encoded: encoded),
              let contents = call.getString("contents") else {
            call.reject("writeBookmark needs a bookmark and contents")
            return
        }

        var stale = false
        guard let url = try? URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale) else {
            call.resolve(["written": false])
            return
        }

        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }

        do {
            try contents.write(to: url, atomically: true, encoding: .utf8)
        } catch {
            call.reject("Could not save to \(url.lastPathComponent): \(error.localizedDescription)")
            return
        }

        call.resolve([
            "written": true,
            "bookmark": (stale ? Self.bookmark(for: url) : encoded) ?? encoded
        ])
    }

    // MARK: - Helpers

    private func claim(_ call: CAPPluginCall) -> Bool {
        guard pendingCall == nil else {
            call.reject("Another file picker is already open")
            return false
        }
        call.keepAlive = true
        pendingCall = call
        return true
    }

    private func release() {
        pendingCall = nil
        if let staged = pendingSaveTempURL {
            try? FileManager.default.removeItem(at: staged)
            pendingSaveTempURL = nil
        }
    }

    private func present(_ picker: UIDocumentPickerViewController) {
        guard let controller = bridge?.viewController else {
            pendingCall?.reject("No view controller to present from")
            release()
            return
        }
        picker.modalPresentationStyle = .formSheet
        controller.present(picker, animated: true)
    }

    private static func bookmark(for url: URL) -> String? {
        try? url.bookmarkData().base64EncodedString()
    }
}

extension PreludeFilesPlugin: UIDocumentPickerDelegate {
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pendingCall, let url = urls.first else {
            release()
            return
        }
        let saving = pendingSaveTempURL != nil
        defer { release() }

        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }

        var payload: [String: Any] = [
            "cancelled": false,
            "name": url.lastPathComponent
        ]
        if let bookmark = Self.bookmark(for: url) {
            payload["bookmark"] = bookmark
        }

        if !saving {
            guard let contents = try? String(contentsOf: url, encoding: .utf8) else {
                call.reject("Could not read \(url.lastPathComponent)")
                return
            }
            payload["contents"] = contents
        }

        call.resolve(payload)
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pendingCall?.resolve(["cancelled": true])
        release()
    }
}
