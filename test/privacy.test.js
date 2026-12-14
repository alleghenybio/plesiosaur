// Hard constraints 2, 3 and 10: no network, no storage, no structure in errors or the console.

import { describe, it, expect, vi, afterEach } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDS, makeEditor } from './helpers.js';

const FORBIDDEN = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB'];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(BUILDS)('privacy on %s', (pkg) => {
  it('a full editing session touches no network or storage API and logs nothing', async () => {
    const trap = () => {
      throw new Error('network or storage used');
    };
    for (const name of FORBIDDEN) vi.stubGlobal(name, new Proxy(trap, { get: trap, construct: trap, apply: trap }));
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, /** @type {'log'} */ (m)));
    const { editor } = await makeEditor(pkg);
    editor.load('CC(=O)Oc1ccccc1C(=O)O');
    editor.dispatch({ op: 'placeTemplate', template: 'CF3', at: { atom: 'a6' } });
    editor.dispatch({ op: 'attachAtom', to: 'a2', element: 'C' }); // refused, with fixes
    editor.dispatch({ op: 'import', input: 'not a molecule' });
    editor.undo();
    editor.getSmiles();
    editor.getMolblock();
    editor.getDiff();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('malformed input never appears in results, errors or the console', async () => {
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, /** @type {'log'} */ (m)));
    const { editor } = await makeEditor(pkg);
    const secret = 'CC(C)(C)SECRETSTRUCTURE';
    const outputs = [editor.load(secret), editor.dispatch({ op: 'import', input: secret }), editor.isValid()];
    for (const out of outputs) expect(JSON.stringify(out)).not.toContain('SECRET');
    for (const spy of spies) for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain('SECRET');
  });
});

describe('source', () => {
  /** @param {string} dir @returns {string[]} */
  const files = (dir) =>
    readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith('.js') ? [join(dir, f)] : []));

  it('names no network or storage API and never logs', () => {
    const src = new URL('../src', import.meta.url).pathname;
    for (const file of files(src)) {
      const text = readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const name of [...FORBIDDEN, 'sendBeacon', 'document.cookie', 'console.']) {
        expect(text.includes(name), `${file} mentions ${name}`).toBe(false);
      }
    }
  });

  // A browser's enhanced spell check can send what is typed in a field to a server.
  it('turns spell check off in every text field', () => {
    const src = new URL('../src', import.meta.url).pathname;
    let fields = 0;
    for (const file of files(src)) {
      for (const tag of readFileSync(file, 'utf8').match(/<(input|textarea)\b[^>]*>/g) ?? []) {
        fields++;
        expect(tag, file).toContain('spellcheck="false"');
      }
    }
    expect(fields).toBeGreaterThan(1);
  });
});
