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

/// One appearance of the app theme, as the native controls draw it.
struct PreludeThemeTokens { let mark, fill, onFill, page, surface: UIColor }
/// The app theme's colors. The web side resolves the chosen theme and sends them
/// through `PreludeThemePlugin`; until it does, the default theme, Prelude.
enum PreludeTheme {
    static let changed = Notification.Name("PreludeThemeChanged")
    nonisolated(unsafe) static var light = PreludeThemeTokens(mark: hex(0x17649f), fill: hex(0x2672af), onFill: hex(0xffffff), page: hex(0xf2f4f8), surface: hex(0xffffff))
    nonisolated(unsafe) static var dark = PreludeThemeTokens(mark: hex(0x81c9fd), fill: hex(0x70b9ee), onFill: hex(0x09111c), page: hex(0x09111c), surface: hex(0x0e1826))
    static func tokens(_ traits: UITraitCollection) -> PreludeThemeTokens { traits.userInterfaceStyle == .dark ? dark : light }
    static func hex(_ value: UInt32) -> UIColor { UIColor(red: CGFloat((value >> 16) & 255) / 255, green: CGFloat((value >> 8) & 255) / 255, blue: CGFloat(value & 255) / 255, alpha: 1) }
    /// `#rrggbb`, and nothing else
    static func parse(_ text: String) -> UIColor? {
        guard text.count == 7, text.first == "#", let value = UInt32(text.dropFirst(), radix: 16) else { return nil }
        return hex(value)
    }
}

/// Presentation styling only; shared by the existing diagram controls and forms.
@MainActor enum EditorAppearance {
    /// Panels that carry text — Views, export, notices — keep the regular glass,
    /// which the system uses for popovers and sidebars for legibility.
    static func floatingEffect() -> UIVisualEffect {
        if #available(iOS 26.0, *) { return UIGlassEffect(style: .regular) }
        return UIBlurEffect(style: .systemChromeMaterial)
    }
    /// The control bars: clear glass, which refracts what passes beneath it, and
    /// reacts to a touch the way the system's bars do.
    static func controlEffect() -> UIVisualEffect {
        if #available(iOS 26.0, *) { let glass = UIGlassEffect(style: .clear); glass.isInteractive = true; return glass }
        return UIBlurEffect(style: .systemChromeMaterial)
    }
    /// A selection lens: a piece of glass over the bar, as the system's tab bar
    /// marks its selected item, rather than a fill.
    /// The lens's tint: a neutral grey strong enough that the selection, and its
    /// slide between tools, show on white glass over a white canvas.
    static let lensTint = UIColor { $0.userInterfaceStyle == .dark ? UIColor(white: 1, alpha: 0.28) : UIColor(white: 0, alpha: 0.22) }
    /// `prominent` marks the current tool: glass tinted with the theme's solid accent, as the
    /// system draws a prominent bar item, so the current tool reads at a glance in light and
    /// dark. Otherwise a faint neutral lens, for a current row in a list.
    static func lens(prominent: Bool = false) -> UIView {
        if #available(iOS 26.0, *) {
            // Untinted clear glass on white glass over a white canvas cannot be seen, nor its slide
            // between tools
            let glass = UIGlassEffect(style: prominent ? .regular : .clear); glass.tintColor = prominent ? accentFill : lensTint
            let lens = UIVisualEffectView(effect: glass); lens.cornerConfiguration = .capsule(); lens.isUserInteractionEnabled = false; return lens
        }
        let fill = UIView(); fill.backgroundColor = prominent ? accentFill : selection; fill.layer.cornerRadius = 22; fill.layer.cornerCurve = .continuous; fill.isUserInteractionEnabled = false; return fill
    }
    /// Prelude's partition teal: the desktop's `accent-400` for selected symbols
    /// and marks, and `accent-500` behind the primary action where glass is
    /// unavailable.
    static let accent = UIColor { PreludeTheme.tokens($0).mark }
    static let accentFill = UIColor { PreludeTheme.tokens($0).fill }
    /// The desktop's `accent-500/10` behind a current choice in a list
    static let accentWash = UIColor { PreludeTheme.tokens($0).fill.withAlphaComponent(0.1) }
    /// The theme's page and the cards on it: the desktop's chrome 950 and 900
    static let page = UIColor { PreludeTheme.tokens($0).page }
    static let surface = UIColor { PreludeTheme.tokens($0).surface }
    /// Dark text on the teal fill, as the desktop draws it: white reads poorly there.
    static let onAccent = UIColor { PreludeTheme.tokens($0).onFill }
    /// The neutral highlight under a selected control. Selection is carried by
    /// the tinted symbol, as in the system's tab bars; Liquid Glass reserves a
    /// coloured background for the one primary action in view.
    static let selection = UIColor.tertiarySystemFill
    /// Secondary actions: plain Liquid Glass, without a fill of their own.
    static func secondaryButton() -> UIButton.Configuration {
        if #available(iOS 26.0, *) { return .glass() }
        return .gray()
    }
    /// The primary action: the system's prominent glass, which takes the
    /// accent as its background, as the Done button does.
    /// The system's filled style, its fill the theme's solid accent and its text that accent's own
    /// foreground, which the palette holds to 4.5:1 against it. Prominent glass would be the
    /// natural choice, but it draws its title white whatever it is given, and white on a light
    /// accent (the dark appearance's) is under 2:1.
    static func primaryButton() -> UIButton.Configuration {
        var config = UIButton.Configuration.filled()
        config.baseBackgroundColor = accentFill; config.baseForegroundColor = onAccent; return config
    }
    /// Shapes a floating surface. Glass takes its shape from the view's corner
    /// configuration; clipping a rounded layer cuts off its edge rendering.
    static func shape(_ view: UIView, radius: CGFloat, capsule: Bool = false) {
        if #available(iOS 26.0, *) { view.cornerConfiguration = capsule ? .capsule() : .corners(radius: .fixed(radius)); return }
        view.layer.cornerRadius = radius; view.layer.cornerCurve = .continuous; view.clipsToBounds = true
    }
    static func closeConfiguration() -> UIButton.Configuration {
        var config = secondaryButton()
        config.cornerStyle = .capsule; config.baseForegroundColor = .secondaryLabel
        config.image = UIImage(systemName: "xmark", withConfiguration: UIImage.SymbolConfiguration(pointSize: 12, weight: .semibold))
        return config
    }
}

