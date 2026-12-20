# Agent Instructions for Prelude

These instructions apply to every agent working in this repository, and the
rules in them are mandatory for automated changes. `CLAUDE.md` only imports
this file; keep everything here.

## Project Overview

Prelude is an augmented N2 Diagram Editor: an Electron desktop application for
creating, editing, viewing, and exporting N2 (Design Structure Matrix) diagrams
used in multidisciplinary design optimization. It is licensed under Apache-2.0.

`PRODUCT.md` records who Prelude is for and what a redesign may not change —
above all, that the diagram stays faithful to the paper's notation. `DESIGN.md`
records the visual system as built: its tokens, type, and named rules (ink
navigation columns, theme-following plates on the canvas, one solid key for the
current tool, monospace only for code). Read both before changing how anything
looks, and keep `DESIGN.md` true when a rule changes.

## Build System

### Requirements

- Bun 1.3.14 (the package manager and script runner)
- A current Node.js installation for the Electron development launcher
- macOS code-signing credentials only when producing a signed macOS package

### Install

```bash
bun install
```

### Development

```bash
bun run dev
```

`scripts/dev.mjs` installs Electron's on-demand binary when necessary and
removes `ELECTRON_RUN_AS_NODE` before starting `electron-vite`. Do not bypass
this script when testing the desktop application.

### Build, package, and test

```bash
bun run build                         # TypeScript check and production build (desktop)
bun run test                          # Full Vitest suite
bun run test -- src/path/File.test.tsx # One test file
bun run package                       # Build platform installers with electron-builder

bun run build:web                     # Renderer-only build to dist/ (web and iPadOS)
bun run dev:web                       # Vite dev server for the web target
bun run sync:ios                      # build:web, then copy the bundle into ios/
bun run open:ios                      # Open the Xcode project
bun run testflight [tag]              # Upload a release tag to TestFlight and its Beta group
```

There are two build targets over one `src/`: `electron.vite.config.ts` for the
desktop app and `vite.config.ts` for the web/Capacitor bundle. Building or
testing one never touches the other's output.

The public website is a third, separate project in `website/` with its own
`package.json` and lockfile. Nothing at the repository root installs, builds, or
tests it, and it depends on nothing in `src/`.

```bash
cd website
bun install
bun run start                         # Docusaurus dev server
bun run build                         # Static site into website/build
bun run typecheck
```

Building and running the iPadOS app requires a full **Xcode** install, not just
the Command Line Tools. Capacitor 8 resolves native dependencies with Swift
Package Manager, so CocoaPods is not needed.

iOS builds reach TestFlight from this Mac only; no workflow publishes them.
`bun run testflight` checks the newest release tag (or the one named) out into a
temporary worktree, archives it with build number `git rev-list --count <tag>`,
and uploads it with an App Store Connect API key (Admin role, so xcodebuild can
create the cloud-managed distribution certificate). It then waits for App Store
Connect to process the build, sets TestFlight's "What to Test" to the tag's
`CHANGELOG.md` section, adds the build to the external **Beta** group (testers
join through its public link), and submits it for Beta App Review. Internal
testers get every build without review. The key lives outside the repository:
`~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8` and
`~/.appstoreconnect/prelude.json` (`{"keyId": "…", "issuerId": "…"}`), or
`ASC_KEY_ID`, `ASC_ISSUER_ID`, and `ASC_KEY_PATH`.

- `--dry-run` signs an IPA without uploading it.
- `--no-beta` uploads without handing the build to the Beta group.
- `--group=<name>` hands it to another external group.
- `--distribute-only` builds nothing: it hands the tag's newest upload to the
  group. Use it when the upload went through but processing or distribution
  did not finish. It is safe to re-run; a build already under review is left
  alone.

`bun run package` requires valid code-signing configuration for signed macOS
artifacts. Do not modify generated `out/` or `release/` files by hand.

## Code Organization

```
electron/
├── main.ts          # Main process, window policy, native IPC handlers
└── preload.ts       # Narrow contextBridge API exposed to the renderer

src/
├── components/      # React UI components and colocated tests
├── context/         # Diagram, theme, and diagram-style React contexts
├── data/templates/  # Built-in element types bundled into the app (one JSON per type)
├── pages/           # Home, N2 editor, Library (types and groups), and Settings routes
├── platform/        # Host bridges (electron, web) behind one capability record
├── utils/           # File, export, style, and desktop bridge helpers
└── types/           # Renderer-side Electron API declarations

ios/                 # Capacitor iPadOS shell (generated; Info.plist is hand-edited)
website/             # Docusaurus landing page and documentation (separate project)
scripts/             # Development helpers
build/               # Application icons and packaging resources
```

