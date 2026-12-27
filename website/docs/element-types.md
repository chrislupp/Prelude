---
title: Use the Element Library
---

# Use the Element Library

An **element type** defines an analysis, driver, solver, or data block.
Save its inputs and outputs once, then reuse it in any diagram.
To reuse connected elements together, [save a group](./groups.md#reuse-a-group).

## Browse element types

Choose **Library** on Home. Under **Element Types**, search by name or
filter by kind. Select a row to see its inputs, outputs, and options on
the right. If the type has several versions, use **Preview version** to
compare them.

[![Library with Scirocco Kulfan selected, showing its origin, author, license, preview version, and Duplicate to edit button.](./img/library.png)](./img/library.png)

Built-in types are read-only. Choose **Duplicate to edit** to make a copy
you can change.

## Place a type in a diagram

1. Return to your diagram, choose **Edit**, then **+**. On a blank diagram choose **Add first element**.
2. Search for a type. Select its name to place it with defaults, or use the sliders to configure it first.
3. To match a particular release, expand the arrow beside the name. Pick the version or use the sliders on that row.

![Scirocco expanded in the chooser, with releases v0.2.0 through v0.4.0 and the default marked.](./img/versions.png)

If a required value is missing, setup opens automatically. Check the
**Preview** for input names, outputs, and array sizes. Choose **Add**.
Use **Edit** on the element to change its version or options later.

## Create your own type

**New Type** opens in **Simple** mode. A unique name is all you need.
The kind defaults to **Explicit Discipline**, and you can leave both
variable lists empty.

1. On Home, open **Library → Element Types → New Type**.
2. Enter **Wing loads** under **Name** and keep the default **Kind**.
3. Type `lift` under **Inputs** and press Enter or choose **+**. Do the
   same for `load` under **Outputs**.
4. Choose **Create**. You can now search for **Wing loads** when adding
   an element to any diagram.

To keep a new type in just the open diagram, start from **Types → This
Diagram → New Type** in the editor. The same steps apply.

### When to use Advanced

Choose **Advanced** above **Name** to add [versions](./configuration.md#versions)
or [options and variable rules](./configuration.md#options-and-variable-rules).
You can also record a repository or package under **Origin**, add **Authors**
one at a time, and enter a **License**. These details appear in the element
inspector.

Switching modes keeps your edits. Types with any of these details reopen
in **Advanced**. If a type uses versions, options, or rules, **Simple** is
unavailable so you can always see what determines its inputs and outputs.

## Change a definition in one diagram

Placing a type copies its definition into the diagram. This lets someone
else open the file without installing your library. Changing the original
in **Element Types** leaves those copies alone.

Choose **Types** in the editor to open **This Diagram**. Select a type
to see how many elements use it. **Save** applies the edit to linked
elements in this diagram. **Remove** unlinks them and retains their
current values. **Save to library** makes a diagram type available to
other projects.

Use **Back to Diagram** or Escape to return to the canvas.
