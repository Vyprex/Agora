// Picking rows of a list with tick boxes, and the selection bar that acts on them (INTERFACE.md,
// *A list of things*), taken from Manhwara's picks. The same in every list: a click on a row's tick
// box ticks or unticks it; Shift-click does the same to every row between it and the last box
// clicked — ticks them after a tick, unticks them after an untick — and with no click before it,
// or straight after another Shift-click, is a plain click; a press on a tick box held and dragged
// ticks (or, if that box was ticked, unticks) every row from it to the one under the pointer, and
// a row the pointer moves back over is as it was before the press, the first box too; the list
// scrolls at its edges. Ctrl+A ticks every row shown, Esc none, on the screen's main list.
//
// The rows are the app's own markup, written by any framework: each carries data-pick with its key
// and holds one tick box (.hk-check). hk-picks keeps the boxes' aria-checked, the one state the
// styles read; a framework that writes the rows again loses nothing, as the boxes are set again.

import { iconSvg } from './icons.js';
import './controls.js';
import { topLayer, quietFocus, scrollerOf, shownPartOf } from './layers.js';
// Every list's columns fitted to its width, and its rows moved by hand where they may be, picking or
// not: loaded with picks.js, which every page with a list loads.
import './columns.js';
import './order.js';
import { folds, settle, fold, unfold } from './folding.js';

const say = (el, type, value) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: { value } }));
const define = (name, cls) => { if (!customElements.get(name)) customElements.define(name, cls); };

/** How deep into a list's top or bottom edge, in px, the pointer starts it scrolling during a drag. */
const edge = 48;
/**
 * How fast a drag scrolls the list, in px a second: `atEdge` with the pointer on the list's edge,
 * less inside it, more past it, up to `fastest`. By time, not by frame, so a faster screen scrolls
 * no faster.
 */
const atEdge = 600;
const fastest = 2400;

const typing = t => t instanceof Element && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');

/** Greyed while there is nothing to pick, saying so unless the app gave it words of its own. */
function greyed(b, none) {
    if (b.getAttribute('aria-disabled') !== String(none)) b.setAttribute('aria-disabled', String(none));
    if (none && !b.dataset.tip) { b.dataset.tip = 'Nothing here to pick'; b.dataset.hkTipOwn = ''; }
    else if (!none && 'hkTipOwn' in b.dataset) { delete b.dataset.tip; delete b.dataset.hkTipOwn; }
}

/**
 * <hk-picks main>…rows with data-pick…</hk-picks>: the list whose rows can be picked. `value` is the
 * keys picked, in the rows' order (set by a script, it says nothing); `change` says each change
 * the owner makes, with the keys. `main` is the screen's main list: Ctrl+A and Esc reach it.
 * A head's tick box marked data-pick-all picks every row shown, or none once all are. In a list of
 * groups (each marked data-pick-group), the one in a group's heading line does so for that group's
 * rows alone; Shift, a drag and Ctrl+A still run over the whole list. With no row to pick it is
 * greyed, and says so unless the app gave it words of its own. A row's data-rules names the app's
 * rules it fits, for the pick menu (below).
 */
class HkPicks extends HTMLElement {
    picked = new Set();
    /** The row last clicked or dragged to, and whether that act ticked: what Shift-click carries on from. */
    anchor = null;
    anchorOn = true;
    swallowClick = false;

    connectedCallback() {
        if (this.ready) return;
        this.ready = true;
        this.addEventListener('click', e => this.clicked(e));
        this.addEventListener('pointerdown', e => this.pressed(e));
        // Shift-click picks a run: no text is selected between the two rows. Only mousedown's default
        // selects text, so it is the one cancelled; focus then goes to the box by hand.
        this.addEventListener('mousedown', e => {
            const box = e.shiftKey && e.target instanceof Element && e.target.closest('[data-pick] .hk-check');
            if (box && this.contains(box)) { e.preventDefault(); quietFocus(box); }
        });
        // A framework writing the rows again, or a filter hiding some: the boxes are set again, and
        // a row no longer shown is no longer picked.
        new MutationObserver(() => this.rowsChanged()).observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-pick'] });
        this.sync();
    }

