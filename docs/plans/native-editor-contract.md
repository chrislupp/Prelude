# Shared editor control contract (v1)

This bounded extraction follows the editor/canvas sections of
[native-ui-inventory.md](native-ui-inventory.md) and the existing
[navigation foundation](native-navigation-foundation.md). It supplies shared
editor authority and React parity. Native presentation and canvas actions are now
implemented in the final sections below; see [migration completion](native-ui-completion.md).

## Root wiring (parent integration)

Prerequisite: parent `4eeb590` supplies synchronous
`DiagramContextValue.getHistoryState()`. This worktree cherry-picked it as
`ca8c5c2`; the parent already owns the original and should integrate only the
subsequent editor implementation commit.

Parent integration now mounts `EditorProvider` from
`src/context/EditorContext.tsx` inside `NavigationProvider`, outside the existing
route/error boundary:

```tsx
<HashRouter>
  {/* existing theme/update/style providers */}
  <DiagramProvider>
    <NavigationProvider>
      <EditorProvider>
        <NavigationDocumentGuard />
        {/* existing main, ErrorBoundary, Routes, DocumentGuard, menu, etc. */}
        {/* future native editor adapter subscribes here, outside Routes */}
      </EditorProvider>
    </NavigationProvider>
  </DiagramProvider>
</HashRouter>
```

Mount exactly one provider per document/scene root, inside both foundation
providers. `useEditor(): EditorService` and `useEditorSnapshot(): EditorSnapshot`
provide injection and `useSyncExternalStore` subscription. The plain
`createEditorService(dependencies)` is available to non-React hosts. Root
provider cleanup disposes its service and navigation subscription; its microtask
cleanup tolerates React StrictMode's effect replay. Explicit non-React owners
must call `dispose()` on scene destruction.

The DiagramContext owner must also expose stable
`subscribeDocumentSaves(listener: () => void): () => void` and synchronous
`hasPendingDocumentSaves(): boolean`. Subscription has no initial callback;
listeners run after each save is enqueued (with the queue tail assigned) and
after each success, cancellation or failure, with current pending state.
Overlapping requests remain pending until all finish. Listener exceptions are
isolated from save outcomes and other listeners; unsubscribe is idempotent.
`EditorProvider` subscribes once to the stable owner, refreshes the service on
these notifications, and unsubscribes during cleanup/StrictMode replay. This
keeps attached toolbar and detached snapshots current for external close-saves
even when settlement causes no React document render. Non-React owners must
provide the same observation and cleanup around `refresh()`. The editor's own
Save lock remains held until its dispatch completes, beyond queue settlement.
Save serialization, recents and acknowledgment ordering are unchanged.

For current desktop/browser compatibility, `N2Diagram` mounts a fallback
provider only when a root provider is absent. It always consumes an existing
root service, so adding root wiring does not produce two controllers. The
fallback's lifetime is the diagram route; only root wiring preserves domain
transients across Settings/Types detours. Native transport and presentation are still pending; parent App wiring is now
integrated.

## Frozen feature API

`src/application/editor.ts` is the authoritative exported TypeScript contract.
`fixtures/native-editor.json` records complete ready, selected, process-draft,
modal, saving, error and detached snapshots; every command kind has a valid
representative JSON intent. A service test checks the initial snapshot and
runtime intent validation against these fixtures.

```ts
interface EditorService {
  getSnapshot(): EditorSnapshot;
  subscribe(listener: () => void): () => void;
  refresh(): void;
  isNavigationBlocked(): boolean; // live in-process guard read; no publication
  intent(command: EditorCommand): EditorIntent;
  dispatch(intent: EditorIntent): Promise<EditorResult>;
  registerCanvas(adapter: EditorCanvasAdapter): () => void;
  dispose(): void;
}
interface EditorIntent {
  document: { documentId: string; revision: number } | null;
  stateRevision: number;
  command: EditorCommand;
}
interface EditorResult {
  status: "applied" | "unchanged" | "blocked" | "stale" |
          "cancelled" | "failed" | "invalid";
  document: { documentId: string; revision: number } | null;
  stateRevision: number;
  error: string | null;
}
```

Snapshots are recursively frozen, detached JSON objects with `schemaVersion: 1`.
Identity stays stable until a value changes. Selection and occurrence arrays
retain identity across unrelated camera/status updates, preserving D3 hit areas
and hover behavior. A snapshot contains:

- `document`: ID, revision, display label (basename or Untitled), dirty flag and
  saved revision, or null. Full paths and serialized document bytes stay private.
