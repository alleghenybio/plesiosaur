// What tools can see and do. Tools only produce commands; they never touch the model.

/**
 * @typedef {import('../model/model.js').Model} Model
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ type: 'atom' | 'bond' | 'handle', id: string } | null} Hit  'handle' is the rotate handle
 * @typedef {{ model?: Model, halo?: Point, lasso?: { from: Point, to: Point } }} Ghost  model points, screen-free
 * @typedef {object} ToolContext
 * @property {() => Model} model the committed model (read only)
 * @property {(cmd: object) => boolean} dispatch runs a command; a refusal shows its reason and fixes
 * @property {(cmd: object) => Model | null} preview the model a command would produce
 * @property {() => number} bondLength in model units
 * @property {(model: Point, radius?: number) => string | null} atomNear nearest atom within a radius (model units)
 * @property {(ghost: Ghost | null) => void} setGhost
 * @property {Set<string>} selection
 * @property {(ids: Iterable<string>) => void} select replaces the selection
 * @property {(atom: string) => void} openPopover
 * @property {() => string} nextAtomId the ID the next new atom will get
 * @property {{ element: string, order: 1 | 2 | 3, template: string, charge: 1 | -1 }} options `element` is a button symbol (D is H-2)
 *
 * @typedef {object} Tool
 * @property {string} name
 * @property {(ctx: ToolContext, hit: Hit, pt: Point, ev: PointerEvent) => void} [click]
 * @property {(ctx: ToolContext, hit: Hit, pt: Point, ev: PointerEvent) => boolean} [dragStart] true if the tool takes the drag
 * @property {(ctx: ToolContext, pt: Point, ev: PointerEvent) => void} [dragMove]
 * @property {(ctx: ToolContext, pt: Point, ev: PointerEvent) => void} [dragEnd]
 * @property {(ctx: ToolContext, hit: Hit, pt: Point | null) => void} [hover] ghost previews
 */

export {};
