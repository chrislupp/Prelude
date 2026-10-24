// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import UIKit

final class PreludeHomeShelfController: UIViewController, UITableViewDataSource, UITableViewDelegate {
    private(set) var state: HomeShelfState
    var send: (([String: Any]) -> String?)?
    var geometryChanged: (([String: Double]) -> Void)?
    let insets: [String: Double] = ["top": 0, "right": 0, "bottom": 0, "left": 0]
    private let table = UITableView(frame: .zero, style: .insetGrouped)
    private var pending: String?, message: String?
    private var valid = true
    var acceptsCommand: Bool { valid && pending == nil }
    init(state: HomeShelfState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = .systemGroupedBackground
        table.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(table)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([table.leadingAnchor.constraint(equalTo: safe.leadingAnchor), table.trailingAnchor.constraint(equalTo: safe.trailingAnchor), table.topAnchor.constraint(equalTo: safe.topAnchor), table.bottomAnchor.constraint(equalTo: safe.bottomAnchor)])
        table.dataSource = self; table.delegate = self; table.accessibilityIdentifier = "native-home-shelf"
    }
    func apply(_ next: HomeShelfState) {
        guard valid, next.sameSession(state), next.revision >= state.revision else { return }
        state = next; if isViewLoaded { table.reloadData() }
    }
    func complete(_ id: String, _ result: HomeShelfResult) {
        guard valid, pending == id else { return }
        apply(result.state); pending = nil; message = result.error ?? (["stale", "blocked", "invalid"].contains(result.status) ? "The list changed. Please try again." : nil); table.reloadData()
    }
    func invalidate() { valid = false; send = nil; geometryChanged = nil; pending = nil }
    func perform(_ action: [String: Any]) {
        guard acceptsCommand, !state.busy else { return }
        message = nil
        pending = send?(["surfaceId": state.surfaceId, "revision": state.revision, "action": action])
        if pending == nil { message = "The action could not be sent. Please try again." }
        table.reloadData()
    }
    func numberOfSections(in tableView: UITableView) -> Int { state.crash == nil ? 3 : 1 }
    func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        if state.crash != nil { return "Something went wrong" }
        if section == 0 { return state.error?.title }
        if section == 1 { return state.recovery.isEmpty ? nil : "Unsaved Changes" }
        return "Recent"
    }
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        if let crash = state.crash { return crash.canSave ? 4 : 3 }
        if section == 0 { return state.error == nil && message == nil && !state.busy && !state.loading ? 0 : 1 }
        return section == 1 ? state.recovery.count : max(1, state.recent.count)
    }
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        var config = cell.defaultContentConfiguration(); config.textProperties.numberOfLines = 0; config.secondaryTextProperties.numberOfLines = 0
        if let crash = state.crash {
            if indexPath.row == 0 {
                config.text = "This screen stopped working, but your diagram is still open."
                config.secondaryText = [crash.message, crash.saved.map { "Saved a copy as \($0)" }, crash.saveError.map { "Could not save a copy: \($0)" }].compactMap { $0 }.joined(separator: "\n")
                cell.selectionStyle = .none
            } else { config.text = indexPath.row == 1 ? "Home" : indexPath.row == 2 ? "Reload" : "Save a Copy…" }
        } else if indexPath.section == 0 {
            config.text = state.error?.message ?? message ?? (state.busy ? "Opening…" : "Loading diagrams…")
            config.secondaryText = state.error.map { [$0.detail, "Tap to dismiss"].filter { !$0.isEmpty }.joined(separator: "\n") }
            config.image = UIImage(systemName: state.error == nil ? "clock" : "exclamationmark.triangle")
        } else if indexPath.section == 2 && state.recent.isEmpty {
            config.text = "Nothing here yet"; config.secondaryText = "New starts a blank diagram. Open loads one you already have."; config.image = UIImage(systemName: "square.grid.3x3")
            cell.selectionStyle = .none
        } else {
            let recovery = indexPath.section == 1, row = recovery ? state.recovery[indexPath.row] : state.recent[indexPath.row]
            config.text = row.name
            let status = row.status == "missing" ? "File unavailable" : row.status == "loading" ? "Loading preview…" : row.status == "empty" ? "Preview unavailable" : ""
            config.secondaryText = [row.detail, status].filter { !$0.isEmpty }.joined(separator: "\n")
            config.image = row.preview.flatMap { Data(base64Encoded: $0) }.flatMap { UIImage(data: $0) } ?? UIImage(systemName: recovery ? "arrow.counterclockwise" : "doc")
            config.imageProperties.maximumSize = CGSize(width: 128, height: 96); config.imageProperties.cornerRadius = 8
            cell.accessibilityHint = recovery ? "Restore unsaved changes. More actions includes Discard." : "Open diagram"
            if recovery {
                let button = UIButton(type: .system); button.setImage(UIImage(systemName: "ellipsis.circle"), for: .normal); button.accessibilityLabel = "Actions for \(row.name)"; button.frame.size = CGSize(width: 44, height: 44)
                button.menu = UIMenu(children: [UIAction(title: "Restore", image: UIImage(systemName: "arrow.counterclockwise")) { [weak self] _ in self?.perform(["kind": "restore", "id": row.id]) }, UIAction(title: "Discard…", image: UIImage(systemName: "trash"), attributes: .destructive) { [weak self] _ in self?.perform(["kind": "discard", "id": row.id]) }]); button.showsMenuAsPrimaryAction = true; button.isEnabled = acceptsCommand && !state.busy && state.error == nil; cell.accessoryView = button
            }
        }
        cell.contentConfiguration = config
        cell.isUserInteractionEnabled = acceptsCommand && !state.busy && (state.error == nil || indexPath.section == 0)
        return cell
    }
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        if state.crash != nil { if indexPath.row > 0 { perform(["kind": indexPath.row == 1 ? "home" : indexPath.row == 2 ? "reload" : "saveCopy"]) }; return }
        if indexPath.section == 0 { if state.error != nil { perform(["kind": "dismissError"]) }; return }
        if indexPath.section == 1, state.recovery.indices.contains(indexPath.row) { perform(["kind": "restore", "id": state.recovery[indexPath.row].id]) }
        if indexPath.section == 2, state.recent.indices.contains(indexPath.row) { perform(["kind": "open", "id": state.recent[indexPath.row].id]) }
    }
}
