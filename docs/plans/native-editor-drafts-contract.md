# Shared editor form controllers (v1)

This extraction on parent `490a131` covers **AddElementModal** (custom add and
edit), **ConnectionPopover** (live patch bay), and **ProcessModal** (existing
process edit). React now presents the same controllers that native Apple forms
will consume. It does not install UIKit sheets or complete the template, type,
group capture, deletion-choice, or AddElementMenu migrations.

## Root integration

The application root mounts exactly one `EditorDraftProvider` from
`src/context/EditorDraftContext.tsx`, inside DiagramProvider, NavigationProvider
and EditorProvider, **outside Routes and the presentation/error boundary**:

```tsx
<DiagramProvider>
  <NavigationProvider>
    <EditorProvider>
      <EditorDraftProvider>
        <NavigationDocumentGuard />
        {/* existing route tree and document guards */}
        {/* native forms adapter subscribes here, outside Routes */}
      </EditorDraftProvider>
    </EditorProvider>
  </NavigationProvider>
</DiagramProvider>
```

App.tsx now installs this root wiring. N2Diagram retains a compatibility
DraftProvider for isolated rendering when a root provider is absent, reusing
the existing EditorProvider. The fallback ends with the canvas route; the
application root instance survives route presentation changes.

`useEditorDrafts()` returns `{element, connection, process, isOpen, refresh}`;
`useDraftSnapshot(controller)` uses `useSyncExternalStore`. The provider reads
synchronous DiagramContext getters through refs, observes document renders,
registers an independent root navigation modality guard, and refreshes editor
availability on controller publication. It survives StrictMode replay and
owner cleanup disposes all controllers. `isOpen()` reads matching document
identity without publishing; replacement cannot leave a stale modality guard.

N2Diagram's existing D3 hit regions open these controllers through its small
canvas adapters. Callbacks retain the exact document version that installed
them. Problems expansion captures its own resulting version before opening;
a later external mutation rejects a delayed camera/open callback. Canvas
anchors and focus return remain local presentation data. Form refs and
`useEditorSceneState` still provide synchronous chooser/scene cleanup; the
root draft controllers are the authority for the three forms' modality.
The canvas registration reads `drafts.isOpen()` synchronously, so opening and
closing a form affects editor availability before React commits. Native
presenters must preserve that check when registering the real editor canvas
adapter; they must not supply a dummy presentation binding.

Plain hosts can use `createElementDraft`, `createConnectionDraft` and
`createProcessDraft` with `DraftDependencies` from `editorDraft.ts`. Dependencies
are private, synchronous in-process reads and existing context mutators, never
native payloads. Call `refresh()` after observing a document change and
`dispose()` on owner destruction. Dispatch itself always checks the live
version even before an observation/render. No current-model read serializes or
converts N2Data; published DTOs contain detached recursively frozen JSON only.

## Frozen envelope and outcomes

The exported interfaces in `elementDraft.ts`, `connectionDraft.ts`,
`processDraft.ts`, and `editorDraft.ts` are the source of truth. Complete example
snapshots and every command's representative JSON intent are frozen in
[fixtures/native-editor-drafts.json](fixtures/native-editor-drafts.json), checked
by `EditorDraftContext.test.tsx`. Fixture IDs are illustrative opaque values.
Examples for commands such as Unlink, Remove Pair and Expand Step require the
corresponding linked element, wire or legacy-container state; the list is a
vocabulary, not a sequence to replay against a single fixture snapshot.

```ts
interface DraftMeta {
  schemaVersion: 1;
  draftId: string;                  // new on each successful begin
  draftRevision: number;            // advances on any published state change
  document: { documentId: string; revision: number } | null;
  open: boolean;
  stale: boolean;
}
interface DraftIntent<C> {
  draftId: string;
  draftRevision: number;
  document: { documentId: string; revision: number } | null;
  command: C;
}
interface DraftOutcome<S> {
  status: "applied" | "unchanged" | "cancelled" | "invalid" | "stale";
  state: S;
}
interface DraftController<S, C> {
  getSnapshot(): S;
  subscribe(listener: () => void): () => void;
  intent(command: C): DraftIntent<C>;
  dispatch(intent: DraftIntent<C>): DraftOutcome<S>;
  refresh(): void;
  dispose(): void;
}
```

State identity is stable until publication. All numbers are nonnegative safe
integer revisions/occurrences. `dispatch` validates exact envelope/command
field sets, primitive types, enums and string bounds (10,000 code units),
including unknown/extra fields; `isElementDraftCommand`,
`isConnectionDraftCommand`, and `isProcessDraftCommand` expose those same
checks. Semantic restrictions are checked again at execution, against the
exact current model. Ambiguous duplicate element IDs cannot resolve a target.

A caller submits the document and draft revisions it actually presented.
`intent()` is only a convenience for immediate local React actions. Never
rebase delayed native events by constructing an intent when they arrive.
Transport engine/scene/owner identity and request deduplication belong to the
parent's native transport, not these in-process controllers. An accepted intent
advances draft revision synchronously, so replaying it cannot mutate twice.

