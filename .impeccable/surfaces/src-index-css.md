---
version: 1
slug: "src-index-css"
primary_target: "src/index.css"
related_targets: ["src/pages/Home.tsx","src/pages/N2Diagram.tsx"]
---

# Prelude app shell

Scope: the whole app's look and feel (Home, editor chrome, Library, Settings). Visitor mode: Operate. Audience: MDO engineers building, reviewing, and publishing augmented N2 models. Untouched: the diagram's notation and colors, and how every on-canvas control behaves and where it sits.

Chosen by the user from three mocked proposals (2026-12-03): proposal A "Ink & Paper", amended in their words — "the side bar and ui elements shouldn't be black fill… light theme should have light ui elements in the diagram", then "I actually like the dark home side bar".

## Direction contract

THESIS: The app wears the notation's own ink, and a model is known by its coupling matrix. Navigation is an ink column; the tools on the canvas are paper plates that follow the theme. Refuses the gray-panel canvas tool with one accent.

OWN-WORLD: A ramp tinted with the navy the paper draws an explicit element in. The navigation columns of Home and Settings are ink navy in both appearances. Everything on or beside the canvas — toolbar, view controls, action bars, tooltips, panels, the inspector — is a plate in the theme's panel color: white with a hairline in light, ink in dark. Ocean blue for the current tool (a solid key), selection, focus, and primary actions. Mona Sans, expanded for titles and condensed for small caps labels; Geist Mono for variables, ids, paths, and counts. Hairlines, 6 to 10px radii, short tight shadows.

STORY: An engineer opens Prelude, recognises a model by its matrix before reading its name, works with tools that stay out of the paper's way, and exports what the canvas shows.

FIRST VIEWPORT: Home. An ink column on the left carries New (a solid blue key, the primary action), Open, Library, and Settings at its foot. The paper area is headed "Recent" in the expanded cut and lists diagrams as tiles: a preview, then a row with the model's spy glyph (an n by n dot matrix, feedback below the diagonal in blue), its name, its size as n x n with its feedback count, and its location.

Signature interaction: the spy glyph identifies a model wherever it is named: Home's recent and iCloud tiles, and the document chip at the editor's top left, which also carries the unsaved dot.

Motion grammar: state only. Color transitions on hover and press; the existing 140ms grow-in for canvas controls and 700ms camera glides; a 150ms fade when Home appears; no page entrances.

FORM: an app shell of ink navigation and theme-following tool plates around a paper canvas. seed:1b6918bafb9ae624; the user picked among mocked proposals after that roll: "go with A, but the side bar and ui elements shouldn't be black fill. use the ideas from B for this. light theme should have light ui elements in the diagram"; "I actually like the dark home side bar".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
