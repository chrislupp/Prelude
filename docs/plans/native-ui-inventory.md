# Native iOS/iPadOS UI inventory and service handoff

Research baseline: `369432eba4e8d003d7e597c644151b19aa04c0f3` (2026-10-23).
Status: historical research inventory and proposed work breakdown. The delivered
migration, replacement file map, architecture decisions and verification are in
[native-ui-completion.md](native-ui-completion.md). The unchecked boxes below
preserve the original proposals; they are not the current implementation status.
Per-feature implementations are grouped into feature-specific controllers. The
original floating-overlay and diagram-anchored interaction designs are retained.

## Scope and completion rule

All iOS/iPadOS application presentation becomes native: Home, Settings, Library,
diagram type management, navigation, bars, menus, lists, forms, sheets,
confirmations, errors, recovery, update status, and actions attached to the
canvas. React/D3 retain diagram drawing/layout and direct canvas interaction;
TypeScript retains application rules, validation, document commands, undo,
persistence orchestration, and navigation decisions. Diagram previews can use
the shared renderer inside native containers. An SVG button is still an app
button and must be replaced. The patch-bay form is not a diagram-canvas exception.

The migration requires native presentation, shared command/state coverage,
fallback preservation and feature acceptance evidence for the application
surfaces below. The completion report maps those surfaces to the delivered code
and records deviations from these initial implementation suggestions.
Desktop/browser React presentation remains supported. Explicitly unsupported
Apple shells need acknowledged, complete fallback for the affected feature.
Do not report the full migration complete merely because Home's four actions
use native bars.

## Current authority and lifecycle

- `src/App.tsx`: `HashRouter` routes `/`, `/diagram`, `/types`, `/library`, and
  `/settings`. Theme, update, diagram-style, and document providers outlive route
  pages. `DocumentGuard`, `AppMenuBridge`, `UpdateNotice`, and `TooltipLayer` are
  mounted outside the route boundary. `ErrorBoundary` wraps the routes only.
- `DiagramContext.tsx`: authoritative `N2Data`, file identifier, dirty bit, open
  warnings/dropped connections/dismissals, views, mutations, and 100-entry JSON
  undo/redo history. Mutators change nested model objects in place; `commit`
  publishes a **shallow new top-level object** and serializes history. Undo/redo
  rebuild through `convert` and `applyExtraFields`. Arrays and model instances
  are not immutable snapshot DTOs. `setN2Data` resets history, warnings, and dirty.
- `N2Diagram.tsx`: currently owns mode, selection, pending insertion and its
  parent/index, open editors, connection inspection/pins, process draft,
  Problems/Views presentation, camera, and the entire export session. Navigating
  away unmounts these; the document survives but these local states do not.
  It assigns layout/style/render flags to the context's model while drawing.
- `ThemeContext.tsx`: appearance mode, resolved appearance, palette, CSS tokens,
  OS preference listener, localStorage persistence. `DiagramStyleContext.tsx`:
  active sparse/resolved style, boundary style, presets, custom state, local
  persistence and user preset files. Neither is document undo history.
- `UpdateContext.tsx`: updater state/settings, visibility and version dismissal,
  async actions/subscription. Capacitor advertises `autoUpdate: false`; its update
  actions and release-page operation are currently inert.
- `useTemplateLibrary` and `useGroupLibrary`: reusable loaders/selectors but each
  hook instance owns an independent cache. A refresh in one instance does not
  notify another. Native and React views cannot safely maintain separate caches.
- `desktop.ts` is the application entry point to platform operations;
  `src/platform/` owns Capacitor imports/transport. Keep this boundary. Do not add
  a second Swift implementation of the app-data library or document serializer.
- `SceneDelegate.swift` constructs `PreludeViewController` in code. The controller
  explicitly registers local plugins, handles menu responders, reports reserved
  regions, and forwards trackpad pinch. New files need explicit Xcode project
  membership. Deployment target remains iOS 15 with newer APIs availability-gated.

## Screen and component checklist

### Home, opening, recent files, recovery

- [ ] `pages/Home.tsx` — native Home container and New/Open/Library/Settings
  actions, including rail/compact row/`HomeStrip` replacements and keyboard
  equivalents. Extract `handleNew`, `handleOpen`, `loadContent`, recent opening,
  restoration and discard into a Home/document service; the renderer file input
  remains browser fallback only. New replaces the document and clears file ID;
  Open validates JSON through `validateInput`, converts, applies extra fields,
  records conversion warnings and dropped connections, then navigates. Preserve
  browser's 10 MB input limit; decide and enforce a host-independent limit in
  the service rather than silently claiming the current native path has it.
  Serialize New/Open/Restore and disable conflicting actions while a picker,
  confirmation, error, or load is pending. Check cancellation restores enabled
  state and a delayed Open cannot overwrite a newer document.
- [ ] `components/RecentFiles.tsx` — native recent-diagram collection, accessible
  names/locations, loading/missing/no-preview states and open action. Maximum six
  entries and order come from `diagramFile.ts`. Preview with `peekDiagramFile`
  rather than the promoting read; a missing tile stays until activated, when
  Home removes it and explains the failure. Invalid diagram contents do not
  automatically delete a reachable recent entry. Check preview reads do not
  reorder recents, and refreshed bookmark identifiers remain associated with the
  right row. `shortLocation` is a reusable display helper, not a file resolver.
- [ ] `components/RecoveredDiagrams.tsx` — native recovery list, diagram preview,
  file/Untitled label, localized saved time, Restore and Discard. Home currently
  confirms discard with `window.confirm`. Move naming/time DTO creation and
  recovery actions into the shared service. Restore reacquires the original
  file via `peekDiagramFile`, or becomes untitled; converts/applies extras,
  marks unsaved, writes the current session's recovery **before** discarding the
  old one, then opens the editor. Preserve the old snapshot if handoff fails.
  Check single activation, missing original, malformed recovery, denied write,
  confirmation cancellation and lossless relaunch.
- [ ] Home's empty invitation, recent/recovery headings, explanatory status and
  `ErrorDialog` are native too. Enumerate open errors: unreadable/missing file,
  invalid JSON, invalid N2 input with validation detail, oversized browser file,
  failed restore, picker failure. Dismissal restores Home action availability;
  native and keyboard actions must remain blocked while the error is modal.

### Editor navigation, toolbars and panels

- [ ] `components/Toolbar.tsx` — native Home/Close Diagram, Element Types,
  Pan/Select/Connections/Processes/Export modes, Undo, Redo, Save, Problems badge
  and Settings. Replace both full column and strip/More overflow presentations.
  Derive enablement, checks, dirty marker and error/warning badge from shared
  state. Preserve Save As from keyboard/menu even though no separate toolbar
  button exists. Home currently confirms dirty with `window.confirm`; Settings
  is a document-preserving detour with return origin `/diagram`. Native Back
  must request that same decision, not pop first. Check repeated Save cannot
  open concurrent pickers and draft-aware keyboard Undo matches native Undo.
- [ ] `components/ViewControls.tsx` — native zoom out/in, editable percentage
  (30–500%, invalid text restores canonical value), Home view, Fit to Screen,
  Views toggle/list, capture, load, recapture, rename and delete. Include blank
  view state, current view marker, first-nine numeric shortcuts, rename
  Enter/blur accept and Escape cancel. `N2Diagram` implements camera actions,
  default names, pending post-layout camera motion, collapsed-ID capture and
  active-view clearing on manual movement. Home view expands all containers
  and centers at 100%; Fit uses available canvas bounds. Views and Problems
  are mutually exclusive. Check collapsed layouts settle before framing and
  that native occupied regions replace DOM measurements in fit/reveal logic.
