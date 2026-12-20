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

/// Home's shelf. Recent diagrams are tiles, as on the desktop: a preview above
/// the name and its detail, up to three to a row. Unsaved changes, status and
/// the crash screen stay rows, since they carry text and actions.
final class PreludeHomeShelfController: UIViewController, UICollectionViewDataSource, UICollectionViewDelegate {
    private(set) var state: HomeShelfState
    var send: (([String: Any]) -> String?)?
    var geometryChanged: (([String: Double]) -> Void)?
    let insets: [String: Double] = ["top": 0, "right": 0, "bottom": 0, "left": 0]
    private lazy var grid = UICollectionView(frame: .zero, collectionViewLayout: makeLayout())
    private var pending: String?, message: String?
    private var valid = true
    var acceptsCommand: Bool { valid && pending == nil }
    init(state: HomeShelfState) { self.state = state; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    /// What a section holds; recents are tiles, the rest are rows.
    private enum Section { case crash, status, recovery, recent }
    private var sections: [Section] {
        if state.crash != nil { return [.crash] }
        var list: [Section] = []
        if state.error != nil || message != nil || state.busy || state.loading { list.append(.status) }
        if !state.recovery.isEmpty { list.append(.recovery) }
        list.append(.recent); return list
    }
    /// The desktop's tile grid: up to three columns no narrower than 220 pt, within 992 pt.
    private static let tileMinimum: CGFloat = 220, tileGap: CGFloat = 16, gridMaximum: CGFloat = 992, margin: CGFloat = 24

    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = EditorAppearance.page; view.tintColor = EditorAppearance.accent
        NotificationCenter.default.addObserver(forName: PreludeTheme.changed, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { guard let self, self.isViewLoaded else { return }; self.view.tintColor = nil; self.view.tintColor = EditorAppearance.accent; self.grid.reloadData() }
        }
        grid.translatesAutoresizingMaskIntoConstraints = false; grid.backgroundColor = .clear; view.addSubview(grid)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([grid.leadingAnchor.constraint(equalTo: safe.leadingAnchor), grid.trailingAnchor.constraint(equalTo: safe.trailingAnchor), grid.topAnchor.constraint(equalTo: safe.topAnchor), grid.bottomAnchor.constraint(equalTo: safe.bottomAnchor)])
        grid.register(UICollectionViewListCell.self, forCellWithReuseIdentifier: "row")
        grid.register(HomeTileCell.self, forCellWithReuseIdentifier: "tile")
        grid.register(HomeEmptyCell.self, forCellWithReuseIdentifier: "empty")
        grid.register(HomeRecoveryCell.self, forCellWithReuseIdentifier: "recovery")
        grid.register(HomeHeader.self, forSupplementaryViewOfKind: UICollectionView.elementKindSectionHeader, withReuseIdentifier: "header")
        grid.dataSource = self; grid.delegate = self; grid.accessibilityIdentifier = "native-home-shelf"
    }

