# Native iOS and iPadOS controls: implementation handoff

Status: Home is integrated and independently reviewed. Shared navigation,
document, Library, editor, Settings, and three editor-form controllers are
integrated. Native Library is installed with portrait/landscape layout evidence;
its edit-recovery fixes are in progress. Native Settings and editor forms are
being implemented. The full native migration is not complete.
Baseline: `423473a` on `feature/iphone-duo`.

Task 0 evidence: [native Home feasibility proof](native-home-feasibility.md).
The disposable public-API prototype compiled and measured Duo outer-display
vertical controls and conventional horizontal controls. No native migration code
is shipped by that proof; inner-display/fold and the remaining integration matrix
still need verification.

## Integrated Home milestone evidence

- Integrated implementation: `9409518`, including transport `21fd1dd`, React
  integration `f78df74`, and recovery ordering fix `1214ecb`.
- Parent checks: `bun run sync:ios`, all 1,318 Vitest tests across 77 files,
  and signed Debug build for the physical Duo passed.
- Native implementation checks: 25 XCTest cases passed on each of iPhone,
  Duo, and iPad simulators; generic arm64 and x86_64 simulator compilation passed.
- Independent TypeScript review is clean, including five additional recovery
  probes with `DocumentGuard`. Integrated Swift/TypeScript review through
  `9409518` found no actionable issues.
- Physical installation and launch succeeded after reconnecting the Duo. The
  implementation installed at this Home milestone was `9409518`. Later native
  Library installation evidence is recorded in `native-library-contract.md`.
  Device: iPhone19,4, iOS 27.1 (24A94425), inner display, landscapeRight,
  2853 × 2007 screenshot pixels. Screenshot inspection confirms native Settings
  below the status items, New/Open/Library grouped near the bottom, no duplicate
  web action controls, and recovery/recent content clear of the native strip.
  Local evidence: `/tmp/prelude-native-home-installed-duo.png`.
- This verifies launch and one physical layout only. Fold/unfold, other
  orientations/resizing, accessibility, and integrated picker/editor interactions
  remain unverified on the physical device.

## Decision and scope

The agreed end state is a **native application interface throughout iOS and
iPadOS**, with React/D3 retained for the diagram canvas and shared TypeScript
application logic. All app buttons, navigation, toolbars, menus, panels, dialogs,
forms, and non-canvas screens become native. This includes Home, Settings,
Library, element/type/connection/process editing, Problems, and export controls.
Do not migrate to React Native to accomplish this; build native presentation
through the existing Swift/Capacitor shell.

The diagram drawing, layout, pan/zoom, selection, and direct manipulation remain
in the web canvas. Action buttons and popovers associated with the canvas are
also part of the native UI migration, even when they visually float over it.
Canvas hit regions may report selections and anchors to native presentation;
they are not an exception allowing HTML forms or toolbars to remain permanently.

Preserve one authoritative document model, validation path, undo history, and
navigation decision path. Native presentation sends typed intentions to that
shared application layer and receives state snapshots. Do not copy business
logic into Swift. Desktop and browser retain their React UI.

The first deliverable is **Home's New, Open, Library, and Settings actions** on
iPhone and iPad. The native system decides their layout in each orientation and
window size. The recent-diagram shelf and recovery UI stay in React temporarily.
The diagram editor and other pages keep their current controls during this
milestone. These are migration stages, not exceptions to the final native scope.

Success means replacing Home's manually positioned side strip with real
system-managed controls, not reproducing its CSS coordinates in Swift. The
system's presentation may differ from the current circular Settings button.
Retain the existing web controls as the fallback and for desktop/browser use.

## Repository facts to preserve

- `ios/App/App/SceneDelegate.swift` constructs `PreludeNavigationController`
  with one `PreludeViewController` child. Changing `Main.storyboard` does not
  change the running controller hierarchy.
- `PreludeViewController` registers app-local Capacitor plugins in
  `capacitorDidLoad`, forwards trackpad pinch, reports reserved regions, and
  participates in the native keyboard-menu responder chain.
- `PreludeMenuPlugin.swift` implements the keyboard menu. Its commands reach
  `AppMenuBridge.tsx`, then `runMenuCommand` replays the corresponding key into
  the active page. Preserve this existing behavior.
- `Home.tsx` owns `handleNew`, `handleOpen`, recovery, and route changes. Its
  keyboard handler already refuses commands while a file-error dialog is open.