- [ ] `components/SelectionBar.tsx` — native selected names/count, remove one
  from selection, clear all, Group, Partition, Save Group when exactly one
  container is selected and file storage exists, plus touch/keyboard guidance.
  Naming a wrapper and dropping hidden/deleted selected IDs currently live in
  `N2Diagram`. Group/partition wrap is one document transaction, including
  mixed-depth selection semantics in `wrapInContainer`.
- [ ] `components/ProcessDraftBar.tsx` — native ordered step chips, remove any
  occurrence, arrowhead switch, Add Process (at least two steps), Cancel, empty
  instructions. Shared process-draft controller must accept canvas step hits,
  apply `stepsFor`/`mergeRepeats`, trim last on Backspace or plain Undo, commit
  on Enter, cancel on Escape, and clear when leaving process mode as today.
  Check repeated visits remain distinct by occurrence; no undo history entry
  until commit; Redo remains document redo under the current shortcut behavior.
- [ ] `components/ProblemsPanel.tsx` — native Errors, Warnings, When opened,
  expandable Notes, counts, empty/healthy state, selected row, Close and dismiss
  all opening warnings. Preserve ordered keyboard navigation, soft reveal on
  focus versus full reveal on activation, editor opening and focus return.
  Rendering highlights/camera remain canvas duties. Export closes Problems;
  opening Problems from Export leaves export mode. Fix **by current problem
  key plus document revision**, not by accepting a stale fix payload from Swift.
- [ ] All Problems quick fixes from `N2Diagram.fixProblem`: remove connections;
  repair source IDs; expand container process step; remove process step; add
  solver; route through solver; loop process through solver; declare variables;
  renumber duplicate IDs; dismiss one open warning. `diagnostics.ts` supplies
  targets, message parts, fix/open descriptions and counts. Derive typed native
  rows from it. Preserve destructive keyboard Delete only for removal fixes,
  explicit buttons for other repairs, and opening connection/process editors.
  Check recomputation removes the fixed row and invalidates old action tokens.
- [ ] `components/ExportControls.tsx` — native SVG/PDF format, width/height,
  inches/mm/cm conversion, scale slider, effective font size, link font/scale,
  horizontal/vertical alignment, Export and Cancel. Shared controller owns
  conversions and one atomic size/unit update; current component separately
  calls unit and size setters. `N2Diagram` owns frame, original style, temporary
  font relayout, scale, centering and renderer calls. Frame dragging stays
  canvas interaction. Check paper dimensions, linked/unlinked text, white
  output, collapsed geometry, cancel restores style, save-picker cancellation,
  generation failure and export completion/error reporting. Current
  `handleExport` starts promises without awaiting/catching them: extraction
  must add explicit busy/result state, not present success on button tap.
- [ ] Connections-mode instruction pill and process/selection empty instructions
  become native contextual status. They must clear or change with mode and
  modality; no persistent HTML hint remains above the Apple canvas.

### On-canvas actions and inspection inside `N2Diagram.tsx`

These are easy to miss because most are appended with D3 rather than JSX.
Native action presentation must be gated independently from retained hit testing.

- [ ] `.add-element-btn` gap plus: native add affordance for top-level/nested
  gaps and empty diagram. Retain gap hit/hover/tap intent and target outline in
  canvas; publish insertion parent, index, stable intent ID and geometry.
  Choosing a type immediately inserts a linked instance with numbered ID;
  choosing a saved group inserts/relinks/renumbers its subtree; Custom opens
  the element form. Check placement is revalidated after edits or collapse.
- [ ] `.delete-element-btn`: native delete action; leaf delete executes once.
  A populated container opens the native choice currently held in
  `pendingDelete`: Ungroup (keep members), Delete all (wrapper and descendants),
  Cancel/outside dismissal. Preserve cleanup of connections/processes/views;
  display current name and child count instead of a captured stale count.
- [ ] `.save-group-btn`: native Save Group action for groups/partitions only,
  sharing the selection-bar/menu command and capability check. It captures via
  `snapshotGroup(dataRef.current, id)`, not the model an old D3 callback closed
  over. Freeze the intended group snapshot for the subsequent save sheet.
- [ ] `.collapse-toggle-btn`: native collapse/expand affordance in Pan mode,
  with correct checked state and accessible name; native tap invokes the same
  collapse/morph command. Collapse creates undo history without initially
  dirtying the document. Do not leave an SVG chevron button as an exception.
- [ ] `.edit-click-handle`: retained canvas hit region opens native element
  editing. Modifier-click and non-mouse long press toggle multi-selection;
  suppress the click following a successful long press. Preserve nested target
  precedence and noninteractive selection highlight. The form itself becomes
  native.
- [ ] `.connection-cell` and `.connection-preview`: retained cell selection and
  route highlight; native connection editor anchored to the selected row-source
  and column-target cell. Exclude containers and driver-to-driver pairs as
  today; hidden members require expansion. Check reopening after redraw resolves
  IDs from the current model, not captured element instances.
- [ ] Connection inspection in Pan mode: native hover information and pinned
  cards, including title, variable pairs, driver-name shorthand, pin/unpin,
  close button and movable-card interaction. Current hover is HTML; pinned
  cards and close controls are D3 `.connection-inspect` groups. Aggregate
  hidden-member connections through visible representatives exactly as today.
  Keep coupling-point hit regions/leader/highlight drawing in the canvas;
  native card movement reports offsets. Check pins disappear or rebind when
  endpoints disappear/collapse and transient hover is dismissed on modality.
- [ ] `.process-hit-area`: retained process segment hit testing opens native
  process editor. Resolve a revision-bound process reference, not the segment's
  captured array index. Highlighting remains canvas rendering.
- [ ] `.process-step-target`: retained element click adds process draft steps,
  expands containers into runnable members, and uses solver-loop rules. Draft
  badges and dashed route previews remain diagram drawing; all buttons and
  draft controls become native.
- [ ] Group name-tab dragging and snapped boundary-slot preview remain direct
  canvas manipulation (`setGroupTabAnchor`, six supported anchors). Export
  frame-border dragging, D3 pan/zoom, wheel and screen/trackpad pinch remain
  canvas interaction. Native bars must not intercept these except in their own
  occupied regions. Retain reduced-motion/accessibility alternatives in the
  feature brief; native controls can offer equivalent named commands.

### Element, connection, process, template and group sheets

- [ ] `components/AddElementMenu.tsx` — native searchable add menu/list with
  Custom, In this diagram, Groups, Library sections, source/type labels, group
  descriptions and no-match state. Preserve search normalization, ordering,
  diagram-type precedence and saved-versus-built-in precedence from
  `elementTypeChoices`, keyboard selection, outside close and chosen insertion
  intent. Send entry identity/source, not a serialized mutable `N2Template`.
- [ ] `components/AddElementModal.tsx` — native add/edit element form: seven
  element kinds; name, generated/manual ID, duplicate-ID feedback; parent
  picker; input/output add/remove rows with trimming/deduplication; linked-type
  banner/read-only kind and I/O; Unlink; group member list, member removal,
  addable-member picker and Add. Restrict populated containers to group/partition
  kinds and exclude self/descendants/ancestors as appropriate for moves.
  `slugify` is reusable; `uniqueId`, validation, ID-auto-generation flag and
  draft state are component-local. Extract them. Check Enter in a port field
  adds a port rather than commits the form; Cancel/backdrop closes unsaved
  fields; successful Save is one accepted field-edit transaction.
