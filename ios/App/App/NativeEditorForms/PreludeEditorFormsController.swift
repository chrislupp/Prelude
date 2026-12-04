// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import UIKit

/// Presentation and composing buffers only. All validation/transactions use the root TS drafts.
final class PreludeEditorFormsController: UIViewController, UITextFieldDelegate {
    private(set) var state: EditorFormsState
    var send: (([String: Any]) -> String?)?
    private let panel = UIView(), scroll = UIScrollView(), stack = UIStackView()
    private let titleLabel = UILabel(), message = UILabel()
    private var fields: [String: UITextField] = [:], local: [String: String] = [:]
    private var pending: (id: String, field: String?, value: String?)?
    private var deferred: [String: Any]?
    private var invalidated = false
    private var recovery: String?
    private var buttons: [UIButton] = []
    private var saveButton: UIButton?
    private var centerX: NSLayoutConstraint?, centerY: NSLayoutConstraint?, panelHeight: NSLayoutConstraint?
    init(state: EditorFormsState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) is unavailable") }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = state.form == "connection" ? .clear : UIColor.black.withAlphaComponent(0.25)
        view.accessibilityViewIsModal = true
        let outside = UIButton(type: .custom); outside.accessibilityLabel = "Close form"; outside.accessibilityIdentifier = "prelude.forms.outside"
        outside.addAction(UIAction { [weak self] _ in self?.perform(["kind": "cancel"]) }, for: .touchUpInside)
        view.addSubview(outside); outside.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([outside.leadingAnchor.constraint(equalTo: view.leadingAnchor), outside.trailingAnchor.constraint(equalTo: view.trailingAnchor), outside.topAnchor.constraint(equalTo: view.topAnchor), outside.bottomAnchor.constraint(equalTo: view.bottomAnchor)])
        panel.backgroundColor = .systemBackground; panel.layer.cornerRadius = 26; panel.layer.cornerCurve = .continuous; panel.clipsToBounds = true
        panel.accessibilityIdentifier = "prelude.forms.sheet"
        view.addSubview(panel); panel.translatesAutoresizingMaskIntoConstraints = false
        let safe = view.safeAreaLayoutGuide
        let width: CGFloat = state.form == "connection" ? 500 : 600
        let preferredWidth = panel.widthAnchor.constraint(equalToConstant: width); preferredWidth.priority = UILayoutPriority(998)
        let compactWidth = panel.widthAnchor.constraint(equalTo: safe.widthAnchor, constant: -16); compactWidth.priority = UILayoutPriority(999); compactWidth.isActive = true
        let preferredHeight = panel.heightAnchor.constraint(equalToConstant: state.form == "connection" ? 400 : 600); preferredHeight.priority = .defaultHigh; panelHeight = preferredHeight
        centerX = panel.centerXAnchor.constraint(equalTo: safe.centerXAnchor); centerX?.priority = .defaultLow
        centerY = panel.centerYAnchor.constraint(equalTo: safe.centerYAnchor); centerY?.priority = .defaultLow
        NSLayoutConstraint.activate([centerX!, centerY!, panel.leadingAnchor.constraint(greaterThanOrEqualTo: safe.leadingAnchor, constant: 8), panel.trailingAnchor.constraint(lessThanOrEqualTo: safe.trailingAnchor, constant: -8), panel.topAnchor.constraint(greaterThanOrEqualTo: safe.topAnchor, constant: 8), panel.bottomAnchor.constraint(lessThanOrEqualTo: view.keyboardLayoutGuide.topAnchor, constant: -8), panel.widthAnchor.constraint(lessThanOrEqualToConstant: width), preferredWidth, preferredHeight])
        panel.addSubview(scroll); scroll.translatesAutoresizingMaskIntoConstraints = false; scroll.keyboardDismissMode = .interactive
        NSLayoutConstraint.activate([scroll.leadingAnchor.constraint(equalTo: panel.leadingAnchor), scroll.trailingAnchor.constraint(equalTo: panel.trailingAnchor), scroll.topAnchor.constraint(equalTo: panel.topAnchor), scroll.bottomAnchor.constraint(equalTo: panel.bottomAnchor)])
        stack.axis = .vertical; stack.spacing = 12; stack.isLayoutMarginsRelativeArrangement = true; stack.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 20, leading: 20, bottom: 20, trailing: 20)
        scroll.addSubview(stack); stack.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor), stack.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor), stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor), stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor), stack.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor)])
        let swipe = UISwipeGestureRecognizer(target: self, action: #selector(swiped)); swipe.direction = .down; titleLabel.isUserInteractionEnabled = true; titleLabel.addGestureRecognizer(swipe)
        render()
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard state.form == "connection" else { return }
        let safe = view.safeAreaLayoutGuide.layoutFrame
        let fitting = stack.systemLayoutSizeFitting(CGSize(width: max(1, panel.bounds.width), height: UIView.layoutFittingCompressedSize.height), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel).height
        panelHeight?.constant = min(max(200, fitting), max(200, safe.height - 16))
        if let point = (parent as? PreludeViewController)?.editorPlugin.controller?.connectionPoint {
            let w = panel.bounds.width, h = panel.bounds.height
            let x = min(max(point.x + 12 + w / 2, safe.minX + 8 + w / 2), safe.maxX - 8 - w / 2)
            let y = min(max(point.y + 12 + h / 2, safe.minY + 8 + h / 2), safe.maxY - 8 - h / 2)
            centerX?.constant = x - safe.midX; centerY?.constant = y - safe.midY
        }
    }
    override func viewDidAppear(_ animated: Bool) { super.viewDidAppear(animated); UIAccessibility.post(notification: .screenChanged, argument: titleLabel) }
    override var keyCommands: [UIKeyCommand]? {
        let escape = UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(escapePressed)); escape.wantsPriorityOverSystemBehavior = true
        let back = UIKeyCommand(input: "[", modifierFlags: .command, action: #selector(backPressed))
        let save = UIKeyCommand(input: "\r", modifierFlags: .command, action: #selector(savePressed))
        return [escape, back, save]
    }
    override var canBecomeFirstResponder: Bool { true }
    override func accessibilityPerformEscape() -> Bool { perform(["kind": state.form == "connection" ? "escape" : "cancel"]); return true }
    @objc private func swiped() { perform(["kind": "cancel"]) }
    @objc func escapePressed() { perform(["kind": state.form == "connection" ? "escape" : "cancel"]) }
    @objc private func backPressed() { perform(["kind": "cancel"]) }
    @objc private func savePressed() { if saveButton?.isEnabled == true { perform(["kind": "commit"]) } }
    func invalidate() {
        invalidated = true; send = nil; pending = nil; deferred = nil; local.removeAll(); fields.removeAll()
        viewIfLoaded?.endEditing(true); presentedViewController?.dismiss(animated: false)
    }
    func apply(_ next: EditorFormsState) {
        guard !invalidated, state.sameSession(next), next.draft.draftRevision >= state.draft.draftRevision else { return }
        state = next
        if !next.draft.open { viewIfLoaded?.isHidden = true; return }
        if isViewLoaded { render() }
        flush()
    }
    private func value(_ key: String) -> String {
        switch key { case "setName": return state.draft.values?.name ?? ""; case "setId": return state.draft.values?.id ?? ""; case "setInputText": return state.draft.inputText ?? ""; default: return state.draft.outputText ?? "" }
    }
    func complete(_ id: String, _ result: EditorFormsResult) {
        guard !invalidated, let sent = pending, sent.id == id, state.sameSession(result.state) else { return }
        // Apply while the request is still pending: publications must not resend
        // an edit before its completion acknowledges the local buffer.
        apply(result.state)
        pending = nil
        if let field = sent.field, let text = sent.value {
            // A stale outcome never acknowledges text, even when it still appears on screen.
            if ["applied", "unchanged"].contains(result.status), local[field] == text, value(field) == text { local.removeValue(forKey: field) }
            if result.status == "stale" || result.status == "invalid" || result.status == "failed" { recovery = result.error ?? "The edit was not accepted. Your text is retained. Review it and retry, or Cancel." }
        } else if !["applied", "unchanged", "cancelled"].contains(result.status) { recovery = result.error ?? "The form changed. Review the current values and try again." }
        if !state.draft.open { return }
        if let action = deferred { deferred = nil; perform(action); return }
        render()
        // Retry stale edits only after an explicit Retry or another edit, avoiding an orphaned lock.
        if result.status == "applied" || result.status == "unchanged" { flush() }
    }
    private func emit(_ command: [String: Any], field: String? = nil, value: String? = nil) {
        guard !invalidated, pending == nil, state.draft.open else { return }
        var intent = state.draft.envelope; intent["command"] = command
        guard let request = send?(["form": state.form, "intent": intent]) else { recovery = "This action could not be sent. Try again or Cancel."; updateEnablement(); return }
        pending = (request, field, value); updateEnablement()
    }
    func perform(_ command: [String: Any]) {
        guard !invalidated else { return }
        let kind = command["kind"] as? String ?? ""
        let dismiss = kind == "cancel" || kind == "escape"
        if pending != nil { if dismiss { deferred = command }; return }
        if !dismiss && (!local.isEmpty || fields.values.contains(where: { $0.markedTextRange != nil })) { recovery = "Wait for your edits to be accepted, or correct the highlighted text."; updateEnablement(); return }
        emit(command)
    }
    private func flush() {
        guard !invalidated, pending == nil, recovery == nil, !state.draft.stale, !fields.values.contains(where: { $0.markedTextRange != nil }), let key = ["setName", "setId", "setInputText", "setOutputText"].first(where: { local[$0] != nil }), let text = local[key] else { updateEnablement(); return }
        guard text.utf16.count <= 10000 else { updateEnablement(); return }
        emit(["kind": key, "value": text], field: key, value: text)
    }
    @objc private func edited(_ field: UITextField) {
        guard let key = field.accessibilityIdentifier?.split(separator: ".").last.map(String.init) else { return }
        local[key] = field.text ?? ""; recovery = nil; flush(); updateEnablement()
    }
    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        if textField.markedTextRange != nil { return false }
        let key = textField.accessibilityIdentifier?.split(separator: ".").last.map(String.init)
        if key == "setInputText" || key == "setOutputText" {
            // Queue only the action, read current accepted text after the edit completion.
            if pending != nil || !local.isEmpty { recovery = "Wait for the port text to be accepted, then tap Add."; updateEnablement(); return false }
            perform(["kind": "addPort", "side": key == "setInputText" ? "input" : "output", "name": textField.text ?? ""])
        } else { textField.resignFirstResponder() }
        return false
    }
    private func label(_ text: String, error: Bool = false, title: Bool = false) -> UILabel {
        let l = UILabel(); l.text = text; l.numberOfLines = 0; l.font = .preferredFont(forTextStyle: title ? .headline : .body); l.adjustsFontForContentSizeCategory = true; l.textColor = error ? .systemRed : .label
        l.setContentCompressionResistancePriority(.required, for: .vertical); return l
    }
    @discardableResult private func button(_ title: String, id: String, enabled: Bool = true, destructive: Bool = false, action: @escaping () -> Void) -> UIButton {
        let b = UIButton(type: .system); var c = id == "save" ? UIButton.Configuration.filled() : UIButton.Configuration.gray(); c.cornerStyle = .capsule; c.title = title; if id != "save" { c.baseForegroundColor = destructive ? .systemRed : .label }; c.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 12, bottom: 10, trailing: 12); b.configuration = c
        b.titleLabel?.numberOfLines = 0; b.titleLabel?.lineBreakMode = .byWordWrapping; b.titleLabel?.adjustsFontForContentSizeCategory = true; b.titleLabel?.font = .preferredFont(forTextStyle: .body)
        b.role = destructive ? .destructive : .normal
        b.accessibilityIdentifier = "prelude.forms." + id; b.accessibilityLabel = title; b.isEnabled = enabled; b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        // A delayed callback from removed controls may not apply to a replacement revision.
        let revision = state.draft.draftRevision, draftId = state.draft.draftId
        b.addAction(UIAction { [weak self] _ in guard let self, !self.invalidated, self.state.draft.draftId == draftId, self.state.draft.draftRevision == revision else { return }; action() }, for: .touchUpInside)
        stack.addArrangedSubview(b); buttons.append(b); return b
    }
    private func field(_ title: String, key: String, enabled: Bool = true) {
        stack.addArrangedSubview(label(title))
        let f = fields[key] ?? UITextField()
        if fields[key] == nil { f.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true }
        fields[key] = f
        if f.markedTextRange == nil { f.text = local[key] ?? value(key) }
        f.borderStyle = .roundedRect; f.font = .preferredFont(forTextStyle: .body); f.adjustsFontForContentSizeCategory = true; f.autocapitalizationType = .none; f.autocorrectionType = .no; f.clearButtonMode = .whileEditing; f.returnKeyType = key.contains("Text") ? .done : .next
        f.accessibilityIdentifier = "prelude.forms." + key; f.accessibilityLabel = title; f.isEnabled = enabled && !state.draft.stale; f.delegate = self
        f.removeTarget(self, action: #selector(edited(_:)), for: .editingChanged); f.addTarget(self, action: #selector(edited(_:)), for: .editingChanged)
        stack.addArrangedSubview(f)
    }
    private func choose(_ title: String, rows: [(String, String)], selected: String?, action: @escaping (String) -> Void) {
        guard pending == nil, local.isEmpty, !state.draft.stale else { return }
        let revision = state.draft.draftRevision, id = state.draft.draftId
        let picker = EditorFormsChoicesController(title: title, rows: rows, selected: selected) { [weak self] value in
            guard let self, !self.invalidated, self.state.draft.draftId == id, self.state.draft.draftRevision == revision else { return }; action(value)
        }
        // This is a transient chooser, not an independent feature navigation stack.
        present(UINavigationController(rootViewController: picker), animated: true)
    }
    private func render() {
        guard isViewLoaded, !invalidated else { return }
        if fields.values.contains(where: { $0.markedTextRange != nil }) { updateEnablement(); return }
        let focused = fields.first { $0.value.isFirstResponder }?.key
        let selection = focused.flatMap { fields[$0]?.selectedTextRange }.flatMap { range -> (Int, Int)? in guard let f = focused.flatMap({ fields[$0] }) else { return nil }; return (f.offset(from: f.beginningOfDocument, to: range.start), f.offset(from: f.beginningOfDocument, to: range.end)) }
        // Keep input views in the hierarchy while rearranging the form so an
        // acknowledged keystroke does not tear down the keyboard/input session.
        let inputViews = Set(fields.values.map(ObjectIdentifier.init))
        stack.arrangedSubviews.forEach { stack.removeArrangedSubview($0); if !inputViews.contains(ObjectIdentifier($0)) { $0.removeFromSuperview() } }; buttons.removeAll(); saveButton = nil
        titleLabel.text = state.form == "element" ? (state.draft.mode == "edit" ? "Edit Element" : "Add Element") : state.form == "connection" ? "Connections" : "Edit Process"
        titleLabel.font = .preferredFont(forTextStyle: .title2); titleLabel.adjustsFontForContentSizeCategory = true; titleLabel.numberOfLines = 0; titleLabel.accessibilityTraits = .header; stack.addArrangedSubview(titleLabel)
        if state.form == "connection" {
            titleLabel.text = "\(state.draft.source?.name ?? "Source") → \(state.draft.target?.name ?? "Target")"; titleLabel.font = .preferredFont(forTextStyle: .headline)
            let close = button("Close", id: "cancel") { [weak self] in self?.perform(["kind": "cancel"]) }
            close.configuration = EditorAppearance.closeConfiguration(); close.widthAnchor.constraint(equalToConstant: 44).isActive = true
            stack.removeArrangedSubview(titleLabel); stack.removeArrangedSubview(close)
            let header = UIStackView(arrangedSubviews: [titleLabel, close]); header.axis = .horizontal; header.spacing = 8; header.alignment = .center; stack.addArrangedSubview(header)
        } else { button("Cancel", id: "cancel") { [weak self] in self?.perform(["kind": "cancel"]) } }
        switch state.form { case "element": renderElement(); case "connection": renderConnection(); default: renderProcess() }
        for field in fields.values where !stack.arrangedSubviews.contains(field) { field.removeFromSuperview() }
        for key in state.draft.fieldErrors.keys.sorted() { stack.addArrangedSubview(label(state.draft.fieldErrors[key]!, error: true)) }
        message.numberOfLines = 0; message.font = .preferredFont(forTextStyle: .body); message.adjustsFontForContentSizeCategory = true; message.textColor = .systemRed; message.accessibilityIdentifier = "prelude.forms.validation"; stack.addArrangedSubview(message)
        button("Retry edits", id: "retry", enabled: !local.isEmpty && !state.draft.stale) { [weak self] in self?.recovery = nil; self?.flush() }
        if state.form != "connection" { saveButton = button("Save", id: "save", enabled: state.draft.canCommit == true) { [weak self] in self?.perform(["kind": "commit"]) } }
        updateEnablement()
        if let focused, let f = fields[focused], f.window != nil, f.isEnabled { f.becomeFirstResponder(); if let selection, let start = f.position(from: f.beginningOfDocument, offset: selection.0), let end = f.position(from: f.beginningOfDocument, offset: selection.1) { f.selectedTextRange = f.textRange(from: start, to: end) } }
    }
    private func updateEnablement() {
        let oversized = local.contains { $0.value.utf16.count > 10000 }
        message.text = oversized ? "This text is too long. Shorten it to continue, or Cancel." : recovery
        message.isHidden = message.text == nil
        let waiting = pending != nil || !local.isEmpty || fields.values.contains { $0.markedTextRange != nil }
        for b in buttons {
            let id = b.accessibilityIdentifier ?? ""
            if id == "prelude.forms.cancel" { b.isEnabled = true }
            else if id == "prelude.forms.retry" { b.isHidden = recovery == nil && !oversized; b.isEnabled = !oversized && !local.isEmpty && pending == nil && !state.draft.stale }
            else if waiting || state.draft.stale { b.isEnabled = false }
        }
        saveButton?.isEnabled = state.draft.canCommit == true && !waiting && recovery == nil
    }
    private func renderElement() {
        guard let v = state.draft.values else { return }
        field("Name", key: "setName"); field("ID", key: "setId")
        if let linked = state.draft.linkedType {
            stack.addArrangedSubview(label("Linked to \(linked.name). Unlink applies immediately and survives Cancel."))
            button("Unlink", id: "unlink") { [weak self] in self?.perform(["kind": "unlink"]) }
        }
        button("Kind: \(v.type)", id: "kind", enabled: state.draft.linkedType == nil) { [weak self] in guard let self else { return }; self.choose("Kind", rows: (self.state.draft.legalKinds ?? []).map { ($0, $0.capitalized) }, selected: self.state.draft.values?.type) { [weak self] in self?.perform(["kind": "setKind", "value": $0]) } }
        let parent = state.draft.parents?.first { $0.id == v.parentId }?.name ?? v.parentId ?? "Top level"
        button("Place inside: \(parent)", id: "parent") { [weak self] in guard let self else { return }; self.choose("Place inside", rows: [("", "Top level")] + (self.state.draft.parents ?? []).map { ($0.id, $0.name) }, selected: self.state.draft.values?.parentId) { [weak self] in self?.perform(["kind": "setParent", "parentId": $0.isEmpty ? NSNull() : $0 as Any]) } }
        if state.draft.isContainer == true {
            stack.addArrangedSubview(label("Members — changes apply immediately and survive Cancel", title: true))
            if state.draft.members?.isEmpty == true { stack.addArrangedSubview(label("No members")) }
            for m in state.draft.members ?? [] { button("Remove member: \(m.name)", id: "member.remove.\(m.id)", destructive: true) { [weak self] in self?.perform(["kind": "moveMember", "memberId": m.id, "intoContainer": false]) } }
            let chosen = state.draft.addableMembers?.first { $0.id == state.draft.memberToAdd }
            button("Member to add: \(chosen?.name ?? "Choose an element")", id: "member.choose") { [weak self] in guard let self else { return }; self.choose("Add member", rows: (self.state.draft.addableMembers ?? []).map { ($0.id, $0.name) }, selected: self.state.draft.memberToAdd) { [weak self] in self?.perform(["kind": "setMemberToAdd", "value": $0]) } }
            button("Add member", id: "member.add", enabled: chosen != nil) { [weak self] in guard let self, let id = self.state.draft.memberToAdd, !id.isEmpty else { return }; self.perform(["kind": "moveMember", "memberId": id, "intoContainer": true]) }
        }
        if state.draft.supportsIO == true {
            for side in ["input", "output"] {
                stack.addArrangedSubview(label(side == "input" ? "Inputs" : "Outputs", title: true))
                let ports = side == "input" ? v.inputs : v.outputs
                if ports.isEmpty { stack.addArrangedSubview(label("None")) }
                for name in ports { button("Remove \(side): \(name)", id: "\(side).remove.\(name)", enabled: state.draft.linkedType == nil, destructive: true) { [weak self] in self?.perform(["kind": "removePort", "side": side, "name": name]) } }
                let key = side == "input" ? "setInputText" : "setOutputText"
                field("New \(side)", key: key, enabled: state.draft.linkedType == nil)
                button("Add \(side)", id: "\(side).add", enabled: state.draft.linkedType == nil && !value(key).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) { [weak self] in guard let self else { return }; self.perform(["kind": "addPort", "side": side, "name": self.value(key)]) }
            }
        }
    }
    private func renderConnection() {
        let s = state.draft
        let hint = label("Tap ports to connect · Tap a wire to disconnect"); hint.font = .preferredFont(forTextStyle: .caption1); hint.textColor = .secondaryLabel; stack.addArrangedSubview(hint)
        let bay = EditorPatchBay()
        bay.accessibilityIdentifier = "prelude.forms.patch-bay"
        func ports(_ side: String) -> [(String, UIButton)] {
            if s.driverSide == side {
                let endpoint = side == "out" ? s.source : s.target
                let b = button(endpoint?.name ?? "Driver", id: "driver." + side, enabled: false) {}
                stack.removeArrangedSubview(b); b.removeFromSuperview(); return [("\u{0}driver", b)]
            }
            return (side == "out" ? s.outputs ?? [] : s.inputs ?? []).map { port in
                let b = button(port.name, id: "\(side).\(port.name)") { [weak self] in self?.perform(["kind": "selectPort", "side": side, "name": port.name]) }
                if port.armed { b.configuration?.baseBackgroundColor = .tertiarySystemFill; b.configuration?.baseForegroundColor = .tintColor; b.accessibilityTraits.insert(.selected) }
                if port.undeclared { b.tintColor = .systemRed }
                b.accessibilityLabel = "\(side == "out" ? "Output" : "Input") \(port.name), \(port.wireCount) connections"
                stack.removeArrangedSubview(b); b.removeFromSuperview(); return (port.name, b)
            }
        }
        bay.configure(outputs: ports("out"), inputs: ports("in"), connections: s.connections ?? [], driverSide: s.driverSide)
        let revision = s.draftRevision
        bay.remove = { [weak self] pair in guard let self, self.state.draft.draftRevision == revision else { return }; self.perform(["kind": "removePair", "outputName": pair.outputName, "inputName": pair.inputName]) }
        stack.addArrangedSubview(bay)
        // Explicit wire controls remain accessible with VoiceOver and a keyboard.
        for pair in s.connections ?? [] {
            let b = button("Disconnect \(pair.outputName) → \(pair.inputName)", id: "pair.\(pair.outputName).\(pair.inputName)", destructive: true) { [weak self] in self?.perform(["kind": "removePair", "outputName": pair.outputName, "inputName": pair.inputName]) }
            stack.removeArrangedSubview(b); b.removeFromSuperview(); bay.addWireControl(b, pair: pair)
        }
    }
    private func renderProcess() {
        let s = state.draft, rows = s.rows ?? []
        stack.addArrangedSubview(label("Ordered steps", title: true))
        for (i, row) in rows.enumerated() {
            let name = s.choices?.first { $0.id == row.id }?.name ?? row.container?.name ?? (row.id.isEmpty ? "Choose element" : row.id)
            let stepButton = button("\(i + 1). \(name)", id: "step.\(i)") { [weak self] in guard let self else { return }; self.choose("Step \(i + 1)", rows: [("", "Choose element")] + (self.state.draft.choices ?? []).map { ($0.id, $0.name) }, selected: row.id) { [weak self] in self?.perform(["kind": "setStep", "occurrence": i, "elementId": $0]) } }
            if let issue = row.issue { stack.addArrangedSubview(label(issue == "missing" ? "Missing element: \(row.id). Choose an available element or remove this step." : issue == "container" ? "Legacy \(row.container?.type ?? "container"): expand into its elements." : issue == "adjacent-repeat" ? "Choose a different element from the preceding step." : "Choose an element for this step.", error: true)) }
            if let c = row.container { button(c.memberCount == 0 ? "Remove empty container" : "Expand into \(c.memberCount) elements", id: "expand.\(i)") { [weak self] in self?.perform(["kind": "expandStep", "occurrence": i]) } }
            let upButton = button("Move step \(i + 1) up", id: "up.\(i)", enabled: i > 0) { [weak self] in self?.perform(["kind": "moveStep", "occurrence": i, "to": i - 1]) }
            let downButton = button("Move step \(i + 1) down", id: "down.\(i)", enabled: i + 1 < rows.count) { [weak self] in self?.perform(["kind": "moveStep", "occurrence": i, "to": i + 1]) }
            let removeButton = button("Remove step \(i + 1)", id: "remove.\(i)", enabled: rows.count > 2, destructive: true) { [weak self] in self?.perform(["kind": "removeStep", "occurrence": i]) }
            let rowStack = UIStackView(); rowStack.axis = .horizontal; rowStack.spacing = 4; rowStack.alignment = .center
            for b in [stepButton, upButton, downButton, removeButton] { stack.removeArrangedSubview(b); b.removeFromSuperview(); rowStack.addArrangedSubview(b) }
            for (b, symbol) in [(upButton, "arrow.up"), (downButton, "arrow.down"), (removeButton, "minus.circle")] { b.configuration = .plain(); b.setTitle(nil, for: .normal); b.setImage(UIImage(systemName: symbol), for: .normal); b.widthAnchor.constraint(equalToConstant: 44).isActive = true }
            stack.addArrangedSubview(rowStack)
        }
        button("Add Step", id: "step.add") { [weak self] in self?.perform(["kind": "addStep"]) }
        let arrow = UISwitch(); arrow.isOn = s.arrow == true; arrow.isEnabled = !s.stale; arrow.accessibilityIdentifier = "prelude.forms.arrow"; arrow.accessibilityLabel = "Show arrowheads"
        let revision = s.draftRevision
        arrow.addAction(UIAction { [weak self, weak arrow] _ in guard let self, let arrow, self.state.draft.draftRevision == revision else { return }; self.perform(["kind": "setArrow", "value": arrow.isOn]) }, for: .valueChanged)
        stack.addArrangedSubview(label("Show arrowheads")); stack.addArrangedSubview(arrow)
        button("Delete Process", id: "delete", destructive: true) { [weak self] in self?.perform(["kind": "delete"]) }
    }
}