- `src/utils/desktop.ts` is the renderer's only entry point to platform APIs.
  Keep Capacitor imports and plugin calls inside `src/platform/`.
- Home currently uses `useBarStrip`, `useStatusBand`, a custom `HomeStrip`, and
  safe-area utilities. Its 4-point horizontal inset and 32-point bottom minimum
  remain fallback styling; native mode must not reuse those measurements.
- `capacitor.config.ts` sets `contentInset: "never"`. The web UI is full-screen
  and already manages its safe-area spacing. Do not globally turn automatic
  scroll-view insets on to solve the new bars.
- `App.tsx` uses `HashRouter`. React remains the routing authority; do not
  introduce an independently navigable UIKit stack for the web routes.
- The Xcode project explicitly lists Swift source files. New native files need
  file references and membership in the Sources build phase.
- The project deployment target is iOS 15. Gate newer APIs with availability
  checks; do not raise the deployment target as part of this change.

## Architecture

The detailed contracts and Tasks 0–4 below implement the first Home-controls
milestone. They do not by themselves complete the full native UI. Later
milestones must receive equally concrete contracts and file ownership before
their implementation agents start.

### Native container and ownership

Create a `PreludeNavigationController` containing the existing
`PreludeViewController` as its only content controller. Instantiate this hierarchy
in `SceneDelegate`. Use navigation/toolbar items owned by that navigation
controller. Do not create a free-floating `UIToolbar` or position `UIButton`
instances over the web view.

For the first milestone, keep the navigation controller in place for the session. Show its Home items
only while a live renderer-owned Home session is active. On other routes, hide
and clear the native bars so the existing renderer UI keeps working. Do not push
or pop native controllers in response to React route changes. Disable any native
back behavior that could bypass React's document guard.

Preserve status-bar appearance forwarding, menu validation, scene URL delivery,
native file-picker presentation, plugin registration, and pinch forwarding.
Check these explicitly after changing the root controller.

Use system items with accessible titles and SF Symbols, initially:

| Command | Title | Symbol candidate |
| --- | --- | --- |
| `new` | New Diagram | `plus` |
| `open` | Open | `folder` |
| `library` | Library | `square.grid.2x2` |
| `settings` | Settings | `gearshape` |

New/Open/Library form the main group; Settings is a separate group. Task 0 proved
New/Open/Library in the content controller’s `toolbarItems` and
Settings alone in `navigationItem.trailingItemGroups` (iOS 16+, with
`rightBarButtonItem` on iOS 15). These are the recommended placements to
freeze. Use system grouping, spacing, and overflow priorities. Do not promise a
specific bottom-corner location or implement one with offsets. Check symbol and
API availability against the installed SDK and deployment target.

### Typed bridge contract

Put the following public types in `src/platform/types.ts`. These are the
contract for the implementation tasks; changes require updating this plan before
dependent tasks start.

```ts
type HomeControlCommand = "new" | "open" | "library" | "settings";

interface NativeHomeControlsState {
  enabled: HomeControlCommand[];
  appearance: "light" | "dark" | "system";
}

interface NativeContentInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface NativeHomePresentation {
  active: boolean;
  insets: NativeContentInsets;
}

interface NativeHomeControlsSession {
  presentation: NativeHomePresentation; // initial acknowledged snapshot
  update(state: NativeHomeControlsState): Promise<NativeHomePresentation>;
  dispose(): Promise<void>;
}

interface NativeHomeControlsCallbacks {
  onCommand(command: HomeControlCommand): void;
  onPresentation(presentation: NativeHomePresentation): void;
}

// Optional PlatformBridge method, following the exportDocument capability pattern:
mountHomeControls?(
  state: NativeHomeControlsState,
  callbacks: NativeHomeControlsCallbacks,
): Promise<NativeHomeControlsSession | null>;
```

Expose capability and operation wrappers from `src/utils/desktop.ts`. Missing
support returns `null`; no renderer code checks a platform name or user agent.
The method's presence permits an attempt, but **only an acknowledged `active`
presentation permits hiding the web controls**. A renderer running in an older
native shell must fall back normally when the plugin is unavailable.

Add `src/platform/preludeHomeControls.ts` and
`ios/App/App/PreludeHomeControlsPlugin.swift`. Native wire methods:

