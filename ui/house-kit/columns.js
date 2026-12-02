// A list's columns as it narrows (INTERFACE.md, *A list of things*): what gives way, in order —
// the title's room past its longest title; the other columns, to their floors; the gap between
// columns, towards 12, but only as far as that brings whole a title cut at the written gap (one
// cut either way gains a few letters and stays cut); the title, to its floor (200 px, or its
// longest title where that is shorter); the gap, to 12, so the title keeps its floor; then a column
// hides, in the order of importance the app gives them, the least important first, and the order
// starts again on the columns left, so the gaps and the title take back its room first. The title
// never hides, and goes below its floor only once nothing that can hide is left. CSS cannot know
// when floors stop fitting, nor how long the titles are, so this measures it.
//
// The app writes the title's track var(--hk-title) in the list's --hk-columns, set on the list
// itself (kit.css), and every other track minmax(its floor, its width) or a length, in px; it
// marks each column that may hide on its name and on its cells: data-hk-hide="1" for the first to
// hide, "2" the next, and so on (up to 6). This writes on the list --hk-gap-shown, the gap in use,
// and --hk-columns-shown, its columns as shown; data-hk-hiding names the ranks hidden, and
// data-hk-squeezed says the title is below its floor. Every list on the page (hk-picks, .hk-list)
// is fitted again when its width changes; its titles are measured again when rows are written into
// it and when fonts load. An app that changes a list's --hk-columns without writing rows calls
// fitColumns(list). A grid of covers or a list of cards in one row is fitted here too (fitOneRow,
// below), and a list's continue buttons given one width (fitContinue, below).

const lists = 'hk-picks, .hk-list';
const ownedBy = list => e => e.closest(lists) === list;
/** The gap's floor. */
const leastGap = 12;

/** A grid template split into its tracks: at spaces outside parentheses. */
function tracksOf(template) {
    const out = [];
    let depth = 0, track = '';
    for (const c of template.trim()) {
        if (c === '(') depth++;
        else if (c === ')') depth--;
        if (depth === 0 && /\s/.test(c)) { if (track) out.push(track); track = ''; } else track += c;
    }
    if (track) out.push(track);
    return out;
}

/** A track's floor in px: minmax(floor, width)'s first, or the length itself. */
const floorOf = track => parseFloat(/^minmax\((.*),.*\)$/.exec(track)?.[1] ?? track) || 0;

/**
 * How wide the title's cell must be for each title in the list's rows, the longest first: from the
 * cell's start to the furthest end of its words and pictures, whether or not they are cut now. None
 * with no rows.
 */
function titleWidths(list, at) {
    const range = document.createRange();
    const widths = new Set();
    for (const row of list.querySelectorAll('.hk-row')) {
        const cell = row.children[at];
        if (!cell || !ownedBy(list)(row)) continue;
        let most = 0;
        const start = cell.getBoundingClientRect().left;
        const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            let end;
            if (n.nodeType === Node.TEXT_NODE) {
                if (!n.data.trim()) continue;
                range.selectNodeContents(n);
                end = range.getBoundingClientRect().right;
            } else if (n.matches('img, svg, .hk-picture')) end = n.getBoundingClientRect().right;
            else continue;
            most = Math.max(most, end - start);
        }
        if (most > 0) widths.add(Math.ceil(most));
    }
    return [...widths].sort((a, b) => b - a);
}

/** Each list's titles' widths, kept between resizes. */
const measured = new WeakMap();