`mdo-n2` is a published npm dependency that supplies the N2 data model, input
validation/conversion, layout, SVG rendering, and export helpers.

## Architecture and Security Boundaries

### Renderer

- React 19, TypeScript, Tailwind CSS 4, D3, and React Router render the UI.
- `N2Diagram` owns D3 zoom/pan through refs; shared diagram state lives in
  `DiagramContext`.
- Diagram JSON is validated with `mdo-n2` before conversion to `N2Data`.
- Keyboard shortcuts come from `src/utils/shortcuts.ts`: `isActionChord` to
  match one, `formatActionShortcut`/`formatKey`/`actionKeyLabel` to name one.
  Never write ⌘ or Ctrl into a label — the same build ships to both keyboards,
  so a hard-coded symbol is wrong on one of them. `isActionChord` requires the
  modifiers not asked for to be absent, which is what keeps ⌘H and ⇧⌘H apart.
- Every `<button>` carries a `title` saying what it does, with its shortcut
  where it has one. `src/tooltips.test.ts` parses the components and fails on
  one without, or one that can come out empty. `TooltipLayer` draws the tip
  from that `title`; the host's own never shows on iPadOS and is slow on macOS,
  so don't rely on it or build a second tooltip mechanism.
- Before binding a chord, check `electron/menu.ts` and the macOS system
  shortcuts. A menu accelerator is consumed before the renderer sees the key,
  so ⌘H (Hide) reaches the page on Windows and Linux and never on macOS.

### Electron

- The renderer is sandboxed with context isolation and no Node integration.
- The renderer must use `src/utils/desktop.ts`; it must never access Node or
  Electron modules directly, and never read `window.electronAPI` itself.
- `src/platform/` resolves the active host once and hands back a
  `PlatformBridge`. `src/utils/desktop.ts` re-exports that bridge's operations,
  so `desktop.ts` remains the single door the rest of the renderer knocks on.
- Branch on capability, never on host: use `hasFileStorage()` and
  `canAutoUpdate()` rather than asking whether this is Electron. Adding a host
  means writing one bridge, not revisiting every call site.
- File operations reject with `PlatformUnsupportedError` where `fileStorage` is
  false, so a missing guard fails loudly instead of silently dropping a save.
  Update operations stay inert instead, because the UI already renders an
  `unsupported` state for them.
- `fileStorage` and `nativeFileDialogs` are separate capabilities, because a
  host can have one without the other. On iPadOS `saveDialog` still rejects:
  an export picker can only place a file that already exists, so it cannot name
  a location up front. Such hosts implement `exportDocument`, which chooses and
  writes in one step; guard with `canExportDocuments()`.
- The `appIcon` capability says how far a light/dark icon choice reaches.
  `"installed"` is iPadOS (`setAlternateIconName`) and a packaged macOS app
  that can write its own bundle, where `electron/installedIcon.ts` sets a
  custom icon through `NSWorkspace.setIcon` — an `Icon\r` file and a Finder
  flag beside `Contents/`, as Get Info does. `"running"` is everything else:
  `app.dock.setIcon` and `win.setIcon` last only until quit. The main process
  decides and hands the preload the answer as a launch argument, because
  capabilities are read synchronously. Never write into `Contents/`: it is
  sealed by the code signature. Never clear a custom icon at launch either —
  it may be one the user pasted. On iPadOS an alternate set ships only if
  `ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES` in the Xcode project names it,
  and each set holds one appearance, so a choice of dark stays dark on a light
  Home Screen. `bun run brand` regenerates every icon from `assets/brand/`.
- Each host names its own app-data directory through `appDataDir()`, and
  `src/utils/appData.ts` is the only place that resolves a path inside it.
  Never rebuild one from `homeDir()` plus a literal — the hosts disagree on
  purpose, and the iPadOS answer is not even under the same root.
- On iPadOS a path's prefix says which root it belongs to: `appdata:` is app
  data under `Library`, `bookmark:` is a file outside the container, and no
  prefix is a user diagram under `Documents`. `resolvePath` splits the first two
  apart; a new file operation that formats its own `{ path, directory }` instead
  of calling it will silently read and write the wrong root.
