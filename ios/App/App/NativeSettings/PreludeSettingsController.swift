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

private let settingsNumberLabels = ["minWidth": "Minimum width", "maxWidth": "Maximum width", "paddingHorizontal": "Horizontal padding", "paddingVertical": "Vertical padding", "cornerRadius": "Corner radius", "strokeWidth": "Element stroke width", "connectionWidth": "Connection width", "pointRadius": "Coupling point radius", "processWidth": "Process width", "arrowScale": "Arrow scale", "fontSize": "Font size"]
private let settingsColorLabels = ["explicit": "Explicit discipline", "implicit": "Implicit discipline", "group": "Group", "partition": "Partition", "driver": "Driver", "solver": "Solver", "datablock": "Datablock", "boundary": "Container boundary", "connection": "Connection line", "coupling": "Coupling point", "process": "Process line"]
/// Interprets display-only snapshot colors. All editing/conversion remains in TS.
func settingsDisplayColor(_ text: String) -> UIColor? {
    if text.count == 7, text.first == "#", let value = UInt32(text.dropFirst(), radix: 16) {
        return UIColor(red: CGFloat((value >> 16) & 255) / 255, green: CGFloat((value >> 8) & 255) / 255, blue: CGFloat(value & 255) / 255, alpha: 1)
    }
    // Most themes write `oklch(L C H)`: drawn through OKLab to sRGB, for display only
    let parts = text.trimmingCharacters(in: .whitespaces)
    guard parts.hasPrefix("oklch("), parts.hasSuffix(")") else { return nil }
    let numbers = parts.dropFirst(6).dropLast().split(separator: " ").compactMap { Double($0) }
    guard numbers.count == 3 else { return nil }
    let (l, c, h) = (numbers[0], numbers[1], numbers[2] * .pi / 180), a = c * cos(h), b = c * sin(h)
    let lc = pow(l + 0.3963377774 * a + 0.2158037573 * b, 3), mc = pow(l - 0.1055613458 * a - 0.0638541728 * b, 3), sc = pow(l - 0.0894841775 * a - 1.291485548 * b, 3)
    let linear = [4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc, -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc, -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc]
    let rgb = linear.map { x -> CGFloat in let x = min(max(x, 0), 1); return CGFloat(x <= 0.0031308 ? 12.92 * x : 1.055 * pow(x, 1 / 2.4) - 0.055) }
    return UIColor(red: rgb[0], green: rgb[1], blue: rgb[2], alpha: 1)
}

