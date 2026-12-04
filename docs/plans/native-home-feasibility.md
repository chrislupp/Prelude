# Native Home controls: Task 0 feasibility proof

Date: 2026-10-23. Base: `369432eba4e8d003d7e597c644151b19aa04c0f3`
(includes the existing Duo work and native-controls plan).

## Result and implementation recommendation

A `UINavigationController` containing the existing `PreludeViewController` can
own Home's adaptive controls without shrinking the full-screen WKWebView or
changing Capacitor's `contentInset: "never"`. The prototype compiled against
Xcode 27.1's public SDK and displayed real vertical controls on the Duo simulator
and horizontal controls on conventional iPhone/iPad simulators. No TypeScript,
Home transport, or renderer source was changed. All prototype Swift was removed;
this commit is documentation only. The parent still owns acceptance of this
result and the Task 1 contract freeze.

Use the following placements:

- New Diagram (`plus`), Open (`folder`), Library (`square.grid.2x2`) in the
  content controller's `setToolbarItems(_:animated:)`, in that order, without
  fixed pixel spacing. The navigation controller owns the toolbar.
- Settings (`gearshape`) alone in
  `navigationItem.trailingItemGroups = [UIBarButtonItemGroup(barButtonItems:
  [settings], representativeItem: nil)]` on iOS 16+, or
  `navigationItem.rightBarButtonItem` on iOS 15. Do not use
  `pinnedTrailingGroup`: Settings need not displace a primary action or be
  guaranteed a pinned slot.
- Show both bars using `setNavigationBarHidden(false, animated: false)` and
  `setToolbarHidden(false, animated: false)`. UIKit shows Settings in the top
  trailing navigation region and the primary group in the bottom toolbar on a
  conventional phone/iPad. On Duo's outer display these become a separate upper
  Settings item and lower New/Open/Library group on the system-selected rail.
  The two landscape directions select different physical edges.
- Use `UIBarButtonItem(primaryAction: UIAction(title:image:handler:))`; give each
  item its title, accessibility label/identifier, and actual enabled state.
  All four SF Symbols instantiated and rendered in the prototype.
- On iOS 27+, `new.visibilityPriority = .high`; leave the others `.standard`
  initially. On iOS 27.1+, `.axisBehavior = .verticalPreferred` is supported
  for all four symbol items (the automatic behavior is also intended to infer
  this). Let UIKit handle compression and overflow. The four prototype actions
  fitted directly; selecting actions through overflow was **not tested**.

Keep one content controller for the session; never push/pop for React routes.
Set `edgesForExtendedLayout = .all` and
`extendedLayoutIncludesOpaqueBars = true` on that controller. The prototype used
an ordinary `UINavigationController` subclass, not standalone bars or floating
buttons. It forwarded `childForStatusBarStyle` and `childForStatusBarHidden` to
`topViewController` and disabled `interactivePopGestureRecognizer`. Keep these
forwarding choices explicit in production and retain the child's orientation
policy. Normal Home activation will configure bars after the child and web view
exist; the first prototype's setup in navigation `viewDidLoad` ran too early.
An activation method must not assume `topViewController` exists during container
initialization.

For deactivation, clear `toolbarItems`, trailing groups/right items, and hide both
bars. Keep the navigation container and the same Capacitor child. Do not use
`preferredVerticalBarBehavior = .disabled` as a route visibility switch; Apple's
header explicitly describes that preference as a stable layout choice.

## Exact SDK APIs and availability

Checked the installed public UIKit headers in
`/Applications/Xcode.app/Contents/Developer/Platforms/iPhoneSimulator.platform/Developer/SDKs/iPhoneSimulator27.1.sdk/System/Library/Frameworks/UIKit.framework/Headers/`.
The application deployment target remains iOS 15.