- App data must stay out of `Documents`. File sharing exposes that directory and
  nothing else, so anything kept there can be deleted from Files — losing the
  whole type library to one swipe. `Library` is unreachable from the device and
  still included in backups. The corollary is that the store cannot be browsed
  on the device at all, so nothing may assume the user can inspect or repair it
  by hand.
- `appDataPath()` migrates a store left at the old dotted `~/.prelude` location
  on first use, once per session. It is a no-op wherever the legacy and current
  paths agree, which is every desktop install. Removing it strands the library
  of anyone upgrading from a version that predates the move.
- The iPadOS bridge reaches user diagrams under the app's `Documents` directory.
  Files outside it come from the system document picker
  and are identified by a security-scoped bookmark, not a path — a path to them
  is meaningless on the next launch. `isBookmark` decides which kind an
  identifier is; bookmarked files never touch the sandbox filesystem.
- Capacitor only auto-registers plugins listed in the generated
  `capacitor.config.json`, which `cap sync` fills from npm packages. An
  app-local plugin has to register itself in `capacitorDidLoad`, or the
  renderer is told it is "not implemented".
- Add native functionality through a narrow, typed preload API and an
  explicitly validated IPC handler in `electron/main.ts`.
- Preserve sender validation, user-mediated file selection, per-renderer file
  grants, app-data path restrictions, and the custom `prelude://` protocol.
- Do not weaken the CSP, Electron fuses, navigation policy, permissions policy,
  or code-signing requirement without an explicit security review.

### Web and iPadOS shell

- `index.html` carries the desktop CSP. `vite.config.ts` rewrites the CSP and
  viewport meta tags for the web/Capacitor bundle, so the shipped iPadOS policy
  is strictly tighter than the desktop one — it drops the `ws://localhost`
  entries the electron-vite dev server needs. The rewrite throws if either tag
  stops matching, because silently falling back would ship the looser policy.
- Keep the two policies separate. Widening `index.html` to suit the app shell
  widens Electron's policy too.

### Touch input

- `src/index.css` redefines Tailwind's `hover` variant to apply only under
  `html:not([data-pointer="touch"])`. Without a gate, iOS applies a `hover:`
  utility on first tap and leaves it stuck, so a hover hint reads as a
  selection. The gate is not `@media (hover: hover)`: that describes the
  primary input, and an iPad answers "none" for good, even while a Magic
  Keyboard's trackpad is hovering. Do not hand-write ungated `:hover` rules.
- `src/utils/inputKind.ts` is where the input in use is known: the last
  pointer event's `pointerType` (kept on `<html data-pointer>`), and whether a
  hardware keyboard has been used. Ask it — `lastPointerIsTouch()`,
  `hardwareKeyboardSeen()`, or the hooks in `src/hooks/useInputKind.ts` — and
  never a media query, for anything that has to be right on an iPad with a
  keyboard attached. `src/setup-tests.ts` resets it after every test.
- Prefer `pointerdown` over `mousedown` for outside-click dismissal. iOS does
  not reliably synthesize mouse events for a tap.
- Branch on `event.pointerType`, not on a media query, when a gesture needs a
  different path. That way an iPad with a trackpad still gets hover and a
  touchscreen Mac still gets taps. Mouse input should return early and leave
  the existing desktop behavior untouched.
- A long press on an element is the touch equivalent of Cmd+click, toggling it
  in the multi-selection. Mouse input returns early: starting a press timer for
  it would turn a slow ordinary click into a selection.
- In Edit mode a finger's tap selects, and `SelectionBar` carries the actions
  (Edit, Delete, Group, Partition, Save Group). A tap on the one selected
  element opens it; with several selected a tap toggles one; a tap on bare
  canvas clears the selection. A mouse click still opens the inspector at
  once. Whether a click was a finger's is read off the `pointerdown` before
  it, because not every engine gives `click` a `pointerType`.
- Never reveal a control from `mousemove` without checking
  `lastPointerIsTouch()`. After a tap WebKit sends the page a mouse move of
  its own; if a handler for it makes a clickable thing appear, the engine
  treats the tap as a hover and withholds the click. That is how the first
  tap in Edit mode used to do nothing but show a delete button.
- `ActionBar` is the plate both action bars sit on. It measures itself against
  the view pill (`[data-view-pill]`) and moves beside or above it; give a new
  bar that plate rather than positioning it by hand. Its width is set to
  `max-content` on purpose: hung from `left: 50%` and left to size itself, a
  fixed element is offered only half the window.
