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

/// A child overlay in the permanent shell. List/detail is presentation, never a route stack.
final class PreludeLibraryController: UIViewController, UITableViewDataSource, UITableViewDelegate, UISearchBarDelegate, UITextViewDelegate {
    var send: (([String: Any]) -> String?)?
    private(set) var state: LibraryState
    /// The page's name, under the top safe area: the way back and New Type stand in the bar.
    private let heading = UILabel()
    private(set) lazy var backItem = PreludeStripItems.back(label: "Back", identifier: "prelude.library.back") { [weak self] in self?.goBack() }
    private lazy var newTypeItem = PreludeStripItems.action(title: "New Type", symbol: "plus", identifier: "prelude.library.newType") { [weak self] in self?.transition("newType") }
    private lazy var filterItem: UIBarButtonItem = {
        let item = UIBarButtonItem(title: "Filter by Kind", image: UIImage(systemName: "line.3.horizontal.decrease"), menu: nil)
        item.accessibilityLabel = "Filter by Kind"; item.accessibilityIdentifier = "prelude.library.filter"
        if #available(iOS 27.1, *) { item.axisBehavior = .verticalPreferred }
        return item
    }()
    private var barActions: [UIBarButtonItem] = []
    /// The text areas' editing height, dropped when they only show a built-in type's ports.
    private var editFloors: [NSLayoutConstraint] = []
    private let readOnlyNote = UILabel()
    private let sections = UISegmentedControl(items: ["Types", "Groups"])
    private let search = UISearchBar()
    private let list = UITableView(frame: .zero, style: .insetGrouped)
    private let listPane = UIStackView()
    private let panes = UIStackView()
    private var listWidth: NSLayoutConstraint?
    private let detailScroll = UIScrollView()
    private let detail = UIStackView()
    private let messages = UILabel()
    private let formStatus = UILabel()
    private let name = UITextField()
    private let kind = UIButton(type: .system)
    private let inputs = UITextView()
    private let outputs = UITextView()
    private let descriptionField = UITextView()
    private let preview = UIImageView()
    private let previewStatus = UILabel()
    private let save = UIButton(type: .system)
    private let revert = UIButton(type: .system)
    private let duplicate = UIButton(type: .system)
    private let delete = UIButton(type: .system)
    private let retryEdit = UIButton(type: .system)
    private let discardEdit = UIButton(type: .system)
    private var identity = ""
    private var localType: LibraryTypeValues?
    private var localGroup: LibraryGroupValues?
    private var editRequest: String?
    private var sentRevision: Double = 0
    private var editResult: LibraryResult?
    // Unacknowledged input belongs to this draft, even when a command is rejected.
    private var hasLocalEdits = false
    private var editError: String?
    private var canRetryStaleEdit = true
    private var retiredEditRequests = Set<String>()
    private var backRequest: String?
    private var actionPending = false
    private var questionID: String?
    private var question: UIAlertController?
    private var images: [String: UIImage] = [:]
    private var imageOrder: [String] = []
    private var previewRequests: [String: String] = [:]
    private var requestedPreviews = Set<String>()
    private var previewErrors = Set<String>()
    private var renderedMembers = ""
    private var lastResult = ""
    private var valid = true

