# Architecture

For anyone reading or changing the code. To use the editor, see [GUIDE.md](GUIDE.md) and [API.md](API.md).

## Layers

```
Host page
   |  load, dispatch, getters, events
   v
<plesiosaur-editor>      src/element.js     the only host-facing code
   |
   v
Core                   src/core.js        dispatch, undo/redo, load, proposals
   |
   +--> Commands       src/commands/      one file per command
   +--> Model          src/model/         atoms and bonds with stable IDs
   +--> RDKit bridge   src/rdkit/         the only code that calls RDKit.js
   |
Tools and UI           src/tools/, src/ui/     turn clicks and drags into commands
Renderer               src/render/             RDKit's SVG plus an overlay for interaction
Geometry               src/geometry/           where new atoms go, snapping, ring shapes
```

## One edit, end to end

1. A tool (or a script) builds a command, for example `{ op: 'setElement', atom: 'a3', element: 'N' }`.
2. `dispatch` applies it to a copy of the model.
3. The stereo guard compares every stereocentre and double bond with what it was, and repairs or refuses an accidental change.
4. The bridge rebuilds the molecule in RDKit. If RDKit rejects it, the command is refused and the fix search looks for small corrections RDKit accepts.
5. Otherwise the copy becomes the model, the before and after records go on the undo stack, and the renderer redraws.

## Rules the code keeps

- **RDKit is the only chemistry reader.** Plesiosaur writes a molfile from its model and lets RDKit read it; it never parses SMILES or molfile text. The one exception, `src/rdkit/wedges.js`, copies wedge codes and atom-map numbers from a molfile RDKit has just written.
- **Every change goes through `dispatch`**, or through `load()`, which resets everything. Tools and UI never touch the model.
- **The model is chemistry-naive.** It stores what was drawn: elements, charges, Kekulé bond orders, coordinates and wedge marks. Implicit hydrogens, aromaticity and stereo perception are RDKit's. H atoms reach the model only when RDKit keeps them on input (isotopes, some stereo) or the user draws them.
- **IDs are stable.** `a1`, `b1` and so on come from a counter that never rewinds; undoing a delete restores the original ID.
- **Every RDKit object is freed** in a `finally` block, since WASM memory would otherwise leak.
- **No network, storage, `console` output or runtime dependencies.** Lint rules and `test/privacy.test.js` enforce the first three. RDKit.js is a peer dependency.

## The model

```js
{
  atoms: Map<id, { id, element, charge, isotope, radicals, x, y }>,
  bonds: Map<id, { id, a, b, order: 1 | 2 | 3, stereo: 'none' | 'wedge' | 'hash' | 'either' }>,
  nextAtom, nextBond   // ID counters
}
```

For a wedge or hash bond, `a` is the narrow end (the stereocentre). `either` is a wavy single bond, or a double bond whose E/Z is unknown.

## Rendering

RDKit draws the molecule as SVG at a fixed scale. `src/render/mapping.js` works out where RDKit placed each atom, and `src/ui/view.js` draws hover rings, previews and selection on a transparent layer above it. Hit testing uses model coordinates, so it does not depend on the drawing.

## Tests

`npm test` runs Vitest in Node against the oldest supported and the newest RDKit.js. Nothing is mocked.

| File | Covers |
| --- | --- |
| `test/commands.test.js` | Every command: apply, undo, redo, repeatable IDs |
| `test/bridge.test.js` | Round trips through RDKit for the whole fixture set; freed objects |
| `test/stereo.test.js`, `test/tricky.test.js` | Stereo safety, cages, salts, and seeded random editing sessions |
| `test/validation.test.js` | Refusals and fixes |
| `test/proposals.test.js` | Proposals and structure proposals |
| `test/render.test.js`, `test/geometry.test.js`, `test/tools.test.js`, `test/templates.test.js`, `test/toolbar.test.js` | Drawing, placement, tools and toolbar |
| `test/privacy.test.js` | No network, no storage, no input in errors |

Fixtures in `test/fixtures/` are public molecules only.