- The inspector's bottom edge is `var(--keyboard-inset)`, which
  `src/utils/keyboardInset.ts` keeps from the visual viewport. iPadOS draws
  its keyboard over the web view without resizing it, so anything pinned to
  the bottom of the window that must stay usable while typing needs the same.
- Tab focus on iPadOS is moved by `src/utils/tabFocus.ts`, installed where the
  `tabSkipsButtons` capability is true. WebKit there stops Tab only at text
  fields and has no setting for it (`tabFocusesLinks` is macOS-only). A
  component that traps Tab must `preventDefault()` it, which the walker
  respects.
- The `safe-p*` utilities set the padding of the edge they name, so each must be
  the only padding on that edge. A `px-`/`py-` on the same element is silently
  dropped — they lose on source order, not specificity — leaving the pane flush
  against the window. Put the real padding on a wrapper inside.
- The toolbar is centered in a band that stops short of the document chip and
  the view pill. When the strip does not fit, `Toolbar` moves buttons into a
  More menu in `OVERFLOW_ORDER`; the tools are not in that list on purpose,
  so the solid key for the current one never leaves the strip. Do not wrap it.
- Hit targets grow only where controls are free-standing (`.touch-roomy`, gated
  on `(pointer: coarse)`), and the gap grows with them. Do not apply this across
  dense lists — an expanded hit area overlaps its neighbours there, so the wrong
  row wins and mis-taps get worse, not better.
- Do not use `vi.useFakeTimers()` in `N2Diagram.test.tsx`. It corrupts
  d3-timer's cached clock for the rest of the file and the transition tests fail
  after it, even once real timers are restored.
- The on-canvas controls in `N2Diagram` are revealed by an svg-level
  `mousemove`, for a pointer that can hover. A finger gets none of the corner
  discs — they are on the selection bar — and only the "+": a tap
  (`pointerdown`/`pointerup` within a small slop) on bare canvas pins it at the
  nearest insertion point, with a 44px hit circle that is switched on only for
  touch. The pinned place is held in `touchGapRef`, outside the effect that
  draws the controls, because that effect runs again whenever the selection
  changes and the same tap also clears the selection.
- Pinch reaches the diagram two ways and both call the same
  `beginPinch`/`updatePinch`/`endPinch`: WebKit's `GestureEvent` for a pinch on
  the screen, and `window.__preludePinch`, which `PreludeViewController` calls
  for a trackpad pinch. iPadOS reports a trackpad pinch to UIKit only — web
  content is never told about it, and enabling Capacitor's `zoomEnabled` to
  compensate scales the whole interface rather than the diagram.
- The iPadOS menu bar is described in `src/utils/appMenu.ts` and drawn by
  `PreludeMenuPlugin.swift`. A command is replayed into the page as the key
  press it names, so the page's keyboard handler stays the only place a
  command is implemented — add a menu entry only for a chord a page already
  handles, and list the routes it works on. A command the page matches by
  physical key (⇧1 arrives as "!") names its `code` as well. The view pill's
  tooltips take their chords from this menu where `hasRendererMenu()` is
  true, so a chord changed here changes there too. The system matches a menu key
  equivalent before the web view sees the key, so a chord bound there and
  not replayed stops working. A system menu with a clashing chord has to be
  removed in `build(into:)`: Find claimed ⌘G and ⇧⌘G until it was.
  `setNeedsRebuild()` is lazy, so a print in `buildMenu` shows only the
  launch-time menu until the menu bar is next opened.
- Unsaved changes are guarded in two layers. `DocumentGuard` reports the
  dirty state to the host — Electron holds the window's close and asks with
  a native sheet (`electron/closeGuard.ts`) — and keeps a recovery snapshot
  per session under `recovery/` in app data, which Home offers back. Clear the
  snapshot only once changes are saved or discarded; a renderer that
  crashes or is ended by iPadOS leaves it for the next one.
- `SceneDelegate` constructs the root view controller in code and never loads
  `Main.storyboard`. Native subclasses must be named there; editing the
  storyboard alone compiles and ships but never runs.

### iPhone and iPhone Duo (disabled)

- Build, test and distribute for iPad only. Keep the phone presentation sources
  available for future work. The shared `HomeControlsTests` scheme selects the
  iPad checks and Vitest omits dedicated phone presentation suites.

