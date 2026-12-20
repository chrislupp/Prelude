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

import UIKit

/// Local composition buffers are presentation state. Each accepted edit echoes
/// the latest authoritative draft revision, without a global command queue.
final class SettingsDraftController: UIViewController, UITableViewDataSource, UITableViewDelegate, UIAdaptivePresentationControllerDelegate {
    let draftId: String
    private let kind: String
    private(set) var state: SettingsState
    var send: (([String: Any], @escaping (SettingsResult?) -> Void) -> Void)?
    private let bar = UINavigationBar(), table = UITableView(frame: .zero, style: .insetGrouped)
    private var fields: [String: SettingsFieldCell] = [:], local: [String: String] = [:], dirty: [String: Int] = [:]
    private var queued: [(Int, () -> [String: Any]?)] = [], sending = false, serial = 0, generation = 0
    private var message: String?, invalid = false, cancelPending = false, sendingKind: String?
    private let swatch = UIView(), originalSwatch = UIView(), errorLabel = UILabel()
    private var draft: SettingsDraft? { state.modal?.id == draftId ? state.modal : nil }
    init(state: SettingsState, draft: SettingsDraft) { self.state = state; draftId = draft.id; kind = draft.kind; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad(); view.tintColor = EditorAppearance.accent; isModalInPresentation = true; presentationController?.delegate = self; view.backgroundColor = .systemGroupedBackground
        table.dataSource = self; table.delegate = self; table.rowHeight = UITableView.automaticDimension; table.estimatedRowHeight = 90; table.keyboardDismissMode = .interactive
        bar.translatesAutoresizingMaskIntoConstraints = false; table.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(bar); view.addSubview(table)
        NSLayoutConstraint.activate([bar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor), bar.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor), bar.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor), table.topAnchor.constraint(equalTo: bar.bottomAnchor), table.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor), table.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor), table.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)])
        apply(state)
    }
    override var keyCommands: [UIKeyCommand]? { [UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(cancel))] }
    func presentationControllerShouldDismiss(_ presentationController: UIPresentationController) -> Bool { false }
    func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) { cancel() }
    func invalidate() { invalid = true; generation += 1; queued.removeAll(); send = nil }
    func apply(_ next: SettingsState) {
        guard !invalid, next.controllerId == state.controllerId, next.revision >= state.revision else { return }; state = next
        guard isViewLoaded, let draft else { return }
        overrideUserInterfaceStyle = next.appearance.mode == "dark" ? .dark : next.appearance.mode == "light" ? .light : .unspecified
        let item = UINavigationItem(title: kind == "color" ? draft.label ?? "Color" : "Save Style Preset")
        item.leftBarButtonItem = UIBarButtonItem(title: "Cancel", style: .plain, target: self, action: #selector(cancel))
        item.rightBarButtonItem = UIBarButtonItem(title: kind == "color" ? "Done" : "Save", style: .done, target: self, action: #selector(done))
        item.rightBarButtonItem?.isEnabled = dirty.isEmpty && !sending && queued.isEmpty && (kind == "color" ? draft.owned == true : (draft.validation == nil && state.operation == nil && !state.style.presetsLoading))
        bar.setItems([item], animated: false)
        let values: [String: String]
        if kind == "preset" { values = ["name": draft.name ?? ""] }
        else {
            var v = ["hex": draft.current ?? ""]
            for (space, channels) in [("rgb", draft.rgb), ("cmyk", draft.cmyk), ("hsv", draft.hsv)] { for (key, value) in channels ?? [:] { v[space + "-" + key] = String(format: "%g", value) } }; values = v
            swatch.accessibilityValue = draft.current; originalSwatch.accessibilityValue = draft.original
            swatch.backgroundColor = settingsDisplayColor(draft.current ?? ""); originalSwatch.backgroundColor = settingsDisplayColor(draft.original ?? "")
        }
        for (key, value) in values where dirty[key] == nil { local[key] = value; if fields[key]?.field.markedTextRange == nil { fields[key]?.field.text = value }; if let n = Double(value) { fields[key]?.slider.value = Float(n) } }
        let validation = ["blank": "Enter a preset name.", "duplicate": "A preset with this name already exists.", "too-long": "Use at most 120 characters."]
        errorLabel.accessibilityIdentifier = "prelude.settings.draft.error"
        errorLabel.text = message ?? draft.error?.message ?? draft.validation.flatMap { validation[$0] } ?? (draft.owned == false ? "This color changed elsewhere. Reopen the editor to continue." : nil)
        errorLabel.isHidden = errorLabel.text == nil
    }
    private var groups: [[String]] { kind == "preset" ? [["name"], ["edit-colors"], ["error"]] : [["preview"], ["hex"], ["rgb-r", "rgb-g", "rgb-b"], ["cmyk-c", "cmyk-m", "cmyk-y", "cmyk-k"], ["hsv-h", "hsv-s", "hsv-v"], ["error"]] }
    func numberOfSections(in tableView: UITableView) -> Int { groups.count }
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { groups[section].count }
    func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? { kind == "preset" ? ["Preset Name", "Edit This Style", "Validation"][section] : ["Live Preview", "Hex / CSS Color", "RGB (0–255)", "CMYK (0–100)", "HSV (h: 0–360, s/v: 0–1)", "Status"][section] }
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let key = groups[indexPath.section][indexPath.row]
        if key == "error" {
            let c = UITableViewCell(); errorLabel.font = .preferredFont(forTextStyle: .body); errorLabel.adjustsFontForContentSizeCategory = true; errorLabel.textColor = .secondaryLabel; errorLabel.numberOfLines = 0; errorLabel.translatesAutoresizingMaskIntoConstraints = false; c.contentView.addSubview(errorLabel)
            NSLayoutConstraint.activate([errorLabel.leadingAnchor.constraint(equalTo: c.contentView.layoutMarginsGuide.leadingAnchor), errorLabel.trailingAnchor.constraint(equalTo: c.contentView.layoutMarginsGuide.trailingAnchor), errorLabel.topAnchor.constraint(equalTo: c.contentView.topAnchor, constant: 12), errorLabel.bottomAnchor.constraint(equalTo: c.contentView.bottomAnchor, constant: -12)]); c.selectionStyle = .none; return c
        }
        if key == "preview" {
            let c = UITableViewCell(); let stack = UIStackView(); stack.spacing = 12; stack.distribution = .fillEqually
            for (v, title) in [(originalSwatch, "Original color"), (swatch, "Live color preview")] { v.layer.cornerRadius = 10; v.layer.borderWidth = 1; v.layer.borderColor = UIColor.separator.cgColor; v.accessibilityLabel = title; v.isAccessibilityElement = true; stack.addArrangedSubview(v) }
            stack.translatesAutoresizingMaskIntoConstraints = false; c.contentView.addSubview(stack); NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: c.contentView.layoutMarginsGuide.leadingAnchor), stack.trailingAnchor.constraint(equalTo: c.contentView.layoutMarginsGuide.trailingAnchor), stack.topAnchor.constraint(equalTo: c.contentView.topAnchor, constant: 12), stack.bottomAnchor.constraint(equalTo: c.contentView.bottomAnchor, constant: -12), stack.heightAnchor.constraint(equalToConstant: 100)]); c.selectionStyle = .none; return c
        }
        if key == "edit-colors" { let c = UITableViewCell(); c.textLabel?.text = "Edit a diagram color…"; c.textLabel?.font = .preferredFont(forTextStyle: .body); c.textLabel?.adjustsFontForContentSizeCategory = true; c.textLabel?.numberOfLines = 0; c.accessoryType = .disclosureIndicator; return c }
        let cell = fields[key] ?? SettingsFieldCell(style: .default, reuseIdentifier: nil); fields[key] = cell
        cell.stepper.isHidden = true
        let titles = ["name": "Preset name", "hex": "Hex or CSS color", "rgb-r": "Red", "rgb-g": "Green", "rgb-b": "Blue", "cmyk-c": "Cyan", "cmyk-m": "Magenta", "cmyk-y": "Yellow", "cmyk-k": "Black", "hsv-h": "Hue", "hsv-s": "Saturation", "hsv-v": "Value"]
        cell.label.text = titles[key]; cell.field.accessibilityIdentifier = "prelude.settings.draft." + key; cell.field.accessibilityLabel = titles[key]; cell.field.text = local[key] ?? ""; cell.field.keyboardType = key == "name" || key == "hex" ? .default : .numbersAndPunctuation
        cell.slider.isHidden = key == "name" || key == "hex"
        if !cell.slider.isHidden {
            cell.slider.minimumValue = 0; cell.slider.maximumValue = key == "hsv-h" ? 359.999 : key.hasPrefix("hsv-") ? 1 : key.hasPrefix("rgb-") ? 255 : 100
            cell.slider.value = Float(local[key] ?? "") ?? 0; cell.slider.accessibilityLabel = titles[key]
            cell.slid = { [weak self, weak cell] value in let text = String(format: "%g", value); cell?.field.text = text; self?.edit(key, text) }
        }
        cell.changed = { [weak self, weak cell] text in if let n = Float(text) { cell?.slider.value = n }; self?.edit(key, text) }
        return cell
    }
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard groups[indexPath.section][indexPath.row] == "edit-colors" else { return }
        view.endEditing(true)
        let alert = UIAlertController(title: "Diagram Color", message: nil, preferredStyle: .actionSheet)
        for key in SettingsWire.colorFields { alert.addAction(UIAlertAction(title: key.capitalized, style: .default) { [weak self] _ in self?.enqueue { ["kind": "begin-color", "field": key] } }) }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel)); alert.popoverPresentationController?.sourceView = tableView.cellForRow(at: indexPath); alert.popoverPresentationController?.sourceRect = tableView.cellForRow(at: indexPath)?.bounds ?? .zero
        present(alert, animated: true)
    }
    private func identity(_ kind: String) -> [String: Any]? { guard let d = draft else { return nil }; return ["kind": kind, "draftId": d.id, "revision": d.revision] }
    private func edit(_ key: String, _ text: String) {
        guard !invalid, local[key] != text else { return }; local[key] = text; serial += 1; dirty[key] = serial; message = nil; apply(state)
        if key == "name" {
            let name = text
            enqueue { [weak self] in guard var c = self?.identity("set-preset-name") else { return nil }; c["name"] = name; return c }
        } else if key == "hex" {
            let hex = text
            enqueue { [weak self] in guard var c = self?.identity("preview-color") else { return nil }; c["color"] = ["space": "hex", "value": hex]; return c }
        } else {
            let space = String(key.split(separator: "-")[0]); let channels = space == "rgb" ? ["r", "g", "b"] : space == "cmyk" ? ["c", "m", "y", "k"] : ["h", "s", "v"]
            var values: [String: Double] = [:]
            for channel in channels { guard let n = Double(local[space + "-" + channel] ?? ""), n.isFinite else { message = "Enter a valid number or Cancel to restore the original color."; apply(state); return }; values[channel] = n }
            enqueue { [weak self] in guard var c = self?.identity("preview-color") else { return nil }; c["color"] = ["space": space, "value": values]; return c }
        }
    }
    private func enqueue(_ make: @escaping () -> [String: Any]?) { guard !invalid else { return }; queued.append((serial, make)); pump() }
    private func pump() {
        guard !invalid, !sending, !queued.isEmpty else { return }; let (version, make) = queued.removeFirst(); guard let command = make() else { pump(); return }
        sending = true; sendingKind = command["kind"] as? String; let token = generation
        send?(command) { [weak self] result in
            guard let self, !self.invalid, self.generation == token else { return }; self.sending = false
            if let result {
                if result.outcome.status == "applied" { self.dirty = self.dirty.filter { $0.value > version } }
                self.message = result.outcome.status == "applied" ? nil : (result.outcome.error?.message ?? "This edit was not accepted. Correct the value or Cancel.")
                self.apply(result.snapshot)
            } else {
                self.message = "This edit could not be sent. Correct the value or Cancel."
                self.apply(self.state)
            }
            if self.cancelPending { self.cancelPending = false; self.cancel() } else { self.pump() }; self.apply(self.state)
        }
    }
    @objc func cancel() {
        guard !invalid else { return }; queued.removeAll()
        // Finish a dispatched edit before echoing its resulting revision. Async
        // save is deliberately excluded so Cancel can invalidate that operation.
        if sending && ["set-preset-name", "preview-color"].contains(sendingKind ?? "") { cancelPending = true; return }
        generation += 1; sending = false
        if let c = identity(kind == "color" ? "cancel-color" : "cancel-preset") { send?(c) { [weak self] result in if let result { self?.apply(result.snapshot) } } }
    }
    @objc private func done() { view.endEditing(true); enqueue { [weak self] in guard let self, self.dirty.isEmpty else { return nil }; return self.identity(self.kind == "color" ? "commit-color" : "save-preset") } }
}