- [ ] Explicitly preserve or deliberately redesign **live** Unlink and member
  Add/Remove semantics. These immediately call `unlinkElement`/`moveElement`
  and remain after Cancel today; they are separate document transactions.
  Cancellation must never restore a whole old document and erase intervening
  edits. If the parent chooses fully transactional native membership/unlink,
  that is an intentional behavior change needing shared command/test work.
- [ ] `components/ConnectionPopover.tsx` — native patch-bay form: source/target
  names, output/input rows, armed side/name, wires, undeclared-name warnings,
  empty ports, wire removal, close, Escape disarm-then-close. Preserve selecting
  either side first, retained armed output for fan-out, toggling existing pairs,
  driver/solver single-port mode and removal of legacy mismatched pairs. Rules
  currently local include driver-side classification, unioning undeclared
  connected names, wire counts and driver-variable toggling. Extract a
  connection service and view-state selector; patch-bay wires/ports are native
  presentation, not an additional retained web canvas. Changes are live,
  one undo transaction per wiring intent. Driver toggle may remove several
  legacy pairs: use a batch command rather than repeatedly invoking React
  callbacks in one turn and producing inconsistent history.
- [ ] `components/ProcessModal.tsx` — native ordered step selectors, Add Step,
  Remove Step, arrowheads, Save, Delete, Cancel. Preserve two-step minimum,
  missing-ID and legacy-container feedback, Expand into members/Remove empty
  container and non-container choices. Local state and validation move to a
  process-draft service using `processSteps.ts`. Save/Delete are one transaction
  each; dismissing uncommitted fields does nothing. Reject a process reference
  whose document revision no longer matches; preserve valid nonadjacent repeats.
- [ ] `components/TemplateModal.tsx` and `TemplateFields.tsx` (including its
  local `PortEditor`) — native reusable type form: name, five kinds, input/output
  chips/rows, Enter-to-add, Add/Save/Cancel and case-insensitive duplicate name
  feedback excluding the edited type. Move `TemplateValues`, type vocabulary,
  duplicate-name check and port-draft rules out of the presentation module so
  native code does not import business types from a React modal.
- [ ] `components/TemplateDetailModal.tsx` — native complete type detail with
  all ports (cards truncate to three), type/read-only badge, instance count,
  Close/Escape and the caller's Edit/Save to library/Remove actions. Re-resolve
  the selected ID on every model update rather than retain `N2Template` state.
- [ ] `components/SaveGroupModal.tsx` — native preview, suggested unique name,
  optional description, element/internal-connection summary, warning count of
  excluded external connections, duplicate-name error, write error, Save to
  Library/Cancel and busy state. The preview updates its tab/name as typed.
  `groupSnapshot.ts`, `savedGroups.ts` already provide snapshot/meta/uniqueness
  helpers; local suggestion, submission locking and preview orchestration need
  extraction. Saving a library group does not dirty or add undo to the diagram.

### Diagram element types (`/types`)

- [ ] `pages/TypeEditor.tsx` — native diagram type list, Add Type, Back to
  Diagram, filters/search/count, empty/no-match states and Clear filters.
  Detail/Edit forms use the native sheets above. Adding scrolls/reveals and
  briefly highlights the created entry; native list should preserve that cue.
  `countInstances`, selection/detail state, handlers and modal orchestration
  are local; document mutations are shared context commands.
- [ ] Edit propagates kind/I/O to linked elements and removes only connections
  for deleted ports (`updateTemplate`/`setVariables`). Remove unlinks instances
  retaining their values; confirm when instances exist, otherwise remove
  directly. Counts and confirmation detail must refresh after undo or edits.
  Check a single undo restores the complete type/instance/connection change.
- [ ] Save/Saved to library uses `saveTemplate`, whose collision behavior differs
  from library rename: a differently named existing file gets a new suffixed
  filename. Saved state comes from the library catalog. Surface persistence
  failure and refresh the common catalog; do not silently treat the async call
  as success. Current handler has no local catch. Preserve Escape/N keyboard
  routing without acting underneath a native modal or text field.

### Library (`/library`), types and groups

- [ ] `pages/LibraryEditor.tsx` — native Types/Groups switch, Back to Home,
  adaptive list/detail navigation, list/editor headings, unsaved indicator,
  selection, search/filter controls and empty/read-only/capability states.
  Guard route exit, pane Back, selecting another type, New Type, and changing
  section against the **active draft**, independently of document dirty state.
  Local `Selection`, `sameValues`, baseline/draft, pending closure and errors
  become a library editing service; serialize transitions as typed intents
  rather than send JavaScript closures to Swift.
- [ ] Native saved-type editor: New/Create, name/kind/I/O form, Save, Revert,
  Delete and delete confirmation. Trim/check names against other saved types;
  rename with `updateSavedTemplate` at the same file ID. Built-ins are read-only
  with full port detail and Duplicate to edit; duplication creates a new
  name/ID, refreshes and selects it. Check missing selected entry closes the
  pane; write/delete/duplicate errors leave coherent draft and selection.
- [ ] `components/GroupLibraryPanel.tsx` — native saved-group search by name or
  description, list/selection, clear filter, empty explanation, preview,
  nested member/type list and connection count. Name/description editing only;
  structure is edited after placing into a diagram. Save metadata, Revert,
  Delete confirmation and compact Back with discard confirmation. Parent
  currently receives only `onDirtyChange`, not the draft or pending operation.
  Extract one coordinator so tab/route/detail transitions see the same draft.
- [ ] Guard changing to a different group too: current `open(group)` replaces
  draft/baseline directly, bypassing the Back guard. Do not reproduce that
  loss in a native split view. Check discard cancellation preserves all fields;
  saved diagrams keep their independent copy after a library group is deleted.
- [ ] `components/TemplateCard.tsx`, `GroupCard.tsx`, `TypeFilterHeader.tsx`,
  `FilterSearch.tsx` — native list cells, primary/detail/destructive actions,
  selection and new indicators, type/source/read-only/count badges, summary
  ports, type chips and search. Preserve five kind filters plus All, search
  clearing on Escape before route Back, complete accessible labels, and
  keyboard navigation. `ColumnHeading` and member/type badges are presentation;
  naming/type labels remain shared TS utilities. No HTML cards remain in the
  native library even if preview images still come from the renderer.

### Settings (`/settings`)

- [ ] `pages/Settings.tsx` — native Appearance/Diagram Style/Updates navigation,
  headings and Back to origin. Current origin is router state (`from:
  "/diagram"`), otherwise Home; section is local. Preserve diagram data/dirty
  state during the detour. Escape and Settings chord close the topmost native
  sheet first, then Settings; native stack gestures cannot bypass that order.
- [ ] `components/AppearancePanel.tsx` — native System/Light/Dark choices,
  palette choices/previews, app-icon Light/Dark choices and reach explanation.
  Theme/palette setters already live in `ThemeContext`; app-icon loading,
  optimistic selection and rollback are local. Extract authoritative async
  icon state and serialize requests so a late result cannot overwrite a newer
  choice. Honor capability `none`/`running`/`installed`. System uses unspecified
  UIKit override, not the currently resolved light/dark value.