    /** The rows shown, in order. */
    rows() { return [...this.querySelectorAll('[data-pick]')].filter(r => !r.closest('[hidden]')); }
    /** The keys of the rows shown, in order. */
    get keys() { return this.rows().map(r => r.dataset.pick); }
    /** How many rows the list holds, shown or not: the selection bar's {all}. */
    get held() { return this.querySelectorAll('[data-pick]').length; }
    /** What a pick-all box acts on: its group, or the whole list. */
    scopeOf(all) { const g = all.closest('[data-pick-group]'); return g && this.contains(g) ? g : this; }
    /** The keys of the rows shown in a scope, in order. */
    keysIn(scope) { return this.rows().filter(r => scope === this || scope.contains(r)).map(r => r.dataset.pick); }
    get value() { return this.keys.filter(k => this.picked.has(k)); }
    set value(keys) { this.picked = new Set([...keys].map(String)); this.rowsChanged(); }

    /** Every row shown picked, as the owner's act (Ctrl+A). */
    pickAll() { this.set(this.keys); }
    /** The rows shown not picked picked, and the others not, as the owner's act (the pick menu). */
    pickInvert() { this.set(this.keys.filter(k => !this.picked.has(k))); }
    /** The keys of the rows shown that a rule of the app's names (data-rules on a row, words apart). */
    keysOf(rule) { return this.rows().filter(r => (r.dataset.rules ?? '').split(/\s+/).includes(rule)).map(r => r.dataset.pick); }
    /** None picked, as the owner's act (×, Esc); focus kept on the list, never lost to the page. */
    pickNone() {
        this.set([]);
        const focusIn = document.activeElement;
        if (!focusIn || focusIn === document.body || !focusIn.checkVisibility?.()) this.keepFocus();
    }
    /** Focus back on the list, the bar that had it gone: the last row ticked, else the head's box; quiet. */
    keepFocus() {
        const box = this.boxOf(this.rows().find(r => r.dataset.pick === this.anchor)) ?? this.querySelector('[data-pick-all]');
        if (box) quietFocus(box);
    }

    set(keys) {
        const before = this.value.join('\u0001');
        this.picked = new Set(keys);
        this.sync();
        if (this.value.join('\u0001') !== before) say(this, 'change', this.value);
    }

    /** Rows gone or hidden (the app's doing, a filter or a delete) leave the picks quietly: `value` says what is left. */
    rowsChanged() {
        const shown = new Set(this.keys);
        this.picked = new Set([...this.picked].filter(k => shown.has(k)));
        this.sync();
    }

    boxOf(row) { return row?.querySelector('.hk-check') ?? null; }

    /** The tick boxes' state, and every selection bar that acts on this list. */
    sync() {
        const keys = this.keys;
        for (const r of this.querySelectorAll('[data-pick]')) {
            const box = this.boxOf(r);
            const on = String(this.picked.has(r.dataset.pick));
            if (box && box.getAttribute('aria-checked') !== on) box.setAttribute('aria-checked', on);
        }
        for (const all of this.querySelectorAll('[data-pick-all]')) {
            const scope = this.scopeOf(all), these = scope === this ? keys : this.keysIn(scope);
            const n = these.filter(k => this.picked.has(k)).length;
            const state = n === 0 ? 'false' : n === these.length ? 'true' : 'mixed';
            if (all.getAttribute('aria-checked') !== state) all.setAttribute('aria-checked', state);
            greyed(all, these.length === 0);
        }
        // The pick menu's ⌄, its sign and name the kit's unless the app gave its own, greyed with the box.
        for (const b of this.querySelectorAll('.hk-pick-menu')) {
            if (!b.innerHTML.trim()) b.innerHTML = iconSvg('opens-here');
            if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label', 'Ways to pick');
            greyed(b, keys.length === 0);
        }
        if (this.id) for (const bar of document.querySelectorAll(`hk-selection-bar[for="${CSS.escape(this.id)}"]`)) bar.sync?.(this);
    }