    private func makeLayout() -> UICollectionViewLayout {
        UICollectionViewCompositionalLayout { [weak self] index, environment in
            guard let self, self.sections.indices.contains(index) else { return nil }
            let header = NSCollectionLayoutBoundarySupplementaryItem(layoutSize: NSCollectionLayoutSize(widthDimension: .fractionalWidth(1), heightDimension: .estimated(36)), elementKind: UICollectionView.elementKindSectionHeader, alignment: .top)
            let kind = self.sections[index]
            let width = environment.container.effectiveContentSize.width
            let content = min(width - 2 * Self.margin, Self.gridMaximum)
            let trailing = width - Self.margin - content
            if kind == .recovery {
                // Rows in the tiles' column: the same left edge and width as a Recent row of tiles
                let item = NSCollectionLayoutItem(layoutSize: NSCollectionLayoutSize(widthDimension: .fractionalWidth(1), heightDimension: .estimated(96)))
                let group = NSCollectionLayoutGroup.vertical(layoutSize: NSCollectionLayoutSize(widthDimension: .absolute(content), heightDimension: .estimated(96)), subitems: [item])
                let section = NSCollectionLayoutSection(group: group)
                section.interGroupSpacing = 12
                section.contentInsets = NSDirectionalEdgeInsets(top: 4, leading: Self.margin, bottom: 24, trailing: trailing)
                section.boundarySupplementaryItems = [header]
                return section
            }
            if kind == .recent && !self.state.recent.isEmpty {
                let columns = max(1, min(3, Int((content + Self.tileGap) / (Self.tileMinimum + Self.tileGap))))
                let tile = (content - CGFloat(columns - 1) * Self.tileGap) / CGFloat(columns)
                let height = (tile * 3 / 4).rounded() + 54
                let item = NSCollectionLayoutItem(layoutSize: NSCollectionLayoutSize(widthDimension: .absolute(tile), heightDimension: .absolute(height)))
                let group = NSCollectionLayoutGroup.horizontal(layoutSize: NSCollectionLayoutSize(widthDimension: .absolute(content), heightDimension: .absolute(height)), subitems: Array(repeating: item, count: columns))
                group.interItemSpacing = .fixed(Self.tileGap)
                let section = NSCollectionLayoutSection(group: group)
                section.interGroupSpacing = Self.tileGap
                section.contentInsets = NSDirectionalEdgeInsets(top: 4, leading: Self.margin, bottom: 24, trailing: trailing)
                section.boundarySupplementaryItems = [header]
                return section
            }
            if kind == .recent {
                // The empty shelf, as wide as a first tile row would be, at most the desktop's 32 rem
                let item = NSCollectionLayoutItem(layoutSize: NSCollectionLayoutSize(widthDimension: .fractionalWidth(1), heightDimension: .estimated(160)))
                let group = NSCollectionLayoutGroup.vertical(layoutSize: NSCollectionLayoutSize(widthDimension: .absolute(min(content, 512)), heightDimension: .estimated(160)), subitems: [item])
                let section = NSCollectionLayoutSection(group: group)
                section.contentInsets = NSDirectionalEdgeInsets(top: 4, leading: Self.margin, bottom: 24, trailing: width - Self.margin - min(content, 512))
                section.boundarySupplementaryItems = [header]
                return section
            }
            var list = UICollectionLayoutListConfiguration(appearance: .insetGrouped)
            list.headerMode = self.title(for: kind) == nil ? .none : .supplementary
            list.backgroundColor = .clear
            return NSCollectionLayoutSection.list(using: list, layoutEnvironment: environment)
        }
    }
    private func title(for kind: Section) -> String? {
        switch kind {
        case .crash: return "Something went wrong"
        case .status: return state.error?.title
        case .recovery: return "Unsaved Changes"
        case .recent: return "Recent"
        }
    }

    func apply(_ next: HomeShelfState) {
        guard valid, next.sameSession(state), next.revision >= state.revision else { return }
        state = next; if isViewLoaded { grid.reloadData() }
    }
    func complete(_ id: String, _ result: HomeShelfResult) {
        guard valid, pending == id else { return }
        apply(result.state); pending = nil; message = result.error ?? (["stale", "blocked", "invalid"].contains(result.status) ? "The list changed. Please try again." : nil); if isViewLoaded { grid.reloadData() }
    }
    func invalidate() { valid = false; send = nil; geometryChanged = nil; pending = nil }
    func perform(_ action: [String: Any]) {
        guard acceptsCommand, !state.busy else { return }
        message = nil
        pending = send?(["surfaceId": state.surfaceId, "revision": state.revision, "action": action])
        if pending == nil { message = "The action could not be sent. Please try again." }
        if isViewLoaded { grid.reloadData() }
    }
    private var interactive: Bool { acceptsCommand && !state.busy && state.error == nil }

