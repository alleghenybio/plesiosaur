<p align="center"><img src="docs/logo.png" alt="Plesiosaur" width="240"></p>

A 2D molecule editor for the web, built on [RDKit.js](https://www.rdkit.org/docs/JSMinimalLib.html). It is made for editing a molecule you already have or for drawing one from scratch, and it can be driven by a script or an AI agent through the same commands the toolbar uses.

> **Status: 1.0.0, the first stable release.** Tested in desktop Safari and Chrome. It is not on npm yet.
> Found a bug? [Report it here](https://github.com/alleghenybio/plesiosaur/issues/new?template=bug_report.yml).

![The editor with imatinib loaded and a suggested change waiting for Accept or Reject](docs/screenshot.png)

## What it does

- **Draws and edits small molecules.** Atoms, bonds, chains, rings, common functional groups, charges, wedge and hash bonds, E/Z.
- **Lets RDKit decide the chemistry.** Valence, aromaticity, stereo and canonical SMILES all come from RDKit.js. Plesiosaur has no chemistry rules of its own. "Valid" means RDKit's sanitization accepts the molecule.
- **Refuses edits that break the molecule.** An edit RDKit would reject is not applied. Where a small correction makes it valid (a charge, a bond order), the editor offers it as a one-click fix.
- **Keeps stereo safe.** Moving, rotating, flipping or adding to a molecule never changes a stereocentre or a double bond's E/Z. Only the Stereo tool does.
- **Shows what changed.** Atoms keep the same ID for the whole session, so the editor can highlight exactly what differs from the molecule you loaded.
- **Works with any agent or script.** Every edit is a small JSON command. An agent can apply commands directly, or propose a change that a person accepts or rejects. Plesiosaur contains no model, vendor or network code.
- **Fits into any page.** `<plesiosaur-editor>` is a standard web component with no framework and no runtime dependencies. It uses the RDKit.js instance your page already loads.

## Try the demo

Open [alleghenybio.github.io/plesiosaur](https://alleghenybio.github.io/plesiosaur/) in desktop Safari or Chrome. Everything runs in your browser.

## Use it in a page

```html
<plesiosaur-editor></plesiosaur-editor>

<script type="module">
  import { Plesiosaur } from './plesiosaur.js';   // registers <plesiosaur-editor>

  const RDKit = await window.initRDKitModule();    // your own copy of RDKit.js
  Plesiosaur.useRDKit(RDKit);

  const editor = document.querySelector('plesiosaur-editor');
  editor.load('CC(=O)Oc1ccccc1C(=O)O');            // SMILES or molfile

  // later
  editor.getSmiles();     // canonical SMILES
  editor.getMolblock();   // molfile, in the orientation the user left it
  editor.getDiff();       // what changed since load()
</script>
```

`npm run build` writes `dist/plesiosaur.js`, a single ES module. RDKit.js is not bundled.

## Edit from code

Commands name atoms and bonds by ID (`a1`, `b1`, ...). `getState()` lists them.

```js
editor.dispatch({ op: 'setElement', atom: 'a3', element: 'N' });
editor.dispatch({ op: 'placeTemplate', template: 'CF3', at: { atom: 'a6' } });
```

A command that would make the molecule invalid is refused, with fixes RDKit has already checked:

```js
// { ok: false,
//   error: { code: 'invalid', atom: 'a2', message: '...' },
//   fixes: [{ label: 'Make it N⁺', command: { op: 'batch', commands: [...] } }] }
```

To let a person decide, propose the change instead. Nothing is applied until they press Accept:

```js
editor.propose([{ op: 'setElement', atom: 'a3', element: 'N' }], { label: 'Try an aza analogue' });
```

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/GUIDE.md](docs/GUIDE.md) | Using the editor: tools, keys, stereo, diff, what gets refused and why |
| [docs/API.md](docs/API.md) | Attributes, methods, events, every command, theming, driving it from an agent |
## Privacy

Plesiosaur is meant for structures that must not leave the user's machine.

- **No network.** The package never calls `fetch`, `XMLHttpRequest`, `WebSocket` or anything like them.
- **No storage.** Nothing is written to `localStorage`, `sessionStorage`, IndexedDB or cookies. The molecule lives in memory and is gone when the editor closes.
- **No structures in logs or errors.** Errors carry a code and a generic message, never the input.
- **No spell check.** Text fields turn it off, since a browser's enhanced spell check can send what is typed to a server.

Lint rules and tests enforce all four.

## Scope and support

**Browsers.** It has been tested locally using Safari and Chrome.

**Bugs.** Report them with the [bug form](https://github.com/alleghenybio/plesiosaur/issues/new?template=bug_report.yml). Issues are for bug reports only. Reports are public, so show the problem with a public or made-up molecule, never a confidential structure.

**Contributions.** Plesiosaur is open source but does not currently take pull requests. You are welcome to fork it and change it under the license.

## Development

Requires Node 22 or newer. To run the demo on your own machine:

```sh
npm install
node examples/serve.mjs   # then open http://localhost:5174/
```

Tests and checks:

```sh
npm test            # Vitest against two real RDKit.js builds
npm run lint
npm run typecheck   # JSDoc types checked by tsc
npm run build       # dist/plesiosaur.js
npm run check       # all of the above
```

The source is plain JavaScript with JSDoc types. Only `src/rdkit/` calls RDKit.js, and every change to the molecule goes through one `dispatch` function in `src/core.js`.

## License

Copyright 2026 [Allegheny Biosciences, LLC](https://alleghenybiosciences.ai). Licensed under [Apache-2.0](LICENSE).