final class SettingsFieldCell: UITableViewCell {
    let label = UILabel(), field = UITextField(), stepper = UIStepper(), slider = UISlider()
    var changed: ((String) -> Void)?
    var stepped: ((Double) -> Void)?
    var slid: ((Double) -> Void)?
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        selectionStyle = .none
        label.font = .preferredFont(forTextStyle: .body); label.adjustsFontForContentSizeCategory = true; label.numberOfLines = 0
        field.font = .preferredFont(forTextStyle: .body); field.adjustsFontForContentSizeCategory = true; field.borderStyle = .roundedRect; field.clearButtonMode = .whileEditing
        field.autocorrectionType = .no; field.autocapitalizationType = .none
        field.addTarget(self, action: #selector(edit), for: .editingChanged)
        field.addTarget(self, action: #selector(edit), for: .editingDidEnd)
        stepper.addTarget(self, action: #selector(step), for: .valueChanged)
        slider.isHidden = true; slider.addTarget(self, action: #selector(slide), for: .valueChanged)
        // Required vertical layout keeps long labels and accessibility text from
        // shrinking the input on Duo/phone/resized iPad widths.
        let inputs = UIStackView(arrangedSubviews: [field, stepper]); inputs.spacing = 12; inputs.alignment = .center
        field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        stepper.setContentCompressionResistancePriority(.required, for: .horizontal)
        let stack = UIStackView(arrangedSubviews: [label, inputs, slider]); stack.axis = .vertical; stack.spacing = 8; stack.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(stack)
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: contentView.layoutMarginsGuide.leadingAnchor), stack.trailingAnchor.constraint(equalTo: contentView.layoutMarginsGuide.trailingAnchor), stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 10), stack.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -10), field.heightAnchor.constraint(greaterThanOrEqualToConstant: 44)])
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    @objc private func edit() { guard field.markedTextRange == nil else { return }; changed?(field.text ?? "") }
    @objc private func step() { stepped?(stepper.value) }
    @objc private func slide() { slid?(Double(slider.value)) }
}
/// Reports its size, so the drawing can be rendered for the frame it is actually shown in.
final class SettingsPreviewImage: UIImageView {
    var resized: (() -> Void)?
    private var laidOut = CGSize.zero
    override func layoutSubviews() { super.layoutSubviews(); if bounds.size != laidOut { laidOut = bounds.size; resized?() } }
}
/// A style drawn on the specimen diagram. Its height follows its width rather than a fixed
/// 180 points, which on a phone left the drawing too small to read; a cap keeps a wide screen
/// from making it taller than the room the list has.
final class SettingsPreviewCell: UITableViewCell {
    let name = UILabel(), image = SettingsPreviewImage(), status = UILabel()
    private var aspect: NSLayoutConstraint?
    private lazy var cap = image.heightAnchor.constraint(lessThanOrEqualToConstant: 180)
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        image.accessibilityIdentifier = "prelude.settings.preview.image"
        name.font = .preferredFont(forTextStyle: .headline); name.adjustsFontForContentSizeCategory = true; name.numberOfLines = 0
        status.font = .preferredFont(forTextStyle: .caption1); status.adjustsFontForContentSizeCategory = true; status.numberOfLines = 0
        image.contentMode = .scaleAspectFit; image.isAccessibilityElement = false
        let stack = UIStackView(arrangedSubviews: [name, image, status]); stack.axis = .vertical; stack.spacing = 8; stack.translatesAutoresizingMaskIntoConstraints = false; contentView.addSubview(stack)
        NSLayoutConstraint.activate([stack.leadingAnchor.constraint(equalTo: contentView.layoutMarginsGuide.leadingAnchor), stack.trailingAnchor.constraint(equalTo: contentView.layoutMarginsGuide.trailingAnchor), stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 12), stack.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -12), cap])
        shape(ratio: 0.52, maxHeight: 180)
    }
    /// Height as a fraction of the width, never above `maxHeight`. Returns whether anything changed.
    @discardableResult func shape(ratio: CGFloat, maxHeight: CGFloat) -> Bool {
        guard aspect?.multiplier != ratio || cap.constant != maxHeight else { return false }
        if aspect?.multiplier != ratio {
            aspect?.isActive = false
            let next = image.heightAnchor.constraint(equalTo: image.widthAnchor, multiplier: ratio); next.priority = .defaultHigh + 249; next.isActive = true; aspect = next
        }
        cap.constant = maxHeight; return true
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
}

