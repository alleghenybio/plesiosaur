# Using the editor

For people drawing or editing molecules. To embed the editor or drive it from code, see [API.md](API.md).

RDKit checks every edit before it is applied, so the molecule on screen is always one RDKit can read. It does not judge whether a molecule is sensible or stable. The footer shows the formula and molecular weight. Every edit is one undo step, up to 200.

## Quick edits

With **Select** active (the default), click an atom to open a small panel:

- **Change to**: swap the element. Hover a button for its name.
- **Add**: attach Me, Et, F, Cl, Br, OH, OMe, NH₂, CF₃ or CN.
- **Charge**: raise or lower the charge by one.
- **Delete**: remove the atom.

The panel closes after one action. Drag its top bar if it is in the way.

Click a bond to cycle it: single, double, triple.

## Toolbar

| Button | What it does |
| --- | --- |
| Select | Click an atom for quick edits. Shift-click, or Shift-drag a box, to select. Drag an atom or a selection to move it. |
| Single, double, triple bond | Click an atom to add a carbon, a bond to set its order, or empty canvas for a two-carbon piece. Drag from an atom to draw a bond. |
| Chain | Drag from an atom to draw a zig-zag carbon chain. The longer the drag, the more carbons. |
| Stereo (wedge icon) | See [Stereochemistry](#stereochemistry). |
| ⊕ and ⊖ | Click an atom to raise or lower its charge. |
| Eraser | Click an atom or bond to delete it. |
| Undo, Redo | |
| Clear all (bin icon) | Empties the canvas, Diff included. Undo brings it back. |
| Clean | RDKit tidies the layout, keeping the orientation. |
| Rotate, Flip | Turn by 15° or mirror the selection, or the whole molecule. Flip swaps wedges so the molecule stays the same. |
| Diff | See [Diff](#diff). |
| R/S | Shows R/S and E/Z labels. |
| SMILES | Shows or hides the SMILES line. |
| −, +, Fit | Zoom out, zoom in, show the whole molecule. |

Under the toolbar are three tabs. Groups and rings show a preview on hover.

- **Atoms**: pick an element, then click an atom to change it, click empty canvas for a lone atom, or drag from an atom to grow one.
- **Groups**: pick a group, then click an atom to attach it, or drag from the atom to aim it. On a blank canvas a group starts on a new carbon (OH gives methanol). Once anything is drawn, a group needs an atom.
- **Rings**: pick a ring, then click a bond to fuse it, an atom to attach it by a single bond, or empty canvas to place it.

## Drawing and moving

- Dragged bonds snap to 30° steps, so chains fall into 120° zig-zags. Hold Shift for a free angle.
- A dashed preview shows the result before you let go.
- To close a ring, drag a bond onto an atom within about two bond lengths. A halo marks the atom it will join.
- A click places a new atom, group or ring in the emptiest direction, turning it if needed so it crosses no bond and crowds no atom.
- Drag empty canvas to pan. Scrolling over the editor scrolls the page.
- With two or more atoms selected, drag the handle above them to rotate in 15° steps (Shift for a free angle).

## Keys

| Key | Action |
| --- | --- |
| Delete or Backspace | Removes the atom or bond under the pointer, or the selection |
| Ctrl/Cmd+Z | Undo |
| Shift+Ctrl/Cmd+Z, or Ctrl/Cmd+Y | Redo |
| Ctrl/Cmd+C | Copies the SMILES |
| Ctrl/Cmd+V | Pastes a SMILES or molfile in place of the drawing (Undo brings the old one back) |
| Escape | Closes the open panel, drops the selection, or rejects an open proposal |

Elements, charges and bond orders have no letter keys. They always come from a click.

## SMILES line

The line under the toolbar shows the live canonical SMILES.

- **Copy** copies it.
- Type a SMILES or molfile, or use **Paste**, then press Enter or **Apply** to replace the drawing. **Cancel** or Escape drops the text.
- While there is text to apply, Ctrl/Cmd+Z undoes the typing. Otherwise it undoes the last change to the drawing.

## Stereochemistry

Pick the Stereo tool (wedge icon), then click:

- **a single bond** to cycle it: wedge, hash, wavy (unknown), plain. The narrow end sits on the stereocentre.
- **a stereocentre** to invert it. It needs a wedge or hash first.
- **a double bond** to flip it between E and Z. An unknown E/Z is fixed as drawn.

A click on something that cannot have stereo is refused with a short reason.

**Only the Stereo tool changes stereo.** Moving, rotating, flipping, adding a group or pressing Clean keeps every stereocentre and every E/Z. To do that, a wedge may become a hash or move to another bond when you let go. A move that would switch a double bond between E and Z is refused.

A wavy bond beside a double bond means its E/Z is unknown. That only happens in a molecule loaded without E/Z. A double bond made in the editor, or one that gains E/Z from an edit, is E or Z as drawn.

## When an edit is refused

Nothing changes, the atom at fault flashes, and a notice says why. If a small correction would make the edit valid, it appears as a button, for example:

- a fourth bond on a neutral nitrogen: **Make it N⁺**
- an oxygen on a pyridine nitrogen: **Make it N⁺ and O⁻**
- a change inside an aromatic ring: **Rearrange the ring's double bonds**

A fix applies your edit and the correction as one undo step.

## Diff

**Diff** compares the drawing with the molecule as loaded or last pasted, or with the empty canvas after Clear all:

- added atoms and bonds in blue
- changed ones in orange (element, charge, bond order, stereo)
- removed ones as dashed red outlines

The footer counts each kind. Moving, rotating and flipping are not changes.

## Proposals

A script or AI agent can suggest a change instead of making it. The canvas previews it in Diff colours with **Accept** and **Reject**. Accept applies it as one undo step. Reject, Escape or any edit of your own discards it.

## Limits

- 2D only. A 3D molfile is read as its flat projection.
- Up to 999 atoms.
- Hydrogens RDKit can work out are not drawn, so a molfile with every H written out looks the same as its SMILES. Deuterium and hydrogens you draw stay.
- Racemic or relative stereo labels, dative (arrow) bonds and query bonds are refused on load. Query atoms such as "any atom" or "N or O" load as a plain `*` atom, and other query conditions are ignored.
- There are no buttons for metals or counter-ions. Paste a salt instead, for example `CC(=O)[O-].[Na+]`. Any element RDKit knows loads, edits and exports as usual.

## Found a bug?

[Report it with the bug form](https://github.com/alleghenybio/plesiosaur/issues/new?template=bug_report.yml). Reports are public, so use a public or made-up molecule.
