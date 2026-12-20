---
id: element-types
title: Element types and the library
sidebar_position: 7
---

# Element types and the library

An **element type** is a reusable definition — a name, a kind, and a set of
inputs and outputs. Placing one gives you an element already carrying all of it,
so `SNOPT` is typed once and used everywhere.

A type can also record where it comes from, in three optional fields below its
inputs and outputs:

- **Origin** — the repository its code lives in, a package, or a path.
- **Authors** — one name to a line, as many as it has. Type a name and press
  <kbd>Enter</kbd> to add the next.
- **License** — the terms it is under, such as `Apache-2.0`.

They are saved with the type, in your library and in every diagram file that
uses it. Every element of that type shows them in the element inspector, where
they can be read but not changed, since they describe the type rather than one
element. They are never drawn on the diagram.

## Options and variable rules

Two elements can follow the same type and have different inputs and outputs.
For example, an aerodynamics element can always take `alpha` and return
`lift`, and take `mach` only for compressible flow.

1. In **Library**, open or create the type. Add `alpha` under **Inputs** and
   `lift` under **Outputs**. These lists are always available.
2. Choose **Add option**. Name it `compressible`, choose `bool`, and set
   **Default** to `false`.
3. Choose **Add input rule** and name the input `mach`. Under **Add condition**,
   choose `compressible`, `=`, and `true`. For a variable already in the
   ordinary list, choose **Add rule** beside its name.
4. In **Preview**, switch `compressible` on and off. The preview leaves the
   default alone. Save the type.
5. Choose the type name to place it with the default. For a second instance,
   choose the sliders beside the name, set `compressible` to `true`, then
   choose **Add**. Open an element later to change its options. Clear a field
   or choose **Type default** to follow the type again.

The type table marks conditional variables with `?` and repeated names with
`_…`. The diagram shows the active variables and connections.

### Choosing values

An option can be a Boolean (`bool`), integer (`int`), number (`float`),
string (`string`), or JSON object (`dict`). These follow the setup model used by
Philote and OpenMDAO. Prelude resolves options locally before determining
the interface. A required option needs a value from the element or a default.
You can restrict numbers to a range and give scalar options a list of choices.

**Add default rule** sets a default based on another option. An explicit
choice wins, followed by the first matching rule, then the ordinary default.
Circular defaults are invalid. **Exclude combination** blocks a combination
of values and shows the message you enter.

### Combining conditions

Choose **all** for AND or **any** for OR. Use **Add group** to nest conditions.
For instance, require both compressible flow and a fidelity **in**
`viscous, high`. Use commas between alternatives. An unset option matches
no comparison. Objects are stored as values and cannot be compared in rules.
Two rules can use the same variable name if only one applies at a time.

### Shapes and repetition

Leave **Shape** and **Repeat** blank for one ordinary variable. With an integer
option `n` set to 3, shape `n, 2` describes one 3 × 2 array. Repeat `n`
on `load` creates `load_1`, `load_2` and `load_3`. Each can have its own
connection. Dimensions and counts must be positive integers. An element
can generate up to 4,096 variables from rules.

### Changing a connected element

Before saving, the inspector lists connections that would lose a variable
or have mismatched explicit shapes. Prelude remembers them in the diagram.
They resume when both ends are available, the shapes agree and the input is
free. Undo restores the configuration and its connections together.

Editing a diagram type updates all linked elements. If a change would
invalidate one of them, the editor identifies that element. Adjust its
choices or the proposed type before saving.

## Versions

Each version can have its own inputs, outputs, options, defaults and variable
rules. The type's name, kind, origin, authors and license apply to all versions.

1. In **Library**, open an editable type. Add the first version under
   **Versions** to keep the current interface under that name.
2. Add the next version. Prelude copies the interface you are editing and
   selects the new copy. For example, you can add a pressure output in
   version 2 while keeping version 1 unchanged.
3. Use **Edit version** to switch between definitions. Use **Default version**
   to choose which one new elements follow. *Latest* uses the last version
   in the list. The table shows the default version.
4. Save the type. In **This Diagram**, Prelude checks each linked element
   against its own version before it applies the changes.

### Choosing a version for an element

- Placing a type uses its default. To use another, open the type's versions in
  the add menu and choose one.
- The element inspector's **Version** changes it later. *Type default* puts the
  element back on whatever the type's default is — including after the default
  changes.
- If the type stops listing the version an element chose, the element returns
  to the default.
- A type with no versions leaves the version unspecified.

When you switch versions, Prelude keeps explicit settings with matching names
and types that still satisfy the allowed values and bounds. Other options use
the new defaults. Fill in any missing required values before saving. The
inspector lists connections that will pause because a variable disappears or
its dimensions change. They resume when the ports match and the input is free.

The diagram stores its own copy of the version definitions. Saving a changed
type in the Library leaves existing diagrams alone.

There are two places types live, and both are tabs of the **Library**.

## In this diagram

The Library's *This Diagram* tab (<kbd>T</kbd> or the toolbar's Types button,
from the diagram) lists the types this diagram uses. **Back to Diagram** or
<kbd>Esc</kbd> returns to it. Types arrive here on their own: placing an element from the library copies
its type into the diagram, so a file always carries the definitions it needs and
opens the same way on another machine.