- Phone-idiom devices (iPhone and iPhone Duo) use a native presentation layer:
  UIKit screens under `ios/App/App/Native*` (and `PreludeHomeControlsPlugin`),
  reached through typed transports in `src/platform/prelude*.ts`, acting on
  shared controllers in `src/application/*`. iPad, the desktop, and the web use
  the React presentation. `docs/plans/native-ui-completion.md` describes the
  layer.
- The decision is made in one place, `ios/App/App/PreludePresentationGate.swift`:
  every presentation plugin's `activate` asks it first and rejects as
  `UNAVAILABLE` off the phone idiom. The transports read that as "no native
  presentation", and a page hides its own controls only once a native surface
  has acknowledged that it is showing. Never check the device in a component.
  The menu bar, files, cloud, app icon, bars, and theme plugins are not
  presentation and stay available on every device.
- `DESIGN.md`'s material rules describe the desktop and iPad. The phone follows
  Apple's "Designing for iPhone Duo" guidance instead: content edge to edge,
  system-style controls in the Duo's side strip.
- For shared controller changes run the React page and shared controller tests.
  Keep the disabled phone transports compatible with their existing wire shapes.

### Website

- `website/` is a Docusaurus site: a hand-written landing page at `/` and the
  docs plugin at `/docs`. `.github/workflows/pages.yml` builds it on pull
  requests and publishes it to GitHub Pages on pushes to `main` once the
  repository variable `PAGES_ENABLED` is `true`; until then the deploy job is
  skipped, since Pages stays off while the repository is private. Pull requests
  into `develop` that touch the site also run `bun audit` in `website/`, with
  no exceptions: clear a finding by updating within range, or by pinning the
  patched version under `overrides` in `website/package.json`.
- `baseUrl` is `/Prelude/` because the site is served as a project page. It has
  to match the repository name; renaming the repository means changing it.
- The landing page reads the app version from the root `package.json` at build
  time and refreshes it from the GitHub releases API on mount. Both paths must
  keep working: the API is rate-limited and blocked on some networks, so the
  build-time version is what makes the download links function without it. This
  is also why a release commit landing on `main` republishes the site.
- Download rows are matched to release assets by pattern, not by exact name.
  Changing an `artifactName` in the `build` block of `package.json` means
  changing the matching `DOWNLOADS` entry in `website/src/lib/release.ts`, or
  the page silently falls back to a constructed URL that 404s.
- The hero diagram is rendered by `mdo-n2`, the same library the app draws
  with, from a real diagram file. Keep it that way — a hand-drawn SVG could
  show a diagram the app cannot produce. It renders in an effect, never during
  the static build, because layout measures text through a canvas context.
- The site is dark-only on purpose (`colorMode.disableSwitch`). The wordmark
  artwork is drawn for a dark background.

### Cloud storage

- iCloud is CloudKit, one container for every host: `iCloud.com.clupp.prelude`,
  private database, `Diagram` records with `name` and `content` string fields in
  a custom `Diagrams` zone. The desktop reaches it through CloudKit Web Services
  (`electron/cloudkit.ts`) and iPadOS through the CloudKit framework
  (`ios/App/App/PreludeCloudPlugin.swift`). That layout is a contract between
  the two: change it on one side and the other stops seeing the diagrams. A
  custom zone is listed through change tracking, which needs no queryable
  index, so there is no index to forget to deploy.
- The renderer reaches a cloud only through `cloudProviders()` and
  `cloudStore()` in `desktop.ts`. A cloud document is addressed by a
  `cloud:<provider>:<name>:<id>` path (`src/utils/cloudDocuments.ts`), so it
  works as the editor's file path and in the recent list unchanged. The id is
  the identity; the name rides along for display.
- On the desktop every CloudKit request is made by the main process, never the
  renderer, and the web auth token never crosses IPC. The token is single-use —
  each response carries its replacement — so the client serializes requests.
  It is kept encrypted with `safeStorage` in `userData`, not in the app-data
  directory, which the renderer can read. Touch `safeStorage` only when there is a
  token to read or write (`electron/sessionStore.ts`): on macOS any call,
  `isEncryptionAvailable` included, reads the login keychain, and an
  ad-hoc–signed development binary gets a password dialog for it.
