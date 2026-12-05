# Shared Settings contract (version 1)

This is the concrete handoff for native iOS/iPadOS Settings after `b1593ce`.
The renderer-independent controller is implemented in
[`src/application/settings.ts`](../../src/application/settings.ts), with finite
field definitions in [`settingsFields.ts`](../../src/application/settingsFields.ts).
Existing React Settings and its panels now dispatch the same commands. This is
an extraction, not native presentation, native transport, or a preview image
protocol. No Swift, platform bridge, CSP, navigation core, or App registration
is changed here.

## Root integration required from the parent

Import `SettingsProvider` from `src/context/SettingsContext.tsx`. Insert it
**inside the existing `NavigationProvider` and outside the route/error boundary**.
The exact resulting nesting in the current App is:

```tsx
<HashRouter>
  <ThemeProvider>
    <UpdateProvider>
      <DiagramStyleProvider>
        <DiagramProvider>
          <NavigationProvider>
            <SettingsProvider>
              <NavigationDocumentGuard />
              <main className="h-screen w-screen">
                <ErrorBoundary><Routes>{/* existing routes */}</Routes></ErrorBoundary>
                <DocumentGuard />
                <AppMenuBridge />
                <UpdateNotice />
                <TooltipLayer />
                {/* Future root native Settings adapter goes here. */}
              </main>
            </SettingsProvider>
          </NavigationProvider>
        </DiagramProvider>
      </DiagramStyleProvider>
    </UpdateProvider>
  </ThemeProvider>
</HashRouter>
```

Keep any other parent-owned root adapters/providers in their existing order.
`Settings.tsx` contains a `SettingsProviderFallback` for current App integration
and isolated page tests. It detects an existing provider and never creates a
second controller when the root provider is present. Remove route DOM only
after root registration: the fallback alone dies with the React Settings page.
The root provider must stay mounted when UIKit replaces the page and panels.

The native adapter obtains `useSettingsController()` and
`useSettingsSnapshot()`. Alternatively inject `SettingsDependencies` into
`createSettingsController`, call `connect()` once per owner lifetime, retain its
cleanup, and refresh after authoritative external changes. React's adapter
refreshes in a layout effect and after every command. Native must use the same
root instance, never create a second settings store. Swift only presents DTOs
and sends commands; it does not implement range checks, duplicate detection,
color conversion, persistence, navigation decisions, or async rollback.

## Frozen service and wire types

The exported TypeScript interfaces/unions in `settings.ts` are normative:
`SettingsController`, `SettingsDependencies` (internal ports), `SettingsSnapshot`,
`SettingsCommand`, `SettingsOutcome`, `SettingsColorValue`, `SettingsColorDraft`,
`SettingsPresetDraft`, `SettingsPalette`, `SettingsUpdateState`,
`SettingsUpdatePreferences`, `SettingsError`, `SettingsMode`, `SettingsSection`,
`SettingsColorField`, and `SettingsNumberField`.

```ts
interface SettingsController {
  getSnapshot(): SettingsSnapshot;
  subscribe(listener: () => void): () => void;
  dispatch(command: unknown): Promise<SettingsOutcome>;
  refresh(): void;
  connect(): () => void;
}
```

Snapshots are deeply frozen detached plain JSON, including palette ramps and
preset summaries. They retain their identity until data changes. `schemaVersion`
is `1`; `controllerId` identifies the owner lifetime; `revision` increases on
publication. IDs are opaque and local to the controller, not durable storage
identifiers. No functions, React objects, mdo-n2 model instances, DOM, Sets,
Maps, or sparse internal style inputs are published. Consumers must not mutate
snapshots. Do not persist draft/controller IDs across renderer recreation.

The snapshot contains:

| Field | Meaning |
| --- | --- |
| `active`, `section` | Acknowledged Settings route and selected Appearance/Diagram Style/Updates section. A new visit starts at Appearance. |
| `navigation` | Settings origin (`/diagram` or null), return route (`/diagram` or `/`), and NavigationService busy state. |
| `appearance` | Chosen `mode` (system/light/dark), resolved appearance, active palette ID, complete detached palette ramps in both modes, and icon state. System remains an explicit user preference. |
| `appearance.icon` | Capability `none`/`running`/`installed`, nullable confirmed/optimistic light/dark choice, `busy`, and nullable error. Null means not yet known, never an assumed default. |
| `style` | Authoritative style revision, base preset ID, custom flag, saved-preset loading flag, finite color/number fields, font family, separate boundary state, current ranges, preset summaries, and preview invalidation token. |
| `updates` | Host version (falling back to update state), support, complete update status/progress/release metadata, preferences, action/status busy state, and nullable action error. |
| `modal` | Null, a color draft, or the preset-name draft currently on top. |
| `presetDraft` | Null or the preset draft. It remains present while a color sheet covers the inline save form. |
| `operation` | Null or an owned save/delete operation (`id`, `kind`, `targetId`). Saves target a draft ID; deletes target a preset ID. |
| `error` | Nullable preset-delete failure; save failures belong to the matching preset draft. |

