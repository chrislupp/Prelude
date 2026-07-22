# Changelog

All notable changes to Prelude are documented in this file.

## Unreleased

### Added

- Diagram style templates and a dedicated Settings editor for colors, line weights, typography, and container boundaries.
- HEX, RGB, and HSL color inputs that stay synchronized, plus a `Cmd/Ctrl + ,` shortcut for Settings.
- Dashed group boundaries, group name tabs, and richer connection-path previews.
- Driver coupling controls for namespaced variables and a click-to-wire patch-bay connection editor.

### Changed

- Consolidated view controls into a bottom-left control pill and improved home/fit camera transitions.
- Refined export presentation and centralized diagram styling.
- Settings now opens to Diagram Style, keeps a stable height while switching sections, and places Appearance last.

### Security

- Updated vulnerable dependencies and added Electron IPC sender validation, sandboxing, restricted filesystem access, and a restrictive CSP.
- Hardened Electron permissions, navigation, file grants, app-data path handling, import/write limits, custom `prelude://` loading, and package-time fuses.
- Made Bun development reliably bootstrap Electron's on-demand binary and prevent `ELECTRON_RUN_AS_NODE` from affecting the development app.

## 0.1.0 — 2026-07-15

Initial Prelude release: an augmented N2 diagram editor for creating, editing, viewing, and exporting multidisciplinary design diagrams.

### Added

- Interactive N2 diagrams with pan, zoom, fit-to-screen, toolbar modes, keyboard shortcuts, and a landing page workflow.
- Element, type, template, input/output, group, and partition editing, including nested containers and ID validation.
- Connection and process editing, variable suggestions, direct diagram process drafting, and in-view connection inspection.
- Save, Save As, Open, recent-file, dirty-state, undo/redo, and persistent saved-template workflows.
- SVG and PDF export with an artboard-style export mode, alignment, scale, and font-size controls.
- Collapsible groups and partitions, animated diagram morphing, and saved diagram views.
- Persistent dark and light themes, an instrument-chrome visual design, Prelude branding, and desktop icons.

### Changed

- Migrated the desktop shell from Tauri to Electron.
- Migrated package management and development scripts to Bun.

### Quality

- Added a Vitest suite covering core diagram editing, file workflows, and interface behavior.