    clicked(e) {
        const box = e.target instanceof Element && e.target.closest('.hk-check');
        if (!box || !this.contains(box) || box.getAttribute('aria-disabled') === 'true') return;
        if (box.hasAttribute('data-pick-all')) {
            const these = this.keysIn(this.scopeOf(box));
            const all = these.every(k => this.picked.has(k));
            return this.set(all ? [...this.picked].filter(k => !these.includes(k)) : [...this.picked, ...these]);
        }
        const row = box.closest('[data-pick]');
        if (!row) return;
        // The click that ends a drag lands on a box when the pointer is let go over one; the drag has picked already.
        if (this.swallowClick) return;
        const key = row.dataset.pick, keys = this.keys;
        const n = new Set(this.picked);
        if (e.shiftKey && this.anchor !== null && keys.includes(this.anchor)) {
            // The run takes what the last click did, whatever the row clicked now holds. The run spends
            // that click: a Shift-click after it is a plain click, and starts the next run.
            const on = this.anchorOn, a = keys.indexOf(this.anchor), b = keys.indexOf(key);
            for (const k of keys.slice(Math.min(a, b), Math.max(a, b) + 1)) { if (on) n.add(k); else n.delete(k); }
            this.anchor = null;
        } else {
            this.anchorOn = !this.picked.has(key);
            if (this.anchorOn) n.add(key); else n.delete(key);
            this.anchor = key;
        }
        this.set(this.keys.filter(k => n.has(k)));
    }