/// A native child overlay. It never pushes/pops the shell's navigation stack.
final class PreludeSettingsController: UIViewController, UITableViewDataSource, UITableViewDelegate {
    private(set) var state: SettingsState
    var send: (([String: Any], @escaping (SettingsResult?) -> Void) -> Void)?
    private let table = UITableView(frame: .zero, style: .insetGrouped)
    /// The desktop's rail: the way out, the page's name, and its sections. Beside
    /// the panel on a wide screen, above it on a narrow one, as the desktop's is.
    /// The desktop's rail: the page's name and its sections. Beside the panel on a wide
    /// screen, above it on a narrow one, as the desktop's is.
    private let rail = UIView(), railHeading = UILabel(), railSections = UIStackView(), railRule = UIView()
    /// The way out is a bar button in the navigation bar Home's actions stand in, so the
    /// system draws it as it draws them: their glass, size and place — top left on a phone or
    /// iPad, the head of the side strip on iPhone Duo. A button drawn here could only imitate it.
    private lazy var backItem = PreludeStripItems.back(label: "Back to Home", identifier: "prelude.settings.back") { [weak self] in self?.back() }
    private var sectionButtons: [String: UIButton] = [:]
    private static let sections = [("appearance", "Appearance"), ("diagram-style", "Diagram Style"), ("updates", "Updates")]
    private struct Row { let id: String; let section: String; let cell: UITableViewCell; let action: (() -> Void)? }
    private var rows: [[Row]] = [], cells: [String: UITableViewCell] = [:]
    /// The pixel size each subject's preview was last asked for, so a resize asks again.
    private var previewRevision: Double = -1, requested: [String: String] = [:], previewRoom: CGFloat = 0
    private var sheet: SettingsDraftController?
    private var invalid = false, reconciling = false
    init(state: SettingsState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = .systemGroupedBackground
        // Prelude's accent, as the desktop's controls take it: checkmarks and switches included
        view.tintColor = EditorAppearance.accent; view.backgroundColor = EditorAppearance.page; table.backgroundColor = .clear
        NotificationCenter.default.addObserver(forName: PreludeTheme.changed, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { guard let self, self.isViewLoaded else { return }; self.view.tintColor = nil; self.view.tintColor = EditorAppearance.accent; self.rebuild(); self.table.reloadData() }
        }
        table.preservesSuperviewLayoutMargins = false; table.insetsLayoutMarginsFromSafeArea = false
        view.addSubview(table); view.addSubview(rail)
        for part in [railHeading, railSections, railRule] as [UIView] { rail.addSubview(part) }
        // The page's name as Library and Element Types show theirs: a large title, the way back in the bar
        railHeading.text = "Settings"; railHeading.font = UIFont(descriptor: UIFont.preferredFont(forTextStyle: .largeTitle).fontDescriptor.withSymbolicTraits(.traitBold) ?? UIFont.preferredFont(forTextStyle: .largeTitle).fontDescriptor, size: 0); railHeading.adjustsFontForContentSizeCategory = true; railHeading.textColor = .label; railHeading.accessibilityTraits = .header
        railSections.spacing = 4; railRule.backgroundColor = .separator
        for (id, title) in Self.sections {
            let b = UIButton(type: .system); b.accessibilityIdentifier = "prelude.settings.section." + id; b.contentHorizontalAlignment = .leading
            b.addAction(UIAction { [weak self] _ in self?.command(["kind": "select-section", "section": id]) }, for: .touchUpInside)
            // Each keeps its title on one line: squeezed by the stack, "Diagram Style" wrapped
            b.setContentHuggingPriority(.required, for: .horizontal); b.setContentCompressionResistancePriority(.required, for: .horizontal)
            sectionButtons[id] = b; railSections.addArrangedSubview(b); _ = title
        }
        table.dataSource = self; table.delegate = self; table.keyboardDismissMode = .interactive; table.rowHeight = UITableView.automaticDimension; table.estimatedRowHeight = 60
        rebuild(); reconcileSheet()
    }
    override var keyCommands: [UIKeyCommand]? { [UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(back)), UIKeyCommand(input: ",", modifierFlags: .command, action: #selector(back))] }
    override func didMove(toParent parent: UIViewController?) {
        super.didMove(toParent: parent)
        guard parent != nil else { return }
        PreludeStripItems.install(back: backItem, actions: [], on: parent)
    }
    override func willMove(toParent parent: UIViewController?) {
        super.willMove(toParent: parent)
        guard parent == nil else { return }
        PreludeStripItems.remove(back: backItem, actions: [], from: self.parent)
    }
    /// Home hides the bar as it goes, which can land after this screen has shown it
    private func showBar() { guard !invalid else { return }; PreludeStripItems.reveal(on: parent) }
    override func viewWillLayoutSubviews() { super.viewWillLayoutSubviews(); showBar() }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let safe = view.bounds.inset(by: view.safeAreaInsets)
        // The keyboard guide sits on the safe area's foot when no keyboard is up; only a raised
        // keyboard should shorten the panel, and the rail always runs to the screen's foot
        let keyboard = view.keyboardLayoutGuide.layoutFrame.minY
        let raised = keyboard < view.bounds.maxY - view.safeAreaInsets.bottom - 1
        let bottom = raised ? keyboard : view.bounds.maxY
        let wide = safe.width >= 768
        railSections.axis = wide ? .vertical : .horizontal
        let line = 1 / max(1, traitCollection.displayScale)
        if wide {
            // Beside the panel: 256 pt, a hairline on its inner edge
            rail.frame = CGRect(x: safe.minX, y: safe.minY, width: 256, height: view.bounds.maxY - safe.minY)
            railHeading.frame = CGRect(x: 28, y: 20, width: 212, height: railHeading.sizeThatFits(CGSize(width: 212, height: 0)).height)
            let sections = railSections.systemLayoutSizeFitting(CGSize(width: 224, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel)
            railSections.frame = CGRect(x: 16, y: railHeading.frame.maxY + 10, width: 224, height: sections.height)
            railRule.frame = CGRect(x: rail.bounds.width - line, y: 0, width: line, height: rail.bounds.height)
            // Centred in the room the rail leaves and capped, as the desktop's panel is, with the
            // grouped rows inset from its edges
            let room = safe.maxX - rail.frame.maxX, width = min(room, 1152)
            table.frame = CGRect(x: rail.frame.maxX + (room - width) / 2, y: safe.minY, width: width, height: bottom - safe.minY)
            table.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 40, bottom: 0, trailing: 40)
        } else {
            // Above the panel, as the desktop stacks it below its md breakpoint
            // Below the top safe area and clear of the display's rounded corner, as Library's is
            railHeading.frame = CGRect(x: 20, y: max(8, 24 - safe.minY), width: safe.width - 40, height: railHeading.sizeThatFits(CGSize(width: safe.width - 40, height: 0)).height)
            let sections = railSections.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize)
            railSections.frame = CGRect(x: 12, y: railHeading.frame.maxY + 8, width: sections.width, height: sections.height)
            let height = railSections.frame.maxY + 12
            rail.frame = CGRect(x: safe.minX, y: safe.minY, width: safe.width, height: height)
            railRule.frame = CGRect(x: 0, y: height - line, width: rail.bounds.width, height: line)
            table.frame = CGRect(x: safe.minX, y: rail.frame.maxY, width: safe.width, height: max(0, bottom - rail.frame.maxY))
            table.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20)
        }
        // The previews' heights follow the room the list has; re-measure the rows when it changes
        if table.frame.height != previewRoom {
            previewRoom = table.frame.height
            var changed = false
            for (id, cell) in cells { if let p = cell as? SettingsPreviewCell { changed = shapePreview(p, current: id == "preview-current") || changed } }
            if changed { UIView.performWithoutAnimation { table.performBatchUpdates(nil) } }
        }
    }
    /// The way out names where it leads, as the desktop's does; the section buttons
    /// take the desktop's accent highlight for the current one.
    private func updateRail() {
        let toDiagram = state.navigation.origin == "/diagram"
        backItem.accessibilityLabel = toDiagram ? "Back to Diagram" : "Back to Home"
        let accent = EditorAppearance.accent
        for (id, title) in Self.sections {
            guard let b = sectionButtons[id] else { continue }
            // An App Store install is updated by the system, so there is no Updates page to offer
            b.isHidden = id == "updates" && !state.updates.supported
            let current = state.section == id
            // Resolved now: a theme change rebuilds this, and the button would otherwise keep the
            // color it resolved first
            var c = UIButton.Configuration.plain(); c.title = title; c.baseForegroundColor = current ? accent.resolvedColor(with: traitCollection) : .secondaryLabel
            c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = UIFont.systemFont(ofSize: UIFont.preferredFont(forTextStyle: .subheadline).pointSize, weight: current ? .medium : .regular); return a }
            c.background.backgroundColor = current ? EditorAppearance.accentWash : .clear; c.background.cornerRadius = 8
            c.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 12, bottom: 10, trailing: 12); c.titleLineBreakMode = .byClipping
            b.configuration = c; b.accessibilityLabel = title
            if current { b.accessibilityTraits.insert(.selected) } else { b.accessibilityTraits.remove(.selected) }
        }
        view.setNeedsLayout()
    }
    @objc private func back() { if let sheet { sheet.cancel() } else { command(["kind": "back"]) } }
    private func command(_ value: [String: Any]) { guard !invalid else { return }; send?(value) { [weak self] result in self?.received(result) } }
    private func received(_ result: SettingsResult?) {
        guard !invalid else { return }
        guard let result else { return }
        apply(result.snapshot)
        if let error = result.outcome.error, result.outcome.status == "failed" || result.outcome.status == "invalid" { showError(error.message) }
    }
    func apply(_ next: SettingsState) {
        guard !invalid, next.controllerId == state.controllerId, next.revision >= state.revision else { return }
        state = next
        guard isViewLoaded else { return }
        overrideUserInterfaceStyle = next.appearance.mode == "dark" ? .dark : next.appearance.mode == "light" ? .light : .unspecified
        rebuild(); reconcileSheet()
    }
    func invalidate() { invalid = true; send = nil; sheet?.invalidate(); presentedViewController?.dismiss(animated: false); sheet = nil; cells.removeAll(); requested.removeAll() }
    private func simple(_ id: String, _ title: String, _ detail: String? = nil, checked: Bool = false, enabled: Bool = true) -> UITableViewCell {
        let cell = cells[id] ?? UITableViewCell(style: .subtitle, reuseIdentifier: nil); cells[id] = cell
        cell.textLabel?.text = title; cell.textLabel?.font = .preferredFont(forTextStyle: .body); cell.textLabel?.adjustsFontForContentSizeCategory = true; cell.textLabel?.numberOfLines = 0
        cell.detailTextLabel?.text = detail; cell.detailTextLabel?.font = .preferredFont(forTextStyle: .caption1); cell.detailTextLabel?.adjustsFontForContentSizeCategory = true; cell.detailTextLabel?.numberOfLines = 0
        cell.accessoryType = checked ? .checkmark : .none; cell.isUserInteractionEnabled = enabled; cell.textLabel?.textColor = enabled ? .label : .secondaryLabel
        cell.accessibilityLabel = title; cell.accessibilityValue = detail; cell.accessibilityTraits = checked ? [.button, .selected] : [.button]
        return cell
    }
    private func rebuild() {
        updateRail()
        var next: [Row] = []
        func add(_ id: String, _ section: String, _ title: String, _ detail: String? = nil, checked: Bool = false, enabled: Bool = true, action: (() -> Void)? = nil) {
            next.append(Row(id: id, section: section, cell: simple(id, title, detail, checked: checked, enabled: enabled), action: action))
        }
        let blocked = state.modal?.kind == "color"
        if state.section == "appearance" {
            for mode in ["system", "light", "dark"] { add("mode-" + mode, "Appearance", mode.capitalized, checked: state.appearance.mode == mode, enabled: !blocked) { [weak self] in self?.command(["kind": "set-appearance", "mode": mode]) } }
            for p in state.appearance.palettes {
                let tones = p.modes[state.appearance.resolved]
                let chosen = p.id == state.appearance.paletteId
                let cell = simple("palette-" + p.id, p.label, checked: chosen)
                // Every theme's swatches, then the checkmark beside the chosen one: an accessory
                // view replaces the checkmark, so the mark has to be part of it
                let swatches = UIStackView(); swatches.spacing = 3; swatches.alignment = .center
                for color in [tones?.chrome["950"], tones?.chrome["800"], tones?.accent["500"], tones?.accent["300"]].compactMap({ $0 }) { let swatch = UIView(); swatch.backgroundColor = settingsDisplayColor(color); swatch.layer.borderWidth = 1 / UIScreen.main.scale; swatch.layer.borderColor = UIColor.separator.cgColor; swatch.widthAnchor.constraint(equalToConstant: 14).isActive = true; swatch.heightAnchor.constraint(equalToConstant: 28).isActive = true; swatch.layer.cornerRadius = 3; swatches.addArrangedSubview(swatch) }
                let mark = UIImageView(image: UIImage(systemName: "checkmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 15, weight: .semibold))); mark.tintColor = EditorAppearance.accent; mark.alpha = chosen ? 1 : 0
                mark.contentMode = .center; mark.widthAnchor.constraint(equalToConstant: 22).isActive = true; mark.accessibilityIdentifier = "prelude.settings.theme-check"
                let accessory = UIStackView(arrangedSubviews: [swatches, mark]); accessory.spacing = 12; accessory.alignment = .center
                accessory.frame = CGRect(x: 0, y: 0, width: 65 + 12 + 22, height: 28); cell.accessoryView = accessory; cell.accessibilityIdentifier = "prelude.settings.theme." + p.id
                cell.accessibilityValue = p.id == state.appearance.paletteId ? "Selected" : nil
                next.append(Row(id: "palette-" + p.id, section: "Theme", cell: cell, action: { [weak self] in self?.command(["kind": "set-palette", "paletteId": p.id]) }))
            }
            let icon = state.appearance.icon
            if icon.capability != "none" {
                add("icon-info", "App Icon", icon.capability == "installed" ? "Installed app icon" : "Running app icon", icon.capability == "installed" ? "The icon stays selected after the app quits." : "The icon changes while the app is running.", enabled: false)
                for choice in ["light", "dark"] { add("icon-" + choice, "App Icon", choice.capitalized, checked: icon.current == choice, enabled: !icon.busy && !blocked) { [weak self] in self?.command(["kind": "set-icon", "icon": choice]) } }
                if let e = icon.error { add("icon-error", "App Icon", e.message, enabled: false) }
            }
        } else if state.section == "diagram-style" {
            if previewRevision != state.style.preview.revision { previewRevision = state.style.preview.revision; requested.removeAll(); for c in cells.values { if let p = c as? SettingsPreviewCell { p.image.image = nil; p.status.text = "Preview loading" } } }
            func preview(_ id: String, _ title: String, _ current: Bool) {
                let cell = (cells["preview-" + id] as? SettingsPreviewCell) ?? SettingsPreviewCell(style: .default, reuseIdentifier: nil); cells["preview-" + id] = cell
                cell.name.text = title; if requested[id] == nil { cell.status.text = "Preview loading" }; shapePreview(cell, current: current)
                cell.image.resized = { [weak self] in self?.requestPreview("preview-" + id) }; cell.accessoryType = !current && state.style.basePresetId == id && !state.style.custom ? .checkmark : .none
                cell.accessibilityLabel = title; cell.accessibilityHint = current ? "Current diagram style preview" : "Apply this diagram style"
                next.append(Row(id: "preview-" + id, section: current ? "Current Style" : "Style Presets", cell: cell, action: current ? nil : { [weak self] in self?.command(["kind": "apply-preset", "presetId": id]) }))
            }
            preview("current", state.style.custom ? "Current style · Customized" : "Current style", true)
            add("reset", "Current Style", "Reset to base preset", enabled: state.style.custom && state.operation == nil) { [weak self] in self?.command(["kind": "reset-style"]) }
            add("save-as", "Current Style", "Save as New Preset…", enabled: !state.style.presetsLoading && state.operation == nil) { [weak self] in self?.command(["kind": "begin-preset"]) }
            for p in state.style.presets {
                preview(p.id, p.name + (p.builtin ? " · Built-in" : " · Saved"), false)
                if !p.builtin { add("delete-" + p.id, "Style Presets", "Delete “\(p.name)”…", enabled: state.operation == nil) { [weak self] in self?.confirmDelete(p.id, p.name) } }
            }
            if state.style.presetsLoading { add("preset-loading", "Style Presets", "Loading saved presets…", enabled: false) }
            if let e = state.error { add("preset-error", "Style Presets", e.message, enabled: false) }
            for key in SettingsWire.colorFields {
                add("color-" + key, "Diagram Colors", settingsColorLabels[key] ?? key, state.style.colors[key]) { [weak self] in self?.command(["kind": "begin-color", "field": key]) }
                let swatch = UIView(frame: CGRect(x: 0, y: 0, width: 36, height: 28)); swatch.backgroundColor = settingsDisplayColor(state.style.colors[key] ?? ""); swatch.layer.cornerRadius = 5; swatch.layer.borderWidth = 1; swatch.layer.borderColor = UIColor.separator.cgColor; cells["color-" + key]?.accessoryView = swatch
            }
            for key in SettingsWire.numberFields {
                let cell = (cells[key] as? SettingsFieldCell) ?? SettingsFieldCell(style: .default, reuseIdentifier: nil); cells[key] = cell
                let value = state.style.numbers[key] ?? 0, range = state.style.ranges[key]!
                cell.label.text = settingsNumberLabels[key]; cell.field.accessibilityIdentifier = "prelude.settings." + key; cell.field.accessibilityLabel = settingsNumberLabels[key]; cell.field.keyboardType = .numbersAndPunctuation
                if !cell.field.isFirstResponder { cell.field.text = String(format: "%g", value) }
                cell.stepper.minimumValue = range.min; cell.stepper.maximumValue = range.max; cell.stepper.stepValue = range.step; cell.stepper.value = value; cell.stepper.accessibilityLabel = "Adjust " + (settingsNumberLabels[key] ?? key)
                cell.changed = { [weak self] text in if let n = Double(text) { self?.command(["kind": "set-number", "field": key, "value": n]) } }
                cell.stepped = { [weak self, weak cell] value in cell?.field.text = String(format: "%g", value); self?.command(["kind": "set-number", "field": key, "value": value]) }
                next.append(Row(id: key, section: "Diagram Dimensions & Text", cell: cell, action: nil))
            }
            let font = (cells["font"] as? SettingsFieldCell) ?? SettingsFieldCell(style: .default, reuseIdentifier: nil); cells["font"] = font; font.field.accessibilityIdentifier = "prelude.settings.font"; font.label.text = "Font family"; font.field.accessibilityLabel = "Font family"; font.stepper.isHidden = true; if !font.field.isFirstResponder { font.field.text = state.style.fontFamily }; font.changed = { [weak self] in self?.command(["kind": "set-font-family", "value": $0]) }; next.append(Row(id: "font", section: "Diagram Dimensions & Text", cell: font, action: nil))
        } else {
            let u = state.updates, status = u.state
            add("version", "Version & Updates", "Prelude \(u.version.isEmpty ? (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") : u.version)", enabled: false)
            let descriptions = ["idle": "Ready to check for updates", "checking": "Checking for updates…", "available": "Update available", "downloading": "Downloading update…", "downloaded": "Update ready to install", "up-to-date": "You’re up to date", "unavailable": "Updates unavailable", "error": "Update failed", "unsupported": "In-app updates are not supported on this platform."]
            add("update-status", "Version & Updates", descriptions[status.status] ?? status.status, status.message, enabled: false)
            if let version = status.availableVersion { add("available-version", "Version & Updates", "Available version: \(version)", enabled: false) }
            if status.status == "downloading" { add("progress", "Version & Updates", String(format: "%.1f%% · %.0f / %.0f bytes · %.0f bytes/sec", status.percent, status.transferred, status.total, status.bytesPerSecond), enabled: false) }
            if let name = status.releaseName { add("release-name", "Release", name, enabled: false) }; if let date = status.releaseDate { add("release-date", "Release", date, enabled: false) }; if let notes = status.releaseNotes { add("notes", "Release", notes, enabled: false) }
            if u.supported {
                for (key, title) in [("autoCheck", "Check automatically"), ("allowPrerelease", "Include prereleases")] {
                    let c = simple("preference-" + key, title); let toggle = UISwitch(); toggle.isOn = u.preferences[key] == true; toggle.accessibilityLabel = title
                    toggle.addAction(UIAction { [weak self, weak toggle] _ in self?.command(["kind": "set-update-preference", "preference": key, "value": toggle?.isOn ?? false]) }, for: .valueChanged); c.accessoryView = toggle
                    next.append(Row(id: "preference-" + key, section: "Update Preferences", cell: c, action: nil))
                }
                if status.status == "available" { add("download", "Actions", "Download Update", enabled: !u.busy) { [weak self] in self?.command(["kind": "download-update"]) } }
                else if status.status == "downloaded" { add("install", "Actions", "Restart and Install", enabled: !u.busy) { [weak self] in self?.command(["kind": "install-update"]) } }
                else { add("check", "Actions", "Check for Updates", enabled: !u.busy) { [weak self] in self?.command(["kind": "check-updates"]) } }
            }
            if u.supported { add("releases", "Actions", "View Releases") { [weak self] in self?.command(["kind": "open-releases"]) } }
            if let e = u.error { add("update-error", "Version & Updates", e.message, enabled: false) }
        }
        let oldIDs = rows.map { $0.map(\.id) }
        rows = []
        for row in next { if rows.last?.last?.section == row.section { rows[rows.count - 1].append(row) } else { rows.append([row]) } }
        if oldIDs != rows.map({ $0.map(\.id) }) { table.reloadData() }
        for cell in table.visibleCells { if let path = table.indexPath(for: cell) { requestPreview(rows[path.section][path.row].id) } }
    }
    /// The specimen is about twice as wide as it is tall, so the frame takes that shape and the
    /// drawing spans the row's width instead of floating in a square of empty sheet. The cap
    /// matters only on a wide screen: the current style, the one being judged, may take more
    /// of the room than a preset, a choice to scan past.
    @discardableResult private func shapePreview(_ cell: SettingsPreviewCell, current: Bool) -> Bool {
        let room = max(previewRoom, 300)
        return cell.shape(ratio: 0.52, maxHeight: (room * (current ? 0.5 : 0.35)).rounded())
    }
    /// The frame in device pixels, scaled down as a whole to the renderer's 1024 × 768 limit
    /// so the drawing keeps the frame's shape and fills it.
    static func previewPixels(_ size: CGSize, scale: CGFloat) -> (width: Int, height: Int)? {
        guard size.width >= 1, size.height >= 1 else { return nil }
        let s = min(max(scale, 1), 1024 / size.width, 768 / size.height)
        let w = Int((size.width * s).rounded(.down)), h = Int((size.height * s).rounded(.down))
        return w >= 64 && h >= 64 ? (w, h) : nil
    }
    private func requestPreview(_ id: String) {
        guard id.hasPrefix("preview-"), let cell = cells[id] as? SettingsPreviewCell else { return }; let subject = String(id.dropFirst(8))
        // Not laid out yet: the image view asks again once it has a size
        guard let pixels = Self.previewPixels(cell.image.bounds.size, scale: traitCollection.displayScale) else { return }
        let size = "\(pixels.width)x\(pixels.height)"; guard requested[subject] != size else { return }; requested[subject] = size
        let rev = state.style.preview.revision
        send?(["kind": "preview", "subject": subject, "previewRevision": rev, "width": pixels.width, "height": pixels.height]) { [weak self] result in
            guard let self, !self.invalid, self.state.style.preview.revision == rev, self.requested[subject] == size, let cell = self.cells[id] as? SettingsPreviewCell else { return }
            if let p = result?.preview, p.subject == subject, p.previewRevision == rev, let png = p.png, let bytes = Data(base64Encoded: png), let image = UIImage(data: bytes) { cell.image.image = image; cell.status.text = ""; cell.accessibilityValue = "Diagram preview" }
            else { cell.image.image = nil; cell.status.text = "Preview unavailable"; cell.accessibilityValue = "Preview unavailable" }
        }
    }
    private func confirmDelete(_ id: String, _ name: String) {
        let alert = UIAlertController(title: "Delete “\(name)” ?", message: "The current diagram styling is kept.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel)); alert.addAction(UIAlertAction(title: "Delete", style: .destructive) { [weak self] _ in self?.command(["kind": "delete-preset", "presetId": id]) }); present(alert, animated: true)
    }
    private func showError(_ message: String) { guard presentedViewController == nil else { return }; let alert = UIAlertController(title: "Settings", message: message, preferredStyle: .alert); alert.addAction(UIAlertAction(title: "OK", style: .default)); present(alert, animated: true) }
    private func reconcileSheet() {
        guard !reconciling else { return }
        if let modal = state.modal {
            if sheet?.draftId == modal.id { sheet?.apply(state); return }
            let show = { [weak self] in
                guard let self, !self.invalid, let current = self.state.modal else { return }
                let next = SettingsDraftController(state: self.state, draft: current); self.sheet = next
                next.send = { [weak self] command, done in self?.send?(command) { [weak self] result in if let result { self?.apply(result.snapshot) }; done(result) } }
                next.modalPresentationStyle = .pageSheet
                if let presentation = next.sheetPresentationController { presentation.detents = [.large()]; presentation.prefersGrabberVisible = true }
                self.reconciling = true
                self.present(next, animated: true) { [weak self] in self?.reconciling = false; self?.reconcileSheet() }
            }
            if let sheet { self.sheet = nil; sheet.invalidate(); reconciling = true; sheet.dismiss(animated: false) { [weak self] in self?.reconciling = false; show() } } else if presentedViewController == nil { show() }
        } else if let sheet { self.sheet = nil; sheet.invalidate(); reconciling = true; sheet.dismiss(animated: true) { [weak self] in self?.reconciling = false; self?.reconcileSheet() } }
    }
    func numberOfSections(in tableView: UITableView) -> Int { rows.count }
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { rows[section].count }
    func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? { rows[section].first?.section }
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = rows[indexPath.section][indexPath.row].cell; cell.backgroundColor = EditorAppearance.surface; return cell
    }
    func tableView(_ tableView: UITableView, willDisplay cell: UITableViewCell, forRowAt indexPath: IndexPath) { requestPreview(rows[indexPath.section][indexPath.row].id) }
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) { tableView.deselectRow(at: indexPath, animated: true); rows[indexPath.section][indexPath.row].action?() }
}
