# Shared navigation foundation

Implemented after native Home integration (`1184ec0`). This is the bounded
navigation portion of P0 item 2 in [the inventory](native-ui-inventory.md), not
completion of that item or of native feature presentation.

## Current architecture

`App` mounts `NavigationProvider` and `NavigationDocumentGuard` inside
`DiagramProvider`, outside the route/error boundary. One plain TypeScript
service lives for that root mount. Removing a route's DOM for future native
presentation does not remove the service, its subscribers, or the document
guard. Feature adapters obtain the service through `useNavigation`, or receive
the same `NavigationService` by dependency injection. No native transport or
UIKit navigation stack is involved.

HashRouter remains the location authority. The service requests a router
commit, then publishes the router's actual route, location key, and Settings
origin when the root adapter observes it. It never optimistically changes its
route. `committed` means the router commit was dispatched; consumers must use
the subscribed snapshot to present the acknowledged destination. The busy lock
lasts through router acknowledgment, including two requests in the same event
turn. Reentrant requests from guards or subscribers are blocked.

Home, diagram keyboard/Home/Settings actions, Settings Back, Types Back, and
Library Back now call this service. The root adapter wraps React Router's
navigation context so existing `useNavigate` route pushes (notably Toolbar's
Types button) also use this decision path without changing Toolbar. The
compatibility wrapper accepts known application route paths and funnels push
and replace through the current route-request API (which commits with push).
It is an adapter for the current callers, not a general replacement for React
Router navigation options. Its use of `UNSAFE_NavigationContext` needs review
when upgrading React Router.

Document metadata comes from the existing synchronous `getDocumentState`, not
the previous React render. Leaving the document for Home/Library asks the
existing **“You have unsaved changes. Leave anyway?”** question. Settings and
Types preserve the document without prompting. Settings returns to the diagram
only with explicit `/diagram` origin; otherwise it returns Home. Types returns
to the diagram. Pending document saves block navigation. Home retains its
existing synchronous operation/visit/error guards and native hook/transport
contract; its successful operation can request its own exit.

Each guard registration has an owner identity. Replacing a registration in a
slot invalidates the previous decision, and its old cleanup cannot remove the
replacement. Requests capture all guard identities and revisions before asking
for approval. After each asynchronous answer, and immediately before commit,
they recheck those identities, revisions, router location, and synchronous
operation guards. A stale answer never authorizes an exit. A decision callback
must also call `isCurrent()` before performing any delayed side effect: the
service can prevent a stale route commit, but cannot undo a callback's write.

Library retains its existing page-local selection/draft/save controller and
its existing **Discard/Cancel** dialog. Save remains the separate existing
button; no Save/Discard/Cancel prompt was added. Route requests register the
same dirty-draft decision that list/section changes already use. Pending local
or route decisions block competing changes. Draft setters advance a revision
synchronously, so an old decision cannot discard a newer edit even before
React renders. Unmount cancels the pending question. Save has a synchronous
operation lock; completion updates only the same selection, acknowledges the
values actually written, and preserves newer edits. It does not let an old
navigation decision initiate Save or Discard against another selection.

## Frozen exported API

The following API is implemented in `src/application/navigation.ts`. Feature
consumers should depend on these types rather than inventing native route or
decision state. Slots are feature-owned names; current registrations use
`document`, `home`, `types`, and `library`.

```ts
type NavigationRoute = "/" | "/diagram" | "/types" | "/library" | "/settings";
type NavigationIntent =
  | { readonly kind: "route"; readonly to: NavigationRoute }
  | { readonly kind: "back" };

interface NavigationLocation {
  readonly route: NavigationRoute | null;
  readonly settingsOrigin: "/diagram" | null;
  readonly key: string;
}
interface NavigationSnapshot extends NavigationLocation {
  readonly returnRoute: NavigationRoute;
  readonly busy: boolean;
  readonly transitionId: number | null;
}
type NavigationResult =
  | "committed" | "unchanged" | "blocked" | "cancelled" | "stale" | "failed";

interface NavigationDecision {
  readonly intent: NavigationIntent;
  readonly from: NavigationRoute | null;
  readonly to: NavigationRoute;
  readonly isCurrent: () => boolean;
}
interface NavigationGuard {
  readonly revision: () => unknown;
  readonly blocked?: () => boolean;
  readonly decide?: (decision: NavigationDecision) => boolean | Promise<boolean>;
}
interface NavigationService {
  readonly getSnapshot: () => NavigationSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  readonly request: (intent: NavigationIntent) => Promise<NavigationResult>;
  readonly registerGuard: (slot: string, guard: NavigationGuard) => () => void;
  readonly observe: (location: NavigationLocation) => void;
}

function createNavigationService(
  initial: NavigationLocation,
  commit: (to: NavigationRoute, state: { from: NavigationRoute } | null) => void,
): NavigationService;
function isNavigationRoute(path: string): path is NavigationRoute;
```