    func numberOfSections(in collectionView: UICollectionView) -> Int { sections.count }
    func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
        switch sections[section] {
        case .crash: return state.crash?.canSave == true ? 4 : 3
        case .status: return 1
        case .recovery: return state.recovery.count
        case .recent: return max(1, state.recent.count)
        }
    }
    func collectionView(_ collectionView: UICollectionView, viewForSupplementaryElementOfKind kind: String, at indexPath: IndexPath) -> UICollectionReusableView {
        let header = collectionView.dequeueReusableSupplementaryView(ofKind: kind, withReuseIdentifier: "header", for: indexPath) as! HomeHeader
        let section = sections[indexPath.section]
        header.label.text = title(for: section); // The tile and recovery sections' headers already follow their content insets, so
        // they take no inset of their own: heading, rows and tiles share one left edge
        header.inset = section == .recent || section == .recovery ? 0 : 20
        return header
    }
    func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
        let section = sections[indexPath.section]
        if section == .recent && state.recent.isEmpty {
            return collectionView.dequeueReusableCell(withReuseIdentifier: "empty", for: indexPath)
        }
        if section == .recovery {
            let cell = collectionView.dequeueReusableCell(withReuseIdentifier: "recovery", for: indexPath) as! HomeRecoveryCell
            let row = state.recovery[indexPath.item]
            cell.show(row, enabled: interactive,
                      restore: { [weak self] in self?.perform(["kind": "restore", "id": row.id]) },
                      discard: { [weak self] in self?.perform(["kind": "discard", "id": row.id]) })
            cell.accessibilityIdentifier = "native-home-recovery-\(indexPath.item)"
            return cell
        }
        if section == .recent {
            let tile = collectionView.dequeueReusableCell(withReuseIdentifier: "tile", for: indexPath) as! HomeTileCell
            tile.show(state.recent[indexPath.item]); tile.isUserInteractionEnabled = interactive
            tile.accessibilityIdentifier = "native-home-recent-\(indexPath.item)"
            return tile
        }
        let cell = collectionView.dequeueReusableCell(withReuseIdentifier: "row", for: indexPath) as! UICollectionViewListCell
        var surface = UIBackgroundConfiguration.listGroupedCell(); surface.backgroundColor = EditorAppearance.surface; cell.backgroundConfiguration = surface
        var config = cell.defaultContentConfiguration(); config.textProperties.numberOfLines = 0; config.secondaryTextProperties.numberOfLines = 0
        cell.accessories = []; cell.accessibilityHint = nil
        switch section {
        case .crash:
            guard let crash = state.crash else { break }
            if indexPath.item == 0 {
                config.text = "This screen stopped working, but your diagram is still open."
                config.secondaryText = [crash.message, crash.saved.map { "Saved a copy as \($0)" }, crash.saveError.map { "Could not save a copy: \($0)" }].compactMap { $0 }.joined(separator: "\n")
            } else { config.text = indexPath.item == 1 ? "Home" : indexPath.item == 2 ? "Reload" : "Save a Copy…" }
            cell.isUserInteractionEnabled = acceptsCommand
        case .status:
            config.text = state.error?.message ?? message ?? (state.busy ? "Opening…" : "Loading diagrams…")
            config.secondaryText = state.error.flatMap { $0.detail.isEmpty ? nil : $0.detail }
            config.image = UIImage(systemName: state.error == nil ? "clock" : "exclamationmark.triangle")
            // A message can be put away: a close mark says so, with no standing instruction text
            if state.error != nil {
                let close = UIImageView(image: UIImage(systemName: "xmark.circle.fill")); close.tintColor = .tertiaryLabel
                cell.accessories = [.customView(configuration: .init(customView: close, placement: .trailing()))]
                cell.accessibilityHint = "Dismisses the message"
            }
            cell.isUserInteractionEnabled = acceptsCommand && !state.busy
        case .recovery: break
        case .recent: break
        }
        cell.contentConfiguration = config
        return cell
    }
    func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
        collectionView.deselectItem(at: indexPath, animated: true)
        switch sections[indexPath.section] {
        case .crash: if indexPath.item > 0 { perform(["kind": indexPath.item == 1 ? "home" : indexPath.item == 2 ? "reload" : "saveCopy"]) }
        case .status: if state.error != nil { perform(["kind": "dismissError"]) }
        case .recovery: if state.recovery.indices.contains(indexPath.item) { perform(["kind": "restore", "id": state.recovery[indexPath.item].id]) }
        case .recent: if state.recent.indices.contains(indexPath.item) { perform(["kind": "open", "id": state.recent[indexPath.item].id]) }
        }
    }
}