| API | iOS availability | Use |
| --- | --- | --- |
| `UINavigationController(rootViewController:)`, `setNavigationBarHidden(_:animated:)` | Before iOS 15 | Container-managed navigation bar |
| `UIViewController.setToolbarItems(_:animated:)`, `UINavigationController.setToolbarHidden(_:animated:)` | iOS 3 | Container-managed bottom/vertical toolbar |
| `UIAction`, `UIBarButtonItem(primaryAction:)` | iOS 13 / 14 | Typed native callbacks and titled symbol items |
| `UIBarButtonItemGroup(barButtonItems:representativeItem:)` | iOS 9 | Group construction |
| `UINavigationItem.trailingItemGroups`, `pinnedTrailingGroup`, `additionalOverflowItems` | iOS 16 | Adaptive navigation groups / optional overflow |
| `UIBarButtonItem.fixedSpace()`, `UIBarButtonItemGroup.fixedSpace()` | iOS 26 | Optional system group separation; not needed in this placement |
| `UIBarButtonItem.visibilityPriority`, `.high`, `.standard`, `.low` | iOS 27 | System overflow priority |
| `UIBarButtonItem.axisBehavior`, `.automatic`, `.horizontalOnly`, `.verticalPreferred` | iOS 27.1 | Item axis preference |
| `UITraitCollection.verticalBarEdge`, `systemTraitsAffectingVerticalBarEdge` | iOS 27.1 | Existing edge observation; leading/trailing require layout-direction resolution |
| `UIViewController.preferredVerticalBarBehavior`, `childForPreferredVerticalBarBehavior`, `setNeedsUpdateOfVerticalBarConfiguration()` | iOS 27.1 | Stable vertical-layout policy; system containers forward to active child |
| `UINavigationItem.verticalBarCompressionBehavior` | iOS 27.1 | Toolbar versus tab item compression; unnecessary without a tab bar |
| `UIView.safeAreaLayoutGuide`, `safeAreaInsets`, `safeAreaInsetsDidChange()` | iOS 11 | Authoritative content clearance |
| `UIView.convert(_:from:)` / `convert(_:to:)` | Before iOS 15 | Rectangles in web-view coordinates |
| `UIWindowScene.requestGeometryUpdate(.iOS(interfaceOrientations:))` | iOS 16 | Public prototype orientation requests |

Use SDK availability guards around every newer API; do not raise the deployment
target. The SDK's Swift spelling for diagnostic rectangle/inset serialization is
`NSCoder.string(for:)`, rather than `NSStringFromCGRect`/`NSStringFromUIEdgeInsets`.

## Geometry contract: total CSS edge exclusions

The existing four-number `NativeContentInsets` contract is sufficient. The
content controller's safe-area guide already includes managed bars in the
measured cases. **Do not add toolbar/navigation-bar dimensions to it.** In
particular, the converted `navigationController.toolbar.bounds` can cover the
entire window even when its visible items form a small floating group. Its
frame is unsuitable for computing excluded content.

Measure after UIKit has applied items and completed layout, on the main thread:

```swift
let bounds = webView.bounds
let safe = webView.convert(
    content.view.safeAreaLayoutGuide.layoutFrame, from: content.view
).intersection(bounds)
let points = UIEdgeInsets(
    top: max(0, safe.minY - bounds.minY),
    left: max(0, safe.minX - bounds.minX),
    bottom: max(0, bounds.maxY - safe.maxY),
    right: max(0, bounds.maxX - safe.maxX)
)
```

Reject/defer zero or nonfinite viewport/bounds values. Do not acknowledge active
presentation with a zero-size startup sample: a newly created WKWebView initially
returned `innerWidth = innerHeight = 0` in `about:blank`, and an iPad startup
sample briefly used WebKit's default 980 CSS-pixel viewport. Later samples from
the real page have the correct viewport meta tag and layout.

The probe read a fixed native JavaScript expression for `innerWidth`,
`innerHeight`, `visualViewport.{width,height,scale,offsetLeft,offsetTop}`,
`devicePixelRatio`, `scrollX`, and `scrollY`. With the shipped viewport meta,
`zoomEnabled: false`, and `contentInset: "never"`, the settled samples had
zero offsets/scroll, visual scale 1, and one CSS pixel per UIKit point. DPR was
3 on the phones and 2 on iPad. **Never divide points by DPR.**

For this full, unzoomed viewport, derive a uniform point-to-CSS factor from
`innerWidth / webView.bounds.width` and multiply all four edge distances by it.
Check it against `visualViewport.width / webView.bounds.width`, and against the
height ratio when the viewport fills the web view. All were 1 in the settled
measurements. Do not infer a different vertical scale from a keyboard-shortened
visual viewport: keyboard occlusion is not coordinate scaling. Keyboard geometry
was not proved here. A future zoomed/panned web viewport needs explicit
viewport-offset mapping and fresh validation; it is not covered by this proof.
Keep page zoom disabled for the current interface. A fixed native JS measurement
does not require an additional renderer-owned transport method or arbitrary
script input.

