# Shared Library contract

Implemented from `b1593ce`. This freezes the TypeScript Library application
contract for the next native presenter task. The representative JSON fixture is
[fixtures/native-library.json](fixtures/native-library.json); controller tests
execute its type and group flows. No Swift screen, transport, device install,
or simulator work is included.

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
Native adapters receive this same service through root ownership (the factory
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
- Native screens and transport must validate untrusted payload shapes, map
  outcomes/decisions to native UI, and request TS navigation acknowledgment
  before native pop/dismissal. Raw HashRouter history remains the foundation's
  documented limitation.
- Existing GroupPreview remains renderer/D3. Native group list/detail needs a
  renderer-owned preview asset/readiness pipeline (style, theme, size, fonts,
  invalid content, cache lifetime) beyond this service. Group DTO includes
  content, nested disciplines, connections and elementCount; it is not an image.
- TypeEditor and editor template-save callers still write storage directly.
  Editor group capture/SaveGroupModal also still uses direct group creation.
  They **bypass this serialized mutation boundary** until parent adapts them.
  Types can use the exact createType/saveType/duplicateType API above. Group
  capture requires a subsequent typed createGroup command using its validated
  captured group file; this metadata service deliberately does not define a
  second structure editor/capture transaction. Existing hooks continue shared
  refresh compatibility for those callers. Do not claim universal write
  serialization until these integrations land.