/// A section heading in the system's header style for a list, in the label color, on
/// the same left edge as the rows and tiles beneath it.
private final class HomeHeader: UICollectionReusableView {
    let label = UILabel()
    var inset: CGFloat = 20 { didSet { leading?.constant = inset } }
    private var leading: NSLayoutConstraint?
    override init(frame: CGRect) {
        super.init(frame: frame)
        let system: UIListContentConfiguration.TextProperties
        if #available(iOS 18.0, *) { system = UIListContentConfiguration.header().textProperties } else { system = UIListContentConfiguration.groupedHeader().textProperties }
        label.font = system.font; label.adjustsFontForContentSizeCategory = true; label.textColor = .label
        label.numberOfLines = 1; label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label); let lead = label.leadingAnchor.constraint(equalTo: leadingAnchor, constant: inset); leading = lead
        NSLayoutConstraint.activate([lead, label.trailingAnchor.constraint(lessThanOrEqualTo: trailingAnchor), label.topAnchor.constraint(equalTo: topAnchor, constant: 12), label.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -8)])
        accessibilityTraits = .header
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
}

/// A recent diagram as the desktop draws it: its preview at 4:3, a rule, then
/// the name and the detail beneath.
private final class HomeTileCell: UICollectionViewCell {
    private let preview = UIImageView(), placeholder = UIStackView(), placeholderIcon = UIImageView(), placeholderText = UILabel()
    private let rule = UIView(), name = UILabel(), detail = UILabel()
    override init(frame: CGRect) {
        super.init(frame: frame)
        contentView.backgroundColor = EditorAppearance.surface; contentView.layer.cornerRadius = 16; contentView.layer.cornerCurve = .continuous
        contentView.layer.borderWidth = 1; contentView.layer.borderColor = UIColor.separator.cgColor; contentView.clipsToBounds = true
        preview.contentMode = .scaleAspectFit; preview.backgroundColor = .systemBackground
        placeholder.axis = .vertical; placeholder.alignment = .center; placeholder.spacing = 6
        placeholderIcon.tintColor = .tertiaryLabel; placeholderIcon.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 24, weight: .light)
        placeholderText.font = .monospacedSystemFont(ofSize: 9, weight: .medium); placeholderText.textColor = .tertiaryLabel
        placeholder.addArrangedSubview(placeholderIcon); placeholder.addArrangedSubview(placeholderText)
        rule.backgroundColor = .separator
        name.font = .preferredFont(forTextStyle: .footnote).withWeight(.semibold); name.textColor = .label; name.lineBreakMode = .byTruncatingMiddle
        detail.font = .monospacedSystemFont(ofSize: 10, weight: .regular); detail.textColor = .secondaryLabel; detail.lineBreakMode = .byTruncatingHead
        for v in [preview, placeholder, rule, name, detail] as [UIView] { v.translatesAutoresizingMaskIntoConstraints = false; contentView.addSubview(v) }
        let line = 1 / UIScreen.main.scale
        NSLayoutConstraint.activate([
            preview.leadingAnchor.constraint(equalTo: contentView.leadingAnchor), preview.trailingAnchor.constraint(equalTo: contentView.trailingAnchor), preview.topAnchor.constraint(equalTo: contentView.topAnchor),
            preview.heightAnchor.constraint(equalTo: preview.widthAnchor, multiplier: 0.75),
            placeholder.centerXAnchor.constraint(equalTo: preview.centerXAnchor), placeholder.centerYAnchor.constraint(equalTo: preview.centerYAnchor),
            rule.leadingAnchor.constraint(equalTo: contentView.leadingAnchor), rule.trailingAnchor.constraint(equalTo: contentView.trailingAnchor), rule.topAnchor.constraint(equalTo: preview.bottomAnchor), rule.heightAnchor.constraint(equalToConstant: line),
            name.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 12), name.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -12), name.topAnchor.constraint(equalTo: rule.bottomAnchor, constant: 10),
            detail.leadingAnchor.constraint(equalTo: name.leadingAnchor), detail.trailingAnchor.constraint(equalTo: name.trailingAnchor), detail.topAnchor.constraint(equalTo: name.bottomAnchor, constant: 2)
        ])
        isAccessibilityElement = true; accessibilityTraits = .button; accessibilityHint = "Open diagram"
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    func show(_ row: HomeShelfRow) {
        let image = row.preview.flatMap { Data(base64Encoded: $0) }.flatMap { UIImage(data: $0) }
        preview.image = image; placeholder.isHidden = image != nil
        placeholderIcon.image = UIImage(systemName: row.status == "missing" ? "exclamationmark.triangle" : row.status == "loading" ? "clock" : "doc")
        placeholderText.text = row.status == "missing" ? "FILE UNAVAILABLE" : row.status == "loading" ? "LOADING PREVIEW" : "NO PREVIEW"
        name.text = HomeShelfText.displayName(row.name); detail.text = row.detail; detail.isHidden = row.detail.isEmpty
        accessibilityLabel = [HomeShelfText.displayName(row.name), row.status == "missing" ? "File unavailable" : nil].compactMap { $0 }.joined(separator: ", ")
    }
    override func traitCollectionDidChange(_ previous: UITraitCollection?) {
        super.traitCollectionDidChange(previous); contentView.layer.borderColor = UIColor.separator.resolvedColor(with: traitCollection).cgColor
    }
    // Pressed, the tile settles slightly, as the desktop's does
    override var isHighlighted: Bool {
        didSet { UIView.animate(withDuration: 0.12) { self.contentView.transform = self.isHighlighted ? CGAffineTransform(scaleX: 0.98, y: 0.98) : .identity } }
    }
}