A preset summary is `{id, name, builtin}`. Preset artwork must be requested
through a future renderer preview adapter using that ID and the published
preview revision; Swift must not reconstruct sparse style input. `boundary`
contains `groupStroke` and `groupDash`; only stroke is currently editable in
Settings. Dash is retained in persistence and previews, not a newly added UI
control.

## Commands and validation

`dispatch(unknown)` validates the application boundary for both React and future
transport callers. Only plain records with exactly the command's keys are
accepted. Unknown discriminants/fields, extra keys, invalid identities,
non-finite numbers, out-of-range channels, and wrong types are rejected before
side effects. `isSettingsCommand` validates structural shape; `dispatch` also
validates dynamic ranges, known palette/preset IDs, ownership, names, capability,
and update status. Native may mirror validation for feedback, but TS decides.

| Commands | Payload after `kind` |
| --- | --- |
| `select-section` | `section`: appearance / diagram-style / updates |
| `back` | none; dismiss topmost draft first, otherwise request NavigationService Back |
| `set-appearance` | `mode`: system / light / dark |
| `set-palette` | `paletteId`: existing palette |
| `set-icon` | `icon`: light / dark |
| `apply-preset`, `delete-preset` | `presetId`: existing preset; delete accepts user presets only |
| `reset-style` | none; delegates reset to base |
| `set-color` | `field`: color ID, `value`: parseable CSS/hex color text |
| `set-number` | `field`: number ID, `value`: finite in current range |
| `set-font-family` | `value`: text, at most 200 characters, no control characters; empty text retains existing edit behavior |
| `begin-color` | `field`: color ID |
| `preview-color` | `draftId`, `revision`, `color`: discriminated value below |
| `commit-color`, `cancel-color` | `draftId`, `revision` |
| `begin-preset` | none |
| `set-preset-name` | `draftId`, `revision`, `name` |
| `save-preset`, `cancel-preset` | `draftId`, `revision` |
| `set-update-preference` | `preference`: autoCheck / allowPrerelease; `value`: boolean |
| `check-updates`, `download-update`, `install-update`, `open-releases` | none |

Color IDs are `explicit`, `implicit`, `group`, `partition`, `driver`, `solver`,
`datablock`, `boundary`, `connection`, `coupling`, `process`. The first seven are
element strokes; the remaining four are container boundary, connection line,
coupling-point stroke, and process line. `SettingsColorValue` is exactly one of:

```json
{"space":"hex","value":"#123456"}
{"space":"rgb","value":{"r":18,"g":52,"b":86}}
{"space":"cmyk","value":{"c":79,"m":40,"y":0,"k":66}}
{"space":"hsv","value":{"h":210,"s":0.79,"v":0.34}}
```

RGB channels accept 0…255, CMYK 0…100, finite hue in [0, 360), saturation/value 0…1.
Conversions and canonical `#rrggbb` storage use existing `color.ts`. Numeric
channels round through those helpers. The color draft exposes original/current
hex, RGB, CMYK, HSV, field ID/label, draft ID/revision, field revision, and
`owned`. Explicit HSV changes preserve hue/saturation through black; achromatic
hex/channel changes retain hue. Native text fields may retain partial text
locally until parseable, then send a typed value; failed commands do not rewrite
the draft. React retains its existing partial-text/blur behavior.

Number bounds and steps (steps describe UI increments, not divisibility rules):

| ID | Range | Step |
| --- | --- | --- |
| minWidth | 20…current maxWidth | 5 |
| maxWidth | current minWidth…600 | 5 |
| paddingHorizontal | 0…60 | 1 |
| paddingVertical | 0…80 | 1 |
| cornerRadius | 0…40 | 1 |
| strokeWidth | 0.5…8 | 0.5 |
| connectionWidth | 1…30 | 1 |
| pointRadius | 2…20 | 0.5 |
| processWidth | 0.5…10 | 0.5 |
| arrowScale | 0…1 | 0.1 |
| fontSize | 6…36 | 1 |

Preset names are trimmed when saved, nonblank, case-insensitively unique across
built-ins and saved presets, and at most 120 characters before trimming.
`validation` is `blank`, `duplicate`, `too-long`, or null. Persistence still uses
existing `styleTemplates.ts` formats and safe filename helpers. Preset naming,
save, and delete wait for the saved catalog to load. Browser presets remain
session-only as before when file storage is unavailable; they are not promised
to survive a reload. No new storage capability is introduced.