- `activate({ ownerId, revision, state })` returns the applied presentation.
- `update({ ownerId, revision, state })` returns the applied presentation.
- `deactivate({ ownerId })` is idempotent and only removes that owner's controls.
- `command` event carries `{ ownerId, id }`.
- `presentation` event carries `{ ownerId, revision, active, insets }`.

Use a new opaque owner ID per mounted Home session. Keep revisions monotonically
increasing within that session. The bridge owns these details, subscription
ordering, and cleanup; React consumers only see the public session interface.

Register listeners before activation. Serialize mutations, apply UIKit changes
on the main thread, ignore stale revisions, and ignore cleanup from an owner
that no longer owns the bars. If a pending activation completes after Home has
unmounted, dispose that session immediately. React StrictMode's setup/cleanup
cycle must not leak bars or duplicate commands. On web-content reload or
termination, clear native ownership and items; the next renderer must reacquire.
Ensure the existing Capacitor web-view navigation delegate is not replaced just
to add lifecycle observation.

Validate command IDs, appearance, ownership, revisions, and finite nonnegative
insets at the boundaries. Never accept arbitrary selectors, JavaScript, paths,
or URLs through this API. A disabled command must be rejected both by native
presentation and by the renderer action handler.

### Task 1 frozen wire and lifecycle details

The public Home types above are unchanged. Their renderer exports, plus
`canMountHomeControls()` and `mountHomeControls(state, callbacks)`, are available
through `src/utils/desktop.ts`. The predicate checks method presence, allowing
an acquisition attempt; it does not promise active native presentation. No new
capability-record field, host-name branch, Electron IPC, or CSP change is needed.

The exact wire interfaces are exported from
`src/platform/preludeHomeControls.ts`: `HomeControlsMutation`,
`HomeControlsDeactivation`, `HomeControlsPresentation`, `HomeControlsCommand`,
and `PreludeHomeControlsPlugin`. Register the app-local Swift plugin as
**`PreludeHomeControls`**. All methods are promise methods; listener names are
exactly **`command`** and **`presentation`**. A native deactivation resolves with
no payload. No wire fields are optional, and payloads have no extra keys:

```ts
interface HomeControlsMutation {
  ownerId: string;
  revision: number;
  state: NativeHomeControlsState;
}
interface HomeControlsDeactivation { ownerId: string }
interface HomeControlsPresentation {
  ownerId: string;
  revision: number;
  active: boolean;
  insets: { top: number; right: number; bottom: number; left: number };
}
interface HomeControlsCommand { ownerId: string; id: HomeControlCommand }

// activate and update both return HomeControlsPresentation (not a wrapper).
// presentation events use the same envelope; command events have no revision.
```

[Shared JSON fixtures](fixtures/native-home-controls.json) exercise these exact
payloads through the TypeScript adapter and can be loaded by native tests. The
sample insets come from the accepted proof; they are not layout constants. JSON
does not represent NaN or infinity; boundary tests also cover these raw JS values.

Validation on both sides is strict: owner IDs are UUID v4 strings (case
insensitive), revisions are positive integers no larger than
`9007199254740991`, enabled is an array of zero to four **distinct** command IDs,
and appearance is exactly `light`, `dark`, or `system`. Enabled order has no
presentation meaning; native uses the fixed New/Open/Library grouping and
Settings placement. Insets must contain exactly four finite, nonnegative
numbers, including for an inactive snapshot. Fractional CSS values are valid.
An inactive snapshot's insets are ignored by Home; the fixtures use zeros.
Unknown commands and malformed events are dropped without invoking callbacks.
Invalid caller state rejects before changing ownership or enqueueing mutations.

Ownership and serialization rules for the Swift implementation:

1. Validate the complete request before changing native state. `activate` has
   revision **1** and establishes its owner on the main thread, replacing any
   earlier owner. Each `update` must match the current owner and have a revision
   strictly greater than the last applied revision; the adapter sends 2, 3, …
   without gaps. Do not apply stale/equal revisions or updates from another
   owner. Reject invalid requests with `INVALID_ARGUMENT`, obsolete owners with
   `STALE_OWNER`, and obsolete revisions with `STALE_REVISION`; do not return a
   successful snapshot for another owner/revision. Native promises rejecting
   with `UNIMPLEMENTED` or `UNAVAILABLE` must not have acquired ownership or
   applied bars. An unsupported native presentation may instead acknowledge
   `active: false` with its matching owner/revision. An inactive presentation
   keeps ownership available for updates/events but hides/clears Home items;
   do not leave native buttons visible alongside the web fallback.