Each row is one type: its name, kind, the names of its inputs and outputs, and
how many elements use it. Select a row to edit it in the column on the right,
and press **Save** to write the change to the diagram; **New Type**
(<kbd>N</kbd>) opens a blank form in the same place. **Save to library** copies
the type into your catalog. **Remove** takes it out of the diagram; removing a
type that elements are using unlinks them: they keep the values they have and
become independent, rather than losing their variables.

## The library

The *Element Types* tab is the catalog that follows you between diagrams. It is
beside *This Diagram* when you come from a diagram, and is where the Library
opens from the launch screen (<kbd>Ctrl/⌘</kbd>+<kbd>L</kbd>). It has two kinds of entry:

- **Built-in types** ship with Prelude and are read-only: `SNOPT`, `IPOPT`,
  `SLSQP`, `UNO`, a genetic algorithm, a particle-swarm driver, and a
  design-of-experiments driver, and six Philote disciplines. **Duplicate to edit** gives you an editable copy
  of one.
- **Saved types** are yours. Create them with **New Type**, edit them in the
  right-hand pane, and save.

Both tables filter by kind and by name; each kind's tab shows how many types it
holds. **Group by kind** (<kbd>G</kbd>) puts the rows under a heading per kind
instead of in one alphabetical list. The choice applies to both tabs and is
remembered.

Saved types are stored in a `.prelude` folder in your home directory, not inside
any diagram, so they survive reinstalling the app.

:::note
The library is a desktop feature. Where Prelude runs without file storage,
built-in types are still available but nothing new can be saved.
:::

## Philote disciplines

Choose **Explicit** in the Library and open a built-in type to
preview its inputs, outputs and array lengths. In the add menu, choose a
discipline’s name to place it immediately or use the sliders beside its
name to configure it first. Use the arrow beside a discipline to pick a
specific release. The latest tagged release is the default. Use **Preview
version** in the Library to compare releases.

| Discipline | Tagged releases | What changes |
| --- | --- | --- |
| Scirocco | v0.2.0, v0.3.0, v0.3.1, v0.4.0 | v0.4.0 adds `warm_start`. The separate `develop` snapshot also accepts `cf_laminar_floor`. |
| Scirocco Kulfan | v0.2.0, v0.3.0, v0.3.1, v0.4.0 | All four share the same CST options and arrays. |
| Bora | v0.1.0 through v0.4.0 | v0.3.0 adds corrections and v0.4.0 adds control surfaces. |
| Zephyr Mesh | v0.1.0 through v0.9.0 | v0.1.0 takes `yle` and produces only `mesh`. v0.2.0 adds reference dimensions and defaults to mirroring. v0.3.0 changes the spacing and mirror flags to booleans and defaults to no mirroring. |
| Zephyr VLM | v0.1.0 through v0.9.0 | The first two require surface names and panel counts. v0.3.0 supplies defaults. v0.6.0 adds controls, trim and output selection. v0.9.0 adds panel, strip, profile drag, stability and mode options. |
| Perseus | v0.1.0 through v0.4.0 | v0.1.0 requires `nel`, `span` and `chord`. v0.2.0 introduces structural dictionaries. v0.3.0 adds trim, inertia relief and vector failure. v0.4.0 adds Bora coupling, endpoint recovery and section lift. |

The examples below use the default releases. Prelude models the interface locally. It
does not run a solver or validate the physics of a model. Options that
depend on server features such as HDF5, VLM or Bora are available for
diagramming regardless of the server build.

- **Scirocco** can be placed with both `naca` and `coordinates` blank.
  The panel count determines the size of the `x` input, with two values
  per node. To run the solver, supply either NACA digits such as `0012`
  or a `coordinates` object with `x` and `z` arrays.
- **Scirocco Kulfan** turns upper and lower CST weights into `x` and two
  smoothness arrays. Use the same even `npanel` on both disciplines to
  connect `x`. Kulfan defaults to 200 panels and Scirocco to 199.
- **Bora** adds Mach and pressure-related variables with
  `include_corrections`. Enter `0.7, 0.85` in `control_surface_hinge_points`
  for two deflections. Enable `include_boundary_layer` for six 32-point arrays.
- **Zephyr Mesh** produces the flat node array and reference dimensions from
  spanwise stations. Match `nx` and `ny` to the receiving VLM surface.
- **Zephyr VLM** accepts comma-separated surface settings. For example, set
  `surface_names` to `Wing,Tail`, `surface_nx` to `2,1` and `surface_ny` to
  `4,2` for mesh inputs of lengths 45 and 18. Enable `strip_loads` for each
  surface’s force and moment arrays. The `controls` field takes a JSON array.
  To solve for angle of attack, enter
  `{"variables":["alpha"],"balances":[{"quantity":"CL"}]}` in `trim`.
  This replaces the `alpha` input with a `trim_target_CL` input and an
  `alpha` output.
- **Perseus** takes JSON objects. For example, set `members` to
  `{"wing":{"method":"vlm","bora":true}}` for `wing:mesh` and `wing:cst`,
  and `outputs` to `{"lift":true,"drag":true}` for static lift and drag.
  Mesh and CST lengths come from upstream. You can sketch the interface
  before supplying the structural model. Enter `elements` to size stress
  recovery and vector failure. A solver run requires a complete model.