private final class EditorFormsChoicesController: UITableViewController, UISearchResultsUpdating {
    private let rows: [(String, String)], selected: String?, choose: (String) -> Void
    private var filtered: [(String, String)]
    init(title: String, rows: [(String, String)], selected: String?, choose: @escaping (String) -> Void) { self.rows = rows; filtered = rows; self.selected = selected; self.choose = choose; super.init(style: .insetGrouped); self.title = title }
    required init?(coder: NSCoder) { fatalError("init(coder:) is unavailable") }
    override func viewDidLoad() { super.viewDidLoad(); let search = UISearchController(searchResultsController: nil); search.searchResultsUpdater = self; navigationItem.searchController = search; navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) }); tableView.rowHeight = UITableView.automaticDimension; tableView.estimatedRowHeight = 60 }
    func updateSearchResults(for searchController: UISearchController) { let query = searchController.searchBar.text ?? ""; filtered = query.isEmpty ? rows : rows.filter { $0.1.localizedCaseInsensitiveContains(query) }; tableView.reloadData() }
    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { filtered.count }
    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell { let cell = UITableViewCell(style: .default, reuseIdentifier: nil); cell.textLabel?.text = filtered[indexPath.row].1; cell.textLabel?.numberOfLines = 0; cell.textLabel?.font = .preferredFont(forTextStyle: .body); cell.textLabel?.adjustsFontForContentSizeCategory = true; cell.accessoryType = filtered[indexPath.row].0 == selected ? .checkmark : .none; return cell }
    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) { let value = filtered[indexPath.row].0; dismiss(animated: true) { [choose] in choose(value) } }
}

