---
id: intro
title: Introduction
sidebar_position: 1
slug: /intro
---

# Introduction

Prelude is a desktop editor for **augmented N2 diagrams** — the design structure
matrix used to lay out a multidisciplinary design optimization (MDO) problem.

An N2 diagram puts every discipline on the diagonal of a square matrix and every
coupling between two disciplines in the off-diagonal cell where their row and
column meet. Position carries the meaning:

- A link **above** the diagonal feeds **forward**: an earlier discipline hands a
  variable to a later one.
- A link **below** the diagonal feeds **back**: a later discipline hands a
  variable to an earlier one, which is what makes the problem coupled and forces
  a solver to iterate.

The *augmented* form adds the rest of the architecture to the same picture:
drivers and solvers sit on the diagonal alongside the disciplines, groups and
partitions bracket the parts of the problem that are solved together, and a
process line drawn over the matrix shows the order the whole thing executes in.

## What Prelude gives you

- A diagram you edit rather than redraw. Elements, couplings, groups, and
  process lines are all objects you can change, not paths in a drawing program.
- Couplings that have to be real. You connect an output to an input, so the chart
  cannot claim a variable neither discipline has.
- A reusable library of element types — drivers such as SNOPT, IPOPT, and SLSQP
  ship with the app, and you can add your own.
- Export to SVG or PDF at a figure size you state, for putting in a paper.
- Plain-JSON files on your own disk, and an Apache-2.0 licence.

## Where to go next

| If you want to | Read |
| --- | --- |
| Install the app | [Install](./install.md) |
| Build your first diagram | [Quick start](./quick-start.md) |
| Start from an OpenMDAO model | [Export from OpenMDAO](./openmdao.md) |
| Understand elements and containers | [Elements](./elements.md) |
| Wire up couplings | [Connections](./connections.md) |
| Produce a figure for a paper | [Exporting](./exporting.md) |
| Read or write the file by hand | [Diagram file format](./file-format.md) |

## Credits

Prelude renders through [`mdo-n2`](https://www.npmjs.com/package/mdo-n2), a
standalone library for laying out and drawing augmented N2 diagrams. It is
published separately, so a diagram can also be generated and rendered without
the app.
