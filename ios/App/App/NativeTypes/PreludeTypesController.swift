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

final class PreludeTypesController: UIViewController, UITableViewDataSource, UITableViewDelegate, UISearchBarDelegate {
    private(set) var state: TypesState
    var send: (([String: Any]) -> String?)?
    var geometryChanged: (([String: Double]) -> Void)?
    let insets: [String: Double] = ["top": 0, "right": 0, "bottom": 0, "left": 0]
    private let heading = UILabel(), table = UITableView(frame: .zero, style: .insetGrouped), search = UISearchBar()
    /// The way back stands first in the bar on every screen; inside a detail or form it goes back one level.
    private lazy var backItem = PreludeStripItems.back(label: "Back", identifier: "native-types-back") { [weak self] in self?.goBack() }
    private lazy var addItem = PreludeStripItems.action(title: "New Type", symbol: "plus", identifier: "native-types-add") { [weak self] in self?.perform(["kind": "add"]) }
    private lazy var filterItem: UIBarButtonItem = {
        let item = UIBarButtonItem(title: "Filter by Kind", image: UIImage(systemName: "line.3.horizontal.decrease"), menu: nil)
        item.accessibilityLabel = "Filter by Kind"; item.accessibilityIdentifier = "native-types-filter"
        if #available(iOS 27.1, *) { item.axisBehavior = .verticalPreferred }
        return item
    }()
    private var barActions: [UIBarButtonItem]?
    private var footer: String?
    private var rows: [(String, String?, Bool, () -> Void)] = []
    /// A type row: its name, with its kind on the trailing side.
    private var typeRows = Set<Int>()
    private var pending: String?, message: String?, query = "", filter = "all"
    private var valid = true
    private var newTypeId: String?
    private var rowTypeIds: [Int: String] = [:]
    private var recoverable: (id: String?, values: TypesValues)?
    private var submitted: (id: String?, values: TypesValues)?
    /// A form says what is wrong with it only once it has been edited: a new type opens
    /// empty, and "Name is required" before a letter is typed is a reproach, not help.
    private var formEdited = false
    var acceptsCommand: Bool { valid && pending == nil }
    init(state: TypesState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = EditorAppearance.page; table.backgroundColor = .clear
        for child in [heading, table] as [UIView] { child.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(child) }
        heading.font = UIFont.preferredFont(forTextStyle: .largeTitle).withTraits(.traitBold); heading.adjustsFontForContentSizeCategory = true; heading.accessibilityTraits = .header; heading.numberOfLines = 0
        let safe = view.safeAreaLayoutGuide
        // Below the top safe area and clear of the display's rounded corner, with no bar of its own
        let flush = heading.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8); flush.priority = .defaultLow
        NSLayoutConstraint.activate([heading.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 20), heading.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -20),
                                     heading.topAnchor.constraint(greaterThanOrEqualTo: safe.topAnchor, constant: 8), heading.topAnchor.constraint(greaterThanOrEqualTo: view.topAnchor, constant: 24), flush,
                                     table.leadingAnchor.constraint(equalTo: safe.leadingAnchor), table.trailingAnchor.constraint(equalTo: safe.trailingAnchor), table.topAnchor.constraint(equalTo: heading.bottomAnchor, constant: 4), table.bottomAnchor.constraint(equalTo: safe.bottomAnchor)])
        table.preservesSuperviewLayoutMargins = false; table.insetsLayoutMarginsFromSafeArea = false
        table.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20)
        table.dataSource = self; table.delegate = self; table.accessibilityIdentifier = "native-types-list"
        search.placeholder = "Search types"; search.delegate = self; search.accessibilityIdentifier = "native-types-search"
        rebuild()
    }
    func apply(_ next: TypesState) {
        guard valid, next.sameSession(state), next.revision >= state.revision else { return }
        if next.form == nil || next.form?.id != state.form?.id { recoverable = nil; submitted = nil; formEdited = false; presentedViewController?.dismiss(animated: false) }
        if let added = next.templates.first(where: { item in !state.templates.contains(where: { $0.id == item.id }) }) { newTypeId = added.id; query = ""; search.text = ""; filter = "all" }
        state = next; if isViewLoaded { rebuild() }
        if next.form == nil, next.detailId == nil, let id = newTypeId, let row = rowTypeIds.first(where: { $0.value == id })?.key {
            table.scrollToRow(at: IndexPath(row: row, section: 0), at: .middle, animated: !UIAccessibility.isReduceMotionEnabled)
        }
    }
    func complete(_ id: String, _ result: TypesResult) {
        guard valid, id == pending else { return }
        apply(result.state); pending = nil
        if ["applied", "unchanged", "cancelled"].contains(result.status) { submitted = nil; recoverable = nil; message = result.error }
        else {
            if let submitted, let form = state.form, submitted.id == form.id { recoverable = submitted }
            self.submitted = nil
            message = result.error ?? "The type changed before that action finished. Your field edits can be retried or discarded."
        }
        rebuild()
    }
    func invalidate() { valid = false; send = nil; geometryChanged = nil; pending = nil; presentedViewController?.dismiss(animated: false) }
    private var ready: Bool { acceptsCommand && !state.busy }
    private func envelope(_ action: [String: Any]) -> [String: Any]? {
        guard let document = state.document else { return nil }
        return ["surfaceId": state.surfaceId, "revision": state.revision, "document": document.wire, "action": action]
    }
    func perform(_ action: [String: Any], captured: [String: Any]? = nil) {
        guard ready, let command = captured ?? envelope(action) else { return }
        message = nil
        if action["kind"] as? String == "setValues", let raw = action["values"], let values = try? EditorFormsWire.decode(TypesValues.self, raw) { submitted = (state.form?.id, values); formEdited = true }
        pending = send?(command)
        if pending == nil { recoverable = submitted; submitted = nil; message = "The action could not be sent. Please try again." }
        rebuild()
    }
    private func add(_ title: String, _ detail: String? = nil, enabled: Bool? = nil, _ run: @escaping () -> Void = {}) { rows.append((title, detail, enabled ?? ready, run)) }
    private func rebuild() {
        guard isViewLoaded else { return }
        let nested = self.nested
        heading.text = state.form != nil ? (state.form?.id == nil ? "New Type" : "Edit Type") : state.deletion != nil ? "Delete Type" : "Element Types"
        backItem.accessibilityLabel = nested ? (state.form != nil ? "Cancel" : "Back to Element Types") : "Back to Diagram"; backItem.isEnabled = ready
        addItem.isEnabled = ready
        filterItem.menu = UIMenu(title: "Kind", options: .singleSelection, children: (["all"] + TypesWire.kinds).map { value in UIAction(title: value.capitalized, state: value == filter ? .on : .off) { [weak self] _ in self?.filter = value; self?.rebuild() } })
        filterItem.image = UIImage(systemName: filter == "all" ? "line.3.horizontal.decrease" : "line.3.horizontal.decrease.circle.fill"); filterItem.accessibilityValue = filter.capitalized
        installBarItems(nested ? [] : [addItem, filterItem])
        if !nested {
            search.searchBarStyle = .minimal; search.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20)
            search.frame = CGRect(x: 0, y: 0, width: table.bounds.width, height: 56); if table.tableHeaderView !== search { table.tableHeaderView = search }
        } else { table.tableHeaderView = nil }
        rows = []; rowTypeIds = [:]; typeRows = []; footer = nil; table.backgroundView = nil
        if let text = message ?? state.error { add(text, enabled: false) }
        if state.busy { add("Saving to Library…", enabled: false) }
        if let deletion = state.deletion {
            add("Delete \(deletion.name)?", "\(deletion.instanceCount) elements will keep their current values and become independent.", enabled: false)
            add("Delete Type") { [weak self] in self?.perform(["kind": "confirmDelete"]) }
        } else if let form = state.form { formRows(form) }
        else if let id = state.detailId, let type = state.templates.first(where: { $0.id == id }) {
            add(type.name, "\(type.type.capitalized) · \(type.instances) instances", enabled: false)
            add("Inputs", type.inputs.isEmpty ? "None" : type.inputs.joined(separator: "\n"), enabled: false)
            add("Outputs", type.outputs.isEmpty ? "None" : type.outputs.joined(separator: "\n"), enabled: false)
            add("Edit") { [weak self] in self?.perform(["kind": "edit", "id": id]) }
            add(type.saved ? "Update Library Copy" : "Save to Library") { [weak self] in self?.perform(["kind": "save", "id": id]) }
            add("Remove from Diagram") { [weak self] in self?.perform(["kind": "delete", "id": id]) }
        } else {
            let types = state.templates.filter { (filter == "all" || $0.type == filter) && (query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)) }
            let filtered = !query.isEmpty || filter != "all"
            // The count is a footnote under the list, never a row of its own
            if filtered && !types.isEmpty { footer = "\(types.count) of \(state.templates.count) types" }
            if filtered { add("Clear Filters") { [weak self] in self?.query = ""; self?.search.text = ""; self?.filter = "all"; self?.rebuild() } }
            if types.isEmpty {
                table.backgroundView = emptyView(state.templates.isEmpty ? "No element types yet" : "No matching types",
                                                 state.templates.isEmpty ? "Choose New Type, or insert an element from Library." : "Clear the search or choose another kind.")
            }
            for type in types { rowTypeIds[rows.count] = type.id; typeRows.insert(rows.count); add(type.name, type.type.capitalized) { [weak self] in self?.perform(["kind": "detail", "id": type.id]) } }
        }
        table.reloadData()
    }
    private func formRows(_ form: TypesForm) {
        if let recovery = recoverable, recovery.id == form.id {
            add("Retry Field Changes") { [weak self] in self?.perform(["kind": "setValues", "values": recovery.values.wire]) }
            add("Discard Field Changes") { [weak self] in self?.recoverable = nil; self?.message = nil; self?.rebuild() }
        }
        if formEdited || form.id != nil { for error in form.errors { add(error, enabled: false) } }
        let editing = ready && recoverable == nil
        add("Name", form.values.name, enabled: editing) { [weak self] in self?.textPrompt("Name", text: form.values.name, values: form.values) { values, text in values.name = text } }
        add("Kind", form.values.type.capitalized, enabled: editing) { [weak self] in self?.chooseKind(form) }
        for input in [true, false] {
            let ports = input ? form.values.inputs : form.values.outputs
            add(input ? "Inputs" : "Outputs", ports.isEmpty ? "None" : nil, enabled: false)
            for port in ports { add(port, "Remove port", enabled: editing) { [weak self] in
                var values = form.values
                if input { values.inputs.removeAll { $0 == port } } else { values.outputs.removeAll { $0 == port } }
                self?.perform(["kind": "setValues", "values": values.wire])
            } }
            add(input ? "Add Input" : "Add Output", enabled: editing) { [weak self] in self?.textPrompt(input ? "Input" : "Output", text: "", values: form.values) { values, text in
                let name = text.trimmingCharacters(in: .whitespacesAndNewlines)
                if input { if !values.inputs.contains(name) { values.inputs.append(name) } }
                else if !values.outputs.contains(name) { values.outputs.append(name) }
            } }
        }
        add(form.id == nil ? "Add Type" : "Save Changes", enabled: editing && form.errors.isEmpty) { [weak self] in self?.perform(["kind": "commit"]) }
    }
    private func chooseKind(_ form: TypesForm) {
        guard presentedViewController == nil, let captured = envelope([:]) else { return }
        let alert = UIAlertController(title: "Kind", message: nil, preferredStyle: .actionSheet)
        for kind in TypesWire.kinds { alert.addAction(UIAlertAction(title: kind.capitalized, style: .default) { [weak self] _ in
            var values = form.values; values.type = kind
            let action: [String: Any] = ["kind": "setValues", "values": values.wire]
            var command = captured; command["action"] = action; self?.perform(action, captured: command)
        }) }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel)); alert.popoverPresentationController?.sourceView = table; alert.popoverPresentationController?.sourceRect = CGRect(x: table.bounds.midX, y: table.bounds.midY, width: 1, height: 1); present(alert, animated: true)
    }
    private func textPrompt(_ title: String, text: String, values: TypesValues, edit: @escaping (inout TypesValues, String) -> Void) {
        guard presentedViewController == nil, let captured = envelope([:]) else { return }
        let alert = UIAlertController(title: title, message: nil, preferredStyle: .alert)
        alert.addTextField { $0.text = text; $0.accessibilityLabel = title }
        let valid: (String) -> Bool = { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && $0.utf16.count <= 10000 }
        let done = UIAlertAction(title: "Apply", style: .default) { [weak self, weak alert] _ in
            guard let text = alert?.textFields?.first?.text, valid(text) else { return }
            var values = values; edit(&values, text)
            let action: [String: Any] = ["kind": "setValues", "values": values.wire]
            var command = captured; command["action"] = action; self?.perform(action, captured: command)
        }
        done.isEnabled = valid(text)
        alert.textFields?.first?.addAction(UIAction { [weak alert, weak done] _ in done?.isEnabled = valid(alert?.textFields?.first?.text ?? "") }, for: .editingChanged)
        alert.addAction(done); alert.addAction(UIAlertAction(title: "Cancel", style: .cancel)); present(alert, animated: true)
    }
    func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) { query = searchText; rebuild() }
    func searchBarSearchButtonClicked(_ searchBar: UISearchBar) { searchBar.resignFirstResponder() }
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { rows.count }
    func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? { footer }
    private var nested: Bool { state.form != nil || state.detailId != nil || state.deletion != nil }
    private func goBack() { perform(["kind": nested ? "cancel" : "back"]) }
    private func installBarItems(_ actions: [UIBarButtonItem]) {
        guard let host = parent else { return }
        if let barActions, barActions.elementsEqual(actions, by: ===), host.navigationItem.leftBarButtonItem === backItem { return }
        barActions = actions
        PreludeStripItems.install(back: backItem, actions: actions, on: host)
    }
    override func didMove(toParent parent: UIViewController?) {
        super.didMove(toParent: parent)
        guard parent != nil else { return }
        barActions = nil; rebuild()
    }
    override func willMove(toParent parent: UIViewController?) {
        super.willMove(toParent: parent)
        guard parent == nil else { return }
        PreludeStripItems.remove(back: backItem, actions: barActions ?? [], from: self.parent)
    }
    override func viewWillLayoutSubviews() { super.viewWillLayoutSubviews(); if valid { PreludeStripItems.reveal(on: parent) } }
    // The web view keeps first responder otherwise, and the hardware Escape this screen
    // answers would never reach it: its view is beside the web view, not above it.
    override var canBecomeFirstResponder: Bool { true }
    override func viewDidAppear(_ animated: Bool) { super.viewDidAppear(animated); if valid { becomeFirstResponder() } }
    override var keyCommands: [UIKeyCommand]? { [UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(escape))] }
    @objc private func escape() { if ready { goBack() } }
    private func emptyView(_ title: String, _ detail: String) -> UIView {
        let heading = UILabel(); heading.text = title; heading.font = .preferredFont(forTextStyle: .headline); heading.adjustsFontForContentSizeCategory = true; heading.numberOfLines = 0; heading.textAlignment = .center
        let body = UILabel(); body.text = detail; body.font = .preferredFont(forTextStyle: .subheadline); body.textColor = .secondaryLabel; body.adjustsFontForContentSizeCategory = true; body.numberOfLines = 0; body.textAlignment = .center
        let stack = UIStackView(arrangedSubviews: [heading, body]); stack.axis = .vertical; stack.spacing = 6; stack.translatesAutoresizingMaskIntoConstraints = false
        let holder = UIView(); holder.addSubview(stack); holder.accessibilityIdentifier = "native-types-empty"
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: holder.leadingAnchor, constant: 24), stack.trailingAnchor.constraint(equalTo: holder.trailingAnchor, constant: -24), stack.topAnchor.constraint(equalTo: holder.topAnchor, constant: 120)])
        return holder
    }
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let row = rows[indexPath.row], cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        cell.backgroundColor = EditorAppearance.surface
        if typeRows.contains(indexPath.row) {
            var line = UIListContentConfiguration.valueCell(); line.text = row.0; line.secondaryText = row.1
            line.textProperties.numberOfLines = 1; line.secondaryTextProperties.numberOfLines = 1; line.prefersSideBySideTextAndSecondaryText = true
            if rowTypeIds[indexPath.row] == newTypeId, newTypeId != nil { line.secondaryText = "New · " + (row.1 ?? ""); cell.backgroundColor = .tertiarySystemGroupedBackground }
            cell.contentConfiguration = line; cell.accessoryType = .disclosureIndicator; cell.accessibilityLabel = [row.0, row.1].compactMap { $0 }.joined(separator: ", ")
            cell.selectionStyle = row.2 ? .default : .none; cell.accessibilityTraits = row.2 ? .button : .staticText; return cell
        }
        var config = cell.defaultContentConfiguration(); config.text = row.0; config.secondaryText = row.1; config.textProperties.numberOfLines = 0; config.secondaryTextProperties.numberOfLines = 0; config.textProperties.color = row.2 ? .label : .secondaryLabel
        if rowTypeIds[indexPath.row] == newTypeId, newTypeId != nil { config.secondaryText = "New · " + (config.secondaryText ?? ""); cell.backgroundColor = .tertiarySystemGroupedBackground }
        cell.contentConfiguration = config; cell.selectionStyle = row.2 ? .default : .none; cell.accessibilityTraits = row.2 ? .button : .staticText; return cell
    }
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) { tableView.deselectRow(at: indexPath, animated: true); guard rows.indices.contains(indexPath.row), rows[indexPath.row].2 else { return }; rows[indexPath.row].3() }
}

private extension UIFont {
    func withTraits(_ traits: UIFontDescriptor.SymbolicTraits) -> UIFont { fontDescriptor.withSymbolicTraits(traits).map { UIFont(descriptor: $0, size: 0) } ?? self }
}
