// Undo/redo stacks of committed commands, capped at 200 steps.

export const HISTORY_LIMIT = 200;

/**
 * @typedef {{ command: object, change: import('./change.js').Change, baseline?: { before: any, after: any } }} Entry  baseline: the diff parent around an import
 */

export function createHistory(limit = HISTORY_LIMIT) {
  /** @type {Entry[]} */
  let done = [];
  /** @type {Entry[]} */
  let undone = [];
  return {
    /** @param {Entry} entry */
    push(entry) {
      done.push(entry);
      if (done.length > limit) done.shift();
      undone = [];
    },
    /** @returns {Entry | undefined} */
    takeUndo() {
      const entry = done.pop();
      if (entry) undone.push(entry);
      return entry;
    },
    /** @returns {Entry | undefined} */
    takeRedo() {
      const entry = undone.pop();
      if (entry) done.push(entry);
      return entry;
    },
    canUndo: () => done.length > 0,
    canRedo: () => undone.length > 0,
    clear() {
      done = [];
      undone = [];
    },
  };
}