2. Replies to both mutation methods echo the **requested** owner/revision and
   contain the applied presentation. They are acknowledgements, not acceptance
   of future work. Defer `active: true` until bars and the real web viewport have
   settled. Reject/defer startup zero dimensions and the transient default
   980-CSS-pixel viewport. Derive totals from
   `content.view.safeAreaLayoutGuide` converted into the full WKWebView;
   never add bar dimensions or divide by DPR. Use Task 0's viewport ratio checks
   and a fixed native-owned measurement expression, with no renderer script input.
3. Every asynchronous viewport/layout completion must recheck the current
   owner, revision, and layout generation **before** publishing or resolving.
   Discard an older layout probe. For a given revision, publish snapshots in
   layout order and suppress duplicates. Resolve each mutation with its settled
   snapshot **before** emitting presentation events for that revision. Such
   events must be at least as new as the reply sample. If bridge delivery puts
   an event ahead of the promise continuation, the adapter buffers it and lets
   it supersede the reply. No duplicate event for the initial reply is required.
   Presentation events always use the current applied revision, even when only
   geometry changes. A state-only update must still return the new revision.
4. `deactivate({ ownerId })` is idempotent and only hides/clears items, appearance
   overrides, and ownership if that owner is still current. It must invalidate
   that owner's pending layout work before resolving. A delayed cleanup for an
   older owner cannot alter the new owner's bars. Native validates UUID syntax
   even for deactivation. It does not retain or replay command events: emit only
   an enabled command for the live owner at the time of a native tap.
5. Serialize native state changes on the main thread without blocking it while
   awaiting viewport measurement. If replacement, deactivation, web navigation/
   reload/termination, or scene/controller teardown cancels pending work, reject
   affected mutation promises with `STALE_OWNER` (or `STALE_REVISION` when
   superseded by a newer update). Clear ownership/items on web reload or
   termination without replacing Capacitor's navigation delegate. Invalidate
   pending probes so they cannot resurrect bars. A still-live renderer must be
   told about lost presentation with an `active: false` event carrying the last
   owner/revision before ownership is cleared. Never leave acquisition pending
   forever when its controller/viewport can no longer become ready.

Adapter/session behavior for the React owner:

- Each bridge instance owns one transport queue shared by all Home sessions.
  Both listeners are awaited before activation. Every activation, update, and
  deactivation runs in queue order. Starting a new valid acquisition immediately
  retires the previous owner and queues its cleanup before the new activation.
  Late replies/events cannot change a retired session. An invalid acquisition
  does not retire the current session.
- `session.presentation` is an isolated **initial** acknowledged snapshot.
  `update` returns a new snapshot, and changed snapshots after acquisition also
  call `onPresentation`. Identical snapshots are suppressed for callbacks.
  Events during a mutation are buffered until that exact acknowledgement is
  validated; latest buffered layout wins. Stale/future revisions are ignored in
  events; a wrong owner/revision or malformed **reply** fails the mutation.
  Queued updates each receive their own applied acknowledgement in order;
  intermediate revisions are valid native states. Input/output objects are
  copied so caller mutation cannot change queued or internal state.
- A valid `active: false` acknowledgement returns a live session, keeps web
  fallback, and can later receive a settled active event. Missing/unsupported
  plugins, rejected activation, or invalid activation replies return `null`
  **after cleanup**. Failed updates retire the session, signal inactive fallback
  once (unless already disposed), attempt cleanup, and reject; the caller must
  handle the rejection and retain/restore web controls.
  A runtime without `crypto.randomUUID` also returns `null` before acquisition.
- Commands are delivered only after acquisition, while acknowledged active,
  enabled, and with no activation/update pending. Native taps never invoke key
  replay. Home must additionally check its synchronous busy/modal ref at action
  dispatch. Callback exceptions cannot interrupt transport cleanup.
