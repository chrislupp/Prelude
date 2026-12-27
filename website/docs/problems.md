---
title: Check a diagram
---

# Check a diagram

Choose **Problems** (the warning triangle) to see issues in your diagram.
The number on the button counts errors and warnings. Select a row to
highlight the affected elements or connections.

## Fix a feedback loop

When you [add the return connection](./connections.md), the two elements
form a feedback loop. Prelude warns you that the loop has no solver.

1. Open **Problems** and choose the warning about Aerodynamics and Structures.
   Both boxes should have amber outlines.
2. Read **Fix** under the warning. Check that the feedback variable is `displacement`.
3. Choose the wand at the right of the row (**Apply the fix**).

[![Problems highlights both disciplines and offers to add a solver and route displacement back through it.](./img/problems.png)](./img/problems.png)

A new **Solver** appears first on the diagonal. The return connection now
passes through it. The direct `lift` connection stays in place and the
warning disappears.

Use **Undo** to reverse the fix, or [draw the process](./processes.md) to
show the iteration. You can also practice this in **Home → Solve a Loop**.

## Understand the other messages

| Section | What to check |
| --- | --- |
| Errors | Missing or duplicate IDs, undeclared variables, self-connections, and process steps that point to missing elements or containers. |
| Warnings | Loops without a solver, disconnected solvers, process lines that skip a solver or fail to return to it, and connections to containers. |
| Notes | Unused inputs and outputs, isolated elements, and empty groups. Expand this section to check whether these are intentional. |

A loop involves disciplines that depend on each other. A driver receiving
an objective, or a data block that an analysis reads and writes, does not by
itself trigger this warning. A solver must be in the smallest container
holding the whole loop or in an enclosing one. A solver in a neighboring
group cannot cover the loop.

## Review a suggested fix

Select a row to reveal the problem, expanding a group if needed. Use the
arrow keys to browse without expanding groups. Press Enter to open the
relevant editor when available. You can also fix the diagram directly
while the panel is open.

| Action | Effect |
| --- | --- |
| Remove | Deletes the invalid connection or process step. A process with fewer than two steps is removed. |
| Repair | Updates a connection that still refers to an element's previous ID. |
| Renumber | Gives duplicate IDs new values. Existing references to the original ID stay with the first element. |
| Declare | Adds the named input or output to the element. |
| Expand | Replaces a container in a process with its individual members. |
| Route feedback | Connects an existing solver to the return path of a loop. |
| Loop through the solver | Updates the process to visit the solver before and after the analyses. |

Fixes change the diagram in one undo step. Keep a copy of imported files
before editing. Undo rebuilds the diagram and can drop connections to
missing elements.

## Check an imported file

**When opened** lists repairs Prelude already made while loading a file.
For a missing element, Prelude drops the connection. For a missing variable,
it adds the variable. Select each row and read **Check** to see what to verify.
Reconnect any missing paths in **Connections**.

**Dismiss** or **Dismiss all** clears the notices. Dismissing a notice
leaves the repair in place.
