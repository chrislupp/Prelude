# Shared Library contract

Implemented from `b1593ce`. This freezes the TypeScript Library application
contract for the next native presenter task. The representative JSON fixture is
[fixtures/native-library.json](fixtures/native-library.json); controller tests
execute its type and group flows. Native UIKit presentation and transport now
extend this service contract as documented in “Native Library v1” below.

## Ownership and parent root wiring

`src/application/library.ts` exports `createLibraryService`, `LibraryService`,
`LibrarySnapshot`, `LibraryDraft`, `LibrarySelection`, `LibrarySection`,
`LibraryTypeFilter`, `LibraryTransition`, `LibraryCommand`,
`LibraryCommandOutcome`, `LibraryDecision`, and the mutation API below.
`src/application/libraryReact.tsx` exports `LibraryProvider` and
`useLibraryController`. LibraryEditor and GroupLibraryPanel visibly use the
service for selection, edits, filtering, validation, decisions, and writes.
They retain the existing UI, Discard/Cancel, and separate Save/Revert actions.
The compatibility `onDirtyChange` prop is notification only, never guard
identity or command authority.

The parent mounts `<LibraryProvider>` inside NavigationProvider, outside Routes
and any DOM/native presentation switch in `App.tsx`. It creates one service,
connects its catalog subscriptions and NavigationService guard, loads both
catalogs, and disconnects at root teardown. It accepts an injected `service`;
that service must already have the intended NavigationService dependency.
The native root adapter receives this same service through root ownership (the factory
can also be used without React). `connect()` returns its owned cleanup and must
have exactly one active owner. `load()` reads both shared catalogs. Reading or
subscribing alone performs no I/O. Isolated React consumers without a root
provider use a route-owned fallback and pass that instance to their group panel.
Standalone GroupLibraryPanel also has a fallback. Remove neither service nor guard when
replacing Library DOM with native presentation.

`getSnapshot()` has stable identity until publication and is recursively frozen.
`subscribe(listener)` returns unsubscribe. `getDTOSnapshot()` returns a detached,
mutable, plain JSON copy: no N2Template instances, Sets, closures, or React state.
Snapshots include both catalog revisions/status/errors, group skip diagnostics,
filtered lists, section and selections, the last selected group content,
draft identity/revision/target revision/values/baseline/validation/dirty state,
pending operation identities, current decision, error, last write outcome, and
save enablement. `revision` is publication order; `intentRevision` changes
synchronously for draft/selection/section edits. Neither is a filesystem lock.

## Commands and outcomes

Call `command(command)`; synchronous decisions return an outcome, mutations
return a Promise of one. All shapes are discriminated by `kind`:

- `transition { expectedRevision, intent }`: expectedRevision is the current
  snapshot's **intentRevision**. Intents are `section { section }`,
  `selectType { target }`, `selectGroup { target }`, `newType`, `closeType`,
  or `closeGroup`. A target is `{ source: "saved" | "builtin", id, revision }`.
  Compute its opaque content revision with `libraryTargetRevision(dto)`.
  Target identity/content are rechecked when applying a delayed decision.
- `editType { draftId, expectedRevision, values }` and
  `editGroup { draftId, expectedRevision, values }`: use the current draft ID
  and **draft revision**, never publication revision. Type values are
  `{ name, type, inputs: string[], outputs: string[] }`; group values are
  `{ name, description }`. Edits during Save or a question are allowed and
  synchronously invalidate older draft intents/questions.
- `save | revert | delete | duplicate { section, draftId, expectedRevision }`:
  operate only on that section's active draft. Duplicate applies to types;
  a dirty source draft returns `blocked` without writing or replacing it.
  Clean saved types and built-ins duplicate persisted values and select the copy;
  built-ins support only selection and duplicate. Delete opens a typed
  confirmation, and executes only after its still-current approval.
- `filterTypes { filter, search }` and `searchGroups { search }`: queries trim
  and compare without case; type filter is All or one of the five shared kinds.
- `resolveDecision { decisionId, approve }`: false is Cancel; true is Discard
  or Delete according to the captured decision. Decisions expose the exact
  section/draft/revision and typed intent, with no executable closure in DTOs.