/// The original output → input patch bay, using native port buttons and tappable wires.
private final class EditorPatchBay: UIView, UIGestureRecognizerDelegate {
    var remove: ((EditorFormsPair) -> Void)?
    private var outputs: [(String, UIButton)] = [], inputs: [(String, UIButton)] = [], pairs: [EditorFormsPair] = []
    private var wireControls: [(UIButton, EditorFormsPair)] = []
    private var wirePaths: [(CGPath, EditorFormsPair)] = []
    private var driverSide: String?
    private let wires = CAShapeLayer(), outputHeading = UILabel(), inputHeading = UILabel()
    override init(frame: CGRect) {
        super.init(frame: frame); layer.addSublayer(wires); wires.fillColor = UIColor.clear.cgColor; wires.strokeColor = UIColor.systemBlue.cgColor; wires.lineWidth = 2
        outputHeading.text = "Outputs"; inputHeading.text = "Inputs"
        for heading in [outputHeading, inputHeading] { heading.font = .preferredFont(forTextStyle: .caption1); heading.textColor = .secondaryLabel; addSubview(heading) }
        inputHeading.textAlignment = .right
        let tap = UITapGestureRecognizer(target: self, action: #selector(tapWire(_:))); tap.delegate = self; addGestureRecognizer(tap)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) unavailable") }
    func configure(outputs: [(String, UIButton)], inputs: [(String, UIButton)], connections: [EditorFormsPair], driverSide: String?) {
        self.outputs = outputs; self.inputs = inputs; pairs = connections; self.driverSide = driverSide
        for (_, button) in outputs + inputs { addSubview(button) }
        heightAnchor.constraint(equalToConstant: CGFloat(max(1, max(outputs.count, inputs.count))) * 52 + 28).isActive = true
    }
    func addWireControl(_ button: UIButton, pair: EditorFormsPair) {
        // The visible wire's midpoint is the native disconnect button's hit target.
        button.configuration = .plain(); button.setTitle(nil, for: .normal); button.setImage(UIImage(systemName: "circle.fill"), for: .normal)
        button.setPreferredSymbolConfiguration(UIImage.SymbolConfiguration(pointSize: 6), forImageIn: .normal)
        addSubview(button); wireControls.append((button, pair))
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        let portWidth = max(70, (bounds.width - 86) / 2)
        outputHeading.frame = CGRect(x: 0, y: 0, width: portWidth, height: 22); inputHeading.frame = CGRect(x: bounds.width - portWidth, y: 0, width: portWidth, height: 22)
        for (column, x) in [(outputs, CGFloat(0)), (inputs, bounds.width - portWidth)] {
            for (i, row) in column.enumerated() { row.1.frame = CGRect(x: x, y: 28 + CGFloat(i) * 52, width: portWidth, height: 44) }
        }
        let path = UIBezierPath()
        func ends(_ pair: EditorFormsPair) -> (CGPoint, CGPoint)? {
            guard let out = outputs.first(where: { $0.0 == (driverSide == "out" ? "\u{0}driver" : pair.outputName) })?.1,
                  let input = inputs.first(where: { $0.0 == (driverSide == "in" ? "\u{0}driver" : pair.inputName) })?.1 else { return nil }
            return (CGPoint(x: out.frame.maxX, y: out.frame.midY), CGPoint(x: input.frame.minX, y: input.frame.midY))
        }
        wirePaths = []
        for pair in pairs { if let (a, b) = ends(pair) { let wire = UIBezierPath(); wire.move(to: a); let mid = (a.x + b.x) / 2; wire.addCurve(to: b, controlPoint1: CGPoint(x: mid, y: a.y), controlPoint2: CGPoint(x: mid, y: b.y)); path.append(wire); wirePaths.append((wire.cgPath.copy(strokingWithWidth: 22, lineCap: .round, lineJoin: .round, miterLimit: 0), pair)) } }
        wires.path = path.cgPath
        for (button, pair) in wireControls { if let (a, b) = ends(pair) { button.frame = CGRect(x: (a.x + b.x) / 2 - 16, y: (a.y + b.y) / 2 - 22, width: 32, height: 44) } }
    }
    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        var target = touch.view
        while let view = target, view !== self { if view is UIControl { return false }; target = view.superview }
        return true
    }
    @objc private func tapWire(_ gesture: UITapGestureRecognizer) { let point = gesture.location(in: self); if let pair = wirePaths.first(where: { $0.0.contains(point) })?.1 { remove?(pair) } }

}
