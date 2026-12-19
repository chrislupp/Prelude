# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

One React renderer ships in an Electron desktop app (macOS on Apple silicon, Windows, Linux) and a Capacitor iPadOS app. The design language is the app's own, not either host's native one.

## Users

Engineers and researchers in multidisciplinary design optimization (MDO) — the author's own community at AFRL and its academic and industry collaborators. They know N2 / design-structure-matrix diagrams and XDSM, and they build models of coupled disciplines, solvers, and optimizers.

They use Prelude in three situations, all confirmed as real:

- **Long desk sessions:** building and refining a model over hours, keyboard- and trackpad-driven.
- **Figures for papers and briefings:** producing diagrams that are exported into publications, slides, and reports.
- **Reviews and meetings:** walking colleagues through a model on an iPad, a shared screen, or a projector.

## Product Purpose

Prelude is an editor for augmented N2 diagrams. It lets an engineer author, inspect, check, and export the coupling structure of an MDO problem — disciplines, groups, partitions, solvers, drivers, data blocks, the connections between them, and the processes that run through them — and keep that model as a portable file.

Success is a model that is correct (the Problems panel finds nothing to fix), legible to someone else at a glance, and exportable as a figure that can go straight into a paper.

## Positioning

Prelude implements the data-augmented N2 formalism from Lupp et al., *A Theoretical Foundation and Practical Demonstration of Integrating MDO, MBSE and the Digital Thread* (AFRL-2025-6693), written by the same author, and draws with `mdo-n2`, the reference encoding of that formalism by the same author. It is the editor for that notation rather than a general diagramming tool that can be made to draw one.

## Operating Context

- Diagrams are JSON files, validated and converted by `mdo-n2`; they also live in iCloud.
- Exports are SVG and PDF figures, sized in inches, millimetres, or centimetres for a page.
- The type library and saved groups carry reusable element types (optimizers such as SNOPT, IPOPT, SLSQP) and model fragments between diagrams.
- The Problems panel checks the model against the formalism (unsolved loops, stale connections, process steps that skip solvers).

## Capabilities and Constraints

- Modes: Pan (inspect and move the view), Edit, Connections, Processes, Export.
- Keyboard-first: every command has a shortcut, named per platform (⌘ on Apple, Ctrl elsewhere).
- Light and dark appearances, and six chrome themes; the diagram's own colors are separate from the chrome.
- Runs on touch (iPadOS) as well as mouse and trackpad.

## Brand Commitments

- **The diagram stays paper-faithful.** The N2's marks and default colors follow the paper: the type colors (navy explicit, blue implicit, purple driver, periwinkle solver, rust data block, teal partition), the data bands, coupling points, and process lines. A redesign changes the app around the diagram — chrome, controls, panels, screens — not the notation. (User, 2026-12-03.)
- The name is Prelude; the mark is a half note in ocean blue, which is also the p of the wordmark (`assets/brand/`). The name stands alone, with no line under it. (User, 2026-12-04.)
- Pan uses a slim filled cursor for moving around and inspecting the model. Edit uses an outlined pencil for changing it.
- Not wanted, by the user's own words: neon or glowing dark styling, glassy gradient SaaS, playful or toy-like styling, and austere enterprise or terminal grayness.

## Evidence on Hand

- The paper (AFRL-2025-6693) and `mdo-n2` as the formalism's reference.
- Real example diagrams in the docs and the website's hero (`website/`).
- No user counts, testimonials, or benchmarks exist; none may be invented.

## Product Principles

1. **The notation is the content.** Chrome exists to serve the diagram and recedes around it; the N2 is always the most important thing on screen.
2. **Correct before pretty.** Every visual decision must keep the formalism's distinctions legible, on screen and on paper.
3. **Fewer clicks, more keys.** Expert users drive it from the keyboard; controls appear where and when they are needed.
4. **What you see is what you publish.** The canvas and the export agree.

## Accessibility & Inclusion

Text and controls meet WCAG AA contrast in both appearances and every theme; keyboard focus is always visible; touch targets grow on coarse pointers.