- `stateRevision`, `mode`, `enabled`, `canvasAttached`, `modal`, `busy`, `error`.
- `canSave`, `canSaveAs`, `canUndo`, `canRedo`, `canSetMode`, `canNavigate`.
- `selection`: ordered diagram-order `{id, name}` rows; `canWrapGroup`,
  `canWrapPartition`, `savableGroupId`, `canSaveGroup`.
- `processDraft`: ordered `{id, name, occurrence}` rows (repeated IDs retain
  separate occurrences), `arrowheads`, `canCommit`.
- `problems: {open, counts: {error, warning, note}, canToggle}`;
  `views: {open, canToggle}`. Only errors/warnings light the toolbar badge.
- `canvas: {zoom, activeViewId}`; each value is null without a matching adapter.

`stateRevision` advances synchronously on command-relevant feature changes; camera
readout updates publish without expiring otherwise current commands. Modal and
operation changes still advance the revision. Native callers must use the document
version and feature revision from the snapshot they actually presented. Never
rebase a delayed native intent by calling `intent()` on receipt: that helper is
for immediate local UI commands. `isEditorIntent(unknown)` validates exact JSON
field sets, primitive types, safe integer revisions/occurrences and enums;
`dispatch` also performs this check. Unknown or extra fields are invalid.
A changed document version or feature revision returns stale before a mutation.
An absent document accepts only the commands meaningful on the existing empty
canvas (modes/navigation/panels); save is disabled.

| Command `kind` | Additional JSON fields | Behavior |
| --- | --- | --- |
| `save`, `saveAs` | none | Existing ordered document save queue, captured before awaiting |
| `undo`, `redo` | none | Undo trims last process occurrence first; Redo uses document history |
| `setMode` | `mode: pan/select/connections/processes/export` | Clears selection outside Select; draft outside Processes |
| `navigate` | `to: home/settings/types` | Existing NavigationService decision and origin path |
| `toggleSelection`, `deselect` | `elementId` | Validated visible selection; remove one row |
| `clearSelection` | none | Deselect all |
| `wrap` | `type: group/partition` | Collision-free default name; one existing document transaction |
| `requestSaveGroup` | none | Save exactly the selected container through current sheet adapter |
| `saveGroup` | `elementId` | Same request from a container's existing D3 button |
| `toggleProblems`, `toggleViews` | none | Mutually exclusive; Export closes both; Problems leaves Export |
| `addProcessStep` | `elementId` | `stepsFor` expansion/solver loops and `mergeRepeats` |
| `removeProcessStep` | zero-based `occurrence` | Remove one visit; merge newly adjacent repeats |
| `trimProcess`, `cancelProcess`, `commitProcess` | none | Backspace/Undo, Escape/Cancel, Enter/Add Process |
| `setProcessArrowheads` | boolean `value` | Draft-only arrowheads preference |

There is no history entry for selection, mode or process drafting. Commit adds
one process transaction; Group/Partition delegates once to `wrapInContainer`,
preserving mixed-depth semantics. Collapse/view manipulation remains in the
foundation with its existing nondirty semantics. Save uses a synchronous lock;
repeat Save/Save As and shared editor mutations/navigation are blocked while
pending. Existing local canvas/form mutations may still advance the document;
the save foundation preserves those newer edits. A failed save retains an error
until a new save or document replacement; late completion/error cannot affect a
new document or release a newer operation's lock. Results report the final
feature revision after the operation lock clears.

`refresh()` is an in-process observation hook for adapters, never a wire command.
The root adapter reads synchronous `getDocumentState`, `isDocumentCurrent`,
`getHistoryState`, `getCurrentModel`, and current mutators. The stable
`DiagramContextValue.getCurrentModel(): N2Data | null` accessor reads `currentRef`
immediately, including replacements, mutations and history before React renders.
It returns the exact model, preserving diagnostic irregularities; editor reads
never serialize or convert it. This is an **IN-PROCESS READ-ONLY** convention,
not a detached snapshot: callers must mutate only through existing DiagramContext
methods and must never send the model over a native wire. It changes observation
timing only; history and serialization formats are unchanged. Diagnostic counts
remain cached by model/warning inputs across pan/zoom frames; model instances
and functions never appear in the feature DTO.

## Canvas registration and transient lifecycle

`EditorCanvasAdapter` is a private typed binding, not a native payload:

```ts
interface EditorCanvasAdapter extends EditorSceneFormsAdapter {
  documentId: string | null;
  blocked(): boolean;
  summary(): { zoom: number | null; activeViewId: string | null };
  requestSaveGroup?: (snapshot: GroupSnapshot) => void;
  reset(): void;
}
```