Outcomes always contain `status`, nullable `error`, and nullable `navigation`.
Statuses are `applied`, `invalid`, `blocked`, `unsupported`, `stale`, `failed`.
`applied` means the command was accepted/completed, not that a later update
status or router acknowledgment has arrived. `navigation` reports the existing
NavigationService result for actual Back requests. An invalid command returns
its error without replacing unrelated feature errors. Presentation consumes
subscribed state after completion, including on failures and stale outcomes.

## Ownership, modality, and ordering

Context getters update synchronously on mutations, so two commands in one turn
read the latest values before React renders. Theme and diagram-style contexts
remain authoritative, and retain their existing localStorage/file persistence.
The update context still owns platform update subscriptions and preferences;
its queued preference writes reject stale responses and roll back to the last
confirmed preferences on failure. Initialization responses cannot replace a
newer pushed update status or a newer preference edit.

A color draft owns a per-field revision token. Each preview writes through the
style/boundary context, then records the resulting token. Cancel restores only
that field's opening color, only while it still owns the token. Unrelated field
edits survive. External edits to the same field (including away-and-back edits)
and preset apply/reset invalidate ownership. A stale draft cannot preview over
that edit; Commit/Cancel dismiss it with `stale`, without restoring an old
value. Original style/custom metadata is not rolled back wholesale, preserving
the existing live-edit semantics. Done retains the live preview.

Every draft command must echo the last observed draft ID **and** revision.
Name/color edits advance draft revision synchronously. Old messages cannot
close or modify replacement drafts. Color sheets may cover a preset-name form;
they restore that form when dismissed. While a color sheet is open, unrelated
feature commands are blocked. An open preset-name form still allows style
editing and a color sheet. Back, Escape, and the Settings chord dismiss the
color sheet first, then the name form, then Settings. Root NavigationService
guards block other route requests while a Settings draft/operation is active.
Native interactive Back/dismissal must dispatch these commands rather than
mutating router history directly. The navigation foundation's raw-history
limitation remains; this extraction does not repair HashRouter interception.

Save/delete have a synchronous operation lock. Async writes retain their own
operation ID and root lifetime. Contexts acknowledge saved/deleted active-style
metadata only if the captured style revision and controller owner still match.
A successfully written preset can appear in the catalog after newer editing,
but cannot mark the newer style as saved or close a replacement draft. A
cancelled in-flight save is not filesystem cancellation: its captured preset
may still be written, with a stale outcome. Delete preserves current styling;
if the active preset was unchanged throughout deletion it falls back to Classic
with the custom flag, as before. Late catalog loading merges newer writes and
does not resurrect a completed deletion.

Icon initialization and changes are guarded by owner and request identity.
Changes serialize (`busy` blocks another request), optimistically select the
requested icon, and restore the previous selection with an error on failure.
No icon calls occur for capability `none`. Scope explanations remain
running-only versus installed/persistent. Root cleanup invalidates completions.

Updates preserve all nine status variants: idle, checking, available,
downloading, downloaded, up-to-date, unavailable, error, unsupported. Supported
hosts can change both preferences, check when idle, download only when
available, and install only when downloaded. Action promises have a same-turn
lock and failure state; checking/downloading also count as busy. Unsupported
hosts retain their explanation and View releases action, delegated to the
existing host/context operation (which is inert on hosts without that
capability). Host policy remains authoritative. Release notes remain plain
text. Global UpdateNotice dismissal stays in UpdateContext; it is not an
existing Settings action and was not added to this contract.

## Renderer preview handoff: concrete remaining gap

React still uses the existing D3 `StylePreview`, `STYLE_SAMPLE_DIAGRAM`, and
`renderDiagramPreview`. Each preset uses its own sparse style and boundary.
The renderer helper restores the global boundary module in `finally`, crops
with zero minimum extent, uses a white light sheet or palette dark canvas, and
embeds SVG as an inert image. No diagram rendering was replaced.

`style.preview = {revision, state: "renderer-required"}` is explicitly an
**invalidation token**, not a promise that native can fetch an image. It changes
for active style, preset catalog contents, resolved appearance, or palette
changes. There are no image asset/request APIs, shared `application/previews.ts`,
transport handlers, caches, filesystem grants, or native image consumers here.
This is the remaining bounded prerequisite for the native specimen gallery.

A follow-up should add a root renderer-owned Settings preview pipeline:

1. Accept an active/preset subject ID, the controller owner ID and preview
   revision, plus finite requested pixel dimensions/scale. Resolve private
   sparse styles and boundary in TS; never accept arbitrary paths or SVG from
   native. Validate subject membership and bounds before rendering.
2. Use the existing D3 specimen renderer and crop/background rules, then
   rasterize to an inert PNG image asset. Keep rendering serialized where it
   touches the global boundary module, and restore it on every exit.