- [ ] `components/DiagramStylePanel.tsx` — native style preset gallery with
  specimen previews; select preset; delete user preset; Save as template name
  form, duplicate/blank name validation, Save/Cancel; custom indicator and
  Revert edits. Use existing `DiagramStyleContext` operations and
  `styleTemplates.ts` persistence. Local form/picker state and validation move
  to a settings controller. Add busy/failure state around async preset save and
  deletion; current event handlers do not provide a complete error flow.
- [ ] Native style colors: explicit, implicit, group, partition, driver, solver,
  datablock strokes; container boundary; connection line; coupling point;
  process line. Each supports hex text and color selection with live preview.
  Preserve boundary state separately from the mdo-n2 sparse style.
- [ ] Native element-box fields: min width (20…current max, step 5), max width
  (current min…600, step 5), horizontal padding (0…60), vertical padding (0…80),
  corner radius (0…40), stroke width (0.5…8, step 0.5). Native line/text fields:
  connection width (1…30), point radius (2…20, step 0.5), process width
  (0.5…10, step 0.5), arrowhead scale (0…1, step 0.1), font family text, font
  size (6…36). Move bounds/finite checks into TS service validation; Swift shows
  errors/ranges but cannot be the only validator. Settings apply/persist live,
  including to previews and exports; leaving Settings does not cancel them.
- [ ] `components/ColorPickerModal.tsx` — native color sheet with swatch,
  saturation/brightness, hue, hex, RGB and CMYK fields, live changes, Cancel
  restoring opening color and Done retaining current color. Keep `color.ts`
  conversions/normalization in TS; preserve achromatic hue behavior and partial
  channel-text editing. A stock picker alone is insufficient if it removes
  hex/RGB/CMYK editing. Cancellation restores **that color field only** under a
  valid preview transaction, not an entire old style snapshot. Current local
  original-color capture/capture-phase keyboard block needs shared ownership.
- [ ] `components/StylePreview.tsx` and `GroupPreview.tsx` — native image/canvas
  containers for renderer-generated specimen/group previews, crop/floor rules
  and unavailable preview state. Palette swatches/previews become native;
  diagram previews may remain rendered by TS/D3. Check each preset preview
  uses its own boundary/style and restores the global styling module afterward.

### Global menus, confirmations, errors, updates and lifecycle UI

- [ ] `components/AppMenuBridge.tsx`, `utils/appMenu.ts`,
  `PreludeMenuPlugin.swift` and controller responders — preserve native menus
  for Settings; New/Open/Save/Save As/Library/Close Diagram; Zoom In/Out/100%;
  Problems; all five modes; Element Types; Group/Partition/Save Group; Help
  Keyboard Shortcuts and Release Notes links. Native/system edit menus also
  need Undo/Redo routed to document or active draft, with native text editing
  taking precedence while a field is first responder. Current app menu replays
  keys into the DOM and enablement is mostly route-based; that cannot be the
  final sole execution path once React form/page handlers are absent.
  Preserve replay during the Home milestone. Later migrate commands atomically
  to shared dispatch without firing both replay and typed dispatch per tap.
  Native text-focus/modality must replace DOM-only `editingText` observation.
- [ ] `components/ConfirmDialog.tsx` — native cancel/destructive confirmation
  primitive. Typed uses: diagram type deletion/unlink count; saved type delete;
  saved group delete; library type/group draft discard; group-detail Back
  discard. Also replace `window.confirm` for Home recovery discard, dirty
  editor Home/Close and updater restart; replace pending container-delete
  choice. Each decision has a single-use confirmation ID tied to its target,
  document/draft/library revision, and blocked transition. Dismissal cancels.
- [ ] `components/ErrorDialog.tsx` — native title/message/scrollable technical
  detail/OK alert. Also replace `alert` in `N2Diagram.writeDiagram` and
  `DocumentGuard` save failure; add equivalent error presentation for uncaught
  type-library save, style save/delete and export failures identified above.
  Error detail is plain text. Check modal state blocks toolbar, canvas,
  menu and keyboard commands consistently, including errors after async work.
- [ ] `components/ErrorBoundary.tsx` and local `CrashFallback` — native page
  failure presentation with error detail, Save a Copy, saved-copy/result error,
  Home and Reload. Copy uses `saveDiagramFile(data, null)` and must not mark
  the original saved or overwrite its identifier. Preserve providers above
  the failure boundary and route-change error reset. A native presentation
  adapter must sit outside the failed subtree. Test page throw separately from
  failure of the JS engine/bridge, where JS cannot answer commands at all.
- [ ] `components/DocumentGuard.tsx` — invisible service, not a screen, but
  migrate its save/discard/error decisions into shared lifecycle/navigation
  orchestration. Preserve one-second recovery debounce, immediate hidden/pagehide
  flush, serialized write/removal queue and clear-after-save/discard rule.
  Maintain host edited/name reporting and Electron close callbacks. Native iOS
  suspension can end without a close callback: never rely on a quit alert to
  preserve work. Keep background recovery running while native screens cover
  the web view; define a native lifecycle flush request/ack without promising
  an indefinite background JS execution window.
- [ ] `components/UpdatesPanel.tsx` — native version, auto-check/prerelease
  switches, Check now, available Download, downloaded Restart, progress,
  checking/up-to-date/unavailable/error messages and unsupported View releases.
  iOS has no current in-app updater: show native unsupported/version UI and
  capability-gate operations. The existing Capacitor release-page action is a
  no-op; decide whether to omit it or add a narrowly allowed external release
  link. Do not claim a working action or introduce an iOS installer as part of
  UI migration. Native app version reporting is also currently empty.
- [ ] `components/UpdateNotice.tsx` — native nonmodal notice/status equivalent
  for hosts that support it: release notes (plain text), Download, Not now,
  progress, Restart Now, Later, Dismiss, transient four-second dismissal and
  per-version dismissed state. Keep notice behind sheets. Route all install
  paths through shared dirty guard: notice currently confirms but
  `UpdatesPanel` calls install directly. Do not duplicate Electron updater or
  weaken its signing/close controls for Apple UI work.
- [ ] `components/TooltipLayer.tsx` — native affordance descriptions, accessibility
  labels and keyboard discovery on native controls; retain DOM tooltips only
  for web/desktop fallback. Canvas semantic descriptions must remain accessible
  without leaving HTML action overlays. Existing tooltip tests still apply to
  retained React buttons.
- [ ] Host failure UI parity: Electron's `main.ts` already presents unsaved
  Save/Don't Save/Cancel and renderer-gone Reopen/Close Window dialogs. Preserve
  these unchanged. The Apple shell needs an independent native recovery/error
  surface for web-content termination with cleared native owners and a reload
  path; keep Capacitor delegate behavior intact. This is distinct from the
  React page-render exception handled by `ErrorBoundary`.

## Proposed feature interfaces (design, not implemented exports)

Use a small common transport envelope plus typed feature DTOs. Do not encode
screens as generic JSON controls or expose arbitrary selectors, JS, paths or
URLs as native commands. `N2Data`, `N2Element`, `N2Template`, React callbacks,
Sets/Maps, DOM nodes and D3 selections never cross the wire. Clone DTO arrays
and nested values before publication. TS validates again at execution time.

The following names are proposals for the parent to freeze per feature after
the Home feasibility result. They extend later milestones; they do not change
the existing Home-controls contract in the main plan.

