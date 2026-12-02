// The marker that slides (H7, chikari's D10; the owner's word, 2026-11-24). Where one of a row or
// column is chosen or shown — pills joined in one bar, the top bar's places, upright tabs, the
// rail's places and its foot — the chosen one's ground is one block under the group (its ::before, kit.css),
// and when another is chosen it slides there on the marker's time (--motion), its width and height
// following. Only the marker travels: the screen changes at once (Manhwara's movement rule 1).
// A behaviour on the kit's markup, no element of its own: imported once, it finds each such group
// as it is drawn and keeps the block under the one marked (aria-checked="true" or
// aria-current="page", which the app or hk-segmented sets), writing only the group's
// --hk-marker-x/-y/-w/-h and data-hk-marked, so a framework's own children are never added to.
// A group drawn, resized or given new children has its block put in place at once; only a change
// of the one chosen slides it. Separate pills (.hk-apart) keep their fade and have none.

// The rail's places and its foot are each a group: only what stands next to each other slides (the
// owner, 11-24: Home to Library, Downloads to Settings; between the two, none), so from one to the
// other the block leaves the first and stands under the other at once.
const groups = '.hk-segmented:not(.hk-apart), .hk-place-switch, .hk-tabs, .hk-rail-places, .hk-rail-foot';
const chosenIn = g => g.querySelector(':scope > [aria-checked="true"], :scope > [aria-current="page"]');

/** The groups known, each watched for its size: a pill or tab changing its own changes the group's. */
const live = new Set();

/**
 * Puts the block under the one chosen, sliding there or at once. Measured from the boxes drawn and
 * divided by the group's scale, so a group in a dialog still growing in is placed as it will stand.
 */
function place(g, slide) {
    const on = chosenIn(g);
    if (!on || !g.offsetWidth) { if (!on) g.removeAttribute('data-hk-marked'); return; }
    const gr = g.getBoundingClientRect(), r = on.getBoundingClientRect(), k = gr.width / g.offsetWidth || 1;
    const set = (name, v) => g.style.setProperty(name, `${Math.round(v * 100) / 100}px`);
    if (!slide) g.setAttribute('data-hk-still', '');
    set('--hk-marker-x', (r.left - gr.left) / k - g.clientLeft);
    set('--hk-marker-y', (r.top - gr.top) / k - g.clientTop);
    set('--hk-marker-w', r.width / k);
    set('--hk-marker-h', r.height / k);
    g.setAttribute('data-hk-marked', '');
    if (!slide) { void getComputedStyle(g, '::before').translate; g.removeAttribute('data-hk-still'); }
}

const sizes = new ResizeObserver(entries => {
    for (const { target: g } of entries) if (live.has(g)) g.isConnected ? place(g, false) : forget(g);
});

function forget(g) {
    live.delete(g);
    sizes.unobserve(g);
    g.removeAttribute('data-hk-marked');
}

/** Takes in the groups drawn since, places each at once, and lets go of those gone or apart now. */
function scan() {
    const found = new Set();
    for (const g of live) if (!g.isConnected || !g.matches(groups)) forget(g);
    for (const g of document.querySelectorAll(groups)) {
        if (live.has(g)) continue;
        live.add(g);
        found.add(g);
        sizes.observe(g);
        place(g, false);
    }
    return found;
}

new MutationObserver(records => {
    let look = false;
    const still = new Set(), slid = new Set();
    for (const m of records) {
        if (m.type === 'childList') {
            if (live.has(m.target)) still.add(m.target);
            for (const n of [...m.addedNodes, ...m.removedNodes]) if (n instanceof Element && (n.matches(groups) || n.querySelector(groups))) look = true;
        } else if (m.attributeName === 'class') {
            if (live.has(m.target) || m.target.matches(groups)) look = true;
        } else if (live.has(m.target.parentElement)) slid.add(m.target.parentElement);
    }
    const found = look ? scan() : new Set();
    for (const g of still) if (!found.has(g) && live.has(g)) place(g, false);
    for (const g of slid) if (!found.has(g) && !still.has(g) && live.has(g)) place(g, true);
}).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-checked', 'aria-current', 'class'] });

scan();
