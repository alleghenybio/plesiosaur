// Single and double bonds for an aromatic ring the editor adds or rebalances.
// RDKit decides: it kekulizes the bonds written as aromatic, and the result must have
// RDKit's canonical SMILES. Within that, the user's existing double bonds are kept where possible,
// because RDKit's own Kekulé choice can shuffle a neighbouring ring the user never touched (and
// differs between RDKit builds), which would show up in the diff as edits nobody made.

/**
 * @typedef {import('../model/model.js').Model} Model
 * @typedef {ReturnType<typeof import('../rdkit/bridge.js').createBridge>} Bridge
 */

const NODE_LIMIT = 50000;

/**
 * Set orders on `bonds` (and, if needed, conjugated bonds next to them) so the ring is aromatic as
 * RDKit sees it. Mutates the model. Returns false if RDKit can't kekulize the bonds.
 * @param {Model} model
 * @param {Set<string>} bonds bond IDs to treat as aromatic
 * @param {Bridge} bridge
 * @param {Set<string>} keep bonds whose current order is worth keeping (bonds the user drew)
 */
export function assignKekule(model, bonds, bridge, keep) {
  const target = bridge.kekulize(model, bonds);
  if (!target) return false;
  /** @type {Map<string, number>} */
  const need = new Map();
  for (const [id, order] of target.orders) {
    if (order !== 2) continue;
    const b = /** @type {import('../model/model.js').Bond} */ (model.bonds.get(id));
    need.set(b.a, (need.get(b.a) ?? 0) + 1);
    need.set(b.b, (need.get(b.b) ?? 0) + 1);
  }
  const free = new Set([...bonds].filter((id) => target.orders.get(id) !== 3));
  const solution = solve(model, free, need, keep) ?? solve(model, conjugated(model, free, target.orders, need), need, keep);
  if (solution) {
    const before = setOrders(model, solution);
    const check = bridge.check(model);
    if (check.ok && check.smiles === target.smiles) return true;
    setOrders(model, before);
  }
  setOrders(model, target.orders);
  return true;
}

/**
 * @param {Model} model
 * @param {Map<string, number>} orders
 * @returns {Map<string, number>} the previous orders, for reverting
 */
function setOrders(model, orders) {
  /** @type {Map<string, number>} */
  const before = new Map();
  for (const [id, order] of orders) {
    const b = /** @type {import('../model/model.js').Bond} */ (model.bonds.get(id));
    before.set(id, b.order);
    if (b.order === order) continue;
    b.order = /** @type {1 | 2 | 3} */ (order);
    b.stereo = 'none';
  }
  return before;
}

/**
 * Grow the free set along bonds RDKit kekulized as 1 or 2 between atoms that carry a double bond.
 * @param {Model} model
 * @param {Set<string>} free
 * @param {Map<string, number>} orders
 * @param {Map<string, number>} need
 */
function conjugated(model, free, orders, need) {
  const out = new Set(free);
  const queue = [...free];
  while (queue.length) {
    const bond = /** @type {import('../model/model.js').Bond} */ (model.bonds.get(/** @type {string} */ (queue.pop())));
    for (const atom of [bond.a, bond.b]) {
      for (const b of model.bonds.values()) {
        if (out.has(b.id) || (b.a !== atom && b.b !== atom)) continue;
        const o = orders.get(b.id);
        if ((o === 1 || o === 2) && (need.get(b.a) ?? 0) > 0 && (need.get(b.b) ?? 0) > 0) {
          out.add(b.id);
          queue.push(b.id);
        }
      }
    }
  }
  return out;
}

/**
 * Choose 1 or 2 for each free bond so every atom they touch has exactly `need` double bonds, with
 * the fewest changes to bonds in `keep`. Small branch-and-bound search; null if none or too big.
 * @param {Model} model
 * @param {Set<string>} free
 * @param {Map<string, number>} need
 * @param {Set<string>} keep
 * @returns {Map<string, number> | null}
 */
function solve(model, free, need, keep) {
  const list = [...free].map((id) => /** @type {import('../model/model.js').Bond} */ (model.bonds.get(id)));
  /** @type {Map<string, number>} doubles still to place at each atom */
  const left = new Map();
  /** @type {Map<string, number>} free bonds not yet decided at each atom */
  const open = new Map();
  for (const b of list) for (const a of [b.a, b.b]) open.set(a, (open.get(a) ?? 0) + 1);
  for (const atom of open.keys()) {
    let fixed = 0;
    for (const b of model.bonds.values()) {
      if (!free.has(b.id) && (b.a === atom || b.b === atom) && b.order === 2) fixed++;
    }
    const remaining = (need.get(atom) ?? 0) - fixed;
    if (remaining < 0 || remaining > /** @type {number} */ (open.get(atom))) return null;
    left.set(atom, remaining);
  }
  /** @type {number[]} */
  const choice = new Array(list.length);
  /** @type {number[] | null} */
  let best = null;
  let bestCost = Infinity;
  let nodes = 0;
  const get = (/** @type {Map<string, number>} */ m, /** @type {string} */ k) => /** @type {number} */ (m.get(k));

  /** @param {number} i @param {number} cost */
  function step(i, cost) {
    if (++nodes > NODE_LIMIT || cost >= bestCost) return;
    if (i === list.length) {
      best = choice.slice();
      bestCost = cost;
      return;
    }
    const b = list[i];
    const current = b.order;
    for (const order of current === 2 ? [2, 1] : [1, 2]) {
      const isDouble = order === 2 ? 1 : 0;
      const la = get(left, b.a) - isDouble;
      const lb = get(left, b.b) - isDouble;
      const oa = get(open, b.a) - 1;
      const ob = get(open, b.b) - 1;
      if (la < 0 || lb < 0 || la > oa || lb > ob) continue;
      left.set(b.a, la);
      left.set(b.b, lb);
      open.set(b.a, oa);
      open.set(b.b, ob);
      choice[i] = order;
      step(i + 1, cost + (keep.has(b.id) && order !== current ? 1 : 0));
      left.set(b.a, la + isDouble);
      left.set(b.b, lb + isDouble);
      open.set(b.a, oa + 1);
      open.set(b.b, ob + 1);
    }
  }
  step(0, 0);
  if (!best || nodes > NODE_LIMIT) return null;
  const found = /** @type {number[]} */ (best);
  return new Map(list.map((b, i) => [b.id, found[i]]));
}