```ts
type Route = "/" | "/diagram" | "/types" | "/library" | "/settings";
interface Scope {
  protocolVersion: 1;
  engineId: string;       // new on web-content reload
  ownerId: string;        // one feature presentation session, scene-bound
  screenId: string;       // new on route/presentation replacement
}
interface Version {
  stateRevision: number; // monotonic feature snapshot revision
  documentId?: string;   // new on new/open/restore; never a path
  documentRevision?: number; // every model/history change, including collapse
}
interface Intent<C> extends Scope {
  requestId: string;     // dedupe retries; one result per accepted intent
  expected: Version;
  command: C;
}
type Outcome<S> =
  | { status: "applied"; state: S }
  | { status: "cancelled"; state: S }
  | { status: "rejected"; reason: "stale" | "disabled" | "invalid";
      state: S; fieldErrors?: Record<string, string> }
  | { status: "failed"; state: S; errorId: string };
```

Feature snapshots include their `Scope` and `Version`. Each feature module owns
its explicit Codable snapshot and discriminated command definitions in Swift;
encode the same documented tag/fields on both sides (do not assume synthesized
Swift associated-value enum encoding matches TS unions). Unknown versions/tags,
invalid numbers, excessive strings/arrays, wrong scene/owner/document, stale
revisions and disabled commands reject safely. Transport errors must be distinct
from an accepted command whose business operation failed.

For example, the element feature should expose a TS application API of this
shape, with values/rules moved out of `AddElementModal`. Other features follow
the same transport lifecycle but define their own commands and snapshot fields.

```ts
type ElementKind = "explicit" | "implicit" | "solver" | "driver" |
  "datablock" | "group" | "partition";
type ElementDraftCommand =
  | { kind: "setName"; value: string }
  | { kind: "setId"; value: string }
  | { kind: "setKind"; value: ElementKind }
  | { kind: "setParent"; parentId: string | null }
  | { kind: "addPort" | "removePort"; side: "input" | "output"; name: string }
  | { kind: "unlink" }
  | { kind: "moveMember"; memberId: string; intoContainer: boolean }
  | { kind: "commit" | "cancel" };
interface ElementDraftSnapshot extends Scope, Version {
  draftId: string;
  draftRevision: number;
  elementId: string | null;
  values: { name: string; id: string; type: ElementKind;
    inputs: string[]; outputs: string[]; parentId: string | null };
  linkedType: { id: string; name: string } | null;
  idManuallyEdited: boolean;
  legalKinds: ElementKind[];
  parents: { id: string; name: string }[];
  members: { id: string; name: string }[];
  addableMembers: { id: string; name: string }[];
  fieldErrors: Record<string, string>;
  canCommit: boolean;
  busy: boolean;
}
interface ElementDraftService {
  begin(target: { elementId: string } | { insertionIntentId: string }):
    Promise<ElementDraftSnapshot>;
  dispatch(intent: Intent<ElementDraftCommand> & {
    draftId: string; expectedDraftRevision: number;
  }): Promise<Outcome<ElementDraftSnapshot>>;
  subscribe(listener: (state: ElementDraftSnapshot) => void): () => void;
}
```

Swift presentation consumes the corresponding DTO, never `N2Element`, and its
event sink forwards the same field-specific command. Illustrative declarations
(wire Codable implementations and shared fixture tests belong to the contract
task, not this research):

```swift
enum ElementDraftCommand {
    case setName(String), setId(String), setKind(ElementKind)
    case setParent(String?)
    case addPort(side: PortSide, name: String)
    case removePort(side: PortSide, name: String)
    case unlink
    case moveMember(memberId: String, intoContainer: Bool)
    case commit, cancel
}

@MainActor protocol ElementDraftPresenting: AnyObject {
    // Snapshot carries Scope, Version, draft revision, choices and validation.
    func apply(_ snapshot: ElementDraftSnapshot)
    func deactivate(ownerId: String)
}

@MainActor protocol ElementDraftCommandSink: AnyObject {
    func send(_ command: ElementDraftCommand,
              scope: Scope, expected: Version,
              draftId: String, expectedDraftRevision: Int,
              requestId: String)
}
```

The names `ElementKind`, `PortSide`, `Scope`, `Version` and
`ElementDraftSnapshot` in Swift refer to explicitly defined feature wire DTOs
matching the TS declarations. Split TS union members such as `addPort` and
`removePort` into matching wire tags, and implement custom Codable where needed.
The sink is asynchronous across Capacitor events: do not synchronously mutate
Swift's copy and assume TS accepted it. A failed/rejected command republishes
the current snapshot. Settings/export/library get their own snapshot and
command types from the contracts below, not arbitrary element-form extensions.

- [ ] **Session transport**: typed `activate`, `update`, `deactivate` and command
  events per feature, subscription before activation, acknowledgement before
  DOM hiding, monotonic state updates, serialized mutations, idempotent disposal,
  late activation cleanup, main-thread UIKit application, and per-scene state.
  Use one shared lifecycle adapter, not one generic UI schema. A result advances
  a draft's accepted base revision after its own live command; do not reject
  every subsequent draft event for a revision it just created.
- [ ] **Navigation** (`navigation.ts` → `PreludeNavigationCoordinator`):
  `NavigationSnapshot { route, returnRoute, transitionId?, modalStack,
  canRequestBack, busy }`. Commands `requestRoute { to, reason }`, `requestBack`,
  `resolveTransition { transitionId, choice: save|discard|cancel }` and
  `dismissTop`. TS resolves document/library/draft guards and async saves, then
  commits the router location. Swift applies only the acknowledged route.
  Bind confirmations to current targets; disable/intercept native swipe-back
  and interactive sheet dismiss while approval is pending. Reconcile hash/history
  changes through the same coordinator. Document-preserving Settings/Types
  detours differ from document replacement, and Back may first leave a detail
  pane or sheet. Record the origin explicitly, not an inferred UIKit stack.
- [ ] **Home** (`home.ts` → `PreludeHomeController`):
  `HomeSnapshot { actions, recents: RecentRow[], recoveries: RecoveryRow[],
  busy, errorId? }`; rows expose opaque `recentId`/`recoveryId`, display name,
  location/time and preview token/state. Commands New, Open, select recent,
  Restore, request Discard, Library, Settings. TS privately maps opaque IDs to
  file/bookmark identifiers; Swift does not operate on arbitrary paths. The
  four-action Home prototype can precede this full-screen service.
- [ ] **Editor** (`editor.ts` → `PreludeEditorControlsController`):
  `EditorSnapshot { documentLabel, dirty, mode, canUndo, canRedo, enabled,
  selection: { id, name }[], savableGroupId?, problemCounts, zoom,
  activeViewId?, processDraftSummary? }`. Commands Save/SaveAs, Undo/Redo,
  set mode, request Home/Settings/Types, wrap Group/Partition, deselect/clear,
  request Save Group and toggle Problems/Views. Undo dispatch checks active
  process/text draft before document history; menus use the same dispatcher.
- [ ] **Canvas** (`canvas.ts` → `PreludeCanvasOverlayCoordinator`):
  `CanvasSnapshot { geometryRevision, cssViewport, transform, anchors,
  visibleSelection, inspectionCards, renderReady }`. Anchor contains opaque ID,
  semantic target (element, cell, gap or process reference), CSS viewport rect,
  visible/clipped status and model/layout revision. Native controls send
  invoke-anchor-action or inspect/pin/unpin/move-card commands. Separate
  canvas-adapter methods `setZoom`, `home`, `fit`, `revealTarget`,
  `captureCamera` and `renderPreview` from document mutations. Native occupied
  edge insets plus floating panel rectangles go back to the canvas for framing.
