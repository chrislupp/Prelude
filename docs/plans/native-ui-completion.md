# Native Apple UI migration completion

The iOS/iPadOS application interface is implemented in UIKit across all routes.
React/D3 continue to draw and manipulate the diagram; TypeScript owns document
mutations, validation, history, navigation decisions, recovery and file writes.
Desktop and browser retain their React presentation.

## Diagram presentation correction — 2026-10-24

The first native editor presentation changed the interaction design too far.
The renderer-backed diagram retains its original composition, with UIKit replacing
the controls in place: floating tool palettes and zoom pill; insertion at the
revealed diagonal gap; delete/save/collapse at the element; draggable pinned
connection cards with leader lines; and an anchored, two-column port/wire patch bay.
Selection and ordered process chips use compact floating bars. Their actions stay
visible while the names scroll. Export uses inline dimensions, format, scale,
font/link, alignment and Export/Cancel controls in a compact floating panel.

The SVG remains full-size. Native occupied bounds are camera-avoidance margins,
not a smaller viewport. D3 owns anchor geometry and hover/touch reveal; bounded
screen-coordinate DTOs position native buttons. A command resolves the still-visible
anchor and checks the captured document before applying its existing TS action.
Camera/reveal geometry updates do not invalidate otherwise-current commands.

Validation for this correction: production build, **1,584 tests across 104 files**,
15 affected native tests on the Duo simulator, and production editing/export flows
on iPhone/iPad simulators. Tests cover actual UIKit insertion-button activation,
anchor positions, unchanged canvas size, compact palette separation, visible
process actions, patch-bay connections, dragged inspection offsets, export-field
editing and real SVG/PDF picker cancellation. Screenshots of native editing and
the retained React presentation were inspected; this is distinct from functional
coverage. Final logs are `/tmp/prelude-restore-final-tests.log`,
`/tmp/prelude-restore-final-build.log`, `/tmp/prelude-restore-duo-final.log`,
`/tmp/prelude-restore-ipad-final.log`, `/tmp/prelude-restore-review.log` and
`/tmp/prelude-restored-strip.log`. The Duo palette is centered in its system side
strip, with the reported top/bottom occlusions kept clear.

## Delivered surfaces

| Surface | Native implementation | Shared authority and integration |
| --- | --- | --- |
| Home actions | `PreludeHomeControlsPlugin` and managed navigation/toolbar items | Home session, `Home.tsx`, NavigationService |
| Recent diagrams, previews, recovery, opening errors and empty states | `NativeHomeShelf/PreludeHomeShelfController.swift` | `useHomeShelf`, Home operation ownership, document/recovery helpers |
| Editor toolbar, modes, Save/Undo/Redo, navigation | `NativeEditor/PreludeEditorController.swift` | EditorService and document revision/save queue |
| Views, zoom, fit, Problems, selection, process draft, export | Native editor panels and menus | EditorService plus `editorCanvas` adapters in N2Diagram |
| Insertion, element actions, collapse, container deletion, group capture and connection inspection | Native editor panels, search and action menus | Current document IDs, scene guards, group snapshots and shared Library mutation queue |
| Element, connection and process forms | `NativeEditorForms/` | Root EditorDraftProvider and element/connection/process draft services |
| Diagram types, detail, add/edit/delete, ports and Library saving | `NativeTypes/` | Mounted TypeEditor controller, shared template validation, DiagramContext and Library mutation queue |
| Library types/groups, forms, previews, search, decisions and errors | `NativeLibrary/` | Root LibraryService, shared catalogs and mutation queue |
| Settings, appearance, style/preset previews, color editing, version/update status | `NativeSettings/` | Root SettingsService and existing theme/style/update providers |
| Page render failure, Save a Copy, Home and Reload | Native HomeShelf crash variant | ErrorBoundary fallback outside the failed page; original document remains unsaved |
| Web-content restart failure | Independent UIKit recovery screen in PreludeViewController | Capacitor reload/delegates retained; reload button works without JavaScript |
| File pickers, confirmations and system keyboard menus | Existing UIKit file plugins, Capacitor UIAlertController and PreludeMenuPlugin | Shared TS decisions; native text fields retain editing shortcuts |

The editor hides its HTML toolbars, contextual instructions, forms and D3-created
application buttons only after native presentation is acknowledged. D3 element,
connection and process hit testing, group tab dragging, export-frame dragging,
pan, zoom and pinch stay on the canvas. Native floating controls leave the viewport full-size; fit/reveal use their occupied margins.
All other routes likewise retain complete React fallback until acknowledgment.

## Final implementation decisions

- The original inventory proposed many independent controllers. Views, Problems,
  export, insertion, capture and inspection are feature-specific parts of the
  editor contract, not a generic JSON widget schema. Home and Types retain mounted
  TS page controllers while native presentation replaces their DOM. Root shared
  services and draft providers remain above routes and ErrorBoundary.
- Native canvas buttons follow the same insertion gaps and element corners as
  the D3 affordances. Native connection cards retain pinning, dragging and leader
  lines. The connection editor preserves its two-column patch-bay interaction.
- Native type fields use UIKit input alerts and port rows. Search/filter/count,
  new-item reveal, full detail, validation and retry/discard for stale field edits
  are preserved. Live element membership/unlink and connection edits retain
  their existing independent undo transactions and survive Cancel.
