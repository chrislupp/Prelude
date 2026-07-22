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
