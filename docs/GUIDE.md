# Using the editor

This guide is for someone drawing or editing a molecule. For embedding the editor in a page or driving it from code, see [API.md](API.md).

## The idea

You edit a molecule by clicking it. RDKit checks every edit before it is applied, so the molecule on screen is always one RDKit accepts. The footer shows the formula, the molecular weight and "Valid per RDKit sanitization".

Every edit is one undo step.

## Quick edits

With **Select** active (the default), click an atom. A small panel opens beside it:

- **Change to**: swap the element. Hover a button for its name.
- **Add**: attach a common group (Me, Et, F, Cl, Br, OH, OMe, NH₂, CF₃, CN).
- **Charge**: raise or lower the charge by one.
- **Delete**: remove the atom.

The panel closes after one action. Drag it by the bar at its top if it covers something you want to see.

Click a bond to cycle it: single, double, triple, single.

## Toolbar

| Button | What it does |
| --- | --- |
| Select | Click an atom for quick edits. Shift-click atoms to select them. Shift-drag on empty canvas to select with a box. Drag an atom to move it, or the whole selection if the atom is part of it. |
| Single, double, triple bond | Click an atom to add a carbon with that bond. Click a bond to set its order. Click empty canvas for a new two-carbon piece. Drag from an atom to draw a bond. |
| Chain | Drag from an atom to draw a zig-zag carbon chain. The longer the drag, the more carbons. |
| Stereo (wedge icon) | See [Stereochemistry](#stereochemistry). |
| ⊕ and ⊖ | Click an atom to raise or lower its charge. |
| Eraser | Click an atom or bond to delete it. |
| Undo, Redo | One step at a time, up to 200 steps. |
| Clear all (bin icon) | Empties the canvas for a fresh start, Diff included. One undo brings everything back. |
| Clean | RDKit tidies the layout. The molecule keeps its orientation. |
| Rotate | Turns the selection, or the whole molecule, by 15°. |
| Flip | Mirrors the selection, or the whole molecule. The molecule stays the same: wedges are swapped to match. |
| Diff | Highlights what changed since the molecule was loaded. |
| R/S | Shows R/S and E/Z labels. |
| SMILES | Shows or hides the SMILES line. |
| Zoom, Fit | Zoom steps, and Fit to show the whole molecule. |

Under the toolbar are three tabs:

- **Atoms**: pick an element, then click an atom to change it, click empty canvas to add a lone atom, or drag from an atom to grow a new one.
- **Groups**: pick a group, then click an atom to attach it. Hovering shows a preview. Drag from the atom to aim the group. On a blank canvas a group starts on a new carbon (OH gives methanol). Once anything is drawn, a group needs an atom: a click on empty space or a bond places nothing.
- **Rings**: pick a ring, then click a bond to fuse it on, click an atom to attach it by a single bond, or click empty canvas to place it.

## Drawing

- A dragged bond snaps to 30° steps, so chains fall into the usual 120° zig-zag. Hold Shift for a free angle.
- A dashed preview shows what you will get before you let go.
- To close a ring, drag a bond to an existing atom. A halo marks the atom the bond will join. It must be within about two bond lengths.
- A group, ring or atom added by a click goes into the emptiest direction. If it would cross a bond or crowd another atom there, it turns (and a group turns over) to the first direction that is clear, or the least crowded one if none is.

## Moving around

- Drag empty canvas to pan.
- Zoom with the − and + buttons; Fit shows the whole molecule. Scrolling over the editor scrolls the page, as anywhere else.
- With two or more atoms selected, a handle appears above them. Drag it to rotate the selection in 15° steps. Hold Shift for a free angle.

## Keys

| Key | Action |
| --- | --- |
| Delete or Backspace | Removes the atom or bond under the pointer, or the selection |
| Ctrl/Cmd+Z | Undo |
| Shift+Ctrl/Cmd+Z, or Ctrl/Cmd+Y | Redo |
| Ctrl/Cmd+C | Copies the SMILES |
| Ctrl/Cmd+V | Pastes a SMILES or molfile in place of the drawing; Undo brings the old one back |
| Escape | Closes the open panel, drops the selection, or rejects an open proposal |

There are no letter shortcuts for elements, charges or bond orders. Those edits always come from a click.

## SMILES line

The line under the toolbar shows the canonical SMILES and follows every edit.

- **Copy** copies it.
- **Paste** opens a box for a SMILES or molfile; **Apply** puts it in place of the drawing.
- Type or edit the text and press Enter (or **Apply**) to replace the drawing. Nothing changes until you do. **Cancel** or Escape drops what you typed.
- Ctrl/Cmd+Z undoes your typing while there is text to apply. Otherwise it undoes the last change to the drawing, as on the canvas, so right after Enter it brings back the previous molecule.

## Stereochemistry

Pick the Stereo tool (the wedge icon), then:

- **Click a single bond** to cycle it: solid wedge, hashed wedge, wavy (unknown), plain. The narrow end always sits on the stereocentre.
- **Click a stereocentre** to invert it. It needs a wedge or hash first.
- **Click a double bond** to flip it between E and Z. If its E/Z is unknown, the click fixes it as drawn.

A click on a bond with no stereocentre, or on a double bond that cannot have E/Z, is refused with a short reason.

**Stereo only changes when you use the Stereo tool.** Moving an atom, rotating or flipping part of the molecule, adding a group next to a stereocentre, or pressing Clean leaves every centre and every E/Z as it was. To keep a centre as it was, a wedge may become a hash or move to another bond; the dashed preview shows positions only, so that change appears when you let go. A move that would switch a double bond between E and Z is refused.

A double bond with unknown E/Z is drawn with a wavy bond beside it. That only happens for a molecule that was loaded or pasted without E/Z on that bond. A double bond you make in the editor, or one that gains E/Z from your edit (a group added to a vinyl, a ring opened), is E or Z as drawn.

## When an edit is refused

If an edit would give a molecule RDKit rejects, nothing changes. The atom at fault flashes and a notice says why. When a small correction would make the edit valid, it appears as a button:

- A fourth bond on a neutral nitrogen: **Make it N⁺**.
- An oxygen on a pyridine nitrogen: **Make it N⁺ and O⁻** (the N-oxide).
- A change inside an aromatic ring: **Rearrange the ring's double bonds**.

Pressing a fix applies your edit and the correction together, as one undo step.

The editor does not judge whether a molecule is sensible, stable or synthesizable. It only checks that RDKit can read it.

## Diff

**Diff** compares the drawing with the molecule as it was loaded or last pasted, or with the empty canvas after Clear all:

- added atoms and bonds in blue
- changed ones in orange (element, charge, bond order, stereo)
- removed ones as dashed red outlines where they used to be

The footer counts each kind. Moving, rotating or flipping the molecule is not a change.

## Proposals

A script or an AI agent can suggest a change instead of making it. The canvas shows the result with the same colours as Diff, and a bar with **Accept** and **Reject**.

- **Accept** applies the change as one undo step.
- **Reject**, Escape, or starting any edit of your own discards it.

## Limits

- 2D only. A 3D molfile is read as its flat projection.
- Hydrogens in pasted or loaded structures are not drawn when RDKit can work them out, so a molfile with every H written out (as PubChem's are) looks like the same molecule pasted as SMILES. Deuterium stays, and so do hydrogens you draw yourself.
- Up to 999 atoms.
- Molecules with racemic or relative stereo markings, dative bonds or query features are not loaded. Nothing is dropped silently: the load is refused.
- Element buttons cover C, N, O, S, P, H, D (deuterium), F, Cl, Br, I, B, Si and Se. There are no buttons for metals or counter-ions such as Na, K, Li, Ca, Mg or Zn. To work with a salt, paste its SMILES or molfile (for example `CC(=O)[O-].[Na+]`) on the SMILES line or the canvas, or have the host load it. Molecules containing other elements load, display, edit and export as usual.
