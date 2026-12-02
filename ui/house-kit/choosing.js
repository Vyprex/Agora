// One key model for a field over a list (INTERFACE.md, On the desktop, Keyboard; H5, item 21): the
// global search over what it finds, a menu's search over its facets, the stepper's search over its
// steps. The field keeps focus throughout: ↓ ↑ choose a row (data-hk-chosen, aria-selected too on a
// row that is an option; the field's aria-activedescendant naming it), scrolled into sight, never
// wrapping: ↓ stays on the last row, ↑ from the first goes back to the field with none chosen, where
// ↑ does nothing more. Enter acts on the chosen row; with none chosen it confirms the words, never
// acting on a row not chosen (the owner, 2026-11-23, item 13a): where the search has somewhere to
// go with them (the global search's own page) it goes there, else the field is left for what holds
// it, so typing no longer types, and ↓ ↑ Enter choose and act as in the field, ↑ from the first
// back into it. Typing still types, and starts over with none chosen, as does focus coming back
// into the field from outside the list. The pointer moving over a row chooses it, so one row alone
// is shaded.
//
// A row that takes keys of its own (a slider of one's own under a facet) takes focus as ↓ or ↑
// reaches it, none chosen; from it the part's own ↑ ↓ bring focus back, through its chooser.
//
//   chooseFrom(field, { within, controls, row, rows, act, confirm, leaveTo, takesFocus })
//     within      the element holding the rows, whose pointer moves are read
//     controls    the element the field's aria-controls names (within unless said)
//     row         a selector for a row, for the pointer
//     rows()      the rows shown, in their order
//     act(row)    what Enter does to a row
//     confirm()   Enter with none chosen: true where it went somewhere with the words (none by default)
//     leaveTo     what the field is left for where confirm went nowhere (within unless said): focus
//                 on it with no ring, the chosen row showing where one is
//     takesFocus  (row) => whether the row takes focus itself
// Wired once per field; it returns the field's chooser, { choose(row), chosen() }.

let ids = 0;

export function chooseFrom(field, { within, controls = within, row, rows, act, confirm = () => false, leaveTo = within, takesFocus = () => false }) {
    if (field.hkChooser) return field.hkChooser;
    const chosen = () => rows().find(r => r.hasAttribute('data-hk-chosen')) ?? null;
    // What names the chosen row: the field, and what it was left for while that has focus.
    const naming = () => (document.activeElement === leaveTo ? [field, leaveTo] : [field]);
    const choose = (to, { scroll = true } = {}) => {
        for (const r of within.querySelectorAll('[data-hk-chosen]')) if (r !== to) unmark(r);
        if (!to) { field.removeAttribute('aria-activedescendant'); leaveTo.removeAttribute('aria-activedescendant'); return; }
        to.id ||= `hk-chosen-${++ids}`;
        to.setAttribute('data-hk-chosen', '');
        if (to.getAttribute('role') === 'option') to.setAttribute('aria-selected', 'true');
        for (const n of naming()) n.setAttribute('aria-activedescendant', to.id);
        if (scroll) to.scrollIntoView({ block: 'nearest' });
    };
    // For a screen reader: a combobox over the rows, saying whether any are shown.
    const expanded = () => field.setAttribute('aria-expanded', String(rows().length > 0));
    field.setAttribute('role', 'combobox');
    field.setAttribute('aria-autocomplete', 'list');
    controls.id ||= `hk-choices-${++ids}`;
    field.setAttribute('aria-controls', controls.id);
    // The field left: focus on what holds it, with no ring while it has it (the chosen row shows
    // where one is), so typing types nowhere.
    const leave = () => {
        if (!leaveTo.hasAttribute('tabindex')) leaveTo.tabIndex = -1;
        leaveTo.setAttribute('data-hk-quiet', '');
        leaveTo.focus({ preventScroll: true });
    };
    leaveTo.addEventListener('blur', () => { leaveTo.removeAttribute('data-hk-quiet'); leaveTo.removeAttribute('aria-activedescendant'); });
    // ↓ ↑ Enter, in the field or from what it was left for.
    const keyed = (e, inField) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return;
        const list = rows();
        const at = list.findIndex(r => r.hasAttribute('data-hk-chosen'));
        if (e.key === 'Enter') {
            if (at >= 0) { e.preventDefault(); act(list[at]); return; }
            if (!inField) return;
            e.preventDefault();
            if (!confirm()) leave();
            return;
        }
        if (!list.length) return;
        e.preventDefault();
        const to = e.key === 'ArrowDown' ? list[Math.min(at + 1, list.length - 1)] : at > 0 ? list[at - 1] : null;
        if (!to && !inField) { field.focus({ preventScroll: true }); choose(null); return; }
        if (to && takesFocus(to)) { choose(null); to.focus(); return; }
        choose(to);
    };
    field.addEventListener('keydown', e => keyed(e, true));
    leaveTo.addEventListener('keydown', e => { if (e.target === leaveTo) keyed(e, false); });
    field.addEventListener('input', () => { choose(null); expanded(); });
    field.addEventListener('focus', e => { if (!within.contains(e.relatedTarget)) { choose(null); expanded(); } });
    within.addEventListener('pointermove', e => {
        const r = e.target instanceof Element && e.target.closest(row);
        if (r && within.contains(r) && !r.hasAttribute('data-hk-chosen') && !takesFocus(r)) choose(r, { scroll: false });
    });
    expanded();
    return (field.hkChooser = { choose, chosen });
}

function unmark(r) {
    r.removeAttribute('data-hk-chosen');
    if (r.getAttribute('role') === 'option') r.setAttribute('aria-selected', 'false');
}