    init(state: LibraryState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = EditorAppearance.page; list.backgroundColor = .clear
        heading.text = "Library"; heading.font = .preferredFont(forTextStyle: .largeTitle).bold(); heading.adjustsFontForContentSizeCategory = true
        heading.accessibilityTraits = .header
        readOnlyNote.numberOfLines = 0; readOnlyNote.font = .preferredFont(forTextStyle: .subheadline); readOnlyNote.textColor = .secondaryLabel; readOnlyNote.adjustsFontForContentSizeCategory = true
        readOnlyNote.accessibilityIdentifier = "prelude.library.readonly"
        sections.accessibilityLabel = "Library section"
        sections.addTarget(self, action: #selector(sectionChanged), for: .valueChanged)
        search.delegate = self; search.placeholder = "Search types"; search.searchTextField.accessibilityIdentifier = "prelude.library.search"
        list.dataSource = self; list.delegate = self; list.keyboardDismissMode = .interactive
        list.accessibilityIdentifier = "prelude.library.list"
        listPane.axis = .vertical
        search.searchBarStyle = .minimal
        [search, list].forEach(listPane.addArrangedSubview)
        panes.axis = .horizontal; panes.spacing = 1
        panes.addArrangedSubview(listPane); panes.addArrangedSubview(detailScroll)
        detail.axis = .vertical; detail.spacing = 14
        detailScroll.keyboardDismissMode = .interactive
        detailScroll.addSubview(detail); detail.translatesAutoresizingMaskIntoConstraints = false
        let margins = detailScroll.contentLayoutGuide
        NSLayoutConstraint.activate([
            detail.leadingAnchor.constraint(equalTo: margins.leadingAnchor, constant: 20), detail.trailingAnchor.constraint(equalTo: margins.trailingAnchor, constant: -20),
            detail.topAnchor.constraint(equalTo: margins.topAnchor, constant: 20), detail.bottomAnchor.constraint(equalTo: margins.bottomAnchor, constant: -20),
            detail.widthAnchor.constraint(equalTo: detailScroll.frameLayoutGuide.widthAnchor, constant: -40)
        ])
        messages.numberOfLines = 0; messages.font = .preferredFont(forTextStyle: .footnote); messages.textColor = .secondaryLabel
        let top = UIStackView(arrangedSubviews: [heading, sections, messages]); top.axis = .vertical; top.spacing = 12
        top.isLayoutMarginsRelativeArrangement = true; top.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20)
        let stack = UIStackView(arrangedSubviews: [top, panes]); stack.axis = .vertical; stack.spacing = 8
        view.addSubview(stack); stack.translatesAutoresizingMaskIntoConstraints = false
        let safe = view.safeAreaLayoutGuide
        // Below the top safe area and clear of the display's rounded corner, with no bar of its own
        let flush = stack.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8); flush.priority = .defaultLow
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: safe.leadingAnchor), stack.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
                                     stack.topAnchor.constraint(greaterThanOrEqualTo: safe.topAnchor, constant: 8), stack.topAnchor.constraint(greaterThanOrEqualTo: view.topAnchor, constant: 24), flush,
                                     stack.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)])
        list.preservesSuperviewLayoutMargins = false; list.insetsLayoutMarginsFromSafeArea = false
        list.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20)
        search.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20)
        // No grouped-table band between the search field and the first row
        list.sectionHeaderHeight = 8; list.sectionHeaderTopPadding = 0
        heading.setContentHuggingPriority(.required, for: .vertical)
        sections.setContentHuggingPriority(.required, for: .vertical)
        messages.setContentHuggingPriority(.required, for: .vertical)
        // Column geometry outranks text compression so long guidance wraps.
        // Disable the ratio when a single pane owns the compact layout.
        listWidth = listPane.widthAnchor.constraint(equalTo: panes.widthAnchor, multiplier: 0.38)
        // Filled as the port boxes below are: the system's rounded border draws an opaque black box in the dark theme
        name.borderStyle = .none; name.layer.cornerRadius = 8; name.layer.cornerCurve = .continuous; name.leftViewMode = .always
        name.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        name.font = .preferredFont(forTextStyle: .body); name.clearButtonMode = .whileEditing
        name.accessibilityIdentifier = "prelude.library.name"; name.addTarget(self, action: #selector(fieldsChanged), for: .editingChanged)
        for text in [inputs, outputs, descriptionField] {
            text.delegate = self; text.font = .preferredFont(forTextStyle: .body); text.isScrollEnabled = false
            text.backgroundColor = .secondarySystemBackground; text.layer.cornerRadius = 8
            let floor = text.heightAnchor.constraint(greaterThanOrEqualToConstant: 88); floor.isActive = true; editFloors.append(floor)
            text.autocorrectionType = .no; text.autocapitalizationType = .none
        }
        inputs.accessibilityIdentifier = "prelude.library.inputs"; outputs.accessibilityIdentifier = "prelude.library.outputs"; descriptionField.accessibilityIdentifier = "prelude.library.description"
        formStatus.numberOfLines = 0; formStatus.font = .preferredFont(forTextStyle: .footnote); formStatus.textColor = .systemRed
        formStatus.accessibilityIdentifier = "prelude.library.editstatus"
        preview.contentMode = .scaleAspectFit; preview.heightAnchor.constraint(equalToConstant: 220).isActive = true
        preview.isAccessibilityElement = true; preview.accessibilityLabel = "Group diagram preview"; preview.accessibilityIdentifier = "prelude.library.preview"
        previewStatus.numberOfLines = 0; previewStatus.textColor = .secondaryLabel; previewStatus.font = .preferredFont(forTextStyle: .footnote)
        button(save, "Save", "checkmark") { [weak self] in self?.act("save") }
        button(revert, "Revert", "arrow.uturn.backward") { [weak self] in self?.act("revert") }
        button(duplicate, "Duplicate", "plus.square.on.square") { [weak self] in self?.act("duplicate") }
        button(delete, "Delete", "trash") { [weak self] in self?.act("delete") }; delete.tintColor = .systemRed
        button(retryEdit, "Retry edit", "arrow.clockwise") { [weak self] in self?.retryPendingEdit() }
        button(discardEdit, "Discard pending input", "xmark") { [weak self] in self?.discardPendingEdit() }
        kind.showsMenuAsPrimaryAction = true
        apply(state)
    }
    private func button(_ button: UIButton, _ title: String, _ symbol: String, _ action: @escaping () -> Void) {
        var config = UIButton.Configuration.bordered(); config.title = title; config.image = UIImage(systemName: symbol); config.imagePadding = 6
        button.configuration = config; button.accessibilityIdentifier = "prelude.library.\(title.replacingOccurrences(of: " ", with: "").lowercased())"
        button.addAction(UIAction { _ in action() }, for: .touchUpInside)
    }
    private func label(_ text: String, title: Bool = false) -> UILabel {
        let label = UILabel(); label.text = text; label.numberOfLines = 0; label.font = .preferredFont(forTextStyle: title ? .headline : .body); label.adjustsFontForContentSizeCategory = true
        return label
    }
    private func field(_ title: String, _ field: UIView) { let l = label(title, title: true); field.accessibilityLabel = title; detail.addArrangedSubview(l); detail.addArrangedSubview(field) }
    private var draftID: String { state.section == "types" ? state.typeDraft?.id ?? "" : state.groupDraft?.id ?? "" }
    private var hasDetail: Bool { !draftID.isEmpty }
    private var cleanTransport: Bool {
        editRequest == nil && !hasLocalEdits && localMatchesState
    }
    private var localMatchesState: Bool { state.section == "types" ? localType == state.typeDraft?.values : localGroup == state.groupDraft?.values }
    func apply(_ next: LibraryState) {
        guard valid else { return }
        state = next
        let previewKeys = Set(state.groups.map(\.previewKey) + [state.selectedGroup?.previewKey].compactMap { $0 })
        requestedPreviews.formIntersection(previewKeys)
        guard isViewLoaded else { return }
        let newIdentity = "\(state.section):\(draftID)"
        let membersKey = state.members.map { "\($0.depth):\($0.name):\($0.type)" }.joined(separator: "\n")
        if identity != newIdentity || renderedMembers != membersKey {
            let changedIdentity = identity != newIdentity
            identity = newIdentity; renderedMembers = membersKey
            if changedIdentity {
                if let editRequest, editResult == nil { retiredEditRequests.insert(editRequest) }
                editRequest = nil; editResult = nil; localType = state.typeDraft?.values; localGroup = state.groupDraft?.values; lastResult = ""
                hasLocalEdits = false; editError = nil; canRetryStaleEdit = true
                view.endEditing(true); updateFields(force: true)
            }
            rebuildDetail()
        }
        if editRequest == nil && !hasLocalEdits {
            localType = state.typeDraft?.values; localGroup = state.groupDraft?.values
            updateFields()
        }
        sections.selectedSegmentIndex = state.section == "types" ? 0 : 1
        sections.isEnabled = !state.busy && cleanTransport && !actionPending
        search.placeholder = state.section == "types" ? "Search types" : "Search groups"
        let searchText = state.section == "types" ? state.typeSearch : state.groupSearch
        if search.text != searchText && !search.searchTextField.isFirstResponder { search.text = searchText }
        filterItem.menu = UIMenu(title: "Kind", options: .singleSelection, children: (["all"] + LibraryWire.kinds).map { value in UIAction(title: kindLabel(value), state: value == state.typeFilter ? .on : .off) { [weak self] _ in
            guard let self else { return }; _ = self.send?(["kind": "filterTypes", "filter": value, "search": self.search.text ?? ""])
        } })
        // A filter in force fills its symbol, as the system's filter buttons do
        filterItem.image = UIImage(systemName: state.typeFilter == "all" ? "line.3.horizontal.decrease" : "line.3.horizontal.decrease.circle.fill")
        filterItem.accessibilityValue = kindLabel(state.typeFilter)
        installBarItems()
        messages.text = ([state.busy ? "Working…" : "", !state.writable ? "Library is read-only on this platform." : ""] + state.messages + [lastResult]).filter { !$0.isEmpty }.joined(separator: "\n")
        messages.isHidden = messages.text?.isEmpty ?? true
        list.reloadData(); updatePreview(); finishEditIfReady(); updateControls(); adaptiveLayout()
        updateQuestion()
    }
    private func rebuildDetail() {
        detail.arrangedSubviews.forEach { detail.removeArrangedSubview($0); $0.removeFromSuperview() }
        guard hasDetail else {
            detail.addArrangedSubview(label(state.section == "types" ? "Select a type to view or edit it. Create a New Type, or duplicate a built-in type to make your own." : "Select a saved group. Groups can be captured from the diagram editor.")); return
        }
        detail.addArrangedSubview(label(state.section == "types" ? "Element Type" : "Saved Group", title: true))
        // A built-in type says once that it is read-only, with Duplicate beside the sentence
        // rather than below a form it cannot change
        detail.addArrangedSubview(readOnlyNote)
        if state.section == "types" { detail.addArrangedSubview(duplicate) }
        field("Name", name)
        if state.section == "types" {
            let editable = state.typeDraft?.editable ?? true
            field("Kind", kind); field(editable ? "Inputs (one port per line)" : "Inputs", inputs); field(editable ? "Outputs (one port per line)" : "Outputs", outputs)
        } else {
            field("Description", descriptionField); detail.addArrangedSubview(preview); detail.addArrangedSubview(previewStatus)
            if let group = state.selectedGroup { detail.addArrangedSubview(label("\(Int(group.elementCount)) elements · \(Int(group.connectionCount)) connections")) }
            detail.addArrangedSubview(label("Members", title: true))
            for member in state.members {
                let row = label(String(repeating: "  ", count: min(Int(member.depth), 20)) + member.name + " · " + kindLabel(member.type))
                row.accessibilityLabel = "\(member.name), \(kindLabel(member.type)), nesting level \(Int(member.depth))"; detail.addArrangedSubview(row)
            }
            detail.addArrangedSubview(label("Edit group structure after placing it in a diagram."))
        }
        detail.addArrangedSubview(formStatus)
        [retryEdit, discardEdit].forEach(detail.addArrangedSubview)
        // Vertical actions keep full native hit targets at compact widths and large text sizes.
        [save, revert, delete].forEach(detail.addArrangedSubview)
    }
    private func updateFields(force: Bool = false) {
        let type = localType, group = localGroup
        if force || !name.isFirstResponder { name.text = state.section == "types" ? type?.name : group?.name }
        // A read-only type with no ports says so rather than showing an empty box
        let fixed = state.section == "types" && !(state.typeDraft?.editable ?? true)
        if force || !inputs.isFirstResponder { inputs.text = type.map { fixed && $0.inputs.isEmpty ? "None" : $0.inputs.joined(separator: "\n") } }
        if force || !outputs.isFirstResponder { outputs.text = type.map { fixed && $0.outputs.isEmpty ? "None" : $0.outputs.joined(separator: "\n") } }
        if force || !descriptionField.isFirstResponder { descriptionField.text = group?.description }
        kind.setTitle(kindLabel(type?.type ?? "explicit"), for: .normal)
        kind.menu = UIMenu(children: LibraryWire.kinds.map { value in UIAction(title: kindLabel(value), state: value == type?.type ? .on : .off) { [weak self] _ in
            guard let self else { return }; self.localType?.type = value; self.kind.setTitle(self.kindLabel(value), for: .normal); self.localInputChanged()
        } })
    }
    private func updateControls() {
        let type = state.typeDraft, group = state.groupDraft
        let editable = state.section == "types" ? type?.editable ?? false : group?.editable ?? false
        name.isEnabled = editable; kind.isEnabled = editable; inputs.isEditable = editable; outputs.isEditable = editable; descriptionField.isEditable = editable
        // Read-only values are shown as text, not as fields that look editable
        name.backgroundColor = editable ? .secondarySystemBackground : .clear; name.textColor = .label
        name.leftView = editable ? UIView(frame: CGRect(x: 0, y: 0, width: 9, height: 1)) : nil
        for text in [inputs, outputs, descriptionField] { text.backgroundColor = editable ? .secondarySystemBackground : .clear; text.textContainerInset = editable ? UIEdgeInsets(top: 8, left: 4, bottom: 8, right: 4) : .zero; text.textContainer.lineFragmentPadding = editable ? 5 : 0 }
        kind.configuration?.contentInsets = editable ? NSDirectionalEdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12) : .zero
        kind.contentHorizontalAlignment = .leading; kind.setTitleColor(.label, for: .disabled)
        editFloors.forEach { $0.isActive = editable }
        for text in [inputs, outputs] { text.textColor = editable || text.text != "None" ? .label : .secondaryLabel }
        let builtin = state.section == "types" && !(type?.editable ?? true)
        readOnlyNote.text = builtin ? "Built-in types are read-only. Duplicate this one to make an editable copy." : nil
        readOnlyNote.isHidden = !builtin
        save.isHidden = !editable; revert.isHidden = !editable; delete.isHidden = !editable && !(state.section == "types" ? type?.canDelete ?? false : group?.canDelete ?? false)
        let enabled = cleanTransport && !state.busy && !actionPending
        save.isEnabled = enabled && (state.section == "types" ? type?.canSave ?? false : group?.canSave ?? false)
        revert.isEnabled = enabled && (state.section == "types" ? type?.dirty ?? false : group?.dirty ?? false)
        delete.isEnabled = enabled && (state.section == "types" ? type?.canDelete ?? false : group?.canDelete ?? false)
        duplicate.isHidden = state.section != "types"; duplicate.isEnabled = enabled && (type?.canDuplicate ?? false)
        list.allowsSelection = enabled
        backItem.isEnabled = enabled && backRequest == nil
        // Out of a detail it is named for the list it returns to, as the Element Types screen does
        backItem.accessibilityLabel = hasDetail && listPane.isHidden ? (state.section == "types" ? "Back to Types" : "Back to Groups") : "Back"
        newTypeItem.isEnabled = enabled && state.section == "types" && state.writable; filterItem.isEnabled = enabled
        let errors = state.section == "types" ? type?.errors ?? [] : group?.errors ?? []
        let dirty = state.section == "types" ? type?.dirty ?? false : group?.dirty ?? false
        // What is wrong with a draft is said once it has been edited: a new type opens empty,
        // and "Name is required" before a letter is typed is a reproach, not help
        formStatus.text = ([editError ?? ""] + (dirty ? errors : []) + [dirty ? "Unsaved changes" : ""]).filter { !$0.isEmpty }.joined(separator: "\n")
        formStatus.isHidden = formStatus.text?.isEmpty ?? true
        retryEdit.isHidden = editError == nil; discardEdit.isHidden = editError == nil
        retryEdit.isEnabled = editRequest == nil && editable
        discardEdit.isEnabled = editRequest == nil || editResult?.status == "stale"
        sections.isEnabled = enabled
    }
    private func kindLabel(_ value: String) -> String { value == "all" ? "All" : value.prefix(1).uppercased() + value.dropFirst() }
    private func adaptiveLayout() {
        let compact = view.safeAreaLayoutGuide.layoutFrame.width < 700 || traitCollection.preferredContentSizeCategory.isAccessibilityCategory
        listWidth?.isActive = !compact
        listPane.isHidden = compact && hasDetail; detailScroll.isHidden = compact && !hasDetail
        if valid { installBarItems() }
    }
    override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); adaptiveLayout(); updateQuestion() }
    @objc private func sectionChanged() {
        guard cleanTransport else { return }; view.endEditing(true); _ = send?(["kind": "section", "section": sections.selectedSegmentIndex == 0 ? "types" : "groups", "expectedRevision": state.intentRevision])
    }
    private func transition(_ kind: String) { guard cleanTransport, !state.busy else { return }; view.endEditing(true); _ = send?(["kind": kind, "expectedRevision": state.intentRevision]) }
    private func routeBack() { guard cleanTransport, !state.busy, backRequest == nil else { return }; view.endEditing(true); backRequest = send?(["kind": "back"]); updateControls() }
    private func act(_ kind: String) {
        guard cleanTransport, !state.busy, !actionPending else { return }
        view.endEditing(true)
        let revision = state.section == "types" ? state.typeDraft?.revision : state.groupDraft?.revision
        guard let revision else { return }
        actionPending = true
        _ = send?(["kind": kind, "section": state.section, "draftId": draftID, "expectedRevision": revision]); updateControls()
    }
    @objc private func fieldsChanged() {
        if state.section == "types" {
            localType?.name = name.text ?? ""; localType?.inputs = ports(inputs.text); localType?.outputs = ports(outputs.text)
        } else { localGroup?.name = name.text ?? ""; localGroup?.description = descriptionField.text ?? "" }
        localInputChanged()
    }
    func textViewDidChange(_ textView: UITextView) { fieldsChanged() }
    private func ports(_ text: String) -> [String] { text.isEmpty ? [] : text.components(separatedBy: "\n") }
    private func localInputChanged() {
        hasLocalEdits = true; canRetryStaleEdit = true
        if editRequest == nil { editError = nil }
        flushEdits()
    }
    private func retryPendingEdit() {
        guard valid, editRequest == nil, hasLocalEdits else { return }
        canRetryStaleEdit = true; flushEdits()
    }
    private func discardPendingEdit() {
        guard valid, editRequest == nil || editResult?.status == "stale" else { return }
        // Only discard local input: the shared draft still owns Save/Revert/exit decisions.
        editRequest = nil; editResult = nil; hasLocalEdits = false; editError = nil; canRetryStaleEdit = true
        localType = state.typeDraft?.values; localGroup = state.groupDraft?.values
        view.endEditing(true); updateFields(force: true); updateControls()
    }
    private func flushEdits() {
        guard valid, editRequest == nil else { updateControls(); return }
        let values: [String: Any], revision: Double
        if state.section == "types", let d = state.typeDraft, let localType, localType != d.values { values = localType.wire; revision = d.revision }
        else if state.section == "groups", let d = state.groupDraft, let localGroup, localGroup != d.values { values = localGroup.wire; revision = d.revision }
        else { hasLocalEdits = false; editError = nil; updateControls(); return }
        sentRevision = revision; editResult = nil
        let command: [String: Any] = ["kind": state.section == "types" ? "editType" : "editGroup", "draftId": draftID, "expectedRevision": revision, "values": values]
        if !LibraryWire.command(command) {
            editError = "This edit exceeds the native transport limits. Shorten the text or discard pending input."
        } else {
            editRequest = send?(command)
            editError = editRequest == nil ? "This edit could not be sent. Retry or discard pending input." : nil
        }
        updateControls()
    }
    private func finishEditIfReady() {
        guard editRequest != nil, let result = editResult else { return }
        let revision = state.section == "types" ? state.typeDraft?.revision ?? 0 : state.groupDraft?.revision ?? 0
        if (result.status == "applied" || result.status == "stale") && revision <= sentRevision {
            if result.status == "stale" { editError = "The draft changed. Waiting for its latest state; you can discard pending input." }
            return
        }
        editRequest = nil; editResult = nil
        if result.status == "applied" {
            updateFields(); flushEdits()
        } else if result.status == "stale" && canRetryStaleEdit {
            // Rebase once, only after a newer snapshot of the same draft. A second
            // rejection requires user recovery, never an unbounded command loop.
            canRetryStaleEdit = false; flushEdits()
        } else {
            editError = (result.error ?? "This edit was not accepted (\(result.status)).") + " Your input is kept. Retry, edit the fields, or discard pending input."
        }
    }
    func complete(_ requestID: String, _ result: LibraryResult) {
        guard valid else { return }
        if retiredEditRequests.remove(requestID) != nil { return }
        if requestID == editRequest {
            editResult = result; finishEditIfReady(); updateControls(); return
        }
        let previewKey = previewRequests.removeValue(forKey: requestID)
        if let asset = result.preview {
            if let png = asset.png, let data = Data(base64Encoded: png), let image = UIImage(data: data) { images[asset.key] = image; imageOrder.removeAll { $0 == asset.key }; imageOrder.append(asset.key) }
            else { previewErrors.insert(asset.key) }
            if images.count > 64, let evicted = imageOrder.first(where: { $0 != state.selectedGroup?.previewKey }) {
                images.removeValue(forKey: evicted); requestedPreviews.remove(evicted); imageOrder.removeAll { $0 == evicted }
            }
            list.reloadData(); updatePreview(); return
        }
        if let previewKey { previewErrors.insert(previewKey); updatePreview(); return }
        if result.status != "preview" && result.status != "applied" && result.status != "decision" && result.status != "committed" && result.status != "unchanged" {
            lastResult = result.error ?? "Library request: \(result.status)."
        } else if result.status == "written" { lastResult = "Changes saved." }
        if requestID == backRequest { backRequest = nil }
        actionPending = false
        messages.text = (state.messages + [lastResult]).filter { !$0.isEmpty }.joined(separator: "\n"); messages.isHidden = messages.text?.isEmpty ?? true
        updateControls()
    }
    private func updateQuestion() {
        guard isViewLoaded, view.window != nil else { return }
        guard state.decision?.id != questionID else { return }
        if let question { question.dismiss(animated: false); self.question = nil; questionID = nil }
        guard let d = state.decision else { return }
        questionID = d.id
        let deleting = d.kind == "delete"
        let alert = UIAlertController(title: deleting ? "Delete \(d.name)?" : "Discard unsaved changes?", message: deleting ? "Saved diagrams keep their own copy. This removes the entry from your library." : "Your unsaved library edits will be lost.", preferredStyle: .alert)
        let resolve: (Bool) -> Void = { [weak self] approve in guard let self, self.valid else { return }; _ = self.send?(["kind": "resolveDecision", "decisionId": d.id, "approve": approve]) }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in resolve(false) })
        alert.addAction(UIAlertAction(title: deleting ? "Delete" : "Discard", style: .destructive) { _ in resolve(true) })
        question = alert; present(alert, animated: true)
    }
    func invalidate() { valid = false; send = nil; question?.dismiss(animated: false); question = nil; images.removeAll(); imageOrder.removeAll(); previewRequests.removeAll(); requestedPreviews.removeAll(); view.endEditing(true) }
    private func requestPreview(_ group: LibraryGroupRow) {
        guard !requestedPreviews.contains(group.previewKey) else { return }; requestedPreviews.insert(group.previewKey)
        if let id = send?(["kind": "preview", "rowId": group.rowId, "key": group.previewKey]) { previewRequests[id] = group.previewKey }
        else { requestedPreviews.remove(group.previewKey) }
    }
    private func updatePreview() {
        guard state.section == "groups", let group = state.selectedGroup else { return }
        preview.image = images[group.previewKey]; previewStatus.text = preview.image != nil ? nil : previewErrors.contains(group.previewKey) ? "Preview unavailable" : "Rendering preview…"
        requestPreview(group)
    }
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        let count = state.section == "types" ? state.types.count : state.groups.count
        if count == 0 {
            let status = state.section == "types" ? state.typeStatus : state.groupStatus
            let (title, detail) = LibraryEmptyState.text(section: state.section, status: status, search: state.section == "types" ? state.typeSearch : state.groupSearch, filter: state.typeFilter)
            tableView.backgroundView = emptyView(title, detail)
        } else { tableView.backgroundView = nil }
        return count
    }
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        cell.backgroundColor = EditorAppearance.surface
        var content = cell.defaultContentConfiguration(); content.textProperties.numberOfLines = 2; content.secondaryTextProperties.numberOfLines = 3
        var selected = false
        if state.section == "types" {
            // One line: the name, and its kind on the trailing side. Whether it is built in is
            // said once, in its detail.
            let row = state.types[indexPath.row]; selected = row.rowId == state.selectedType
            var line = UIListContentConfiguration.valueCell(); line.text = row.name; line.secondaryText = kindLabel(row.type)
            line.textProperties.numberOfLines = 1; line.secondaryTextProperties.numberOfLines = 1; line.prefersSideBySideTextAndSecondaryText = true
            cell.contentConfiguration = line; cell.accessoryType = selected ? .checkmark : .disclosureIndicator
            cell.accessibilityLabel = "\(row.name), \(kindLabel(row.type))\(row.source == "builtin" ? ", built-in" : "")"
            cell.accessibilityTraits = selected ? [.button, .selected] : .button
            return cell
        } else {
            let row = state.groups[indexPath.row]; content.text = row.name; content.secondaryText = "\(Int(row.elementCount)) elements · \(Int(row.connectionCount)) connections\n\(row.description)"
            content.image = images[row.previewKey] ?? UIImage(systemName: "square.grid.3x3"); content.imageProperties.maximumSize = CGSize(width: 96, height: 72)
            selected = row.rowId == state.selectedGroup?.rowId; requestPreview(row)
        }
        cell.contentConfiguration = content; cell.accessoryType = selected ? .checkmark : .disclosureIndicator
        cell.accessibilityTraits = selected ? [.button, .selected] : .button
        return cell
    }
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        guard cleanTransport, !state.busy else { return }
        view.endEditing(true)
        let type = state.section == "types"
        let rowID = type ? state.types[indexPath.row].rowId : state.groups[indexPath.row].rowId
        _ = send?(["kind": type ? "selectType" : "selectGroup", "rowId": rowID, "expectedRevision": state.intentRevision])
    }
    func searchBar(_ searchBar: UISearchBar, textDidChange searchText: String) {
        if state.section == "types" { _ = send?(["kind": "filterTypes", "filter": state.typeFilter, "search": searchText]) }
        else { _ = send?(["kind": "searchGroups", "search": searchText]) }
    }
    private func emptyView(_ title: String, _ detail: String?) -> UIView {
        let heading = UILabel(); heading.text = title; heading.font = .preferredFont(forTextStyle: .headline); heading.adjustsFontForContentSizeCategory = true; heading.numberOfLines = 0; heading.textAlignment = .center
        let body = UILabel(); body.text = detail; body.font = .preferredFont(forTextStyle: .subheadline); body.textColor = .secondaryLabel; body.adjustsFontForContentSizeCategory = true; body.numberOfLines = 0; body.textAlignment = .center; body.isHidden = detail == nil
        let stack = UIStackView(arrangedSubviews: [heading, body]); stack.axis = .vertical; stack.spacing = 6; stack.translatesAutoresizingMaskIntoConstraints = false
        let holder = UIView(); holder.addSubview(stack); holder.accessibilityIdentifier = "prelude.library.empty"
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: holder.leadingAnchor, constant: 24), stack.trailingAnchor.constraint(equalTo: holder.trailingAnchor, constant: -24), stack.topAnchor.constraint(equalTo: holder.topAnchor, constant: 48)])
        return holder
    }
    /// One level back: out of a detail the list covers, else out of the Library.
    func goBack() {
        if hasDetail && listPane.isHidden { transition(state.section == "types" ? "closeType" : "closeGroup") } else { routeBack() }
    }
    private func installBarItems() {
        // The list's own actions only while the list shows, as Element Types does: a detail
        // that covers it keeps just the way back
        let actions = state.section == "types" && !(hasDetail && listPane.isHidden) ? [newTypeItem, filterItem] : []
        guard let host = parent else { return }
        if barActions.elementsEqual(actions, by: ===), host.navigationItem.leftBarButtonItem === backItem { return }
        barActions = actions
        PreludeStripItems.install(back: backItem, actions: actions, on: host)
    }
    override func didMove(toParent parent: UIViewController?) {
        super.didMove(toParent: parent)
        guard parent != nil else { return }
        barActions = []; installBarItems()
    }
    override func willMove(toParent parent: UIViewController?) {
        super.willMove(toParent: parent)
        guard parent == nil else { return }
        PreludeStripItems.remove(back: backItem, actions: barActions, from: self.parent)
    }
    override func viewWillLayoutSubviews() { super.viewWillLayoutSubviews(); if valid { PreludeStripItems.reveal(on: parent) } }
    // The web view keeps first responder otherwise, and the hardware Escape this screen
    // answers would never reach it: its view is beside the web view, not above it.
    override var canBecomeFirstResponder: Bool { true }
    override func viewDidAppear(_ animated: Bool) { super.viewDidAppear(animated); if valid { becomeFirstResponder() } }
    override var keyCommands: [UIKeyCommand]? { [UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(escape)), UIKeyCommand(input: "n", modifierFlags: .command, action: #selector(newType))] }
    @objc private func escape() {
        if !(search.text ?? "").isEmpty { search.text = ""; searchBar(search, textDidChange: "") }
        else { goBack() }
    }
    @objc private func newType() { if state.section == "types", state.writable { transition("newType") } }
}

/// What the Library's list says when it has no rows: nothing loaded yet, nothing saved yet
/// (with how to save one), or nothing matching what was searched for.
enum LibraryEmptyState {
    static func text(section: String, status: String, search: String, filter: String) -> (String, String?) {
        if status == "loading" || status == "idle" { return ("Loading library…", nil) }
        if status == "error" { return ("Could not load the library", "See the message above.") }
        let searched = !search.trimmingCharacters(in: .whitespaces).isEmpty || (section == "types" && filter != "all")
        if searched { return ("No matches", section == "types" ? "Clear the search or choose another kind." : "Clear the search to see every saved group.") }
        if section == "groups" { return ("No saved groups yet", "Select a group in a diagram and choose Save Group to keep it here.") }
        return ("No types yet", "Choose New Type to make one.")
    }
}

private extension UIFont {
    func bold() -> UIFont { fontDescriptor.withSymbolicTraits(.traitBold).map { UIFont(descriptor: $0, size: 0) } ?? self }
}
