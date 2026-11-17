// The editor without the DOM: model, dispatch, undo/redo, load and outputs. The custom element wraps
// this; tests drive it directly. Every change to the model goes through `dispatch` or `load`.

import { createModel, cloneModel, atomList } from './model/model.js';
import { toState, modelFromState } from './model/state.js';
import { diff } from './model/diff.js';
import { COMMANDS } from './commands/registry.js';
import { CommandError } from './commands/errors.js';
import { computeChange, isEmpty, applySide } from './commands/change.js';
import { createHistory } from './commands/history.js';
import { findFixes } from './commands/fixes.js';
import { addMolData, readExact } from './commands/importMolecule.js';
import { structureCommands } from './commands/structure.js';
import { keepStereo, changesStereoOnPurpose, addStereoChanges } from './commands/stereoGuard.js';

/**
 * @typedef {import('./model/model.js').Model} Model
 * @typedef {{ code: string, message: string, atom?: string | null, reason?: string }} EditorError
 * @typedef {{ ok: boolean, error?: EditorError, fixes?: import('./commands/fixes.js').Fix[], created?: { atoms: string[], bonds: string[] } }} DispatchResult
 */

const LOAD_MESSAGES = {
  parse: 'RDKit could not read the input.',
  'too-large': 'The structure is too large for the editor.',
  unsupported: 'The structure uses features the editor does not support yet.',
  'bad-coords': 'RDKit could not lay out the structure.',
  'bad-args': 'load() takes a string.',
};