`observe` and the factory's `commit` callback belong to the root router adapter.
Feature consumers use `request`, `getSnapshot`, `subscribe`, and
`registerGuard`. Snapshots are frozen and retain their identity until published.
`route: null` explicitly reports an unsupported router path; Back then requests
Home, while React Router's existing unmatched-page behavior is preserved.
Guard revisions must be primitives or stable identity tokens, not fresh objects
on every read. `blocked` must synchronously read operation/modality state.
Callbacks can return a boolean synchronously or await current presentation;
the service does not introduce a modal schema or own feature draft mutations.
Rejected decisions return `cancelled`; changed ownership/revision/location
returns `stale`; thrown decisions or router commits return `failed`.

The root React adapter is `src/context/NavigationContext.tsx`:

```ts
function NavigationProvider(props: { children: ReactNode }): ReactElement;
function NavigationDocumentGuard(): null;
function useNavigation(): NavigationService;
function useNavigationSnapshot(): NavigationSnapshot;
function useNavigationGuard(slot: string, guard: NavigationGuard): void;
```

`useNavigationGuard` owns cleanup for the mount while forwarding callbacks to
the latest controller. A future root-mounted native feature adapter must own
its guard independently of the React DOM it replaces.

## Outstanding extraction and integration

- Raw browser Back/Forward, numeric `navigate`, and direct hash edits are
  **observed, not preflight guarded**. Such changes invalidate pending decisions
  and Home's visit checks still protect late I/O, but they can unmount dirty
  feature UI. HashRouter lacks the data router blocker API. A future guarded
  history/reconciliation adapter must preserve mounted drafts until approval;
  do not advertise native interactive Back/swipe dismissal as safe by mapping
  it straight to history. Native adapters must request typed Back/route first.
- Library and GroupLibraryPanel controllers remain mounted UI owners. The
  group panel currently reports only dirty/clean, not a target/revision DTO;
  exact group draft identity, group save/busy state, and native Library
  presentation need that controller extraction. Its existing local editing,
  Save, Discard, and Cancel flows are retained. No root catalog/store rewrite
  is included.
- Home document replacement/open/recovery commands remain in Home. Native
  Home uses the existing hook contract; this change does not extract those
  transactions or document lifecycle/recovery ownership.
- Element/connection/process/type/group sheets, Settings subdialogs, detail
  dismissal and editor export drafts do not yet form a shared modal stack.
  Types registers its current modal enablement; existing editor keyboard
  semantics otherwise remain unchanged. Native presentation, native modal
  resolution, global transport intents, lifecycle disposal/scene binding, and
  runtime native payload validation require subsequent feature adapters.
- General unknown-route/error presentation and preservation of arbitrary
  router options are not frozen feature APIs.

## Verification

Navigation service and root-adapter tests cover synchronous/reentrant requests,
router acknowledgment, Settings origin, Types return, dirty cancellation,
document replacement before React renders, asynchronous stale answers,
operation changes, thrown decisions, and guard replacement/cleanup ownership.
Library tests cover typed and DOM exits, Discard/Cancel, local selection guards,
same-turn newer draft protection, unmount cleanup, concurrent Save/exit attempts,
and edits during Save. Existing affected page and editor save/order/group/
problem tests remain parity coverage. No simulator/device/installation work is
part of this change.

Commands used for the integrated affected-page pass:

```sh
bun run test -- src/application/navigation.test.ts src/context/NavigationContext.test.tsx src/App.test.tsx src/pages/Home.test.tsx src/pages/LibraryEditor.test.tsx src/pages/Settings.test.tsx src/pages/TypeEditor.test.tsx src/pages/N2Diagram.test.tsx src/pages/N2Diagram.save.test.tsx src/pages/N2Diagram.saveOrdering.test.tsx src/pages/N2Diagram.groups.test.tsx src/pages/N2Diagram.problems.test.tsx
```

The final same-turn/guard follow-up used:

```sh
bun run test -- src/application/navigation.test.ts src/context/NavigationContext.test.tsx src/pages/LibraryEditor.test.tsx
bun run build
bun run test
git diff --check
```