Non-write outcome statuses are `applied`, `decision`, `blocked`, `stale`,
`invalid`, and `cancelled`. Write outcomes are described below. The presenter
must reread state after commands; do not optimistically navigate or replace a
draft from an old snapshot. Route Back/Home uses NavigationService.request,
which presents the same `decision` through the Library service. Navigation
busy, pending writes, or another decision block competing transitions/actions.
Group draft identity/revision and pending operations are synchronous guard
inputs, including edits that remain dirty and selection changes between groups.
Stale approval never discards a newer draft. Disconnect settles questions,
invalidates operation ownership, and suppresses late UI errors/selection changes.
Route-exit questions capture the actual router visit (location key, route, and
Settings origin). An observed visit change clears and settles the old question
without discarding the draft or disconnecting the root service; the original
navigation request returns `stale`. Busy-only publications do not invalidate a
question, and stale cleanup cannot clear a newer question on a revisited Library.
This cleanup does not preflight raw history changes.

Validation is shared in `templateValues.ts`: nonempty trimmed unique saved-type
names, the five supported kinds, and nonempty unique port strings. TemplateFields
keeps its existing exports and chip-entry behavior for other callers. Group
validation requires nonempty unique trimmed names and a text description.
Validation and duplicate errors are published before writes and repeated against
the latest catalog inside the mutation boundary. Built-ins remain read-only;
file-storage capability is checked again when executing the queued write.

## Mutation boundary and persistence semantics

`library.ts` also exports `createLibraryMutations`, the renderer singleton
`libraryMutations`, `LibraryMutation`, `LibraryTarget`, `LibraryWriteOutcome`,
and `libraryTargetRevision`. `libraryMutations.execute(command, current?)`
returns `Promise<LibraryWriteOutcome>`. Commands are `createType { values }`,
`saveType { target, values }`, `duplicateType { target }`,
`deleteType { target }`, `saveGroup { target, values }`, and
`deleteGroup { target }`. `current` is a synchronous optional ownership check
for non-UI callers; the controller supplies its captured lifetime/draft revision.

One renderer-scoped queue serializes both types and groups through
**fresh read → validation/ID allocation → write → refresh**. Target content
revision, source and safe file ID are checked at execution. Names and generated
IDs come from the current catalog, never stale array indexes. Storage stays in
the existing safe app-data helpers; renames preserve IDs. Factory-injected
catalogs/storage/capability checks support isolated tests or explicit root
ownership. All consumers in one scope must share the same mutation instance.
No cross-scene/process filesystem locking, external watching, or atomic
multi-file transaction is claimed.

Outcomes distinguish:

- `written { entity, error: null }`: persistence and refresh succeeded;
  entity is detached written type/group, or null after delete.
- `written-refresh-failed { entity, error }`: persistence completed; the catalog
  keeps last good data and error status. The draft acknowledges the captured
  written values, and UI explicitly says changes were written but refresh
  failed. Do not retry as though the first write never happened.
- `persistence-failed { error }`: no successful write was acknowledged. The
  draft remains dirty. A failure after newer same-selection edits is still
  reported using operation/draft identity, independently of draft revision
  (navigation review P2). Teardown or lost ownership suppresses stale errors.
- `stale | invalid | unsupported | catalog-error { error }`: no write was
  attempted; refresh/load failure is observable rather than a healthy empty list.

A successful saved-entry edit acknowledges only the captured values as its
baseline, preserving newer edits as dirty. A New/duplicate operation only
selects its created entry if the captured draft revision is still current;
a newer New draft remains New and the created entity is available in lastWrite
and the catalog. Selection transitions are blocked during writes. A missing
clean selection closes on refresh. A missing dirty entry retains recoverable
values and selected group content, with Save disabled; Revert and explicit
Discard remain available. External changes to a target cause later writes to
return stale and require reopening it. Group loaders retain their existing
skip-invalid-file behavior but now publish diagnostics; whole-load failures
retain last good data and error state. Hooks expose status/error/revision too.

## Explicit integration followups