/// A button whose touch area reaches 7 pt past its frame on every side, so a
/// 30 pt glass circle still takes a 44 pt touch.
private final class EditorRoomyButton: UIButton {
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool { bounds.insetBy(dx: -7, dy: -7).contains(point) }
}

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
    private let palette = UIVisualEffectView(effect: EditorAppearance.controlEffect())
    private let secondaryPalette = UIVisualEffectView(effect: EditorAppearance.controlEffect())
    private let paletteStack = UIStackView(), secondaryStack = UIStackView()
    private let zoomBar = UIVisualEffectView(effect: EditorAppearance.controlEffect())
    private let zoomStack = UIStackView()
    private let contextBar = UIVisualEffectView(effect: EditorAppearance.floatingEffect())
    /// The selection and process bars: one row, always. What does not fit goes into its ellipsis menu.
    private let contextStack = UIStackView()
    private let saveNotice = UIVisualEffectView(effect: EditorAppearance.floatingEffect())
    private let saveNoticeLabel = UILabel()
    private var pendingSave = false
    private var saveNoticeDismissal: DispatchWorkItem?
    private let exportPanel = UIVisualEffectView(effect: EditorAppearance.floatingEffect()), exportStack = UIStackView()
    /// The Views flyout, laid out as the desktop's: a titled header, the numbered
    /// views, and Add View at the foot. It grows out of the zoom bar.
    private let viewsPanel = UIVisualEffectView(effect: EditorAppearance.floatingEffect())
    private let viewsHeader = UIStackView(), viewsScroll = UIScrollView(), viewsList = UIStackView(), viewsDivider = UIView()
    private let viewsAdd = UIButton(type: .system)
    /// Problems, laid out as the desktop's panel: a titled header, the findings by
    /// severity with their counts, and each finding's own Open and Fix.
    private let problemsPanel = UIVisualEffectView(effect: EditorAppearance.floatingEffect())
    private let problemsHeader = UIStackView(), problemsScroll = UIScrollView(), problemsList = UIStackView()
    private var problemRowKeys: [ObjectIdentifier: String] = [:]
    /// The zoom bar's controls, carried at the foot of the docked Views panel
    /// where the round view button replaces the bar.
    private let viewsCamera = UIStackView(), viewsCameraDivider = UIView()
    /// Beside the Duo's strip the zoom bar gives way to one round button in the
    /// strip's free corner, whose menu holds the same camera and Views items.
    private let viewButton = UIButton(type: .system)
    /// Problems is a panel, not a mode: beside the strip it leaves the modes' group
    /// for a round button of its own, stacked above the view button.
    private let problemsButton = UIButton(type: .system)
    private var exportFields: [UITextField] = []
    private let table = UITableView(frame: .zero, style: .insetGrouped)
    private var anchorButtons: [String: UIButton] = [:]
    private var inspectionCards: [String: EditorInspectionCard] = [:]
    private let leaders = CAShapeLayer()
    var canvasFrame: (() -> CGRect)?
    private var paletteButtons: [String: UIButton] = [:]
    private let selection = EditorAppearance.lens(prominent: true), secondarySelection = EditorAppearance.lens(prominent: true)
    private var selectionAnimations: [UIViewPropertyAnimator?] = [nil, nil]
    private var selectionMode: String?
    private var selectionLayout = ""
    private var pendingMode: String?, queuedMode: String?
    /// The command in flight only moves the camera or switches mode. Its brief
    /// acknowledgement must not dim every control and relight it.
    private var pendingQuiet = false
    /// What the views list was last built from, so an unchanged list is kept
    private var viewsSignature = ""
    private var layoutClass = ""
    private var panelKind = ""
    private var notesOpen = false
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
        view.tintColor = EditorAppearance.accent
        NotificationCenter.default.addObserver(forName: PreludeTheme.changed, object: nil, queue: .main) { [weak self] _ in
            // The colors are dynamic but read the theme when drawn: re-tint and rebuild so they draw again
            MainActor.assumeIsolated { guard let self, self.isViewLoaded else { return }; self.view.tintColor = nil; self.view.tintColor = EditorAppearance.accent; self.rebuild() }
        }
        leaders.fillColor = UIColor.clear.cgColor; leaders.strokeColor = UIColor.secondaryLabel.cgColor; leaders.lineWidth = 1; leaders.lineDashPattern = [3, 3]; view.layer.addSublayer(leaders)
        for (background, stack) in [(palette, paletteStack), (secondaryPalette, secondaryStack), (zoomBar, zoomStack)] {
            EditorAppearance.shape(background, radius: 26, capsule: true)
            view.addSubview(background); background.contentView.addSubview(stack)
            stack.axis = background === zoomBar ? .horizontal : .vertical; stack.spacing = 2
        }
        for (background, stack, marker) in [(palette, paletteStack, selection), (secondaryPalette, secondaryStack, secondarySelection)] {
            marker.isHidden = true
            marker.accessibilityIdentifier = "native-editor-mode-highlight"
            background.contentView.insertSubview(marker, belowSubview: stack)
        }
        palette.accessibilityIdentifier = "native-editor-palette"
        secondaryPalette.accessibilityIdentifier = "native-editor-secondary-palette"
        zoomBar.accessibilityIdentifier = "native-editor-zoom"
        view.addSubview(contextBar); EditorAppearance.shape(contextBar, radius: 26)
        contextBar.contentView.addSubview(contextStack)
        contextStack.axis = .horizontal; contextStack.spacing = Self.contextSpacing; contextStack.alignment = .center
        contextBar.accessibilityIdentifier = "native-editor-context"
        EditorAppearance.shape(exportPanel, radius: 26); view.addSubview(exportPanel); exportPanel.contentView.addSubview(exportStack)
        EditorAppearance.shape(problemsPanel, radius: 22); problemsPanel.isHidden = true; problemsPanel.accessibilityIdentifier = "native-editor-problems"; view.addSubview(problemsPanel)
        problemsHeader.axis = .horizontal; problemsHeader.alignment = .center; problemsList.axis = .vertical; problemsList.spacing = 2
        problemsScroll.addSubview(problemsList); problemsScroll.alwaysBounceVertical = false
        problemsPanel.contentView.addSubview(problemsHeader); problemsPanel.contentView.addSubview(problemsScroll)
        EditorAppearance.shape(viewsPanel, radius: 22); viewsPanel.isHidden = true
        viewsPanel.accessibilityIdentifier = "native-editor-views"; view.addSubview(viewsPanel)
        viewsHeader.axis = .horizontal; viewsHeader.alignment = .center; viewsList.axis = .vertical; viewsList.spacing = 2
        viewsScroll.addSubview(viewsList); viewsScroll.alwaysBounceVertical = false; viewsDivider.backgroundColor = .separator
        viewsCamera.axis = .horizontal; viewsCamera.distribution = .equalSpacing; viewsCamera.alignment = .center; viewsCameraDivider.backgroundColor = .separator
        for part in [viewsHeader, viewsScroll, viewsDivider, viewsAdd, viewsCameraDivider, viewsCamera] as [UIView] { viewsPanel.contentView.addSubview(part) }
        var add = UIButton.Configuration.plain(); add.title = "Add View"; add.image = UIImage(systemName: "plus"); add.imagePadding = 10; add.baseForegroundColor = .label
        add.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 15, weight: .regular)
        add.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = .preferredFont(forTextStyle: .subheadline); return a }
        viewsAdd.configuration = add; viewsAdd.contentHorizontalAlignment = .leading; viewsAdd.accessibilityIdentifier = "native-editor-views-add"
        viewsAdd.addAction(UIAction { [weak self] _ in self?.perform(["kind": "captureView"]) }, for: .touchUpInside)
        viewButton.accessibilityIdentifier = "native-editor-view-button"; viewButton.isHidden = true; view.addSubview(viewButton)
        problemsButton.accessibilityIdentifier = "native-editor-problems-button"; problemsButton.isHidden = true; view.addSubview(problemsButton)
        problemsButton.addAction(UIAction { [weak self] _ in self?.editor(["kind": "toggleProblems"]) }, for: .touchUpInside)
        viewButton.addAction(UIAction { [weak self] _ in self?.editor(["kind": "toggleViews"]) }, for: .touchUpInside)
        exportPanel.accessibilityIdentifier = "native-editor-export"; exportStack.axis = .vertical; exportStack.spacing = 8
        view.addSubview(table); table.layer.cornerRadius = 22; table.layer.cornerCurve = .continuous; table.clipsToBounds = true
        search.delegate = self; search.placeholder = "Search elements and groups"; search.accessibilityIdentifier = "native-editor-search"
        table.dataSource = self; table.delegate = self; table.accessibilityIdentifier = "native-editor-panel"
        saveNotice.isUserInteractionEnabled = false; EditorAppearance.shape(saveNotice, radius: 20)
        saveNoticeLabel.font = .preferredFont(forTextStyle: .subheadline); saveNoticeLabel.adjustsFontForContentSizeCategory = true; saveNoticeLabel.numberOfLines = 0; saveNoticeLabel.textAlignment = .center
        saveNoticeLabel.accessibilityIdentifier = "native-editor-save-status"
        saveNotice.contentView.addSubview(saveNoticeLabel); saveNotice.isHidden = true; view.addSubview(saveNotice)
        rebuild()
    }
    private func showSaveStatus(_ text: String?, dismiss: Bool = false) {
        saveNoticeDismissal?.cancel(); saveNoticeDismissal = nil
        saveNoticeLabel.text = text; saveNotice.isHidden = text == nil; view.setNeedsLayout()
        if let text, dismiss {
            UIAccessibility.post(notification: .announcement, argument: text)
            let work = DispatchWorkItem { [weak self] in self?.showSaveStatus(nil) }
            saveNoticeDismissal = work; DispatchQueue.main.asyncAfter(deadline: .now() + 3, execute: work)
        }
    }
    private var safeBounds: CGRect { view.bounds.inset(by: view.safeAreaInsets).insetBy(dx: 10, dy: 10) }
    /// The one line every bottom-anchored bar stands on: the zoom bar, the
    /// palette's lower group, a bottom context bar and the export panel. Above
    /// the home indicator, and on the Duo above the display's corner curve.
    /// Beside the Duo's strip that line is the safe area's foot itself, so the bars and the round
    /// Problems and Views buttons end on one line just above the home indicator.
    private var footY: CGFloat { usesSystemStrip ? view.bounds.maxY - view.safeAreaInsets.bottom : safeBounds.maxY }
    /// The strip's fixed spacings: between its two groups of tools, and between the groups and
    /// the round buttons. A fixed spacer, not a flexible one: the system's vertical bars add no
    /// spacing of their own, and room left over falls below the tools rather than between them.
    static let groupGap: CGFloat = 8
    /// A group's inset around its buttons, the same on every side, so the capsule is concentric with them
    static let groupInset: CGFloat = 4
    /// The height a vertical group of `count` 44 pt buttons takes, 2 pt apart
    static func groupHeight(_ count: Int) -> CGFloat { count == 0 ? 0 : CGFloat(count) * 44 + CGFloat(count - 1) * 2 + groupInset * 2 }
    private var usesSystemStrip: Bool { state.canvas.strip != nil && (rightPalette ? view.safeAreaInsets.right : view.safeAreaInsets.left) >= 52 }
    private var railBounds: CGRect {
        var bounds = usesSystemStrip ? view.bounds : safeBounds
        if let strip = state.canvas.strip { let bottom = bounds.maxY; bounds.origin.y = max(bounds.minY, strip.top + 8); bounds.size.height = max(0, min(bottom, view.bounds.height - strip.bottom - 12, footY) - bounds.minY) }
        // The palette's groups stop 12 pt short of the round buttons
        if let view = viewButtonFrame, let problems = problemsButtonFrame {
            let button = view.union(problems)
            if button.midY > bounds.midY { bounds.size.height = max(0, min(bounds.maxY, button.minY - Self.groupGap) - bounds.minY) }
            else { let maxY = bounds.maxY; bounds.origin.y = max(bounds.minY, button.maxY + Self.groupGap); bounds.size.height = max(0, maxY - bounds.minY) }
        }
        return bounds
    }
    /// The round Problems button: on the same axis, a fixed gap further from the
    /// corner than the view button.
    private var problemsButtonFrame: CGRect? {
        guard let view = viewButtonFrame, let strip = state.canvas.strip else { return nil }
        return view.offsetBy(dx: 0, dy: strip.top >= strip.bottom ? -(52 + Self.groupGap) : 52 + Self.groupGap)
    }
    /// The round view button: on the status axis, at the end of the strip the
    /// status items leave free, as far from that edge as the axis leaves it
    /// from the side, so it sits evenly in the display's corner.
    private var viewButtonFrame: CGRect? {
        guard usesSystemStrip, let strip = state.canvas.strip else { return nil }
        let center = stripCenterX, side = rightPalette ? view.bounds.maxX - (center + 26) : center - 26
        let atFoot = strip.top >= strip.bottom
        // At the foot it stands on the foot line, inside the safe area, never over the home indicator
        return CGRect(x: center - 26, y: atFoot ? min(view.bounds.maxY - side, footY) - 52 : view.bounds.minY + side, width: 52, height: 52)
    }
    private var rightPalette: Bool { state.canvas.strip?.side == "right" }
    /// The axis the system stands its status items on: the camera's, which on
    /// the Duo sits 6pt inward from the strip's midpoint, not on it.
    private var stripCenterX: CGFloat {
        let inset = rightPalette ? view.safeAreaInsets.right : view.safeAreaInsets.left
        let strip = CGRect(x: rightPalette ? view.bounds.maxX - inset : 0, y: 0, width: inset, height: view.bounds.height)
        if #available(iOS 27.1, *), let camera = view.reservedRegions(kind: .occlusion)
            .filter({ $0.isActive && strip.contains($0.frame) && $0.frame.width < strip.width - 1 })
            .min(by: { $0.frame.width < $1.frame.width }) { return camera.frame.midX }
        return strip.midX + (rightPalette ? -6 : 6)
    }
    private var splitPalette: Bool { state.canvas.strip != nil || safeBounds.height < 660 || state.editor.mode == "export" && safeBounds.width < 500 }
    private func fit(_ stack: UIStackView) -> CGSize { stack.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize) }
    private func clear(_ stack: UIStackView) { stack.arrangedSubviews.forEach { stack.removeArrangedSubview($0); $0.removeFromSuperview() } }
    private func point(_ x: Double, _ y: Double) -> CGPoint {
        let frame = canvasFrame?() ?? view.bounds
        return CGPoint(x: frame.minX + x * frame.width / max(1, state.canvas.width), y: frame.minY + y * frame.height / max(1, state.canvas.height))
    }
    var connectionPoint: CGPoint? { state.canvas.connection.map { point($0.x, $0.y) } }
    private func clamped(_ rect: CGRect, to bounds: CGRect) -> CGRect {
        var r = rect; r.size.width = min(r.width, bounds.width); r.size.height = min(r.height, bounds.height)
        r.origin.x = min(max(r.minX, bounds.minX), bounds.maxX - r.width); r.origin.y = min(max(r.minY, bounds.minY), bounds.maxY - r.height); return r
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let bounds = safeBounds, rail = railBounds
        let nextClass = "\(splitPalette):\(rightPalette):\(Int(rail.height))"
        if nextClass != layoutClass { layoutClass = nextClass; rebuild() }
        let size = fit(paletteStack)
        // The Duo reserves a side strip for controls. Line up with its status
        // items, rather than subtracting its safe inset twice.
        let x = usesSystemStrip ? stripCenterX - 26 : (rightPalette ? bounds.maxX - 52 : bounds.minX)
        let inset = Self.groupInset
        palette.frame = CGRect(x: x, y: splitPalette ? rail.minY : max(bounds.minY, bounds.midY - (size.height + inset * 2) / 2), width: 52, height: size.height + inset * 2)
        paletteStack.frame = palette.bounds.insetBy(dx: 4, dy: inset)
        let second = fit(secondaryStack)
        secondaryPalette.isHidden = !splitPalette
        // In the strip the tools follow the document commands a fixed gap below them; elsewhere
        // they keep to the foot of the rail
        let secondY = usesSystemStrip ? palette.frame.maxY + Self.groupGap : rail.maxY - second.height - inset * 2
        secondaryPalette.frame = CGRect(x: x, y: secondY, width: 52, height: second.height + inset * 2)
        secondaryStack.frame = secondaryPalette.bounds.insetBy(dx: 4, dy: inset)
        let buttonFrame = viewButtonFrame
        zoomBar.isHidden = state.editor.mode == "export" || buttonFrame != nil
        viewButton.isHidden = state.editor.mode == "export" || buttonFrame == nil
        viewButton.frame = buttonFrame ?? .zero
        problemsButton.isHidden = problemsButtonFrame == nil
        problemsButton.frame = problemsButtonFrame ?? .zero
        // Beside the Duo's strip the zoom bar keeps the palette's gap to its own
        // edge, mirrored, so the two frame the canvas evenly.
        let mirrored = usesSystemStrip && rightPalette ? view.bounds.minX + view.safeAreaInsets.left + (view.bounds.maxX - palette.frame.maxX) : nil
        let zoom = fit(zoomStack), zoomX = mirrored ?? (rightPalette ? bounds.minX : (splitPalette ? palette.frame.maxX + 10 : bounds.minX))
        let foot = footY
        zoomBar.frame = CGRect(x: zoomX, y: foot - 54, width: min(zoom.width + 12, bounds.maxX - zoomX - (rightPalette && !usesSystemStrip ? 64 : 0)), height: 54)
        zoomStack.frame = zoomBar.bounds.insetBy(dx: 6, dy: 5)
        let context = fit(contextStack)
        contextBar.isHidden = contextStack.arrangedSubviews.isEmpty
        let available = usesSystemStrip ? bounds : CGRect(x: rightPalette ? bounds.minX : palette.frame.maxX + 10, y: bounds.minY, width: max(0, bounds.width - 64), height: bounds.height)
        let cw = min(context.width + 20, available.width), ch: CGFloat = 54
        let cx = max(available.minX, available.midX - cw / 2)
        // On the foot line: centered where that clears the zoom bar, otherwise beside the zoom
        // bar, otherwise standing on it. Never across the top, where a phone opens a diagram
        // on its first element and the bar would cover what was just selected.
        var contextFrame = CGRect(x: cx, y: foot - ch, width: cw, height: ch)
        if !zoomBar.isHidden && contextFrame.intersects(zoomBar.frame.insetBy(dx: -8, dy: 0)) {
            if zoomBar.frame.maxX + 8 + cw <= available.maxX { contextFrame.origin.x = max(cx, zoomBar.frame.maxX + 8) }
            else if available.minX + cw <= zoomBar.frame.minX - 8 { contextFrame.origin.x = min(cx, zoomBar.frame.minX - 8 - cw) }
            else { contextFrame.origin.y = zoomBar.frame.minY - 8 - ch }
        }
        contextBar.frame = contextFrame
        contextStack.frame = CGRect(x: 10, y: 4, width: max(0, cw - 20), height: 46)
        exportPanel.isHidden = state.editor.mode != "export"
        if !exportPanel.isHidden {
            let width = min(300, available.width), height = min(fit(exportStack).height + 28, foot - available.minY)
            exportPanel.frame = CGRect(x: available.maxX - width, y: foot - height, width: width, height: height)
            exportStack.frame = exportPanel.bounds.insetBy(dx: 14, dy: 14)
        }
        table.isHidden = rows.isEmpty
        if !table.isHidden {
            let width = min(panelKind == "group" ? 360 : 320, available.width), height = min(max(120, table.contentSize.height + (table.tableHeaderView?.frame.height ?? 0)), min(460, bounds.height - 74))
            var frame = CGRect(x: rightPalette ? palette.frame.minX - width - 10 : palette.frame.maxX + 10, y: max(bounds.minY, palette.frame.minY), width: width, height: height)
            if let anchor = state.canvas.popup, ["insertion", "deletion"].contains(panelKind) { let p = point(anchor.x, anchor.y); frame.origin = CGPoint(x: p.x + 12, y: p.y + 12) }
            if panelKind == "group" { frame.origin = CGPoint(x: bounds.midX - width / 2, y: bounds.midY - height / 2) }
            table.frame = clamped(frame, to: available)
            if let header = table.tableHeaderView, header.frame.width != table.bounds.width { header.frame.size.width = table.bounds.width; table.tableHeaderView = header }
        }
        problemsPanel.isHidden = panelKind != "problems"
        if !problemsPanel.isHidden {
            let width = min(320, available.width), inner = width - 16
            let list = problemsList.systemLayoutSizeFitting(CGSize(width: inner, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel).height
            let x = rightPalette ? palette.frame.minX - width - 10 : palette.frame.maxX + 10
            let frame: CGRect
            if usesSystemStrip {
                // Docked beside the strip, level with the round Problems button; the
                // diagram keeps the upper part of the canvas
                let bottom = !problemsButton.isHidden ? problemsButton.frame.maxY : secondaryPalette.isHidden ? palette.frame.maxY : secondaryPalette.frame.maxY
                let height = min(8 + 44 + list + 8, view.bounds.height * 0.5, bottom - available.minY)
                frame = CGRect(x: x, y: bottom - height, width: width, height: height)
            } else {
                let height = min(8 + 44 + list + 8, min(460, bounds.height - 74))
                frame = clamped(CGRect(x: x, y: max(bounds.minY, palette.frame.minY), width: width, height: height), to: available)
            }
            problemsPanel.frame = frame
            let box = problemsPanel.bounds.insetBy(dx: 8, dy: 8)
            problemsHeader.frame = CGRect(x: box.minX + 6, y: box.minY, width: box.width - 6, height: 44)
            problemsScroll.frame = CGRect(x: box.minX, y: problemsHeader.frame.maxY, width: box.width, height: max(0, box.maxY - problemsHeader.frame.maxY))
            problemsList.frame = CGRect(x: 0, y: 0, width: box.width, height: list); problemsScroll.contentSize = problemsList.bounds.size
        }
        viewsPanel.isHidden = panelKind != "views"
        if !viewsPanel.isHidden {
            let width = min(256, available.width), inner = width - 16
            let list = viewsList.systemLayoutSizeFitting(CGSize(width: inner, height: 0), withHorizontalFittingPriority: .required, verticalFittingPriority: .fittingSizeLevel).height
            // Out of the zoom bar, as the desktop's flyout; beside the strip, level
            // with the round button and opening toward the canvas
            let besideButton = !viewButton.isHidden
            let anchorBottom = besideButton ? viewButton.frame.maxY : zoomBar.frame.minY - 8
            let camera: CGFloat = viewsCamera.arrangedSubviews.isEmpty ? 0 : 9 + 44
            let height = min(8 + 44 + min(list, 320) + 9 + 44 + camera + 8, anchorBottom - available.minY)
            let x = besideButton ? (rightPalette ? palette.frame.minX - width - 10 : palette.frame.maxX + 10) : zoomBar.frame.minX
            viewsPanel.frame = clamped(CGRect(x: x, y: anchorBottom - height, width: width, height: height), to: besideButton ? view.bounds : available)
            let box = viewsPanel.bounds.insetBy(dx: 8, dy: 8)
            viewsHeader.frame = CGRect(x: box.minX + 6, y: box.minY, width: box.width - 6, height: 44)
            viewsCamera.isHidden = camera == 0; viewsCameraDivider.isHidden = camera == 0
            viewsCamera.frame = CGRect(x: box.minX, y: box.maxY - 44, width: box.width, height: 44)
            viewsCameraDivider.frame = CGRect(x: box.minX, y: box.maxY - camera + 4, width: box.width, height: 1 / max(1, view.traitCollection.displayScale))
            viewsAdd.frame = CGRect(x: box.minX, y: box.maxY - camera - 44, width: box.width, height: 44)
            viewsDivider.frame = CGRect(x: box.minX, y: viewsAdd.frame.minY - 5, width: box.width, height: 1 / max(1, view.traitCollection.displayScale))
            viewsScroll.frame = CGRect(x: box.minX, y: viewsHeader.frame.maxY, width: box.width, height: max(0, viewsDivider.frame.minY - 4 - viewsHeader.frame.maxY))
            viewsList.frame = CGRect(x: 0, y: 0, width: box.width, height: list); viewsScroll.contentSize = viewsList.bounds.size
            // The flyout grows out of the zoom bar over a context bar standing on it; one sheet of
            // glass over another reads as neither, so the bar waits until the flyout closes
            if viewsPanel.frame.intersects(contextBar.frame) { contextBar.isHidden = true }
        }
        // These are camera avoidance margins, not a request to shrink the canvas.
        var next = ["top": 0.0, "right": rightPalette ? Double(view.bounds.width - palette.frame.minX + 8) : 0, "bottom": 0.0, "left": rightPalette ? 0 : Double(palette.frame.maxX + 8)]
        if !problemsPanel.isHidden && !usesSystemStrip { next[rightPalette ? "right" : "left"] = rightPalette ? Double(view.bounds.width - problemsPanel.frame.minX + 8) : Double(problemsPanel.frame.maxX + 8) }
        // The bars across the top and foot: fit, reveal and the export frame
        // keep clear of them as they do of the palette.
        let height = view.bounds.height
        if !contextBar.isHidden { next["bottom"] = Double(height - contextBar.frame.minY + 8) }
        if !zoomBar.isHidden { next["bottom"] = max(next["bottom"]!, Double(height - zoomBar.frame.minY + 8)) }
        // The export panel stands in the foot's trailing corner. On a narrow screen it spans the
        // foot and the page is framed above it; on a wide one (a phone on its side) far more room
        // is left beside it, so there it counts against the side it stands on instead.
        if !exportPanel.isHidden {
            let top = max(next["top"]!, Double(view.safeAreaInsets.top)), foot = max(next["bottom"]!, Double(view.safeAreaInsets.bottom))
            let above = (Double(view.bounds.width) - next["left"]! - next["right"]!) * (Double(exportPanel.frame.minY) - 8 - top)
            let beside = (Double(exportPanel.frame.minX) - 8 - next["left"]!) * (Double(height) - top - foot)
            if beside > above { next["right"] = max(next["right"]!, Double(view.bounds.width - exportPanel.frame.minX + 8)) }
            else { next["bottom"] = max(next["bottom"]!, Double(height - exportPanel.frame.minY + 8)) }
        }
        // Docked at the foot beside the strip, Problems keeps revealed findings above it; the
        // Views panel, at the foot wherever it opens, likewise keeps a fit above it
        if !problemsPanel.isHidden && usesSystemStrip { next["bottom"] = max(next["bottom"]!, Double(height - problemsPanel.frame.minY + 8)) }
        if !viewsPanel.isHidden { next["bottom"] = max(next["bottom"]!, Double(height - viewsPanel.frame.minY + 8)) }
        // Nothing is framed under the status bar or the home indicator either
        next["top"] = max(next["top"]!, Double(view.safeAreaInsets.top)); next["bottom"] = max(next["bottom"]!, Double(view.safeAreaInsets.bottom))
        if next != insets { insets = next; geometryChanged?(next) }
        if !saveNotice.isHidden {
            let width = min(280, available.width)
            let height = saveNoticeLabel.sizeThatFits(CGSize(width: max(1, width - 24), height: 1000)).height + 20
            var bottom = !exportPanel.isHidden ? exportPanel.frame.minY - 8 : zoomBar.isHidden ? foot : zoomBar.frame.minY - 8
            if !contextBar.isHidden { bottom = min(bottom, contextBar.frame.minY - 8) }
            saveNotice.frame = CGRect(x: available.midX - width / 2, y: bottom - height, width: width, height: height)
            saveNoticeLabel.frame = saveNotice.bounds.insetBy(dx: 12, dy: 10)
        }
        layoutModeHighlight()
        layoutCanvasControls()
    }
    private func layoutModeHighlight() {
        guard valid else { return }
        paletteStack.layoutIfNeeded(); secondaryStack.layoutIfNeeded()
        let modeButton = paletteButtons["tool." + state.editor.mode]
        let target = modeButton?.superview != nil ? modeButton : paletteButtons["tool.more"]
        let animate = selectionMode != nil && selectionMode != state.editor.mode && selectionLayout == layoutClass && !UIAccessibility.isReduceMotionEnabled
        for (index, pair) in [(paletteStack, selection), (secondaryStack, secondarySelection)].enumerated() {
            let (stack, marker) = pair
            guard let target, target.superview === stack else {
                stopSelectionAnimation(index); marker.isHidden = true; continue
            }
            let frame = target.convert(target.bounds, to: marker.superview)
            let wasVisible = !marker.isHidden
            marker.isHidden = false
            if animate && wasVisible && marker.frame != frame {
                stopSelectionAnimation(index, atCurrentPosition: true)
                let animator = UIViewPropertyAnimator(duration: 0.3, dampingRatio: 0.88) { marker.frame = frame }
                selectionAnimations[index] = animator; animator.startAnimation()
            } else if marker.frame != frame || !wasVisible || selectionLayout != layoutClass || UIAccessibility.isReduceMotionEnabled {
                stopSelectionAnimation(index); marker.frame = frame
            }
        }
        selectionMode = state.editor.mode; selectionLayout = layoutClass
    }
    private func stopSelectionAnimation(_ index: Int, atCurrentPosition: Bool = false) {
        if let animator = selectionAnimations[index], animator.state == .active {
            animator.stopAnimation(!atCurrentPosition)
            if atCurrentPosition { animator.finishAnimation(at: .current) }
        }
        selectionAnimations[index] = nil
    }
    /// Preserve controls and touch tracking across state publications; only layout changes move them.
    private func reconcile(_ stack: UIStackView, _ views: [UIView]) {
        if stack.arrangedSubviews.count == views.count && zip(stack.arrangedSubviews, views).allSatisfy({ $0 === $1 }) { return }
        for old in stack.arrangedSubviews where !views.contains(where: { $0 === old }) { stack.removeArrangedSubview(old); old.removeFromSuperview() }
        for (index, item) in views.enumerated() {
            if let oldStack = item.superview as? UIStackView, oldStack !== stack { oldStack.removeArrangedSubview(item); item.removeFromSuperview() }
            if index < stack.arrangedSubviews.count && stack.arrangedSubviews[index] === item { continue }
            stack.removeArrangedSubview(item); stack.insertArrangedSubview(item, at: index)
        }
    }
    func apply(_ next: EditorState) {
        guard valid, next.sameSession(state), next.revision >= state.revision else { return }
        if next.tools.group?.id != groupIdentity { groupIdentity = next.tools.group?.id; groupName = next.tools.group?.name ?? ""; groupDescription = "" }
        if next.tools.insertion == nil { query = ""; search.text = "" }
        let oldControls = controlsSignature(state), newControls = controlsSignature(next)
        state = next
        if isViewLoaded { if oldControls != newControls { rebuild() } else { view.setNeedsLayout() } }
    }
    func invalidate() {
        saveNoticeDismissal?.cancel(); saveNoticeDismissal = nil; pendingSave = false
        valid = false; send = nil; geometryChanged = nil; pending = nil; pendingMode = nil; queuedMode = nil; pendingQuiet = false
        for (index, marker) in [selection, secondarySelection].enumerated() { stopSelectionAnimation(index); marker.isHidden = true }
        presentedViewController?.dismiss(animated: false)
    }
    func complete(_ id: String, _ result: EditorResult) {
        guard valid, id == pending else { return }
        let saved = pendingSave; pendingSave = false
        lastResultStatus = result.status; lastResultError = result.error
        let nextMode = queuedMode; queuedMode = nil
        apply(result.state); pending = nil; pendingMode = nil; pendingQuiet = false
        message = result.error ?? (["stale", "blocked", "invalid"].contains(result.status) ? "The diagram changed before that action finished. Please try again." : nil)
        if saved {
            showSaveStatus(result.status == "applied" ? (state.editor.document?.dirty == true ? "Saved; newer edits remain unsaved" : "Saved") : nil, dismiss: result.status == "applied")
        }
        rebuild()
        if ["applied", "unchanged"].contains(result.status), let nextMode, nextMode != state.editor.mode, enabled, state.editor.canSetMode {
            editor(["kind": "setMode", "mode": nextMode])
        }
    }
    var acceptsCommand: Bool { valid && pending == nil }
    private var enabled: Bool { valid && pending == nil && state.editor.enabled && !state.exporting.busy }
    /// Whether controls are drawn as available: also while a quiet command is in flight.
    /// `perform` still serializes commands, so a tap meanwhile does nothing.
    private var ready: Bool { enabled || valid && pendingQuiet && state.editor.enabled && !state.exporting.busy }
    private func envelope(_ action: [String: Any]) -> [String: Any]? {
        guard let document = state.editor.document else { return nil }
        return ["surfaceId": state.surfaceId, "revision": state.revision, "document": document.wire, "action": action]
    }
    func perform(_ action: [String: Any], captured: [String: Any]? = nil) {
        guard valid, pending == nil, let command = captured ?? envelope(action) else { return }
        message = nil
        let action = command["action"] as? [String: Any], intent = action?["intent"] as? [String: Any], operation = intent?["command"] as? [String: Any]
        pendingMode = action?["kind"] as? String == "editor" && operation?["kind"] as? String == "setMode" ? operation?["mode"] as? String : nil
        pendingSave = action?["kind"] as? String == "editor" && ["save", "saveAs"].contains(operation?["kind"] as? String ?? "")
        pendingQuiet = pendingMode != nil || ["zoom", "homeView", "fitView", "loadView"].contains(action?["kind"] as? String ?? "")
        if pendingSave { showSaveStatus("Saving…") }
        pending = send?(command)
        if pending == nil { pendingMode = nil; pendingQuiet = false; pendingSave = false; showSaveStatus(nil); message = "This action could not be sent. Please try again."; rebuild() }
        // A quiet command changes nothing the controls show until it completes
        else if !pendingQuiet { rebuild() }
    }
    private func editor(_ command: [String: Any]) {
        if pendingMode != nil, pending != nil, command["kind"] as? String == "setMode" {
            queuedMode = command["mode"] as? String; return
        }
        perform(["kind": "editor", "intent": ["document": state.editor.document?.wire as Any? ?? NSNull(), "stateRevision": state.editor.stateRevision, "command": command]])
    }
    private func action(_ title: String, symbol: String? = nil, enabled: Bool = true, destructive: Bool = false, handler: @escaping () -> Void) -> UIAction {
        UIAction(title: title, image: toolbarImage(title) ?? symbol.flatMap(UIImage.init(systemName:)), attributes: enabled ? (destructive ? [.destructive] : []) : [.disabled]) { _ in handler() }
    }
    private func bar(_ title: String, _ symbol: String, enabled: Bool = true, handler: @escaping () -> Void) -> UIBarButtonItem {
        let item = UIBarButtonItem(primaryAction: action(title, symbol: symbol, enabled: enabled, handler: handler))
        item.title = nil; item.accessibilityLabel = title; item.isEnabled = enabled; return item
    }
    private func add(_ title: String, _ subtitle: String? = nil, symbol: String? = nil, enabled: Bool? = nil, _ handler: @escaping () -> Void = {}) {
        rows.append((title, subtitle, symbol, enabled ?? self.enabled, handler))
    }
    private func controlsSignature(_ value: EditorState) -> String {
        // Geometry/camera publications move controls without rebuilding input views.
        "\(value.revision):\(value.editor.canvas.zoom.map { Int(($0 * 100).rounded()) } ?? 100):\(value.tools.group?.preview?.hashValue ?? 0)"
    }
    private func toolbarImage(_ title: String) -> UIImage? {
        guard ["Home", "Home view", "Pan", "Edit Mode", "Edit Connections", "Edit Processes", "Save", "Save changes", "Save As…"].contains(title) else { return nil }
        return UIGraphicsImageRenderer(size: CGSize(width: 24, height: 24)).image { _ in
            UIColor.label.setStroke(); UIColor.label.setFill()
            let path = UIBezierPath(); path.lineWidth = 1.8; path.lineJoinStyle = .round; path.lineCapStyle = .round
            // Two houses: Home, which leaves the diagram, is the one every app draws, its door the
            // notation's coupling ring; the plain house with a door returns the camera to its start.
            if title == "Home" {
                path.move(to: CGPoint(x: 3.5, y: 11)); path.addLine(to: CGPoint(x: 12, y: 3.5)); path.addLine(to: CGPoint(x: 20.5, y: 11))
                path.move(to: CGPoint(x: 5.5, y: 9.3)); path.addLine(to: CGPoint(x: 5.5, y: 19)); path.addQuadCurve(to: CGPoint(x: 7, y: 20.5), controlPoint: CGPoint(x: 5.5, y: 20.5))
                path.addLine(to: CGPoint(x: 17, y: 20.5)); path.addQuadCurve(to: CGPoint(x: 18.5, y: 19), controlPoint: CGPoint(x: 18.5, y: 20.5)); path.addLine(to: CGPoint(x: 18.5, y: 9.3))
                path.append(UIBezierPath(ovalIn: CGRect(x: 9.4, y: 11.8, width: 5.2, height: 5.2)))
            }
            else if title == "Home view" {
                path.move(to: CGPoint(x: 4, y: 11)); path.addLine(to: CGPoint(x: 12, y: 4)); path.addLine(to: CGPoint(x: 20, y: 11))
                path.move(to: CGPoint(x: 6, y: 9.25)); path.addLine(to: CGPoint(x: 6, y: 20)); path.addLine(to: CGPoint(x: 18, y: 20)); path.addLine(to: CGPoint(x: 18, y: 9.25))
                path.move(to: CGPoint(x: 10, y: 20)); path.addLine(to: CGPoint(x: 10, y: 15)); path.addLine(to: CGPoint(x: 14, y: 15)); path.addLine(to: CGPoint(x: 14, y: 20))
            }
            else if title.hasPrefix("Save") {
                // Match the familiar floppy-disk Save pictogram used by the React toolbar.
                path.move(to: CGPoint(x: 5, y: 3)); path.addLine(to: CGPoint(x: 17, y: 3)); path.addLine(to: CGPoint(x: 21, y: 7)); path.addLine(to: CGPoint(x: 21, y: 19))
                path.addQuadCurve(to: CGPoint(x: 19, y: 21), controlPoint: CGPoint(x: 21, y: 21)); path.addLine(to: CGPoint(x: 5, y: 21))
                path.addQuadCurve(to: CGPoint(x: 3, y: 19), controlPoint: CGPoint(x: 3, y: 21)); path.addLine(to: CGPoint(x: 3, y: 5))
                path.addQuadCurve(to: CGPoint(x: 5, y: 3), controlPoint: CGPoint(x: 3, y: 3)); path.close()
                path.move(to: CGPoint(x: 7, y: 3)); path.addLine(to: CGPoint(x: 7, y: 9)); path.addLine(to: CGPoint(x: 16, y: 9)); path.addLine(to: CGPoint(x: 16, y: 3))
                path.move(to: CGPoint(x: 7, y: 21)); path.addLine(to: CGPoint(x: 7, y: 14)); path.addLine(to: CGPoint(x: 17, y: 14)); path.addLine(to: CGPoint(x: 17, y: 21))
            }
            else if title == "Pan" {
                // Match the slim, filled cursor in the React toolbar.
                path.lineWidth = 1.05
                path.move(to: CGPoint(x: 5.8, y: 2.1))
                path.addLine(to: CGPoint(x: 6.1, y: 18.65))
                path.addLine(to: CGPoint(x: 10.1, y: 14.55))
                path.addLine(to: CGPoint(x: 13.4, y: 21.8))
                path.addLine(to: CGPoint(x: 16.25, y: 20.45))
                path.addLine(to: CGPoint(x: 12.9, y: 13.35))
                path.addLine(to: CGPoint(x: 18.8, y: 13.1))
                path.close()
                path.fill()
            }
            else if title == "Edit Mode" {
                path.lineWidth = 1.75
                path.move(to: CGPoint(x: 3, y: 21))
                path.addLine(to: CGPoint(x: 4.2, y: 15.5))
                path.addLine(to: CGPoint(x: 16.5, y: 3.2))
                path.addQuadCurve(to: CGPoint(x: 18.85, y: 3.2), controlPoint: CGPoint(x: 17.675, y: 2.025))
                path.addLine(to: CGPoint(x: 20.8, y: 5.15))
                path.addQuadCurve(to: CGPoint(x: 20.8, y: 7.5), controlPoint: CGPoint(x: 21.975, y: 6.325))
                path.addLine(to: CGPoint(x: 8.5, y: 19.8))
                path.close()
                path.move(to: CGPoint(x: 14, y: 5.7))
                path.addLine(to: CGPoint(x: 18.3, y: 10))
            }
            else { path.move(to: CGPoint(x: 4, y: 8)); path.addLine(to: CGPoint(x: 14, y: 8)); path.addLine(to: CGPoint(x: 14, y: 20)); if title == "Edit Connections" { UIBezierPath(ovalIn: CGRect(x: 11.5, y: 5.5, width: 5, height: 5)).fill() } else { path.move(to: CGPoint(x: 11, y: 17)); path.addLine(to: CGPoint(x: 14, y: 20)); path.addLine(to: CGPoint(x: 17, y: 17)) } }
            path.stroke()
        }.withRenderingMode(.alwaysTemplate)
    }
    private func button(_ key: String?) -> (UIButton, Bool) {
        if let key, let existing = paletteButtons[key] { return (existing, false) }
        let b = UIButton(type: .system)
        if let key { paletteButtons[key] = b }
        return (b, true)
    }
    private func bind(_ button: UIButton, _ run: @escaping () -> Void) {
        let id = UIAction.Identifier("editor.control")
        button.removeAction(identifiedBy: id, for: .touchUpInside)
        button.addAction(UIAction(identifier: id) { _ in run() }, for: .touchUpInside)
    }
    private func icon(_ title: String, _ symbol: String, key: String? = nil, enabled: Bool = true, selected: Bool = false, movingSelection: Bool = false, run: @escaping () -> Void) -> UIButton {
        let (b, created) = button(key)
        let lensed = selected && !movingSelection
        var config: UIButton.Configuration = .plain()
        if lensed, #available(iOS 26.0, *) { config = .clearGlass() }
        config.image = toolbarImage(title) ?? UIImage(systemName: symbol); config.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 18, weight: .regular)
        // The current tool stands on the accent lens, so its glyph takes the accent's foreground
        config.baseForegroundColor = selected ? (movingSelection ? EditorAppearance.onAccent : .tintColor) : .label
        if #unavailable(iOS 26.0) { config.background.backgroundColor = lensed ? EditorAppearance.selection : .clear }
        config.cornerStyle = .capsule; config.background.cornerRadius = 22
        b.configuration = config; b.accessibilityLabel = title; b.accessibilityIdentifier = "native-editor-" + title; b.isEnabled = enabled
        if selected { b.accessibilityTraits.insert(.selected) } else { b.accessibilityTraits.remove(.selected) }
        if created { b.widthAnchor.constraint(equalToConstant: 44).isActive = true; b.heightAnchor.constraint(equalToConstant: 44).isActive = true }
        bind(b, run); return b
    }
    private func chip(_ title: String, key: String? = nil, enabled: Bool = true, prominent: Bool = false, plain: Bool = false, run: @escaping () -> Void) -> UIButton {
        let (b, created) = button(key)
        var c = prominent ? EditorAppearance.primaryButton() : plain ? UIButton.Configuration.plain() : EditorAppearance.secondaryButton(); c.title = title; c.cornerStyle = .capsule
        if !prominent { c.baseForegroundColor = .label }; c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { incoming in
            var result = incoming; result.font = UIFont.preferredFont(forTextStyle: .subheadline)
            return result
        }; c.titleLineBreakMode = .byTruncatingTail; c.contentInsets = NSDirectionalEdgeInsets(top: 6, leading: 8, bottom: 6, trailing: 8); b.configuration = c; b.isEnabled = enabled
        b.tintColor = prominent ? EditorAppearance.accentFill : nil; b.accessibilityLabel = title; b.accessibilityIdentifier = "native-editor-action-" + title
        if created {
            b.widthAnchor.constraint(lessThanOrEqualToConstant: 180).isActive = true; b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
            if key == "zoom.percent" { b.widthAnchor.constraint(equalToConstant: 64).isActive = true }
        }
        bind(b, run); return b
    }
    /// What leaves the strip for More when it is too short for every item, least important
    /// first and from the bottom of a group: Undo and Redo, as a pair (one without the other
    /// reads as missing), then Save, then the tools from the last, and Home, the way out, last
    /// of all. The current tool never leaves, so it is always shown, nor Problems while it has a
    /// badge. More itself always stays.
    static func overflow(top: inout [String], bottom: inout [String], height: CGFloat, mode: String, problemsBadged: Bool) -> [String] {
        func fits() -> Bool { groupHeight(top.count + 1) + (bottom.isEmpty ? 0 : groupGap + groupHeight(bottom.count)) <= height + 1 }
        var overflow: [String] = []
        let units = [["undo", "redo"], ["save"]] + bottom.reversed().map { [$0] } + [["home"]]
        for unit in units where !fits() {
            if unit.contains(mode) || (unit == ["problems"] && problemsBadged) { continue }
            guard unit.contains(where: { top.contains($0) || bottom.contains($0) }) else { continue }
            top.removeAll { unit.contains($0) }; bottom.removeAll { unit.contains($0) }; overflow.append(contentsOf: unit)
        }
        return overflow
    }
    private func rebuild() {
        guard isViewLoaded else { return }
        // A brief mode acknowledgement must not dim and relight the entire palette.
        // perform still serializes commands; only subsequent mode taps are coalesced.
        let e = state.editor, ready = self.ready
        clear(contextStack)
        var topButtons: [UIView] = [], bottomButtons: [UIView] = [], zoomButtons: [UIView] = []
        let definitions: [(String, String, String)] = [("pan", "Pan", "cursorarrow"), ("select", "Edit Mode", "pencil"), ("connections", "Edit Connections", "point.3.connected.trianglepath.dotted"), ("processes", "Edit Processes", "arrow.triangle.branch"), ("export", "Export", "square.and.arrow.up")]
        func tool(_ id: String) -> UIButton {
            if let d = definitions.first(where: { $0.0 == id }) { return icon(d.1, d.2, key: "tool." + id, enabled: ready && e.canSetMode, selected: e.mode == id, movingSelection: true) { [weak self] in self?.editor(["kind": "setMode", "mode": id]) } }
            switch id {
            case "home": return icon("Home", "house", key: "tool.home", enabled: ready && e.canNavigate) { [weak self] in self?.editor(["kind": "navigate", "to": "home"]) }
            case "types": return icon("Element Types", "square.grid.2x2", key: "tool.types", enabled: ready && e.canNavigate) { [weak self] in self?.editor(["kind": "navigate", "to": "types"]) }
            case "settings": return icon("Settings", "gearshape", key: "tool.settings", enabled: ready && e.canNavigate) { [weak self] in self?.editor(["kind": "navigate", "to": "settings"]) }
            case "undo", "redo": return icon(id.capitalized, id == "undo" ? "arrow.uturn.backward" : "arrow.uturn.forward", key: "tool." + id, enabled: ready && (id == "undo" ? e.canUndo : e.canRedo)) { [weak self] in self?.editor(["kind": id]) }
            case "save":
                let b = icon(e.document?.dirty == true ? "Save changes" : "Save", "save", key: "tool.save", enabled: ready && e.canSave) { [weak self] in self?.editor(["kind": "save"]) }
                let dot = b.viewWithTag(7101) ?? UIView(frame: CGRect(x: 33, y: 3, width: 7, height: 7))
                if dot.superview == nil { dot.tag = 7101; dot.backgroundColor = EditorAppearance.accent; dot.layer.cornerRadius = 3.5; dot.isUserInteractionEnabled = false; b.addSubview(dot) }
                dot.isHidden = e.document?.dirty != true
                b.menu = UIMenu(children: [action("Save As…", enabled: ready && e.canSaveAs) { [weak self] in self?.editor(["kind": "saveAs"]) }]); return b
            case "problems":
                let count = state.problems.filter { $0.severity != "note" }.count
                let b = icon("Problems (\(count))", "exclamationmark.triangle", key: "tool.problems", enabled: ready && e.problems.canToggle, selected: e.problems.open) { [weak self] in self?.editor(["kind": "toggleProblems"]) }
                let badge = (b.viewWithTag(7102) as? UILabel) ?? UILabel(frame: CGRect(x: 27, y: 0, width: 20, height: 18)); badge.isHidden = count == 0; badge.tag = 7102; badge.text = count > 99 ? "99+" : String(count); badge.font = .systemFont(ofSize: 10, weight: .semibold); badge.textAlignment = .center; badge.textColor = .white; badge.backgroundColor = state.problems.contains { $0.severity == "error" } ? .systemRed : .systemOrange; badge.layer.cornerRadius = 9; badge.clipsToBounds = true; if badge.superview == nil { b.addSubview(badge) }; return b
            default: return icon("More", "ellipsis", key: "tool.more") {}
            }
        }
        if splitPalette {
            var top = ["home", "undo", "redo", "save"], bottom = ["pan", "select", "connections", "processes", "problems"]
            // Beside the strip, Problems has its own round button
            if problemsButtonFrame != nil { bottom.removeAll { $0 == "problems" } }
            let overflow = Self.overflow(top: &top, bottom: &bottom, height: railBounds.height, mode: e.mode, problemsBadged: state.problems.contains { $0.severity != "note" })
            for id in top { topButtons.append(tool(id)) }
            let more = icon("More", "ellipsis", key: "tool.more", enabled: ready, selected: e.mode == "export" || overflow.contains(e.mode), movingSelection: true) {}
            // A menu grows out of the glass behind its button. Out of the bar's clear glass it is
            // dimmed grey with white text; out of the button's own regular glass it reads as the
            // system's menus do
            if #available(iOS 26.0, *), let look = more.configuration {
                // Its glass covers the sliding lens, so a mode inside More (Export) makes More itself the
                // prominent item, as the lens marks a tool. The glass style draws symbols in its own
                // colour, so the colour goes into the image
                let current = e.mode == "export" || overflow.contains(e.mode)
                var glass = current ? UIButton.Configuration.prominentGlass() : UIButton.Configuration.glass(); glass.image = look.image; glass.preferredSymbolConfigurationForImage = look.preferredSymbolConfigurationForImage
                let dots = current ? EditorAppearance.onAccent : UIColor.label
                glass.image = look.image?.withTintColor(dots, renderingMode: .alwaysOriginal); glass.baseForegroundColor = dots
                if current { glass.baseBackgroundColor = EditorAppearance.accentFill }
                glass.cornerStyle = .capsule; more.configuration = glass; more.tintColor = current ? EditorAppearance.accentFill : nil
            }
            var menu: [UIAction] = [action("Element Types", symbol: "square.grid.2x2", enabled: ready) { [weak self] in self?.editor(["kind": "navigate", "to": "types"]) }, action("Export", symbol: "square.and.arrow.up", enabled: ready) { [weak self] in self?.editor(["kind": "setMode", "mode": "export"]) }, action("Settings", symbol: "gearshape", enabled: ready) { [weak self] in self?.editor(["kind": "navigate", "to": "settings"]) }, action("Save As…", enabled: ready && e.canSaveAs) { [weak self] in self?.editor(["kind": "saveAs"]) }]
            for id in overflow {
                if let d = definitions.first(where: { $0.0 == id }) { menu.append(action(d.1, symbol: d.2, enabled: ready) { [weak self] in self?.editor(["kind": "setMode", "mode": id]) }) }
                else if id == "home" { menu.append(action("Home", symbol: "house", enabled: ready && e.canNavigate) { [weak self] in self?.editor(["kind": "navigate", "to": "home"]) }) }
                else if id == "problems" { menu.append(action("Problems", symbol: "exclamationmark.triangle", enabled: ready && e.problems.canToggle) { [weak self] in self?.editor(["kind": "toggleProblems"]) }) }
                else { menu.append(action(id.capitalized, symbol: ["undo": "arrow.uturn.backward", "redo": "arrow.uturn.forward"][id], enabled: ready && (id == "undo" ? e.canUndo : id == "redo" ? e.canRedo : e.canSave)) { [weak self] in self?.editor(["kind": id]) }) }
            }
            more.menu = UIMenu(children: menu); more.showsMenuAsPrimaryAction = true; topButtons.append(more)
            for id in bottom { bottomButtons.append(tool(id)) }
        } else {
            for id in ["home", "types", "pan", "select", "connections", "processes", "undo", "redo", "save", "export", "problems", "settings"] { topButtons.append(tool(id)) }
        }
        let zoom = e.canvas.zoom ?? 1
        zoomButtons.append(icon("Zoom out", "minus.magnifyingglass", key: "zoom.out", enabled: ready) { [weak self] in self?.perform(["kind": "zoom", "value": max(0.3, zoom / 1.2)]) })
        let percent = chip("\(Int((zoom * 100).rounded()))%", key: "zoom.percent", enabled: ready, plain: true) { [weak self] in self?.numberPrompt("Zoom percentage", value: zoom * 100, min: 30, max: 500) { [weak self] value in self?.envelope(["kind": "zoom", "value": value / 100]) } }
        zoomButtons.append(percent)
        zoomButtons.append(icon("Zoom in", "plus.magnifyingglass", key: "zoom.in", enabled: ready) { [weak self] in self?.perform(["kind": "zoom", "value": min(5, zoom * 1.2)]) })
        zoomButtons.append(icon("Home view", "house", key: "zoom.home", enabled: ready) { [weak self] in self?.perform(["kind": "homeView"]) })
        zoomButtons.append(icon("Fit to screen", "arrow.up.left.and.arrow.down.right", key: "zoom.fit", enabled: ready) { [weak self] in self?.perform(["kind": "fitView"]) })
        zoomButtons.append(icon("Views", "rectangle.on.rectangle", key: "zoom.views", enabled: ready && e.views.canToggle, selected: e.views.open) { [weak self] in self?.editor(["kind": "toggleViews"]) })
        reconcile(paletteStack, topButtons); reconcile(secondaryStack, bottomButtons); reconcile(zoomStack, zoomButtons)
        var round: UIButton.Configuration
        if #available(iOS 26.0, *) { round = .clearGlass() } else { round = .gray() }
        // The desktop's Views glyph; the zoom percentage lives in the panel's zoom row. The glass
        // style draws symbols in its own colour, so the open state's teal goes into the image
        let viewsTint: UIColor = e.views.open ? EditorAppearance.accent : .label
        round.cornerStyle = .capsule; round.baseForegroundColor = viewsTint; round.contentInsets = .zero
        round.image = UIImage(systemName: "rectangle.on.rectangle", withConfiguration: UIImage.SymbolConfiguration(pointSize: 18, weight: .regular))?.withTintColor(viewsTint, renderingMode: .alwaysOriginal)
        viewButton.configuration = round
        viewButton.isEnabled = ready && e.views.canToggle
        viewButton.accessibilityLabel = "Views and zoom, \(Int((zoom * 100).rounded())) percent"
        if e.views.open { viewButton.accessibilityTraits.insert(.selected) } else { viewButton.accessibilityTraits.remove(.selected) }
        // The round Problems button: the same glass, its count in the badge the toolbar's had
        let problemCount = state.problems.filter { $0.severity != "note" }.count
        var problems: UIButton.Configuration
        if #available(iOS 26.0, *) { problems = .clearGlass() } else { problems = .gray() }
        let problemsTint: UIColor = e.problems.open ? EditorAppearance.accent : .label
        problems.cornerStyle = .capsule; problems.contentInsets = .zero; problems.baseForegroundColor = problemsTint
        problems.image = UIImage(systemName: "exclamationmark.triangle", withConfiguration: UIImage.SymbolConfiguration(pointSize: 18, weight: .regular))?.withTintColor(problemsTint, renderingMode: .alwaysOriginal)
        problemsButton.configuration = problems; problemsButton.isEnabled = ready && e.problems.canToggle
        problemsButton.accessibilityLabel = "Problems (\(problemCount))"
        if e.problems.open { problemsButton.accessibilityTraits.insert(.selected) } else { problemsButton.accessibilityTraits.remove(.selected) }
        let roundBadge = (problemsButton.viewWithTag(7103) as? UILabel) ?? UILabel(frame: CGRect(x: 34, y: 2, width: 20, height: 18))
        roundBadge.tag = 7103; roundBadge.isHidden = problemCount == 0; roundBadge.text = problemCount > 99 ? "99+" : String(problemCount)
        roundBadge.font = .systemFont(ofSize: 10, weight: .semibold); roundBadge.textAlignment = .center; roundBadge.textColor = .white
        roundBadge.backgroundColor = state.problems.contains { $0.severity == "error" } ? .systemRed : .systemOrange; roundBadge.layer.cornerRadius = 9; roundBadge.clipsToBounds = true
        roundBadge.isUserInteractionEnabled = false; roundBadge.accessibilityIdentifier = "native-editor-problems-badge"
        if roundBadge.superview == nil { problemsButton.addSubview(roundBadge) }
        rebuildContext()
        if e.mode == "export" { rebuildExport() }
        rows = []
        if let error = message ?? e.error ?? (e.mode == "export" ? nil : state.exporting.error), e.mode != "export" { add(error, symbol: "exclamationmark.triangle", enabled: false) }
        if state.tools.insertion == nil { table.tableHeaderView = nil }
        panelKind = ""
        if state.tools.insertion != nil { panelKind = "insertion"; insertionRows() }
        else if let deletion = state.tools.deletion { panelKind = "deletion"; askDeletion(deletion) }
        else if state.tools.group != nil { panelKind = "group"; groupRows() }
        else if e.mode == "export" { /* Compact export controls have their own floating panel. */ }
        else if e.problems.open { panelKind = "problems"; rebuildProblems() }
        else if e.views.open { panelKind = "views"; rebuildViews() }
        // Withdrawn elsewhere (Escape, a newer document): the question goes too, once it has finished arriving
        if state.tools.deletion == nil, let asked = deletionAlert {
            deletionAlert = nil
            if let arriving = asked.transitionCoordinator { arriving.animate(alongsideTransition: nil) { [weak asked] _ in asked?.dismiss(animated: true) } }
            else if asked.presentingViewController != nil { asked.dismiss(animated: true) }
        }
        table.reloadData(); view.setNeedsLayout()
    }
    /// The alert asking what deleting a container with contents means, while one is shown
    private var deletionAlert: UIAlertController?
    /// Deleting a group or partition that still holds elements asks first, as a system alert
    /// worded as the app's other alerts are: a question naming it, what is at stake, then the
    /// safe choice (preferred, so Return answers it), the destructive one, and Cancel.
    static func deletionWording(_ deletion: EditorDeletion) -> (title: String, message: String) {
        let name = deletion.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let title = name.isEmpty ? "Delete this group?" : "Delete “\(name)”?"
        let message = deletion.count == 1 ? "It holds 1 element. Ungroup keeps it in the diagram; Delete All deletes it too."
            : "It holds \(deletion.count) elements. Ungroup keeps them in the diagram; Delete All deletes them too."
        return (title, message)
    }
    private func askDeletion(_ deletion: EditorDeletion) {
        if let asked = deletionAlert, asked.presentingViewController != nil { return }
        guard presentedViewController == nil, view.window != nil else { return }
        let wording = Self.deletionWording(deletion)
        let alert = UIAlertController(title: wording.title, message: wording.message, preferredStyle: .alert)
        let answer = { [weak self] (keep: Bool?) in
            guard let self else { return }; self.deletionAlert = nil
            guard let keep else { self.perform(["kind": "cancelTool"]); return }
            self.perform(["kind": "confirmDelete", "id": deletion.id, "keepContents": keep])
        }
        let ungroup = UIAlertAction(title: "Ungroup", style: .default) { _ in answer(true) }
        alert.addAction(ungroup)
        alert.addAction(UIAlertAction(title: "Delete All", style: .destructive) { _ in answer(false) })
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in answer(nil) })
        alert.preferredAction = ungroup
        alert.view.accessibilityIdentifier = "native-editor-deletion"
        deletionAlert = alert; present(alert, animated: true)
    }
    static let contextSpacing: CGFloat = 6
    /// The room a context bar's row has: the bar's lane less its own 10 pt inset on each side.
    /// On a phone turned on its side a second row of bars would cost a third of the canvas's
    /// height, so there the row keeps to the room beside the zoom bar, on the same foot line.
    private var contextRowWidth: CGFloat {
        let lane = max(0, (usesSystemStrip ? safeBounds.width : safeBounds.width - 64) - 20)
        guard !usesSystemStrip, !rightPalette, splitPalette, safeBounds.height < 660, state.editor.mode != "export" else { return lane }
        let beside = safeBounds.maxX - (safeBounds.minX + 62 + fit(zoomStack).width + 12 + 8) - 20
        return beside >= 240 ? min(lane, beside) : lane
    }
    /// One action of a context bar. `on` makes it a toggle.
    struct ContextAction { let title: String; var style: Style = .plain; var enabled = true; var on: Bool? = nil; let run: () -> Void
        enum Style { case plain, primary, destructive } }
    /// Fills the context bar's single row: `lead` (what the bar is about; a label in it gives way
    /// first, truncating), then the actions in order. While the row is too wide, actions leave
    /// for an ellipsis menu at its end in `dropOrder`; `menu` adds entries that always live there.
    private func fillContext(lead: [UIView], actions: [ContextAction], dropOrder: [String], menu extra: [UIMenuElement] = []) {
        // A label is counted at up to 140 pt, so a name keeps most of its length before the
        // actions are kept; past that it truncates
        func width(_ v: UIView) -> CGFloat { v is UILabel ? min(v.intrinsicContentSize.width, 140) : v.systemLayoutSizeFitting(UIView.layoutFittingCompressedSize).width }
        let buttons = actions.map { a -> UIButton in
            let b = chip(a.title, enabled: a.enabled, prominent: a.style == .primary) { a.run() }
            if a.style == .destructive { b.configuration?.baseForegroundColor = .systemRed }
            if let on = a.on {
                b.configuration?.image = UIImage(systemName: on ? "checkmark.circle.fill" : "circle"); b.configuration?.imagePadding = 4
                b.configuration?.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 13, weight: .regular)
                b.accessibilityValue = on ? "On" : "Off"
                if on { b.accessibilityTraits.insert(.selected) } else { b.accessibilityTraits.remove(.selected) }
            }
            b.setContentCompressionResistancePriority(.required, for: .horizontal); return b
        }
        var shown = Array(actions.indices), moved: [Int] = []
        let leadWidth = lead.map(width).reduce(0, +)
        func total() -> CGFloat {
            let items = shown.map { width(buttons[$0]) }.reduce(0, +) + (moved.isEmpty && extra.isEmpty ? 0 : 44)
            let count = lead.count + shown.count + (moved.isEmpty && extra.isEmpty ? 0 : 1)
            return leadWidth + items + CGFloat(max(0, count - 1)) * Self.contextSpacing
        }
        for title in dropOrder where total() > contextRowWidth {
            guard let index = actions.firstIndex(where: { $0.title == title }), shown.contains(index) else { continue }
            shown.removeAll { $0 == index }; moved.append(index)
        }
        moved.sort()
        for view in lead { contextStack.addArrangedSubview(view) }
        for index in shown { contextStack.addArrangedSubview(buttons[index]) }
        let entries: [UIMenuElement] = moved.map { index in
            let a = actions[index]
            let item = UIAction(title: a.title, attributes: a.enabled ? (a.style == .destructive ? [.destructive] : []) : [.disabled]) { _ in a.run() }
            if let on = a.on { item.state = on ? .on : .off }
            return item
        } + extra
        if !entries.isEmpty {
            let more = UIButton(type: .system); var c = EditorAppearance.secondaryButton(); c.image = UIImage(systemName: "ellipsis"); c.cornerStyle = .capsule; c.baseForegroundColor = .label
            more.configuration = c; more.menu = UIMenu(children: entries); more.showsMenuAsPrimaryAction = true; more.isEnabled = enabled
            more.accessibilityLabel = "More actions"; more.accessibilityIdentifier = "native-editor-action-more"
            more.widthAnchor.constraint(equalToConstant: 44).isActive = true; more.heightAnchor.constraint(equalToConstant: 44).isActive = true
            contextStack.addArrangedSubview(more)
        }
    }
    /// What a context bar is about, in one line that truncates rather than wraps.
    private func contextLabel(_ text: String, spoken: String? = nil) -> UILabel {
        let label = UILabel(); label.text = text; label.numberOfLines = 1; label.lineBreakMode = .byTruncatingTail
        label.font = .preferredFont(forTextStyle: .subheadline); label.adjustsFontForContentSizeCategory = true; label.textColor = .label
        label.accessibilityLabel = spoken ?? text; label.accessibilityIdentifier = "native-editor-context-label"
        label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal); label.setContentHuggingPriority(.required, for: .horizontal)
        return label
    }
    private func rebuildContext() {
        let e = state.editor
        guard state.tools.insertion == nil, state.tools.deletion == nil, state.tools.group == nil, !e.modal else { return }
        if e.mode == "select" {
            guard let first = e.selection.first else { return }
            let several = e.selection.count > 1
            let clear = EditorRoomyButton(type: .system); clear.configuration = EditorAppearance.closeConfiguration(); clear.isEnabled = enabled
            clear.accessibilityLabel = "Clear selection"; clear.accessibilityIdentifier = "native-editor-action-Clear"
            clear.widthAnchor.constraint(equalToConstant: 30).isActive = true; clear.heightAnchor.constraint(equalToConstant: 30).isActive = true
            clear.addAction(UIAction { [weak self] _ in self?.editor(["kind": "clearSelection"]) }, for: .touchUpInside)
            let label = contextLabel(several ? "\(e.selection.count) selected" : first.name, spoken: several ? "\(e.selection.count) selected: " + e.selection.map(\.name).joined(separator: ", ") : nil)
            // The primary action first, prominent: Edit for one element, Group for several. Delete
            // names the first element and removes the whole selection.
            let group = ContextAction(title: "Group", style: several ? .primary : .plain, enabled: enabled && e.canWrapGroup) { [weak self] in self?.editor(["kind": "wrap", "type": "group"]) }
            var actions: [ContextAction] = several ? [group] : [ContextAction(title: "Edit", style: .primary, enabled: enabled) { [weak self] in self?.perform(["kind": "element", "id": first.id, "action": "edit"]) }, group]
            actions.append(ContextAction(title: "Partition", enabled: enabled && e.canWrapPartition) { [weak self] in self?.editor(["kind": "wrap", "type": "partition"]) })
            if e.canSaveGroup { actions.append(ContextAction(title: "Save Group", enabled: enabled) { [weak self] in self?.editor(["kind": "requestSaveGroup"]) }) }
            actions.append(ContextAction(title: "Delete", style: .destructive, enabled: enabled) { [weak self] in self?.perform(["kind": "element", "id": first.id, "action": "delete"]) })
            fillContext(lead: [clear, label], actions: actions, dropOrder: ["Save Group", "Partition", several ? "" : "Group", "Delete"])
        } else if e.mode == "processes" {
            let draft = e.processDraft
            guard !draft.steps.isEmpty else { return }
            let count = draft.steps.count
            let label = contextLabel(count == 1 ? "1 step" : "\(count) steps", spoken: "Process: " + draft.steps.map(\.name).joined(separator: ", then "))
            // Each step can still be taken out, from the menu, as its chip's × did
            let remove = UIMenu(title: "Remove Step", image: UIImage(systemName: "minus.circle"), children: draft.steps.map { step in
                UIAction(title: "\(step.occurrence + 1). \(step.name)", attributes: enabled ? [] : [.disabled]) { [weak self] _ in self?.editor(["kind": "removeProcessStep", "occurrence": step.occurrence]) }
            })
            fillContext(lead: [label], actions: [
                ContextAction(title: "Arrows", enabled: enabled, on: draft.arrowheads) { [weak self] in self?.editor(["kind": "setProcessArrowheads", "value": !draft.arrowheads]) },
                ContextAction(title: "Add process", style: .primary, enabled: enabled && draft.canCommit) { [weak self] in self?.editor(["kind": "commitProcess"]) },
                ContextAction(title: "Cancel", enabled: enabled) { [weak self] in self?.editor(["kind": "cancelProcess"]) },
            ], dropOrder: ["Arrows", "Cancel"], menu: [remove])
        }
    }
    private func layoutCanvasControls() {
        let anchors = state.canvas.anchors, current = Set(anchors.map(\.id))
        for id in Array(anchorButtons.keys) where !current.contains(id) { anchorButtons.removeValue(forKey: id)?.removeFromSuperview() }
        var placed: [CGRect] = []
        for anchor in anchors {
            let button: UIButton
            if let existing = anchorButtons[anchor.id] { button = existing }
            else {
                button = UIButton(type: .system); button.accessibilityIdentifier = "native-canvas-" + anchor.id
                let id = anchor.id
                button.addAction(UIAction { [weak self] _ in self?.perform(["kind": "canvasAction", "id": id]) }, for: .touchUpInside)
                view.insertSubview(button, belowSubview: palette); anchorButtons[id] = button
            }
            var config: UIButton.Configuration
            if #available(iOS 26.0, *) { config = .glass() } else { config = .gray() }
            button.role = anchor.kind == "delete" ? .destructive : .normal
            config.cornerStyle = .capsule; config.baseForegroundColor = anchor.kind == "delete" ? .systemRed : .tintColor
            config.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 16, weight: .medium)
            let foreground: UIColor = enabled ? (anchor.kind == "delete" ? .systemRed : .label) : .tertiaryLabel
            config.imageColorTransformer = UIConfigurationColorTransformer { _ in foreground }
            config.image = UIImage(systemName: ["insert": "plus", "delete": "xmark", "saveGroup": "bookmark", "collapse": anchor.label.hasPrefix("Expand") ? "chevron.right" : "chevron.left"][anchor.kind]!)
            config.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 8); button.configuration = config; button.accessibilityLabel = anchor.label
            let center = point(anchor.x, anchor.y)
            var frame = CGRect(x: center.x - 18, y: center.y - 18, width: 36, height: 36)
            if anchor.kind == "saveGroup" { while placed.contains(where: { $0.insetBy(dx: -3, dy: -3).intersects(frame) }) { frame.origin.x -= 8 } }
            button.frame = frame; placed.append(frame); button.isEnabled = enabled
            button.isHidden = !view.bounds.insetBy(dx: -18, dy: -18).contains(center) || state.editor.modal
        }
        let keys = Set(state.canvas.inspections.map { "\($0.sourceId)\u{0}\($0.targetId)" })
        for key in Array(inspectionCards.keys) where !keys.contains(key) { inspectionCards.removeValue(forKey: key)?.removeFromSuperview() }
        let path = UIBezierPath()
        for geometry in state.canvas.inspections {
            guard let inspection = state.tools.inspections.first(where: { $0.sourceId == geometry.sourceId && $0.targetId == geometry.targetId }) else { continue }
            let key = "\(geometry.sourceId)\u{0}\(geometry.targetId)", card = inspectionCards[key] ?? EditorInspectionCard()
            if card.superview == nil { view.insertSubview(card, belowSubview: palette); inspectionCards[key] = card }
            card.configure(title: inspection.title, lines: inspection.lines, pinned: geometry.pinned)
            card.close = { [weak self] in self?.perform(["kind": "closeInspection", "sourceId": geometry.sourceId, "targetId": geometry.targetId]) }
            card.pin = { [weak self] in self?.perform(["kind": "pinInspection", "sourceId": geometry.sourceId, "targetId": geometry.targetId]) }
            card.moved = { [weak self] delta in
                guard let self else { return }; let frame = self.canvasFrame?() ?? self.view.bounds
                self.perform(["kind": "moveInspection", "sourceId": geometry.sourceId, "targetId": geometry.targetId, "dx": delta.x * self.state.canvas.width / max(1, frame.width), "dy": delta.y * self.state.canvas.height / max(1, frame.height)])
            }
            var cardBounds = safeBounds
            if rightPalette { cardBounds.size.width = max(100, palette.frame.minX - 8 - cardBounds.minX) }
            else { let left = palette.frame.maxX + 8; cardBounds.size.width = max(100, cardBounds.maxX - left); cardBounds.origin.x = left }
            let origin = point(geometry.x, geometry.y), size = card.preferredSize(maxWidth: min(320, cardBounds.width))
            if !card.dragging { card.frame = clamped(CGRect(origin: origin, size: size), to: cardBounds) }
            card.isUserInteractionEnabled = pending == nil
            if geometry.pinned { path.move(to: point(geometry.originX, geometry.originY)); path.addLine(to: CGPoint(x: card.frame.midX, y: card.frame.midY)) }
        }
        leaders.path = path.cgPath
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
    /// A floating panel's header, as the desktop's: its title, and a close button.
    private func panelHeader(_ header: UIStackView, title text: String, close label: String, id: String, run: @escaping () -> Void) {
        clear(header)
        let title = UILabel(); title.text = text; title.font = UIFontMetrics(forTextStyle: .subheadline).scaledFont(for: .systemFont(ofSize: 15, weight: .semibold)); title.adjustsFontForContentSizeCategory = true
        // A 30 pt circle, as the system's sheet close buttons, with a 44 pt touch area: a 44 pt
        // circle reaches into the panel's corner. Glass fills its button's frame, so the frame
        // is the circle and the touch area reaches past it.
        let close = EditorRoomyButton(type: .system); close.configuration = EditorAppearance.closeConfiguration(); close.accessibilityLabel = label; close.accessibilityIdentifier = id
        close.addAction(UIAction { _ in run() }, for: .touchUpInside)
        close.widthAnchor.constraint(equalToConstant: 30).isActive = true; close.heightAnchor.constraint(equalToConstant: 30).isActive = true
        // 7 pt past it, so it centres where the rows' trailing buttons do
        let trail = UIView(); trail.widthAnchor.constraint(equalToConstant: 7).isActive = true
        header.addArrangedSubview(title); header.addArrangedSubview(UIView()); header.addArrangedSubview(close); header.addArrangedSubview(trail)
    }
    /// Puts a glass lens behind `row`, the way the current view and problem are marked.
    private func lensBehind(_ row: UIView, id: String) {
        let lens = EditorAppearance.lens(); lens.translatesAutoresizingMaskIntoConstraints = false; lens.accessibilityIdentifier = id
        row.insertSubview(lens, at: 0)
        NSLayoutConstraint.activate([lens.leadingAnchor.constraint(equalTo: row.leadingAnchor), lens.trailingAnchor.constraint(equalTo: row.trailingAnchor), lens.topAnchor.constraint(equalTo: row.topAnchor), lens.bottomAnchor.constraint(equalTo: row.bottomAnchor)])
    }
    private func rebuildProblems() {
        clear(problemsList); problemRowKeys = [:]
        panelHeader(problemsHeader, title: "Problems", close: "Close Problems", id: "native-editor-problems-close") { [weak self] in self?.editor(["kind": "toggleProblems"]) }
        func note(_ text: String) {
            let label = UILabel(); label.text = text; label.font = .preferredFont(forTextStyle: .footnote); label.textColor = .secondaryLabel; label.numberOfLines = 0; label.adjustsFontForContentSizeCategory = true
            let pad = UIStackView(arrangedSubviews: [label]); pad.isLayoutMarginsRelativeArrangement = true; pad.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 2, leading: 8, bottom: 8, trailing: 8)
            problemsList.addArrangedSubview(pad)
        }
        if state.problems.isEmpty { note("Nothing to report — every connection resolves and every loop has a solver."); return }
        let model = state.problems.filter { $0.source == "model" }
        let groups: [(id: String, title: String, problems: [EditorProblem])] = [
            ("errors", "Errors", model.filter { $0.severity == "error" }), ("warnings", "Warnings", model.filter { $0.severity == "warning" }),
            ("opened", "When opened", state.problems.filter { $0.source == "open" }), ("notes", "Notes", model.filter { $0.severity == "note" })
        ].filter { !$0.problems.isEmpty }
        if !groups.contains(where: { $0.id != "notes" }) { note("No errors or warnings.") }
        for (index, group) in groups.enumerated() {
            if index > 0 { let line = UIView(); line.backgroundColor = .separator; line.heightAnchor.constraint(equalToConstant: 1 / max(1, view.traitCollection.displayScale)).isActive = true; problemsList.addArrangedSubview(line) }
            // The section's title and count, as the desktop's small-caps heading
            let title = UILabel(); title.text = group.title.uppercased(); title.font = .systemFont(ofSize: 11, weight: .semibold); title.textColor = .secondaryLabel
            // The count in a pill that keeps its size: squeezed by the stack, a bare label lost its digits
            let number = UILabel(); number.text = "\(group.problems.count)"; number.font = .monospacedDigitSystemFont(ofSize: 11, weight: .medium); number.textColor = .secondaryLabel
            number.accessibilityIdentifier = "native-editor-problems-count-" + group.id
            let count = UIStackView(arrangedSubviews: [number]); count.isLayoutMarginsRelativeArrangement = true; count.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 1, leading: 6, bottom: 1, trailing: 6)
            count.backgroundColor = .tertiarySystemFill; count.layer.cornerRadius = 8; count.layer.cornerCurve = .continuous
            for v in [title, number, count] as [UIView] { v.setContentHuggingPriority(.required, for: .horizontal); v.setContentCompressionResistancePriority(.required, for: .horizontal) }
            let heading = UIStackView(arrangedSubviews: [title, count, UIView()]); heading.axis = .horizontal; heading.alignment = .center; heading.spacing = 6
            heading.isLayoutMarginsRelativeArrangement = true; heading.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 8, bottom: 0, trailing: 5)
            heading.heightAnchor.constraint(equalToConstant: 32).isActive = true; heading.accessibilityIdentifier = "native-editor-problems-section-" + group.id
            func trailing(_ text: String, _ id: String, run: @escaping () -> Void) {
                let b = UIButton(type: .system); var c = UIButton.Configuration.plain(); c.title = text; c.baseForegroundColor = .secondaryLabel
                c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = .preferredFont(forTextStyle: .caption1); return a }
                b.configuration = c; b.isEnabled = enabled; b.accessibilityIdentifier = id; b.addAction(UIAction { _ in run() }, for: .touchUpInside); heading.addArrangedSubview(b)
            }
            if group.id == "opened" { trailing("Dismiss", "native-editor-problems-dismiss-opened") { [weak self] in self?.perform(["kind": "dismissOpened"]) } }
            if group.id == "notes" { trailing(notesOpen ? "Hide" : "Show", "native-editor-problems-notes-toggle") { [weak self] in self?.notesOpen.toggle(); self?.rebuild() } }
            problemsList.addArrangedSubview(heading)
            if group.id == "notes" && !notesOpen { continue }
            for problem in group.problems { problemsList.addArrangedSubview(problemRow(problem)) }
        }
    }
    private func problemRow(_ p: EditorProblem) -> UIView {
        let active = p.key == state.activeProblem
        let severity: UIColor = p.severity == "error" ? .systemRed : p.severity == "warning" ? .systemOrange : .secondaryLabel
        let main = UIButton(type: .system); var c = UIButton.Configuration.plain()
        // Coloured in the image itself: the button otherwise draws its symbol in the label colour
        c.image = UIImage(systemName: p.severity == "error" ? "exclamationmark.circle" : p.severity == "warning" ? "exclamationmark.triangle" : "info.circle",
                          withConfiguration: UIImage.SymbolConfiguration(pointSize: 13, weight: .medium))?.withTintColor(severity, renderingMode: .alwaysOriginal)
        c.imagePlacement = .leading; c.imagePadding = 8; c.titleAlignment = .leading; c.titlePadding = 3
        var title = AttributedString(p.text); title.font = .preferredFont(forTextStyle: .subheadline); title.foregroundColor = .label; c.attributedTitle = title
        // The detail, then what the fix would do, so it is read before it is chosen
        var subtitle = AttributedString()
        if !p.detail.isEmpty { var detail = AttributedString(p.detail); detail.font = .monospacedSystemFont(ofSize: 11, weight: .regular); detail.foregroundColor = .secondaryLabel; subtitle += detail }
        if let fix = p.fix {
            if !subtitle.characters.isEmpty { subtitle += AttributedString("\n") }
            var lead = AttributedString("Fix: "); lead.font = .systemFont(ofSize: 12, weight: .medium); lead.foregroundColor = .secondaryLabel
            var text = AttributedString(fix); text.font = .systemFont(ofSize: 12); text.foregroundColor = EditorAppearance.accent
            subtitle += lead + text
        }
        if !subtitle.characters.isEmpty { c.attributedSubtitle = subtitle }
        c.contentInsets = NSDirectionalEdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 4)
        main.configuration = c; main.contentHorizontalAlignment = .leading; main.isEnabled = enabled
        main.accessibilityIdentifier = "native-editor-problem-" + p.key; if active { main.accessibilityTraits.insert(.selected) }
        main.setContentHuggingPriority(.defaultLow, for: .horizontal); main.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        // A tap shows it on the diagram, expanding what hides it, as the desktop's row does
        main.addAction(UIAction { [weak self] _ in self?.perform(["kind": "problem", "key": p.key, "action": "expand"]) }, for: .touchUpInside)
        problemRowKeys[ObjectIdentifier(main)] = p.key
        var parts: [UIView] = [main]
        func action(_ label: String, _ symbol: String, _ id: String, tint: UIColor, run: @escaping () -> Void) {
            let b = UIButton(type: .system); var a = UIButton.Configuration.plain(); a.image = UIImage(systemName: symbol); a.baseForegroundColor = tint
            a.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 13, weight: .regular); b.configuration = a; b.isEnabled = enabled
            b.accessibilityLabel = label; b.accessibilityIdentifier = id; b.widthAnchor.constraint(equalToConstant: 34).isActive = true; b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
            b.addAction(UIAction { _ in run() }, for: .touchUpInside); parts.append(b)
        }
        if p.open { action("Open in its editor", "square.and.pencil", "native-editor-problem-open-" + p.key, tint: .secondaryLabel) { [weak self] in self?.perform(["kind": "problem", "key": p.key, "action": "open"]) } }
        if let fix = p.fix { action("Apply the fix: \(fix)", p.removal ? "trash" : "wrench.adjustable", "native-editor-problem-fix-" + p.key, tint: p.removal ? .systemRed : .secondaryLabel) { [weak self] in self?.perform(["kind": "problem", "key": p.key, "action": "fix"]) } }
        let row = UIStackView(arrangedSubviews: parts); row.axis = .horizontal; row.alignment = .center
        row.isLayoutMarginsRelativeArrangement = true; row.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 5)
        if active { lensBehind(row, id: "native-editor-problem-lens") }
        return row
    }
    private func rebuildViews() {
        // Updated in place: the same buttons stay, only their state and actions change, so a
        // camera command does not redraw the panel
        let ready = self.ready
        if viewButtonFrame != nil {
            // The zoom bar's row, in the desktop pill's order
            let zoom = state.editor.canvas.zoom ?? 1
            func tagged(_ b: UIButton, _ id: String) -> UIButton { b.accessibilityIdentifier = "native-editor-views-" + id; return b }
            reconcile(viewsCamera, [
                tagged(icon("Zoom out", "minus.magnifyingglass", key: "views.zoom-out", enabled: ready) { [weak self] in self?.perform(["kind": "zoom", "value": max(0.3, zoom / 1.2)]) }, "zoom-out"),
                tagged(chip("\(Int((zoom * 100).rounded()))%", key: "views.zoom-percent", enabled: ready, plain: true) { [weak self] in self?.numberPrompt("Zoom percentage", value: zoom * 100, min: 30, max: 500) { [weak self] value in self?.envelope(["kind": "zoom", "value": value / 100]) } }, "zoom-percent"),
                tagged(icon("Zoom in", "plus.magnifyingglass", key: "views.zoom-in", enabled: ready) { [weak self] in self?.perform(["kind": "zoom", "value": min(5, zoom * 1.2)]) }, "zoom-in"),
                tagged(icon("Home view", "house", key: "views.home-view", enabled: ready) { [weak self] in self?.perform(["kind": "homeView"]) }, "home-view"),
                tagged(icon("Fit to screen", "arrow.up.left.and.arrow.down.right", key: "views.fit", enabled: ready) { [weak self] in self?.perform(["kind": "fitView"]) }, "fit")
            ])
        } else { clear(viewsCamera) }
        if viewsHeader.arrangedSubviews.isEmpty { panelHeader(viewsHeader, title: "Views", close: "Close Views", id: "native-editor-views-close") { [weak self] in self?.editor(["kind": "toggleViews"]) } }
        viewsAdd.isEnabled = ready
        let signature = state.views.map { "\($0.id)\u{1}\($0.name)" }.joined(separator: "\u{2}")
        if signature == viewsSignature && !viewsList.arrangedSubviews.isEmpty {
            for control in viewsList.arrangedSubviews.flatMap({ ($0 as? UIStackView)?.arrangedSubviews ?? [] }) { (control as? UIButton)?.isEnabled = ready }
            return
        }
        viewsSignature = signature; clear(viewsList)
        if state.views.isEmpty {
            let empty = UILabel(); empty.text = "No views yet"; empty.font = .preferredFont(forTextStyle: .footnote); empty.textColor = .secondaryLabel; empty.adjustsFontForContentSizeCategory = true
            let pad = UIStackView(arrangedSubviews: [empty]); pad.isLayoutMarginsRelativeArrangement = true; pad.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 4, leading: 6, bottom: 8, trailing: 6)
            viewsList.addArrangedSubview(pad); return
        }
        for (index, v) in state.views.enumerated() {
            let number = UILabel(); number.text = index < 9 ? "\(index + 1)" : ""; number.textAlignment = .center
            number.font = .monospacedDigitSystemFont(ofSize: 12, weight: .regular); number.textColor = .secondaryLabel
            number.widthAnchor.constraint(equalToConstant: 18).isActive = true
            let name = UIButton(type: .system); var c = UIButton.Configuration.plain(); c.title = v.name; c.baseForegroundColor = .label
            c.titleLineBreakMode = .byTruncatingTail; c.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 4, bottom: 0, trailing: 4)
            c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { var a = $0; a.font = .preferredFont(forTextStyle: .subheadline); return a }
            name.configuration = c; name.contentHorizontalAlignment = .leading; name.isEnabled = ready
            name.accessibilityLabel = "Go to \(v.name)"; name.accessibilityIdentifier = "native-editor-view-\(index)"
            name.setContentHuggingPriority(.defaultLow, for: .horizontal); name.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
            name.addAction(UIAction { [weak self] _ in self?.perform(["kind": "loadView", "id": v.id]) }, for: .touchUpInside)
            // The desktop shows these on hover; a finger has none, so they stay in view as they do there on touch
            func action(_ label: String, _ symbol: String, _ run: @escaping () -> Void) -> UIButton {
                let b = UIButton(type: .system); var a = UIButton.Configuration.plain(); a.image = UIImage(systemName: symbol); a.baseForegroundColor = .secondaryLabel
                a.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 13, weight: .regular); b.configuration = a; b.isEnabled = ready
                b.accessibilityLabel = "\(label) \(v.name)"; b.widthAnchor.constraint(equalToConstant: 34).isActive = true
                b.addAction(UIAction { _ in run() }, for: .touchUpInside); return b
            }
            let update = action("Update", "arrow.counterclockwise") { [weak self] in self?.perform(["kind": "recaptureView", "id": v.id]) }
            let rename = action("Rename", "pencil") { [weak self] in self?.textPrompt("View name", text: v.name) { [weak self] name in self?.envelope(["kind": "renameView", "id": v.id, "name": name]) } }
            let delete = action("Delete", "xmark") { [weak self] in self?.perform(["kind": "deleteView", "id": v.id]) }
            let row = UIStackView(arrangedSubviews: [number, name, update, rename, delete]); row.axis = .horizontal; row.alignment = .center; row.spacing = 0
            row.isLayoutMarginsRelativeArrangement = true; row.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 4, bottom: 0, trailing: 5)
            row.heightAnchor.constraint(equalToConstant: 44).isActive = true; row.layer.cornerRadius = 10; row.layer.cornerCurve = .continuous
            // No view is ever marked as current: the camera leaves it as soon as it moves
            viewsList.addArrangedSubview(row)
        }
    }
    private func rebuildExport() {
        guard !exportFields.contains(where: \.isFirstResponder) else { return }
        exportFields = []; clear(exportStack)
        let x = state.exporting, ready = enabled && x.available
        func row(_ views: [UIView]) { let r = UIStackView(arrangedSubviews: views); r.axis = .horizontal; r.spacing = 8; r.alignment = .center; r.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true; exportStack.addArrangedSubview(r) }
        func label(_ title: String) -> UILabel { let l = UILabel(); l.text = title; l.font = .preferredFont(forTextStyle: .caption1); l.textColor = .secondaryLabel; return l }
        func field(_ title: String, value: Double, apply: @escaping (Double) -> [String: Any]) -> UITextField {
            let f = UITextField(); f.text = value.formatted(.number.grouping(.never).precision(.fractionLength(0...2))); f.keyboardType = .decimalPad; f.font = .preferredFont(forTextStyle: .body); f.adjustsFontForContentSizeCategory = true; f.accessibilityLabel = title; f.accessibilityIdentifier = "native-export-" + title; f.isEnabled = ready
            // The system's rounded border draws an opaque box, black on the dark glass; a fill of
            // the panel's own material keeps the field part of it
            f.borderStyle = .none; f.backgroundColor = .tertiarySystemFill; f.layer.cornerRadius = 10; f.layer.cornerCurve = .continuous; f.textColor = .label
            f.leftView = UIView(frame: CGRect(x: 0, y: 0, width: 10, height: 1)); f.leftViewMode = .always
            f.rightView = UIView(frame: CGRect(x: 0, y: 0, width: 10, height: 1)); f.rightViewMode = .always
            f.widthAnchor.constraint(greaterThanOrEqualToConstant: 62).isActive = true; f.heightAnchor.constraint(equalToConstant: 44).isActive = true
            let accessory = UIToolbar(); accessory.sizeToFit(); accessory.items = [UIBarButtonItem(systemItem: .flexibleSpace), UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak f] _ in f?.resignFirstResponder() })]; f.inputAccessoryView = accessory
            f.addAction(UIAction { [weak self, weak f] _ in
                guard let self, let f else { return }
                func disable(_ view: UIView) { if let control = view as? UIControl, control !== f { control.isEnabled = false }; view.subviews.forEach(disable) }
                disable(self.exportPanel)
            }, for: .editingDidBegin)
            let original = envelope([:])
            f.addAction(UIAction { [weak self, weak f] _ in
                guard let self, let f else { return }
                guard let value = Double((f.text ?? "").replacingOccurrences(of: ",", with: ".")), value.isFinite, value > 0, var command = original else { self.message = "Enter a positive number."; self.rebuild(); return }
                command["action"] = apply(value); self.perform([:], captured: command)
            }, for: .editingDidEnd)
            f.addAction(UIAction { [weak f] _ in f?.resignFirstResponder() }, for: .editingDidEndOnExit)
            exportFields.append(f); return f
        }
        let format = UISegmentedControl(items: ["SVG", "PDF"]); format.selectedSegmentIndex = x.format == "svg" ? 0 : 1; format.isEnabled = ready; format.accessibilityLabel = "Export format"
        format.heightAnchor.constraint(equalToConstant: 40).isActive = true
        format.addAction(UIAction { [weak self, weak format] _ in self?.perform(["kind": "exportFormat", "format": format?.selectedSegmentIndex == 0 ? "svg" : "pdf"]) }, for: .valueChanged); exportStack.addArrangedSubview(format)
        let width = field("Figure width", value: x.width) { [x] value in ["kind": "exportSize", "width": value, "height": x.height, "unit": x.unit] }
        let height = field("Figure height", value: x.height) { [x] value in ["kind": "exportSize", "width": x.width, "height": value, "unit": x.unit] }
        let unit = chip(x.unit, enabled: ready) {}; unit.showsMenuAsPrimaryAction = true
        unit.menu = UIMenu(children: ["in", "mm", "cm"].map { unit in action(unit, enabled: ready) { [weak self] in let factors = ["in": 1.0, "mm": 1 / 25.4, "cm": 1 / 2.54], ratio = factors[x.unit]! / factors[unit]!; self?.perform(["kind": "exportSize", "width": x.width * ratio, "height": x.height * ratio, "unit": unit]) } })
        row([width, label("×"), height, unit])
        let scale = UISlider(); scale.minimumValue = 0.1; scale.maximumValue = 2; scale.value = Float(x.scale); scale.isContinuous = false; scale.isEnabled = ready; scale.accessibilityLabel = "Diagram scale"
        scale.addAction(UIAction { [weak self, weak scale] _ in self?.perform(["kind": "exportScale", "value": Double(scale?.value ?? 1)]) }, for: .valueChanged)
        row([label("Scale"), scale, label("\(Int((x.scale * 100).rounded()))%")])
        let font = field("Font size", value: x.font) { value in ["kind": "exportFont", "value": max(4, value)] }
        let link = icon("Link font to scale", "link", enabled: ready, selected: x.linked) { [weak self] in self?.perform(["kind": "exportLinked", "value": !x.linked]) }
        row([label("Font"), font, label("pt"), link])

        if let error = message ?? x.error { let l = label(error); l.numberOfLines = 0; l.textColor = .systemRed; exportStack.addArrangedSubview(l) }
        if !x.available { let l = label("Add an element before exporting"); l.numberOfLines = 0; exportStack.addArrangedSubview(l) }
        row([icon("Center horizontally", "align.horizontal.center", enabled: ready) { [weak self] in self?.perform(["kind": "alignH"]) }, icon("Center vertically", "align.vertical.center", enabled: ready) { [weak self] in self?.perform(["kind": "alignV"]) }, UIView(), chip("Cancel", enabled: enabled) { [weak self] in self?.editor(["kind": "setMode", "mode": "pan"]) }, chip(x.busy ? "Exporting…" : "Export", enabled: ready, prominent: true) { [weak self] in self?.view.endEditing(true); self?.perform(["kind": "export"]) }])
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
    /// Moving keyboard focus onto a finding shows it on the diagram, without expanding anything.
    override func didUpdateFocus(in context: UIFocusUpdateContext, with coordinator: UIFocusAnimationCoordinator) {
        super.didUpdateFocus(in: context, with: coordinator)
        guard enabled, let item = context.nextFocusedItem as? UIButton, let key = problemRowKeys[ObjectIdentifier(item)], key != state.activeProblem else { return }
        perform(["kind": "problem", "key": key, "action": "reveal"])
    }
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { rows.count }
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let row = rows[indexPath.row], cell = UITableViewCell(style: .subtitle, reuseIdentifier: nil)
        var config = cell.defaultContentConfiguration(); config.text = row.0; config.secondaryText = row.1; config.image = row.2.flatMap(UIImage.init(systemName:)); config.textProperties.numberOfLines = 0; config.secondaryTextProperties.numberOfLines = 0
        config.textProperties.color = row.3 ? .label : .secondaryLabel
        cell.contentConfiguration = config; cell.selectionStyle = row.3 ? .default : .none
        cell.accessibilityTraits = row.3 ? .button : .staticText
        return cell
    }
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        tableView.deselectRow(at: indexPath, animated: true)
        guard rows.indices.contains(indexPath.row), rows[indexPath.row].3 else { return }; rows[indexPath.row].4()
    }
}