- [ ] **Views** (`views.ts` → `PreludeViewsController`): snapshot view IDs,
  names, active ID, zoom and enabled state; Capture/Load/Recapture/Rename/Delete,
  Zoom/Home/Fit commands. TS coordinates collapse commit and post-layout camera
  acknowledgement. Camera motion alone is not a document edit; saving view
  definitions is. Use a draft ID for native rename if it spans snapshots.
- [ ] **Problems** (`problems.ts` → `PreludeProblemsController`): snapshot typed
  rows `{ key, severity, source, messageParts, detail, targetSummary,
  availableActions }`, counts, active key and Notes expansion. Commands
  reveal `{ key, depth }`, Open, ApplyFix, dismiss opening warning(s), Close.
  Recompute/fetch the current problem by key/revision; Swift never constructs
  `QuickFix` containing process indices or connection-removal payloads.
- [ ] **Element drafts** (`elementDraft.ts` → `PreludeElementEditorController`):
  begin Add `{ insertionIntentId }` or Edit `{ elementId }`; snapshot includes
  draft ID/revision, target/base revision, values, generated/manual ID mode,
  linked-type summary, legal types/parents/members, errors, `canCommit` and
  live-operations status. Typed SetName/SetId/SetKind/SetParent/AddPort/RemovePort,
  Unlink/MoveMember, Commit/Cancel. TS resolves current target, prevents move
  cycles and revalidates ID uniqueness at commit. Avoid a free-form model patch.
- [ ] **Connections** (`connections.ts` → `PreludeConnectionEditorController`):
  open `{ sourceId, targetId, anchorId? }`; snapshot resolved names, driver side,
  declared/legacy ports, wire tuples, armed port, enabled actions and session
  revision. Commands SelectPort, RemoveWire, Disarm, Close; TS decides toggle
  versus add and groups all removals from one driver-toggle intent atomically.
  Each wiring intent commits live; closing is not rollback.
- [ ] **Processes** (`processes.ts` → `PreludeProcessEditorController`): separate
  canvas-new draft and existing-process edit sessions. Snapshot ordered step
  occurrences, current element choices, missing/container errors, arrowheads
  and valid/busy state. Add/Set/Remove/Expand step, SetArrow, Commit/Delete/Cancel.
  Existing processes have no persistent ID: initially use `{ documentRevision,
  index }` with strict conflict rejection, or introduce internal stable IDs in
  a dedicated model task. Never reuse an old index after another deletion/undo.
- [ ] **Types** (`types.ts` → `PreludeTypesController`/`PreludeTypeEditorController`):
  separate diagram and library sources in identity; snapshot rows, filter,
  selected/detail ID, linked-instance count and saved status. Type draft
  snapshot includes name/kind/ports, duplicate feedback, baseline and dirty.
  Begin/PatchFields/AddPort/RemovePort/Commit/Cancel plus SaveToLibrary,
  request Remove and DuplicateBuiltin intents. Diagram Commit uses one context
  operation; library Commit uses its store, with no document undo/dirty change.
- [ ] **Library** (`library.ts` → `PreludeLibraryController`): revisioned common
  catalog; section/filter/search/detail ID and active type/group draft.
  Select/ChangeSection/New/Revert/Commit/request Delete/Back operations all
  pass through draft guards. Group metadata draft includes name/description,
  member-tree summary, connection count and preview token; group capture draft
  additionally freezes `GroupSnapshot`, dropped-external count and source
  document revision privately in TS. Serialize writes and refresh subscribers.
- [ ] **Settings** (`settings.ts` → `PreludeSettingsController`): snapshots for
  appearance mode/resolved appearance/palettes, icon capability/current/busy,
  active style/preset summaries, editable typed style values/ranges, preview
  tokens, template-name draft and errors. Commands SetAppearance/SetPalette,
  SetIcon, ApplyPreset, SetStyleField/SetBoundaryField, Begin/Commit/CancelPreset,
  DeletePreset, ResetToBase. Define finite allowed field IDs, not arbitrary
  nested object/property paths. Color session has field ID, original/current
  color and preview revision; Preview/Commit/Cancel affect only that field.
- [ ] **Export** (`export.ts` → `PreludeExportController`):
  `ExportSnapshot { exportId, sourceDocumentRevision, renderRevision,
  format, paper: { width, height, unit }, frame, scale, baseFontPt,
  effectiveFontPt, linkFontToScale, busy, result?, errorId? }`. Begin,
  SetPaper (unit and both dimensions together), SetScale/Font/Link, AlignH/V,
  Export/Cancel. Frame-drag changes enter through the same export controller.
  Generate from a captured render/document revision; no Swift layout or PDF
  reimplementation. Restore temporary style on every exit, failure and owner
  loss. Cancelled picker does not equal exported success.
- [ ] **Presentation/lifecycle** (`presentation.ts`, `lifecycle.ts` →
  `PreludePresentationCoordinator`): typed error, confirmation, page-crash and
  supported-update snapshots. Resolve/Dismiss intents reference single-use IDs
  and go back to the owning service. Update settings/actions remain capability
  gated and reuse `UpdateContext`. Native engine-unavailable UI has its own
  minimal reload/recovery path and clears all owners; it cannot depend on a
  response from dead JS. No broad filesystem privilege is added to presentation.
- [ ] **Preview service** (`previews.ts` → native preview image adapter): typed
  requests for recent/recovery/group/style specimen with content/style/theme
  revisions, size/crop policy and opaque token. Retain `renderDiagramPreview`
  for layout; return an inert image representation suitable for the chosen
  native container. Bound size/cache, cancel obsolete requests, and discard
  late results. Do not promise UIKit can directly display every SVG; choose
  rasterization or a strictly inert preview web surface during implementation.

## Extraction prerequisites, in priority order

### P0 — before broad native presentation work

1. [ ] **Document command boundary and revisions.** Wrap existing context
   operations behind a root-mounted TS adapter with a synchronous authoritative
   latest-state/revision check. Keep one history/validation path. Existing
   callbacks close over the last render; multiple native intents in one event
   turn must serialize and see the preceding commit before mutating. Publish
   immutable DTOs keyed on top-level document revision, not nested array
   identity. Include non-dirty collapse and undo/redo changes in revisioning.
   A full store rewrite is not required if a tested root adapter suffices.
2. [ ] **Navigation and modal decisions.** Extract dirty-document exit,
   replacement, origin return, library draft guards and pending transitions.
   Establish one root dispatcher for native/DOM/keyboard/menu commands with
   live enabled/modality/busy checks. Keep provider/service effects mounted
   when native Home/Library/Settings replace React pages; hiding DOM or
   unmounting a page must not remove its only command handler.
3. [ ] **Save/open/recovery transactions.** Extract Home load/restore logic and
   `N2Diagram.writeDiagram`/`DocumentGuard` save orchestration. Capture the saved
   document ID and serialized revision before async I/O; only mark that
   revision saved. A save completing after another edit or document switch
   must not clear dirty on the current model. Serialize recovery transfer and
   writes/removals through one lifecycle owner. Return structured busy/result/
   cancellation/failure state and reject obsolete picker completion.
