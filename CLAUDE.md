# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Catinaccio is an Augmented N2 Diagram Editor — a Tauri 2 desktop app for creating, editing, and visualizing N2 (Design Structure Matrix) diagrams used in multidisciplinary design optimization (MDO). Licensed under AGPL-3.0.

## Commands

- `npm run dev` — Start Vite dev server (port 1420)
- `npm run build` — TypeScript check + Vite production build
- `npm test` — Run all tests (Vitest with jsdom)
- `npm run tauri dev` — Launch the full Tauri desktop app

Tests are colocated with source files as `*.test.tsx`. There is no single-test filter configured; use `npx vitest run src/path/to/File.test.tsx` to run a specific test file.

## Architecture

**Frontend**: React 19 + TypeScript, built with Vite, styled with Tailwind CSS 4. Uses HashRouter for Tauri compatibility.

**Backend**: Rust (Tauri 2), located in `src-tauri/`. Minimal backend — currently just the Tauri shell with a `greet` command.

**Visualization**: D3.js renders N2 diagrams as SVGs. The `N2Diagram` page owns all D3 zoom/pan logic via refs (`svgRef`, `zoomBehaviorRef`).

### Key local dependency

`mdo-n2` (linked via `file:../mdo-n2`) is a sibling package that provides all N2 data structures and rendering:
- `N2Data` — main container, orchestrates layout and calls `createDiagram()` to render into a D3 selection
- `N2Element` — represents disciplines, solvers, optimizers, groups, partitions, etc.
- `validateInput()` / `convert()` — JSON schema validation and conversion to `N2Data`
- `exportSVG()` — standalone SVG export

### Data flow

1. User opens a JSON file (Home page) or gets example data
2. JSON is validated/converted to `N2Data` via `mdo-n2`
3. `N2Data` is stored in `DiagramContext` (React Context)
4. `N2Diagram` component renders the diagram using `data.createDiagram()` into a D3 `<g>` element
5. Pan/zoom handled by d3-zoom with custom wheel handler (scroll=pan, Cmd/Ctrl+scroll=zoom)

### Routes

- `/` — Home (new diagram, open JSON file)
- `/diagram` — N2 diagram editor with floating Toolbar

### State management

React Context (`DiagramContext` via `useDiagram()` hook) holds the shared `N2Data`. Local component state uses `useState`/`useRef`.

## Testing

Vitest + jsdom + React Testing Library. Setup file at `src/setup-tests.ts`. Tests cover component rendering, user interactions (file upload, navigation), and D3 diagram verification.