- Sign-in runs in a separate window (`electron/cloud.ts`): sandboxed, no
  preload, an in-memory partition, navigation limited to Apple's hosts by
  `electron/cloudSignInPolicy.ts`. Apple redirects to the callback registered
  on the API token; that request is cancelled and the token read off its URL.
  Do not load it in the main window or give this window a preload.
- A cloud is connected in Settings › Cloud (`CloudPanel`) and nowhere else.
  `src/utils/cloudAccounts.ts` holds where each account stands, and everything
  else only reads it, through `useCloudAccounts`: Home's cloud shelf, the cloud
  diagrams in Recent, and the save sheet show a cloud while it is `signedIn`
  and nothing of it otherwise. No operation signs in. One that finds the
  session lapsed goes through `withCloudAccount`, which records the account as
  signed out and rejects with `signedOut`, naming Settings. Do not add a
  sign-in control, or a call to `signIn`, outside `CloudPanel`.
- The sign-in button is an ordinary primary button that says "Sign In". Do
  not dress it as a Sign in with Apple button or port Apple's CloudKit JS one:
  both were tried and rejected. Where the system holds the account (iPadOS)
  the row offers neither sign-in nor sign-out and points to the Settings app.
- A sign-in can always be left without quitting. The sign-in window is an
  ordinary, non-modal child window: a modal child is a sheet on macOS, with no
  title bar or close button. It closes from its close button and on Escape.
  Do not make it modal again, and do not add a cancel control to the main
  window: the sign-in is the sign-in window's to leave.
- Failures cross IPC as `CloudResult` values, not thrown errors, because
  Electron flattens a thrown error to its message and the renderer branches on
  the code (`signedOut` offers sign-in, `conflict` refuses to overwrite).
- `AUTHENTICATION_FAILED` without a session means the API token is wrong, not
  that the user is signed out; the client reports it as a failure so the UI
  does not loop on sign-in.
- Build-time configuration, read by electron-vite from the environment:
  `MAIN_VITE_CLOUDKIT_API_TOKEN` (iCloud is not offered without it),
  `MAIN_VITE_CLOUDKIT_CALLBACK_URL` (must match the token's sign-in callback in
  CloudKit Console), and `MAIN_VITE_CLOUDKIT_ENVIRONMENT` (`development` or
  `production`; defaults to production only when packaged). Release builds take
  the token from the `CLOUDKIT_API_TOKEN` secret. Locally, put it in
  `.env.local` (git-ignored), which electron-vite reads for `dev` and `build`.
  A build without it lists iCloud in Settings › Cloud as not set up
  (`cloudUnconfigured`) but never offers it for saving.
- API tokens belong to one environment: Tokens & Keys lists the tokens of
  the environment chosen beside the container's name. `.env.local` holds the
  Development token with `MAIN_VITE_CLOUDKIT_ENVIRONMENT=development`; the
  `CLOUDKIT_API_TOKEN` secret holds the Production one, since release builds
  are packaged and use production. A token sent to the other environment
  fails with `AUTHENTICATION_FAILED`, which reads as a wrong token.
- CloudKit Console's URL Redirect field supplies the `https://` itself; type
  the callback without it. Typed in full, Apple stores `https://https://…`,
  the sign-in window does not recognize the redirect and blocks it, and
  sign-in hangs on Apple's spinner after the password is accepted.
- The `Diagram` record type (`name` and `content`, both String) has to be
  created by hand in the development schema. A save through CloudKit Web
  Services does not create it; it fails with "could not find record_type with
  name 'Diagram'". Then deploy the schema from development to production,
  which never creates record types.

## Testing

Vitest runs in jsdom with React Testing Library; setup is in
`src/setup-tests.ts`. Tests are colocated with the components and utilities
they cover, in both `src/` and `electron/`. Main-process tests mock `electron`
and any Electron-only dependency, so keep decision logic in plain modules
(see `electron/updateLogic.ts`) rather than in the IPC wiring. Add or update tests for behavioral changes, especially for
file/IPC boundaries, rendering interactions, and persisted settings.

Before handing off a code change, run the narrowest relevant test first, then
run `bun run build` and the full test suite when the change crosses component,
desktop, or packaging boundaries.

## Changelog

`CHANGELOG.md` follows the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
format and Semantic Versioning. New changes belong under `## [Unreleased]`.

**Required:** When adding, changing, fixing, or removing user-visible behavior,
security controls, dependencies, build tooling, documentation, or release
configuration, update `CHANGELOG.md` in the same commit. Add a concise entry
under the appropriate subsection:

