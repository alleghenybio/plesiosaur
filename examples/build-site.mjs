// Assembles the public demo in site/ for GitHub Pages: the demo page, its logo, the built editor, and a
// copy of RDKit.js with its license (the page redistributes it, the package does not). Run after npm run build.
import { access, copyFile, mkdir, rm } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const out = new URL('site/', root);
const files = [
  ['examples/demo/index.html', 'index.html'],
  ['docs/logo.png', 'logo.png'],
  ['dist/plesiosaur.js', 'plesiosaur.js'],
  ['node_modules/@rdkit/rdkit/dist/RDKit_minimal.js', 'rdkit/RDKit_minimal.js'],
  ['node_modules/@rdkit/rdkit/dist/RDKit_minimal.wasm', 'rdkit/RDKit_minimal.wasm'],
  ['node_modules/@rdkit/rdkit/LICENSE', 'rdkit/LICENSE.txt'],
];

try {
  await access(new URL('dist/plesiosaur.js', root));
} catch {
  console.error('dist/plesiosaur.js is missing: run npm run build first.');
  process.exit(1);
}
await rm(out, { recursive: true, force: true });
await mkdir(new URL('rdkit/', out), { recursive: true });
for (const [from, to] of files) await copyFile(new URL(from, root), new URL(to, out));
console.log(`Demo site written to site/ (${files.length} files).`);
