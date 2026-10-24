// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import UIKit

final class PreludeTypesController: UIViewController, UITableViewDataSource, UITableViewDelegate, UISearchBarDelegate {
    private(set) var state: TypesState
    var send: (([String: Any]) -> String?)?
    var geometryChanged: (([String: Double]) -> Void)?
    let insets: [String: Double] = ["top": 0, "right": 0, "bottom": 0, "left": 0]
    private let bar = UINavigationBar(), table = UITableView(frame: .zero, style: .insetGrouped), search = UISearchBar()
    private var rows: [(String, String?, Bool, () -> Void)] = []
    private var pending: String?, message: String?, query = "", filter = "all"
    private var valid = true
    private var newTypeId: String?
    private var rowTypeIds: [Int: String] = [:]
    private var recoverable: (id: String?, values: TypesValues)?
    private var submitted: (id: String?, values: TypesValues)?
    var acceptsCommand: Bool { valid && pending == nil }
    init(state: TypesState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = .systemGroupedBackground
        for child in [bar, table] { child.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(child) }
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([bar.leadingAnchor.constraint(equalTo: safe.leadingAnchor), bar.trailingAnchor.constraint(equalTo: safe.trailingAnchor), bar.topAnchor.constraint(equalTo: safe.topAnchor), bar.heightAnchor.constraint(equalToConstant: 44), table.leadingAnchor.constraint(equalTo: safe.leadingAnchor), table.trailingAnchor.constraint(equalTo: safe.trailingAnchor), table.topAnchor.constraint(equalTo: bar.bottomAnchor), table.bottomAnchor.constraint(equalTo: safe.bottomAnchor)])
        table.dataSource = self; table.delegate = self; table.accessibilityIdentifier = "native-types-list"
        search.placeholder = "Search types"; search.delegate = self; search.accessibilityIdentifier = "native-types-search"
        rebuild()
    }
    func apply(_ next: TypesState) {
        guard valid, next.sameSession(state), next.revision >= state.revision else { return }
        if next.form == nil || next.form?.id != state.form?.id { recoverable = nil; submitted = nil; presentedViewController?.dismiss(animated: false) }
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
        if action["kind"] as? String == "setValues", let raw = action["values"], let values = try? EditorFormsWire.decode(TypesValues.self, raw) { submitted = (state.form?.id, values) }
        pending = send?(command)
        if pending == nil { recoverable = submitted; submitted = nil; message = "The action could not be sent. Please try again." }
        rebuild()
    }
    private func add(_ title: String, _ detail: String? = nil, enabled: Bool? = nil, _ run: @escaping () -> Void = {}) { rows.append((title, detail, enabled ?? ready, run)) }
    private func rebuild() {
        guard isViewLoaded else { return }
        let nested = state.form != nil || state.detailId != nil || state.deletion != nil
        let item = UINavigationItem(title: state.form != nil ? (state.form?.id == nil ? "Add Type" : "Edit Type") : "Element Types")
        item.leftBarButtonItem = UIBarButtonItem(title: nested ? "Cancel" : "Back", primaryAction: UIAction { [weak self] _ in self?.perform(["kind": nested ? "cancel" : "back"]) }); item.leftBarButtonItem?.isEnabled = ready
        if !nested {
            let filterItem = UIBarButtonItem(title: "Filter", menu: UIMenu(children: (["all"] + TypesWire.kinds).map { value in UIAction(title: value.capitalized, state: value == filter ? .on : .off) { [weak self] _ in self?.filter = value; self?.rebuild() } }))
            let addItem = UIBarButtonItem(systemItem: .add, primaryAction: UIAction { [weak self] _ in self?.perform(["kind": "add"]) }); addItem.accessibilityLabel = "Add Type"; addItem.isEnabled = ready
            item.rightBarButtonItems = [addItem, filterItem]
            search.frame = CGRect(x: 0, y: 0, width: table.bounds.width, height: 56); if table.tableHeaderView !== search { table.tableHeaderView = search }
        } else { table.tableHeaderView = nil }
        bar.setItems([item], animated: false); rows = []; rowTypeIds = [:]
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
            add("\(types.count) of \(state.templates.count) types", enabled: false)
            if !query.isEmpty || filter != "all" { add("Clear Filters") { [weak self] in self?.query = ""; self?.search.text = ""; self?.filter = "all"; self?.rebuild() } }
            if types.isEmpty { add(state.templates.isEmpty ? "No element types yet" : "No matching types", "Types also arrive when you insert an element from Library.", enabled: false) }
            for type in types { rowTypeIds[rows.count] = type.id; add(type.name, "\(type.type.capitalized) · \(type.instances) instances\nInputs: \(type.inputs.joined(separator: ", "))\nOutputs: \(type.outputs.joined(separator: ", "))") { [weak self] in self?.perform(["kind": "detail", "id": type.id]) } }
        }
        table.reloadData()
    }
    private func formRows(_ form: TypesForm) {
        if let recovery = recoverable, recovery.id == form.id {
            add("Retry Field Changes") { [weak self] in self?.perform(["kind": "setValues", "values": recovery.values.wire]) }
            add("Discard Field Changes") { [weak self] in self?.recoverable = nil; self?.message = nil; self?.rebuild() }
        }
        for error in form.errors { add(error, enabled: false) }
        let editing = ready && recoverable == nil
        add("Name", form.values.name, enabled: editing) { [weak self] in self?.textPrompt("Name", text: form.values.name, values: form.values) { values, text in values.name = text } }
        add("Kind", form.values.type.capitalized, enabled: editing) { [weak self] in self?.chooseKind(form) }
        for input in [true, false] {
            let ports = input ? form.values.inputs : form.values.outputs
            add(input ? "Inputs" : "Outputs", ports.isEmpty ? "None" : "Tap a port to remove it", enabled: false)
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
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let row = rows[indexPath.row], cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        var config = cell.defaultContentConfiguration(); config.text = row.0; config.secondaryText = row.1; config.textProperties.numberOfLines = 0; config.secondaryTextProperties.numberOfLines = 0; config.textProperties.color = row.2 ? .label : .secondaryLabel
        if rowTypeIds[indexPath.row] == newTypeId, newTypeId != nil { config.secondaryText = "New · " + (config.secondaryText ?? ""); cell.backgroundColor = .tertiarySystemGroupedBackground }
        cell.contentConfiguration = config; cell.selectionStyle = row.2 ? .default : .none; cell.accessibilityTraits = row.2 ? .button : .staticText; return cell
    }
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) { tableView.deselectRow(at: indexPath, animated: true); guard rows.indices.contains(indexPath.row), rows[indexPath.row].2 else { return }; rows[indexPath.row].3() }
}