- `### Features` — new user-facing capabilities
- `### Bug Fixes` — corrected behavior or regressions
- `### Security` — vulnerability remediation or hardening
- `### Documentation & Infrastructure` — docs, tests, CI, build, packaging,
  tooling, and maintenance

Keep entries concise, user-meaningful, and non-duplicative. Keep the `[Unreleased]` comparison link pointed
at the latest release tag. When making a release, rename the Unreleased content
to `## [X.Y.Z] - YYYY-MM-DD`, restore an empty `[Unreleased]` section, and add
the corresponding release and comparison links at the end of the file.

## Git Workflow

- **`main`** — stable releases only. Release PRs merge from `develop` into
  `main`; the release workflow then creates the signed release commit and tag.
  Only release pull requests target `main`.
- **`develop`** — integration branch. Feature and bug-fix branches should
  target it.
- CI (`.github/workflows/ci.yml`) builds and tests pushes to `main`, `develop`,
  `release/*`, and `support/*`, plus pull requests into `main` or `develop`.
  Pull requests additionally build, test, and smoke-test packaging on Windows;
  pushes do not, because the point is to catch a Windows-only break before it
  reaches a tag, not to re-run it on every merge. Pull requests into `develop`
  also run Bun dependency auditing and a secret scan.
- A release is built before it is merged, and the merge only publishes.
  Release PRs carry exactly one release label (`release` or `prerelease`), one
  version-bump label (`major`, `minor`, or `patch`), and for a prerelease one
  qualifier (`alpha`, `beta`, or `rc`).
- Before the merge, `.github/workflows/release-version.yml` ("Release PR") runs
  on every event of a PR into `main`:
  - Labeled as a release, the PR's branch gets a `chore(release): set version`
    commit carrying the next version in `package.json` and the iPadOS
    `MARKETING_VERSION`. Relabeled, it gets the new one. Unlabeled, or closed
    without merging, it gets `main`'s version back, so a release that does not
    happen leaves no number on `develop`. The restore only touches a branch
    carrying one of those commits since it left `main`.
  - Once the head commit carries that version and contains `main`, it builds
    every installer from that commit with `.github/workflows/release-build.yml`:
    the signed, notarized arm64 macOS DMG and zip, the Linux AppImage, and the
    x64 Windows NSIS installer, each verified, kept as artifacts for 90 days.
    A push to the branch while the PR is open builds again.
  - `Release builds verified` is the check `main`'s rules require. It fails on
    a release PR with bad labels, an empty `[Unreleased]`, a head that does not
    contain `main`, or an installer that did not build, so a release that would
    fail cannot be merged. It passes for a PR that is not a release.
- After the merge, `.github/workflows/release.yml` builds nothing. It first
  finds the installers verified on the PR's head commit, and stops before
  writing anything if they are missing or the merge differs from what was
  built. Then it dates the `CHANGELOG.md` section, creates a signed commit and
  tag, publishes those exact files as the GitHub Release, and merges `main`
  back into `develop` (or opens a conflict-resolution PR). Publishing the PR's
  build is sound because the app bundles only `out/**`: the dated changelog in
  the release commit is not in the binaries.
- **Every release goes to the TestFlight beta from the local Mac.** No workflow
  can do it (iOS publishing is local-only), so once a release's `Release` run
  has succeeded and its tag is on `origin`, run `bun run testflight <tag>` on
  this machine. When you merged the release PR, or were asked to watch one, do
  this without being asked again, and report the build number, the Beta App
  Review state, and the group's public link. A prerelease tag goes the same way.
  If the script stops after the upload, fix the cause and finish with
  `bun run testflight <tag> --distribute-only`; do not upload the tag again.