/** Fits a list's columns to its width; `measure` measures its titles again. */
export function fitColumns(list, measure = false) {
    if (!list.isConnected || list.getBoundingClientRect().width === 0) return;
    const row = [...list.querySelectorAll('.hk-list-head, .hk-row')].find(ownedBy(list));
    // Read before anything is written, so the list is laid out once.
    const rs = row && getComputedStyle(row);
    const room = row ? row.clientWidth - parseFloat(rs.paddingLeft) - parseFloat(rs.paddingRight) : 0;
    const set = (name, value) => (value === undefined ? list.style.removeProperty(name) : list.style.setProperty(name, value));
    set('--hk-gap-shown'); set('--hk-columns-shown');
    delete list.dataset.hkHiding;
    list.removeAttribute('data-hk-squeezed');
    if (!row) return;
    const ls = getComputedStyle(list);
    const tracks = tracksOf(ls.getPropertyValue('--hk-columns'));
    const title = tracks.indexOf(ls.getPropertyValue('--hk-title').trim());
    if (title < 0) return;
    if (measure || !measured.has(list)) { measured.set(list, titleWidths(list, title)); fitContinue(list); }
    // The continue buttons' column, floor and width, at least what the widest of them needs.
    const need = parseFloat(list.style.getPropertyValue('--hk-continue')) || 0;
    const going = [...([...list.querySelectorAll('.hk-row')].find(ownedBy(list))?.children ?? [])].findIndex(c => c.matches(continues));
    if (going >= 0 && need) tracks[going] = widened(tracks[going], need);
    const words = measured.get(list);
    const rankOf = i => row.children[i]?.dataset.hkHide;
    const order = [...new Set([...list.querySelectorAll('[data-hk-hide]')].filter(ownedBy(list)).map(e => e.dataset.hkHide))].sort((a, b) => a - b);
    const mostGap = parseFloat(ls.getPropertyValue('--hk-gap')) || leastGap;
    const least = Math.min(leastGap, mostGap);
    const floorWritten = parseFloat(ls.getPropertyValue('--hk-title-floor')) || 200;
    // The title's track for each title at a gap, the longest first: its cell's margins follow the
    // gap where a tick box or a toggle stands before it (kit.css), read on a row as the titles were. Rows not
    // yet measured: the floor.
    const titleCell = ([...list.querySelectorAll('.hk-row')].find(ownedBy(list)) ?? row).children[title];
    const needsAt = gap => {
        if (!words.length) return [floorWritten];
        set('--hk-gap-shown', gap + 'px');
        const c = getComputedStyle(titleCell);
        return words.map(w => w + parseFloat(c.marginLeft) + parseFloat(c.marginRight));
    };
    const wide = needsAt(mostGap), close = needsAt(least);
    // Where between 12 and the list's gap a room that grows as the gap narrows is just enough: short
    // by -atMost at the list's gap, `atLeast` to spare at 12; the room is a line in the gap.
    const gapWhere = (atMost, atLeast) => Math.floor((least + atLeast / (atLeast - atMost) * (mostGap - least)) * 100) / 100;
    for (let n = 0; ; n++) {
        const hidden = order.slice(0, n);
        const shown = tracks.map((_, i) => i).filter(i => !hidden.includes(rankOf(i)));
        const floors = shown.filter(i => i !== title).reduce((sum, i) => sum + floorOf(tracks[i]), 0);
        const total = (gap, titleWidth) => floors + titleWidth + (shown.length - 1) * gap;
        const write = (gap, titleTrack, atFloors) => {
            set('--hk-gap-shown', gap + 'px');
            set('--hk-columns-shown', shown.map(i => (i === title ? titleTrack : atFloors ? floorOf(tracks[i]) + 'px' : tracks[i])).join(' '));
            if (hidden.length) list.dataset.hkHiding = hidden.join(' ');
        };
        // The title's room at a gap, the other columns at their floors.
        const titleRoom = gap => room - total(gap, 0);
        // The columns between their floors and widths, the title past its longest title.
        if (total(mostGap, wide[0]) <= room) return write(mostGap, `minmax(${wide[0]}px, 1fr)`, false);
        // The columns at their floors, a title cut. The gap as written, narrowed only as far as it
        // brings whole the longest title that 12 would, and as far as the title's floor needs.
        const floor = Math.min(floorWritten, close[0]);
        if (total(least, floor) <= room) {
            let gap = mostGap, titleLeast = floor;
            if (titleRoom(mostGap) < floor) gap = gapWhere(titleRoom(mostGap) - floor, titleRoom(least) - floor);
            const whole = wide.findIndex((w, i) => w > titleRoom(mostGap) && close[i] <= titleRoom(least));
            if (whole >= 0) {
                gap = Math.min(gap, gapWhere(titleRoom(mostGap) - wide[whole], titleRoom(least) - close[whole]));
                titleLeast = Math.max(floor, needsAt(gap)[whole]);
            }
            return write(gap, `minmax(${Math.min(titleLeast, titleRoom(gap))}px, 1fr)`, true);
        }
        if (n === order.length) {
            write(least, 'minmax(0, 1fr)', true);
            list.setAttribute('data-hk-squeezed', '');
            return;
        }
    }
}

