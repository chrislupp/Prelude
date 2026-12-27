---
title: Draw a process
---

# Draw a process

A **process** shows the order in which elements run. Draw arrows between
the elements to show each step, including any return to a solver.

## Draw one iteration

Start with the three boxes from [Check a diagram](./problems.md).
You can also try **Draw a Process** under Tutorials on Home.

1. Choose **Processes** in the toolbar.
2. Select **Solver**, **Aerodynamics**, **Structures**, then **Solver** again.
3. Check the numbered steps at the bottom. Solver should have both **1** and **4**.
4. Leave **Arrows** on to show direction and choose **Add process** or press Enter.

[![A four-step draft with Solver selected first and last, and Add process in the bottom bar.](./img/process-draft.png)](./img/process-draft.png)

Switch to **Pan**. A solid line with arrows now follows the data bands
around the loop. The last arrow points back up to Solver.

[![Completed process with arrows from Solver to Aerodynamics to Structures and back to Solver.](./img/process.png)](./img/process.png)

## Correct a step

In the draft bar, select a step to remove it. Backspace removes the last
step. Select a box to append it again. A process needs at least two steps.
Escape cancels the draft.

To revise a saved process, choose **Processes** and select its line.
Change the steps, toggle arrows, or delete the process. You can draw
separate processes for an inner solver loop and an outer optimization loop.

## Include a whole group

Select a group or partition to append its members in diagonal order.
When a group has a solver, the sequence starts and ends at that solver.
This also works when the group is collapsed. Expand it to see each step.

If a process from an older file names the container itself, use **Expand**
in [Problems](./problems.md) to replace it with its members.