- Group capture previews are regenerated by the renderer after native name edits.
  Group capture and diagram-type saves now join Library's write/refresh queue,
  including name allocation and a current-source check before queued writes.
- Problems include severity/opening groups, expandable notes, counts, selection,
  reveal/expand/open/fix actions and focused removal shortcuts. Native text focus
  takes precedence over application menu shortcuts. Retained keyboard handlers
  dispatch to the same TS services even while their React controls are hidden.
- iOS reports its bundled version and unsupported in-app updates. It offers no
  inactive release-page button or updater installation operation. Electron's
  updater and host failure dialogs remain unchanged.
- Typed transports validate exact shapes, bounds, owner IDs, surface/document
  revisions and completions. Unsupported or oversized states keep full React
  fallback. Late acquisitions and stale requests cannot mutate new scenes.

## Final feature contracts

`preludeTypesContract.ts` and `preludeHomeShelfContract.ts` are the exact exported
wire schemas; executable examples are `fixtures/native-types.json` and
`fixtures/native-home-shelf.json`. Their optional platform capabilities expose
`mountTypes`/`canMountTypes` and `mountHomeShelf`/`canMountHomeShelf` through
`utils/desktop.ts`. Plugins implement `activate`, `update`, `complete`,
`deactivate`, with `command` and `presentation` events.

Each transport listens before activation, acquires one owner, serializes plugin
calls, validates acknowledgments and completes each accepted request once.
Surface revisions are distinct from transport revisions. Types also binds every
command to document identity/revision. Home row IDs are opaque; callbacks resolve
them in TS, so native actions never accept file paths. Preview-only updates do
not invalidate an already displayed Home row. Crash actions use the same Home
shelf envelope with a separate crash-state variant. No plugin evaluates an
incoming selector, script, URL or path.

Editor additions are in `preludeEditorContract.ts` and its existing fixture:
`tools`, problem source/removal metadata, export availability and typed
insertion/element/capture/inspection actions. Completion adapters project shared
service outcomes into the exact wire result instead of spreading internal fields.
Editor subscriptions refresh immediately to cover route changes acknowledged
before React attaches its listener. Camera readouts and completed preview images
publish without expiring otherwise current editor commands; document, draft,
mode and selection changes still invalidate their targets. Actual viewport resizing
preserves the same diagram point at its center; opening floating controls does not
resize the SVG. Publication
coalesces child renders with parent layout reconciliation, so a changed canvas
cannot be sent with the preceding document revision.

## Earlier migration verification

The final production build and iOS sync passed. The final JavaScript suite passed
**1,581 tests across 103 files**. The publication regression failed before its fix
and passes afterward. The complete production forms/group workflow passed three
consecutive iPhone simulator runs after the fix; all nine native editor/Types/Home
integration cases also passed on the final code.

Native coverage comprises 63 XCTest cases: a complete iPhone simulator pass,
a complete Duo pass of the preceding 62-case suite plus the added reload test,
and iPad coverage with the one color-normalization assertion corrected and its
affected suite passing. Final editor changes were rerun on iPhone; viewport
centering and real SVG/PDF export were verified on iPad, and export on Duo.

Production simulator workflows cover native Home → editor → Types → editor;
recovery and missing-file errors; Library and Settings; element/connection/process
editing; group preview/save/cancel/collapse/ungroup; Views/export controls and
fallback after presentation loss. SVG/PDF checks inspect the actual staged files,
cancel the system picker, and verify temporary-file cleanup. Screenshot inspection
covers Home previews, type forms and compact/regular editor layouts.

Local evidence (temporary files, not repository artifacts):
- `/tmp/prelude-migration-iphone.log`, `/tmp/prelude-migration-duo.log`:
  complete native suite runs.
- `/tmp/prelude-ipad-final.log`, `/tmp/prelude-geometry-ipad.log`:
  final iPad affected suites, viewport center invariant and export picker.
- `/tmp/prelude-final-ipad-images/830354B2-7C29-497A-B197-EDBFE98A861C.png`:
  corrected iPad native export panel and visible figure.
- `/tmp/prelude-coalesce-before.log`, `/tmp/prelude-coalesce-tests.log`:
  failing/passing publication regression.
- `/tmp/prelude-coalesce-native.log`, `/tmp/prelude-complete-native.log`:
  final repeated group workflow and nine affected native integration tests.
- `/tmp/prelude-complete-tests.log`, `/tmp/prelude-complete-build.log`,
  `/tmp/prelude-coalesce-sync.log`: final JavaScript suite, production build and
  iOS bundle synchronization.

Regression coverage includes the missed route acknowledgment before editor
subscription, exact command-result envelopes, empty native type catalogs, stale
input recovery, asynchronous save settlement, replacement documents, serialized
Library writes and native text-field menu precedence.

## Verification limits and retained platform constraints

Physical Duo folding, device-specific placement and assistive-technology tuning
remain hardware follow-up, as requested. Simulator checks do not claim a physical
VoiceOver audit, every OS release or a real OS process kill. Deployment remains
iOS 15; newer APIs retain availability guards.

Raw external hash/history changes are observed but not preflight guarded;
application/native navigation uses the shared guarded service. File writes are
serialized per renderer, with no cross-scene storage lock. Recovery retains its
existing debounce and visibility/pagehide flush; suspension cannot guarantee
unlimited JavaScript time. These are retained platform constraints, not missing
native UI surfaces. No physical device installation, push or PR is part of this
final verification pass.
