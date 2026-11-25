// Entry point: registers <molosaur-editor> and exports Molosaur.

import { Molosaur, MolosaurEditor } from './element.js';

if (!customElements.get('molosaur-editor')) customElements.define('molosaur-editor', MolosaurEditor);

export { Molosaur };