`document` is the session's **accepted version**, not an invitation to replace
a model with the snapshot. Every owned live document transaction reads and
accepts the resulting version before returning. Same-turn subsequent owned
commands work. Any external model/history change, including collapse, marks
the session stale and rejects further field/live/commit/delete commands.
A same-document stale form remains visible with explicit document field error;
close and reopen to revalidate. Document replacement/clear closes the old
session, including when IDs or process positions are reused. Cancel may close
a stale session, but still requires the matching draft identity/revision; an
old Cancel cannot close a newly opened draft. Connection Escape has the same
local dismissal exception: a structurally valid intent with the matching
draft identity/revision and accepted document envelope may disarm, then close,
despite an external document revision or missing endpoint. Obsolete Escape
intents cannot disarm or close a replacement form. Neither dismissal restores
a model or bypasses current-document checks for document mutations.

`begin` is an in-process adapter operation, not a wire command. Element begin
accepts `{elementId}` or `{index?, parentId?}`; connection begin accepts source
and target IDs. A host must validate the opening event's document version before
calling either, as the canvas adapters do. Existing-process begin requires
`{document: DocumentVersion, index}` and rejects an obsolete version before
resolving that index. Subsequent process commands contain no process index.
The opaque `processId` binds its private index to that exact document version;
even removing a preceding process invalidates the session. Negative or
noninteger insertion/process indices reject.

## Element form

`ElementDraftSnapshot` adds `mode`, `elementId`, `values` (name, id, type,
inputs, outputs, nullable parentId), `idManuallyEdited`, `inputText`,
`outputText`, `memberToAdd`, nullable `linkedType: {id,name}`, `legalKinds`,
`parents`, `members`, `addableMembers`, `supportsIO`, `isContainer`,
`fieldErrors`, and `canCommit`. Item lists are `{id,name}` JSON rows.
Field error keys are `name`, `id`, `type`, `parentId`, `document`.

| Command kind | Additional fields |
| --- | --- |
| setName, setId, setInputText, setOutputText, setMemberToAdd | value: string |
| setKind | value: explicit / implicit / solver / driver / datablock / group / partition |
| setParent | parentId: string or null |
| addPort, removePort | side: input / output; name: string |
| moveMember | memberId: string; intoContainer: boolean |
| unlink, commit, cancel | none |

Name and ID trim on commit. ID generation uses the existing slugify and
collision suffixes until a manual ID edit. Duplicate IDs block commit.
Ports trim and deduplicate when added; Enter in a React port field issues
Add Port and does not commit. All seven kinds remain available, except a
populated container must remain group/partition. Linked types lock kind and
I/O until Unlink. Parents exclude self and descendants; adding members excludes
self, descendants and ancestors. Removing a direct member moves it beside its
container in the container's current parent. Changing parent discards the
original insertion gap index and appends at the chosen parent.

**Unlink and member Add/Remove each commit immediately through the existing
context operation, with one undo entry each. They survive Cancel.** Name,
ID, kind, parent and ports remain draft-only until one Commit transaction.
Cancel discards only those fields. It never rolls back membership, unlink,
other document changes, or the whole document. React/native presenters must
communicate the same immediate behavior.

## Live connection patch bay

`ConnectionDraftSnapshot` adds nullable `source`/`target: {id,name,type}`,
`driverSide: out / in / null`, `outputs`/`inputs` arrays of
`{name,undeclared,wireCount,armed}`, `connections: {outputName,inputName}[]`,
nullable `selected: {side,name}`, and `fieldErrors` (`document`, `target`, `port`).
The internal `DRIVER_PORT` string is `"\u0000driver"` for DOM geometry only;
no Select Port command names that static port.

| Command kind | Additional fields |
| --- | --- |
| selectPort | side: out / in; name: string |
| removePair | outputName: string; inputName: string |
| escape, cancel | none |

Either column can arm first. Opposite-column clicks toggle the pair and keep
the first row armed for fan-out. Same-column clicks move or clear the arm.
Legacy connected names join declared ports and carry undeclared feedback.
Existing context AddConnectionAutoVars behavior is retained. Exactly one
driver/solver side becomes a static single port; clicking the other side
couples by name. Legacy mismatched pairs for that variable are collected and
removed with **one `removeConnections` call and one history transaction**.
Direct wire removal uses the same batch boundary. Escape first disarms, then
closes, including in stale forms or after either endpoint disappears; disarming
also clears the published ports' armed flags. Cancel/Close never reverses
accepted live connections.

## Existing process form

`ProcessDraftSnapshot` adds opaque nullable `processId`, `steps: string[]`,
`arrow`, `choices: {id,name}[]`, `rows`, `fieldErrors` (`steps`, `document`),
and `canCommit`. Each row is `{id, issue, container}`; issue is null, `empty`,
`missing`, `container`, or `adjacent-repeat`. Container is null or
`{id,name,type,memberCount}` for legacy feedback/Expand presentation.