    pressed(e) {
        const box = e.target instanceof Element && e.target.closest('.hk-check');
        const row = box?.closest('[data-pick]');
        if (!row || !this.contains(row) || box.hasAttribute('data-pick-all')) return;
        if (e.shiftKey) return;
        // Mouse and pen only: on a touch screen a finger dragged scrolls.
        if (e.button !== 0 || e.pointerType === 'touch') return;
        // No text is selected and no focus ring drawn as the pointer sweeps.
        e.preventDefault();
        quietFocus(box);
        const start = row.dataset.pick;
        const b = box.getBoundingClientRect();
        const lineX = b.left + b.width / 2;
        const scroller = scrollerOf(this);
        const base = new Set(this.picked);
        const on = !base.has(start);
        let moved = false, x = e.clientX, y = e.clientY, frame = 0, then = performance.now();

        const shownPart = () => shownPartOf(this, scroller);
        /** The row nearest the pointer, held within the part of the list on screen so a row out of sight is never reached. */
        const rowAt = () => {
            const part = shownPart();
            const py = Math.min(part.bottom - 1, Math.max(part.top + 1, y));
            let best, bestD = Infinity;
            for (const px of [x, lineX]) {
                for (const r of this.rows()) {
                    const q = r.getBoundingClientRect();
                    if (q.height === 0 || q.bottom <= part.top || q.top >= part.bottom) continue;
                    const dy = py < q.top ? q.top - py : py > q.bottom ? py - q.bottom : 0;
                    const dx = px < q.left ? q.left - px : px > q.right ? px - q.right : 0;
                    // Nearest row first, then nearest along it: a list's rows by height alone, a grid's cards by both.
                    const d = dy * 1e5 + dx;
                    if (d < bestD) { bestD = d; best = r.dataset.pick; }
                }
                if (bestD === 0) break;
            }
            return best;
        };
        const follow = () => {
            const k = rowAt();
            if (k === undefined || (!moved && k === start)) return;
            if (!moved) { moved = true; document.documentElement.classList.add('hk-picking'); }
            const keys = this.keys;
            // Each reading starts again from the rows as they were before the press, so a row given back is as it was;
            // back on the box it began on, that box too: let go there, the drag has changed nothing.
            const n = new Set(base);
            const s = keys.indexOf(start), t = keys.indexOf(k);
            if (k !== start) for (const p of keys.slice(Math.min(s, t), Math.max(s, t) + 1)) { if (on) n.add(p); else n.delete(p); }
            this.anchor = k === start ? null : k;
            this.anchorOn = on;
            this.set(keys.filter(p => n.has(p)));
        };
        // While the pointer is near or past the top or bottom of the list, the list scrolls towards it.
        const roll = now => {
            frame = requestAnimationFrame(roll);
            const seconds = Math.min(0.1, (now - then) / 1000);
            then = now;
            if (!moved) return;
            const part = shownPart();
            const depth = y < part.top + edge ? -(part.top + edge - y) : y > part.bottom - edge ? y - (part.bottom - edge) : 0;
            if (depth === 0) return;
            const step = Math.sign(depth) * Math.max(1, Math.round(Math.min(fastest, atEdge * Math.abs(depth) / edge) * seconds));
            const before = scroller.scrollTop;
            scroller.scrollTop = before + step;
            if (scroller.scrollTop !== before) follow();
        };
        const move = ev => { x = ev.clientX; y = ev.clientY; follow(); };
        const end = () => {
            cancelAnimationFrame(frame);
            removeEventListener('pointermove', move);
            removeEventListener('pointerup', end);
            removeEventListener('pointercancel', end);
            document.documentElement.classList.remove('hk-picking');
            if (moved) { this.swallowClick = true; setTimeout(() => { this.swallowClick = false; }, 0); }
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', end);
        addEventListener('pointercancel', end);
        frame = requestAnimationFrame(roll);
    }
}
define('hk-picks', HkPicks);

// A row's toggle opens it to its sub-rows, in any list: aria-expanded turned, its two labels swapped,
// and `change` said from the toggle, true when opened. In the capture phase, so before any listener
// of the app's: a framework's render runs between the listeners of a real click, and what it wrote
// would be read here as the state before the click and turned back.
function rowToggled(e) {
    const toggle = e.target instanceof Element && e.target.closest('.hk-row-toggle');
    if (!toggle || toggle.getAttribute('aria-disabled') === 'true') return;
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    const other = toggle.dataset.otherLabel;
    if (other) { toggle.dataset.otherLabel = toggle.getAttribute('aria-label') ?? ''; toggle.setAttribute('aria-label', other); }
    const group = toggle.closest('.hk-row-group');
    if (group) {
        // A fold under way ends first; closing, the box is kept shown (data-folding) to be measured.
        if (folds.has(group)) settle(group);
        if (!open) group.setAttribute('data-folding', '');
        // Opened, its group is marked until its sub-rows have unfolded: marked at the press, so
        // sub-rows written in only then unfold too, and a list drawn again shows them still.
        group.toggleAttribute('data-hk-unfolding', open);
        openOf(toggle);
    }
    say(toggle, 'change', open);
    // After change, so sub-rows the app writes in at once are there to unfold.
    if (group) (open ? unfold : fold)(group, boxOf(group));
}
document.addEventListener('click', rowToggled, true);
// The sub-rows unfold and fold back by FLIP (folding.js; H7, C, the owner's word, 2026-11-25), in the
// group's transition (kit.css).
const boxOf = group => group.querySelector(':scope > .hk-sub-rows');
// A group's data-open follows its toggle's aria-expanded, whoever turns it, a press or the app
// drawing it open or shut, before the frame is drawn (kit.css shows the sub-rows by it: :has() over
// the toggle made a press work out the list's rows' style again, H7).
// The app turning it against a fold under way (opening one that folds, closing one that unfolds) ends
// the fold, so it shows as it is drawn.
const openOf = toggle => {
    const group = toggle.closest('.hk-row-group'), open = toggle.getAttribute('aria-expanded') === 'true';
    if (!group) return;
    if (group.hasAttribute(open ? 'data-folding' : 'data-hk-unfolding')) { settle(group); group.removeAttribute('data-hk-unfolding'); }
    group.toggleAttribute('data-open', open);
};
const toggles = n => (n.matches('.hk-row-toggle') ? [n] : n.querySelectorAll('.hk-row-toggle'));
// A list holding a row that opens is marked data-hk-sub-rows while it does (kit.css ends its rows
// 24 in by it: :has(.hk-row-toggle) over the list was tried again for each row a press showed, most
// of the press's style, H7).
const listOf = n => n.closest('hk-picks, .hk-list');
const marked = list => list?.toggleAttribute('data-hk-sub-rows', !!list.querySelector('.hk-row-toggle'));
const found = t => { openOf(t); const list = listOf(t); if (list && !list.hasAttribute('data-hk-sub-rows')) marked(list); };
// A row, card or cover is marked data-hk-picked while a tick box in it is ticked, and a list holding
// one data-hk-any-picked, whoever ticks it, before the frame is drawn (kit.css tints the row and shows
// every box by them: any :has() over aria-checked made each press work out the whole list's style
// again, H7, kit/measure/check-cost.mjs).
const items = '.hk-row, .hk-card, .hk-cover-card';
const boxes = n => (n.matches('.hk-check') ? [n] : n.querySelectorAll('.hk-check'));
const pickedIn = item => item?.toggleAttribute('data-hk-picked', !!item.querySelector('.hk-check[aria-checked="true"]'));
const anyPicked = picks => picks?.toggleAttribute('data-hk-any-picked', !!picks.querySelector('[data-hk-picked]'));
new MutationObserver(records => {
    const lists = new Set();
    for (const r of records) {
        if (r.type === 'attributes') {
            if (r.target.matches('.hk-row-toggle')) openOf(r.target);
            else if (r.target.matches('.hk-check')) { pickedIn(r.target.closest(items)); lists.add(r.target.closest('hk-picks')); }
            continue;
        }
        for (const n of r.addedNodes) if (n instanceof Element) {
            for (const t of toggles(n)) found(t);
            for (const b of boxes(n)) { pickedIn(b.closest(items)); lists.add(b.closest('hk-picks')); }
            // Sub-rows written in after the press, while their group waits for them: unfolded now.
            if (n.matches('.hk-sub-rows') && n.parentElement?.matches('.hk-row-group[data-hk-unfolding][data-open]') && !folds.has(n.parentElement)) unfold(n.parentElement, n);
        }
        if (!(r.target instanceof Element)) continue;
        const gone = [...r.removedNodes].filter(n => n instanceof Element);
        if (gone.some(n => toggles(n).length)) marked(listOf(r.target));
        if (gone.some(n => boxes(n).length)) { pickedIn(r.target.closest(items)); lists.add(r.target.closest('hk-picks')); }
    }
    for (const l of lists) anyPicked(l);
}).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-expanded', 'aria-checked'] });
for (const t of document.querySelectorAll('.hk-row-toggle')) found(t);
for (const b of document.querySelectorAll('.hk-check')) pickedIn(b.closest(items));
for (const l of document.querySelectorAll('hk-picks')) anyPicked(l);

const mainList = () => document.querySelector('hk-picks[main]');

// A question in a selection bar takes Esc before the list does: it is the topmost thing open.
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || topLayer()) return;
    const bar = document.querySelector('hk-selection-bar[data-asking]');
    if (bar) { e.preventDefault(); bar.stopAsking(true); }
});