- LibraryProvider is mounted at the root. Native presentation must receive
  this same service; route-owned fallbacks remain for isolated consumers.
- Native screens and transport validate untrusted payloads, map outcomes and
  decisions to UIKit, and wait for TS route acknowledgment before removal, as
  documented below. Raw HashRouter history remains the foundation's limitation.
- GroupPreview remains renderer/D3. The native pipeline below reuses its
  renderer and handles style/theme/size/fonts/content and cache lifetime. The
  Group DTO remains private to TS; native receives display rows and PNG assets.
- TypeEditor and editor template-save callers still write storage directly.
  Editor group capture/SaveGroupModal also still uses direct group creation.
  They **bypass this serialized mutation boundary** until parent adapts them.
  Types can use the exact createType/saveType/duplicateType API above. Group
  capture requires a subsequent typed createGroup command using its validated
  captured group file; this metadata service deliberately does not define a
  second structure editor/capture transaction. Existing hooks continue shared
  refresh compatibility for those callers. Do not claim universal write
  serialization until these integrations land.

## Native Library v1 transport and root presentation

Implemented by `src/platform/preludeLibrary{Contract,Adapter,Preview,}.ts`,
`src/hooks/useNativeLibrary.tsx`, and `ios/App/App/NativeLibrary/`. The exact
public TypeScript declarations and strict field validators are frozen in
[preludeLibraryContract.ts](../../src/platform/preludeLibraryContract.ts).
The executable [transport fixtures](fixtures/native-library-transport.json)
cover activation, type editing, group detail, a pending discard question, and
completion. The earlier `native-library.json` remains the service contract.
Home's public and wire contracts are unchanged.

The optional `PlatformBridge.mountLibrary` capability is exposed through
`canMountLibrary()` and `mountLibrary(state, callbacks)` in `utils/desktop`.
Only the Capacitor bridge supplies it. The root `NativeLibraryProvider` mounts
inside the permanent `LibraryProvider` and outside Routes/ErrorBoundary.
`LibraryEditor` omits its DOM only while that root context has an explicit
active acknowledgment. The root Library service, catalogs and navigation guard
stay connected. Desktop, browser, missing/old plugin, invalid/oversized state,
and native errors retain or restore the existing React presentation. Settings
is mounted directly inside NavigationProvider; editor/library ordering remains.

### Exact envelopes

Register the app-local plugin as **PreludeLibrary**, with promise methods
`activate`, `update`, `deactivate`, and `complete`. Events are **command** and
**presentation**. Envelopes contain exactly these keys; no keys are optional:

```ts
activate/update({ ownerId, revision, state }): Promise<{ ownerId, revision, active }>
deactivate({ ownerId }): Promise<void>
complete({ ownerId, requestId, result }): Promise<void>
// presentation event:
{ ownerId, revision, active }
// command event:
{ ownerId, requestId, command }
// result (returned by the root onCommand callback, then delivered by complete):
{ status, error: string | null, preview: { rowId, key, png: string | null } | null }
```

`ownerId`, `requestId`, `rowId`, and preview keys are UUID v4 strings. Draft and
decision IDs are opaque service tokens (`[A-Za-z0-9-]{1,80}`). **Row IDs are not
file IDs or private storage paths.** The root keeps a private current mapping
to `LibraryTarget`, including its full content revision. Swift never receives
storage stems, file paths, group JSON/content, target content-revision strings,
URLs, selectors, scripts, route names, or a generic UI schema. Type/group names,
port names, member names and service error text are display data. No new
Electron IPC, CSP allowance, file grant, or navigation delegate is introduced.

The feature state has exact required fields: appearance; publication and intent
revisions; section; writable/busy; typeFilter/typeSearch/groupSearch;
typeStatus/groupStatus; messages; type/group rows; selectedType/selectedGroup;
typeDraft/groupDraft; members; decision. Rows contain opaque identity, display
name, source/kind or description, and port/element/connection counts. Group rows
also carry a preview key. Drafts contain id/revision/values/dirty/errors and
editable/canSave/canDelete/canDuplicate flags. A decision has
id/kind/name/section. See the fixture for complete representative state JSON.

Commands are the feature union in `NativeLibraryCommand`:

