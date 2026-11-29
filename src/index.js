// Entry point: registers <plesiosaur-editor> and exports Plesiosaur.

import { Plesiosaur, PlesiosaurEditor } from './element.js';

if (!customElements.get('plesiosaur-editor')) customElements.define('plesiosaur-editor', PlesiosaurEditor);

export { Plesiosaur };
