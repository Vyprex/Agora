// A group folding its box away and opening it again, by FLIP (H7, C; the owner's word, 2026-11-25):
// the page laid out once, at the press, as with no motion; then only what is in the window moves, by
// what the compositor moves cheaply (rule 2): what follows the group by translate, the box uncovered
// or covered by a clip, top down. Its time is the group's transition (kit.css): --motion and --ease,
// 0 under Off. A list's sub-rows fold so (picks.js), and kit.html's groups of parts.
//
// The one who turns the group: closing, keeps its box shown while it folds (`data-folding`, which
// fold() sets too), so it is measured; opening, shows it at once. A group whose box comes only later
// is unfolded when it comes. A turn against a fold under way ends that fold first (settle).

/** A group → its fold's animations, while they run. */
export const folds = new WeakMap();
const timingOf = group => { const s = getComputedStyle(group); return { duration: parseFloat(s.transitionDuration) * 1000 || 0, easing: s.transitionTimingFunction }; };
/** The room the box takes: its height and its margins. */
const roomOf = box => { const s = getComputedStyle(box); return box.getBoundingClientRect().height + parseFloat(s.marginTop) + parseFloat(s.marginBottom); };
/** What follows the group that a fold of `h` shows: from the window's top to its foot and `h` past it. */
const below = (group, h) => {
    const rows = [];
    for (let n = group.nextElementSibling; n; n = n.nextElementSibling) {
        const r = n.getBoundingClientRect();
        if (r.top > innerHeight + h) break;
        if (r.bottom > 0) rows.push(n);
    }
    return rows;
};
const shut = 'inset(0 0 100% 0)', whole = 'inset(0 0 0% 0)';
/** A fold ended where it would end: its animations gone, its marks and margin with them. */
export function settle(group) {
    for (const a of folds.get(group) ?? []) a.cancel();
    folds.delete(group);
    group.removeAttribute('data-folding');
    group.style.marginBottom = '';
}
const played = (group, all) => all.at(-1).finished.then(() => { if (folds.get(group) === all) { settle(group); group.removeAttribute('data-hk-unfolding'); } }, () => {});
/** Opened: the box has its room at once; what follows slides down from where it was and the box is uncovered with it. */
export function unfold(group, box) {
    const timing = timingOf(group);
    if (!box) return; // written in later: unfolded then
    if (!timing.duration) { group.removeAttribute('data-hk-unfolding'); return; }
    const h = roomOf(box), all = below(group, h).map(r => r.animate({ translate: [`0 ${-h}px`, '0 0'] }, timing));
    all.push(box.animate({ clipPath: [shut, whole] }, timing));
    folds.set(group, all);
    played(group, all);
}
/** Closed: the box kept in the flow, the group's room taken back by a margin of minus its own, so the
    page is laid out at the press and the group not changed (its containment, its place); what follows
    slides up from where it was and the box is covered with it; at the end the box and the margin go
    together, and nothing below moves. */
export function fold(group, box) {
    group.setAttribute('data-folding', '');
    const timing = timingOf(group);
    if (!box || !timing.duration || !box.checkVisibility()) { settle(group); return; }
    const h = roomOf(box), rows = below(group, h);
    group.style.marginBottom = parseFloat(getComputedStyle(group).marginBottom) - h + 'px';
    const all = rows.map(r => r.animate({ translate: [`0 ${h}px`, '0 0'] }, timing));
    all.push(box.animate({ clipPath: [whole, shut] }, { ...timing, fill: 'forwards' }));
    folds.set(group, all);
    played(group, all);
}