- `dispose()` suppresses callbacks synchronously, skips queued updates, waits
  for any in-flight native mutation, then deactivates that owner and attempts
  every listener removal. It is idempotent and returns the same promise even
  after failure. All failed acquisitions remove any acquired handles and, if
  activation was attempted, deactivate even when activation rejected. Native
  cleanup failures reject after attempting every removal. Unsupported cleanup
  is ignored only when activation itself rejected with `UNIMPLEMENTED` or
  `UNAVAILABLE`, which guarantees no native acquisition; it is **not** ignored
  after successful activation. A cleanup error blocks that immediate owner
  replacement attempt; it must not be mistaken for supported inactive mode.
- The frozen mount API has no cancellation handle until it resolves. If Home
  unmounts during acquisition, its hook records cancellation, ignores callbacks,
  and disposes the returned session immediately when the promise settles.
  A replacement mount also retires a pending acquisition, which cleans up a late
  activation before resolving `null`. There is deliberately **no activation
  timeout**: abandoning the promise could leave bars orphaned after late success.
  A broken plugin that never settles a call blocks subsequent transport work;
  Task 2 must honor the pending-call lifecycle rules above. No device testing is
  claimed by the platform unit tests.

### One implementation of each action

Add `useNativeHomeControls` to manage the session and return the current native
presentation. Home supplies the callback and current enabled state. Refactor
Home's action wiring into a local dispatcher so DOM buttons, native taps, and
keyboard shortcuts invoke the same existing functions.

The keyboard menu can keep using its existing key replay: the Home keyboard
handler reaches that same dispatcher. Native toolbar taps use the typed callback
directly; do not add another key replay or a second file-opening implementation.
No changes to the global menu model are needed for this milestone.

Block commands while a Home error modal is open or a document-open operation is
pending. Use a synchronous ref guard as well as presentation state so fast taps
cannot start two document pickers before React renders. Restore availability
after cancellation/failure. Do not retain a queued command for a later route.

### One owner of spacing

Keep the web view extended to the content controller's full bounds. The native
session reports **total excluded edge distances in web-view CSS pixels**,
including safe areas and visible bars. These are not deltas to add to existing
safe areas. Use public UIKit layout guides and coordinate conversion; verify
the web-view point/CSS-pixel relationship rather than assuming a screen pixel
scale. Do not read status-symbol pixels or add device-specific constants.

The native prototype must demonstrate that the reported content rectangle clears
the system-managed bars in both horizontal and vertical layouts. The stock
safe-area guide may already include those bars; measure before adding anything.
Task 0 found the content controller’s `safeAreaLayoutGuide`, converted to the
full web view, already excludes managed bars. Do not add bar-frame dimensions:
the public toolbar bounds can span the whole window while its items float at an
edge. Wait for valid, settled web viewport dimensions before acknowledging an
active presentation; startup `about:blank` reports zero CSS dimensions. Derive
point-to-CSS ratios from the measured viewport, never `UIScreen.scale` or DPR.
See the evidence note for examples and unverified configurations.
Do not inspect private status-bar subviews.

While native Home is active, scope `--safe-top`, `--safe-right`, `--safe-bottom`,
and `--safe-left` to its root using the reported totals. Apply the existing
`safe-p*` utilities once to the shelf's scrolling wrapper; do not also pad the
root or add these values to `env(safe-area-inset-*)`. Preserve the inner ordinary
content padding. Home's modal layout should inherit these same scoped values.

Hide both the DOM rail and `HomeStrip` while native Home is acknowledged active.
Do not let `useStatusBand` reserve an additional band in that mode. Keep the
existing fallback layout intact when native mode is absent. Never change the
global safe-area variables or editor strip behavior for this Home-only feature.

Native layout events must update the presentation after rotation, folding,
window resizing, status-region changes, and bar visibility changes. Report the
settled layout after applying bars, and avoid emitting identical snapshots in
a loop. Returning to web controls must remove Home's native spacing overrides.

### Appearance and accessibility

Pass `useTheme().appearanceMode`, mapping System to UIKit's unspecified override
and Light/Dark to the corresponding explicit override. Apply it locally to the
native container. Do not force the currently resolved color in System mode: a
native override can feed back into the web view's `prefers-color-scheme` and
prevent it from following the next system change. Start with
system semantic materials and tint; custom palette matching is a separate
follow-up. Do not flatten system backgrounds or rebuild their shadows to copy
the current CSS look.

Give all native items titles, VoiceOver labels, identifiers, and accurate enabled
states. Verify keyboard navigation, Full Keyboard Access, large text, reduced
transparency, and increased contrast. Existing web tooltips and shortcut strings
remain available on the fallback; native bars use platform affordances.