- `back` (no destination): calls `NavigationService.request({kind:"back"})`.
- `section {section,expectedRevision}`, `selectType|selectGroup
  {rowId,expectedRevision}`, `newType|closeType|closeGroup {expectedRevision}`:
  map to a service transition, with the exact current target for the row token.
- `editType|editGroup {draftId,expectedRevision,values}`: complete typed values;
  type values contain name/type/inputs/outputs; group values name/description.
- `save|revert|duplicate|delete {section,draftId,expectedRevision}`.
- `filterTypes {filter,search}`, `searchGroups {search}`.
- `resolveDecision {decisionId,approve}`.
- `preview {rowId,key}`: read-only renderer asset request.

Transition revisions are intent revisions; draft commands use draft revisions.
Swift checks current identities/revisions and enablement before emitting; TS
validates again and calls the existing service command boundary. All domain
validation, fresh-read naming, writes, discard/delete decisions and outcomes
remain there. Result statuses are exactly the service statuses, navigation
results, and `preview`; errors are carried rather than inferred as successful
writes. Failed preview results carry a null PNG and explanatory error.

### Lifetime, ordering and acknowledgments

Each bridge has one mutation/result queue. A fresh UUID acquisition registers
both listeners before activation, retires the previous acquisition synchronously,
and waits for its cleanup. Activation revision is 1; transport update revisions
are strictly increasing positive safe integers. Native also refuses a decreasing
service publication revision. Swift owns this state per Capacitor controller,
not globally across scenes, and rejects reused/retired owners. Invalid shapes
reject with `INVALID_ARGUMENT`; wrong/retired owners with `STALE_OWNER`; stale
revisions with `STALE_REVISION`. Invalid requests cannot replace a current owner.

UIKit mutations and acknowledgments execute on the main queue. Active is true
only after the child overlay is installed in the attached permanent navigation
container and laid out in a window. It owns no independent UIKit route stack.
Its safe-area and keyboard layout guides handle compact/regular window changes;
compact or accessibility text sizes show list and detail individually. Back to
list is a guarded service transition. Route Back waits for TS's acknowledged
router observation before the root removes the overlay. There is no interactive
UIKit pop/swipe that bypasses NavigationService. All fields, labels, errors,
status, search/filter controls and confirmation alerts are UIKit.

Commands run concurrently with respect to awaiting outcomes: a Back command can
await a discard decision while `resolveDecision` remains usable. Every native
request has a fresh request ID; transport suppresses duplicate IDs for the
entire acquisition, including pending writes. After 100,000 requests the
acquisition retires rather than evicting IDs and enabling replay. Native retains
at most 1,024 pending requests and consumes each completion once. Snapshot
updates and completions remain serialized. Rapid form edits are coalesced
locally until both the previous edit outcome and newer draft snapshot arrive;
Save/selection/Back wait for those fields to be acknowledged. Native never
optimistically mutates a domain selection, saved baseline, catalog or route.

Unacknowledged form input remains local to its section and draft ID across
stale, invalid, blocked, or unsent edits and unrelated publications. A stale
edit waits for a newer same-draft revision, then retries the latest coalesced
values once. Repeated rejection stops automatic retries. Save and transitions
remain disabled until the local values are acknowledged or explicitly
discarded. Draft replacement clears the local buffer and ignores late edit
outcomes; retained input is never replayed into another selection.

Oversized input stays in the fields for correction, with the unchanged wire
validators preventing transmission. Validation and nil-request errors appear
immediately in the native form without waiting for a TypeScript publication.
Retry edit resends retained values against the current same-draft state;
Discard pending input restores the shared draft values, releasing navigation
and the shared Save/Revert controls. It does not discard the shared dirty draft
or bypass its existing exit decision.