`registerCanvas` replaces the current binding and returns owner-scoped cleanup;
a stale detach cannot reset or clear its replacement. Registration and owned
cleanup reconcile document identity while the previous adapter is still reachable,
so React's document-keyed cleanup resets local scene refs before a replacement
binding inherits them (also under StrictMode). Same-document detach retains domain
transients. Bindings apply only to the same document ID. Without a matching
binding, mode changes, panel toggles, camera
summaries and Save Group requests are explicitly unavailable. Domain Save,
history, selection and process-draft operations can outlive canvas DOM while
the diagram route is active. A native presenter must register real form/modal
and Save Group ownership before enabling those corresponding actions; a dummy
binding would falsely claim that presentation is attached.

`N2Diagram` registers its local sheet callback, receiving a detached group
snapshot captured from the synchronous current document, and modality refs
for add menu/form, element form, connection popover, process form, delete choice
and Save Group modal. `useEditorSceneState` updates those refs and refreshes
availability before React commits. The root adapter registers an `editor`
navigation guard so another navigation caller also observes busy/modality and
invalidates a delayed decision on a newer draft. Its `isNavigationBlocked()`
check reads live editor operation, document-save queue and matching scene modality
without publishing or consulting navigation's own lock. An external close-save
that cancels or fails without a React render therefore cannot leave navigation
blocked by a cached `busy` snapshot. Navigation-derived enablement is excluded
from that guard's revision to avoid self-invalidating a transition.

Document replacement (including clearing to null) synchronously resets mode,
selection, process occurrences/arrowheads, panel status, save error and operation
ownership. The canvas reset seam clears local forms/popovers, pinned inspection,
active problem/view and pending camera work. A late D3 selection/process/group
hit retains the document ID that installed it and cannot mutate a newly opened
document with reused element IDs. Feature state remains bound to its original
document through Settings/Types detours; a root-mounted controller retains its
mode/selection/draft and panels when the canvas detaches, disables presentation
callbacks, and restores them only for the same document. Page-local forms,
export options and active-view/camera summaries still end with canvas DOM.

D3 rendering, hit regions, geometry refs, pinch/drag/pan, export artboard work,
zoom transitions and post-layout camera acknowledgment remain in `N2Diagram`.
Only zoom and active-view summaries are observed; no full model or geometry is
published on pan frames. Native occupied regions/anchor geometry remain a
separate future canvas contract.

## Remaining bounded steps

`editorCanvas.ts` supplies typed **private in-process** seams consumed by current
React Views, Problems and export controls, plus the form modality/reset seam.
These are not registered wire commands or native-ready feature controllers:

1. Views: extract saved view capture/load/recapture/rename/delete, percentage
   draft/validation, collapse-plus-post-layout acknowledgment and native occupied
   regions. Home/Fit/zoom remain actual canvas methods.
2. Problems: extract current rows, focus/open selection and fixes by problem key
   plus document revision. Current DOM fixes still pass `Problem` callbacks;
   process indices/QuickFix objects must not cross a native bridge.
3. Export: extract dimensions/unit atomic updates, scale/font/alignment drafts,
   async busy/results and errors. The current `requestExport` seam retains the
   existing fire-and-forget callback; it is not evidence of export completion.
4. Forms: extract element/connection/existing-process drafts and deletion/save
   group decisions into durable revisioned sessions. SaveGroupModal and Library
   storage remain untouched and page-owned here. Dirty draft detours/shared
   modal stack still require those feature controllers.
5. Overlays: replace D3 action presentation and React inspection hints with
   native anchors, keeping canvas hit testing/geometry and camera timing. This
   pass does not hide any desktop/HTML controls or install Apple controls.
6. Native transport: root presenter subscription, scene teardown, validated host
   messages and native selection/toolbar/process presentation consume this v1
   contract after App mounts the provider. No generic JSON UI schema is needed.

## Verification

Narrow tests cover service sequencing, exact JSON fixtures, stale versions,
modal/mode guards, save busy/errors/replacement, owner cleanup, selection and
process pruning, repeat/removal/cancel/Undo/Redo/commit semantics. Root adapter
tests exercise StrictMode lifetime, real mixed-depth one-transaction wrapping,
same-turn history/model reads, irregular model preservation, external cancelled/failed
save notifications without a document render, scene replacement/detours and modal refs.
Replacement tests run with and without StrictMode; a real N2Diagram element-form
test covers reused element IDs and verifies the previous form closes. Real
N2Diagram toolbar tests also cover external save → edit → cancellation/failure,
with and without StrictMode, requiring controls to reenable on settlement alone.
Save observation tests cover success, overlap, draining, listener errors and
idempotent cleanup; the editor adapter verifies its own Save lock survives the
queue's settlement notification. Navigation guard reads remain publication-free.
Existing D3 tests cover canvas/group/save/Problems behavior; an added integration test verifies
that toolbar and keyboard Undo share the draft dispatcher.