// Ctrl+A ticks every row of the main list shown, Esc none; neither while typing, nor while a menu,
// panel or dialog is open (Esc closes that first: layers.js spends it).
addEventListener('keydown', e => {
    const list = mainList();
    if (!list || typing(e.target) || topLayer() || e.defaultPrevented) return;
    if (e.key === 'a' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) { e.preventDefault(); list.pickAll(); }
    else if (e.key === 'Escape' && list.value.length) { e.preventDefault(); list.pickNone(); }
});

// --- The pick menu: a ⌄ beside the head row's tick box (button.hk-pick-menu, data-menu naming an
// hk-menu of the app's) opens All, None and Invert, which the kit writes first, then under a line
// the app's own rules: each a button data-rule="word", picking the rows shown whose data-rules holds
// that word, and only them. Each is greyed with its reason where it would change nothing: All with
// every row picked, None with none, a rule naming no row shown (the app's words in data-none, if
// any). The box beside it keeps its click. -------------------------------------------------------

const ways = [
    { id: 'all', words: 'All', act: l => l.pickAll(), idle: l => l.keys.every(k => l.picked.has(k)), why: 'Every row is picked' },
    { id: 'none', words: 'None', act: l => l.pickNone(), idle: l => l.value.length === 0, why: 'No row is picked' },
    { id: 'invert', words: 'Invert', act: l => l.pickInvert(), idle: () => false },
];
/** The list a pick menu was last opened for. */
let pickingIn = null;

/** The kit's three first in the app's menu, and the line under them while the app has rules. */
function needWays(menu) {
    if (!menu.querySelector(':scope > [data-picks]')) {
        menu.insertAdjacentHTML('afterbegin', ways.map(w => `<button data-picks="${w.id}">${w.words}</button>`).join(''));
        menu.addEventListener('click', e => {
            const item = e.target instanceof Element && e.target.closest('button[data-picks], button[data-rule]');
            if (!item || !pickingIn) return;
            if (item.dataset.picks) ways.find(w => w.id === item.dataset.picks).act(pickingIn);
            else pickingIn.set(pickingIn.keysOf(item.dataset.rule));
        });
    }
    const line = menu.querySelector(':scope > hr[data-picks-line]'), rules = menu.querySelector('[data-rule]');
    if (rules && !line) [...menu.querySelectorAll(':scope > [data-picks]')].at(-1).insertAdjacentHTML('afterend', '<hr data-picks-line>');
    else if (!rules && line) line.remove();
    menu.sync?.();
}

