// One place choosing invented prototype data or live core data (manifest: The interface).
// Every mock timer, prototype switcher and unbacked section reads `isPrototype` from here so none
// runs in the live app.

import { createProtoStore } from './proto/data.js';

export const isPrototype = true;

/** Creates the store backing the UI: invented data in the concept, the core's bridge from part 2. */
export function createStore() {
    if (isPrototype) return createProtoStore();
    throw new Error('Live core bridge is not built yet.');
}