3. Publish a typed loading/ready/unavailable image result tied to the exact
   owner, subject and revision; discard stale completions. Return an opaque
   scoped asset token with pixel dimensions, not arbitrary filesystem access or
   executable HTML. Revoke assets on invalidation/disposal and enforce size and
   lifetime limits. The existing CSP/permissions need no weakening.
4. Have native image views consume those assets. All surrounding buttons,
   sliders, color/hex/RGB/CMYK controls, save-name forms, sheets, and update
   controls must be native. Retained TS/D3 drawing is not permission for
   permanent DOM control exceptions.

Image transport/hosting and root native lifecycle ownership must be selected
with the parent before freezing that follow-up's protocol. This document does
not claim they are implemented.

## JSON fixtures and verification

- [`fixtures/native-settings-snapshot.json`](fixtures/native-settings-snapshot.json)
  is one complete `SettingsSnapshot` for Classic, dark appearance, unsupported
  updates, no icon capability, and diagram return origin. It includes every
  palette, color field, number field and range.
- [`fixtures/native-settings-variants.json`](fixtures/native-settings-variants.json)
  contains complete **typed subobject examples**, not wire patches: each
  icon capability, mode/section/origin, null/color/preset/stale modal, nested
  preset draft, validation/error variant, save/delete operation, built-in/user
  preset, all nine update statuses, preferences, every outcome and navigation
  result, and the explicitly unavailable native preview protocol.
- [`fixtures/native-settings-commands.json`](fixtures/native-settings-commands.json)
  includes every command discriminant, both preference keys, and all four color
  representations. These are independent examples, not a replay sequence;
  replace sample IDs/revisions with the currently subscribed draft identity.

Controller tests exercise detached/stable snapshots, boundary rejection,
synchronous bounds, color conversions/ownership, replacement drafts, async
save/delete/icon/update errors, operation locks and navigation. Root adapter
tests use the real contexts to verify per-field cancellation, persisted state,
save/delete races and root visit behavior. Existing Settings/panel/context tests
continue to verify keyboard/tooltips, preview rendering, capability guards and
React interaction parity. No device/install, Swift, transport, push, or PR work
is included.

Final verification: focused Settings tests passed (129 tests in 9 files),
`bun run build` passed, the full `bun run test` suite passed (1,373 tests in 82
files), and `git diff --check` passed. jsdom emitted its existing canvas
`getContext` notices; they did not fail the suite. No generated build artifacts
are included in the commit.

## Native Settings presentation

The foundation-only limitations above are superseded for Settings by the
`PreludeSettings` plugin and root `NativeSettingsProvider`. The root Settings
controller remains mounted; only its route controls disappear after an active
native acknowledgment. Unsupported states, old shells and failed acquisitions
retain the React presentation.

The plugin exposes `activate`, `update`, `complete`, and `deactivate`, with
`command` and `presentation` events. Exact public types and bounded validators
are in `src/platform/preludeSettingsContract.ts`; matching Swift validation is
in `NativeSettings/PreludeSettingsModel.swift`. Executable envelopes are in
`fixtures/native-settings-transport.json`. Owner UUIDs, monotonic transport
revisions, controller identity, deduplicated request IDs, and draft revisions
protect replacement and reload. Listeners register before activation; initial
preview requests wait for the acknowledgment. Cleanup settles pending native
callbacks and removes the child overlay without changing UIKit navigation.

UIKit presents appearance/palette/icon choices, every existing style color and
numeric/font field, preset apply/reset/save/delete, native color and naming
sheets, and update information/actions appropriate to the platform. Color
channels and field validation stay in TypeScript. Draft edits serialize against
the latest acknowledged draft revision, retain pending text, and keep Done/Save
disabled for rejected input. Cancel remains available and restores the shared
controller's owned color changes. A nested color sheet returns to the same
preset draft. Controls respect keyboard bounds and Dynamic Type.

`styleSpecimen.ts` shares the existing D3 specimen renderer with React and
produces bounded PNGs for current/preset previews. Requests name a subject,
preview revision and dimensions; they never contain paths, URLs or markup.
Results are capped at 2 MB of base64, 1024×768 pixels, and a bounded per-revision
cache. Stale requests are discarded when appearance/style changes or the native
owner leaves Settings.

Validation is simulator-first. Native integration tests load the production
Capacitor bundle and exercise preview delivery, sections, rapid naming, color
Cancel, ownership/reload, and compact/wide/large-text layouts. Physical-device
fine tuning and a full VoiceOver pass remain outstanding.

Integrated checks: 13 focused transport/hook/preview tests, production build,
and all 1,535 JavaScript tests passed. Seven Settings simulator tests passed;
the expanded production workflow also verified nested color Cancel returning
to the retained preset, native Save, persisted preset removal and Back.
