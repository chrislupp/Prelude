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

/// Presentation and composing buffers only. All validation/transactions use the root TS drafts.
///
/// The form is a list in a sheet, as the system presents an editing task on an
/// iPhone: the title and its Cancel and Save in the sheet's navigation bar, the
/// fields as list rows. `PreludeEditorFormsPlugin` presents it through
/// `makeSheet()`; nothing here draws its own panel.
final class PreludeEditorFormsController: UIViewController, UITextFieldDelegate, UITableViewDelegate, UISheetPresentationControllerDelegate {
    private(set) var state: EditorFormsState
    var send: (([String: Any]) -> String?)?
    /// Called once the sheet has settled at a height: shown, moved to another detent, or
    /// resized with the window. The plugin reads the sheet's frame and tells the page.
    var sheetSettled: (() -> Void)?
    private let table = UITableView(frame: .zero, style: .insetGrouped)
    private lazy var source = EditorFormsDataSource(tableView: table) { [weak self] _, _, id in self?.cells[id] ?? UITableViewCell() }
    private let message = UILabel()
    private var fields: [String: UITextField] = [:], local: [String: String] = [:]
    private var cells: [String: UITableViewCell] = [:]
    private var sections: [EditorFormsSection] = []
    private var pending: (id: String, field: String?, value: String?)?
    private var deferred: [String: Any]?
    private var invalidated = false
    private var recovery: String?
    private var buttons: [UIButton] = []
    /// The fields whose validation has earned the right to show: a message
    /// appears only once its field has been edited, or a commit was attempted.
    private var touched = Set<String>()
    private var revealAll = false
    private var statusShown = false
    private lazy var cancelItem: UIBarButtonItem = {
        let item = UIBarButtonItem(systemItem: state.form == "connection" ? .done : .cancel, primaryAction: UIAction { [weak self] _ in self?.perform(["kind": "cancel"]) })
        item.accessibilityIdentifier = "prelude.forms.cancel"
        // The connection form's Done is its primary action: the accent with that accent's own
        // ink on the glyph, as Home's New is drawn, not the system's white
        if state.form == "connection", #available(iOS 26.0, *) {
            let done = UIBarButtonItem(image: UIImage(systemName: "checkmark")?.withTintColor(EditorAppearance.onAccent, renderingMode: .alwaysOriginal),
                                       primaryAction: UIAction { [weak self] _ in self?.perform(["kind": "cancel"]) })
            done.style = .prominent; done.tintColor = EditorAppearance.accentFill
            done.accessibilityLabel = "Done"; done.accessibilityIdentifier = "prelude.forms.cancel"
            return done
        }
        return item
    }()
    /// The primary action in the app's accent with that accent's own ink, as the editor's
    /// primary buttons are: the system's prominent item draws its title white whatever it is
    /// given, and white on the dark appearance's light accent is under 2:1.
    private lazy var saveButton: UIButton = {
        var config = EditorAppearance.primaryButton(); config.cornerStyle = .capsule
        config.title = state.draft.mode == "add" ? "Add" : "Save"
        config.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 16, bottom: 10, trailing: 16)
        config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = .preferredFont(forTextStyle: .headline); return a }
        let button = UIButton(configuration: config, primaryAction: UIAction { [weak self] _ in self?.savePressed() })
        button.accessibilityIdentifier = "prelude.forms.save.button"
        return button
    }()
    private lazy var saveItem: UIBarButtonItem = {
        let item = UIBarButtonItem(customView: saveButton)
        item.title = saveButton.configuration?.title; item.accessibilityIdentifier = "prelude.forms.save"
        if #available(iOS 26.0, *) { item.hidesSharedBackground = true }
        return item
    }()
    init(state: EditorFormsState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) is unavailable") }

    /// The sheet this form is shown in: a navigation bar for its title and
    /// actions, a medium detent that leaves the diagram in view above it, and the
    /// system's own background and grabber.
    func makeSheet() -> UINavigationController {
        let nav = UINavigationController(rootViewController: self)
        nav.modalPresentationStyle = .pageSheet
        nav.view.tintColor = EditorAppearance.accent
        nav.presentationController?.delegate = self
        if let sheet = nav.sheetPresentationController {
            sheet.detents = [.medium(), .large()]
            sheet.selectedDetentIdentifier = .medium
            sheet.prefersGrabberVisible = true
            // The diagram above a medium sheet stays undimmed; the plugin blocks it instead.
            sheet.largestUndimmedDetentIdentifier = .medium
            sheet.prefersScrollingExpandsWhenScrolledToEdge = true
            sheet.prefersEdgeAttachedInCompactHeight = true
        }
        return nav
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.accessibilityViewIsModal = true
        navigationItem.leftBarButtonItem = cancelItem
        if state.form != "connection" { navigationItem.rightBarButtonItem = saveItem }
        navigationItem.largeTitleDisplayMode = .never
        table.backgroundColor = .clear
        table.delegate = self; table.keyboardDismissMode = .interactive
        table.rowHeight = UITableView.automaticDimension; table.estimatedRowHeight = 44
        table.sectionHeaderTopPadding = 0; table.sectionFooterHeight = 0
        table.accessibilityIdentifier = "prelude.forms.sheet"
        view.addSubview(table); table.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([table.leadingAnchor.constraint(equalTo: view.leadingAnchor), table.trailingAnchor.constraint(equalTo: view.trailingAnchor), table.topAnchor.constraint(equalTo: view.topAnchor), table.bottomAnchor.constraint(equalTo: view.bottomAnchor)])
        message.numberOfLines = 0; message.font = .preferredFont(forTextStyle: .footnote); message.adjustsFontForContentSizeCategory = true; message.textColor = .systemRed; message.accessibilityIdentifier = "prelude.forms.validation"
        render()
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        // The sheet takes the keyboard from the web view, so Escape and Command-Return reach the form.
        if !fields.values.contains(where: { $0.isFirstResponder }) { becomeFirstResponder() }
        UIAccessibility.post(notification: .screenChanged, argument: navigationController?.navigationBar ?? view)
        sheetSettled?()
    }
    /// Pulled to the other detent. The sheet animates there from its new frame, so the frame
    /// is read now and once more after the animation, in case the system set it late.
    func sheetPresentationControllerDidChangeSelectedDetentIdentifier(_ sheetPresentationController: UISheetPresentationController) {
        sheetSettled?()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in self?.sheetSettled?() }
    }
    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: nil) { [weak self] _ in self?.sheetSettled?() }
    }
    override var keyCommands: [UIKeyCommand]? {
        let escape = UIKeyCommand(title: "Cancel", action: #selector(escapePressed), input: UIKeyCommand.inputEscape); escape.wantsPriorityOverSystemBehavior = true
        let back = UIKeyCommand(input: "[", modifierFlags: .command, action: #selector(backPressed))
        var commands = [escape, back]
        if state.form != "connection" {
            let save = UIKeyCommand(title: saveItem.title ?? "Save", action: #selector(savePressed), input: "\r", modifierFlags: .command); save.wantsPriorityOverSystemBehavior = true
            commands.append(save)
        }
        return commands
    }
    override var canBecomeFirstResponder: Bool { true }
    override func accessibilityPerformEscape() -> Bool { escapePressed(); return true }
    @objc func escapePressed() { perform(["kind": state.form == "connection" ? "escape" : "cancel"]) }
    @objc private func backPressed() { perform(["kind": "cancel"]) }
    /// Command-Return and the bar's Save: commits only what the draft accepts,
    /// and otherwise shows every field's message so the user sees why not.
    @objc func savePressed() {
        guard state.form != "connection" else { return }
        if saveItem.isEnabled { perform(["kind": "commit"]); return }
        if !revealAll { revealAll = true; render() }
    }
    var isSaveEnabled: Bool { saveItem.isEnabled }

    // A pull down or a tap outside a large sheet is a Cancel, which the draft decides.
    func presentationControllerShouldDismiss(_ presentationController: UIPresentationController) -> Bool { false }
    func presentationControllerDidAttemptToDismiss(_ presentationController: UIPresentationController) { perform(["kind": "cancel"]) }

    func invalidate() {
        invalidated = true; send = nil; sheetSettled = nil; pending = nil; deferred = nil; local.removeAll()
        viewIfLoaded?.endEditing(true); fields.removeAll()
    }
    func apply(_ next: EditorFormsState) {
        guard !invalidated, state.sameSession(next), next.draft.draftRevision >= state.draft.draftRevision else { return }
        state = next
        if !next.draft.open { return }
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
        switch command["kind"] as? String {
        case "setName": touched.formUnion(["name", "id"])
        case "setId": touched.insert("id")
        case "setKind": touched.insert("type")
        case "setParent": touched.insert("parentId")
        case "setStep", "removeStep", "moveStep", "addStep", "expandStep": touched.insert("steps")
        default: break
        }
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
            if pending != nil || !local.isEmpty { recovery = "Wait for the port text to be accepted, then add it."; updateEnablement(); return false }
            perform(["kind": "addPort", "side": key == "setInputText" ? "input" : "output", "name": textField.text ?? ""])
        } else { textField.resignFirstResponder(); becomeFirstResponder() }
        return false
    }

    // MARK: Rows

    private static let kindNames = ["explicit": "Explicit Discipline", "implicit": "Implicit Discipline", "solver": "Solver", "driver": "Driver", "datablock": "Datablock", "group": "Group", "partition": "Partition"]
    static func kindName(_ kind: String) -> String { kindNames[kind] ?? kind.capitalized }
    static func monoFont(_ style: UIFont.TextStyle = .body) -> UIFont {
        UIFontMetrics(forTextStyle: style).scaledFont(for: .monospacedSystemFont(ofSize: UIFont.preferredFont(forTextStyle: style, compatibleWith: UITraitCollection(preferredContentSizeCategory: .large)).pointSize, weight: .regular))
    }
    private func cell(_ id: String, build: (UITableViewCell) -> Void = { _ in }) -> UITableViewCell {
        if let c = cells[id] { return c }
        let c = UITableViewCell(style: .default, reuseIdentifier: nil); c.selectionStyle = .none; build(c); cells[id] = c; return c
    }
    /// Binds a control's action to the revision it was drawn for: a delayed
    /// callback from a replaced revision does nothing.
    private func bind(_ b: UIButton, _ id: String, enabled: Bool = true, action: @escaping () -> Void) {
        b.accessibilityIdentifier = "prelude.forms." + id; b.isEnabled = enabled
        let revision = state.draft.draftRevision, draftId = state.draft.draftId
        b.removeAction(identifiedBy: UIAction.Identifier("prelude.forms.bound"), for: .touchUpInside)
        b.addAction(UIAction(identifier: UIAction.Identifier("prelude.forms.bound")) { [weak self] _ in guard let self, !self.invalidated, self.state.draft.draftId == draftId, self.state.draft.draftRevision == revision else { return }; action() }, for: .touchUpInside)
        buttons.append(b)
    }
    /// A guarded menu choice, bound to the revision it was drawn for.
    private func choice(_ title: String, value: String, selected: Bool, run: @escaping (String) -> Void) -> UIAction {
        let revision = state.draft.draftRevision, draftId = state.draft.draftId
        return UIAction(title: title, state: selected ? .on : .off) { [weak self] _ in guard let self, !self.invalidated, self.state.draft.draftId == draftId, self.state.draft.draftRevision == revision else { return }; run(value) }
    }
    /// A text row: its label on the leading side, the field filling the rest.
    private func fieldRow(_ title: String, key: String, placeholder: String? = nil, mono: Bool = false, enabled: Bool = true) -> String {
        let id = "field." + key
        let f = fields[key] ?? UITextField()
        let c = cell(id) { c in
            let label = UILabel(); label.tag = 1; label.font = .preferredFont(forTextStyle: .body); label.adjustsFontForContentSizeCategory = true
            label.setContentHuggingPriority(.required, for: .horizontal); label.setContentCompressionResistancePriority(.required, for: .horizontal)
            f.setContentHuggingPriority(.defaultLow, for: .horizontal)
            let row = UIStackView(arrangedSubviews: [label, f]); row.spacing = 12; row.alignment = .center
            c.contentView.addSubview(row); row.translatesAutoresizingMaskIntoConstraints = false
            let m = c.contentView.layoutMarginsGuide
            NSLayoutConstraint.activate([row.leadingAnchor.constraint(equalTo: m.leadingAnchor), row.trailingAnchor.constraint(equalTo: m.trailingAnchor), row.topAnchor.constraint(equalTo: c.contentView.topAnchor), row.bottomAnchor.constraint(equalTo: c.contentView.bottomAnchor), f.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)])
        }
        fields[key] = f
        if let label = c.contentView.viewWithTag(1) as? UILabel { label.text = title; label.isHidden = title.isEmpty }
        if f.markedTextRange == nil { let text = local[key] ?? value(key); if f.text != text { f.text = text } }
        f.font = mono ? Self.monoFont() : .preferredFont(forTextStyle: .body); f.adjustsFontForContentSizeCategory = true
        f.placeholder = placeholder; f.textAlignment = title.isEmpty ? .natural : .right
        f.autocapitalizationType = .none; f.autocorrectionType = .no; f.spellCheckingType = .no; f.clearButtonMode = .whileEditing; f.returnKeyType = key.contains("Text") ? .done : .next
        f.accessibilityIdentifier = "prelude.forms." + key; f.accessibilityLabel = title.isEmpty ? placeholder : title; f.isEnabled = enabled && !state.draft.stale; f.delegate = self
        f.removeTarget(self, action: #selector(edited(_:)), for: .editingChanged); f.addTarget(self, action: #selector(edited(_:)), for: .editingChanged)
        return id
    }
    /// A value row that opens a menu: its label leading, the current value and a
    /// pop-up chevron trailing. The whole row is the button.
    private func menuRow(_ id: String, title: String, value: String, enabled: Bool = true, accessibility: String? = nil, menu: @escaping () -> [UIMenuElement]) -> String {
        let c = cell(id) { c in
            let b = UIButton(type: .system); b.tag = 2
            var config = UIButton.Configuration.plain(); config.image = UIImage(systemName: "chevron.up.chevron.down", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote, scale: .small))
            config.imagePlacement = .trailing; config.imagePadding = 4; config.contentInsets = .zero; config.titleLineBreakMode = .byTruncatingTail
            b.configuration = config; b.contentHorizontalAlignment = .trailing; b.showsMenuAsPrimaryAction = true
            let label = UILabel(); label.tag = 1; label.font = .preferredFont(forTextStyle: .body); label.adjustsFontForContentSizeCategory = true; label.isUserInteractionEnabled = false; label.isAccessibilityElement = false
            label.setContentHuggingPriority(.required, for: .horizontal); label.setContentCompressionResistancePriority(.required, for: .horizontal)
            c.contentView.addSubview(b); c.contentView.addSubview(label)
            for v in [b, label] { v.translatesAutoresizingMaskIntoConstraints = false }
            let m = c.contentView.layoutMarginsGuide
            NSLayoutConstraint.activate([b.leadingAnchor.constraint(equalTo: m.leadingAnchor), b.trailingAnchor.constraint(equalTo: m.trailingAnchor), b.topAnchor.constraint(equalTo: c.contentView.topAnchor), b.bottomAnchor.constraint(equalTo: c.contentView.bottomAnchor), b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
                                         label.leadingAnchor.constraint(equalTo: m.leadingAnchor), label.centerYAnchor.constraint(equalTo: c.contentView.centerYAnchor)])
        }
        guard let b = c.contentView.viewWithTag(2) as? UIButton, let label = c.contentView.viewWithTag(1) as? UILabel else { return id }
        label.text = title
        var config = b.configuration ?? .plain()
        var text = AttributedString(value); text.font = .preferredFont(forTextStyle: .body); config.attributedTitle = text
        config.baseForegroundColor = .secondaryLabel; b.configuration = config
        // Leave room for the label: the value truncates rather than running under it.
        b.configuration?.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: label.intrinsicContentSize.width + 12, bottom: 0, trailing: 0)
        b.accessibilityLabel = accessibility ?? title; b.accessibilityValue = value
        b.menu = UIMenu(children: menu())
        bind(b, id, enabled: enabled) {}
        return id
    }
    /// A tappable list row that performs one action, in the tint or in red.
    private func actionRow(_ id: String, title: String, destructive: Bool = false, enabled: Bool = true, action: @escaping () -> Void) -> String {
        let c = cell(id) { c in
            let b = UIButton(type: .system); b.tag = 2; var config = UIButton.Configuration.plain(); config.contentInsets = .zero; config.titleAlignment = .leading; b.configuration = config; b.contentHorizontalAlignment = .leading
            c.contentView.addSubview(b); b.translatesAutoresizingMaskIntoConstraints = false
            let m = c.contentView.layoutMarginsGuide
            NSLayoutConstraint.activate([b.leadingAnchor.constraint(equalTo: m.leadingAnchor), b.trailingAnchor.constraint(equalTo: m.trailingAnchor), b.topAnchor.constraint(equalTo: c.contentView.topAnchor), b.bottomAnchor.constraint(equalTo: c.contentView.bottomAnchor), b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)])
        }
        guard let b = c.contentView.viewWithTag(2) as? UIButton else { return id }
        var text = AttributedString(title); text.font = .preferredFont(forTextStyle: .body)
        b.configuration?.attributedTitle = text; b.configuration?.baseForegroundColor = destructive ? .systemRed : nil
        b.role = destructive ? .destructive : .normal; b.accessibilityLabel = title
        bind(b, id, enabled: enabled, action: action)
        return id
    }
    /// A port or member: its name, removable by the trailing button or a swipe.
    private func itemRow(_ id: String, removeId: String, name: String, mono: Bool, removeLabel: String?, remove: @escaping () -> Void) -> String {
        let c = cell(id) { c in
            let b = UIButton(type: .system); var config = UIButton.Configuration.plain(); config.image = UIImage(systemName: "minus.circle.fill"); config.baseForegroundColor = .systemRed; config.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 0); b.configuration = config
            b.frame = CGRect(x: 0, y: 0, width: 36, height: 44); c.accessoryView = b
        }
        var content = c.defaultContentConfiguration(); content.text = name; content.directionalLayoutMargins.top = 11; content.directionalLayoutMargins.bottom = 11; content.textProperties.font = mono ? Self.monoFont() : .preferredFont(forTextStyle: .body); content.textProperties.adjustsFontForContentSizeCategory = true
        c.contentConfiguration = content
        removers[id] = removeLabel == nil ? nil : remove
        if let b = c.accessoryView as? UIButton {
            b.isHidden = removeLabel == nil
            b.accessibilityLabel = removeLabel
            if removeLabel != nil { bind(b, removeId, action: remove) }
        }
        return id
    }
    private var removers: [String: () -> Void] = [:]
    private func messageRow(_ id: String, _ text: String) -> String {
        let c = cell(id)
        var content = c.defaultContentConfiguration(); content.text = text; content.textProperties.color = .systemRed; content.textProperties.font = .preferredFont(forTextStyle: .footnote); content.textProperties.adjustsFontForContentSizeCategory = true
        content.directionalLayoutMargins.top = 6; content.directionalLayoutMargins.bottom = 6
        c.contentConfiguration = content; c.accessibilityLabel = text; c.accessibilityIdentifier = "prelude.forms." + id
        return id
    }
    /// Field messages earn their place only after the field's first edit.
    private func error(_ key: String) -> String? {
        guard let text = state.draft.fieldErrors[key] else { return nil }
        let always: Set<String> = ["document", "target", "port"]
        return always.contains(key) || revealAll || touched.contains(key) ? text : nil
    }

    private func render() {
        guard isViewLoaded, !invalidated else { return }
        if fields.values.contains(where: { $0.markedTextRange != nil }) { updateEnablement(); return }
        buttons.removeAll(); removers.removeAll()
        switch state.form {
        case "element": navigationItem.title = state.draft.mode == "edit" ? "Edit Element" : "Add Element"
        case "connection": navigationItem.title = "\(state.draft.source?.name ?? "Source") → \(state.draft.target?.name ?? "Target")"
        default: navigationItem.title = "Edit Process"
        }
        var next: [EditorFormsSection] = []
        if let text = error("document") { next.append(EditorFormsSection(id: "document", rows: [messageRow("error.document", text)])) }
        switch state.form { case "element": next += renderElement(); case "connection": next += renderConnection(); default: next += renderProcess() }
        sections = next
        let live = Set(sections.flatMap(\.rows) + ["status.message", "status.retry"])
        for id in cells.keys where !live.contains(id) { cells.removeValue(forKey: id) }
        updateEnablement(force: true)
        // Rows whose content changed in place (the bay, a wrapped message) take their new heights.
        if view.window != nil { UIView.performWithoutAnimation { table.performBatchUpdates(nil) } }
    }
    private func applySnapshot() {
        var snapshot = NSDiffableDataSourceSnapshot<String, String>()
        var all = sections
        if statusShown { all.insert(EditorFormsSection(id: "status", rows: ["status.message"] + (statusRetry ? ["status.retry"] : [])), at: 0) }
        for section in all { snapshot.appendSections([section.id]); snapshot.appendItems(section.rows, toSection: section.id) }
        source.headers = Dictionary(all.compactMap { s in s.header.map { (s.id, $0) } }, uniquingKeysWith: { a, _ in a })
        source.footers = Dictionary(all.compactMap { s in s.footer.map { (s.id, $0) } }, uniquingKeysWith: { a, _ in a })
        source.deletable = Set(removers.keys)
        source.apply(snapshot, animatingDifferences: view.window != nil)
    }
    private var statusRetry = false
    private func updateEnablement(force: Bool = false) {
        let oversized = local.contains { $0.value.utf16.count > 10000 }
        message.text = oversized ? "This text is too long. Shorten it to continue, or Cancel." : recovery
        let waiting = pending != nil || !local.isEmpty || fields.values.contains { $0.markedTextRange != nil }
        for b in buttons where waiting || state.draft.stale { b.isEnabled = false }
        let shown = message.text != nil, retry = recovery != nil || oversized
        if shown != statusShown || retry != statusRetry || force {
            statusShown = shown; statusRetry = retry
            if shown {
                let c = cell("status.message") { c in self.message.removeFromSuperview(); c.contentView.addSubview(self.message); self.message.translatesAutoresizingMaskIntoConstraints = false; let m = c.contentView.layoutMarginsGuide; NSLayoutConstraint.activate([self.message.leadingAnchor.constraint(equalTo: m.leadingAnchor), self.message.trailingAnchor.constraint(equalTo: m.trailingAnchor), self.message.topAnchor.constraint(equalTo: m.topAnchor), self.message.bottomAnchor.constraint(equalTo: m.bottomAnchor)]) }
                _ = c
            }
            if retry { _ = actionRow("status.retry", title: "Retry Edits") { [weak self] in self?.recovery = nil; self?.flush() } }
            if isViewLoaded { applySnapshot() }
        }
        if let retry = (cells["status.retry"]?.contentView.viewWithTag(2) as? UIButton) {
            retry.accessibilityIdentifier = "prelude.forms.retry"
            retry.isEnabled = !oversized && !local.isEmpty && pending == nil && !state.draft.stale
        }
        message.isHidden = !shown
        saveItem.isEnabled = state.draft.canCommit == true && !waiting && recovery == nil; saveButton.isEnabled = saveItem.isEnabled
    }

    private func renderElement() -> [EditorFormsSection] {
        guard let v = state.draft.values else { return [] }
        let linked = state.draft.linkedType
        var main = [fieldRow("Name", key: "setName")]
        if let e = error("name") { main.append(messageRow("error.name", e)) }
        main.append(fieldRow("ID", key: "setId", mono: true))
        if let e = error("id") { main.append(messageRow("error.id", e)) }
        main.append(menuRow("kind", title: "Kind", value: Self.kindName(v.type), enabled: linked == nil && !state.draft.stale) { [weak self] in
            guard let self else { return [] }
            return (self.state.draft.legalKinds ?? []).map { self.choice(Self.kindName($0), value: $0, selected: $0 == v.type) { [weak self] in self?.perform(["kind": "setKind", "value": $0]) } }
        })
        if let e = error("type") { main.append(messageRow("error.type", e)) }
        let parent = state.draft.parents?.first { $0.id == v.parentId }?.name ?? v.parentId ?? "Top Level"
        main.append(menuRow("parent", title: "Place Inside", value: parent, enabled: !state.draft.stale) { [weak self] in
            guard let self else { return [] }
            let top = self.choice("Top Level", value: "", selected: v.parentId == nil) { [weak self] _ in self?.perform(["kind": "setParent", "parentId": NSNull()]) }
            return [top] + (self.state.draft.parents ?? []).map { p in self.choice(p.name, value: p.id, selected: p.id == v.parentId) { [weak self] in self?.perform(["kind": "setParent", "parentId": $0]) } }
        })
        if let e = error("parentId") { main.append(messageRow("error.parentId", e)) }
        var out = [EditorFormsSection(id: "main", rows: main)]
        if let linked {
            let id = "link"
            let c = cell(id) { c in let b = UIButton(type: .system); var config = UIButton.Configuration.plain(); config.title = "Unlink"; config.contentInsets = .zero; b.configuration = config; b.sizeToFit(); b.frame.size.height = 44; c.accessoryView = b }
            var content = c.defaultContentConfiguration(); content.text = "Linked to \(linked.name)"; content.directionalLayoutMargins.top = 11; content.directionalLayoutMargins.bottom = 11; content.textProperties.font = .preferredFont(forTextStyle: .body); c.contentConfiguration = content
            if let b = c.accessoryView as? UIButton { b.accessibilityLabel = "Unlink from \(linked.name)"; bind(b, "unlink") { [weak self] in self?.perform(["kind": "unlink"]) } }
            out.append(EditorFormsSection(id: "link", rows: [id], footer: "Unlink applies at once and is kept on Cancel."))
        }
        if state.draft.isContainer == true {
            var rows = (state.draft.members ?? []).map { m in itemRow("member:" + m.id, removeId: "member.remove.\(m.id)", name: m.name, mono: false, removeLabel: "Remove member \(m.name)") { [weak self] in self?.perform(["kind": "moveMember", "memberId": m.id, "intoContainer": false]) } }
            let addable = state.draft.addableMembers ?? []
            rows.append(menuRow("member.add", title: "Add Member", value: addable.isEmpty ? "None" : "Choose", enabled: !addable.isEmpty && !state.draft.stale) { [weak self] in
                guard let self else { return [] }
                return addable.map { m in self.choice(m.name, value: m.id, selected: false) { [weak self] in self?.perform(["kind": "moveMember", "memberId": $0, "intoContainer": true]) } }
            })
            out.append(EditorFormsSection(id: "members", rows: rows, header: "Members", footer: "Member changes apply at once and are kept on Cancel."))
        }
        if state.draft.supportsIO == true {
            for side in ["input", "output"] {
                let ports = side == "input" ? v.inputs : v.outputs, key = side == "input" ? "setInputText" : "setOutputText"
                var rows = ports.map { name in itemRow("\(side):\(name)", removeId: "\(side).remove.\(name)", name: name, mono: true, removeLabel: linked == nil ? "Remove \(side) \(name)" : nil) { [weak self] in self?.perform(["kind": "removePort", "side": side, "name": name]) } }
                if linked == nil {
                    rows.append(fieldRow("", key: key, placeholder: side == "input" ? "Add Input" : "Add Output", mono: true))
                    if let c = cells["field." + key] {
                        if !(c.accessoryView is UIButton) { let b = UIButton(type: .system); var config = UIButton.Configuration.plain(); config.image = UIImage(systemName: "plus.circle.fill"); config.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 0); b.configuration = config; b.frame = CGRect(x: 0, y: 0, width: 36, height: 44); c.accessoryView = b }
                        if let b = c.accessoryView as? UIButton {
                            b.accessibilityLabel = "Add \(side)"
                            bind(b, "\(side).add", enabled: !value(key).trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) { [weak self] in guard let self else { return }; self.perform(["kind": "addPort", "side": side, "name": self.value(key)]) }
                        }
                    }
                }
                out.append(EditorFormsSection(id: side + "s", rows: rows, header: side == "input" ? "Inputs" : "Outputs"))
            }
        }
        return out
    }
    private func renderConnection() -> [EditorFormsSection] {
        let s = state.draft
        let bay = EditorPatchBay()
        bay.accessibilityIdentifier = "prelude.forms.patch-bay"
        func port(_ title: String, id: String, enabled: Bool = true, action: @escaping () -> Void) -> UIButton {
            let b = UIButton(type: .system); var c = UIButton.Configuration.gray(); c.cornerStyle = .capsule; c.baseForegroundColor = .label
            var text = AttributedString(title); text.font = Self.monoFont(); c.attributedTitle = text; c.titleLineBreakMode = .byTruncatingMiddle
            c.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12); b.configuration = c; b.accessibilityLabel = title
            bind(b, id, enabled: enabled, action: action); return b
        }
        func ports(_ side: String) -> [(String, UIButton)] {
            if s.driverSide == side {
                let endpoint = side == "out" ? s.source : s.target
                let b = port(endpoint?.name ?? "Driver", id: "driver." + side, enabled: false) {}
                var text = AttributedString(endpoint?.name ?? "Driver"); text.font = .preferredFont(forTextStyle: .body); b.configuration?.attributedTitle = text
                return [("\u{0}driver", b)]
            }
            return (side == "out" ? s.outputs ?? [] : s.inputs ?? []).map { p in
                let b = port(p.name, id: "\(side).\(p.name)") { [weak self] in self?.perform(["kind": "selectPort", "side": side, "name": p.name]) }
                if p.armed { b.configuration?.baseBackgroundColor = EditorAppearance.accentWash; b.configuration?.baseForegroundColor = .tintColor; b.accessibilityTraits.insert(.selected) }
                if p.undeclared { b.configuration?.baseForegroundColor = .systemRed }
                b.accessibilityLabel = "\(side == "out" ? "Output" : "Input") \(p.name), \(p.wireCount) connections"
                return (p.name, b)
            }
        }
        bay.configure(outputs: ports("out"), inputs: ports("in"), connections: s.connections ?? [], driverSide: s.driverSide)
        let revision = s.draftRevision
        bay.remove = { [weak self] pair in guard let self, self.state.draft.draftRevision == revision else { return }; self.perform(["kind": "removePair", "outputName": pair.outputName, "inputName": pair.inputName]) }
        // Explicit wire controls remain accessible with VoiceOver and a keyboard.
        for pair in s.connections ?? [] {
            let b = UIButton(type: .system); b.accessibilityLabel = "Disconnect \(pair.outputName) → \(pair.inputName)"; b.role = .destructive
            bind(b, "pair.\(pair.outputName).\(pair.inputName)") { [weak self] in self?.perform(["kind": "removePair", "outputName": pair.outputName, "inputName": pair.inputName]) }
            bay.addWireControl(b, pair: pair)
        }
        // The bay is rebuilt with each revision, in the one row that holds it.
        let c = cell("bay"); c.contentView.subviews.forEach { $0.removeFromSuperview() }
        c.contentView.addSubview(bay); bay.translatesAutoresizingMaskIntoConstraints = false
        let m = c.contentView.layoutMarginsGuide
        NSLayoutConstraint.activate([bay.leadingAnchor.constraint(equalTo: m.leadingAnchor), bay.trailingAnchor.constraint(equalTo: m.trailingAnchor), bay.topAnchor.constraint(equalTo: m.topAnchor), bay.bottomAnchor.constraint(equalTo: m.bottomAnchor)])
        var rows = ["bay"]
        for key in ["target", "port"] { if let e = error(key) { rows.append(messageRow("error." + key, e)) } }
        return [EditorFormsSection(id: "bay", rows: rows)]
    }
    private func renderProcess() -> [EditorFormsSection] {
        let s = state.draft, rows = s.rows ?? []
        var steps: [String] = []
        for (i, row) in rows.enumerated() {
            let name = s.choices?.first { $0.id == row.id }?.name ?? row.container?.name ?? (row.id.isEmpty ? "Choose Element" : row.id)
            let id = "step.\(i)"
            let c = cell(id) { c in
                let index = UILabel(); index.tag = 1; index.font = .monospacedDigitSystemFont(ofSize: UIFont.preferredFont(forTextStyle: .body).pointSize, weight: .regular); index.textColor = .secondaryLabel
                index.setContentHuggingPriority(.required, for: .horizontal); index.setContentCompressionResistancePriority(.required, for: .horizontal)
                let pick = UIButton(type: .system); pick.tag = 2; var config = UIButton.Configuration.plain(); config.image = UIImage(systemName: "chevron.up.chevron.down", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote, scale: .small)); config.imagePlacement = .trailing; config.imagePadding = 4; config.contentInsets = .zero; config.titleLineBreakMode = .byTruncatingTail; pick.configuration = config; pick.showsMenuAsPrimaryAction = true; pick.contentHorizontalAlignment = .leading
                pick.setContentHuggingPriority(.defaultLow, for: .horizontal); pick.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
                var arranged: [UIView] = [index, pick]
                for (tag, symbol, color) in [(3, "arrow.up", nil), (4, "arrow.down", nil), (5, "minus.circle.fill", UIColor.systemRed)] as [(Int, String, UIColor?)] {
                    let b = UIButton(type: .system); b.tag = tag; var bc = UIButton.Configuration.plain(); bc.image = UIImage(systemName: symbol); bc.baseForegroundColor = color; bc.contentInsets = .zero; b.configuration = bc
                    b.widthAnchor.constraint(equalToConstant: 36).isActive = true; b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true; arranged.append(b)
                }
                let stack = UIStackView(arrangedSubviews: arranged); stack.spacing = 6; stack.alignment = .center; stack.setCustomSpacing(10, after: index)
                c.contentView.addSubview(stack); stack.translatesAutoresizingMaskIntoConstraints = false
                let m = c.contentView.layoutMarginsGuide
                NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: m.leadingAnchor), stack.trailingAnchor.constraint(equalTo: m.trailingAnchor), stack.topAnchor.constraint(equalTo: c.contentView.topAnchor), stack.bottomAnchor.constraint(equalTo: c.contentView.bottomAnchor)])
            }
            (c.contentView.viewWithTag(1) as? UILabel)?.text = "\(i + 1)"
            if let pick = c.contentView.viewWithTag(2) as? UIButton {
                var text = AttributedString(name); text.font = .preferredFont(forTextStyle: .body); pick.configuration?.attributedTitle = text
                pick.configuration?.baseForegroundColor = row.issue == nil ? .label : .systemRed
                pick.accessibilityLabel = "Step \(i + 1)"; pick.accessibilityValue = name
                pick.menu = UIMenu(title: "Step \(i + 1)", children: (s.choices ?? []).map { ch in choice(ch.name, value: ch.id, selected: ch.id == row.id) { [weak self] in self?.perform(["kind": "setStep", "occurrence": i, "elementId": $0]) } })
                bind(pick, "step.\(i)", enabled: !s.stale) {}
            }
            if let up = c.contentView.viewWithTag(3) as? UIButton { up.accessibilityLabel = "Move step \(i + 1) up"; bind(up, "up.\(i)", enabled: i > 0) { [weak self] in self?.perform(["kind": "moveStep", "occurrence": i, "to": i - 1]) } }
            if let down = c.contentView.viewWithTag(4) as? UIButton { down.accessibilityLabel = "Move step \(i + 1) down"; bind(down, "down.\(i)", enabled: i + 1 < rows.count) { [weak self] in self?.perform(["kind": "moveStep", "occurrence": i, "to": i + 1]) } }
            if let remove = c.contentView.viewWithTag(5) as? UIButton {
                remove.accessibilityLabel = "Remove step \(i + 1)"; remove.isHidden = rows.count <= 2
                bind(remove, "remove.\(i)", enabled: rows.count > 2) { [weak self] in self?.perform(["kind": "removeStep", "occurrence": i]) }
                if rows.count > 2 { removers[id] = { [weak self] in self?.perform(["kind": "removeStep", "occurrence": i]) } }
            }
            steps.append(id)
            if let issue = row.issue {
                let text = issue == "missing" ? "Missing element: \(row.id). Choose an available element or remove this step." : issue == "container" ? "Legacy \(row.container?.type ?? "container"): expand into its elements." : issue == "adjacent-repeat" ? "Choose a different element from the preceding step." : "Choose an element for this step."
                steps.append(messageRow("issue.\(i)", text))
            }
            if let ct = row.container { steps.append(actionRow("expand.\(i)", title: ct.memberCount == 0 ? "Remove Empty Container" : "Expand into \(ct.memberCount) Elements") { [weak self] in self?.perform(["kind": "expandStep", "occurrence": i]) }) }
        }
        steps.append(actionRow("step.add", title: "Add Step") { [weak self] in self?.perform(["kind": "addStep"]) })
        if let e = error("steps") { steps.append(messageRow("error.steps", e)) }
        let arrowId = "arrow"
        let c = cell(arrowId) { c in let sw = UISwitch(); sw.accessibilityIdentifier = "prelude.forms.arrow"; c.accessoryView = sw }
        var content = c.defaultContentConfiguration(); content.text = "Show Arrowheads"; content.directionalLayoutMargins.top = 11; content.directionalLayoutMargins.bottom = 11; c.contentConfiguration = content
        if let sw = c.accessoryView as? UISwitch {
            sw.isOn = s.arrow == true; sw.isEnabled = !s.stale; sw.accessibilityLabel = "Show arrowheads"
            let revision = s.draftRevision
            sw.removeAction(identifiedBy: UIAction.Identifier("prelude.forms.bound"), for: .valueChanged)
            sw.addAction(UIAction(identifier: UIAction.Identifier("prelude.forms.bound")) { [weak self, weak sw] _ in guard let self, let sw, self.state.draft.draftRevision == revision else { return }; self.perform(["kind": "setArrow", "value": sw.isOn]) }, for: .valueChanged)
        }
        return [EditorFormsSection(id: "steps", rows: steps, header: "Steps"), EditorFormsSection(id: "options", rows: [arrowId]),
                EditorFormsSection(id: "delete", rows: [actionRow("delete", title: "Delete Process", destructive: true) { [weak self] in self?.perform(["kind": "delete"]) }])]
    }

    // MARK: Table delegate

    func tableView(_ tableView: UITableView, trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath) -> UISwipeActionsConfiguration? {
        guard let id = source.itemIdentifier(for: indexPath), let remove = removers[id], !state.draft.stale, pending == nil, local.isEmpty else { return nil }
        let action = UIContextualAction(style: .destructive, title: "Delete") { _, _, done in remove(); done(true) }
        action.image = UIImage(systemName: "trash")
        return UISwipeActionsConfiguration(actions: [action])
    }
    // Sections without a title sit close together, so more rows fit a medium sheet.
    func tableView(_ tableView: UITableView, heightForHeaderInSection section: Int) -> CGFloat {
        source.sectionIdentifier(for: section).flatMap { source.headers[$0] } == nil ? (section == 0 ? 4 : 12) : UIFontMetrics(forTextStyle: .footnote).scaledValue(for: 36)
    }
    func tableView(_ tableView: UITableView, viewForHeaderInSection section: Int) -> UIView? {
        guard let title = source.sectionIdentifier(for: section).flatMap({ source.headers[$0] }) else { return nil }
        let header = UITableViewHeaderFooterView(reuseIdentifier: nil)
        var content = UIListContentConfiguration.groupedHeader(); content.text = title
        content.directionalLayoutMargins.top = 12; content.directionalLayoutMargins.bottom = 4
        header.contentConfiguration = content; header.accessibilityTraits = .header; return header
    }
    func tableView(_ tableView: UITableView, heightForFooterInSection section: Int) -> CGFloat {
        source.sectionIdentifier(for: section).flatMap { source.footers[$0] } == nil ? .leastNonzeroMagnitude : UITableView.automaticDimension
    }
    func tableView(_ tableView: UITableView, shouldHighlightRowAt indexPath: IndexPath) -> Bool { false }
}

