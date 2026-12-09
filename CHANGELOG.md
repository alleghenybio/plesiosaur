# Changelog

Notable changes to Plesiosaur, newest first. Versions follow [semantic versioning](https://semver.org/).

## 1.0.0-rc.1 (unreleased)

The first release candidate.

- `<plesiosaur-editor>`: a web component for drawing and editing small molecules in 2D. It uses the RDKit.js instance the page supplies (2025.3.4 or newer).
- Tools: atoms, bonds, chains, rings and common functional groups; charges; wedge, hash and wavy bonds, inverting a stereocentre and flipping E/Z; select, move, rotate and flip; eraser, Clear all and Clean; undo and redo.
- Edits RDKit would reject are refused, with one-click fixes that RDKit has already checked.
- Atoms and bonds keep stable IDs for the whole session. Diff highlights what changed since the molecule was loaded.
- Every edit is a JSON command, the same for the toolbar, a script or an agent. Proposals preview a change until a person accepts or rejects it, including a whole molecule from a mapped molfile.
- SMILES and molfile in and out, a live SMILES line, copy and paste.
- No network calls, no browser storage and no runtime dependencies.