4. [ ] **Session transport and geometry protocol.** After the Home proof, freeze
   scene/engine/owner lifecycle, command validation, handshake/fallback,
   revision/deduplication and viewport/occupied-region conventions. One owner
   changes platform wiring and shell registration; no concurrent bridge edits.

### P1 — prerequisites for editor sheets and Library

5. [ ] **Draft validators/controllers.** Extract element ID/port/type/parent
   rules, type-name validation, process-step checks, connection patch-bay rules,
   and typed discard transitions from components. Preserve live-versus-draft
   semantics explicitly. Native presentation gets validation snapshots; it
   does not become the only place these restrictions exist.
6. [ ] **Shared catalog/store refresh.** Consolidate hook-local caches into a
   subscribed TS catalog for types/groups. Reuse safe file ID/appData migration
   utilities and existing store functions. Serialize create/rename/delete and
   validate names/IDs against current catalog revision at execution time.
   Handle corrupt-entry/load failures: saved-group loading skips bad files,
   whereas one malformed saved-type JSON currently rejects the entire load.
   Make failure/partial state observable rather than report an empty healthy
   library. Do not assume read/modify/write helpers provide multi-scene locking.
7. [ ] **Editor state/canvas adapter.** Extract mode, selection, process draft,
   Problems dispatch and saved-view orchestration from `N2Diagram`; retain D3
   refs/layout/gesture handlers in the canvas module. Define which transient
   states survive Settings/Types detours (today unmount loses them), then test
   that lifecycle. Publish geometry independently from document edits so pan
   does not generate full model snapshots at gesture frequency.

### P2 — prerequisites for Settings, previews and export completion

8. [ ] **Settings and preview transactions.** Root adapters for existing theme/
   style contexts, app icon async state, validated style fields, name draft,
   color-session rollback and coherent catalog notifications. Keep localStorage
   keys/defaults and file persistence behavior; do not create parallel
   UserDefaults truth. Preview service must work on native screens without
   depending on a mounted `RecentFiles` or `StylePreview` React component.
9. [ ] **Render/export service.** Separate temporary render style/frame/font
   state from authoritative model snapshots. Reuse `exportDiagram.ts` and
   `svgToPdf.ts`; extract renderer readiness, result and cancellation handling.
   Preview/style module singleton swaps must remain synchronous/restored in
   `finally`, or be isolated before introducing asynchronous rendering.
10. [ ] **Errors, updates and termination.** Consolidate native error/confirmation
    coordination, updater guard parity and native termination fallback. Preserve
    recovery even if the page throws. Test what survives engine loss separately
    from normal unmount; native recovery UI cannot execute TS after termination.

## Actual risks and architecture objections

- **Two navigation authorities lose drafts.** There is no global React Router
  blocker here; editor Home uses a local confirm, Settings stores a local origin,
  and Library uses pending closures. A UIKit pop, interactive dismissal or
  native route change can bypass all three. Keep native navigation provisional
  until TS acknowledges it. Do not treat `DocumentGuard` as a router guard: it
  handles host close/recovery and cannot protect Library drafts.