## Sol subagent task sequence

Do not start implementation agents merely to produce this plan. When execution
is requested, resolve the intended Sol model from the live orchestration catalog
and use the requested model/options explicitly. Do not silently substitute a
different Sol generation. Give each task this document plus `AGENTS.md` and
`CLAUDE.md`.

Use isolated worktrees for implementation agents. A worktree starts from committed
parent state, so commit the approved plan and contract before launching dependent
tasks. Preserve `423473a`; do not rebuild from `develop` and lose the existing
Duo work. Feature PRs target `develop`.

### Task 0 — native feasibility and geometry, sequential

Brief: Prove a navigation-controller-owned Home bar works around the existing
Capacitor controller, using the installed SDK and a Duo simulator or device.

Owned files: native container prototype, `SceneDelegate.swift`, and relevant
native controller/project changes in an isolated prototype worktree. No renderer
redesign. Prototype items may use temporary test callbacks, but do not ship them.

Return a short implementation note with the exact public APIs and availability,
item placements, whether safe-area layout includes the bars, coordinate examples,
screenshots of vertical/horizontal bars, and any impact on file pickers, keyboard
menus, or pinch. Verify the shell can hide its bars and restore the old layout.
Update this plan if the evidence requires changing its geometry contract.

Gate: do not launch parallel native and renderer implementation until the parent
accepts this technical result and freezes the contract. This is an internal
engineering gate, not a requirement to ask the user for another approval.

### Task 1 — platform contract and session transport, sequential

Owned files: `src/platform/types.ts`, new `preludeHomeControls.ts`,
`capacitorBridge.ts`, `src/utils/desktop.ts`, and platform bridge tests. Change
Electron/web bridges only if needed for the optional capability; add no Electron
IPC or privileges. This task owns the wire contract and subscription adapter.

Implement the types and session lifecycle above, including unsupported-plugin
fallback, command validation, monotonic revisions, listener-before-activation,
and safe cleanup. Mock the native plugin for tests. No Home UI edits and no Swift
UI implementation.

Return commit SHA, exported API, tests, and known integration assumptions. Merge
or cherry-pick this contract commit into the common implementation base before
Tasks 2 and 3 begin.

### Task 2 — UIKit presentation, parallel with Task 3

Owned files: `SceneDelegate.swift`, `PreludeNavigationController.swift`,
`PreludeHomeControlsPlugin.swift`, the required changes in
`PreludeViewController.swift`, and `App.xcodeproj/project.pbxproj`. Own any native
test files/target changes as well. Do not edit TypeScript platform files or Home.

Implement Task 0's proven hierarchy, the agreed wire contract, grouping,
appearance, state validation, lifecycle cleanup, and total-inset reporting.
Register the plugin explicitly. Keep native state per controller/scene rather
than adding another process-global singleton. Preserve all existing plugins and
the keyboard-menu responder chain.

Validate native compilation, activation/deactivation, disabled actions, changing
owners/revisions, and geometry. Add focused native tests where practical; if
there is no native test target, provide a small XCTest target for the isolated
state/validation logic rather than claiming Vitest exercises Swift. Device
layout and UIKit interactions still need the manual matrix below.

### Task 3 — React Home integration, parallel with Task 2

Owned files: `src/hooks/useNativeHomeControls.ts` and its tests,
`src/pages/Home.tsx`, and `src/pages/Home.test.tsx`. Own any narrowly needed
Home-local styling. Do not modify the editor, global menu, platform contract, or
native files.

Implement session acquisition, acknowledgement-driven fallback, the shared Home
dispatcher, modal/busy guards, appearance updates, and scoped insets. Keep the
existing corrected Home controls as fallback. Validate using a mocked session,
including delayed activation, unmount/remount, StrictMode, failure, and layout
updates. Ensure New/Open/Library/Settings still do what their current DOM buttons
do. Do not hide recent files or recovery controls.

### Task 4 — integration and device verification, sequential

The parent integrates Tasks 2 and 3, resolves only integration conflicts, and
runs the full checks. One designated integrator reconciles `CHANGELOG.md`, updates
README developer instructions if needed, and owns the final evidence report. Each child
commit that changes user-visible behavior must include its own concise changelog
entry under the required section; isolated-worktree conflicts are reconciled by
the integrator into a single nonduplicative final entry. Do not omit changelog
entries from commits to avoid conflicts.

