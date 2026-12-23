# API reference

Everything a host page, script or agent can use. Nothing listed here will change in a way that breaks your code before 2.0. Anything else is internal.

## Setup

```js
import { Plesiosaur } from 'plesiosaur';   // registers <plesiosaur-editor>
Plesiosaur.useRDKit(RDKit);                // an initialized RDKit.js module
```

`useRDKit` returns `{ ok: true }`, or `{ ok: false, missing: [...] }` naming the RDKit.js functions it could not find. Plesiosaur never loads RDKit itself.

- **RDKit.js:** `@rdkit/rdkit` 2025.3.4 or newer. Tests run on 2025.3.4 and 2026.9.1.
- **Browsers:** desktop Safari 16, Chrome 105, Edge 105 or newer. Firefox and phones are not tested.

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
| `load(input)` | `{ ok, error? }` | SMILES or molfile, detected automatically. Resets the molecule, undo history and diff baseline. Refused if RDKit rejects the input. Hydrogens RDKit can infer are dropped; isotopes stay. |
| `getSmiles()` | string or `null` | Canonical isomeric SMILES |
| `getMolblock(opts?)` | string or `null` | V2000 molfile with the user's coordinates. `{ atomMaps: true }` writes each atom's ID number as its atom-map number. |
| `isValid()` | `{ valid, message?, atom? }` | |
| `getState()` | `{ atoms, bonds }` | Plain JSON: IDs, elements, charges, coordinates, bond orders, stereo marks |
| `getDiff()` | see [Diff](#diff) | |
| `dispatch(command)` | `{ ok, error?, fixes?, created? }` | Applies one [command](#commands). `created` lists new atom and bond IDs. |
| `undo()`, `redo()` | boolean | |
| `canUndo()`, `canRedo()` | boolean | |
| `clear()` | like `dispatch` | Empties the canvas as one undo step |
| `propose(commands, { label })` | `{ ok, error?, diff? }` | See [Proposals](#proposals) |
| `proposeStructure(molblock, { label })` | `{ ok, error?, diff? }` | See [Proposing a whole molecule](#proposing-a-whole-molecule) |
| `accept()` | like `dispatch` | Applies the open proposal as one undo step |
| `reject()` | boolean | Discards the open proposal |
| `refreshTheme()` | | Re-reads the CSS properties and `drawOptions`, then redraws |

## Property

| Property | Value |
| --- | --- |
| `drawOptions` | A function returning RDKit drawing options. See [Theming](#theming). |

## Events

All events bubble and cross the shadow boundary. There is no per-edit change event: call `getSmiles()` when you need the current structure.

| Event | `detail` | When |
| --- | --- | --- |
| `plesiosaur-ready` | `{}` | RDKit is set and the editor can be used |
| `plesiosaur-done` | `{ smiles, molblock, diff }` | The user pressed Done |
| `plesiosaur-cancel` | `{}` | The user pressed Cancel |
| `plesiosaur-error` | `{ code, message }` | Setup failed or a `load()` was refused. Never contains the input. |
| `plesiosaur-proposal` | `{ outcome, label }` | A proposal closed; `outcome` is `accepted` or `rejected` |

## Commands

A command is a plain JSON object, `{ op, ...args }`. Atoms and bonds are named by ID (`a1`, `a2`, ... and `b1`, `b2`, ...). An ID stays with its atom for the whole session and is never reused.

| `op` | Arguments | What it does |
| --- | --- | --- |
| `addAtom` | `element, x, y` | A free-standing atom |
| `attachAtom` | `to, element, order?, x?, y?` | A new atom bonded to `to`. Without `x` and `y` it goes in the emptiest direction that crosses no bond and crowds no atom. |
| `addBond` | `a, b, order?` | A bond between two existing atoms |
| `setElement` | `atom, element` | |
| `setCharge` | `atom, charge` | Integer from -15 to 15 |
| `setBondOrder` | `bond, order` | 1, 2 or 3 |
| `deleteAtoms` | `atoms[]` | Also removes their bonds |
| `deleteBonds` | `bonds[]` | The atoms stay |
| `placeTemplate` | `template, at` | A group or ring. `at` is `{ atom }`, `{ atom, angle }` (aimed, in degrees), `{ bond }` (rings only: fuse) or `{ x, y }`. At `{ x, y }` a ring goes anywhere; a group only on a blank canvas, on a new carbon. |
| `moveAtoms` | `atoms[], dx, dy` | |
| `rotateAtoms` | `atoms[], angle, cx?, cy?` | Degrees, counter-clockwise. An empty list means the whole molecule. |
| `flipAtoms` | `atoms[], axis` | `horizontal` or `vertical`. Wedges are swapped so the molecule is unchanged. |
| `cleanUp` | | RDKit lays the molecule out again, keeping its orientation |
| `import` | `input` | Replaces the molecule, read as `load()` reads it. Undoable. Becomes the diff baseline. |
| `setBondStereo` | `bond, stereo, centre?` | `wedge`, `hash`, `either` (wavy, or unknown E/Z) or `none`. The narrow end goes on the stereocentre. |
| `invertCentre` | `atom` | Swaps wedge and hash at a stereocentre |
| `flipDoubleBond` | `bond` | E to Z or back |
| `batch` | `commands[]` | Several commands as one undo step. Only the end result is checked. |

`addAtom`, `attachAtom` and `setElement` also take an optional `isotope` (mass number). `element` can be any element RDKit knows.

Template keys:

- Groups: `Me`, `Et`, `iPr`, `tBu`, `cPr`, `CF3`, `CN`, `Ph`, `OH`, `OMe`, `oxo`, `CHO`, `Ac`, `COOH`, `CO2Me`, `NH2`, `NHMe`, `NMe2`, `NHAc`, `CONH2`, `NO2`, `SH`, `SMe`, `SO2Me`, `SO2NH2`, `OPO3H2`
- Rings: `cyclopropane`, `cyclobutane`, `cyclopentane`, `cyclohexane`, `cycloheptane`, `cyclooctane`, `benzene`, `pyridine`, `pyrimidine`, `pyrazine`, `thiophene`, `furan`, `pyrazole`, `imidazole`, `thiazole`, `pyrrolidine`, `piperidine`, `piperazine`, `morpholine`

### Rules every command follows

1. **RDKit checks the result first.** If it would be invalid, nothing changes.
2. **Same state, same result.** The same command on the same state gives the same molecule and the same new IDs, so a command log can be replayed.
3. **Only `setBondStereo`, `invertCentre`, `flipDoubleBond` and `import` change stereo.** One exception: a double bond that first becomes able to have E/Z (a group added to a vinyl, a ring opened) takes the geometry as drawn. Unknown E/Z stays unknown.
4. **Existing atoms stay put** unless the command is a move, rotate, flip, clean-up or E/Z flip.

### Refusals

```js
{ ok: false, error: { code, message, atom?, reason? }, fixes? }
```

| `code` | Meaning |
| --- | --- |
| `invalid` | RDKit rejects the result. `atom` names the atom at fault when RDKit does. `reason` is `valence`, `kekulize` (no valid pattern of ring double bonds) or `other`. |
| `bad-args`, `unknown-op`, `unknown-atom`, `unknown-bond` | The command is malformed |
| `not-stereo` | A stereo command aimed at something with no stereo |
| `stereo-change` | A move that would switch a double bond between E and Z |
| `parse`, `too-large`, `unsupported` | `import` or `load()` could not use the input |

Each fix is `{ label, command }`: a `batch` of your command plus a small correction, already accepted by RDKit. Dispatch it as is.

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

Each `changed` entry gives `[before, after]`. Atoms can carry `element`, `charge`, `isotope`, `radicals` and `stereo` (R or S); bonds `order` and `stereo` (E or Z). `null` stereo means none. Atoms are compared by ID, so a symmetric molecule never highlights the wrong side. Coordinates are not compared.

The baseline is the molecule from the last `load()` or `import`. A command that leaves the canvas empty (`clear()`, or deleting the last atoms) makes the empty canvas the baseline. Undo restores the previous baseline with the molecule.

## Proposals

A proposal shows a change for a person to accept or reject.

```js
editor.propose(
  [{ op: 'setElement', atom: 'a3', element: 'N' }],
  { label: 'Try an aza analogue' },
);
editor.addEventListener('plesiosaur-proposal', (e) => console.log(e.detail.outcome));
```

While it is open the canvas shows the result in diff colours and the user cannot edit. Any edit, undo, load or new proposal rejects it. A proposal that is malformed, invalid or changes nothing is refused, with nothing shown.

### Proposing a whole molecule

A tool that returns structures instead of commands uses atom-map numbers to say which atom is which:

```js
const mapped = editor.getMolblock({ atomMaps: true });   // atom a7 carries map number 7
// ... your tool edits the molecule and keeps the map numbers ...
editor.proposeStructure(product, { label: 'From the mutation tool' });
```

Map number `n` means atom `an`. Unmapped atoms are additions; IDs missing from the product are removals. The proposal is refused unless the preview is exactly the molecule RDKit reads from the product, stereo included.

## Driving the editor from an agent

The host runs the model and passes its output to the editor:

1. Send the model `getState()` (or `getSmiles()`) and the commands above as its tools.
2. The model answers with commands that name atoms by ID.
3. Pass them to `propose()` for a person to review, or to `dispatch()` to apply them directly.
4. If a command is refused, send the `error` and any `fixes` back to the model.

Commands are easier for a model to get right than SMILES. A model that is better at writing whole structures can use `proposeStructure`.

## Theming

**The editor's interface** follows CSS custom properties, which pass into the shadow DOM:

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

Any CSS colour syntax works, `oklch()` included. They are re-read when an attribute on `<html>` changes (a `data-theme` switch, for example) or when you call `refreshTheme()`.

**The molecule drawing** comes from RDKit, which does not read CSS. Set `drawOptions` to a function that returns RDKit drawing options; it is called on every redraw:

```js
editor.drawOptions = () => ({
  atomColourPalette: { 7: [0.29, 0.48, 0.81], 8: [0.84, 0.36, 0.3] },
  bondLineWidth: 2,
});
```

A page that already draws molecules with RDKit can pass the same options, so the editor matches. The host sets the look (palette, line width, font); the editor ignores keys for size, scale, highlights and stereo drawing.

The built-in style is light. For a dark look, set the properties and `drawOptions` above.

## Embedding notes

- **Sizing.** The editor fills its box and redraws when the box changes, including when a hidden modal is shown.
- **Keyboard.** Keys are handled on the element only. A key the editor uses (Escape closing its panel, Delete) does not reach the page; others pass through.
- **Reuse.** One element can serve many molecules. `load()` resets everything.
- **Saving.** On your Save button or `plesiosaur-done`, check `isValid()`, then send `getSmiles()` (and `getMolblock()` to keep the layout) in a request body. Re-canonicalize on your server: the client SMILES is a convenience, not the record.
