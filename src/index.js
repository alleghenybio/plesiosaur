// Entry point: registers <flippase-editor> and exports Flippase.

import { Flippase, FlippaseEditor } from './element.js';

if (!customElements.get('flippase-editor')) customElements.define('flippase-editor', FlippaseEditor);

export { Flippase };