Install and test only from the integrated checkout. Multiple agents must not
install competing builds on the same phone. Keep generated build output outside
version control. Record exact build SHA, device/OS/orientation, checks, and any
untested matrix cells. A final independent Sol review should inspect the complete
diff for lifecycle races, duplicate commands, spacing regressions, and security
boundary violations before the parent reports completion.

Every implementation handoff must include: commit SHA, owned files changed,
contract deviations, checks run with results, unresolved issues, and whether
physical-device testing was performed. Children return to the parent; they do
not merge PRs, monitor CI, or start broader migrations.

## Acceptance and verification

**Simulator first (user direction, 2026-10-23):** Use simulators for routine
builds, production-root interaction checks, screenshots, keyboard/forms,
navigation, appearance, rotation, and compact/wide layouts. Passing model tests
alone does not verify the rendered native interface. Keep physical Duo testing
for later device-specific fine tuning and the final checks that simulators
cannot establish; do not interrupt ongoing implementation for repeated device
unlock/install requests. Record simulator and hardware evidence separately.


Automated checks, narrow first:

```sh
bun run test -- src/platform/capacitorBridge.test.ts
bun run test -- src/hooks/useNativeHomeControls.test.ts src/pages/Home.test.tsx
bun run build
bun run test
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer bun run sync:ios
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild \
  -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath /tmp/prelude-native-home-build build
git diff --check
```

Run the new Swift tests through `xcodebuild test` with their actual scheme and an
available simulator destination. Discover physical devices before device builds;
do not hard-code a user's device identifier in repository scripts or docs.

Required automated cases:

- No plugin, rejected activation, or `active: false` keeps the DOM controls.
- An active native session removes both DOM action presentations and preserves
  the recent/recovery shelf.
- Exactly one handler runs per native tap; malformed, disabled, stale-owner,
  stale-revision, and post-unmount events do not run actions.
- Rapid Open taps present one picker; cancellation/errors restore availability.
- Error modal visibility blocks native, DOM, and keyboard action dispatch.
- Late acquisition after unmount disposes itself; cleanup of session A cannot
  remove session B. Repeated updates do not accumulate listeners.
- Layout changes replace total insets, do not add them repeatedly, and clear on
  fallback/unmount. Theme changes update appearance without remounting the UI.
- Native payload parsing and ownership state reject invalid inputs.

Manual matrix:

- Duo outer display: portrait and both landscape orientations.
- Duo inner display: portrait and both landscape orientations, including live
  fold/unfold transitions while Home is open.
- Conventional iPhone: portrait and landscape; simulator is sufficient if no
  physical device is available, and the evidence must say so.
- iPad: portrait, landscape, compact/resized windows, and keyboard attached.
- Light/dark/system appearance; large text, VoiceOver, increased contrast, and
  reduced transparency.
- Launch and reload; open/cancel/error; New; Library; Settings; return Home;
  repeated navigation; background/foreground; open native picker then rotate.
- Editor entry/exit preserves the existing toolbar, file export, dirty-document
  guard/recovery, menu commands, and touch/trackpad pinch.
- Desktop and browser still expose their existing controls.

Confirm that all four actions are accessible, whether directly or through native
overflow; controls do not overlap status items or clip at screen corners; content
is not inset twice; no empty header/footer remains when native bars are hidden;
and no stale Home command can act on a diagram. Compare with a genuine
system-managed bar, not a hand-chosen pixel offset. Do not claim all poses work
from one landscape screenshot.

## Required milestones after Home controls

These milestones complete the agreed native interface. They are required work,
implemented incrementally rather than bundled into the first Home prototype.

1. **Shared application services and screen state.** Inventory every interactive
   React component and record its native replacement, commands, state, guards,
   and acceptance checks. Extract page-local business operations needed by native
   screens into shared TypeScript services/hooks. Define feature-specific,
   versioned snapshots and commands with document/session IDs and revisions.
   Keep validation and undo in one place. Establish one navigation coordinator:
   native Back/Done requests a transition, the existing unsaved/draft guard
   approves or cancels it, and native presentation follows the acknowledged
   route. Do not let a UIKit stack and React Router advance independently.