- `release.yml` computes the version from `main`'s package.json *before* the
  merge (the merge commit's first parent), never from `main` as it is — that
  already holds the new version, and bumping it would skip one — and refuses to
  tag if `main` does not carry it. Both workflows use `scripts/release.mjs`,
  whose rules (`scripts/release-version.mjs`) are tested; never edit a version
  by hand or reimplement the rules in a workflow. Do not manually duplicate any
  of the release workflows' steps.
- One artifact per platform is the rule: an arm64 DMG, an x86_64 AppImage, and
  an x64 NSIS installer. The macOS zip is the exception and is not a download —
  electron-updater installs macOS updates from a zip and never from a DMG, so a
  feed listing only the DMG fails with `ERR_UPDATER_ZIP_FILE_NOT_FOUND`.
  Removing it turns off macOS auto-update. Nothing links it.
- macOS is Apple silicon only. The release job asserts `lipo -archs` reports
  exactly `arm64`, because a universal build would satisfy a check that merely
  looks for arm64 while shipping the Intel slice this deliberately drops.
- `forceCodeSigning` is set on the `mac` block, not at the top level, and the
  `win` block sets it to `false`. The Windows installer ships unsigned on
  purpose, so hoisting the flag back to the top level would fail the Windows
  release job rather than sign anything. Do not give the Windows job
  `CSC_LINK`: electron-builder reads that variable on every platform and would
  try to sign with an Apple certificate.
- The Windows `nsis` block sets `oneClick: false`, so the installer is the
  assisted one with an install-mode page and a directory page. The one-click
  default installs silently into `%LOCALAPPDATA%` with no way to choose
  anything, which reads as the app having installed itself somewhere. Keep
  `perMachine: false`: it is what makes the install-mode page appear at all,
  with a per-user install preselected and elevation requested only if the user
  asks for all users. Setting it to `true` removes the choice and forces a UAC
  prompt on every install — one that names an unknown publisher, since this
  build is unsigned. `allowToChangeInstallationDirectory` is ignored unless
  `oneClick` is false, so the two travel together.
- A merged release can still fail to publish: the tag push, or creating the
  GitHub Release. The tag is pushed only after the verified installers have
  been found, so a failure before it leaves nothing behind; open a fresh
  release PR. A failure after it leaves a tag with no GitHub Release. Recover
  by dispatching `release.yml` with that version, which rebuilds the tag with
  `release-build.yml` and publishes the result without another release commit:
  `gh workflow run release.yml --ref develop -f version=<tag> -f prerelease=false`.
  Dispatch from `develop` when the fix is to a workflow file: a dispatched run
  takes its workflow files from the ref it is dispatched on, while every build
  still checks out the tag. A rebuild uses the tag's lockfile, so its
  electron-builder can predate a change in the runner's macOS: 0.7.0 pins
  26.15.3, which cannot sign on macOS 26 and was rebuilt on `macos-15` from a
  short-lived branch that changed only `runs-on` in `release-build.yml`.
- Required repository configuration: labels listed above; `Release builds
  verified` as a required status check in `main`'s ruleset; `RELEASE_TOKEN`
  (a PAT able to push, tag, create releases, and open pull requests);
  `CSC_LINK` (base64 Developer ID Application `.p12`); `CSC_KEY_PASSWORD`;
  `APPLE_ID`; `APPLE_APP_SPECIFIC_PASSWORD`; and `APPLE_TEAM_ID`. Never commit
  any of these values.
- Keep commits focused. Do not include generated packaging outputs or unrelated
  local files.
- Preserve existing worktree changes that are outside the task.
- Review `git status`, run `git diff --check`, and include the required
  changelog entry before committing.

## Pull Request Labels

Label every pull request when you open it, and relabel it when its scope
changes. Use only the repository's existing labels; do not create new ones.

- A pull request into `develop` takes one label for each `CHANGELOG.md` section
  it adds entries to: `### Features` → `enhancement`, `### Bug Fixes` and
  `### Security` → `bug`, `### Documentation & Infrastructure` →
  `documentation`. Count only entries the PR adds, not ones it moves or
  rewrites. Every such PR adds at least one entry, so it has at least one label.
- A release pull request into `main` takes the release labels above —
  `release` or `prerelease`, one of `major`/`minor`/`patch`, and for a
  prerelease one of `alpha`/`beta`/`rc` — and no other labels. They drive the
  release workflows; a kind label adds nothing there.
- `duplicate`, `invalid`, `wontfix`, `question`, `help wanted`, and
  `good first issue` are for issues and for pull requests a person closes, not
  for an agent to apply when opening one.

## License

Prelude is distributed under Apache-2.0. See `LICENSE` and `NOTICE`.

Prelude is cleared for public release as case AFRL-2026-2487. Every
first-party source file (`.ts`, `.tsx`, `.mjs`, `.swift`, `.css`) opens with this
header, after a `#!` line if it has one; `index.html` carries it as an HTML
comment after the doctype. Copy it from an existing file when adding one. The
exception is `ios/App/CapApp-SPM/Package.swift`, which `cap sync` regenerates.

```ts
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
```