Recompute after `viewDidLayoutSubviews`, `viewSafeAreaInsetsDidChange`, relevant
vertical-edge trait changes, and bar visibility changes. Publish only a changed,
settled snapshot; protect asynchronous JS results against a newer layout or
owner/revision. The probe polled for evidence; production must not retain that
polling timer. No global safe-area CSS changes are needed: Home replaces its
local edge values with the totals, applies them once to its scrolling shelf, and
removes the overrides when native presentation ends.

Measured examples follow. Insets are **top, right, bottom, left** in the wire
contract's order (UIKit diagnostic strings in the raw files use top, left,
bottom, right). Dimensions and rectangles are full web-view CSS coordinates.

| Simulator / configuration | Full viewport | Safe content rectangle `(x, y, width, height)` | Total `(top, right, bottom, left)` |
| --- | --- | --- | --- |
| Duo outer portrait, active | 466 × 678 | (0, 24, 382, 620) | (24, 84, 34, 0) |
| Duo outer landscapeLeft, active | 678 × 466 | (0, 24, 594, 408) | (24, 84, 34, 0) |
| Duo outer landscapeRight, active | 678 × 466 | (84, 24, 594, 408) | (24, 0, 34, 84) |
| Duo portrait, bars hidden in same controller | 466 × 678 | (0, 0, 382, 644) | (0, 84, 34, 0) |
| Duo portrait, original root hierarchy | 466 × 678 | (0, 0, 382, 644) | (0, 84, 34, 0) |
| iPhone 18 Pro portrait, active | 402 × 874 | (0, 116, 402, 672) | (116, 0, 86, 0) |
| iPhone 18 Pro landscapeLeft, active | 874 × 402 | (62, 78, 750, 246) | (78, 62, 78, 62) |
| iPhone 18 Pro portrait, bars hidden | 402 × 874 | (0, 62, 402, 778) | (62, 0, 34, 0) |
| iPhone 18 Pro portrait, original root | 402 × 874 | (0, 62, 402, 778) | (62, 0, 34, 0) |
| iPad Pro 13-inch (M5) portrait, active | 1032 × 1376 | (0, 86, 1032, 1216) | (86, 0, 74, 0) |

The diagnostic overlay outlined precisely this safe rectangle while UIKit drew
its actual controls outside it. These are measurements, not constants to copy.
Duo's hidden bars retain the system's status/camera rail exclusion, as did the
original hierarchy. The hidden container adds no empty header/footer compared
with the original.

## Preservation checks and limits

- The three `SceneDelegateProxy.shared.scene(...)` forwarding calls were left
  unchanged, including connection options, URLs, and user activities. Cold/warm
  external URL delivery was inspected in source, not exercised end to end.
- `capacitorDidLoad` and all existing app plugin registrations were unchanged.
  Runtime probes found PreludeFiles, PreludeAppIcon, PreludeMenu, and PreludeBars
  registered; the renderer also called the existing Filesystem plugin.
- A valid enabled `UICommand` with `propertyList: "new"` resolved from the web
  view to `PreludeViewController`. Calling
  `UIApplication.shared.sendAction(PreludeMenuModel.action, to: nil, from:
  command, for: nil)` reached the existing plugin/key-replay handler and changed
  the page to `capacitor://localhost#/diagram`. On that route New ceased to
  resolve, matching the existing enabled-state model. Physical keyboard menu
  presentation and Full Keyboard Access were not tested.
- The existing PreludeFiles `openDocument` bridge presented a
  `UIDocumentPickerViewController` from the same child under the navigation
  container. Programmatically invoking its existing cancellation delegate and
  dismissing it resolved `{ cancelled: true }` and returned to Home. This proves
  the presentation/delegate path, not a user tap on Cancel. Importing a real
  security-scoped file, export/bookmark persistence, picker rotation, and errors
  remain unverified.
- The existing direct/indirect pinch recognizer remained attached (one custom
  `UIPinchGestureRecognizer` at the web-view level), with unchanged simultaneous
  recognition, touch filtering, and `window.__preludePinch` forwarding code.
  No real multitouch or trackpad pinch was performed.
- Appearance override was applied locally to the navigation controller for dark
  screenshots. It did not change a global appearance proxy. Light was seen in
  early native screenshots; System transitions and accessibility variations
  were not systematically tested.

## Reproduction, artifacts, and remaining matrix

Installed Xcode: **27.1 (27A9275)**. Simulator runtimes: iOS 27.1 **24A94425**
(Duo), iOS 27.0 **24A434** (conventional iPhone/iPad). Simulator discovery found
both “iPhone Duo” and “Prelude Duo”; the proof used Prelude Duo. No physical
phone or iPad was installed on or used. Device identifiers were discovered at
runtime and are deliberately not made repository constants.