struct EditorFormsSection { let id: String; var rows: [String]; var header: String? = nil; var footer: String? = nil }

private final class EditorFormsDataSource: UITableViewDiffableDataSource<String, String> {
    var headers: [String: String] = [:], footers: [String: String] = [:], deletable = Set<String>()
    override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? { sectionIdentifier(for: section).flatMap { headers[$0] } }
    override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? { sectionIdentifier(for: section).flatMap { footers[$0] } }
    override func tableView(_ tableView: UITableView, canEditRowAt indexPath: IndexPath) -> Bool { itemIdentifier(for: indexPath).map(deletable.contains) ?? false }
}

/// The output → input patch bay: two columns of port buttons and tappable wires
/// drawn in the theme's accent between them.
private final class EditorPatchBay: UIView, UIGestureRecognizerDelegate {
    var remove: ((EditorFormsPair) -> Void)?
    private var outputs: [(String, UIButton)] = [], inputs: [(String, UIButton)] = [], pairs: [EditorFormsPair] = []
    private var wireControls: [(UIButton, EditorFormsPair)] = []
    private var wirePaths: [(CGPath, EditorFormsPair)] = []
    private var driverSide: String?
    private let wires = CAShapeLayer(), outputHeading = UILabel(), inputHeading = UILabel()
    private static let row: CGFloat = 48, heading: CGFloat = 26
    override init(frame: CGRect) {
        super.init(frame: frame); layer.addSublayer(wires); wires.fillColor = UIColor.clear.cgColor; wires.lineWidth = 2; wires.lineCap = .round
        outputHeading.text = "Outputs"; inputHeading.text = "Inputs"
        for heading in [outputHeading, inputHeading] { heading.font = .preferredFont(forTextStyle: .footnote); heading.adjustsFontForContentSizeCategory = true; heading.textColor = .secondaryLabel; addSubview(heading) }
        inputHeading.textAlignment = .right
        let tap = UITapGestureRecognizer(target: self, action: #selector(tapWire(_:))); tap.delegate = self; addGestureRecognizer(tap)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) unavailable") }
    func configure(outputs: [(String, UIButton)], inputs: [(String, UIButton)], connections: [EditorFormsPair], driverSide: String?) {
        self.outputs = outputs; self.inputs = inputs; pairs = connections; self.driverSide = driverSide
        for (_, button) in outputs + inputs { addSubview(button) }
        let height = heightAnchor.constraint(equalToConstant: CGFloat(max(1, max(outputs.count, inputs.count))) * Self.row + Self.heading); height.priority = UILayoutPriority(999); height.isActive = true
    }
    func addWireControl(_ button: UIButton, pair: EditorFormsPair) {
        // The visible wire's midpoint is the native disconnect button's hit target.
        var config = UIButton.Configuration.plain(); config.image = UIImage(systemName: "circle.fill"); config.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 7); config.contentInsets = .zero; button.configuration = config
        addSubview(button); wireControls.append((button, pair))
    }
    override func tintColorDidChange() { super.tintColorDidChange(); wires.strokeColor = tintColor.resolvedColor(with: traitCollection).cgColor }
    override func layoutSubviews() {
        super.layoutSubviews()
        wires.strokeColor = tintColor.resolvedColor(with: traitCollection).cgColor
        let portWidth = max(70, (bounds.width - 72) / 2)
        outputHeading.frame = CGRect(x: 0, y: 0, width: portWidth, height: 20); inputHeading.frame = CGRect(x: bounds.width - portWidth, y: 0, width: portWidth, height: 20)
        for (column, x) in [(outputs, CGFloat(0)), (inputs, bounds.width - portWidth)] {
            for (i, row) in column.enumerated() { row.1.frame = CGRect(x: x, y: Self.heading + CGFloat(i) * Self.row, width: portWidth, height: 40) }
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