/// The empty shelf drawn as what would fill it: a matrix with its diagonal laid
/// out and nothing connected yet, as the desktop shows.
private final class HomeEmptyCell: UICollectionViewCell {
    private let matrix = UIView(), title = UILabel(), body = UILabel(), border = CAShapeLayer()
    override init(frame: CGRect) {
        super.init(frame: frame)
        border.fillColor = UIColor.clear.cgColor; border.lineWidth = 1; border.lineDashPattern = [5, 4]; contentView.layer.addSublayer(border)
        for row in 0..<4 { for col in 0..<4 {
            let cell = CALayer(); cell.frame = CGRect(x: CGFloat(col) * 18, y: CGFloat(row) * 18, width: 17, height: 17); cell.borderWidth = 1; cell.name = row == col ? "diagonal" : "cell"
            matrix.layer.addSublayer(cell)
        } }
        title.text = "Nothing here yet"; title.font = .preferredFont(forTextStyle: .subheadline).withWeight(.medium); title.textColor = .label
        body.text = "New starts a blank diagram. Open loads one you already have."; body.font = .preferredFont(forTextStyle: .footnote); body.textColor = .secondaryLabel; body.numberOfLines = 0
        let text = UIStackView(arrangedSubviews: [title, body]); text.axis = .vertical; text.spacing = 4
        let row = UIStackView(arrangedSubviews: [matrix, text]); row.axis = .horizontal; row.alignment = .center; row.spacing = 20; row.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(row)
        NSLayoutConstraint.activate([matrix.widthAnchor.constraint(equalToConstant: 71), matrix.heightAnchor.constraint(equalToConstant: 71),
            row.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 24), row.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -24),
            row.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 28), row.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -28)])
        isAccessibilityElement = true; accessibilityLabel = "Nothing here yet. New starts a blank diagram. Open loads one you already have."
        accessibilityIdentifier = "native-home-recent-empty"; recolor()
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func layoutSubviews() {
        super.layoutSubviews(); border.frame = contentView.bounds
        border.path = UIBezierPath(roundedRect: contentView.bounds.insetBy(dx: 0.5, dy: 0.5), cornerRadius: 16).cgPath
    }
    private func recolor() {
        let line = UIColor.separator.resolvedColor(with: traitCollection).cgColor; border.strokeColor = line
        let accent = EditorAppearance.accentFill.resolvedColor(with: traitCollection)
        for cell in matrix.layer.sublayers ?? [] {
            cell.borderColor = cell.name == "diagonal" ? accent.withAlphaComponent(0.5).cgColor : line
            cell.backgroundColor = cell.name == "diagonal" ? accent.withAlphaComponent(0.2).cgColor : nil
        }
    }
    override func traitCollectionDidChange(_ previous: UITraitCollection?) { super.traitCollectionDidChange(previous); recolor() }
}

