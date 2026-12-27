---
title: Configurable types
---

# Configurable types

Start with a [library type](./element-types.md). Add options when the user
should be able to change the inputs, outputs, or array dimensions of each
instance. Use versions to track different releases of the same analysis.

## Options and variable rules

Two elements can follow the same type and have different inputs and outputs.
In this example, the input `alpha` and output `lift` are always available.
The input `mach` appears only when the `compressible` option is enabled.

1. In **Library**, open or create the type and choose **Advanced** above
   **Name**. Add `alpha` under **Inputs** and `lift` under **Outputs**.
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
string (`string`), or JSON object (`dict`). You can restrict numbers to a range
and give scalar options a list of choices. If a required option has no
default, enter a value when you add the element.

**Add default rule** sets a default based on another option. An explicit
choice wins, followed by the first matching rule, then the ordinary default.
Circular defaults are invalid. **Exclude combination** blocks a combination
of values and shows the message you enter.

### Combining conditions

Choose **all** for AND or **any** for OR. Use **Add group** to nest conditions.
For instance, require `compressible` to be `true` and `fidelity` to be **in**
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

1. In **Library**, open an editable type and choose **Advanced**. Add the
   first version under **Versions** to keep the current interface under
   that name.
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
