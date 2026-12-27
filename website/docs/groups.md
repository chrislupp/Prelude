---
title: Groups and partitions
---

# Groups and partitions

Use a **group** to keep related elements together, such as a solver and
the analyses it iterates. Use a **partition** to mark a division of the
model, such as post-processing. Both can contain other elements and be
[collapsed](./views.md) for a review.

## Put elements in a group

1. Choose **Edit**. Hold Command on Mac or Control on Windows or Linux and click each element. On a touchscreen, long-press each element.
2. Check the names on the bar at the bottom. Choose a name on the bar to remove it from the selection.
3. Choose **Group** or **Partition**. A boundary appears around the selection.
4. Click inside the boundary away from the boxes to edit the container. Give it a name and choose **Save**.

[![Solver, Aerodynamics, and Structures selected in Edit with Group and Partition available below.](./img/group.png)](./img/group.png)

## Add or move members

The **+ inside** the top-right corner adds a last member. The **+ on**
the bottom-right corner places the new element **outside** the group.
Buttons between members insert at that position.

[![The expanded Group 1 with separate insertion points inside the top-right corner and on the bottom-right boundary.](./img/group-insert.png)](./img/group-insert.png)

Drag a box inside or outside an expanded boundary to change membership,
or edit the container's **Members** list. Drag the boundary to move the
whole group. Drag the name tab to another edge if it obscures the diagram.

To remove only the boundary, delete the container and choose **Ungroup**.
**Delete all** removes its contents too.

## Reuse a group

Right-click inside the group and select **Save Group to Library…**. On a
touchscreen, select the group and choose **Save Group**. Review the
preview, name the group, and choose **Save to Library**.

[![Save Group preview of the example wing's analysis group, with three internal connections and a warning about five external ones.](./img/save-group.png)](./img/save-group.png)

The saved group keeps internal connections and the variables used outside
the boundary. In another diagram, choose **+**, find the name under
**Groups**, and insert it. Reconnect those external variables to the new
model. Find your saved groups under **Home → Library → Groups**.