/// Display text for the shelf. The page sends file names and, for a recovered diagram, an
/// ISO 8601 time stamp (a page from before that sent a locale string, which is still read);
/// the shelf shows a name without its ".json" and the time relative to today.
enum HomeShelfText {
    static func displayName(_ name: String) -> String {
        guard name.lowercased().hasSuffix(".json"), name.count > 5 else { return name }
        return String(name.dropLast(5))
    }

    /// The moment a detail names: an ISO 8601 stamp, or a date and time written for this
    /// locale (what `Date.toLocaleString()` produces). Nil when the text holds no date.
    static func date(_ text: String) -> Date? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let iso = ISO8601DateFormatter(); iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = iso.date(from: trimmed) { return date }
        iso.formatOptions = [.withInternetDateTime]
        if let date = iso.date(from: trimmed) { return date }
        for format in ["M/d/yyyy, h:mm:ss a", "d/M/yyyy, HH:mm:ss", "dd/MM/yyyy, HH:mm:ss", "d.M.yyyy, HH:mm:ss", "yyyy-MM-dd HH:mm:ss"] {
            let parser = DateFormatter(); parser.locale = Locale(identifier: "en_US_POSIX"); parser.dateFormat = format
            if let date = parser.date(from: trimmed) { return date }
        }
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.date.rawValue),
              let match = detector.firstMatch(in: trimmed, range: NSRange(trimmed.startIndex..., in: trimmed)) else { return nil }
        return match.date
    }

    /// "Today, 3:06 PM", "Yesterday, 9:12 AM" or "Dec 1, 2026, 4:00 PM", by the system's
    /// relative date formatting. Text that holds no date is shown as it came.
    static func relativeTime(_ detail: String, locale: Locale = .current, timeZone: TimeZone = .current) -> String {
        guard let date = date(detail) else { return detail }
        let formatter = DateFormatter(); formatter.locale = locale; formatter.timeZone = timeZone
        formatter.dateStyle = .medium; formatter.timeStyle = .short; formatter.doesRelativeDateFormatting = true
        formatter.formattingContext = .standalone
        return formatter.string(from: date)
    }
}

