---
title: Use the Library
---

# Use the Library

An **element type** is a reusable definition of one analysis, driver,
solver, or data block. For example, you can define the inputs and outputs
of an aerodynamic analysis once and place it in several diagrams.
To reuse connected elements together, [save a group](./groups.md#reuse-a-group).

## Browse the built-in types

Choose **Library** on Home. Under **Element Types**, search by name or
filter by kind. Select a row to see its definition on the right. Try
**Scirocco Kulfan** to see a versioned analysis with options.

[![Library with Scirocco Kulfan selected, showing its origin, author, license, preview version, and Duplicate to edit button.](./img/library.png)](./img/library.png)

Built-in types are read-only. Choose **Duplicate to edit** to start with a
copy. The Library includes drivers such as SLSQP, IPOPT and SNOPT, and six
[Philote disciplines](./configuration.md#philote-disciplines).

## Place a type in a diagram

1. Return to your diagram, choose **Edit**, then **+**. On a blank diagram choose **Add first element**.
2. Search for a type. Select its name to place it with defaults, or use the sliders to configure it first.
3. To match a particular release, expand the arrow beside the name. Pick the version or use the sliders on that row.

![Scirocco expanded in the chooser, with releases v0.2.0 through v0.4.0 and the default marked.](./img/versions.png)

If a required value is missing, setup opens automatically. Check the
**Preview** for input names, outputs, and array sizes. Choose **Add**.
Use **Edit** on the element to change its version or options later.

## Create your own type

1. On Home, open **Library → Element Types → New Type**.
2. Enter a name, choose the kind, and list the inputs and outputs. Try an explicit discipline named **Wing loads** with input `lift` and output `load`.
3. Optionally add the code repository or package under **Origin**, the **Authors** one per line, and the **License**. These details appear in the inspector.
4. Choose **Create**, then search for the new name when adding an element.

For inputs that depend on a setting, see [Options and variable rules](./configuration.md#options-and-variable-rules).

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