// A list's continue buttons (.hk-progress-button, H5, item 11): one width, what the widest needs for
// its words, its count and its icon, so none is cut and none stands wider than the rest. CSS cannot
// compare buttons in separate rows or cards, so this measures each at its own width (max-content),
// a card's past a one-row list's line too, the widest rounded up, and writes it on the list (hk-picks, .hk-list or .hk-card-list, the
// nearest) as --hk-continue. A row's column holding them is widened to it here, floor and width
// (fitColumns); elsewhere the app writes their room max(<its width>, var(--hk-continue, 0px)).
// Measured again as buttons are written and fonts load.
const continues = '.hk-progress-button', holders = 'hk-picks, .hk-list, .hk-card-list';
/** A track at least `need` px: minmax(floor, width)'s both, or the length itself. */
function widened(track, need) {
    const m = /^minmax\((.*),(.*)\)$/.exec(track);
    if (!m) return Number.isNaN(parseFloat(track)) ? track : `${Math.max(parseFloat(track), need)}px`;
    const width = parseFloat(m[2]);
    return `minmax(${Math.max(parseFloat(m[1]) || 0, need)}px, ${Number.isNaN(width) ? m[2].trim() : Math.max(width, need) + 'px'})`;
}
/** Writes on a list what its widest continue button needs, as --hk-continue; none, nothing. */
export function fitContinue(holder) {
    const all = [...holder.querySelectorAll(continues)].filter(b => b.closest(holders) === holder);
    // None drawn (a column hidden, a list not shown): what was measured stands.
    if (all.length && !all.some(b => b.getClientRects().length)) return;
    // A card past a one-row list's line counts as well, drawn for the measure alone (never painted),
    // so the width is the same however many cards the line holds, and one coming into it is not cut.
    const past = [...holder.querySelectorAll(':scope > [data-hk-past]')];
    for (const card of past) card.removeAttribute('data-hk-past');
    const buttons = all.filter(b => b.getClientRects().length);
    const kept = buttons.map(b => b.style.width);
    for (const b of buttons) b.style.width = 'max-content';
    const need = Math.ceil(Math.max(0, ...buttons.map(b => b.getBoundingClientRect().width)));
    buttons.forEach((b, i) => { b.style.width = kept[i]; });
    for (const card of past) card.setAttribute('data-hk-past', '');
    if (need) holder.style.setProperty('--hk-continue', need + 'px'); else holder.style.removeProperty('--hk-continue');
}

// One row of covers or cards (.hk-cover-grid.hk-one-row, a shelf's; .hk-card-list.hk-one-row): the
// grid's first line alone. The grid lays its tracks out itself, as many as fit at the cover's or the
// card's width; this counts them and marks every one past them data-hk-past, which kit.css does not
// draw. Fitted as the grid's width changes and as covers or cards are written into it.
const oneRows = ':is(.hk-cover-grid, .hk-card-list).hk-one-row';
/** Marks the covers or cards of a one-row grid past its first line. */
export function fitOneRow(grid) {
    const template = getComputedStyle(grid).gridTemplateColumns;
    if (template === 'none') return;
    const fit = tracksOf(template).length;
    [...grid.children].forEach((cell, i) => cell.toggleAttribute('data-hk-past', i >= fit));
}

const watched = new WeakSet();
// A list is fitted again by a resize only when its width is a new one: a row opening makes it
// taller, and what a fit writes on the list reaches every row's style (H7: 500 rows, the CPU slowed
// 4×, a press drew a frame of 1 to 2 s).
const widths = new WeakMap();
// A list of cards is measured for its continue buttons by its resizes until it has been (a list of
// rows, by its first fit): one first seen before it is drawn is measured once it is.
const resized = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
        if (target.matches('.hk-card-list') && !target.style.getPropertyValue('--hk-continue')) fitContinue(target);
        if (target.matches(oneRows)) fitOneRow(target); else if (target.matches(lists) && widths.get(target) !== contentRect.width) { widths.set(target, contentRect.width); fitColumns(target); }
    }
});
function watchAll() {
    for (const list of document.querySelectorAll(`${lists}, ${oneRows}, .hk-card-list`)) if (!watched.has(list)) { watched.add(list); resized.observe(list); }
}
// Rows written into a list: its titles measured and the list fitted again (a new list is fitted by
// its first resize); cards written, their continue buttons measured again.
const written = new MutationObserver(records => {
    watchAll();
    const touched = new Set(), grids = new Set(), cards = new Set();
    for (const r of records) {
        const at = r.target instanceof Element ? r.target : r.target.parentElement;
        const list = at?.closest(lists), holder = at?.closest(holders);
        if (list && watched.has(list)) touched.add(list);
        if (holder?.matches('.hk-card-list')) cards.add(holder);
        if (at?.matches(oneRows) && watched.has(at)) grids.add(at);
    }
    for (const list of cards) fitContinue(list);
    for (const list of touched) fitColumns(list, true);
    for (const grid of grids) fitOneRow(grid);
});
// Fonts loaded: every title and continue button measured again, in the font it is drawn in.
const remeasure = () => {
    for (const list of document.querySelectorAll(lists)) if (watched.has(list)) fitColumns(list, true);
    for (const list of document.querySelectorAll('.hk-card-list')) fitContinue(list);
};
function start() {
    watchAll();
    written.observe(document.documentElement, { childList: true, subtree: true });
    document.fonts?.addEventListener('loadingdone', remeasure);
    document.fonts?.ready.then(remeasure);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
