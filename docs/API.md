# API reference

Everything a host page, script or agent can use. Anything not listed here is internal and may change.

## Setup

```js
import { Plesiosaur } from 'plesiosaur';   // registers <plesiosaur-editor>
Plesiosaur.useRDKit(RDKit);                // an initialized RDKit.js module
```

`useRDKit` returns `{ ok: true }`, or `{ ok: false, missing: [...] }` naming the RDKit.js functions it could not find. Plesiosaur never loads RDKit itself, so a page that already uses RDKit.js keeps a single copy.

Supported RDKit.js: `@rdkit/rdkit` 2025.3.4 and newer. The test suite runs against 2025.3.4 and 2026.9.1.

Supported browsers: desktop Safari 16, Chrome 105 and Edge 105, and newer. Firefox and phones are not tested.

## Attributes

| Attribute | Values | Default |
| --- | --- | --- |
| `toolbar` | `full`, `compact`, `none` | `full` |
| `readonly` | present or absent: view, pan and zoom only | absent |
| `show-done` | present or absent: adds Done and Cancel buttons | absent |
| `hide-smiles` | present or absent: starts with the SMILES line hidden | absent |

No attribute takes a structure. Molecules go in through `load()`, which keeps them out of HTML and URLs.

## Methods

| Method | Returns | Notes |
| --- | --- | --- |
| `load(input)` | `{ ok, error? }` | SMILES or molfile, detected automatically. Hydrogens RDKit can infer are not kept as atoms, so a molfile with every H written out reads like the same SMILES; deuterium and other isotopes stay. Resets the molecule, the undo history and the diff baseline. Refuses input RDKit rejects. |
| `getSmiles()` | string or `null` | Canonical isomeric SMILES from RDKit. |
| `getMolblock(opts?)` | string or `null` | V2000 molfile with the user's coordinates. `{ atomMaps: true }` writes each atom's ID number as its atom-map number. |
| `isValid()` | `{ valid, message?, atom? }` | |
| `getState()` | `{ atoms, bonds }` | Plain JSON with IDs, elements, charges, coordinates, bond orders and stereo marks. |
| `getDiff()` | see [Diff](#diff) | Changes since `load()` or the last import. |
| `dispatch(command)` | `{ ok, error?, fixes?, created? }` | Applies one [command](#commands). `created` lists the IDs of new atoms and bonds. |
| `undo()`, `redo()` | boolean | |
| `canUndo()`, `canRedo()` | boolean | |
| `clear()` | like `dispatch` | Empties the canvas as one undoable step. The empty canvas becomes the diff baseline. |
| `propose(commands, { label })` | `{ ok, error?, diff? }` | Previews commands without applying them. See [Proposals](#proposals). |
| `proposeStructure(molblock, { label })` | `{ ok, error?, diff? }` | Previews a whole molecule matched by atom-map number. |
| `accept()` | like `dispatch` | Applies the open proposal as one undo step. |
| `reject()` | boolean | Discards the open proposal. |
| `refreshTheme()` | | Re-reads the CSS properties and `drawOptions`, then redraws. |

A host that stores structures should re-canonicalize `getSmiles()` on its own server. The client value is a convenience, not a record.

## Property

| Property | Value |
| --- | --- |
| `drawOptions` | A function returning RDKit drawing options. See [Theming](#theming). |

## Events

All events bubble and cross the shadow boundary.

| Event | `detail` | When |
| --- | --- | --- |
| `plesiosaur-ready` | `{}` | RDKit is set and the editor can be used |
| `plesiosaur-done` | `{ smiles, molblock, diff }` | The user pressed Done |
| `plesiosaur-cancel` | `{}` | The user pressed Cancel |
| `plesiosaur-error` | `{ code, message }` | Setup failed or a `load()` was refused. Never contains the input. |
| `plesiosaur-proposal` | `{ outcome, label }` | A proposal closed. `outcome` is `accepted` or `rejected`. |

There is no per-edit change event. Call `getSmiles()` when you need the current structure.

## Commands

A command is a plain JSON object: `{ op, ...args }`. Atoms and bonds are named by ID: `a1`, `a2`, ... and `b1`, `b2`, ... An ID stays with its atom for the whole session and is never reused.

| `op` | Arguments | What it does |
| --- | --- | --- |
| `addAtom` | `element, x, y` | A free-standing atom |
| `attachAtom` | `to, element, order?, x?, y?` | A new atom bonded to `to`. Without `x` and `y` it goes in the emptiest direction where its bond crosses no other and it crowds no atom, or the least crowded one if none is clear. |
| `addBond` | `a, b, order?` | A bond between two existing atoms |
| `setElement` | `atom, element` | |
| `setCharge` | `atom, charge` | Integer from -15 to 15 |
| `setBondOrder` | `bond, order` | 1, 2 or 3 |
| `deleteAtoms` | `atoms[]` | Also removes their bonds |
| `deleteBonds` | `bonds[]` | The atoms stay |
| `placeTemplate` | `template, at` | A group or ring. `at` is `{ atom }`, `{ bond }` (rings only: fuse) or `{ x, y }`. At `{ x, y }` a ring is placed free; a group is placed only on a blank canvas, on a new carbon at that point (OH gives methanol), and is refused once anything is drawn. On `{ atom }` it goes where `attachAtom` would put an atom, with a group turned over if that avoids a crossing. `{ atom, angle }` aims it, in degrees. |
| `moveAtoms` | `atoms[], dx, dy` | |
| `rotateAtoms` | `atoms[], angle, cx?, cy?` | Degrees, counter-clockwise. An empty list means the whole molecule. |
| `flipAtoms` | `atoms[], axis` | `horizontal` or `vertical`. Wedges are swapped so the molecule is unchanged. |
| `cleanUp` | | RDKit lays the molecule out again, keeping its orientation |
| `import` | `input` | Replaces the molecule with a SMILES or molfile, read as `load()` reads it. Undoable. Becomes the diff baseline. |
| `setBondStereo` | `bond, stereo, centre?` | `wedge`, `hash`, `either` (wavy or unknown E/Z) or `none`. The narrow end goes on the stereocentre. |
| `invertCentre` | `atom` | Swaps wedge and hash at a stereocentre |
| `flipDoubleBond` | `bond` | E to Z or back |
| `batch` | `commands[]` | Several commands as one undo step. Only the end result is checked. |

`addAtom`, `attachAtom` and `setElement` also take an optional `isotope` (mass number). `element` is any element symbol RDKit knows, not only the ones with a toolbar button.

Template keys:

- Groups: `Me`, `Et`, `iPr`, `tBu`, `cPr`, `CF3`, `CN`, `Ph`, `OH`, `OMe`, `oxo`, `CHO`, `Ac`, `COOH`, `CO2Me`, `NH2`, `NHMe`, `NMe2`, `NHAc`, `CONH2`, `NO2`, `SH`, `SMe`, `SO2Me`, `SO2NH2`, `OPO3H2`
- Rings: `cyclopropane`, `cyclobutane`, `cyclopentane`, `cyclohexane`, `cycloheptane`, `cyclooctane`, `benzene`, `pyridine`, `pyrimidine`, `pyrazine`, `thiophene`, `furan`, `pyrazole`, `imidazole`, `thiazole`, `pyrrolidine`, `piperidine`, `piperazine`, `morpholine`

### Rules every command follows

1. **Checked by RDKit before it is applied.** If the result would be invalid, nothing changes.
2. **Same state, same result.** A command applied to the same state always gives the same molecule and the same new IDs, so a command log can be replayed.
3. **Stereo is only changed by `setBondStereo`, `invertCentre`, `flipDoubleBond` and `import`.** Any other command leaves every stereocentre and every E/Z as it was. One addition: when an edit first makes E/Z possible on a double bond (a group added to a vinyl, a ring opened), that bond takes the geometry as drawn. A bond loaded with unknown E/Z stays unknown, and a move or `cleanUp` never adds E/Z.
4. **Existing atoms do not move** unless the command is a move, rotate, flip, clean-up or E/Z flip.

### Refusals

```js
{ ok: false, error: { code, message, atom?, reason? }, fixes? }
```

| `code` | Meaning |
| --- | --- |
| `invalid` | RDKit rejects the result. `atom` names the atom at fault when RDKit does. `reason` is `valence` (too many bonds at an atom), `kekulize` (no valid pattern of ring double bonds) or `other`. `fixes` may hold corrections. |
| `bad-args`, `unknown-op`, `unknown-atom`, `unknown-bond` | The command is malformed |
| `not-stereo` | A stereo command aimed at something that has no stereo |
| `stereo-change` | A move that would switch a double bond between E and Z |
| `parse`, `too-large`, `unsupported` | `import` or `load()` could not use the input |

Each entry in `fixes` is `{ label, command }`. The command is a `batch` of your command plus a small correction, and RDKit has already accepted it. Dispatch it as is.

## Diff

```json
{
  "added":   { "atoms": ["a14"], "bonds": ["b16"] },
  "removed": { "atoms": ["a10"], "bonds": ["b9"] },
  "changed": [
    { "atom": "a9", "element": ["C", "N"] },
    { "bond": "b3", "order": [1, 2] },
    { "atom": "a4", "stereo": ["S", "R"] }
  ]
}
```

Each `changed` entry gives `[before, after]`. Atom entries can carry `element`, `charge`, `isotope`, `radicals` and `stereo` (R or S). Bond entries can carry `order` and `stereo` (E or Z). A `null` stereo value means none.

Atoms are compared by ID, so a symmetric molecule never highlights the wrong side. Coordinates are not compared.

The baseline is the molecule from the last `load()` or `import`. Any command that leaves the canvas empty (`clear()`, or deleting the last atoms) makes the empty canvas the baseline, so what is drawn next shows as added. Undo restores the previous baseline along with the molecule.

## Proposals

A proposal is a change shown for a person to accept or reject.

```js
editor.propose(
  [{ op: 'setElement', atom: 'a3', element: 'N' }],
  { label: 'Try an aza analogue' },
);
editor.addEventListener('plesiosaur-proposal', (e) => console.log(e.detail.outcome));
```

While a proposal is open the canvas shows the result with diff colours, and the user cannot edit. Accept applies the same commands as one undo step. Any edit, undo, load or new proposal rejects it.

A proposal is refused, with nothing shown, if a command is malformed, the result is invalid, or it changes nothing.

### Proposing a whole molecule

A tool that returns structures instead of commands can use atom-map numbers to say which atom is which:

```js
const mapped = editor.getMolblock({ atomMaps: true });   // atom a7 carries map number 7
// ... your tool edits the molecule and keeps the map numbers ...
editor.proposeStructure(product, { label: 'From the mutation tool' });
```

Map number `n` means atom `an`. Atoms with no map number are additions. IDs missing from the product are removals. The proposal is refused unless the preview is exactly the molecule RDKit reads from the product, stereo included.

## Driving the editor from an agent

Plesiosaur has no model or network code, so it works with any provider or a local model. The host runs the model and passes its output to the editor.

A typical loop:

1. Send the model `getState()` (or `getSmiles()`) and the list of commands above as its tools.
2. The model answers with commands that name atoms by ID.
3. Pass them to `propose()` so a person reviews the change, or to `dispatch()` to apply them directly.
4. If a command is refused, send the `error` and any `fixes` back to the model.

Commands are easier for a model to get right than SMILES: they are small, they name existing atoms, and RDKit checks the result. A model that is better at writing whole structures can use `proposeStructure`.

## Theming

Two separate channels.

**The editor's own interface** follows CSS custom properties, which pass into the shadow DOM:

| Property | Used for |
| --- | --- |
| `--plesiosaur-bg` | Canvas background |
| `--plesiosaur-fg` | Bonds, carbon labels, toolbar text |
| `--plesiosaur-muted` | Secondary text, inactive icons |
| `--plesiosaur-accent` | Selection, active tool, hover ring |
| `--plesiosaur-surface` | Toolbar and panel backgrounds |
| `--plesiosaur-border` | Borders |
| `--plesiosaur-diff-add` | Diff: added |
| `--plesiosaur-diff-change` | Diff: changed |
| `--plesiosaur-error` | Refused atoms, error text |
| `--plesiosaur-font` | Font |

Any CSS colour syntax works, `oklch()` included. The editor re-reads them when an attribute on `<html>` changes (a `data-theme` switch, for example), or when you call `refreshTheme()`.

**The molecule drawing** comes from RDKit, which does not read CSS. Set `drawOptions` to a function that returns RDKit drawing options:

```js
editor.drawOptions = () => ({
  atomColourPalette: { 7: [0.29, 0.48, 0.81], 8: [0.84, 0.36, 0.3] },
  bondLineWidth: 2,
});
```

It is called on every redraw. A page that already draws molecules with RDKit can pass the same options it uses elsewhere, so the editor matches. The host controls the look (palette, line width, font). The editor keeps control of size, scale, highlights and how stereo is drawn, and ignores those keys.

The built-in style is light. A dark look is set by the host through the properties and `drawOptions` above.

## Embedding notes

- **Sizing.** The editor fills its box and redraws when the box changes. It can be created inside a hidden modal and will lay itself out when shown.
- **Keyboard.** Keys are handled on the element only. A key the editor uses (Escape closing its panel, Delete) does not reach the page. A key it does not use passes through.
- **Reuse.** One element can be reused for many molecules. `load()` resets everything.
- **Saving.** On your Save button or `plesiosaur-done`, check `isValid()`, then send `getSmiles()` (and `getMolblock()` if you want to keep the layout) in a request body.