/** Each item greyed, or not, for the list as it stands. */
function fillWays(menu, list) {
    pickingIn = list;
    needWays(menu);
    const set = (b, why) => { if (why) { b.setAttribute('aria-disabled', 'true'); b.dataset.tip = why; } else { b.removeAttribute('aria-disabled'); delete b.dataset.tip; } };
    for (const b of menu.querySelectorAll('[data-picks]')) { const w = ways.find(x => x.id === b.dataset.picks); set(b, w.idle(list) && w.why); }
    for (const b of menu.querySelectorAll('[data-rule]')) set(b, !list.keysOf(b.dataset.rule).length && (b.dataset.none || 'No row shown is one'));
}

// In the capture phase: the menu is filled for this list before layers.js opens it.
document.addEventListener('click', e => {
    const opener = e.target instanceof Element && e.target.closest('.hk-pick-menu');
    const list = opener?.closest('hk-picks'), menu = opener && document.getElementById(opener.dataset.menu ?? '');
    if (list && menu) fillWays(menu, list);
}, true);

/**
 * <hk-selection-bar for="list-id">…</hk-selection-bar>: what acts on the rows picked, shown while
 * any are (H6, chikari's D6). Its content is the app's: first a text with data-count="Selected {n}
 * / {all}" (data-count-one for one), filled with the count — {n} the rows picked, the one figure in
 * full ink and bold, {all} the rows the list holds, shown or not — each form as wide as its longest
 * so nothing moves as the count changes; then a button with data-pick-none (*Clear*, if it has no
 * content), which leaves picking, as Esc does; then the actions. It floats at the window's foot.
 * Picking every row is the head's tick box, or Ctrl+A.
 *
 * An action that asks first carries data-ask="Delete {n} series?" (and data-ask-one), and stands
 * last: its press puts the question in the bar's place — the question at its start, *Cancel*, then
 * the action again where it stood, the bar no narrower — and only the second press acts: the button
 * says `confirm` with its `value`. Cancel, Esc, or the picks changing meanwhile leave the question
 * unanswered.
 *
 * A field standing in the bar (an hk-number, made small by the bar; icon="score" its star): Enter on
 * a number says `confirm` from the field, `detail.value` the number, for the app to act on every row
 * picked; the field is then emptied, focus kept in it. Enter on nothing says nothing past the bar.
 * Esc empties it, and on an empty field picks none, as Esc anywhere in the bar does. An action
 * opening a menu is the kit's menu (data-menu), which opens above the bar; its ⌄ turns up there.
 */
class HkSelectionBar extends HTMLElement {
    static observedAttributes = ['for'];
    connectedCallback() {
        if (!this.ready) {
            this.ready = true;
            this.setAttribute('role', 'toolbar');
            for (const b of this.querySelectorAll('[data-pick-none]')) {
                if (!b.innerHTML.trim()) b.textContent = 'Clear';
                b.setAttribute('aria-keyshortcuts', 'Escape');
            }
            // A field standing in the bar is small: the bar picks the option.
            for (const f of this.querySelectorAll('hk-number')) f.classList.add('small');
            // Its Enter, heard first here: on nothing it goes no further; on a number it goes on to
            // the app, and the field is emptied after, focus kept in it.
            this.addEventListener('confirm', e => {
                const field = this.fieldOf(e.target);
                if (!field) return;
                if (e.detail.value == null) { e.stopPropagation(); queueMicrotask(() => field.querySelector('input')?.focus()); return; }
                queueMicrotask(() => { this.empty(field); field.querySelector('input')?.focus(); });
            }, true);
            this.addEventListener('keydown', e => {
                const field = e.key === 'Escape' && this.fieldOf(e.target);
                if (!field) return;
                e.preventDefault(); e.stopPropagation();
                const input = field.querySelector('input');
                if (input?.value.trim() || field.value != null) this.empty(field);
                else this.list()?.pickNone();
            }, true);
            this.addEventListener('click', e => {
                const list = this.list();
                const b = e.target instanceof Element && e.target.closest('button');
                if (!list || !b || b.getAttribute('aria-disabled') === 'true') return;
                if (b.hasAttribute('data-pick-none')) list.pickNone();
                else if (b.hasAttribute('data-ask')) this.ask(b, e.detail > 0);
                else if (b.hasAttribute('data-hk-answer')) this.answer();
                else if (b.hasAttribute('data-hk-cancel')) this.stopAsking(true);
            });
        }
        this.sync();
    }

