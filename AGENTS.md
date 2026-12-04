# Agent Instructions for Prelude

Follow the project guidance in `CLAUDE.md`. The rules below are mandatory for
all automated changes.

## Changelog Convention

`CHANGELOG.md` uses the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
format and Semantic Versioning.

- Update `CHANGELOG.md` in the **same commit** as every user-visible feature,
  bug fix, security change, dependency update, documentation change, build or
  packaging change, and release-related change.
- Add the entry under `## [Unreleased]` using exactly one appropriate section:
  `### Features`, `### Bug Fixes`, `### Security`, or
  `### Documentation & Infrastructure`.
- Keep entries concise, user-meaningful, and non-duplicative.
- For releases, move Unreleased content to `## [X.Y.Z] - YYYY-MM-DD`, restore
  an empty Unreleased section, and update the comparison/release links.

## Development and Safety

- Use Bun commands: `bun run dev`, `bun run build`, and `bun run test`.
- Do not bypass `scripts/dev.mjs`; it prepares Electron correctly for Bun.
- Keep the renderer sandboxed. New privileged behavior must use a typed preload
  API, validated IPC sender, and least-privilege file access in `electron/main.ts`.
- Do not weaken Electron security controls, CSP, custom protocol handling,
  code-signing, or package fuses without an explicit security review.
- Preserve unrelated worktree changes and do not commit generated `out/` or
  `release/` artifacts.

## Branches and Releases

- Target `develop` for feature and bug-fix pull requests. Only release pull
  requests should target `main`.
- CI builds and tests both branches; pull requests into `develop` also run Bun
  dependency auditing and secret scanning.
- A release PR merged into `main` must carry exactly one of `release` or
  `prerelease`, exactly one of `major`, `minor`, or `patch`, and—only for a
  prerelease—exactly one of `alpha`, `beta`, or `rc`.
- The release workflows own release versions and builds. `release-version.yml`
  sets the version in `package.json` and the iPadOS project on the release PR's
  branch, restores it if the PR is closed or unlabeled, and builds every
  installer from the PR's head with `release-build.yml`; `main` requires that
  build to pass before the merge. `release.yml` then publishes those installers
  and owns changelog finalization, signed tags, and merge-back from `main` to
  `develop`. All use `scripts/release.mjs`. Do not manually duplicate those
  release steps.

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