Events/replies are copied and checked for exact owner/revision. A presentation
event during its mutation is buffered until the matching reply; stale/future
or retired-owner events are ignored. Initial renderer preview requests may be
buffered until the active acquisition acknowledgment; user commands may not.
Root publication updates coalesce to the latest snapshot. Late acquisitions are
disposed; late command/preview completions cannot affect a retired owner or
route visit. Cleanup is idempotent and owner-matched; all listener removals are
attempted even after failure. Native reload/navigation/KVO, Capacitor's existing
reload-on-termination path, scene disconnect and controller teardown invalidate
the lifecycle generation, remove the child/alerts/appearance override, clear
pending request state and notify a live renderer of inactive presentation.
Queued calls from the old generation reject. Existing Capacitor delegates,
plugin registration, Home, menu replay and pinch hooks remain intact.

### Renderer-owned visible group previews

Native list/detail requests are generated lazily for visible rows and selected
detail. The root uses `renderDiagramPreview`, the exact D3/mdo-n2 pipeline used
by `GroupPreview`, waits for fonts, then fits the SVG into a 640×480 canvas and
returns **PNG base64 only**. Swift validates PNG signature, decoded dimensions
(maximum 640×480), size and matching request/row/key before constructing UIImage.
It never loads an arbitrary URL, HTML or SVG. Invalid/oversized content and
rasterization failures show native “Preview unavailable” status.

Private cache keys include full group content, style, boundary style, palette
background, light/dark appearance, output size and pipeline version. Group row
and preview tokens change with content/style/theme; both TS and Swift recheck
current tokens after asynchronous completion. A stale render cannot overwrite
new content. The root caches at most 64 preview promises per acquisition;
native bounds retained images and clears them at disposal. Rendering stays in
the web engine even while Library DOM is omitted. Group structure is displayed
as nested member labels, never edited here.

Boundary limits use JS UTF-16 string lengths on both sides: 4,096 name/port/query
characters; 65,536 description/error characters; 512 ports per direction; 10,000
rows/members; 1,024 messages/errors; PNG base64 at most 2,000,000 characters.
Counts/revisions must be nonnegative safe integers (transport revisions positive).
An oversized service snapshot uses the functional web fallback rather than
truncating a catalog or silently weakening validation. These are transport
limits, not additional persistence rules. As in the existing foundation, raw
HashRouter/history changes are observed rather than preflight-guarded; there is
no new cross-scene filesystem locking or diagram structural editing.

## Integrated validation and device handoff

The native Library implementation is integrated as `8b7cdf1`. The combined
application at `1844fac` also mounts Settings and editor draft controllers at
the root, preserving their shared ownership when presentation changes.

- Library integration checks: 55 focused tests passed; production build and
  all 1,490 tests passed before editor draft integration.
- Combined editor draft integration: 118 focused tests, production build,
  and all 1,513 tests across 92 files passed.
- The implementation owner verified 8 Library simulator tests, including
  real plugin/root/PNG preview roundtrips, plus the existing 25 Home tests.
- The combined iOS bundle synced and the signed physical-device build passed.
  It was installed successfully on the connected Duo on 2026-10-23. After
  unlocking and foregrounding Prelude, the native Library was visible on
  the inner display in landscape. The first capture exposed a compressed
  list column beside the empty-detail guidance. The column ratio now has
  required priority in wide layouts and is disabled for compact single-pane
  layouts. The regression failed before the fix; all 9 Library simulator
  tests pass with it, including empty selection and resizing.
  The corrected build was reinstalled and captured on the physical inner
  display in portrait and landscape: full-width compact list and readable
  two-column wide layout were visible. Orientation was restored to portrait.
  Evidence: `/tmp/prelude-native-library-duo-fixed.png` and
  `/tmp/prelude-native-library-duo-fixed-landscape.png`. Detailed editing,
  fold/unfold, and accessibility remain unverified.
- Independent reviews found two Library edit-recovery issues (stale edit
  completions and oversized input) and one connection-form Escape issue.
  Connection Escape is corrected in `75985be`; all 53 focused integration
  tests passed. Library edit recovery now preserves local input, waits for a
  fresh same-draft revision before one bounded retry, and exposes immediate
  Retry/Discard recovery for rejected or oversized edits. All 17 Library
  simulator tests passed on the integrated build, including the production
  root, focused text input, PNG previews, guarded navigation and resizing. The
  reviews found no other actionable issues in their scoped checks.

This handoff does not complete native Settings or native editor presentation.
