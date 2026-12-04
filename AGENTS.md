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
- The release workflows own release versions. `release-version.yml` sets the
  version in `package.json` and the iPadOS project on the release PR's branch
  before it merges, and restores it if the PR is closed or unlabeled.
  `release.yml` owns changelog finalization, signed tags, the notarized macOS
  DMG, and merge-back from `main` to `develop`. Both use `scripts/release.mjs`.
  Do not manually duplicate those release steps.