Run the focused editor/context/component/page tests, then `bun run build` and
`bun run test`. No device, simulator, install, push or PR work is included.

Verified for the editor foundation fixes on parent `a7349e3`: focused editor,
context, navigation and N2 page tests (**10 files, 265 tests passed**),
`bun run build`, and one full `bun run test`
(**85 files, 1,416 tests passed**). `git diff --check` passed.

Regression evidence for the editor foundation fixes: on parent `a7349e3`, eight
new root-adapter cases failed across ordinary React and StrictMode (modal leak,
cancelled/failed external save navigation, and normalized-away process step).
The original four root-adapter cases passed. All eight regression cases now pass;
the checks above include them and the additional lifecycle/reader coverage.

Verified save observation on parent `fedbeed`: narrowed context/lifecycle tests
(**3 files, 117 tests passed**), expanded editor/navigation/save tests
(**7 files, 154 tests passed**), `bun run build`, and one full `bun run test`
(**85 files, 1,436 tests passed**). `git diff --check` passed. Validation reused
the parent checkout's existing dependencies; no install was performed.


## Native editor presentation

`PreludeEditor` implements `activate/update/complete/deactivate` with listener-before-activation,
owner replacement, monotonic transport and surface revisions, and renderer lifecycle cleanup.
`src/platform/preludeEditorContract.ts` and `fixtures/native-editor-surface.json` are the exact
bounded contracts. UIKit owns floating palettes, Views/Problems popovers, selection/process chips, and inline export fields;
TypeScript owns every operation. Canvas commands include the captured document and surface
revision. Saved-view/problem targets are stable IDs resolved against the current scene immediately
before execution. Input alerts and action sheets cannot retarget a newer revision.

The acknowledged geometry describes camera-avoidance margins. The SVG viewport remains full-size. Touches
outside controls pass through to D3. The overlay sits above Capacitor's nested web host and below
native element/connection/process forms. Inactive/lost presentation restores the existing DOM.
Export completion is awaited, its content is captured before a picker, and failures remain visible.

Validation includes exact transport/lifecycle tests, the existing N2 regression suite, and
`PreludeEditorTests` production-app simulator checks of Views, export units, viewport bounds,
overlay ordering, and fallback. The native form production test now commits its process draft
through the native editor. The `tools` snapshot also covers searchable insertion, named element actions (including
before/after/inside placement), container deletion choices, group capture/PNG preview, and
connection inspections. Their D3 button drawings and DOM counterparts are hidden only after
native acknowledgment; direct D3 hit targets, diagram rendering, and camera gestures remain.
Group captures and diagram type saves share `libraryMutations` write/refresh serialization.
The Types route uses the integrated native Types presentation.


Final integration also refreshes the editor on subscription to capture router
acknowledgments that occur before React attaches its listener. Native completion
payloads contain only status/error/state. Problems snapshots include source and
removal classification; export publishes availability while a frame is absent.
Group name edits regenerate the renderer preview before the shared queued save.

Native state publication coalesces child renders with parent layout reconciliation,
so a document mutation cannot display updated tools with the preceding document
revision. Stale command rejection still uses the exact committed surface revision.


## Canvas controls and retained presentation

The `canvas` DTO carries bounded CSS-viewport dimensions, the remembered bar strip,
visible control anchors, connection-card positions and a connection/popover anchor.
`useNativeCanvas` observes the existing D3 reveal/position data, coalesces measurement
with animation frames, and excludes geometry-only publications from command revisions.
It never accepts native selectors, scripts or file paths. `canvasAction` resolves a
currently visible opaque anchor ID to an existing insertion/element command; obsolete
gaps are not retargeted. `moveInspection` translates a native drag back through the
current zoom; pin/close remain scene-local operations.

UIKit preserves the original floating palette, compact zoom/selection/process bars,
anchored insertion/deletion popovers, draggable inspection cards, two-column native
port/wire patch bay and compact export panel. Export fields commit on keyboard Done;
other export controls wait for that value to be acknowledged. Oversized names scroll
without pushing process Add/Cancel offscreen. The Duo strip uses its actual unobscured
height for overflow, leaving a gap between tool groups.
