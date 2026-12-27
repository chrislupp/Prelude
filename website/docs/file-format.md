---
id: file-format
title: Diagram file format
---

# Diagram file format

A Prelude diagram is a JSON file. Use this reference to generate a diagram
from a script or inspect a saved file. If you have an OpenMDAO model, you
can [generate the file during a run](./openmdao.md).

## A complete example

[Download the example diagram](../static/examples/wing.json) and open it
in Prelude. It extends [the first diagram](./quick-start.md) with an
optimizer, a third discipline, and a return connection.
Open **Problems** to [add a solver](./problems.md).

```json
{
  "disciplines": [
    {
      "id": "opt",
      "name": "Optimizer",
      "type": "driver",
      "inputs": ["range", "stress"],
      "outputs": ["twist", "thickness"]
    },
    {
      "id": "aero",
      "name": "Aerodynamics",
      "type": "explicit",
      "inputs": ["twist", "displacement"],
      "outputs": ["lift", "drag"]
    },
    {
      "id": "struct",
      "name": "Structures",
      "type": "implicit",
      "inputs": ["thickness", "lift"],
      "outputs": ["displacement", "stress", "mass"]
    },
    {
      "id": "perf",
      "name": "Performance",
      "type": "explicit",
      "inputs": ["drag", "mass"],
      "outputs": ["range"]
    }
  ],
  "connections": [
    { "source": "opt.twist", "sink": "aero.twist" },
    { "source": "opt.thickness", "sink": "struct.thickness" },
    { "source": "aero.lift", "sink": "struct.lift" },
    { "source": "struct.displacement", "sink": "aero.displacement" },
    { "source": "aero.drag", "sink": "perf.drag" },
    { "source": "struct.mass", "sink": "perf.mass" },
    { "source": "perf.range", "sink": "opt.range" },
    { "source": "struct.stress", "sink": "opt.stress" }
  ]
}
```

## Top level

| Field | Type | Meaning |
| --- | --- | --- |
| `disciplines` | array | Required. The elements, in order along the diagonal. |
| `connections` | array | Couplings between them. |
| `templates` | array | Element type definitions this file carries with it. |
| `processes` | array | Execution sequences. Each has a `steps` array of element IDs and an optional `arrow` boolean. |
| `views` | array | Saved views with `id`, `name`, a `transform` containing `x`, `y`, and zoom factor `k`, and a `collapsedIds` array. |
| `style` | object | Style overrides applied when this file is drawn. |

## Disciplines

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Required. Unique, and what connections refer to. |
| `name` | string | Required. The label drawn in the box. |
| `type` | string | One of `explicit`, `implicit`, `solver`, `driver`, `datablock`, `group`, `partition`. Defaults to `explicit`. |
| `inputs` | string[] | Variables this element consumes. |
| `outputs` | string[] | Variables this element produces. |
| `disciplines` | array | Nested elements, for a `group` or a `partition`. |
| `collapsed` | boolean | Whether a container opens folded. |
| `templateId` | string | The element type this one follows. |
| `solvers` | object | `nonlinear` and `linear` solver names and options. Prelude places these solvers first inside the element and preserves their options. |
| `solverDefinition` | object | An imported solver’s `kind` and optional `options` when saved as an explicit child. |
| `aliases` | array | `{ "from": …, "to": … }` pairs preserved for other tools. Prelude leaves variable names unchanged. |
| `classifier` | string | Classification preserved for other tools. |
| `connections` | array | Connections declared on the element instead of at the top level. |
| `version` | string | The version of its type this element uses, or `unspecified` when the template lists none. Written for every element with a `templateId`. |
| `options` | object | Resolved option values with their JSON types. |
| `optionOverrides` | object | Explicit choices as text. Absent keys follow the type defaults. |
| `shapes` | object | Active variable names mapped to dimension arrays. |
| `inactiveConnections` | array | Paused links sourced here, each with `targetElementId`, `outputName` and `inputName`. |
| `versionSource` | string | Why it is that version: `chosen` for one picked for this element, `default` or `latest` for one it takes from its template, or `unspecified`. |

A solver from `solvers` normally saves in that same field. If you move it,
change its ID or give it ports, Prelude can store it as an ordinary element
with `solverDefinition` to preserve the edit. Saved library groups always use
explicit elements so each solver can get a unique ID when you reuse the group.

## Templates

Each entry in `templates` is an element type, and an element follows one by
naming its `id` in `templateId`.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Required. Unique among the file's templates. |
| `name` | string | Required. The type's name. |
| `type` | string | One of `explicit`, `implicit`, `solver`, `driver`, `datablock`. |
| `inputs` | string[] | Variables every element of this type consumes. |
| `outputs` | string[] | Variables every element of this type produces. |
| `origin` | string | Where the type comes from — a repository, a package, a path. |
| `authors` | string[] | Who wrote it, one name per entry. |
| `license` | string | The terms it is under, such as `Apache-2.0`. |
| `versions` | string[] | Its versions, oldest first, so the last is the latest. |
| `configuration` | object | Optional declarations, variable rules and excluded combinations. |
| `versionDefinitions` | object | Per-version inputs, outputs, and configuration keyed by version name. |
| `defaultVersion` | string | One of `versions`: the one an element uses when it names none. Left out, the latest. |

An element's `version` is resolved when the file is saved, so a program reading
the file needs only that field. Prelude restores it as the element's own choice
only when `versionSource` is `chosen` (or absent, as in a file written by hand);
otherwise the element goes on following its template's default.

All of these but `id`, `name`, and `type` are optional. `origin`, `authors`,
and `license` are shown in the inspector of the type's elements, and an
element's version is chosen there. None of them is drawn.

### Configurable interfaces

The template's ordinary variables are unconditional. The element stores
the complete resolved input and output lists. To read a saved diagram,
use those lists and the active connections. To edit one, keep the
configuration and overrides as well. Prelude recomputes the lists on open.

A template can include this `configuration` object.

```json
{
  "options": [
    { "name": "compressible", "type": "bool", "default": "false" },
    { "name": "n", "type": "int", "min": "1", "default": "3" }
  ],
  "variables": [
    {
      "side": "input", "name": "mach", "shape": "n",
      "when": { "option": "compressible", "op": "=", "value": "true" }
    }
  ],
  "exclusions": []
}
```

Declarations and comparisons use text literals parsed by the declared
type. Conditions combine as `{ "match": "all", "rules": [...] }` or
`{ "match": "any", "rules": [...] }`. Each conditional default in an
option's `defaults` array has a `when` condition and a `value`. An exclusion
has a `when` condition and a `message`. See [Options and variable rules](./configuration.md#options-and-variable-rules).

## Connections

```json
{ "source": "aero.lift", "sink": "struct.lift" }
```

`source` is `<elementId>.<variable>` and names an **output**. `sink` is the same
form and names an **input**; it may also be an array to fan one output out to
several inputs:

```json
{ "source": "opt.twist", "sink": ["aero.twist", "struct.twist"] }
```

A connection naming a variable that does not exist on the element it points at
adds that variable to the element, and one naming an element that does not
exist is dropped. Both are listed under **When opened** in the
[Problems](problems.md) panel.

## Ordering

The order of `disciplines` is the order along the diagonal, and therefore which
connections read as feed-forward and which read as feedback. Reordering the
array reorders the chart.

## Validate a generated file

Use [`mdo-n2`](https://www.npmjs.com/package/mdo-n2) to check the file
structure with `validateInput`. After opening the file in Prelude, review
[Problems](./problems.md) for missing connections or unsolved loops.
