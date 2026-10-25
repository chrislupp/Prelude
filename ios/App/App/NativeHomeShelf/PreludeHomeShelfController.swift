// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Christopher Lupp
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
        header.label.text = title(for: section)?.uppercased(); header.inset = section == .recent ? Self.margin : 20
        return header
    }
    func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
        let section = sections[indexPath.section]
        if section == .recent && state.recent.isEmpty {
            return collectionView.dequeueReusableCell(withReuseIdentifier: "empty", for: indexPath)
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
            config.secondaryText = state.error.map { [$0.detail, "Tap to dismiss"].filter { !$0.isEmpty }.joined(separator: "\n") }
            config.image = UIImage(systemName: state.error == nil ? "clock" : "exclamationmark.triangle")
            cell.isUserInteractionEnabled = acceptsCommand && !state.busy
        case .recovery:
            let row = state.recovery[indexPath.item]
            config.text = row.name
            let status = row.status == "missing" ? "File unavailable" : row.status == "loading" ? "Loading preview…" : row.status == "empty" ? "Preview unavailable" : ""
            config.secondaryText = [row.detail, status].filter { !$0.isEmpty }.joined(separator: "\n")
            config.image = row.preview.flatMap { Data(base64Encoded: $0) }.flatMap { UIImage(data: $0) } ?? UIImage(systemName: "arrow.counterclockwise")
            config.imageProperties.maximumSize = CGSize(width: 128, height: 96); config.imageProperties.cornerRadius = 8
            cell.accessibilityHint = "Restore unsaved changes. More actions includes Discard."
            let button = UIButton(type: .system); button.setImage(UIImage(systemName: "ellipsis.circle"), for: .normal); button.accessibilityLabel = "Actions for \(row.name)"; button.frame.size = CGSize(width: 44, height: 44)
            button.menu = UIMenu(children: [UIAction(title: "Restore", image: UIImage(systemName: "arrow.counterclockwise")) { [weak self] _ in self?.perform(["kind": "restore", "id": row.id]) }, UIAction(title: "Discard…", image: UIImage(systemName: "trash"), attributes: .destructive) { [weak self] _ in self?.perform(["kind": "discard", "id": row.id]) }])
            button.showsMenuAsPrimaryAction = true; button.isEnabled = interactive
            cell.accessories = [.customView(configuration: UICellAccessory.CustomViewConfiguration(customView: button, placement: .trailing()))]
            cell.isUserInteractionEnabled = interactive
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

/// The desktop's small-caps section heading.
private final class HomeHeader: UICollectionReusableView {
    let label = UILabel()
    var inset: CGFloat = 20 { didSet { leading?.constant = inset } }
    private var leading: NSLayoutConstraint?
    override init(frame: CGRect) {
        super.init(frame: frame)
        label.font = .monospacedSystemFont(ofSize: 11, weight: .medium); label.textColor = .secondaryLabel; label.translatesAutoresizingMaskIntoConstraints = false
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
        name.text = row.name; detail.text = row.detail; detail.isHidden = row.detail.isEmpty
        accessibilityLabel = [row.name, row.status == "missing" ? "File unavailable" : nil].compactMap { $0 }.joined(separator: ", ")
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

private extension UIFont {
    func withWeight(_ weight: UIFont.Weight) -> UIFont {
        UIFont(descriptor: fontDescriptor.addingAttributes([.traits: [UIFontDescriptor.TraitKey.weight: weight]]), size: pointSize)
    }
}