| Command kind | Additional fields |
| --- | --- |
| setStep | occurrence: nonnegative integer; elementId: string (empty clears) |
| removeStep, expandStep | occurrence: nonnegative integer |
| setArrow | value: boolean |
| addStep, commit, delete, cancel | none |

Choices exclude containers and ambiguous IDs. Missing and legacy-container
steps remain visible without serializing/converting the current model.
Expand uses existing memberSteps/mergeRepeats, including solver loops; an
empty container is removed. Expansion may leave fewer than two steps and the
form supports repair with Add Step. Normal Remove Step stops at two. Commit
requires at least two existing non-container targets, no empty or adjacent
repeated steps; valid nonadjacent visits are preserved. Save and Delete each
call the current context exactly once. All other process fields are draft-only;
Cancel makes no document/history change.

## Validation and remaining presentation

Tests cover the same React behavior suites through real DiagramContext
mutators, same-turn controller commands, frozen/detached/stable snapshots,
root StrictMode lifetime, presentation detachment and navigation guards,
manual/generated IDs, linked and parent/member restrictions, live Cancel,
accepted own revisions, external edits/history/replacement, legacy patch-bay
batches/history, process index reuse, missing/container/repeated-step validation,
and D3-to-root opening/modality. The fixture test freezes the three explicit
DTOs and full command vocabulary; there is no generic form schema.

The parent still owns App registration, native transport/Swift Codable tests,
engine/scene/request ownership, UIKit sheets and controls, accessible keyboard
and focus/dismissal handling, layout-versioned anchors/occupied regions, and
acknowledged removal of these React presentations on supported Apple hosts.
AddElementMenu, template/type/group sheets and delete choice are later bounded
work. No platform/Swift/Xcode, document/history/save queue, editor core,
Settings, Library, or App files are changed here. No simulator/device/install,
subdelegation, push or PR is part of this implementation.

Verified in this worktree: focused form/controller/canvas tests (**8 files,
237 tests passed**), `bun run build`, and one full `bun run test` (**86 files,
1,459 tests passed**). `git diff --check` passed. The worktree reused the parent
checkout's installed dependencies through an ignored node_modules symlink;
no dependency install or lockfile change was needed.

## Native element, connection and process presentation

`NativeEditorFormsProvider` is mounted inside the root `EditorDraftProvider`,
outside the routes. It acquires one `PreludeEditorForms` owner for the displayed
form/document/draft identity. Matching active acknowledgment alone hides that
form's React controls; acquisition failure or a lost native owner restores the
same shared draft in React. Existing canvas close/focus and committed-element
camera callbacks still run through the form adapter.

The optional `mountEditorForms` capability uses `activate`, `update`, `complete`,
and `deactivate`, and `command`/`presentation` events. Exact JSON types and bounds
are in `preludeEditorFormsContract.ts` with matching Swift validators. Each
intent retains the presented draft ID, draft revision and document version.
The transport filters foreign forms/drafts/documents, duplicate requests and
retired owners; it never rebases incoming domain commands. Snapshots are bounded
at 4 MB with at most 10,000 array items or UTF-16 units per string. Unsupported
states retain React fallback. The plugin is explicitly registered and included
in reload, scene-disconnect and container-teardown cleanup.

Native forms provide element identity/kind/parent/ports and live membership or
Unlink, the connection patch bay including fan-out/driver/undeclared-variable
states, and existing-process occurrence choices, reordering, legacy expansion,
arrowheads, Save and Delete. `moveStep {occurrence,to}` is now a shared process
draft command: reorder changes only the draft, validates both indices, and is
committed in one document transaction. Live connection and membership changes
retain the existing Cancel semantics. Escape disarms a connection before closing,
including stale documents; obsolete mutations remain rejected.

Native composing text stays local until its matching outcome and snapshot are
acknowledged. Outcomes are applied while the previous request is still pending
to avoid resending its text. Rejected input is retained with visible recovery;
retry is explicit, navigation/Save cannot commit old values underneath it, and
Cancel remains usable. Replacement drafts never receive retained input. Sheets
fit the safe area's compact width, cap at 640 points, scroll above the keyboard,
and use Dynamic Type and native accessible controls.

This milestone does not replace the editor toolbar, Add Element choice menu,
Views/Problems/export controls, template/group save sheets, or D3 action buttons.
Those surfaces remain on the full migration inventory.

Verification: 40 focused TypeScript tests, the production build and all 1,545
JavaScript tests passed. Five form simulator tests cover exact wire identities,
coalesced/rejected text, stale Escape, compact/wide sizing and the production
root. The real-app workflow creates two elements, verifies Save and one-step
Undo/Redo, connects their ports, disarms/closes with Escape, creates a process,
reorders and saves it, reopens the persisted order and deletes it. Physical
hardware and a complete assistive-technology pass remain for later fine tuning.