/// A pinned card stays attached to its coupling point while the canvas pans/zooms.
private final class EditorInspectionCard: UIVisualEffectView {
    let heading = UILabel(), detail = UILabel(), closeButton = UIButton(type: .system)
    private let detailScroll = UIScrollView()
    var close: (() -> Void)?, pin: (() -> Void)?, moved: ((CGPoint) -> Void)?
    private(set) var dragging = false
    private var pinned = false, origin = CGPoint.zero
    init() {
        super.init(effect: UIBlurEffect(style: .systemMaterial)); layer.cornerRadius = 20; layer.cornerCurve = .continuous; clipsToBounds = true
        heading.font = .preferredFont(forTextStyle: .subheadline); heading.numberOfLines = 0
        detail.font = UIFontMetrics(forTextStyle: .caption1).scaledFont(for: .monospacedSystemFont(ofSize: 12, weight: .regular)); detail.textColor = .secondaryLabel; detail.numberOfLines = 0
        for label in [heading, detail] { label.adjustsFontForContentSizeCategory = true }; contentView.addSubview(heading); contentView.addSubview(detailScroll); detailScroll.addSubview(detail)
        closeButton.configuration = EditorAppearance.closeConfiguration(); closeButton.accessibilityLabel = "Close connection inspection"
        closeButton.addAction(UIAction { [weak self] _ in self?.close?() }, for: .touchUpInside); contentView.addSubview(closeButton)
        let pan = UIPanGestureRecognizer(target: self, action: #selector(drag(_:))); heading.isUserInteractionEnabled = true; heading.addGestureRecognizer(pan)
        detail.isUserInteractionEnabled = true; detail.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(pinCard)))
        accessibilityIdentifier = "native-connection-inspection"
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) unavailable") }
    func configure(title: String, lines: [String], pinned: Bool) { heading.text = title; detail.text = lines.joined(separator: "\n"); detail.accessibilityHint = pinned ? nil : "Pins the card"; self.pinned = pinned; setNeedsLayout() }
    func preferredSize(maxWidth: CGFloat) -> CGSize {
        let width = min(maxWidth, max(200, max(heading.sizeThatFits(CGSize(width: 280, height: 1000)).width + 52, detail.sizeThatFits(CGSize(width: 296, height: 1000)).width + 24)))
        return CGSize(width: width, height: min(300, heading.sizeThatFits(CGSize(width: width - 52, height: 1000)).height + detail.sizeThatFits(CGSize(width: width - 24, height: 1000)).height + 28))
    }
    override func layoutSubviews() { super.layoutSubviews(); let h = heading.sizeThatFits(CGSize(width: bounds.width - 52, height: 1000)).height; heading.frame = CGRect(x: 12, y: 10, width: bounds.width - 52, height: max(24, h)); closeButton.frame = CGRect(x: bounds.width - 40, y: 4, width: 36, height: 36); detailScroll.frame = CGRect(x: 12, y: heading.frame.maxY + 6, width: bounds.width - 24, height: max(0, bounds.height - heading.frame.maxY - 16)); detail.frame = CGRect(origin: .zero, size: detail.sizeThatFits(CGSize(width: detailScroll.bounds.width, height: 100000))); detailScroll.contentSize = detail.bounds.size }
    @objc private func pinCard() { if !pinned { pin?() } }
    @objc private func drag(_ gesture: UIPanGestureRecognizer) {
        guard pinned else { return }
        if gesture.state == .began { origin = frame.origin; dragging = true }
        let delta = gesture.translation(in: superview)
        if gesture.state == .changed { frame.origin = CGPoint(x: origin.x + delta.x, y: origin.y + delta.y) }
        if gesture.state == .ended { dragging = false; moved?(delta) }
        if gesture.state == .cancelled { dragging = false; frame.origin = origin }
    }
}