/// A recovered diagram: its preview, its name and when it was saved, each on one line,
/// with Restore and Discard visible beside them. Where the two buttons do not fit
/// (a large text size), they fold into one menu.
private final class HomeRecoveryCell: UICollectionViewCell {
    private let preview = UIImageView(), name = UILabel(), time = UILabel()
    private let restore = UIButton(type: .system), discard = UIButton(type: .system), more = UIButton(type: .system)
    private let actions = UIStackView()
    private var onRestore: (() -> Void)?, onDiscard: (() -> Void)?
    override init(frame: CGRect) {
        super.init(frame: frame)
        contentView.backgroundColor = EditorAppearance.surface; contentView.layer.cornerRadius = 16; contentView.layer.cornerCurve = .continuous
        contentView.layer.borderWidth = 1; contentView.layer.borderColor = UIColor.separator.cgColor; contentView.clipsToBounds = true
        preview.contentMode = .scaleAspectFit; preview.layer.cornerRadius = 8; preview.clipsToBounds = true; preview.backgroundColor = .systemBackground
        preview.tintColor = .tertiaryLabel; preview.isAccessibilityElement = false
        name.font = .preferredFont(forTextStyle: .headline); name.adjustsFontForContentSizeCategory = true; name.numberOfLines = 1; name.lineBreakMode = .byTruncatingMiddle
        time.font = .preferredFont(forTextStyle: .subheadline); time.adjustsFontForContentSizeCategory = true; time.textColor = .secondaryLabel; time.numberOfLines = 1; time.lineBreakMode = .byTruncatingTail
        var r = UIButton.Configuration.tinted(); r.title = "Restore"; r.buttonSize = .small; r.cornerStyle = .capsule
        restore.configuration = r; restore.accessibilityIdentifier = "native-home-recovery-restore"
        restore.addAction(UIAction { [weak self] _ in self?.onRestore?() }, for: .touchUpInside)
        var d = UIButton.Configuration.plain(); d.title = "Discard"; d.buttonSize = .small; d.baseForegroundColor = .systemRed
        discard.configuration = d; discard.accessibilityIdentifier = "native-home-recovery-discard"
        discard.addAction(UIAction { [weak self] _ in self?.onDiscard?() }, for: .touchUpInside)
        more.setImage(UIImage(systemName: "ellipsis.circle"), for: .normal); more.showsMenuAsPrimaryAction = true; more.isHidden = true
        actions.axis = .horizontal; actions.spacing = 8; actions.alignment = .center
        for b in [restore, discard, more] { actions.addArrangedSubview(b); b.setContentCompressionResistancePriority(.required, for: .horizontal) }
        actions.addArrangedSubview(UIView())
        let text = UIStackView(arrangedSubviews: [name, time, actions]); text.axis = .vertical; text.spacing = 2; text.setCustomSpacing(8, after: time)
        for v in [preview, text] as [UIView] { v.translatesAutoresizingMaskIntoConstraints = false; contentView.addSubview(v) }
        NSLayoutConstraint.activate([
            preview.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 12), preview.centerYAnchor.constraint(equalTo: contentView.centerYAnchor),
            preview.widthAnchor.constraint(equalToConstant: 96), preview.heightAnchor.constraint(equalToConstant: 72),
            preview.topAnchor.constraint(greaterThanOrEqualTo: contentView.topAnchor, constant: 12),
            text.leadingAnchor.constraint(equalTo: preview.trailingAnchor, constant: 12), text.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -12),
            text.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 12), text.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -12)
        ])
        let floor = contentView.heightAnchor.constraint(greaterThanOrEqualToConstant: 96); floor.priority = .defaultHigh; floor.isActive = true
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    func show(_ row: HomeShelfRow, enabled: Bool, restore restoreAction: @escaping () -> Void, discard discardAction: @escaping () -> Void) {
        onRestore = restoreAction; onDiscard = discardAction
        let shown = HomeShelfText.displayName(row.name)
        name.text = shown
        let status = row.status == "missing" ? "File unavailable" : nil
        time.text = status ?? HomeShelfText.relativeTime(row.detail)
        preview.image = row.preview.flatMap { Data(base64Encoded: $0) }.flatMap { UIImage(data: $0) } ?? UIImage(systemName: "arrow.counterclockwise")
        preview.contentMode = preview.image?.isSymbolImage == true ? .center : .scaleAspectFit
        restore.accessibilityLabel = "Restore \(shown)"; discard.accessibilityLabel = "Discard \(shown)"
        more.accessibilityLabel = "Actions for \(shown)"
        more.menu = UIMenu(children: [UIAction(title: "Restore", image: UIImage(systemName: "arrow.counterclockwise")) { _ in restoreAction() },
                                      UIAction(title: "Discard…", image: UIImage(systemName: "trash"), attributes: .destructive) { _ in discardAction() }])
        for b in [restore, discard, more] { b.isEnabled = enabled }
        isUserInteractionEnabled = enabled
        accessibilityElements = nil
        setNeedsLayout()
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        // Both buttons when they fit beside the preview; one menu when they do not
        let room = contentView.bounds.width - 12 - 96 - 12 - 12
        let needed = restore.intrinsicContentSize.width + 8 + discard.intrinsicContentSize.width
        let fits = needed <= room
        if restore.isHidden == fits || more.isHidden != fits {
            restore.isHidden = !fits; discard.isHidden = !fits; more.isHidden = fits
        }
    }
    override func traitCollectionDidChange(_ previous: UITraitCollection?) {
        super.traitCollectionDidChange(previous); contentView.layer.borderColor = UIColor.separator.resolvedColor(with: traitCollection).cgColor
    }
}

private extension UIFont {
    func withWeight(_ weight: UIFont.Weight) -> UIFont {
        UIFont(descriptor: fontDescriptor.addingAttributes([.traits: [UIFontDescriptor.TraitKey.weight: weight]]), size: pointSize)
    }
}
