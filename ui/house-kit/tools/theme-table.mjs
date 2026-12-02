// Writes kit/theme-table.json from the web kit's theme: the shipped presets and the tokens for
// each case. Run it only for an agreed change of the look, and read the diff it makes: both kits'
// tests hold their theme code to the table, so the table is the decision, not a by-product.
// Usage: node kit/web/tools/theme-table.mjs

import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paletteOf, shippedPresets } from '../theme.js';

const cases = [
    ...shippedPresets.map(p => ({ case: p.name, background: p.background, accent: p.accent })),
    { case: 'a black background', background: '#000000', accent: '#c9c9c9' },
    { case: 'a light background', background: '#f4f1ea', accent: '#e6b566' },
    { case: 'an accent too dark to read', background: '#141414', accent: '#202830' },
    { case: 'a mid-grey background', background: '#808080', accent: '#6e9be8' },
    { case: 'no colours at all', background: 'grey', accent: '' },
];
const rows = cases.map(c => { const p = paletteOf(c.background, c.accent); delete p['--ink']; return { ...c, expect: p }; });
const file = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'theme-table.json');
writeFileSync(file, JSON.stringify({
    about: 'The presets both kits ship, in order, and the tokens both must derive from a background and an accent (INTERFACE.md, The look).',
    presets: shippedPresets, rows,
}, null, 2) + '\n');
console.log(`theme-table.json: ${shippedPresets.length} presets, ${rows.length} cases`);
