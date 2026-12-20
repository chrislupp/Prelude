# Prelude Overview

Prelude is a desktop and iPadOS application for drawing augmented N2
diagrams, also called Design Structure Matrices, of multidisciplinary
design optimization (MDO) problems. An N2 diagram places the analyses of a
problem (optimizers, solvers, and the disciplines they coordinate) along a
diagonal and shows the data each one passes to the others in the
off-diagonal cells. The augmented form adds the process: the order in which
the elements execute and the solver loops that converge them.

Prelude lets an engineer build such a diagram interactively, check it for
modeling mistakes, and export it as a vector figure for papers and
presentations. It runs entirely on the user's machine. Diagrams are plain
JSON files that the user opens and saves through the operating system's own
file dialogs, and can optionally be kept in the user's own iCloud account.

The screenshots below were taken from the current development build with a
small example problem: an optimizer driving an aerostructural wing analysis.

## Home

![Home screen with a recently opened diagram](screenshots/01-home.png)

The home screen starts a new diagram, opens a saved one, or opens the
library. Recently opened diagrams are listed with a thumbnail preview.

## Diagram Editor

![Diagram editor showing an aerostructural wing problem](screenshots/02-editor.png)

The editor draws the diagram on a pannable, zoomable canvas. Each element
sits on the diagonal and is styled by its kind: drivers (optimizers) and
solvers as rounded capsules, analyses as boxes. Elements can be nested in
groups, such as the dashed "Aerostructural MDA" group converged by its
nonlinear solver. A circle in an off-diagonal cell marks data passed from
the element in that row to the element in that column. A toolbar on the
left switches between viewing, editing elements, editing connections, and
editing processes, and gives access to undo, save, export, and settings.

## Connections

![Connection editor between Structures and Aerodynamics](screenshots/03-connections.png)

Clicking a matrix cell opens the connections between the two elements it
joins. The user wires an output of the source element to an input of the
target element; here the structural displacement is fed back to the
aerodynamic analysis.

## Processes

![Drafting a process through four elements](screenshots/04-process.png)

A process records the order of execution. The user clicks elements in turn
and Prelude numbers each step and draws the path through the diagram before
the process is added.

## Problem Checking

![Problems panel listing two modeling warnings](screenshots/05-problems.png)

Prelude checks the diagram as it is edited and lists likely modeling
mistakes, such as a process that runs coupled analyses without the solver
meant to converge them, together with a suggested fix for each.

## Export

![Export panel sizing the figure for publication](screenshots/06-export.png)

Export frames the diagram for publication. The user sets the figure's
physical size, the scale of the drawing within it, and the font size in
points, and saves the result as SVG or PDF.

## Library

![Library of built-in element types](screenshots/07-library.png)

The library holds reusable element types, such as common optimization
algorithms, and saved groups of elements. Built-in types ship with the
application and can be duplicated into editable copies.

## Public Release

Distribution A: This work has been cleared for public release, distribution
unlimited, case number: AFRL-2026-2487. The views expressed are those of the
authors and do not reflect the official guidance or position of the United
States Government, the Department of Defense or of the United States Air Force.

Statement from DoD: The Appearance of external hyperlinks does not constitute
endorsement by the United States Department of Defense (DoD) of the linked
websites, of the information, products, or services contained therein. The DoD
does not exercise any editorial, security, or other control over the
information you may find at these locations.
