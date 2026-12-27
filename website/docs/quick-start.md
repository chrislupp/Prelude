---
title: Your first diagram
---

# Your first diagram

Add two elements to a blank diagram, connect an output to an input,
and save the diagram as an editable JSON file.

## 1. Start a blank diagram

Choose **Go to Home** if the opening tour is on screen. On Home choose **New**,
then **Add first element** in the center of the canvas. Choose **Custom Element**
at the top of the list. You can type `Custom` to narrow the list.

![The element chooser filtered to Custom Element.](./img/chooser.png)

## 2. Add Aerodynamics

Leave **Type** set to **Explicit Discipline**. This means the analysis can
calculate its outputs directly from its inputs.

1. Enter `Aerodynamics` for **Name** and `aero` for **ID**. Use this short, unique ID to identify the element in the file.
2. Under **Inputs**, type `displacement` and press **+** beside the field or press Enter.
3. Under **Outputs**, add `lift` the same way. Check that each name appears below its field.
4. Choose **Add**. The first box appears on the canvas.

[![Completed Add Custom Element panel with displacement under Inputs and lift under Outputs.](./img/custom.png)](./img/custom.png)

## 3. Add Structures

Choose the **+** on the **bottom-right** corner of Aerodynamics. The upper-left
button would put the new element before it.

![Aerodynamics with insertion buttons at its upper-left and lower-right corners.](./img/insert.png)

Choose **Custom Element** again. Select **Implicit Discipline**, enter
`Structures` for **Name** and `struct` for **ID**. This time add `lift` as
the **input** and `displacement` as the **output**. Choose **Add**.

You should see Structures below and to the right of Aerodynamics. If the
boxes are reversed, use **Edit** to drag Structures after Aerodynamics.

## 4. Connect lift

Select **Connections** on the left (the third tool, below the pencil). Two faint circles appear.
Choose the **upper-right** circle, level with Aerodynamics and directly
above Structures. The other circle sends data in the opposite direction.

[![Connections mode with the two empty circles on opposite sides of the diagonal.](./img/matrix.png)](./img/matrix.png)

Check that the panel says **Aerodynamics → Structures**. Choose `lift` under
**Outputs**, then `lift` under **Inputs**. A blue line joins the two dots.
The connection takes effect immediately. Close the panel with **×**.

![The completed lift connection with a blue line between the two ports.](./img/lift.png)

## 5. Check and save

Choose **Pan** and click the circle. The label should show `lift` going from
Aerodynamics to Structures. You can drag the label to move it out of the way.

[![The finished two-element diagram with the lift label pinned above the connection and Save beside the name.](./img/first-diagram.png)](./img/first-diagram.png)

Choose **Save** (the disk beside the diagram name). If asked for a destination,
choose **Save to File…**. Save the diagram as `first-wing.json`. The dot beside
its name disappears. You can reopen it from **Home → Recent**.

## Add a return connection

The diagram now has one connection. [Connect `displacement` in the opposite
direction](./connections.md) to create a feedback loop, then use **Problems**
to [add a solver](./problems.md). You can also [export the diagram](./exporting.md)
as it stands.