2. **Editor controls and panels.** Migrate Undo/Redo, Save, modes, selection and
   process action bars, view/zoom controls, Problems, export controls, and
   navigation. Reflect real enabled/checked/dirty state from the shared model.
   Replace canvas action buttons and popovers with native controls anchored to
   typed canvas geometry; include coordinate conversion, rotation, pan/zoom,
   selection changes, and offscreen-anchor dismissal in their contract. Update
   clearance calculations before hiding DOM equivalents.
3. **Settings.** Replace the entire Settings presentation, including appearance,
   palettes, diagram style, color selection, and relevant platform settings.
   Use native controls bound to the existing persistence and theme services.
   Preserve live preview, cancellation semantics, defaults, and accessibility.
4. **Library and type editing.** Replace lists, search/filter controls, previews,
   detail views, fields, and create/rename/delete actions for element types and
   saved groups. Diagram previews may reuse the diagram renderer or exported
   images; the containing screen and controls are native. Keep library storage,
   validation, draft edits, and discard confirmation in shared services.
5. **Diagram editing sheets and dialogs.** Replace element, connection, process,
   template, group-save, and color dialogs; confirmations; error presentation;
   and export options. Each feature needs a typed draft/commit/cancel contract,
   validation feedback, and exactly one undo transaction per accepted operation.
   Complex diagram-specific forms are included, not permanent React exceptions.
6. **Complete Home and recovery.** Replace the remaining recent-diagram shelf,
   empty states, recovery list, and related actions with native presentation.
   Reuse existing diagram preview generation, bookmarks, and recovery services.
   Verify restore/discard and missing-file behavior without duplicating storage
   logic in Swift.
7. **Full-app integration and fallback audit.** Verify every inventoried control
   has its native replacement on supported Apple shells; no DOM toolbar, form,
   dialog, or app button remains exposed in the normal native UI. Exercise
   complete document workflows and transitions across all screens, including
   failure/recovery and keyboard access. Keep web presentation available for
   desktop/browser and explicitly unsupported native-shell versions. Remove
   obsolete Apple-only positioning workarounds only after their replacement is
   verified; do not remove the desktop/web controls.

The user requested direct implementation without subagents. Continue each
milestone in the parent checkout, freezing the TypeScript/Swift contract and
shared-service changes before native presentation. Use the simulator for routine
interaction and layout verification; reserve physical devices for final tuning.
Do not encode the whole application as a generic JSON-to-native-UI framework.

### Direct implementation recovery milestone

The three interrupted tasks have been recovered and completed:

- `4266102`: Library preserves pending input after stale/rejected edits and
  exposes Retry/Discard recovery for oversized or unsent input.
- `65ff4e0`: native Settings sections, renderer PNG previews, color and preset
  sheets, with validated input and safe presentation/dismissal sequencing.
- `ac759eb`: native element, connection and process forms, including live
  connections, pending-text recovery, stale Escape, and process reordering.

The integrated build passed all 54 native simulator tests, the production build,
and all 1,545 JavaScript tests. The production simulator workflow creates and
undoes/redoes an element, connects two elements, then creates, reorders, saves,
reopens and deletes a process. Settings verification includes nested color
Cancel returning to its preset, preset Save/removal and navigation back Home.
Only one shared Xcode build cache is used; no physical-device work was required.

Full native UI migration remains incomplete. Next surfaces are editor toolbars,
selection/process bars, Views/Problems/export panels, type/template/group sheets,
Home recent/recovery/error presentation, and canvas-attached action buttons.
Keep the full inventory and fallback/accessibility audit as completion criteria.

## Sources and API verification

- [Apple: Raise the bar with iPhone Duo](https://developer.apple.com/videos/play/tech-talks/111462/)
  explains container-managed bars, grouping, overflow, and pose adaptation.
- [Apple: Designing for iPhone Duo](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo)
  describes the system presentation and control placement.
- [Capacitor: iOS Plugin Guide](https://capacitorjs.com/docs/plugins/ios)
  documents Swift plugins, typed calls, and event listeners.
- Check the installed UIKit headers under
  `/Applications/Xcode.app/Contents/Developer/Platforms/iPhoneOS.platform/Developer/SDKs/`
  for exact API spelling and availability. Do not invent APIs from descriptive
  names in this plan. The native layout prototype is required because wrapping
  the existing controller changes safe-area and responder-chain behavior.
