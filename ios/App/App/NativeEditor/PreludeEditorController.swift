// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
import UIKit

private final class EditorPassthroughView: UIView {
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        return hit === self ? nil : hit
    }
}
final class PreludeEditorController: UIViewController, UITableViewDataSource, UITableViewDelegate, UISearchBarDelegate {
    private(set) var state: EditorState
    var send: (([String: Any]) -> String?)?
    var geometryChanged: (([String: Double]) -> Void)?
    private let navigationBar = UINavigationBar()
    private let modes = UISegmentedControl(items: ["Pan", "Select", "Connect", "Process", "Export"])
    private let modeBackground = UIVisualEffectView(effect: UIBlurEffect(style: .systemChromeMaterial))
    private let toolbar = UIToolbar()
    private let table = UITableView(frame: .zero, style: .insetGrouped)
    private var compactBars = true
    private var showElements = false
    private var notesOpen = false
    private var problemRowsByIndex: [Int: EditorProblem] = [:]
    private let search = UISearchBar()
    private var query = ""
    private var groupIdentity: String?
    private var groupName = ""
    private var groupDescription = ""
    private var rows: [(String, String?, String?, Bool, () -> Void)] = []
    private var pending: String?
    private(set) var lastResultStatus: String?
    private(set) var lastResultError: String?
    private var message: String?
    private var valid = true
    private(set) var insets: [String: Double] = ["top": 0, "right": 0, "bottom": 0, "left": 0]
    init(state: EditorState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func loadView() { view = EditorPassthroughView() }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.addSubview(navigationBar); view.addSubview(modeBackground); modeBackground.contentView.addSubview(modes); view.addSubview(toolbar); view.addSubview(table)
        search.delegate = self; search.placeholder = "Search elements and groups"; search.accessibilityIdentifier = "native-editor-search"
        table.dataSource = self; table.delegate = self; table.accessibilityIdentifier = "native-editor-panel"
        navigationBar.accessibilityIdentifier = "native-editor-navigation"
        modes.accessibilityIdentifier = "native-editor-modes"
        modes.addAction(UIAction { [weak self] _ in
            guard let self else { return }; let index = self.modes.selectedSegmentIndex
            guard index >= 0, index < 5 else { return }
            self.editor(["kind": "setMode", "mode": ["pan", "select", "connections", "processes", "export"][index]])
        }, for: .valueChanged)
        rebuild()
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let safe = view.safeAreaInsets, width = max(0, view.bounds.width - safe.left - safe.right)
        if compactBars != (width < 500) { compactBars = width < 500; rebuild() }
        navigationBar.frame = CGRect(x: safe.left, y: safe.top, width: width, height: 44)
        modeBackground.frame = CGRect(x: safe.left, y: navigationBar.frame.maxY, width: width, height: 44)
        modes.frame = modeBackground.bounds.insetBy(dx: 8, dy: 5)
        toolbar.frame = CGRect(x: safe.left, y: max(modeBackground.frame.maxY, view.bounds.height - safe.bottom - 50), width: width, height: 50)
        var next = ["top": Double(modeBackground.frame.maxY), "right": Double(safe.right), "bottom": Double(safe.bottom + 50), "left": Double(safe.left)]
        table.isHidden = rows.isEmpty
        if !table.isHidden {
            let available = max(0, toolbar.frame.minY - modeBackground.frame.maxY)
            if width >= 700 {
                table.frame = CGRect(x: safe.left + width - 320, y: modeBackground.frame.maxY, width: 320, height: available)
                next["right"] = Double(safe.right + 320)
            } else {
                let height = min(available * 0.5, 300)
                table.frame = CGRect(x: safe.left, y: toolbar.frame.minY - height, width: width, height: height)
                next["bottom"] = Double(safe.bottom + 50 + height)
            }
        }
        if next != insets { insets = next; geometryChanged?(next) }
    }
    func apply(_ next: EditorState) {
        guard valid, next.sameSession(state), next.revision >= state.revision else { return }
        if next.tools.group?.id != groupIdentity { groupIdentity = next.tools.group?.id; groupName = next.tools.group?.name ?? ""; groupDescription = "" }
        if next.tools.insertion == nil { query = ""; search.text = "" }
        if next.editor.mode != state.editor.mode { showElements = false }
        state = next
        if isViewLoaded { rebuild() }
    }
    func invalidate() {
        valid = false; send = nil; geometryChanged = nil; pending = nil
        presentedViewController?.dismiss(animated: false)
    }
    func complete(_ id: String, _ result: EditorResult) {
        guard valid, id == pending else { return }
        lastResultStatus = result.status; lastResultError = result.error
        apply(result.state); pending = nil
        message = result.error ?? (["stale", "blocked", "invalid"].contains(result.status) ? "The diagram changed before that action finished. Please try again." : nil)
        rebuild()
    }
    var acceptsCommand: Bool { valid && pending == nil }
    private var enabled: Bool { valid && pending == nil && state.editor.enabled && !state.exporting.busy }
    private func envelope(_ action: [String: Any]) -> [String: Any]? {
        guard let document = state.editor.document else { return nil }
        return ["surfaceId": state.surfaceId, "revision": state.revision, "document": document.wire, "action": action]
    }
    func perform(_ action: [String: Any], captured: [String: Any]? = nil) {
        guard valid, pending == nil, let command = captured ?? envelope(action) else { return }
        message = nil
        pending = send?(command)
        if pending == nil { message = "This action could not be sent. Please try again." }
        rebuild()
    }
    private func editor(_ command: [String: Any]) {
        perform(["kind": "editor", "intent": ["document": state.editor.document?.wire as Any? ?? NSNull(), "stateRevision": state.editor.stateRevision, "command": command]])
    }
    private func action(_ title: String, symbol: String? = nil, enabled: Bool = true, destructive: Bool = false, handler: @escaping () -> Void) -> UIAction {
        UIAction(title: title, image: symbol.flatMap(UIImage.init(systemName:)), attributes: enabled ? (destructive ? [.destructive] : []) : [.disabled]) { _ in handler() }
    }
    private func bar(_ title: String, _ symbol: String, enabled: Bool = true, handler: @escaping () -> Void) -> UIBarButtonItem {
        let item = UIBarButtonItem(primaryAction: action(title, symbol: symbol, enabled: enabled, handler: handler))
        item.title = nil; item.accessibilityLabel = title; item.isEnabled = enabled; return item
    }
    private func add(_ title: String, _ subtitle: String? = nil, symbol: String? = nil, enabled: Bool? = nil, _ handler: @escaping () -> Void = {}) {
        rows.append((title, subtitle, symbol, enabled ?? self.enabled, handler))
    }
    private func rebuild() {
        guard isViewLoaded else { return }
        let e = state.editor, ready = enabled
        let item = UINavigationItem(title: e.document?.label ?? "Diagram")
        item.leftBarButtonItems = [bar("Home", "house", enabled: ready && e.canNavigate) { [weak self] in self?.editor(["kind": "navigate", "to": "home"]) }, bar("Add Element", "plus", enabled: ready && e.mode != "export") { [weak self] in self?.perform(["kind": "insert", "targetId": NSNull(), "placement": "end"]) }]
        let more = UIMenu(children: [
            action("Redo", symbol: "arrow.uturn.forward", enabled: ready && e.canRedo) { [weak self] in self?.editor(["kind": "redo"]) },
            action("Elements", symbol: "list.bullet", enabled: ready && e.mode != "export") { [weak self] in guard let self else { return }; self.showElements.toggle(); self.rebuild() },
            action("Save As…", symbol: "square.and.arrow.down", enabled: ready && e.canSaveAs) { [weak self] in self?.editor(["kind": "saveAs"]) },
            action("Diagram Types", symbol: "square.stack.3d.up", enabled: ready && e.canNavigate) { [weak self] in self?.editor(["kind": "navigate", "to": "types"]) },
            action("Settings", symbol: "gearshape", enabled: ready && e.canNavigate) { [weak self] in self?.editor(["kind": "navigate", "to": "settings"]) }
        ])
        let moreItem = UIBarButtonItem(title: nil, image: UIImage(systemName: "ellipsis.circle"), menu: more); moreItem.accessibilityLabel = "More"
        item.rightBarButtonItems = [moreItem,
            bar(e.document?.dirty == true ? "Save changes" : "Save", "square.and.arrow.down", enabled: ready && e.canSave) { [weak self] in self?.editor(["kind": "save"]) },
            bar("Undo", "arrow.uturn.backward", enabled: ready && e.canUndo) { [weak self] in self?.editor(["kind": "undo"]) }
        ]
        if !compactBars { item.rightBarButtonItems?.insert(bar("Redo", "arrow.uturn.forward", enabled: ready && e.canRedo) { [weak self] in self?.editor(["kind": "redo"]) }, at: 2) }
        navigationBar.setItems([item], animated: false)
        modes.selectedSegmentIndex = ["pan", "select", "connections", "processes", "export"].firstIndex(of: e.mode) ?? 0
        modes.isEnabled = ready && e.canSetMode
        let zoom = e.canvas.zoom ?? 1
        let percent = UIBarButtonItem(title: "\(Int((zoom * 100).rounded()))%", primaryAction: action("Zoom percentage", enabled: ready) { [weak self] in
            self?.numberPrompt("Zoom percentage", value: zoom * 100, min: 30, max: 500) { [weak self] value in self?.envelope(["kind": "zoom", "value": value / 100]) }
        }); percent.isEnabled = ready
        toolbar.items = [
            bar("Zoom out", "minus.magnifyingglass", enabled: ready) { [weak self] in self?.perform(["kind": "zoom", "value": max(0.3, zoom / 1.2)]) }, percent,
            bar("Zoom in", "plus.magnifyingglass", enabled: ready) { [weak self] in self?.perform(["kind": "zoom", "value": min(5, zoom * 1.2)]) },
            bar("Home view", "arrow.counterclockwise", enabled: ready) { [weak self] in self?.perform(["kind": "homeView"]) },
            bar("Fit to screen", "arrow.up.left.and.arrow.down.right", enabled: ready) { [weak self] in self?.perform(["kind": "fitView"]) },
            UIBarButtonItem(systemItem: .flexibleSpace),
            bar("Views", "rectangle.on.rectangle", enabled: ready && e.views.canToggle) { [weak self] in self?.editor(["kind": "toggleViews"]) },
            bar("Problems (\(state.problems.count))", "exclamationmark.triangle", enabled: ready && e.problems.canToggle) { [weak self] in self?.editor(["kind": "toggleProblems"]) }
        ]
        rows = []; problemRowsByIndex = [:]
        if let error = message ?? e.error ?? state.exporting.error { add(error, symbol: "exclamationmark.triangle", enabled: false) }
        if state.exporting.busy { add("Exporting…", enabled: false) }
        if state.tools.insertion == nil { table.tableHeaderView = nil }
        if state.tools.insertion != nil { insertionRows() }
        else if let deletion = state.tools.deletion {
            add("Delete \(deletion.name)?", "Contains \(deletion.count) elements.", enabled: false)
            add("Ungroup", "Keep its contents", enabled: pending == nil) { [weak self] in self?.perform(["kind": "confirmDelete", "id": deletion.id, "keepContents": true]) }
            add("Delete All", "Remove the container and its contents", enabled: pending == nil) { [weak self] in self?.perform(["kind": "confirmDelete", "id": deletion.id, "keepContents": false]) }
            cancelToolRow()
        }
        else if state.tools.group != nil { groupRows() }
        else if showElements { elementsRows() }
        else if e.mode == "export" { exportRows() }
        else if e.problems.open { problemRows() }
        else if e.views.open { viewRows() }
        else if e.mode == "select" { selectionRows() }
        else if e.mode == "processes" { processRows() }
        else if e.mode == "connections" { add("Tap a cell to connect row → column", enabled: false) }
        if state.tools.insertion == nil && state.tools.deletion == nil && state.tools.group == nil && e.mode == "pan" {
            for inspection in state.tools.inspections {
                add(inspection.title, inspection.lines.joined(separator: "\n"), symbol: "arrow.turn.down.right") { [weak self] in self?.perform(["kind": "closeInspection", "sourceId": inspection.sourceId, "targetId": inspection.targetId]) }
            }
        }
        table.reloadData(); view.setNeedsLayout()
    }
    private func cancelToolRow() {
        add("Cancel", enabled: pending == nil) { [weak self] in self?.perform(["kind": "cancelTool"]) }
    }
    private func insertionRows() {
        search.frame = CGRect(x: 0, y: 0, width: table.bounds.width, height: 56); if table.tableHeaderView !== search { table.tableHeaderView = search }
        cancelToolRow()
        let choices = state.tools.insertion?.choices.filter { query.isEmpty || ($0.name + " " + $0.detail).localizedCaseInsensitiveContains(query) } ?? []
        for choice in choices {
            add(choice.name, choice.detail, symbol: choice.kind == "group" ? "square.stack.3d.up" : "plus.square", enabled: pending == nil) { [weak self] in self?.perform(["kind": "chooseInsert", "id": choice.id, "choice": choice.kind]) }
        }
        if choices.isEmpty { add("No matches", enabled: false) }
    }
    func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) { query = searchText; rebuild() }
    func searchBarSearchButtonClicked(_ searchBar: UISearchBar) { searchBar.resignFirstResponder() }
    private func elementsRows() {
        add("Done", symbol: "checkmark") { [weak self] in self?.showElements = false; self?.rebuild() }
        if state.tools.elements.isEmpty { add("No elements yet", "Use Add Element to start the diagram.", enabled: false) }
        for element in state.tools.elements { add(element.name, element.container ? (element.collapsed ? "Collapsed container" : "Container") : nil) { [weak self] in self?.elementActions(element) } }
    }
    private func elementActions(_ element: EditorToolElement) {
        var choices: [(String, Bool, () -> Void)] = [
            ("Edit", false, { [weak self] in self?.perform(["kind": "element", "id": element.id, "action": "edit"]) }),
            ("Insert Before", false, { [weak self] in self?.perform(["kind": "insert", "targetId": element.id, "placement": "before"]) }),
            ("Insert After", false, { [weak self] in self?.perform(["kind": "insert", "targetId": element.id, "placement": "after"]) })
        ]
        if element.container {
            choices.append(("Insert Inside", false, { [weak self] in self?.perform(["kind": "insert", "targetId": element.id, "placement": "inside"]) }))
            choices.append((element.collapsed ? "Expand" : "Collapse", false, { [weak self] in self?.perform(["kind": "element", "id": element.id, "action": "collapse"]) }))
            choices.append(("Save Group to Library", false, { [weak self] in self?.perform(["kind": "element", "id": element.id, "action": "saveGroup"]) }))
        }
        if state.editor.selection.contains(where: { $0.id == element.id }) { choices.append(("Remove from Selection", false, { [weak self] in self?.editor(["kind": "deselect", "elementId": element.id]) })) }
        choices.append(("Delete", true, { [weak self] in self?.perform(["kind": "element", "id": element.id, "action": "delete"]) }))
        choose(element.name, choices: choices)
    }
    private func groupRows() {
        guard let group = state.tools.group else { return }
        if groupIdentity != group.id { groupIdentity = group.id; groupName = group.name; groupDescription = "" }
        if let png = group.preview, let data = Data(base64Encoded: png), let image = UIImage(data: data) {
            let preview = UIImageView(image: image); preview.contentMode = .scaleAspectFit; preview.frame = CGRect(x: 0, y: 0, width: table.bounds.width, height: 160); preview.accessibilityLabel = "Group preview"; table.tableHeaderView = preview
        }
        add("Save Group", "\(group.elements) elements · \(group.connections) internal connections. \(group.dropped) connections crossing its boundary will be omitted.", enabled: false)
        if let error = group.error { add(error, symbol: "exclamationmark.triangle", enabled: false) }
        add("Name", groupName, enabled: pending == nil) { [weak self] in self?.localGroupPrompt("Name", description: false) }
        add("Description", groupDescription.isEmpty ? "Optional" : groupDescription, enabled: pending == nil) { [weak self] in self?.localGroupPrompt("Description", description: true) }
        add("Save to Library", enabled: pending == nil && !groupName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) { [weak self] in guard let self else { return }; self.perform(["kind": "captureGroup", "name": self.groupName, "description": self.groupDescription]) }
        cancelToolRow()
    }
    private func localGroupPrompt(_ title: String, description: Bool) {
        guard presentedViewController == nil, let group = state.tools.group else { return }
        let alert = UIAlertController(title: title, message: nil, preferredStyle: .alert)
        alert.addTextField { [weak self] in $0.text = description ? self?.groupDescription : self?.groupName; $0.accessibilityLabel = title }
        let done = UIAlertAction(title: "Apply", style: .default) { [weak self, weak alert] _ in
            guard let self, self.state.tools.group?.id == group.id, let text = alert?.textFields?.first?.text, text.utf16.count <= 10000 else { return }
            if description { self.groupDescription = text } else { self.groupName = text }; self.perform(["kind": "editGroup", "name": self.groupName, "description": self.groupDescription])
        }
        alert.textFields?.first?.addAction(UIAction { [weak alert, weak done] _ in done?.isEnabled = (alert?.textFields?.first?.text?.utf16.count ?? 0) <= 10000 }, for: .editingChanged)
        alert.addAction(done); alert.addAction(UIAlertAction(title: "Cancel", style: .cancel)); present(alert, animated: true)
    }
    private func viewRows() {
        add("Capture View", symbol: "plus") { [weak self] in self?.perform(["kind": "captureView"]) }
        if state.views.isEmpty { add("No saved views", "Capture the current camera and collapsed groups.", enabled: false) }
        for v in state.views {
            add(v.name, state.editor.canvas.activeViewId == v.id ? "Current view" : nil, symbol: "rectangle.on.rectangle") { [weak self] in
                guard let self else { return }
                self.choose(v.name, choices: [
                    ("Go to View", false, { self.perform(["kind": "loadView", "id": v.id]) }),
                    ("Update to Current View", false, { self.perform(["kind": "recaptureView", "id": v.id]) }),
                    ("Rename", false, { self.textPrompt("View name", text: v.name) { name in self.envelope(["kind": "renameView", "id": v.id, "name": name]) } }),
                    ("Delete", true, { self.perform(["kind": "deleteView", "id": v.id]) })
                ])
            }
        }
    }
    private func problemRows() {
        if state.problems.isEmpty { add("Nothing to report", "Every connection resolves and every loop has a solver.", enabled: false) }
        add("Close Problems", symbol: "xmark") { [weak self] in self?.editor(["kind": "toggleProblems"]) }
        let groups = [("Errors", state.problems.filter { $0.source == "model" && $0.severity == "error" }), ("Warnings", state.problems.filter { $0.source == "model" && $0.severity == "warning" }), ("When opened", state.problems.filter { $0.source == "open" }), ("Notes", state.problems.filter { $0.source == "model" && $0.severity == "note" })]
        for (title, problems) in groups where !problems.isEmpty {
            if title == "Notes" {
                add("Notes (\(problems.count))", notesOpen ? "Hide notes" : "Show notes", symbol: notesOpen ? "chevron.down" : "chevron.right") { [weak self] in self?.notesOpen.toggle(); self?.rebuild() }
                if !notesOpen { continue }
            } else { add("\(title) (\(problems.count))", enabled: false) }
        for p in problems {
            problemRowsByIndex[rows.count] = p
            add(p.text, [p.detail, p.fix ?? ""].filter { !$0.isEmpty }.joined(separator: "\n"), symbol: p.severity == "error" ? "exclamationmark.circle" : p.severity == "warning" ? "exclamationmark.triangle" : "info.circle") { [weak self] in
                guard let self else { return }
                var choices: [(String, Bool, () -> Void)] = [
                    ("Reveal", false, { self.perform(["kind": "problem", "key": p.key, "action": "reveal"]) }),
                    ("Expand and Reveal", false, { self.perform(["kind": "problem", "key": p.key, "action": "expand"]) })
                ]
                if p.open { choices.append(("Open Editor", false, { self.perform(["kind": "problem", "key": p.key, "action": "open"]) })) }
                if let fix = p.fix { choices.append((fix, false, { self.perform(["kind": "problem", "key": p.key, "action": "fix"]) })) }
                self.choose(p.text, choices: choices)
            }
        }
        }
        if state.problems.contains(where: { $0.source == "open" }) { add("Dismiss File-opening Notes") { [weak self] in self?.perform(["kind": "dismissOpened"]) } }
    }
    private func selectionRows() {
        let e = state.editor
        if e.selection.isEmpty { add("Select elements", "Tap or long-press elements to select them.", enabled: false) }
        for item in e.selection { add(item.name, "Element actions", symbol: "checkmark.circle") { [weak self] in guard let self, let element = self.state.tools.elements.first(where: { $0.id == item.id }) else { return }; self.elementActions(element) } }
        add("Wrap in Group", enabled: enabled && e.canWrapGroup) { [weak self] in self?.editor(["kind": "wrap", "type": "group"]) }
        add("Wrap in Partition", enabled: enabled && e.canWrapPartition) { [weak self] in self?.editor(["kind": "wrap", "type": "partition"]) }
        add("Save Group to Library", enabled: enabled && e.canSaveGroup) { [weak self] in self?.editor(["kind": "requestSaveGroup"]) }
        add("Clear Selection", enabled: enabled && !e.selection.isEmpty) { [weak self] in self?.editor(["kind": "clearSelection"]) }
    }
    private func processRows() {
        let d = state.editor.processDraft
        if d.steps.isEmpty { add("Build a process", "Tap elements in execution order, or tap an existing process to edit it.", enabled: false) }
        for step in d.steps { add("\(step.occurrence + 1). \(step.name)", "Remove this step", symbol: "minus.circle") { [weak self] in self?.editor(["kind": "removeProcessStep", "occurrence": step.occurrence]) } }
        add(d.arrowheads ? "Arrowheads: On" : "Arrowheads: Off", symbol: d.arrowheads ? "checkmark" : nil) { [weak self] in self?.editor(["kind": "setProcessArrowheads", "value": !d.arrowheads]) }
        add("Create Process", enabled: enabled && d.canCommit) { [weak self] in self?.editor(["kind": "commitProcess"]) }
        add("Clear Process", enabled: enabled && !d.steps.isEmpty) { [weak self] in self?.editor(["kind": "cancelProcess"]) }
    }
    private func exportRows() {
        let x = state.exporting
        if !x.available { add("Add an element before exporting", enabled: false) }
        add("Format", x.format.uppercased()) { [weak self] in self?.choose("Format", choices: ["svg", "pdf"].map { format in (format.uppercased(), false, { self?.perform(["kind": "exportFormat", "format": format]) }) }) }
        for (label, value, width) in [("Width", x.width, true), ("Height", x.height, false)] {
            add(label, "\(value.formatted()) \(x.unit)") { [weak self] in self?.numberPrompt(label, value: value, min: 0.01, max: 100000) { [weak self] value in self?.envelope(["kind": "exportSize", "width": width ? value : x.width, "height": width ? x.height : value, "unit": x.unit]) } }
        }
        add("Units", x.unit) { [weak self] in self?.choose("Units", choices: ["in", "mm", "cm"].map { unit in
            let factors = ["in": 1.0, "mm": 1 / 25.4, "cm": 1 / 2.54], ratio = factors[x.unit]! / factors[unit]!
            return (unit, false, { self?.perform(["kind": "exportSize", "width": x.width * ratio, "height": x.height * ratio, "unit": unit]) })
        }) }
        add("Diagram scale", "\(Int((x.scale * 100).rounded()))%") { [weak self] in self?.numberPrompt("Diagram scale (%)", value: x.scale * 100, min: 10, max: 200) { [weak self] v in self?.envelope(["kind": "exportScale", "value": v / 100]) } }
        add("Font size", "\(x.font.formatted()) pt") { [weak self] in self?.numberPrompt("Font size (pt)", value: x.font, min: 4, max: 100000) { [weak self] v in self?.envelope(["kind": "exportFont", "value": v]) } }
        add(x.linked ? "Font linked to scale" : "Font independent of scale", symbol: x.linked ? "link" : "link.badge.plus") { [weak self] in self?.perform(["kind": "exportLinked", "value": !x.linked]) }
        add("Center Horizontally") { [weak self] in self?.perform(["kind": "alignH"]) }
        add("Center Vertically") { [weak self] in self?.perform(["kind": "alignV"]) }
        add("Export \(x.format.uppercased())", symbol: "square.and.arrow.up", enabled: enabled && x.available) { [weak self] in self?.perform(["kind": "export"]) }
        add("Done") { [weak self] in self?.editor(["kind": "setMode", "mode": "pan"]) }
    }
    private func choose(_ title: String, choices: [(String, Bool, () -> Void)]) {
        guard presentedViewController == nil else { return }
        let alert = UIAlertController(title: title, message: nil, preferredStyle: .actionSheet)
        let captured = state
        for (name, destructive, run) in choices { alert.addAction(UIAlertAction(title: name, style: destructive ? .destructive : .default) { [weak self] _ in
            guard let self, self.valid, self.state.sameSession(captured), self.state.revision == captured.revision else {
                self?.message = "The diagram changed while this menu was open. Please try again."; self?.rebuild(); return
            }
            run()
        }) }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        alert.popoverPresentationController?.sourceView = table
        alert.popoverPresentationController?.sourceRect = CGRect(x: table.bounds.midX, y: table.bounds.midY, width: 1, height: 1)
        present(alert, animated: true)
    }
    private func textPrompt(_ title: String, text: String, make: @escaping (String) -> [String: Any]?) {
        prompt(title, text: text, keyboard: .default, valid: { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && $0.utf16.count <= 10000 }, make: { make($0.trimmingCharacters(in: .whitespacesAndNewlines)) })
    }
    private func numberPrompt(_ title: String, value: Double, min: Double, max: Double, make: @escaping (Double) -> [String: Any]?) {
        let parse: (String) -> Double? = { Double($0.replacingOccurrences(of: ",", with: ".")) }
        prompt(title, text: String(value), keyboard: .decimalPad, valid: { parse($0).map { $0.isFinite && $0 >= min && $0 <= max } ?? false }, make: { parse($0).flatMap(make) })
    }
    private func prompt(_ title: String, text: String, keyboard: UIKeyboardType, valid: @escaping (String) -> Bool, make: @escaping (String) -> [String: Any]?) {
        guard presentedViewController == nil else { return }
        // Capture scene/version before editing. A later document update cannot retarget this input.
        let original = envelope([:])
        let alert = UIAlertController(title: title, message: nil, preferredStyle: .alert)
        alert.addTextField { $0.text = text; $0.keyboardType = keyboard; $0.accessibilityLabel = title }
        let done = UIAlertAction(title: "Apply", style: .default) { [weak self, weak alert] _ in
            guard let self, let value = alert?.textFields?.first?.text, valid(value), var command = make(value), let original else { return }
            command["surfaceId"] = original["surfaceId"]; command["revision"] = original["revision"]; command["document"] = original["document"]
            self.perform([:], captured: command)
        }
        done.isEnabled = valid(text)
        alert.textFields?.first?.addAction(UIAction { [weak alert, weak done] _ in done?.isEnabled = valid(alert?.textFields?.first?.text ?? "") }, for: .editingChanged)
        alert.addAction(done); alert.addAction(UIAlertAction(title: "Cancel", style: .cancel)); present(alert, animated: true)
    }
    override var canBecomeFirstResponder: Bool { true }
    override var keyCommands: [UIKeyCommand]? {
        guard state.editor.problems.open, presentedViewController == nil else { return nil }
        return [UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(closeProblemPanel)), UIKeyCommand(input: "\u{8}", modifierFlags: [], action: #selector(removeFocusedProblem))]
    }
    @objc private func closeProblemPanel() { if enabled { editor(["kind": "toggleProblems"]) } }
    @objc private func removeFocusedProblem() {
        guard enabled, let key = state.activeProblem, let problem = state.problems.first(where: { $0.key == key }), problem.removal else { return }
        perform(["kind": "problem", "key": key, "action": "fix"])
    }
    func tableView(_ tableView: UITableView, didUpdateFocusIn context: UITableViewFocusUpdateContext, with coordinator: UIFocusAnimationCoordinator) {
        guard enabled, let index = context.nextFocusedIndexPath, let problem = problemRowsByIndex[index.row], problem.key != state.activeProblem else { return }
        perform(["kind": "problem", "key": problem.key, "action": "reveal"])
    }
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { rows.count }
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let row = rows[indexPath.row], cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        var config = cell.defaultContentConfiguration(); config.text = row.0; config.secondaryText = row.1; config.image = row.2.flatMap(UIImage.init(systemName:)); config.textProperties.numberOfLines = 0; config.secondaryTextProperties.numberOfLines = 0
        config.textProperties.color = row.3 ? .label : .secondaryLabel
        cell.contentConfiguration = config; cell.selectionStyle = row.3 ? .default : .none
        cell.accessibilityTraits = row.3 ? .button : .staticText
        if let problem = problemRowsByIndex[indexPath.row], problem.key == state.activeProblem { cell.accessibilityTraits.insert(.selected); cell.accessoryType = .checkmark }
        return cell
    }
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard rows.indices.contains(indexPath.row), rows[indexPath.row].3 else { return }; rows[indexPath.row].4()
    }
}