- **Context mutation makes old snapshots hazardous.** `cloneN2Data` is shallow;
  nested arrays/templates/elements mutate in place and some selectors (for
  example TypeEditor's count keyed on `disciplines`) can miss updates. Native
  DTO publication must depend on revision and deep-copy values. Never hand a
  Swift round-trip snapshot back to `setN2Data`: that resets history/warnings/
  dirty and can overwrite later edits. Re-resolve identities and revalidate
  commands inside the single current command boundary.
- **Async saving can clear newer edits.** Current editor/close handlers call
  unconditional `markSaved()` after awaiting a picker/write. Snapshot and
  saved-revision semantics must precede native Save exposure across screens;
  disabled buttons alone do not prevent canvas/keyboard edits or delayed
  callbacks. Cancellation/failure must not clear recovery or navigate away.
- **Process/diagnostic indices are unstable.** Process editors and fixes use
  indices, warning dismissals use original positions, insertion uses parent/
  index, and duplicate IDs can exist in malformed input. A matching screen ID
  alone is insufficient. Require exact document revision or an internal stable
  target token; reject/reopen rather than silently selecting a new occupant.
- **Live forms are not one whole-sheet transaction today.** Unlink and member
  moves persist after Cancel; connection edits commit live. Preserve one undo
  per semantic accepted operation. Do not implement whole-document rollback
  on native Cancel. A design change to staging all these operations needs an
  explicit parent decision and new behavioral coverage.
- **Library caches and guards are incomplete.** Separate hook refreshes do not
  broadcast; group-to-group selection currently bypasses dirty confirmation.
  Native split views make these flaws easier to trigger. Shared revisions,
  transition guards and serialized writes are prerequisites, not Swift fixes.
- **Rendering is still web-dependent.** Previews require DOM/D3/canvas text
  measurement and `mdo-n2`; exports use offscreen SVG and PDF conversion.
  `N2Diagram` temporarily mutates render style/model flags. A hidden engine
  must remain alive and initialized on native Home/Settings/Library; do not
  unmount the only renderer/export service when hiding React UI. Capture an
  isolated render input/revision before async picker work, exclude all native
  controls/diagnostic outlines from output, and restore temporary styling.
- **Picker/bookmark lifetime is a resource boundary.** `PreludeFilesPlugin`
  claims one pending picker; document URLs are accessed only while their
  security scope is open, then persisted as bookmarks. Reuse that plugin and
  its cleanup. Present from the active scene/controller after the Home
  container change, stage exports until picker resolution/cancellation, and
  never retain a URL string as durable access. `readBookmark` returns refreshed
  tokens; `openRecent` propagates them but plain `readTextFile` does not.
  `writeBookmark` also returns a token which the current TS writer ignores.
  Plan explicit token-refresh propagation, including recovery/recents/save
  state, rather than assuming all helpers already preserve it. Keep
  `appdata:` under Library, unprefixed diagrams under Documents and `bookmark:`
  outside sandbox Filesystem operations. Swift presentation never receives a
  broad arbitrary-path file command.
- **Anchor spaces drift.** Current actions store client coordinates once and
  clearance helpers measure DOM bars. Full native UI needs layout-versioned
  anchor rects after pan/zoom/morph, rotation/folding/window resize, keyboard,
  native bar/panel changes and selection updates. Convert SVG layout through
  D3 zoom and SVG/client geometry into documented CSS viewport coordinates;
  native maps those into the actual WKWebView/controller coordinate system.
  Verify viewport/visualViewport origin and scale; do not multiply by device
  pixel ratio or add safe areas twice. Dismiss/reanchor offscreen/deleted
  targets. Home's total-inset contract remains separate from later floating
  panel occlusion rectangles until the parent freezes editor geometry.
- **Menus can become a second mutation path.** Current key replay requires
  mounted page handlers and DOM focus. Native fields are invisible to
  `document.activeElement`; route-based enabled lists do not know an error or
  picker is up. Preserve current replay through Home, then migrate each
  command once with explicit native text-focus/modality and shared enablement.
  Check system key conflicts and responder chain after every container change.
- **Stale presentation has an independent lifetime.** A controller can survive
  React unmount, StrictMode cleanup, web reload or scene replacement. Old
  deactivation cannot clear a newer owner; stale events cannot operate on a
  later document. Bound pending requests, invalidate all on engine loss,
  subscribe before activation, and require active acknowledgement before
  removing DOM fallback. Feature fallback must never leave a screen blank.
- **Failure UI must outlive its failing layer.** Route ErrorBoundary does not
  catch provider, global-effect or dead-web-content failures. Native fallback
  must remain operable when TS cannot respond, without replacing Capacitor's
  delegates or adding unreviewed privileged operations. Recovery reduces loss
  but the existing one-second debounce/background execution window cannot
  guarantee preservation of the last keystroke after termination.
- **Scope objections:** a Home toolbar-only solution, permanent HTML modals,
  D3 action buttons left over the canvas, Swift copies of validation/storage,
  a generic JSON-to-native-UI engine, and independently advancing UIKit/React
  stacks all fail the authorized architecture. No objection to full native
  scope itself. Native API spelling/availability and geometry remain the Home
  proof/integration owner's responsibility; this static inventory is not
  evidence of device behavior.

## Phases and exclusive file ownership proposal

Each phase starts from committed shared prerequisites. These are task boundaries
for the parent, not agents launched by this research. One task owns each shared
file at a time. Separate feature files before parallel presentation work; do
not assign multiple agents to `N2Diagram`, `App`, a context or the bridge.

1. **Home proof integration gate — parent plus existing proof owner.** Reserve
   `SceneDelegate.swift`, `PreludeViewController.swift`, proposed
   `PreludeNavigationController.swift`, Home-control plugin, and
   `App.xcodeproj/project.pbxproj` for that owner/integrator. Reserve
   `Home.tsx`/tests and Home-control hook for the Home implementation owner;
   this inventory does not change them. The current plan's Home contract/task
   sequence remains authoritative. Do not let broader shell work race it.
2. **Sequential shared TS foundation — one application-service owner.** Own
   `src/App.tsx`, `src/context/DiagramContext.tsx`, `DocumentGuard.tsx`, associated
   tests, new `src/application/{document,documentFiles,navigation,presentation,
   lifecycle}.ts` and root adapters. Extract P0 decision/state services; preserve
   existing React callers. Integrator routes small Home/editor call-site edits
   after the respective file owners release them. Freeze the public document,
   navigation, draft and result APIs before consumers start.
3. **Sequential transport foundation — one bridge owner, then shell integrator.**
   Bridge owner exclusively owns `src/platform/{types,index,capacitorBridge,
   electronBridge,webBridge}.ts`, `src/utils/desktop.ts`, platform tests and new
   feature transport modules. Shell integrator alone owns shared native
   lifecycle/container/plugin-registration files, native common DTO transport
   and Xcode project/test-target membership after proof integration. Freeze
   feature-specific TS/Swift fixtures before parallel work. No Electron IPC,
   privilege or CSP change is needed just to present native UI.
4. **Feature-service extraction — bounded sequential shared-file passes.**
   Editor owner exclusively owns `N2Diagram.tsx`, its tests and new
   `application/{editor,canvas,views,problems,export}.ts`; extract these first
   so future tasks own separate files. Draft owner subsequently owns the
   element/connection/process/type/group controllers and React sheet adapters.
   Catalog owner owns library hooks/store adapters and
   `application/{catalog,library,types}.ts`, `LibraryEditor`/`TypeEditor` and
   group panel. Settings owner owns theme/style/update context adapters,
   Settings and panels plus `application/{settings,previews}.ts`. Schedule any
   overlaps (`types.ts`, shared draft types, export/preview helpers) with one
   named owner, not concurrent edits. Integrator alone handles `App` registration.
5. **Parallel feature presentation only after contracts/extractions merge.**
   Assign paired TS integration and Swift presentation tasks per frozen feature:
   editor bars/Views/Problems; element/connection/process sheets; Library/types/
   group capture; Settings/colors/previews; full Home/recents/recovery; global
   errors/lifecycle/unsupported updates. TS tasks own their new feature module,
   adapter and tests; Swift tasks own new feature-specific controllers/models/
   tests (for example `NativeEditor/`, `NativeLibrary/`, `NativeSettings/`).
   They propose shared registration/project changes to the integrator rather
   than all edit the same controller/project. Never parallelize unfinished
   `N2Diagram` extraction with agents independently changing its JSX/effects.
6. **Sequential integration/fallback audit — parent.** Own shell wiring, route
   orchestration, shared geometry and final style/CSS cleanup, documentation,
   and changelog reconciliation. Remove Apple DOM presentation only after
   each acknowledged feature is working; keep fallback renderer controls.
   Child behavior/documentation commits still require their own concise
   changelog entry under `AGENTS.md`; the integrator reconciles those isolated
   commit conflicts instead of omitting required entries. Device installation,
   final independent review and PR/integration decisions remain with the parent.

## Verification checklist for implementation owners

- [ ] Reuse current behavioral suites as parity specifications: Home/recent/
  recovery, N2Diagram (including groups/problems), DiagramContext,
  LibraryEditor/GroupLibraryPanel/TypeEditor, Settings/ThemeContext,
  AddElementModal/ConnectionPopover/ProcessModal/TemplateModal/SaveGroupModal,
  ViewControls/ExportControls, DocumentGuard/ErrorBoundary, appMenu and platform
  bridge tests. Add service tests for actual extracted rules, not copies of
  Swift layouts. Do not use fake timers in `N2Diagram.test.tsx`.
- [ ] Test malformed/unknown commands, invalid finite/range checks, disabled
  actions, duplicate request IDs, stale document/draft/catalog/layout revisions,
  replaced engine/owner/scene, StrictMode, late activation, late async completion,
  disposal ownership, plugin absence and failed activation. Assert exactly one
  mutation, history entry and picker per accepted semantic intent.
- [ ] Test dirty/draft native Back, swipe-back, sheet dismissal, Home, Settings
  origin return, browser/hash navigation, changing library rows/tabs, save
  cancellation/failure, concurrent edit during save, undo during an open editor,
  changed/deleted target and process index reuse. Assert no wrong-document write,
  no stale model replacement and no lost recovery handoff.
- [ ] Test catalog notifications, name collisions under rapid creates, linked
  type propagation/reference cleanup, group insertion/capture, live member
  changes plus Cancel, connection batch disconnect and all diagnostic fixes.
- [ ] Test preview/theme/style invalidation, missing/corrupt file, fresh bookmark
  token replacement, security-scope and staged-file cleanup, export unit changes,
  font linking/cancel and visible-geometry output. No raw active SVG injection.
- [ ] Native Codable/state validation and lifecycle tests must run as actual
  XCTest targets; Vitest does not exercise Swift. Parent runs narrow Bun tests
  first, `bun run build` and `bun run test` for integrated cross-boundary changes,
  then `bun run sync:ios`/Xcode checks per the main plan. Preserve generated
  outputs outside commits and report unavailable checks honestly.
- [ ] Parent's device matrix includes Home proof geometry, all routes/sheets,
  compact/regular/resized/folded layouts, keyboard/text focus, VoiceOver, large
  text, light/dark/system, rotation during picker and anchored action, touch/
  trackpad pinch, background/termination/recovery and older-shell fallback.
  Confirm no DOM toolbar, form, app button, menu or dialog remains exposed in
  supported normal Apple UI, including SVG-appended canvas action controls.

Research validation: static source inventory and existing-test review only;
documentation diff/coverage checks to be recorded in the handoff. No device
interaction, build/install, production changes, push, PR or subdelegation.