Commands completed successfully:

```sh
bun install
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer bun run sync:ios
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild \
  -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/prelude-native-home-build build
```

Both the prototype build and a separate clean build of the restored native shell
succeeded, compiling arm64 and x86_64 for the generic simulator destination.
The restored build used `/tmp/prelude-native-home-restored-build`.
`git diff --check` also passed. An external evidence check validated 10 settled
samples for point/CSS equality, safe-rectangle arithmetic, zero scroll insets,
registered plugins and the custom pinch recognizer, matching hidden/original
geometry on both phones, picker cancellation, and the menu-dispatched route.
Initial
probe-only compile errors from obsolete Swift diagnostic function names were
corrected before measurement. Bun on this host was 1.4.0; dependency and lockfile
contents were not changed. No desktop launcher was bypassed. No native XCTest
target was added for this disposable geometry prototype. Renderer tests do not
exercise Swift, and the final documentation-only change does not require a
renderer behavior test.

Evidence is outside version control at `/tmp/prelude-native-home-evidence/`:

- `duo-outer-portrait.png`, `duo-outer-left.png`, `duo-outer-right.png`: native
  vertical bars and outlined safe content rectangle; matching `.json` files.
- `duo-hidden-after-toggle.png` / `.json`, `duo-baseline.png` / `.json`: hidden
  bars versus original hierarchy. The JSON measurements are the restoration
  evidence; the simulator display-power experiment made some later Duo raster
  captures black, so those later black images are not visual proof.
- `iphone-portrait.png`, `iphone-landscape.png`, `iphone-hidden.png`, `iphone-baseline.png` and matching
  `.json`: conventional horizontal controls and restored original layout.
- `ipad-portrait.png` / `.json`: conventional iPad controls and a 1:1 point/CSS viewport at DPR 2.
- `duo-picker-presented.json`, `duo-picker-cancelled.json`: actual picker class,
  dismissal, and cancellation result. The corresponding black PNGs are not
  usable picker screenshots.
- `duo-menu-before.json`, `duo-menu-after.json`: enabled New target followed by
  the diagram route and changed command availability.
- `native-build.log`, `restored-build.log`, `sync.log`, `xcode-version.txt`, `runtimes.json`.
- `native-prototype.patch`, plus the two original Swift file copies,
  `capture.py`, and `verify-evidence.py`: disposable probe and capture helper. Patch SHA-256:
  `56052f376d0869c7e1122cd43d3dd4f284feccba9e4e4106c92c213727d4b2e3`.
  Apply only in a throwaway checkout of the base above. The patch contains
  temporary callbacks, polling, and launch flags and must not ship.

The device panel reported “Agent device access is turned off for this
environment.” The full Simulator GUI was not installed at the usual Xcode path,
and System Events automation was denied. Public scene geometry requests drove
orientation; `simctl` installed/launched apps and captured explicit displays.
Duo display 1 was the active outer display; default screenshot selection chose
the black inactive inner display (3), so explicit display selection matters.
A bounded screen-power attempt did not unfold the device. **Inner display and
live fold/unfold remain unverified.** Do not infer them from the outer layouts.
An iPad landscape request retained portrait geometry (1032 × 1376), so
`ipad-landscape.*` is an unsuccessful request, not landscape verification.
Also unverified: iPad landscape/compact windows, live status-region growth, RTL, all old deployment runtimes,
large text, VoiceOver, reduced transparency, increased contrast, keyboard/FKA,
background/foreground/reload ownership cleanup, and the complete Home/editor
integration matrix. These remain Task 2/4 work, not a reason to invent offsets.

## Primary references

- [Apple: Raise the bar with iPhone Duo](https://developer.apple.com/videos/play/tech-talks/111462/)
  supports system container ownership, symbol/title behavior, axis preference,
  grouping and overflow priorities. The installed public headers, not invented
  names, supplied the exact APIs and availability above.
- [Apple: Designing for iPhone Duo](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo)
  is the design reference from the parent plan; no additional unverified design
  claim is based on its JavaScript-only web rendering.
- Installed Capacitor 8.5.3 source:
  `node_modules/@capacitor/ios/Capacitor/Capacitor/CAPBridgeViewController.swift`
  (`view = webView`, appearance, configuration) and `CAPSceneDelegateProxy.swift`
  (scene forwarding). Plugin source and the prototype runtime supplied the
  preservation checks above.