    /** The field standing in the bar that `t` is in, if any. */
    fieldOf(t) { const f = t instanceof Element && t.closest('hk-number'); return f && this.contains(f) && !f.closest('.hk-bar-question') ? f : null; }
    /** A field emptied, saying nothing: what was typed is let go, not kept. */
    empty(field) {
        const input = field.querySelector('input');
        if (input) input.value = '';
        field.value = null;
        field.sync?.();
    }

    /** Asks before `b` acts, in the bar's own place: the question at its start, the action again where it stood. */
    ask(b, byPointer) {
        const n = this.list()?.value.length ?? 0;
        this.style.minWidth = `${this.getBoundingClientRect().width}px`;
        this.asking = { button: b, n };
        const box = document.createElement('span');
        box.className = 'hk-bar-question';
        box.innerHTML = `<span class="hk-bar-ask">${withCount(n === 1 && b.dataset.askOne ? b.dataset.askOne : b.dataset.ask, n)}</span><button class="hk-button small flat" data-hk-cancel>Cancel</button><button class="hk-button small primary" data-hk-answer></button>`;
        const yes = box.lastElementChild;
        yes.innerHTML = b.innerHTML;
        if (b.classList.contains('danger')) yes.classList.add('danger');
        this.append(box);
        this.setAttribute('data-asking', '');
        const cancel = box.querySelector('[data-hk-cancel]');
        if (byPointer) quietFocus(cancel); else cancel.focus();
    }
    /**
     * Leaves the question unanswered; focus back on the action that asked, if the bar is still there:
     * quiet, as focus put back always is, its ring at the next key.
     */
    stopAsking(focusBack) {
        if (!this.asking) return;
        const { button } = this.asking;
        this.asking = null;
        this.querySelector(':scope > .hk-bar-question')?.remove();
        this.removeAttribute('data-asking');
        this.style.minWidth = '';
        if (focusBack && button.isConnected && !this.hidden) quietFocus(button);
    }
    answer() {
        const { button } = this.asking ?? {};
        if (!button) return;
        this.stopAsking(true);
        say(button, 'confirm', button.value);
    }
    attributeChangedCallback() { if (this.ready) this.sync(); }
    list() { const l = document.getElementById(this.getAttribute('for') ?? ''); return l instanceof HkPicks ? l : null; }

    sync(list = this.list()) {
        const n = list?.value.length ?? 0;
        if (this.asking && this.asking.n !== n) this.stopAsking(false);
        // Going while focus is in it (×, or an action done with the rows it acted on): focus back on
        // the list, never lost to the page.
        if (n === 0 && !this.hidden && this.contains(document.activeElement)) list?.keepFocus();
        if (this.hidden !== (n === 0)) this.hidden = n === 0;
        // Gone, what was typed in its field goes with it: it was for the rows picked then.
        if (n === 0) for (const f of this.querySelectorAll('hk-number')) if (this.fieldOf(f)) this.empty(f);
        if (!list) return;
        // The longest a count can be: every row shown. Each form drawn in one place, the one shown
        // seen, so the count is as wide as its longest (as hk-fit, with the figure in bold).
        const most = list.keys.length, all = list.held;
        for (const t of this.querySelectorAll('[data-count]')) {
            const form = c => withCount(c === 1 && t.dataset.countOne ? t.dataset.countOne : t.dataset.count, c, all);
            const shown = form(n), forms = [...new Set([form(1), form(most), shown])];
            let fit = t.querySelector(':scope > hk-fit');
            if (!fit) { fit = document.createElement('hk-fit'); t.replaceChildren(fit); }
            const drawn = forms.join('|') + '#' + shown;
            if (fit.dataset.hkForms === drawn) continue;
            fit.dataset.hkForms = drawn;
            fit.innerHTML = forms.map(v => `<span${v === shown ? ' class="hk-fit-shown"' : ' aria-hidden="true"'}>${v}</span>`).join('');
        }
    }
}

const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** The app's words with the count in them: {n} in bold, {all} as it is, figures in English form. */
function withCount(words, n, all = 0) {
    return escapeHtml(words ?? '').replaceAll('{all}', all.toLocaleString('en')).replaceAll('{n}', `<b>${n.toLocaleString('en')}</b>`);
}
define('hk-selection-bar', HkSelectionBar);