/** @param {ReturnType<typeof import('./rdkit/bridge.js').createBridge>} bridge */
export function createCore(bridge) {
  let model = createModel();
  let parent = toState(model);
  const history = createHistory();
  const ctx = { bridge, run };
  /**
   * The open proposal: commands previewed on a copy, not applied. Any change
   * to the model drops it, so what Accept applies is always what was shown.
   * @type {{ label: string, commands: object[], model: Model } | null}
   */
  let proposal = null;

  /** Apply one command to `target` in place. Throws CommandError for malformed commands. */
  function run(/** @type {Model} */ target, /** @type {any} */ cmd) {
    if (!cmd || typeof cmd !== 'object' || typeof cmd.op !== 'string') {
      throw new CommandError('bad-args', 'A command is an object with an op');
    }
    if (!Object.hasOwn(COMMANDS, cmd.op)) throw new CommandError('unknown-op', 'Unknown op');
    COMMANDS[cmd.op].apply(target, cmd, ctx);
  }

  /**
   * Apply a command to a copy of `base` and check the result with RDKit. Changes nothing.
   * @param {object} cmd
   * @param {Model} base
   * @param {boolean} [details] also return implicit H counts (for the fix search)
   */
  function attempt(cmd, base, details = false) {
    const work = cloneModel(base);
    try {
      run(work, cmd);
      if (!changesStereoOnPurpose(cmd)) keepStereo(base, work, bridge); // only a stereo command may change stereo
    } catch (e) {
      if (e instanceof CommandError) return { ok: false, error: { code: e.code, message: e.message }, model: work };
      throw e;
    }
    return { ok: true, model: work, check: bridge.check(work, { details }) };
  }

  return {
    /**
     * Apply a command if RDKit accepts the result; otherwise refuse it with fixes.
     * @param {object} cmd
     * @returns {DispatchResult}
     */
    dispatch(cmd) {
      proposal = null;
      const result = attempt(cmd, model);
      if (!result.ok) return { ok: false, error: result.error };
      const work = /** @type {Model} */ (result.model);
      const change = computeChange(model, work);
      if (isEmpty(change)) return { ok: true, created: { atoms: [], bonds: [] } };
      const check = /** @type {import('./rdkit/bridge.js').CheckResult} */ (result.check);
      if (!check.ok) {
        const fixes = findFixes(cmd, model, work, check.error, { bridge, attempt: (c) => attempt(c, model, true) });
        return { ok: false, error: check.error, fixes };
      }
      model = work;
      // An import replaces the whole molecule, so Diff starts over from it; undo restores the old
      // baseline. Atom IDs don't carry across an import, so a diff across it means nothing. An edit
      // that empties the canvas (Clear) is a fresh start too: ghosts of the old molecule only clutter it.
      const startsOver = /** @type {any} */ (cmd).op === 'import' || model.atoms.size === 0;
      const baseline = startsOver ? { before: parent, after: toState(model) } : undefined;
      if (baseline) parent = baseline.after;
      history.push({ command: JSON.parse(JSON.stringify(cmd)), change, baseline });
      const created = { atoms: /** @type {string[]} */ ([]), bonds: /** @type {string[]} */ ([]) };
      for (const [id, [before]] of change.atoms) if (!before) created.atoms.push(id);
      for (const [id, [before]] of change.bonds) if (!before) created.bonds.push(id);
      return { ok: true, created };
    },

    undo() {
      proposal = null;
      const entry = history.takeUndo();
      if (entry) applySide(model, entry.change, 0);
      if (entry?.baseline) parent = entry.baseline.before;
      return Boolean(entry);
    },

    redo() {
      proposal = null;
      const entry = history.takeRedo();
      if (entry) applySide(model, entry.change, 1);
      if (entry?.baseline) parent = entry.baseline.after;
      return Boolean(entry);
    },

    canUndo: () => history.canUndo(),
    canRedo: () => history.canRedo(),

    /**
     * Host load: resets the model, IDs, history and diff parent. Not undoable. Refuses input
     * RDKit rejects, with a message that never repeats the input.
     * @param {unknown} input
     * @returns {{ ok: boolean, error?: EditorError, warnings?: string[] }}
     */
    load(input) {
      if (typeof input !== 'string') return { ok: false, error: { code: 'bad-args', message: LOAD_MESSAGES['bad-args'] } };
      const read = readExact(bridge, input);
      if (!read.ok) {
        const code = /** @type {keyof typeof LOAD_MESSAGES} */ (read.code in LOAD_MESSAGES ? read.code : 'parse');
        return { ok: false, error: { code, message: LOAD_MESSAGES[code] } };
      }
      const next = createModel();
      addMolData(next, read.data);
      model = next;
      parent = toState(model);
      history.clear();
      proposal = null;
      return read.data.wedgesDropped ? { ok: true, warnings: ['wedges-dropped'] } : { ok: true };
    },

    /** Empty the canvas as one undoable step. Diff starts over from the empty canvas. */
    clear() {
      return this.dispatch({ op: 'deleteAtoms', atoms: atomList(model).map((a) => a.id) });
    },

    /** Canonical isomeric SMILES, or null if RDKit rejects the model. */
    getSmiles() {
      const check = bridge.check(model);
      return check.ok ? check.smiles : null;
    },

    /**
     * V2000 molfile text of the drawing, or null if RDKit rejects the model. `atomMaps` writes each
     * atom's ID number as its atom-map number.
     * @param {{ atomMaps?: boolean }} [opts]
     */
    getMolblock: (opts = {}) => bridge.molblock(model, { atomMaps: opts?.atomMaps === true }),

    isValid() {
      const check = bridge.check(model);
      return check.ok ? { valid: true } : { valid: false, message: check.error.message, atom: check.error.atom };
    },

    /**
     * Preview commands as one change without applying them. Refused, with nothing opened, if a
     * command is malformed, RDKit rejects the result (no fixes: the proposer should send valid
     * commands), or it changes nothing. Replaces any open proposal.
     * @param {unknown} commands
     * @param {{ label?: unknown }} [opts]
     * @returns {{ ok: boolean, error?: EditorError, diff?: import('./model/diff.js').Diff }}
     */
    propose(commands, opts = {}) {
      if (!Array.isArray(commands) || commands.length === 0) {
        return { ok: false, error: { code: 'bad-args', message: 'propose() takes a non-empty array of commands' } };
      }
      const result = attempt({ op: 'batch', commands }, model);
      if (!result.ok) return { ok: false, error: result.error };
      const check = /** @type {import('./rdkit/bridge.js').CheckResult} */ (result.check);
      if (!check.ok) return { ok: false, error: check.error };
      const work = /** @type {Model} */ (result.model);
      if (isEmpty(computeChange(model, work))) return { ok: false, error: { code: 'no-change', message: 'The proposal changes nothing' } };
      proposal = { label: typeof opts?.label === 'string' ? opts.label : '', commands: JSON.parse(JSON.stringify(commands)), model: work };
      return { ok: true, diff: addStereoChanges(diff(toState(model), work), model, work, bridge) };
    },

    /**
     * Propose a whole molecule from a host, matched to the current one by atom-map number: map n is
     * atom `an`, unmapped atoms are additions, missing IDs are removals. The commands
     * are derived here, then shown like any proposal. Refused unless the preview is exactly the
     * molecule RDKit reads from the input, stereo included: surviving wedges are kept where they
     * still give the right molecule, and the host's stereo is copied only where needed.
     * @param {unknown} input a molfile (or SMILES) with atom-map numbers
     * @param {{ label?: unknown }} [opts]
     * @returns {{ ok: boolean, error?: EditorError, diff?: import('./model/diff.js').Diff }}
     */
    proposeStructure(input, opts = {}) {
      if (typeof input !== 'string' || input.trim() === '') {
        return { ok: false, error: { code: 'bad-args', message: 'proposeStructure() takes molfile text' } };
      }
      const read = bridge.readMapped(input);
      if (!read.ok) {
        if (read.code === 'bad-map') return { ok: false, error: { code: 'bad-map', message: 'RDKit could not give the atom-map numbers.' } };
        const code = /** @type {keyof typeof LOAD_MESSAGES} */ (read.code in LOAD_MESSAGES ? read.code : 'parse');
        return { ok: false, error: { code, message: LOAD_MESSAGES[code] } };
      }
      const product = createModel();
      addMolData(product, read.data);
      const expected = bridge.check(product);
      if (!expected.ok) return { ok: false, error: { code: 'unsupported', message: LOAD_MESSAGES.unsupported } };
      /** @type {object[][]} */
      const tries = [];
      for (const level of /** @type {const} */ ([0, 1, 2])) {
        const derived = structureCommands(model, read.data, read.maps, level);
        if (!derived.ok) return { ok: false, error: { code: derived.code, message: derived.message } };
        tries.push(derived.commands);
      }
      const current = bridge.check(model);
      if (current.ok && current.smiles === expected.smiles && tries[0].length === 0) {
        return { ok: false, error: { code: 'no-change', message: 'The proposal changes nothing' } };
      }
      const matches = (/** @type {object[]} */ commands) => {
        if (commands.length === 0) return null;
        const result = attempt({ op: 'batch', commands }, model);
        return result.ok && result.check?.ok && result.check.smiles === expected.smiles ? result : null;
      };
      for (const commands of tries) if (matches(commands)) return this.propose(commands, opts);
      // A centre or double bond the host inverted: wedges copied from a different layout may not say
      // so here, and E/Z is read from the drawing, so try inverting each wedged centre, then flipping
      // each double bond, of the level-1 (else level-0) result in turn (one at a time).
      for (const start of [tries[1], tries[0]]) {
        const base = attempt({ op: 'batch', commands: start }, model);
        if (!base.ok) continue;
        const byId = (/** @type {string} */ p, /** @type {string} */ q) => Number(p.slice(1)) - Number(q.slice(1));
        const bonds = [...(/** @type {Model} */ (base.model)).bonds.values()];
        const centres = [...new Set(bonds.filter((b) => b.stereo === 'wedge' || b.stereo === 'hash').map((b) => b.a))].sort(byId);
        const doubles = bonds.filter((b) => b.order === 2 && b.stereo !== 'either').map((b) => b.id).sort(byId);
        const extra = [...centres.map((atom) => ({ op: 'invertCentre', atom })), ...doubles.map((bond) => ({ op: 'flipDoubleBond', bond }))];
        for (const step of extra) {
          const commands = [...start, step];
          if (matches(commands)) return this.propose(commands, opts);
        }
      }
      return {
        ok: false,
        error: { code: 'stereo-differs', message: 'The proposed stereochemistry could not be reproduced on the current drawing; send commands instead.' },
      };
    },

    /** Apply the open proposal as one undo step: the same batch, so the same IDs as the preview. */
    accept() {
      if (!proposal) return { ok: false, error: { code: 'no-proposal', message: 'There is no open proposal' } };
      return this.dispatch({ op: 'batch', commands: proposal.commands });
    },

    /** Discard the open proposal. True if there was one. */
    reject() {
      const had = proposal !== null;
      proposal = null;
      return had;
    },

    /** The open proposal's label, commands and diff against the current model, or null. */
    getProposal() {
      if (!proposal) return null;
      return {
        label: proposal.label,
        commands: JSON.parse(JSON.stringify(proposal.commands)),
        diff: addStereoChanges(diff(toState(model), proposal.model), model, proposal.model, bridge),
      };
    },

    /** The open proposal's model, for the renderer, or null. Read only. */
    peekProposal: () => proposal?.model ?? null,
    /** Formula and MW of the open proposal, or null. */
    proposalFormula: () => (proposal ? bridge.formula(proposal.model) : null),
    /** The diff parent (the molecule as loaded), for removed-atom ghosts. Read only. */
    peekParent: () => parent,

    getState: () => toState(model),
    getDiff: () => addStereoChanges(diff(parent, model), modelFromState(parent), model, bridge),
    formula: () => bridge.formula(model),

    /** The live model, for the renderer. Read only: never mutate it. */
    peek: () => model,

    /**
     * What a command would do, without committing it: the resulting model (for ghost previews), or
     * null if the command is malformed. Not checked by RDKit.
     * @param {object} cmd
     */
    preview(cmd) {
      const work = cloneModel(model);
      try {
        run(work, cmd);
      } catch (e) {
        if (e instanceof CommandError) return null;
        throw e;
      }
      return work;
    },
  };
}
