// The kit's catalogue: every part in INTERFACE.md's order, and the freedom each leaves a project.
// A project reads it to learn what it may pick; kit.html (the configurator) builds its pages and
// controls from it; the checks hold the kit to it (an option that changes nothing, or a class in
// kit.css that no option names, fails).
//
// A part: `id` (its page, kit.html#<id>), `name`, `group` (its tier the group's: a group of
// patterns holds patterns alone, each placing parts and owning no piece of its own, its CSS setting
// layout alone: INTERFACE.md, the screen patterns), `line` (where INTERFACE.md says it),
// `state` — 'built'; 'agreed', built when a project's screen needs it; or 'waiting', left until a
// project wants it, as no project shows it, `wants` naming that project where one is known — `options`,
// `content` (what a project fills in freely: words, how many, which), `fixed` (what no project
// changes), `classes` (the classes of its markup that no option names: what a project writes for
// the part itself, its pieces and the marks it sets on one of them, as .primary on a button), and
// `use`: how an app
// works with it beyond its markup (its keys, events, what a framework must leave to the kit);
// `places`: the parts it places (INTERFACE.md, The house kit 2 and 4), each `{ part, picks, marks,
// where, needs }` — the part's id, the options it picks of it in the ids the address uses
// (`{ small: 'on' }`), the marks it sets where they are content (`.flat`), where it stands in a few
// words, and `needs` as an option's (listed only with those picked); `holds`: where in it the app
// puts its own, `{ in: a selector, says }` (a dialog's body). web/test/placed.mjs reads both in Chrome.
// `loading` below says how an app loads the kit.
//
// `internal` below names the classes the kit's own scripts put in place, which a project never
// writes. Every class in kit.css is an option's (in its `how`), a part's or internal; one that is
// none fails (web/test/catalogue.test.mjs).
//
// An option: `id` (its key in the address, kept when its name changes, so links keep working),
// `name` (what changes on the stage, in everyday words), `says` (one plain line of what it does,
// shown under its control), `group` (the heading it stands under on the configurator's side, the
// groups in the order the part reads, top to bottom, as are the options in a group; an option not
// built yet stands last whatever its group), `values` (each `{ id, name, how }`, its name the
// result, `how` the class, attribute or custom property that switches it on) or `onoff: true` with
// its own `how`, `default`, and `state` as a part's (on the option or on one value), `needs`
// (`{ option: [values] }`: shown only with those) and `why` (the house's reason when it is not
// shown; one per option needed, or one for all); a value may have its own `needs` and `why`
// (whyNotValue). needsOf and needsOfValue list every condition unmet.
//
// An option may instead be an order of the app's own content (INTERFACE.md, What each part may
// vary: the project's, in its markup, a kit default where it writes none): `order` its items, each
// `{ id, name }`, and `howOf(ids)` the markup for some of them in an order. Its values are every
// choice of them in every order, each id its items' ids joined by "-" ("none" for none), so the
// address names any of them; the configurator shows it as rows to drag and switch, not a list.

/** The catalogue's tiers (INTERFACE.md, the house kit): the look, the parts (the behaviour's among
 *  them) and the patterns, which place parts. A pattern's group holds patterns alone. */
export const tiers = [
    { id: 'look', name: 'The look' },
    { id: 'part', name: 'Parts' },
    { id: 'pattern', name: 'Patterns' },
];
/** The groups, by what a part is for, each in one tier, a tier's groups together and the tiers in
 *  their order: the configurator's parts column lists them, each heading its `icon` (icons.js) and
 *  the group's built parts; what is not built stands under Not built yet, whatever its group. */
export const groups = [
    { id: 'look', name: 'The look', tier: 'look', icon: 'the-look' },
    { id: 'controls', name: 'Controls', tier: 'part', icon: 'controls' },
    { id: 'layers', name: 'Menus, panels and dialogs', tier: 'part', icon: 'layers' },
    { id: 'lists', name: 'Lists', tier: 'part', icon: 'lists' },
    { id: 'messages', name: 'Messages and states', tier: 'part', icon: 'messages' },
    { id: 'content', name: 'Content', tier: 'part', icon: 'content' },
    { id: 'settings', name: 'Settings', tier: 'part', icon: 'settings' },
    { id: 'moving', name: 'Moving around and the bars', tier: 'part', icon: 'moving-around' },
    { id: 'patterns', name: 'Patterns', tier: 'pattern', icon: 'patterns' },
];

const built = 'built';
/** Agreed in INTERFACE.md, built when a project's screen needs it (STATUS § Next, the 2026-11-12 plan). */
const agreed = () => ({ state: 'agreed' });
/** Left until a project wants it (the owner's word, 2026-11-10): no project shows it, so nothing to measure. */
const waiting = wants => ({ state: 'waiting', ...(wants ? { wants } : {}) });

// The top bar's ways below its least, and the stage's icons at its end in the bar's order (the
// shell's options; topbar.js).
// The list's kinds but the one in a layer, a list over the screen: no head row, picking, filters
// or columns.
const notLayer = ['page', 'box', 'cards', 'covers'];
const shellWays = [{ id: 'words', name: 'The places\' words' }, { id: 'more', name: 'Icons into More' }, { id: 'search', name: 'The search into an icon' }];
const shellIcons = [{ id: 'bell', name: 'New chapters' }, { id: 'downloads', name: 'Downloads' }, { id: 'settings', name: 'Settings' }];
const withMore = orderIds(shellWays.map(w => w.id)).filter(id => id.split('-').includes('more'));
/** The bell's count on the stage of the top bar, the rail and the shell alike. */
const stageCount = { id: 'count', name: 'The bell\'s count', says: 'On the stage only, the app\'s own content: how many new chapters the bell counts.', group: 'On the stage only', default: '19', values: [
    { id: 'none', name: 'None' }, { id: '3', name: '3' }, { id: '19', name: '19' }, { id: '128', name: '128' }] };

export const parts = [
    // --- The look ---------------------------------------------------------------------------
    { id: 'themes', name: 'Themes', group: 'look', state: built, line: 'The look',
        content: 'The presets the owner keeps: any number, each a name, a background and an accent.',
        fixed: ['Eight shipped presets, Midnight Blue first', 'Every other colour derived from the two', 'Restore the shipped presets', 'Painted before the first frame'] },
    { id: 'colours', name: 'Colours', group: 'look', state: built, line: 'The look',
        fixed: ['Surfaces neutral grey steps, never tinted', 'The accent marks what to act on, never a surface', 'Contrast floors: text 8:1, muted, accent and status 4.5:1, faint and outlines 3:1', 'Status colours for statuses alone',
            'A score\'s gold (--score) for a rating\'s figure and its star alone, at the status colours\' floor'] },
    { id: 'type', name: 'Type', group: 'look', state: built, line: 'The look',
        classes: ['hk-title', 'hk-heading', 'hk-note', 'hk-faint', 'hk-ink', 'hk-figure', 'hk-figures'],
        use: ['.hk-title a screen\'s heading, .hk-heading a section\'s; .hk-secondary a grey line in the body\'s size less one, .hk-note small and grey; .hk-faint the faint ink, for what is read last beside what matters (a date in a row); .hk-ink full ink, over a row\'s grey figures and over .hk-secondary\'s or .hk-note\'s grey (their size kept), for the one line that moves among grey ones (the chapter downloading); .hk-figure the one large number; .hk-figures figures of one width.'],
        fixed: ['The system font', 'Sizes 11 to 34 on one scale', 'Figures of one width wherever they change', 'A title on two lines split evenly'] },
    { id: 'space', name: 'Space and radii', group: 'look', state: built, line: 'The look',
        fixed: ['Seven steps of space, 4 to 48', 'Large cards 18, controls 12, small parts 8'] },
    { id: 'motion', name: 'Motion', group: 'look', state: built, line: 'The look',
        content: 'The app\'s own kinds beside the kit\'s, each with its switch.',
        fixed: ['One setting, Off · Fast · Normal · Slow', 'A switch for each kind: slides, fades, unfolds, loading', 'Off overrides every switch',
            'Starts at Off where the system asks for reduced motion, until one is chosen'] },
    { id: 'icons', name: 'Icons and signs', group: 'look', state: built, line: 'Icons and signs',
        fixed: ['Lucide, stroke 1.8, round ends', 'One icon, one meaning, in every app', 'A sign on the open side of its words',
            'In a line of words their size a step up, 15 beside 13 px, 14 beside 12, in their colour, before them'],
        classes: ['hk-icon'],
        use: ['iconSvg(name) from icons.js gives an icon as markup, for a framework that writes markup; fillIcons(root) draws each <svg data-icon="<name>"> under root, its classes kept. An icon stands in a kit part as the part\'s own svg.hk-icon, never wrapped in another element.'] },

    // --- Controls ---------------------------------------------------------------------------
    { id: 'tick-boxes', name: 'Tick boxes', group: 'controls', state: built, line: 'Which control for what, 1',
        content: 'Whether it is ticked, unticked or some of a set (aria-checked true, false, mixed); where it stands: in a control that is pressed as a whole (.hk-in-control: a chip with a picture), beside a heading (.hk-on-heading: a group\'s pick-all), on a picture (.hk-on-picture: a cover\'s).',
        fixed: ['Only to pick rows of a list, or several of a set in one answer', 'Never for a setting',
            'In a control, the state of what holds it: its edge in ink under the pointer with it, ticked in the accent while it is pressed, whatever the control\'s tint',
            'Beside a heading, on the heading\'s letters: its foot on their baseline, raised by its half less half their capitals',
            'On a picture, a dark ground and a white edge; ticked, the accent', 'Ticked, its tick grows in from 0.6 in 120; unticked, it goes at once'],
        classes: ['hk-check', 'hk-tick', 'hk-some', 'hk-in-control', 'hk-on-heading', 'hk-on-picture'],
        use: ['In a control: <span class="hk-check hk-in-control" aria-hidden="true"> holding the tick icon, first in the control, which carries aria-pressed; hk-chips draws it in a chip with a picture.',
            'Beside a heading: <button class="hk-check hk-on-heading" role="checkbox"> before the heading, in a line set on the baseline (a group\'s .hk-group-head).',
            'On a picture: <button class="hk-check hk-on-picture" role="checkbox"> in the .hk-cover, after the picture.'] },
    { id: 'switch', name: 'Switch', group: 'controls', state: built, line: 'Which control for what, 2',
        content: 'Its words.',
        fixed: ['Applies at once', 'Its words toggle it, never the space around them', 'The reset arrow on its open side while off its default'] },
    { id: 'pills', name: 'Pills', group: 'controls', state: built, line: 'Which control for what, 3',
        content: 'The choices and their words, as many as fit one line at the narrowest width.',
        fixed: ['The chosen pill grey unless the project says why the accent', 'Nothing moves when another is chosen but its ground, which slides there (joined in one bar; apart, it fades)'],
        options: [
            { id: 'look', name: 'Pill style', says: 'One shared grey bar, or apart with the chosen filled.', group: 'Shape', default: 'joined', values: [
                { id: 'joined', name: 'Joined in one bar', how: 'hk-segmented' },
                { id: 'apart', name: 'Separate pills', how: 'hk-segmented.hk-apart' }] },
            { id: 'widths', name: 'Pill widths', says: 'All as wide as the longest word, or each its own.', group: 'Shape', default: 'one', values: [
                { id: 'one', name: 'All as wide as the longest', how: 'hk-segmented' },
                { id: 'own', name: 'Each fits its word', how: '.hk-own-widths' }],
                needs: { look: ['joined'], icons: ['off'] }, why: { look: 'pills apart are each their own word\'s width', icons: 'icon pills are each 34 wide' } },
            { id: 'icons', name: 'Icons instead of words', says: 'An icon in each pill, its word in a tooltip.', group: 'Shape', onoff: true, default: 'off', how: 'hk-segmented.hk-icons, each button\'s aria-label its tooltip',
                needs: { look: ['joined'] }, why: 'built so far on the joined ground (a list\'s view switch)' },
            { id: 'count', name: 'Count in each pill', says: 'A number after each pill\'s word: how many it shows.', group: 'In each pill', onoff: true, default: 'off', how: '.hk-count in each pill, --hk-count-digits on the row',
                needs: { icons: ['off'] }, why: 'a count stands after a pill\'s word' },
            { id: 'swatch', name: 'Colour dot in each pill', says: 'A dot of colour before each pill\'s word.', group: 'In each pill', onoff: true, default: 'off', how: '.hk-swatch in each pill, --hk-swatch on it',
                needs: { icons: ['off'] }, why: 'a swatch stands before a pill\'s word' },
        ] },
    { id: 'cycle', name: 'Cycle button', group: 'controls', state: built, line: 'Which control for what, 4',
        content: 'Its two modes and its label.',
        fixed: ['As wide as its longest mode, so a press never resizes it', 'Its words cross-fade in 120 as the mode changes'] },
    { id: 'chips', name: 'Chips', group: 'controls', state: built, line: 'Which control for what, 5',
        content: 'The set and its words; a chip that opens a menu (data-menu: its words a .hk-chip-text, then the ⌄), chosen with no toggle in it (.hk-chosen: a filter set, its ⌄\'s room left to the × beside it), or its icon alone (.hk-icon-only: More).',
        fixed: ['A chosen chip marked in the accent, unless choosing it removes the thing: then the danger red\'s tint (hk-chips.danger)'],
        classes: ['hk-chip-text', 'hk-chosen', 'hk-icon-only'],
        use: ['A chip that opens a menu: <button class="hk-chip" data-menu="<the menu\'s id>"><span class="hk-chip-text">…</span> then the opens-here icon; .hk-chosen on it while what the menu picked is set. hk-filter draws these, and More as the icon alone (.hk-icon-only).'],
        options: [
            { id: 'count', name: 'Count on each chip', says: 'A number after each chip\'s word.', group: 'In each chip', onoff: true, default: 'off', ...waiting() },
            { id: 'swatch', name: 'Colour dot on each chip', says: 'A dot of colour before each chip\'s word.', group: 'In each chip', onoff: true, default: 'off', ...waiting() },
            { id: 'picture', name: 'Picture and tick on each chip', says: 'A small picture on each chip, ticked while it is chosen.', group: 'In each chip', onoff: true, default: 'off',
                how: 'an img.hk-picture (alt="") and a <span> of its title in each chip\'s button; hk-chips draws the tick box before the picture, ticked while the chip is chosen, a press anywhere on the chip ticking it. 280 at most, the title cut with …; hk-chips.danger where ticking removes the thing' },
        ],
        places: [
            { part: 'tick-boxes', marks: ['.hk-in-control'], where: 'first in a chip with a picture, ticked while it is chosen', needs: { picture: ['on'] } },
            { part: 'badge', marks: ['.hk-on-icon'], where: 'on More\'s icon: how many of its filters are set' }] },
    { id: 'menu', name: 'Menu', group: 'controls', state: built, line: 'Which control for what, 6',
        content: 'Its items, and the actions on a row.',
        fixed: ['Opened from a button showing the current value', 'The current item shaded, no tick', 'A sort menu: the sorts, then the two orders of the one chosen', 'A sort picked comes in its own order; the current one picked again stays', 'Opens where there is room'],
        classes: ['hk-menu-head', 'hk-sort-sign', 'danger'],
        use: [
            'A facet\'s count: the .hk-count last in it, its figure the app\'s (what picking it would leave); the menu sets --hk-count-digits (2 when not set) to the most figures a count can have, so the facets\' words keep one room whatever the counts. A count of 0: the facet aria-disabled="true" with its reason in data-tip ("Picked, it would leave no series"), unless it is picked or left out, so it can still be taken off; a facet left out keeps its count.',
            'Three states (facets="three"): the words of each facet bare text, as in the others (the kit strikes them, never moves them); the grey line at the head says the rule and the second press ("A series has every genre ticked and none crossed out · press again to leave one out"): a hidden second press is found by being told.',
            'In a menu of one of many, a button with no data-value is an action beside the choices, under an <hr> (Remove from library under the statuses): it closes the menu and changes no value.',
            'A field over the facets: what it finds the app writes into the .hk-menu-list under it, the picked first, then as many as it gives; a grey line there (what to type, nothing found, how many more) is a p.hk-menu-head in that .hk-menu-list, after the facets.',
        ],
        options: [
            { id: 'facets', name: 'What it is for', says: 'Choices of one of many; ways to sort, then the two directions of the chosen; or a filter\'s choices, opened from its chip over a list.', group: 'What it is for', default: 'none', values: [
                { id: 'none', name: 'Choices', how: 'hk-menu, its items buttons with data-value; its button the value, then ⌄' },
                { id: 'sort', name: 'Sorts', how: 'hk-menu[order], data-first on an item; data-orders its two orders\' words, its own first (else Ascending and Descending; one word, one order); its button a .hk-sort-sign, the value, then ⌄' },
                { id: 'one', name: 'Filter, pick one', how: 'hk-menu[facets="one"] opened from an hk-filter: a pick closes it' },
                { id: 'several', name: 'Filter, pick several', how: 'hk-menu[facets="several"] opened from an hk-filter: it stays open' },
                { id: 'three', name: 'Filter, pick or leave out', how: 'hk-menu[facets="three"] opened from an hk-filter: a press goes off → ticked → left out → off, the menu open; `out` the left out, change saying { in, out }; its grey line says the rule and the second press' }] },
            { id: 'columns', name: 'Choices in columns', says: 'A long set of choices laid out in two columns.', group: 'The choices', onoff: true, default: 'off', how: '.hk-menu-columns around the facets, --hk-menu-columns its count (2)',
                needs: { facets: ['several', 'three'] }, why: 'columns hold several picked at once' },
            { id: 'field', name: 'Search field over the choices', says: 'A field at the top finds a choice in a long set.', group: 'The choices', onoff: true, default: 'off', how: 'label.hk-search first in the menu, the facets found in a .hk-menu-list under it; the menu --hk-menu-width (254). The field keeps focus, a field over a list: ↓ ↑ choose a facet, never wrapping, Enter picks it; with none chosen Enter leaves the field for the menu, open, ↓ ↑ choosing still',
                needs: { facets: ['one', 'several', 'three'] }, why: 'a field finds facets in a set too long to list' },
            { id: 'own', name: 'Slider for a value of one\'s own', says: 'A slider under the choices for a value of one\'s own.', group: 'The choices', onoff: true, default: 'off',
                how: 'a facet button[data-own="{n}+ chapters"] holding only its .hk-count, then an hk-slider bare, set in by the menu\'s --hk-slider-inset; the menu writes the facet\'s words and value ("own:{n}") as the slider moves and says slide (detail: { value: n }) for the app to write the count; let go, it is picked and the menu stays open; the menu\'s value set to "own:{n}" moves the slider there',
                needs: { facets: ['one', 'several', 'three'] }, why: 'a value of one\'s own is a filter\'s, beside its facets' },
            { id: 'detail', name: 'Count at an item\'s end', says: 'A number at an item\'s end: how many it would leave.', group: 'Each item', onoff: true, default: 'off', how: '.hk-count last in the item',
                needs: { facets: ['one', 'several', 'three'] }, why: 'a count says what picking a facet would leave, so only a filter has one' },
        ],
        places: [
            { part: 'chips', marks: ['[data-menu]'], where: 'a filter\'s chip, opening the menu (hk-filter draws it)' },
            { part: 'chips', marks: ['.hk-icon-only'], where: 'More, the filter icon alone' },
            { part: 'search', picks: { shape: 'pill' }, where: 'over the choices, finding one', needs: { field: ['on'] } },
            { part: 'slider', marks: ['[bare]'], where: 'bare, under a choice of one\'s own', needs: { own: ['on'] } }] },
    { id: 'button', name: 'Button', group: 'controls', state: built, line: 'Which control for what, 7',
        content: 'Its words, and which button each is: plain, the main action (.primary), a minor action beside others (.quiet), one that destroys (.danger), an action in running text (.inline); on a raised bar, flat (.flat); on a tinted line, tinted (.tint); a quiet one in a heading\'s line, in See all\'s look (.hk-on-heading).',
        fixed: ['At most one filled accent button on a screen', 'Greyed, never hidden, saying why', 'A quiet button: its icon and words muted, no ground but under the pointer',
            'An action in running text: the accent, 600, the line\'s height, underlined under the pointer',
            'A flat button: no ground but under the pointer, its words in ink', 'A tinted button: the line\'s tint over its own ground',
            'A quiet button in a heading\'s line: 32 high, 14 px, under the pointer the strong hairline and full ink, as See all'],
        classes: ['hk-button', 'primary', 'quiet', 'danger', 'inline', 'flat', 'tint', 'hk-on-heading'],
        use: ['In a heading\'s line (a group\'s one action in a list in a layer): <button class="hk-button quiet hk-on-heading">, last in the .hk-group-head.'],
        options: [
            { id: 'small', name: 'Smaller size', says: 'A button 32 high, for the selection bar, among a list\'s tools and beside a row\'s small controls.', group: 'Size', onoff: true, default: 'off',
                how: '.hk-button.small' },
            { id: 'progress', name: 'Progress line along its foot', says: 'A button that also says how far: a line along its foot, its words at its start, a count of what is new.', group: 'How far', onoff: true, default: 'off',
                how: '.hk-button.hk-progress-button (.small in a row, .hk-fill as wide as its cell) with style="--value: <0–1>": its words in a span first, then an .hk-badge.small where something is new, then an icon; .new puts the line in the accent' },
            { id: 'fill', name: 'As wide as its column', says: 'A button as wide as the column it stands in, as a detail screen\'s main action and the one under it.', group: 'Size', onoff: true, default: 'off',
                how: '.hk-button.hk-fill: as wide as its cell, its words centred' },
            { id: 'cover', name: 'Cover above', says: 'On the stage only, what the app places: the cover large over the column, as a detail screen\'s; its width, 18 corners, the kit\'s deep shadow, and opening nothing, it keeps its size under the pointer.', group: 'On the stage only', onoff: true, default: 'off',
                how: '<div class="hk-cover"><div class="hk-cover-picture hk-large"><img alt=""></div></div>, as wide as what holds it', needs: { fill: ['on'] }, why: 'it stands over the column the buttons fill' },
            { id: 'library', name: 'In the library', says: 'On the stage only, the app\'s own state: the status picker at a button\'s size under the main action, + Bookmark until the thing is in the library, its status once it is, so nothing under it moves. Never a Bookmark button: the picker is the one way in.', group: 'On the stage only', onoff: true, default: 'off',
                how: 'hk-status.hk-fill.hk-large under the main action (40 high, 12 corners, 14 px), placeholder="Bookmark" and heading="Bookmark as"; value="" until the thing is in the library', needs: { fill: ['on'] }, why: 'it stands in the column the buttons fill' },
        ],
        use: ['The kit has one small size, 32 high: the small button, the small icon button and every control set in a row. The selection bar\'s, a state line\'s and a notice bar\'s buttons are .small (the bar\'s × .hk-icon-button.small), as is a button on one line with small controls elsewhere, never to fit more in.',
            'On the selection bar, a raised surface, every button but the main one is .flat; on a notice bar and a .warn state line every one is .tint, the line setting --hk-button-tint, a colour and its share (var(--warn) 14%), where its tint is not the accent\'s 12 %.',
            'A progress button names what it does in its aria-label (Read chapter 142, 3 new), its words being only figures; its --value is what is done, 0 to 1, the app\'s to set.',
            'An action in a sentence (Log in, where a line says what waits for it): button.hk-button.inline among the words, taking their size; one that goes somewhere is a link instead.'],
        places: [{ part: 'badge', marks: ['.small'], where: 'small, after its words: how many are new' }] },
    { id: 'icon-button', name: 'Icon button', group: 'controls', state: built, line: 'Which control for what, 8',
        fixed: ['A tooltip on the desktop', 'Lit as under the pointer while the screen it leads to is shown or what it opens is open',
            'A round icon button: the raised ground, its icon 14, full ink under the pointer'],
        classes: ['hk-icon-button', 'round', 'danger'],
        use: ['The selection bar\'s × is .small, as an icon button inside a row is; one standing in the place of what it gives way to (a row\'s end) is .small.round.',
            'Lit: the app sets aria-current="page" on one whose screen is shown; one opening a menu or panel (data-menu) is lit by the kit while it is open, its aria-haspopup and aria-expanded the kit\'s. A toggle\'s aria-expanded (a row\'s sub-rows) lights nothing.'],
        options: [
            { id: 'small', name: 'Smaller size', says: 'A smaller icon button, for actions inside a row.', group: 'Size', onoff: true, default: 'off', how: '.hk-icon-button.small' },
            { id: 'busy', name: 'Turning while busy', says: 'The icon turns while what it started is still running.', group: 'State', onoff: true, default: 'off', ...waiting() },
        ],
        places: [{ part: 'badge', marks: ['.hk-on-icon'], where: 'on its icon\'s corner: the bell\'s count' }] },
    { id: 'link', name: 'Link', group: 'controls', state: built, line: 'Which control for what, 9',
        fixed: ['In the accent, among grey words too', 'Underlined under the pointer', '↗ where it leaves the app',
            'See all alone in the quiet look: the muted grey with › 14, under the pointer the strong hairline and full ink; 32 high at a shelf\'s end and in a heading line, the whole width at a list\'s foot'],
        classes: ['hk-link', 'hk-see-all', 'hk-in-foot'],
        use: ['In a heading\'s line (a group\'s in a list in a layer): <a class="hk-see-all">, last in the .hk-group-head, at its own size.',
            'At a list\'s foot: <a class="hk-see-all hk-in-foot"> in the .hk-list-foot; the whole width, 40 high, its words in the middle, 13 px 600.'] },
    { id: 'slider', name: 'Slider', group: 'controls', state: built, line: 'Which control for what, 10',
        fixed: ['Its value beside it, typed when tapped, clamped, not snapped', 'The reset arrow on the value\'s open side',
            'Bare: the track alone, no value box and no reset arrow, where something beside it says the value'],
        use: ['Under a facet of one\'s own in a filter\'s menu: <hk-slider bare>, after its button[data-own]; the menu sets it in to the facets\' words by --hk-slider-inset (its padding, 0 by itself).'],
        options: [
            { id: 'ends', name: 'Words at both ends', says: 'A word at each end of the track, such as Slow and Fast.', group: 'Around the track', onoff: true, default: 'off', ...agreed() },
            { id: 'word', name: 'Value as a word', says: 'The value beside it said as a word, such as Medium, in place of a number.', group: 'Around the track', onoff: true, default: 'off',
                how: 'words="100:The end" names values (value:word, joined by |), the others their figures and unit, typed as before, a word too; stops="256:256 MB|512:512 MB|…" a slider of stops, its value the stop\'s own, shown not typed, stepped by ← and →. The value\'s room (.hk-slider-room) its longest word\'s, 64 at least' },
            { id: 'mark', name: 'Mark at the default', says: 'A small mark on the track where its default is.', group: 'Around the track', onoff: true, default: 'off',
                how: 'mark (with default): a line 2 × 10 in the faint grey across the track, the track over its middle, where the thumb stands at the default and under it there; for stops, at the default stop' },
        ],
        places: [{ part: 'icon-button', picks: { small: 'on' }, where: 'its reset arrow, on the value\'s open side' }] },
    { id: 'answers', name: 'Answer lines', group: 'controls', state: built, line: 'Which control for what, 11',
        content: 'The question\'s answers, their words and details; whether a press acts at once or picks one to confirm.',
        fixed: ['Full width, one height', 'A press acts at once and leaves no checked state; picked then confirmed, a radio group', 'The grey shade under the pointer, never the accent'],
        classes: ['hk-answers', 'hk-answer'],
        options: [
            { id: 'detail', name: 'Grey line of detail', says: 'A smaller grey line beside an answer\'s words, cut short where the line is.', group: 'The answers', onoff: true, default: 'off',
                how: 'an .hk-note after the answer\'s words' },
            { id: 'danger', name: 'One answer in red', says: 'An answer that destroys something, its words in the danger red.', group: 'The answers', onoff: true, default: 'off',
                how: '.hk-answer.danger' },
            { id: 'own', name: 'An answer of one\'s own', says: 'A last line holding its own controls, for an answer none of the others gives: a number to set, a search, or a status to pick.', group: 'The answers', onoff: true, default: 'off',
                how: '.hk-answer.hk-own (a group, last): its name first, an .hk-note inside it; then its words and small controls (hk-number.small and a small button that sets, greyed while what is typed is wrong, the detail saying why; or two .hk-search.hk-pill.small; or an hk-status value="" placeholder="Pick a status" with its own hk-menu, its change answering); nothing found an .hk-note after it' },
            { id: 'grid', name: 'Grid of pictures', says: 'The answers as a grid of pictures to choose among, two to a line.', group: 'The answers', onoff: true, default: 'off',
                how: '.hk-answers.hk-grid holding the answers, each an .hk-picture and an .hk-row-text (the title, then an .hk-note); grid-template-columns for an app\'s own grid' },
        ],
        places: [
            { part: 'button', picks: { small: 'on' }, where: 'in one\'s own answer, setting what is typed', needs: { own: ['on'] } },
            { part: 'field', picks: { number: 'on' }, marks: ['.small'], where: 'in one\'s own answer, a number to set', needs: { own: ['on'] } },
            { part: 'search', picks: { shape: 'pill', size: 'small' }, where: 'in one\'s own answer, a search', needs: { own: ['on'] } }] },
    { id: 'field', name: 'Field', group: 'controls', state: built, line: 'Which control for what, 12',
        fixed: ['Enter confirms, Esc leaves', 'A wrong value says why on its own line, fading in, its button greyed', 'Grey focus', 'Its caption does not take the caret'],
        classes: ['hk-field-row', 'hk-input'],
        options: [
            { id: 'number', name: 'Number with its unit', says: 'A number with its unit after it, typed or stepped by the ↑ and ↓ keys within its range.', group: 'What it takes', onoff: true, default: 'off',
                how: 'hk-number (min, max, step, decimals, unit, placeholder, label, required, icon: its own icon at its start, score the star); .small in a row, in an hk-selection-bar small by the bar' },
            { id: 'lines', name: 'Several lines', says: 'A taller field for text of several lines.', group: 'What it takes', onoff: true, default: 'off', ...agreed() },
            { id: 'mono', name: 'Code type', says: 'Letters of one width, for code or keys.', group: 'What it takes', onoff: true, default: 'off', ...agreed() },
        ],
        use: ["A number: hk-number, its value a number or null (empty, unless required); change for each value kept and each step, confirm on Enter, leave on Esc, never for a value a script sets. Its width is 80, 56 small; --hk-number-width where its figures and unit want more. The decimals it keeps are the step's unless decimals says; format (a property) writes the value otherwise; an app's own rounding stays its own (Manhwara's whole points for Asura)."],
        places: [
            { part: 'button', where: 'at its row\'s end, keeping what is typed' },
            { part: 'icon-button', picks: { small: 'on' }, where: 'its reset arrow, in its row' }] },
    { id: 'search', name: 'Search field', group: 'controls', state: built, line: 'What each part may vary, the search field',
        content: 'Its placeholder, saying what is searched; its width (300 in a list\'s tools); what the app does with the words.',
        fixed: ['Its × empties it and changes nothing else', 'Esc leaves it, the text kept', 'Grey focus'],
        classes: ['hk-search-clear'],
        options: [
            { id: 'shape', name: 'Shape', says: 'Rounded corners as other fields have, or round ends.', group: 'Shape and size', default: 'field', values: [
                { id: 'field', name: 'Box', how: 'label.hk-search' },
                { id: 'pill', name: 'Pill', how: 'label.hk-search.hk-pill' }] },
            { id: 'size', name: 'Size', says: 'Smaller, 32 high, on a line of small controls: beside a filter\'s chips, in one\'s own answer, in a list\'s head row; Large, 48 high, as the head of a dialog that searches.', group: 'Shape and size', default: 'standard', values: [
                { id: 'small', name: 'Smaller', how: '.hk-search.small', needs: { opens: ['off'] }, why: 'the field in the dialog is its head' },
                { id: 'standard', name: 'Standard', how: 'label.hk-search' },
                { id: 'large', name: 'Large', how: '.hk-search.hk-large' }] },
            { id: 'opens', name: 'Opens a dialog', says: 'Drawn as the field, it opens a dialog where the searching is done; a key sign at its end.', group: 'What it does', onoff: true, default: 'off',
                how: 'button.hk-search.hk-opens (.hk-pill for the pill) with data-dialog naming the dialog, aria-label, aria-keyshortcuts: svg.hk-icon data-icon="search", a <span> with its words, then kbd.hk-key-sign with its keys (Ctrl K)' },
        ] },
    { id: 'colour', name: 'Colour', group: 'controls', state: built, line: 'The parts every app has, a setting',
        places: [{ part: 'field', where: 'its value typed' }] },
    { id: 'progress', name: 'Progress and ranked bar', group: 'messages', state: built, line: 'The parts every app has, progress',
        fixed: ['A bar with no mark at its end', 'A ranked bar has nothing behind it'],
        classes: ['hk-progress', 'hk-rank', 'halted'],
        use: ['A ranked bar fills its share (--value) of the box it is in; the box\'s width is the app\'s (a row\'s column, say), never the bar\'s own.'] },
    { id: 'place-picker', name: 'Place picker', group: 'controls', state: built, line: 'What each part may vary, a place picker',
        fixed: ['Six places, top and bottom, each left, centre or right', 'The chosen one\'s mark in the accent: it is what is being placed'],
        use: ['hk-place value="bc" (tl tc tr bl bc br) with label or aria-labelledby, and default for its reset arrow; it builds its own six buttons, each named in its tooltip. A radio group: ← → move through the six, ↑ ↓ between top and bottom, each move choosing; change with detail.value. In a .hk-setting-row.hk-stacked its name (Bottom centre, also el.name) is written into the row\'s .hk-setting-value'] },
    { id: 'stepper', name: 'Stepper', group: 'controls', state: built, line: 'What each part may vary',
        fixed: ['An arrow with no step that way greyed, its tooltip saying why', 'The list under the middle, not over the screen: a pill search, the current row shaded as in a menu'],
        use: ['hk-stepper step="chapter" value="56" with el.items = [{ value, number, name, heading }] (heading by default Chapter 56): the arrows step through them, the middle opens them all with a search (placeholder, empty for its words; Find a chapter, No chapter matches by default), a field over a list (choosing.js): it keeps focus, ↓ ↑ choose a step, never wrapping, Enter picks it; with none chosen Enter leaves the field, the list open, ↓ ↑ choosing still; change with detail.value. On a raised card (--surface-high), as its shade under the pointer is --surface-low',
            'Without items the app keeps the place: heading, line, first and last; each arrow says step (detail.value -1 or 1), a click on the middle is the app\'s'],
        places: [
            { part: 'icon-button', where: 'its arrows, back and next' },
            { part: 'search', picks: { shape: 'pill' }, where: 'over its list, finding a step' },
            { part: 'scrollbar', where: 'its list\'s own scroll' }] },
    { id: 'tile', name: 'Tile', group: 'controls', ...waiting('Sonora and Ventura'), line: 'What each part may vary' },

    // --- Menus, panels and dialogs ----------------------------------------------------------
    { id: 'panel', name: 'Panel', group: 'layers', state: built, line: 'Stillness and layout',
        fixed: ['Esc, Back, a click outside close the topmost layer alone', 'Focus back to what opened it', 'Opens where there is room, never off the screen', 'Fits what it holds'],
        holds: { in: 'hk-popover > *', says: 'What it shows: the app\'s own (the bell\'s new chapters, More\'s rarer filters).' } },
    { id: 'dialog', name: 'Dialog', group: 'layers', state: built, line: 'The parts every app has, ask first',
        content: 'Its question, one sentence of what will happen; its button naming it.',
        fixed: ['Never OK', 'A layer over it closes first', 'Opens in a fade and a growth of 240; closes in a fade of 120 where it stood'],
        classes: ['hk-dialog', 'hk-dialog-body', 'hk-dialog-title', 'hk-dialog-actions'],
        options: [
            { id: 'close', name: 'Title with ×', says: 'A title line at the top, with a × that closes the dialog.', group: 'Its frame', onoff: true, default: 'off',
                how: '.hk-dialog-head holding the .hk-dialog-title, then button.hk-icon-button.small[data-close] (aria-label Close, the close icon), then where wanted p.hk-dialog-hint (aria-describedby); the × closes it as Cancel does, and focus starts past it. Its foot\'s reset, where it has one, the first .hk-button.quiet in .hk-dialog-actions, at the start' },
            { id: 'width', name: 'Wider dialog', says: 'A dialog 560 wide in place of 440, for wide content such as a table of keys.', group: 'Its frame', onoff: true, default: 'off',
                how: '.hk-dialog.hk-wide' },
            { id: 'top', name: 'At the top', says: 'The dialog 12 % of the window\'s height from its top, a column whose parts shorten as the window does, as a dialog that searches is.', group: 'Its frame', onoff: true, default: 'off',
                how: '.hk-dialog.hk-top: its children a column, each able to shrink (a list in a layer with its rows in their own scroll does); the dialog itself never scrolls' },
        ],
        places: [
            { part: 'icon-button', picks: { small: 'on' }, marks: ['[data-close]'], where: 'its ×, at the title\'s end', needs: { close: ['on'] } },
            { part: 'button', where: 'its buttons at its foot: the main one, the others plain or quiet, one that destroys in the danger red' }],
        holds: { in: '.hk-dialog > :not(.hk-dialog-head, .hk-dialog-actions)', says: 'Between its title and its buttons, what it asks or shows: the app\'s own (the key editor, a setting, a field).' } },
    { id: 'scrollbar', name: 'Scrollbar', group: 'layers', state: built, line: 'Stillness and layout',
        fixed: ['Never snaps a scroll'] },

    // --- The parts every app has ------------------------------------------------------------
    { id: 'list', name: 'List', group: 'lists', state: built, line: 'The parts every app has, a list of things',
        content: 'The heading\'s words, the columns and their widths (the title var(--hk-title), each other minmax(its floor, its width) in px), the rows\' words, the actions in the selection bar, the filters and their words.',
        fixed: [
            'Rows of one height in a list', 'A line at each row\'s top, none under the last',
            'As the list narrows, what gives way: the title\'s room past its longest title, the columns to their floors, the gaps toward 12 only as far as that brings a cut title whole, the title to its floor (200, or its longest title), the gaps to 12 to keep that floor, then a column hides',
            'A list whose rows open ends its rows 24 in, as its sub-rows',
            'Opened by its toggle, a row\'s sub-rows take their room at once, the rows below sliding down from where they stood and the box uncovered with them, in 240; closed, the rows slide back up over the box, then it goes',
            'The head row lower than a row, its names small, capital, faint',
            'Tick boxes 20, 12 from the list\'s edge, faint until hovered or one is ticked',
            'Shift-click, a drag over tick boxes, Ctrl+A, Esc', 'The selection bar at the window\'s foot: Selected 3 / 54, Clear, the actions, the buttons flat',
            'An action that must ask asks inside the bar, its confirm where it stood, the bar no narrower', 'A rating field stands in the bar: Enter rates every row picked', 'A menu from the bar opens above it', 'In a box, the wheel moves by whole rows; nothing snaps',
        ],
        classes: ['hk-list-title', 'hk-row', 'hk-group-title', 'hk-card-art',
            'hk-cover', 'hk-cover-picture', 'hk-cover-title', 'hk-corner', 'hk-bottom', 'hk-start', 'hk-sign', 'hk-state', 'hk-state-text', 'warn', 'hk-selection-count'],
        use: [
            'The rows are the app\'s: it writes them from its data, and hides or removes them to filter; picks of rows hidden or removed go quietly.',
            'Each row (card, cover card) carries its key in data-pick; hk-picks\' value is the picked keys, as strings — an app with numeric ids turns them back.',
            'hk-picks says change (detail.value) only for the owner\'s own acts, as an input does: a value set from a script says nothing, the app that set it knows.',
            'The bar: <hk-selection-bar for="<the list\'s id>" hidden>; first .hk-selection-count with data-count="Selected {n} / {all}" (the app\'s words; {n} the rows picked, drawn bold, {all} the rows the list holds, shown or not; data-count-one for one); then [data-pick-none], an .hk-button.inline (Clear filled in where empty), leaving picking as Esc does; then the actions, .hk-button.small.flat.',
            'An action that asks first: data-ask="Delete {n} series?", data-ask-one for one, and a value; it stands last, so its confirm comes where it stood. The bar asks inside itself, and its answer — the action pressed again — says confirm from that button, bubbling through the bar, detail.value the button\'s value: one listener on the bar tells the actions apart by it.',
            'A rating that stands in the bar: <hk-number icon="score" min="1" max="10" placeholder="1–10" label="…">, small by the bar. Enter on a number says confirm from the field (detail.value), for the app to rate every row picked and say so with Undo (say from layers.js); the bar then empties it, focus kept there. Enter on nothing says nothing past the bar; Esc empties it, and on an empty field picks none. An action opening a menu: data-menu, the opens-here icon last, which the bar turns up as its menu opens above.',
            'Sorting: hk-sort in the head row and hk-menu[order] both say sort (detail { value, order }); first="descending" (data-first on a menu item) where a sort starts newest or largest first.',
            'Sub-rows: the toggle carries aria-expanded, aria-controls naming its box, its aria-label for the state it is in and data-other-label for the other; a row with nothing to open keeps the column with an empty cell. The box holds .hk-scroll-area > .hk-list with its own --hk-columns, then hk-scrollbar. A click is the kit\'s: it turns aria-expanded, swaps the labels and says change from the toggle, detail.value true when opened. The app answers change, not the click: one that draws the sub-rows only when open draws them then, and a framework setting aria-expanded after its render sets the same value.',
            `A status picker: <hk-status class="hk-fill" menu="<the menu's id>" value="reading">, one hk-menu value="" for every picker on the screen. Its statuses' colours are the app's (a category's own hues, INTERFACE.md), on each item as --hk-swatch, the kit's var(--good), var(--warn) and var(--danger) among them; none, grey. The menu opens with the picker's value; a status picked says change from the picker (detail.value), never from the menu, and the app saves it; the action under the hairline (value="remove") says confirm from the picker, detail.value its value, the picker keeping its status until the app removes the thing or sets value. With no status yet (one's own answer, H4; a thing not in the library, H5), value="" and a placeholder, said in grey after a + the kit draws in the dot's place; heading="<the app's words>" (Bookmark as) heads the menu opened from it, which then shows no action under the statuses, there being nothing to act on. A thing that may join the library shows the picker wherever its status would show, placeholder="Bookmark" and heading="Bookmark as" until it is in, never a Bookmark button: one way in. On a cover: class="hk-corner hk-start" in its .hk-cover, as a chip; with no status, the kit showing it only under the pointer, on the card's focus or while its menu is open. At a button's size, class="hk-fill hk-large" (40 high, 12 corners, 14 px): in a detail screen's first column, under the main action.`,
            'A greyed action, a button or a menu item: aria-disabled="true" and its reason in data-tip. The kit stops its click before any listener of the app\'s, so a handler need not check it.',
            'The title\'s floor is 200 unless the list sets --hk-title-floor (px): raise it only where shorter titles would not read, since a column hides sooner for it.',
            'value, order and aria-checked are the kit\'s to write once the element is drawn; a framework sets them as properties after its render, and an opener, a sign or an hk-fit it draws later the kit fills in itself.',
            'A sign on a cover, for a state of the thing that has no column on a cover (Manhwara\'s change waiting to sync): <span class="hk-sign hk-corner hk-bottom" role="img" aria-label="<its words>"> in the .hk-cover, holding its svg.hk-icon; the kit shows the label as its tooltip. Its icon means the state, by the icons\' table. In a grey line (a banner\'s) the same state is that icon alone, an svg.hk-icon before the words in the .hk-secondary, sized by them.',
            'A state line beside the heading, for the state of the work the list holds (Manhwara\'s download queue): <div class="hk-state"> after the heading in its .hk-list-title, then its words in <span class="hk-state-text" role="status">, its sign before them where the state has one (paused, a fault), its buttons after them, .hk-button.small (.tint as well on .warn). .warn for a stop the owner did not ask for (a full disk, no connection). The app rewrites the words, sign and buttons as the state changes; the line keeps its height, so nothing below moves. The line is as wide as what it holds; its words cut short, only when the room runs out, rather than wrap: they say the state in one line.',
            'Clear filters, a .hk-button.quiet.small among the tools (as high as the chips), greyed while nothing is set: the app writes aria-disabled="true" and data-tip="No filter is on" as the filters change, and takes both off once one is set. The one in an empty list\'s .hk-empty is never greyed: a filter is set there.',
            'More: <hk-filter menu="<panel id>" label="More filters"> opening <hk-popover id="<panel id>" class="hk-filter-panel"> that holds the rarer filters\' <hk-filter> chips and a lone hk-chips.hk-filter-width, --hk-filter-width on the panel as on the tools. The kit draws More as the filter icon alone, 32 square, its label its name and tooltip, and counts the chips set in the panel (a set hk-filter, a pressed chip) into a badge on its corner and into its tooltip, following them as the app sets them; their menus open over the panel, and a press in the panel closes only the menu.',
        ],
        options: [
            // --- Layout
            { id: 'kind', name: 'Layout', says: 'Rows, rows in a box of their own, rows in a layer, cards or covers.', group: 'Layout', default: 'page', values: [
                { id: 'page', name: 'Rows on the page', how: 'hk-picks on the page: rounded rows, the hover a surface, 64 px' },
                { id: 'box', name: 'Rows in a scrolling box', how: '.hk-scroll > .hk-scroll-area around it, hk-scrollbar: square rows, the faint-ink hover, 44 px' },
                { id: 'layer', name: 'Rows in a layer', how: '.hk-in-layer on the list, in a panel or a dialog, its heading line (.hk-list-title), its groups and its foot inside it: the page list\'s rows, rounded, a hairline over each, the hover a surface, 66 px, 78 with two grey lines; a panel holding it (hk-popover) on --surface; set in by --hk-list-inset (its padding, 0 by itself) where what holds it gives no room of its own; rows chosen from a field are role="option" in a role="listbox", the chosen one aria-selected="true", shaded with ↵ at its end' },
                { id: 'cards', name: 'Cards', how: '.hk-card-list of .hk-card' },
                { id: 'covers', name: 'Cover grid', how: '.hk-cover-grid of .hk-cover-card' }] },
            { id: 'views', name: 'View switch', says: 'Icons by the heading switch rows, cards and covers.', group: 'Layout', onoff: true, default: 'off', how: 'hk-segmented.hk-icons.hk-end in .hk-list-top, at the end of the heading\'s line, whether its filters share that line or not; the views the app offers (here rows where the list starts as rows, then cards and covers)',
                needs: { kind: ['page', 'cards', 'covers'] }, why: { kind: 'a list in a box keeps one kind' } },
            { id: 'one-row', name: 'One line, as a shelf', says: 'One line of covers or cards, as many as fit; the rest not drawn, as on a shelf.', group: 'Layout', onoff: true, default: 'off',
                how: '.hk-one-row on the .hk-cover-grid or the .hk-card-list: its first line alone, as many as fit at --hk-cover-width or --hk-card-width (340 by default), 20 apart, at their width whether the line is full or not; those past it not drawn and out of the Tab order (the columns script marks them data-hk-past). A card there: the picture and the title each an opener (<a class="hk-picture" href> holding its img, then an <a href> first in the .hk-row-text), the grey line and the card\'s own controls under the title in the same .hk-row-text',
                needs: { kind: ['cards', 'covers'], views: ['off'], groups: ['off'] }, why: { kind: 'it lays out covers or cards', views: 'a row keeps one view', groups: 'a row is one line, not groups' } },
            // --- Above the list
            { id: 'count', name: 'Count by the heading', says: 'How many items the list holds, beside its heading.', group: 'Above the list', onoff: true, default: 'off', how: '.hk-list-count' },
            { id: 'state-line', name: 'Activity line by the heading', says: 'A line by the heading saying how the list\'s work goes, such as when it synced; amber where it stopped.', group: 'Above the list', default: 'off', values: [
                { id: 'off', name: 'None' },
                { id: 'on', name: 'Grey', how: 'div.hk-state after the heading in its .hk-list-title: its words in span.hk-state-text role="status", an icon before them where there is one, its buttons at its end (.hk-button.small)' },
                { id: 'warn', name: 'Amber, stopped', how: 'div.hk-state.warn, for a stop the owner did not ask for: its sign first, its buttons .hk-button.small.tint' }],
                needs: { kind: notLayer }, why: 'a list in a layer says no state of its own' },
            { id: 'one-line', name: 'Tools on the heading\'s line', says: 'The tools over the list, its search, filters and sort, share the heading\'s line, not one under it.', group: 'Above the list', onoff: true, default: 'off', how: '.hk-list-top.hk-one-line',
                needs: { kind: notLayer }, why: 'a list in a layer has no filters' },
            { id: 'search', name: 'Search field', says: 'Where the field that searches the list stands.', group: 'Above the list', default: 'top', values: [
                { id: 'none', name: 'None' },
                { id: 'top', name: 'Above the list', how: 'label.hk-search in .hk-list-tools, .small beside filters\' chips' },
                { id: 'fill', name: 'Above the list, filling its line', how: 'label.hk-search.hk-fill first in .hk-list-tools (.small beside filters\' chips): it takes the room the filters leave, down to 200 before they wrap; Clear filters and the sort in a second .hk-list-tools under it, 8 below' },
                { id: 'head', name: 'In the header row', how: '.hk-head-cell holding the first name and label.hk-search.small; the head row 48' }],
                needs: { kind: notLayer }, why: 'in a layer the field, where there is one, is the layer\'s' },
            { id: 'filters', name: 'Filters', says: 'How the owner narrows what the list shows.', group: 'Above the list', default: 'none', values: [
                { id: 'none', name: 'None' },
                { id: 'pills', name: 'Pills, pick one', how: 'hk-segmented in .hk-list-top' },
                { id: 'chips', name: 'Chips, pick several', how: 'hk-chips in .hk-list-tools' },
                { id: 'facets', name: 'Chips that open a menu', how: 'an <hk-filter menu label> for each, opening its hk-menu[facets]; --hk-filter-width on .hk-list-tools (148), hk-chips.hk-filter-width for a lone chip among them' }],
                needs: { kind: notLayer }, why: 'a list in a layer has no filters' },
            { id: 'more', name: 'More, for the rarer filters', says: 'A More button holding the filters used less often.', group: 'Above the list', onoff: true, default: 'off',
                how: '<hk-filter menu="<the panel\'s id>" label="More filters"> last among the chips, opening an hk-popover.hk-filter-panel that holds the rarer filters\' hk-filter chips and the lone chip; --hk-filter-width on the panel too. More counts those set in a badge',
                needs: { filters: ['facets'] }, why: 'More holds chips opening facets' },
            { id: 'sort', name: 'Sorting', says: 'How the owner sorts the list: in the header row, by a menu after the filters, or by a direction button alone.', group: 'Above the list', default: 'names', values: [
                { id: 'none', name: 'None' },
                { id: 'names', name: 'In the header row', how: 'over rows, hk-sort on the column names in .hk-list-head; over cards and covers, where no names stand, hk-menu[order] from a .hk-sort-menu button at the head row\'s end' },
                { id: 'menu-tools', name: 'After the filters', how: 'hk-menu[order] from a .hk-sort-menu button in a .hk-sort-group, last in .hk-list-tools over any kind of list (the menu keeps the group\'s room, the longest name\'s); .hk-start where the group starts a line' },
                { id: 'direction', name: 'A direction button alone', how: '<hk-sort-direction order first orders="Newest first|Oldest first"> in a .hk-sort-group' }],
                needs: { kind: notLayer }, why: 'a list in a layer keeps the app\'s order' },
            { id: 'sort-outlined', name: 'Sort button outlined', says: 'The sort\'s button outlined as the chips beside it.', group: 'Above the list', onoff: true, default: 'off',
                how: '.hk-outlined on the .hk-sort-group: its menu\'s button outlined as the chips are, at their height; without, its own look, unoutlined as Clear filters is (it orders the list, the chips narrow it)',
                needs: { sort: ['menu-tools'], filters: ['chips', 'facets'] },
                why: { sort: 'it is the menu\'s button among the tools that is outlined', filters: 'it is outlined as the chips beside it' } },
            // --- Header row
            { id: 'head', name: 'Header row', says: 'What the row over the items holds, if there is one.', group: 'Header row', default: 'names', values: [
                { id: 'names', name: 'Column names', how: '.hk-list-head, its first cell the pick-all' },
                { id: 'toolbar', name: 'A toolbar', ...waiting() },
                { id: 'none', name: 'None', how: 'no .hk-list-head; the sort, if any, after the filters or a direction button alone',
                    needs: [{ groups: ['on'], search: ['none', 'top', 'fill'], sort: ['none', 'menu-tools', 'direction'] }, { picks: ['off'], search: ['none', 'top', 'fill'], sort: ['none', 'menu-tools', 'direction'] }],
                    why: 'with no head row the pick-all stands in each group\'s heading line, and the search field and the sort over the list: it needs groups (or no picking), and the search and the sort not in the header row' }],
                needs: { kind: notLayer }, why: 'a menu\'s rows have no head row' },
            { id: 'head-top', name: 'Header sticks under the top bar', says: 'The header row stays in sight under the app\'s top bar.', group: 'Header row', onoff: true, default: 'off', how: '--hk-head-top on the list: the height of the bar that stays at the window\'s top',
                needs: { kind: ['page', 'cards', 'covers'], head: ['names'] }, why: { kind: 'a list in a box scrolls inside it, under no bar', head: 'there is no head row' } },
            // --- Selecting rows
            { id: 'picks', name: 'Tick boxes', says: 'Tick boxes pick rows; a bar at the foot acts on them.', group: 'Selecting rows', onoff: true, default: 'on', how: 'hk-picks around the rows, hk-selection-bar for it; without, .hk-list',
                needs: { kind: notLayer }, why: 'a menu\'s rows are not picked' },
            { id: 'pick-menu', name: 'Select menu in the header', says: 'A menu by the header\'s tick box: All, None, Invert.', group: 'Selecting rows', onoff: true, default: 'off',
                how: 'button.hk-pick-menu data-menu="<its id>" after the head row\'s tick box, opening an hk-menu of the app\'s: the kit writes All, None and Invert first; the app\'s own rules under a line, each a button data-rule="word" (data-none its reason where it picks nothing), picking the rows whose data-rules holds the word. The box\'s column 36, head and rows alike',
                needs: { kind: notLayer, picks: ['on'], head: ['names'] }, why: { kind: 'a menu\'s rows are not picked', picks: 'it picks rows', head: 'it stands beside the head row\'s tick box' } },
            { id: 'bar-menu', name: 'Menu and rating in the selection bar', says: 'In the selection bar, an action opening a menu, and a rating field.', group: 'Selecting rows', onoff: true, default: 'off',
                how: 'a bar button with data-menu and the opens-here icon last (turned up in the bar), opening an hk-menu of the app\'s above the bar; and an hk-number icon="score" standing in the bar, Enter rating every row picked', needs: { kind: notLayer, picks: ['on'] }, why: { kind: 'a menu\'s rows are not picked', picks: 'it acts on the picked rows' } },
            // --- Rows
            { id: 'picture', name: 'Picture at a row\'s start', says: 'A small picture before each row\'s title.', group: 'Rows', default: 'none', values: [
                { id: 'none', name: 'None' },
                { id: 'cover', name: 'Cover', how: 'img.hk-picture in .hk-row-main; --hk-tick-to-picture on the list' },
                { id: 'letter', name: 'Letter in a circle', how: '.hk-letter in .hk-row-main' }], needs: { kind: ['page', 'box', 'layer'] }, why: 'cards and covers are pictures already' },
            { id: 'status', name: 'Status picker on each item', says: `A pill in each item's status colour, opening the statuses to pick another.`, group: 'Rows', onoff: true, default: 'off',
                how: `hk-status.hk-fill (menu, value) in a row's Status cell, at a card's end, under a cover's title; one hk-menu with a value for them all, each status a button data-value with style="--hk-swatch: <its colour>" holding a span.hk-swatch; under an <hr> the action on the thing, a button.danger with a value`,
                needs: { kind: notLayer }, why: 'in a layer what stands at a row\'s end is At a row\'s end' },
            { id: 'status-place', name: 'Status on the cover', says: 'The status picker under a cover\'s title, or on the cover itself as a chip at its top left.', group: 'Rows', default: 'under', values: [
                { id: 'under', name: 'Under the title', how: 'hk-status.hk-fill under the .hk-cover-title' },
                { id: 'corner', name: 'On the corner', how: 'hk-status.hk-corner.hk-start in the .hk-cover, after the picture: a chip in the status\'s hue; with no status (not in the library, placeholder="Bookmark" and heading="Bookmark as" as everywhere), + Bookmark on the sign\'s black, seen only under the pointer' }],
                needs: { kind: ['covers'], status: ['on'], picks: ['off'] }, why: { kind: 'it places the status on a cover', status: 'it places the status picker', picks: 'the tick box holds that corner' } },
            { id: 'continue', name: 'Continue button on each item', says: 'A button going on where the owner left off, a line along its foot as far as read.', group: 'Rows', onoff: true, default: 'off',
                how: 'button.hk-button.small.hk-progress-button.hk-fill (style="--value: <0–1>", .new where something is new; its words in a span, then an .hk-badge.small with the new count, then the next icon) in a row\'s column of its own in place of the figures, at a card\'s end before the status, under a cover\'s title across the card (no badge there: the cover\'s corner has it). A list\'s buttons share one width, what the widest needs for its words, its count and its icon, never under the width the app gives: the columns script writes that need on the list as --hk-continue and widens a row\'s column to it, floor and width; at a card\'s end, or under its text in one row, the app writes the button\'s room max(<its width>, var(--hk-continue, 0px))',
                needs: { kind: notLayer }, why: 'in a layer what stands at a row\'s end is At a row\'s end' },
            { id: 'rating', name: 'Rating on each item', says: 'A small number field on each item holding the owner\'s rating.', group: 'Rows', onoff: true, default: 'off',
                how: 'hk-number.small (min, max, step, value, placeholder, label) in a row\'s column of its own, 56, after the status; at a card\'s end after the status; under a cover, on the status\'s line at its end',
                needs: { kind: notLayer }, why: 'in a layer what stands at a row\'s end is At a row\'s end' },
            { id: 'secondary', name: 'Grey line under the title', says: 'A second, grey line of detail under each title.', group: 'Rows', onoff: true, default: 'off', how: '.hk-secondary in .hk-row-text',
                needs: { kind: ['page', 'box', 'layer'] }, why: 'a card always has its grey line, a cover none' },
            { id: 'opens', name: 'Title opens the item', says: 'The picture and the title open the item.', group: 'Rows', onoff: true, default: 'off',
                how: 'a.hk-row-main (a button where the thing has no address) holding the picture and the title; on a cover, the .hk-cover-picture and the .hk-cover-title each, a button title\'s words in a span' },
            { id: 'bar', name: 'Bar in a column', says: 'A bar in a column of its own, its figures after it.', group: 'Rows', default: 'none', values: [
                { id: 'none', name: 'None' },
                { id: 'progress', name: 'Progress', how: '.hk-row-bar in a row\'s cell holding .hk-progress (.halted amber where it stopped), then its figures, .hk-secondary.hk-figures, in a room of --hk-bar-count (76px by default)' },
                { id: 'share', name: 'Share of the largest', how: '.hk-row-bar in a row\'s cell holding .hk-rank, --value the share of the largest, then its figures, .hk-secondary.hk-figures' }],
                needs: { kind: ['page', 'box'], continue: ['off'] }, why: { kind: 'cards and covers have no columns', continue: 'the continue button stands in that column, its line saying how far' } },
            { id: 'switch', name: 'Switch on each row', says: 'A switch at each row\'s end; off, the row goes faint.', group: 'Rows', onoff: true, default: 'off',
                how: 'hk-switch in a cell of its own at the row\'s end, the column 40 wide, its head cell empty; the row goes faint by itself while it is off. Held off by something else: disabled and data-tip saying what holds it',
                needs: { kind: ['page', 'box'] }, why: 'cards and covers have no rows to go faint' },
            { id: 'unavailable', name: 'Faint while unavailable', says: 'A row that cannot be used now goes faint, saying why.', group: 'Rows', onoff: true, default: 'off',
                how: 'aria-disabled="true" on the .hk-row, the row saying so in words of its own (the look alone must not carry it); what it holds still works unless greyed, each greyed control with its data-tip',
                needs: { kind: ['page', 'box'] }, why: 'cards and covers have no rows to go faint' },
            { id: 'sub-rows', name: 'Rows that open', says: 'An arrow opens a row in place, its own rows under it.', group: 'Rows', onoff: true, default: 'off',
                how: '.hk-row-group holding the .hk-row and its .hk-sub-rows.hk-scroll; the row\'s first cell button.hk-icon-button.small.hk-row-toggle; --hk-sub-rows-height on the list (360px by default); the sub-rows\' own .hk-list gives way as the list does, its title var(--hk-title) in its --hk-columns and its other cells carrying data-hk-hide as the row\'s columns they stand for',
                needs: { kind: ['page'], picks: ['off'] }, why: { kind: 'built so far for a list on the page', picks: 'built so far for a list that does not pick: the toggle stands where the tick box would' } },
            { id: 'marked', name: 'Highlight search matches', says: 'The words typed are highlighted in each title.', group: 'Rows', onoff: true, default: 'off', how: 'markWords(title, query), from the controls module: <mark> in the title',
                needs: { kind: notLayer, search: ['top', 'fill', 'head'] }, why: { kind: 'in a layer the field, and what marks its words, is the layer\'s', search: 'with no search field nothing is typed to mark' } },
            { id: 'order', name: 'Drag to reorder', says: 'A handle at each row\'s start drags it to a new place.', group: 'Rows', onoff: true, default: 'off',
                how: '<hk-handle value="key" name="What the row is"> in a column of 24 at the row\'s start, after the tick box where there is one, the head row keeping the room with a span.hk-order-room; each row a direct child of what holds the rows it moves among, so a group\'s stay in it. It says change from the hk-handle with the keys in their new order, and the app writes the rows so. Where the rows are in another order than their own: disabled and data-tip saying why',
                needs: { kind: ['page', 'box'], sort: ['none'], 'sub-rows': ['off'] },
                why: { kind: 'cards and covers have no rows to move', sort: 'a list sorted by something else has no order of its own to move', 'sub-rows': 'built so far for rows that do not open' } },
            // --- Columns
            { id: 'gap', name: 'Space between columns', says: 'The space between columns while the list has room.', group: 'Columns', default: '24', values: [
                { id: '12', name: '12 px', how: '--hk-column-gap: 12px' },
                { id: '24', name: '24 px', how: '--hk-column-gap: 24px' }], needs: { kind: ['page', 'box'] }, why: 'cards and covers have no columns' },
            { id: 'hide', name: 'Which column hides first', says: 'The order columns hide in as the list gets narrower.', group: 'Columns', default: 'updated', values: [
                { id: 'updated', name: 'Updated, Status, then Read', how: 'data-hk-hide="1" on Updated\'s name and cells, "2" on Status\', "3" on Read\'s; the title var(--hk-title) in --hk-columns, set on the list; the kit\'s script measures the width (the columns script, loaded with the picking one)' },
                { id: 'status', name: 'Status, Updated, then Read', how: 'data-hk-hide="1" on Status\' name and cells, "2" on Updated\'s, "3" on Read\'s' }],
                needs: { kind: ['page', 'box'] }, why: 'cards and covers have no columns' },
            // --- Groups and loading
            { id: 'groups', name: 'Groups under headings', says: 'The items split into groups, each under a heading.', group: 'Groups and loading', onoff: true, default: 'off',
                how: '.hk-group[data-pick-group] on one grid, each with .hk-group-head: its tick box first, data-pick-all, where the list picks; .hk-group-title holding .hk-heading and a .hk-note of facts on its baseline; the group\'s own actions (a .hk-button.quiet) after it, at the end. Without picking, groups still share one grid, the heading at the list\'s edge. In a layer, the .hk-group-head holds its heading and at most one action at the end in its heading-line form (.hk-button.quiet.hk-on-heading, or .hk-see-all.hk-on-heading)' },
            { id: 'loading', name: 'While loading', says: 'What the list shows while its items are on their way.', group: 'Groups and loading', default: 'none', values: [
                { id: 'none', name: 'Nothing' },
                { id: 'placeholders', name: 'Placeholder rows', how: '.hk-waiting on a row, card or cover card, set as the load starts: it shows at once, fading in, its room the room of what replaces it, and a faint light passes over it while it stands; a busy list\'s faint leaves it be' },
                { id: 'faint', name: 'The rows shown, faint', how: 'aria-busy="true" on what holds the rows' }],
                needs: { kind: notLayer }, why: 'built so far for a list on the screen' },
            // --- In a layer
            { id: 'row-end', name: 'At a row\'s end', says: 'What stands at the end of each row in a layer: its status, one action, what it says giving way to one action, or nothing.', group: 'In a layer', default: 'none', values: [
                { id: 'none', name: 'Nothing', how: 'no .hk-row-end: the .hk-row-main alone' },
                { id: 'status', name: 'Status picker', how: 'div.hk-row-end holding hk-status (menu, value), one hk-menu for them all as on the screen' },
                { id: 'action', name: 'One action', how: 'div.hk-row-end holding one button.hk-button.small, its aria-label naming the thing' },
                { id: 'swap', name: 'What it says, giving way to one action', how: 'div.hk-row-end-swap last in the row: a span.hk-row-end-words (the .hk-badge where there is one, then its words in a span, as when, at the end) and the button.hk-icon-button.small.round it gives way to under the pointer or with a key\'s focus in the row, its aria-label its name and, where the act is not what the name would say, a data-tip saying so' }],
                needs: { kind: ['layer'] }, why: 'on the screen each column has its own option' },
            { id: 'scroll', name: 'Rows in their own scroll', says: 'The rows show 396 at most, in whole rows (390 where they have two grey lines), then scroll on their own under the heading line, the foot staying in sight.', group: 'In a layer', onoff: true, default: 'off',
                how: '.hk-scroll around the rows (or their groups): a .hk-scroll-area holding them, then hk-scrollbar; 396 at most (six rows of 66, whole; 390, five of 78, where a row has two grey lines), 12 kept for the bar while it is there; where the layer is a column (display: flex), a short window shortens them further',
                needs: { kind: ['layer'] }, why: 'a list on the screen scrolls with the screen, or in a box of its own (Rows in a scrolling box)' },
            { id: 'foot', name: 'Link at the foot', says: 'A link under the rows, the layer\'s whole width: See all, or how many there are and a link to them all.', group: 'In a layer', default: 'none', values: [
                { id: 'none', name: 'None' },
                { id: 'see-all', name: 'See all', how: 'div.hk-list-foot last in the list, holding a.hk-see-all.hk-in-foot (its words, then svg.hk-icon data-icon="next")' },
                { id: 'count', name: 'How many, and a link to them all', how: 'div.hk-list-foot last in the list, holding an <a href>: the count in a span, then its words, in the accent' }],
                needs: { kind: ['layer'] }, why: 'a list on the screen ends where its rows do' },
            { id: 'foot-setting', name: 'Setting at the foot', says: 'A setting of the list\'s own under its rows, such as which series it shows.', group: 'In a layer', onoff: true, default: 'off',
                how: '.hk-setting-row.hk-in-foot (its .hk-setting-label, its control) in the .hk-list-foot, after the link where there is one', needs: { kind: ['layer'] }, why: 'a list on the screen has its settings in Settings' },
            { id: 'items', name: 'Items', says: 'On the stage only, the app\'s own content: the list with its items, or with none, its empty line.', group: 'On the stage only', default: 'some', values: [
                { id: 'some', name: 'Some' }, { id: 'none', name: 'None', how: 'div.hk-empty.hk-in-layer where the rows would be, its one line in a <p>' }], needs: { kind: ['layer'] }, why: 'a list on the screen shows its empty line when a search or a filter leaves nothing' },
        ],
        places: [
            { part: 'tick-boxes', where: 'picking rows: the head row\'s pick-all and each row\'s', needs: { picks: ['on'] } },
            { part: 'tick-boxes', marks: ['.hk-on-heading'], where: 'a group\'s pick-all, on its heading', needs: { picks: ['on'], groups: ['on'] } },
            { part: 'tick-boxes', marks: ['.hk-on-picture'], where: 'on a cover', needs: { picks: ['on'], kind: ['covers'] } },
            { part: 'search', where: 'over the list, first among its tools', needs: { search: ['top', 'fill'] } },
            { part: 'search', picks: { size: 'small' }, where: 'beside the filters\' chips', needs: { search: ['top', 'fill'], filters: ['chips', 'facets'] } },
            { part: 'search', picks: { size: 'small' }, where: 'in the head row, with the first column\'s name', needs: { search: ['head'] } },
            { part: 'pills', picks: { look: 'apart' }, where: 'the filters, picking one', needs: { filters: ['pills'] } },
            { part: 'pills', picks: { icons: 'on' }, marks: ['.hk-end'], where: 'the view switch, at the heading line\'s end', needs: { views: ['on'] } },
            { part: 'chips', where: 'the filters, picking several', needs: { filters: ['chips'] } },
            { part: 'chips', marks: ['.hk-filter-width'], where: 'a lone chip among filters that open a menu', needs: { filters: ['facets'] } },
            { part: 'menu', where: 'each filter\'s chip, opening its choices (hk-filter); More, holding the rarer', needs: { filters: ['facets'] } },
            { part: 'button', picks: { small: 'on' }, marks: ['.flat'], where: 'flat, the selection bar\'s actions; one that destroys in the danger red', needs: { picks: ['on'] } },
            { part: 'button', picks: { small: 'on' }, marks: ['.quiet'], where: 'quiet, Clear filters among the tools', needs: { filters: ['chips', 'facets'] } },
            { part: 'button', marks: ['.quiet'], where: 'quiet, a group\'s own action at its heading line\'s end', needs: { groups: ['on'] } },
            { part: 'button', picks: { small: 'on' }, where: 'in the status line by the heading', needs: { 'state-line': ['on', 'warn'] } },
            { part: 'button', picks: { small: 'on' }, marks: ['.tint'], where: 'tinted, in the amber status line', needs: { 'state-line': ['warn'] } },
            { part: 'button', picks: { small: 'on' }, where: 'at a layer row\'s end, its one action', needs: { 'row-end': ['action'] } },
            { part: 'button', picks: { small: 'on', progress: 'on', fill: 'on' }, where: 'Continue, on each item', needs: { continue: ['on'] } },
            { part: 'button', marks: ['.inline'], where: 'inline, the selection bar\'s Clear, after its count', needs: { picks: ['on'] } },
            { part: 'icon-button', picks: { small: 'on' }, where: 'the sort\'s direction alone, among the tools (hk-sort-direction draws it)', needs: { sort: ['direction'] } },
            { part: 'icon-button', picks: { small: 'on' }, marks: ['.hk-row-toggle'], where: 'a row\'s toggle, opening its sub-rows', needs: { 'sub-rows': ['on'] } },
            { part: 'icon-button', picks: { small: 'on' }, where: 'a row\'s handle, dragging it (hk-handle draws it)', needs: { order: ['on'] } },
            { part: 'icon-button', picks: { small: 'on' }, marks: ['.round'], where: 'round, what a layer row\'s words give way to', needs: { 'row-end': ['swap'] } },
            { part: 'badge', where: 'in a row: by its words, in a column of its own; at a layer row\'s end, after what it says' },
            { part: 'field', picks: { number: 'on' }, marks: ['.small'], where: 'small, the rating on each item', needs: { rating: ['on'] } },
            { part: 'field', picks: { number: 'on' }, marks: ['.small'], where: 'small, the rating standing in the selection bar, its star at its start', needs: { picks: ['on'], 'bar-menu': ['on'] } },
            { part: 'progress', where: 'in a column of its own, its figures after it, amber where it stopped', needs: { bar: ['progress'] } },
            { part: 'switch', where: 'at each row\'s end', needs: { switch: ['on'] } },
            { part: 'empty', where: 'where the rows would be, when nothing is there or nothing is found' },
            { part: 'empty', marks: ['.hk-in-layer'], where: 'in a layer, where its rows would be', needs: { items: ['none'] } },
            { part: 'scrollbar', where: 'a row\'s sub-rows\' own scroll', needs: { 'sub-rows': ['on'] } },
            { part: 'scrollbar', where: 'the rows\' own scroll, in a layer', needs: { scroll: ['on'] } },
            { part: 'link', marks: ['.hk-in-foot'], where: 'See all, at the foot of a layer\'s rows', needs: { foot: ['see-all'] } },
            { part: 'setting', marks: ['.hk-in-foot'], where: 'a setting of the list\'s own, at its foot', needs: { 'foot-setting': ['on'] } }] },
    { id: 'picker', name: 'Picker', group: 'lists', ...agreed(), line: 'The parts every app has, a picker is that list' },
    { id: 'empty', name: 'Empty list', group: 'lists', state: built, line: 'The parts every app has, an empty list',
        content: 'What would be there and how it gets there; the button where the how is one action.',
        fixed: ['The heading kept', 'One centred line', 'Small, under a group\'s heading line: 24 above and below',
            'In a layer: 22 above, 26 below, 8 at the sides, its line faint'],
        classes: ['hk-empty', 'small', 'hk-in-layer'],
        use: ['Under a group\'s heading line (a group with nothing in it): <div class="hk-empty small"> in the .hk-group, after its .hk-group-head.',
            'In a list in a layer (nothing in it): <div class="hk-empty hk-in-layer"> where its rows would be.'],
        places: [{ part: 'button', marks: ['.quiet'], where: 'quiet, the one action that fills it, as Clear filters' }] },
    { id: 'page-waiting', name: 'Page waiting', group: 'messages', state: built, line: 'The parts every app has, a page waiting',
        content: 'What is coming: the chapter\'s title, and Loading….',
        fixed: ['Where the reader\'s pages will stand, its width; a page\'s usual height', 'Shown at once as the chapter starts to load',
            'A faint light passing over it while it stands', 'Its words centred, read aloud as a status'],
        classes: ['hk-waiting', 'hk-page-waiting'],
        use: ['Set as a chapter opened cold starts to load, in the reader\'s column: <div class="hk-waiting hk-page-waiting" role="status"><strong>its title</strong><span class="hk-note">Loading…</span></div>; replaced by the pages when they come. --hk-page-ratio on it (or above it), a page\'s width over its height, where the app\'s pages are not 0.7.'] },
    { id: 'setting', name: 'Setting row', group: 'settings', state: built, line: 'The parts every app has, a setting',
        fixed: ['Applies at once, no Save', 'Its row says what it holds', 'The reset arrow on the control\'s open side while off its default (before it set right, after it set left), its place kept'],
        classes: ['hk-setting-row', 'hk-setting-label', 'hk-stacked', 'hk-setting-value', 'hk-in-foot'],
        use: ['At a list\'s foot (the app\'s setting under a list in a layer): <div class="hk-setting-row hk-in-foot"> in the .hk-list-foot, after the link where there is one; no least height, 13 px muted, a hairline over it after the link.'],
        options: [
            { id: 'stacked', name: 'Label above the control', says: 'The label and value stand over the control, not beside it.', group: 'The row', onoff: true, default: 'off',
                how: '.hk-stacked on the .hk-setting-row: the .hk-setting-label first, then where there is one the value in words (.hk-setting-value, 1.2 GB kept now), then the hk-reset, then the control, which takes the row\'s whole width 8 under them. The name 13 px muted, the value faint at the line\'s end, the arrow after it on that line; a slider keeps its own arrow beside its value' },
            { id: 'group-reset', name: 'Reset for a group', says: 'One reset arrow for a group of settings that has a default of its own.', group: 'The row', onoff: true, default: 'off', ...waiting() },
        ],
        places: [{ part: 'icon-button', picks: { small: 'on' }, where: 'its reset arrow, on the control\'s open side' }],
        holds: { in: '.hk-setting-row > :not(.hk-setting-label, .hk-setting-value, hk-reset)', says: 'Its control: the app\'s pick of any (a switch, pills, a menu\'s button, a slider, a number, a colour, a place picker, chips, a cycle button).' } },
    { id: 'setting-group', name: 'Setting group', group: 'settings', state: built, line: 'What each part may vary, a group of settings',
        content: 'Its heading\'s words and icon; its rows.',
        fixed: ['Padding 18 20, 12 corners; its heading 13 px 600, an icon 16 in the accent 8 before it, 16 under it',
            'Its rows 16 apart, never a hairline between them',
            'On a page the low surface, the pills\' bar in it one step up on the middle surface; in a panel the high surface, the bar keeping the low one',
            'A list in it on the group\'s ground, no box or head row of its own: a hairline between its rows, none over the first; rows 48, the faint ink under the pointer, what a row holds on the heading\'s line, its switch ending with the setting rows\''],
        classes: ['hk-setting-group', 'hk-setting-group-head', 'hk-in-layer'],
        use: ['<section class="hk-setting-group" aria-labelledby="<its heading\'s id>"> holding first its <h3 class="hk-setting-group-head" id="…"> (an <svg class="hk-icon"> then its words), then its setting rows (.hk-setting-row, stacked or not).',
            'In a panel (a reader panel\'s cards): .hk-in-layer on the .hk-setting-group.',
            'A list of the app\'s own among its rows (Home\'s shelves): a <div class="hk-list" role="group" aria-labelledby="<the heading\'s id>"> with no head row, its rows the list\'s with Drag to reorder and Switch on each row. A row switched off keeps its place and its handle: the app keeps the order and which are off apart, so a row switched back on comes back where it was.'],
        places: [{ part: 'setting', where: 'its rows, 16 apart' },
            { part: 'list', where: 'a list of the app\'s own among its rows, on its ground (Home\'s shelves, each with a handle and a switch)' }] },
    { id: 'presets', name: 'Presets', group: 'settings', ...agreed(), line: 'The parts every app has, presets',
        options: [
            { id: 'keep', name: 'How a change is kept', says: 'Whether a change to a preset holds at once, with Undo, or waits for Save.', group: 'Keeping changes', default: 'undo', values: [
                { id: 'undo', name: 'At once, with Undo' }, { id: 'save', name: 'With Save, in a bar at the foot' }] },
        ] },
    { id: 'message', name: 'Message', group: 'messages', state: built, line: 'The parts every app has, a change',
        content: 'Its words, one line: what, then what happened (Marked read: Solo Leveling); whether it offers Undo; whether it is a fault.',
        fixed: ['At the top of the window, centred, one at a time: a new one takes the place of the one shown', 'A pill on the raised grey, with the shadow; Undo in the accent, 600, 16 after the words',
            'Gone after 6 s with Undo, 2.4 s without; held while the pointer or focus is on it', 'A fault: its sign in the danger colour before the words, staying until its ×', 'Said aloud as it comes, never taking focus'],
        use: ['say(text, { undo, fault }) from layers.js: `undo` a function, called once Undo is pressed and the message gone; `fault: true` for something gone wrong. It returns a function that takes the message away while it is still the one shown. The app cuts a long name at 40 characters itself.',
            '--hk-message-top on the root puts it under the app\'s own bar (Manhwara\'s 60); by default 16 from the top.'] },
    { id: 'notice', name: 'Notice bar', group: 'messages', state: built, line: 'What each part may vary',
        content: 'Its words, read on arriving (Sync has 17 questions about your library.); its sign; its buttons; whether it is a stop the owner did not ask for (.warn); a running job\'s progress; once answered, what it says then.',
        fixed: ['At the screen\'s whole width, above its heading; several stack 8 apart', 'Drawn, it fades in and comes down 4 in 120, its room taken at once', '40 high at least, padding 4 4 4 12, radius 12; its sign 18, 12 before the words',
            'On the accent\'s tint, its sign the accent; .warn the state line\'s amber, its sign amber', 'Its words 14 px in ink, wrapping rather than cut: a notice is read',
            'Small buttons at its end, the bar\'s tint over their own ground', 'A running job\'s progress 160 wide between the words and the buttons',
            'Answered, it says so in place and stays while the screen is looked at, so nothing below moves'],
        use: ['<div class="hk-notice"> (.warn for a stop the owner did not ask for): its sign first, an <svg class="hk-icon">; its words in <span class="hk-notice-text" role="status">; for a running job an .hk-progress after them; its buttons last, .hk-button.small.tint. Several in one block, one after another.',
            'Answered, the app rewrites its words and sign (done) and takes its buttons away, keeping the bar where it is until the screen is left.'],
        classes: ['hk-notice', 'hk-notice-text', 'warn', 'hk-progress'],
        places: [
            { part: 'button', picks: { small: 'on' }, marks: ['.tint'], where: 'tinted, at its end' },
            { part: 'progress', where: 'a running job\'s, between its words and its buttons' }] },
    { id: 'badge', name: 'Badge', group: 'content', state: built, line: 'What each part may vary',
        content: 'Its count, as +3, or a short word; on a thing, where it stands (a row\'s column of its own, its grey line, a button); smaller (.small) in a button, a chip or a grey line; on a picture, the corner (.hk-on-picture); on an icon, its corner (.hk-on-icon: the bell\'s count, none while there is nothing; More\'s count of filters set, on its chip\'s icon); whether it is seen (.seen), as the app knows; amber (.warn) for a change the owner did not make that asks a look (Manhwara\'s chapter updated on the site), not on a picture.',
        fixed: ['22 high, its ends round, at least 30 wide; the figures of one width', 'On a thing the accent\'s tint; on a picture the accent itself, with a shadow',
            'In a button or a grey line 18 high, 11 px, the button or the line keeping its height', 'Seen: grey, the hairline\'s colour under the faint text\'s',
            'Amber: the amber on its tint, as the accent is on its own',
            'On an icon\'s corner 16 high, at least 16 wide, 11 px, the accent itself with no shadow: 6 above the icon, its end 8 past the icon\'s (top 4, right 2 on a button of 40), growing over the icon'],
        classes: ['hk-badge', 'seen', 'warn', 'small', 'hk-on-picture', 'hk-on-icon'],
        use: ['In a button, a chip or a grey line: <span class="hk-badge small">, after the words; the place keeps its height.',
            'On a picture: <span class="hk-badge hk-on-picture hk-corner"> in the .hk-cover, after the picture.',
            'On an icon: <span class="hk-badge hk-on-icon"> last in the .hk-icon-button, or in the rail\'s .hk-place, its words the count; the button\'s aria-label says it too ("New chapters, 19"), as its tooltip does. With nothing to count the badge is left out and the label is the name alone.'] },
    { id: 'backdrop', name: 'Art across the top', group: 'content', state: built, line: 'What each part may vary, the art across a screen\'s top',
        content: 'The picture whose art it is (--hk-art).',
        fixed: ['420 high, fading down from 40 %, behind what the screen shows', 'Blurred 40, dimmed and saturated as a card\'s art, kept bright and faded on a light theme'],
        classes: ['hk-backdrop'],
        use: ['<span class="hk-backdrop" style="--hk-art: url(\'<the picture>\')"></span> first in the screen that isolates it (isolation: isolate, as Manhwara\'s series page); it takes no pointer.'] },
    { id: 'facts', name: 'Facts', group: 'content', state: built, line: 'What each part may vary, the facts',
        content: 'Which facts, their names and their values; which value is a control.',
        fixed: ['A box, the low surface, 13 px: each name faint at the start, its value full ink at its end, 6 apart',
            'A value is words, a small number field, or a menu\'s opener drawn as ⌄ then its words, so they keep the values\' edge, the accent under the pointer'],
        classes: ['hk-facts'],
        use: ['<dl class="hk-facts"> of <dt> and <dd> pairs; a value that is a control holds hk-number.small, or a <button data-menu="<its menu>"> with no class holding svg.hk-icon data-icon="opens-here" then its words.'],
        places: [{ part: 'field', picks: { number: 'on' }, marks: ['.small'], where: 'small, a value that is a number to set' }] },
    { id: 'stats', name: 'Figures', group: 'content', state: built, line: 'What each part may vary, a line of figures',
        content: 'Which figures, in what order; which is the lead figure (a score) and its note; which goes somewhere; which is a ranked place.',
        fixed: ['13 px in the muted grey, wrapping, 6 apart down and 18 across, figures of one width',
            'The lead figure 15 px 600 in the score\'s gold, its star 16 before it, a faint 12 px note after it', 'A ranked place in ink at 600, never the accent'],
        classes: ['hk-stats', 'hk-stat-lead'],
        use: ['<p class="hk-stats"> of <span>s: the lead figure <span class="hk-stat-lead"><svg class="hk-icon" data-icon="score"></svg>4.9<small>12K votes</small></span>; a figure that goes somewhere an <a class="hk-link">; a ranked place a <strong> (#3 this week).'],
        places: [{ part: 'link', where: 'a figure that goes somewhere: the type' }] },
    { id: 'tags', name: 'Tags', group: 'content', state: built, line: 'What each part may vary, tags',
        content: 'The tags, their words, and where each goes.',
        fixed: ['Links drawn as pills: 24 high, padding 0 10, 12 px in the muted grey on the highest surface, 6 apart',
            'Under the pointer the accent on its tint, never underlined'],
        classes: ['hk-tags', 'hk-tag'],
        use: ['<div class="hk-tags"> of <a class="hk-tag" href="…">, each going to what shares the tag (a search by it); a <button class="hk-tag"> where the app moves itself. A tag chooses nothing: what chooses is a chip.'] },
    { id: 'more', name: 'Long text', group: 'content', state: built, line: 'What each part may vary, a long text',
        content: 'Its words, which the app may write later.',
        fixed: ['14 px in the muted grey, 820 at most', 'Six lines or more cut at three, More and Less under it; shorter, whole and no button',
            'Measured again as its width or its words change', 'More pressed, it grows from three lines to the whole text in 240, the "…" gone at once; Less folds it back, the "…" back once folded'],
        use: ['<hk-more><p>the text</p></hk-more>: controls.js adds More / Less and sets [cut] while the text is long enough to cut, [open] while it shows whole.'],
        places: [{ part: 'button', marks: ['.inline'], where: 'More and Less, under the text' }] },
    { id: 'key-editor', name: 'Key editor', group: 'settings', state: built, line: 'What each part may vary',
        fixed: ['Up to two keys an action, each changed by pressing its cap and then the new key; Esc cancels', 'A key another action had moves, and a note under the rows says from where',
            'While it listens the key pressed is taken, never acted on'],
        use: ['<hk-keys> in a .hk-dialog.hk-wide with a title and × (its hint the editor\'s own while it listens), with el.actions = [{ value, name }] and el.value = { [action]: [key, …] }, the keys as keyOf(event) from controls.js writes them (ArrowRight, Space, Shift+Space, H); change with the whole map, which the app keeps and writes back. The foot\'s Reset all to default writes the defaults into el.value. most="1" for one key an action',
            'The app\'s shortcuts compare keyOf(event) with the map, and keyName(key) says a key as its cap does (Shift Space, →)'] },
    { id: 'theme-picker', name: 'Theme picker', group: 'settings', state: built, line: 'What each part may vary, the theme picker',
        content: 'The presets the app keeps (theme.js\'s), any number, and the one on.',
        fixed: ['Cards 168 at least, 12 apart, 117 high, padding 12, radius 12', 'Each drawn in its own theme\'s colours: its ground and hairline, its name in its accent, a small screen, two pills',
            'The one on: 2 px of the app\'s accent and a tick; under the pointer its border muted grey, never a shade', 'No Custom card: an own theme is a preset like the others'],
        use: ['<hk-themes value="<the chosen preset\'s id>" label="Theme"> (or aria-labelledby), with el.presets = state.presets from theme.js; it draws each card itself by paletteOf. A radio group: ← → a card, ↓ ↑ a row, each move choosing; change with the preset\'s id, which the app keeps (choose() and save()) and writes back as value. Writing the same presets back keeps the cards'] },

    // --- The bars and moving around --------------------------------------------------------
    // The top bar and the rail are parts, each with its options; the shell, a pattern, places one
    // of them and the main column (H5, item 20).
    { id: 'topbar', name: 'Top bar', group: 'moving', state: built, line: 'On the desktop',
        content: 'The app\'s name; its places, two at most, each a name and an icon; the field, where it has one; the icons at its end, the bell\'s count; below its least, what gives way and in what order, and which icons fold first or stay (the kit\'s order where it writes none).',
        fixed: ['The places are links; the place shown says so (aria-current)', 'The name in ink leading to the start, the places one switch, its ground sliding to the place shown, the icons at the end 40, 4 apart',
            '60 high, staying at the top, its field centred while there is room, 24 from each side\'s content; then it narrows, never under its least; then what the app names gives way, each way whole, never cut'],
        classes: ['hk-topbar', 'hk-topbar-start', 'hk-topbar-field', 'hk-topbar-end', 'hk-app-name', 'hk-place-switch'],
        use: ['<header class="hk-topbar"> first in the main column, holding .hk-topbar-start (an <a class="hk-app-name" href> to the start, then a <nav class="hk-place-switch" aria-label="Places"> of two <a> places at most, each an <svg class="hk-icon"> then its word), .hk-topbar-field and .hk-topbar-end (.hk-icon-button each, with its aria-label). Beside a rail it holds its .hk-topbar-field alone (the shell).',
            'The app sets aria-current="page" on the place shown, and on an icon whose screen is shown; aria-expanded="true" on one whose list is open; either lights it as under the pointer. The bell\'s count on its corner: the badge\'s .hk-on-icon, last in the button, its aria-label saying the count too.',
            'Below the least, the app\'s own order, the kit\'s where it writes none: data-hk-give-way on the .hk-topbar naming some of words, more and search in its order ("words more search" unwritten, "none" for nothing); data-hk-fold="1" on the icon at the end to fold first, "2" the next, those without one after them, the last first; data-hk-stay on an icon that never folds into More (the bell with its count). topbar.js, imported once, fits each top bar as its width changes; an app that changes what the bar holds calls fitTopBar(bar). An item picked in More acts as its icon pressed; one opening a list here (data-menu) opens it beside More.'],
        options: [
            { id: 'field', name: 'Wide field, for an address', says: 'The field in the middle takes an address, wider than a search.', group: 'Its field', onoff: true, default: 'off',
                how: '.hk-wide on the .hk-topbar: its middle 320 to 640 in place of 240 to 480' },
            { id: 'gives', name: 'What gives way', says: 'Below the bar\'s least, those switched on, top first, each whole: the places\' words (their icons alone), the icons at the end into More, the search into its icon opening the popup (an address opening across the bar). All off, the window\'s least is the whole bar\'s.',
                group: 'Below its least', default: 'words-more-search', order: shellWays,
                howOf: ids => (ids.join(' ') === 'words more search' ? 'no data-hk-give-way: the kit\'s order'
                    : `data-hk-give-way="${ids.length ? ids.join(' ') : 'none'}"${ids.length ? '' : ': the window\'s least width is the whole bar\'s'}`) },
            { id: 'fold', name: 'Which icons fold first', says: 'The icons at the end that fold into More, top first, two at the first step; one switched off stays in sight, as the bell with its count.',
                group: 'Below its least', default: 'settings-downloads', order: shellIcons,
                howOf: ids => {
                    const stay = shellIcons.filter(i => !ids.includes(i.id)).map(i => `data-hk-stay on ${i.name}`);
                    // The kit's turn, where no icon has one: the last first, of those that fold.
                    const kits = shellIcons.filter(i => ids.includes(i.id)).map(i => i.id).reverse().join();
                    const turns = ids.join() === kits ? ['no data-hk-fold: the last folds first'] : ids.map((id, n) => `data-hk-fold="${n + 1}" on ${shellIcons.find(i => i.id === id).name}`);
                    return [...turns, ...stay].join('; ');
                },
                needs: { gives: withMore }, why: 'the icons fold only where More gives way' },
            stageCount,
        ],
        places: [
            { part: 'icon-button', where: 'the icons at its end, lit while what they open is shown; More; the search as its icon' },
            { part: 'menu', where: 'More\'s, holding the icons folded into it', needs: { gives: withMore } }],
        holds: { in: '.hk-topbar-field', says: 'Its field: the shell\'s search, or the app\'s own (an address).' } },
    { id: 'rail', name: 'Rail', group: 'moving', state: built, line: 'On the desktop',
        content: 'Its places, three to five, each a name and an icon; at its foot what stays in sight and what is no place, the bell\'s count.',
        fixed: ['The places are links; the place shown says so (aria-current)', '80 wide, the window\'s whole height, staying as the page scrolls; its places 64 × 56, 4 apart, the place shown with its icon in the accent, its ground sliding to the next shown'],
        classes: ['hk-rail', 'hk-rail-places', 'hk-rail-foot', 'hk-place'],
        use: ['<nav class="hk-rail" aria-label="Places"> first in the .hk-shell, holding a <div class="hk-rail-places"> with an <a class="hk-place" href> for each place (an <svg class="hk-icon"> then its word), then its foot a <div class="hk-rail-foot"> of .hk-place blocks (a button where it opens a list here).',
            'The app sets aria-current="page" on the place shown; aria-expanded="true" on a block whose list is open; either lights it. The bell\'s count on its icon\'s corner, as in a top bar: the badge\'s .hk-on-icon, last in the block, its aria-label saying the count too.'],
        options: [
            { id: 'middle', name: 'Places in the middle', says: 'The rail\'s places centred in the window\'s height, its foot staying at the foot, at least 24 between.', group: 'Its places', onoff: true, default: 'off',
                how: '.hk-middle on the .hk-rail' },
            { id: 'state', name: 'App-wide state at the foot', says: 'A line at the rail\'s foot for a state of the whole app, such as syncing.', group: 'Its foot', onoff: true, default: 'off', ...agreed() },
            stageCount,
        ],
        places: [{ part: 'badge', marks: ['.hk-on-icon'], where: 'on a place\'s icon at its foot: the bell\'s count' }] },
    { id: 'tabs', name: 'Upright tabs', group: 'moving', state: built, line: 'What each part may vary, upright tabs',
        content: 'Its sections, each a name, an icon and its address; which is shown.',
        fixed: ['Each tab a link to its section\'s address, so a middle click opens it in a new tab; the one shown says so (aria-current)',
            'A column, 2 apart; each 40 high, padding 0 12, 8 corners, its icon 18 then 12 apart its word, 14 px in the muted grey',
            'The one shown lit as the rail\'s place: the highest surface, full ink thickened, its icon in the accent; nothing moves but its ground, which slides to the next shown'],
        classes: ['hk-tabs', 'hk-upright', 'hk-tab'],
        use: ['<nav class="hk-tabs hk-upright" aria-label="<the screen>"> of <a class="hk-tab" href="<the section\'s address>">, each an <svg class="hk-icon"> then its word. Tabs across wait for a project that shows them.',
            'The app sets aria-current="page" on the tab shown. A plain click shows its section in place: the app scrolls to the top and replaces the step (replaceWith in places.js), so Back leaves the screen; a middle or modified click is the browser\'s.'] },
    { id: 'back', name: 'Back and reload', group: 'moving', state: built, line: 'Moving around',
        content: 'Which moves are a new screen and which a variant of the one shown (a Settings tab, a list\'s view).',
        fixed: ['A new screen opens at its top; Back, Forward and a reload bring each step back where it was left, one place a step, not an address',
            'The place held while the screen arranges itself (its covers coming), let go at the person\'s own scroll, click or key, or after a second',
            'The browser\'s own memory of places off; a variant switched replaces the step and keeps its place'],
        use: ['places.js, no look: startPlaces(app) before the first screen is drawn, naming the app as data-app does; stepTo(address) for a new screen, then settle(0); replaceWith(address) for a variant, nothing scrolled.',
            'On loading, and on each popstate once the screen it names is drawn: settle(placeOfStep()), keeping what it returns to let go early when another screen comes first.',
            'A screen scrolling within a box of its own (a reader): keepOwnPlace(place) as it moves, ownPlaceOfStep() as it arrives, undefined on a new step; the latest 50 steps kept.'] },

    // --- Patterns: the shell and its layers -------------------------------------------------
    { id: 'shell', name: 'Shell', group: 'patterns', state: built, line: 'On the desktop',
        content: 'Which of the two, named in the project\'s manifest; the main column\'s screens. Its search, where it has one: what is searched (the button\'s aria-label, the popup\'s field placeholder and label), the button\'s words (Search), its key sign\'s (Ctrl K, ⌘K on a Mac), and what the popup finds, written into its list. What the bell\'s panel holds (Manhwara\'s list of new chapters).',
        fixed: ['The project\'s pick, named in its manifest', 'Beside a rail the main column\'s top line is a top bar holding the field alone, where the app has one',
            'A wide sidebar and tabs across the top are not used for the main places',
            'Its search a popup over the dimmed screen, not a panel under a field, the same beside a rail and in a top bar: in the bar the pill search field drawn as a button (The search field: Opens a dialog), its key sign at its end; as the bar narrows the button gives way to its icon, which opens the same popup',
            'A press, Ctrl K, or / where nothing takes the keys opens it from any screen with the shell; never over another layer. Esc, Back, a press outside close it; focus back on the button',
            'A dialog at the top, 560 wide (A dialog: Wider, At the top); its field large, 48 high (The search field: Large), its head 8 in, focused as it opens; under it a list in a layer (the list\'s kind), 6 in, gone while the app has written nothing in it',
            'The field keeps focus: ↓ ↑ choose a row, never wrapping (↓ stays on the last, ↑ from the first back to the field, none chosen), the chosen one shaded with ↵ at its end; Enter opens it; with none chosen Enter goes to the search page with the words, or with none leaves the field, ↓ ↑ choosing still',
            'The bell opens a panel under it with its end at the bell\'s in a top bar, beside the rail with its top at the bell\'s; Esc, Back, a press outside close it, focus back on the bell'],
        classes: ['hk-shell', 'hk-search-popup'],
        use: ['A pattern: it places the top bar or the rail and the main column, and sets nothing of their look.',
            '<div class="hk-shell"> holding the window: for a rail, first the rail (its <nav class="hk-rail">), then the main column, a <div> whose first child, where the app has a search, is the top bar (its <header class="hk-topbar">) holding its field alone; for a top bar, the main column alone, the top bar first in it.',
            'Its search: in the .hk-topbar-field a <button class="hk-search hk-pill hk-opens" data-dialog="<id>" aria-label="Search …" aria-keyshortcuts="Control+K /"> as the search field\'s Opens a dialog says (Search, then <kbd class="hk-key-sign">Ctrl K</kbd>); outside the field (it is hidden as it gives way), after the bar, <dialog class="hk-dialog hk-wide hk-top hk-search-popup" id="<id>" aria-label="Search …"> holding a <label class="hk-search hk-large"> (its input autofocus) and one <div class="hk-list hk-in-layer">, empty and gone until the app fills it, as the list part says for its kind Rows in a layer with Rows in their own scroll, each row a <div class="hk-row" role="option" aria-selected="false">.',
            'topbar.js opens it on Ctrl K (⌘K) and / from any screen whose bar is shown; the reader, with no bar, has none. It closes by the layers\' rule (closeDialog when a row is opened); leave when the owner closes it, the typed words kept for the app to keep or empty. topbar.js makes the field a field over a list (choosing.js), a combobox keeping focus: Enter clicks the chosen row\'s [data-hk-act] or .hk-row-main; the app opens it there and calls closeDialog. With none chosen Enter clicks the app\'s search page link, a <div class="hk-list-foot"><a href="…"><span>199 results ·</span>…</a></div> last in the list, the app going there with the words; with no such link it leaves the field for the popup. The app drops an answer that comes back after a newer one was asked.',
            'The bell a button with data-menu="<id>" (the .hk-icon-button at the top bar\'s end, or a .hk-place at the rail\'s foot), its count the badge\'s .hk-on-icon, opening <hk-popover id="<id>" label="…"> holding the app\'s own; layers.js places it and closes it by the layers\' rule, the app closing it (close from layers.js) when what it holds opens a screen.'],
        options: [
            { id: 'kind', name: 'Bar or rail', says: 'A rail of places at the window\'s start, or a bar along its top.', group: 'Its kind', default: 'top', values: [
                { id: 'top', name: 'A top bar', how: 'the main column alone in the .hk-shell, the top bar first in it' },
                { id: 'rail', name: 'A narrow rail', how: 'the rail first in the .hk-shell, the main column beside it' }] },
            stageCount,
        ],
        places: [
            { part: 'topbar', where: 'first in the main column; beside a rail, holding the search alone' },
            { part: 'rail', where: 'first in the shell, the main column beside it', needs: { kind: ['rail'] } },
            { part: 'search', picks: { shape: 'pill', opens: 'on' }, where: 'in the top bar\'s field, opening the search popup' },
            { part: 'dialog', picks: { width: 'on', top: 'on' }, where: 'the search popup' },
            { part: 'search', picks: { size: 'large' }, where: 'the popup\'s head, focused as it opens' },
            { part: 'list', picks: { kind: 'layer', scroll: 'on' }, where: 'under the popup\'s field: what the app finds' },
            { part: 'panel', where: 'the bell\'s, holding the app\'s own' }] },

    // --- Patterns: screens ------------------------------------------------------------------
    { id: 'settings', name: 'Settings screen', group: 'patterns', state: built, line: 'What each part may vary, settings',
        content: 'Its sections, each a tab and an address; each section\'s heading, its groups of settings and their rows.',
        fixed: ['The title over the upright tabs, 14 apart, in a side 230 wide staying as the page scrolls: 24 under the top bar where the shell has one, else 24 from the top',
            '44 beside it one section, 820 at most: its heading on a line 40, level with the title\'s, 14 under it its groups of settings, 12 apart; 1180 the whole',
            'A tab picked shows its section at its top and replaces the step'],
        classes: ['hk-settings', 'hk-settings-side', 'hk-settings-section'],
        use: ['A pattern: it places the title, the tabs and the section\'s groups, and sets nothing of their look.',
            '<div class="hk-settings"> holding <div class="hk-settings-side"> (the <h1 class="hk-title">, then the <nav class="hk-tabs hk-upright">) and <div class="hk-settings-section"> (its <h2 class="hk-heading">, then its .hk-setting-group boxes).',
            'A plain click on a tab: the app draws its section, scrolls to the top and replaces the step (replaceWith in places.js), so Back leaves Settings; a middle or modified click is the browser\'s.'],
        places: [
            { part: 'tabs', where: 'in the side, under the title: the sections' },
            { part: 'setting-group', where: 'the section\'s groups, 12 apart' }] },
    { id: 'steps', name: 'Page of steps', group: 'patterns', ...agreed(), line: 'What each part may vary' },
    { id: 'editor', name: 'Editor', group: 'patterns', ...agreed(), line: 'What each part may vary' },
    { id: 'figures', name: 'Page of figures', group: 'patterns', ...agreed(), line: 'What each part may vary' },
];

/** The kit's version (INTERFACE.md, Changes): the latest tag, and the change under way since,
 *  null when none is; set at each tag. The configurator's bar says it. */
export const version = { tagged: 'H6', open: 'H7' };

/** How an app loads the kit, in this order (a project copies web/ by kit/copy-kit.sh, never edits it). */
export const loading = [
    'theme-early.js as a classic script at the top of <head>, data-app naming the app: it paints the kept theme before the first frame.',
    'kit.css before the app\'s own stylesheet. The app styles its own content and arrangement, never a kit part, and never defines a kit token (--motion, --accent …) again: checks/tokens.mjs finds one.',
    'The modules before the app\'s first render, each defining its elements: controls.js, tooltip.js, layers.js, scrollbar.js, picks.js, marker.js (the marker that slides under the pills, the places and the tabs); icons.js for iconSvg and fillIcons.',
    'elements.d.ts for TypeScript: each element\'s properties, its attributes for a framework\'s JSX (HkAttributes), its events.',
    'topbar.js where the app has a top bar: it fits the bar to its width, what gives way below its least.',
    'places.js for moving around: startPlaces(app) before the first screen is drawn; each step of history keeps its own place (Back, Forward and a reload).',
    'theme.js for the theme: themeStore(app) keeps the chosen preset and paint() writes its palette — every colour the kit uses, the app\'s own included. The app keeps no theme code of its own.',
];

/** The classes the kit's scripts put in place, each with the script that does; a project never writes them. */
export const internal = {
    'hk-switch': 'controls.js', 'hk-cycle': 'controls.js', 'hk-chip': 'controls.js', 'hk-slider-value': 'controls.js', 'hk-slider-room': 'controls.js',
    'hk-reset': 'controls.js', 'away': 'controls.js', 'hk-fit-shown': 'controls.js', 'hk-field-error': 'controls.js',
    'hk-ring-track': 'controls.js', 'hk-ring-fill': 'controls.js',
    'hk-themes-name': 'controls.js', 'hk-themes-screen': 'controls.js', 'hk-themes-cover': 'controls.js', 'hk-themes-lines': 'controls.js', 'hk-themes-pills': 'controls.js',
    'hk-color-head': 'controls.js', 'hk-color-swatch': 'controls.js', 'hk-color-label': 'controls.js',
    'hk-color-square': 'controls.js', 'hk-color-hues': 'controls.js', 'hk-color-marker': 'controls.js',
    'hk-stepper-row': 'controls.js', 'hk-stepper-middle': 'controls.js', 'hk-stepper-words': 'controls.js', 'hk-stepper-heading': 'controls.js',
    'hk-stepper-line': 'controls.js', 'hk-two-lines': 'controls.js', 'hk-opens': 'controls.js', 'hk-stepper-box': 'controls.js',
    'hk-stepper-list': 'controls.js', 'hk-stepper-number': 'controls.js', 'hk-stepper-name': 'controls.js', 'hk-stepper-empty': 'controls.js',
    'hk-keys-list': 'controls.js', 'hk-keys-row': 'controls.js', 'hk-keys-action': 'controls.js', 'hk-keys-caps': 'controls.js', 'hk-key': 'controls.js',
    'hk-key-main': 'controls.js', 'hk-key-remove': 'controls.js', 'hk-key-add': 'controls.js', 'hk-listening': 'controls.js', 'hk-keys-note': 'controls.js',
    'hk-popover': 'layers.js', 'hk-menu-item': 'layers.js', 'hk-facet': 'layers.js', 'hk-facet-tick': 'layers.js', 'hk-facet-out': 'layers.js',
    'hk-filter-clear': 'layers.js', 'hk-sort-orders': 'layers.js', 'hk-sort-room': 'layers.js',
    'hk-status-pill': 'layers.js', 'hk-status-name': 'layers.js', 'hk-status-add': 'layers.js',
    'hk-messages': 'layers.js', 'hk-message': 'layers.js', 'hk-message-text': 'layers.js', 'hk-message-undo': 'layers.js', 'hk-message-close': 'layers.js', 'fault': 'layers.js',
    'hk-picking': 'picks.js', 'hk-bar-question': 'picks.js', 'hk-bar-ask': 'picks.js',
    'hk-order-handle': 'order.js', 'hk-ordering': 'order.js', 'hk-lifted': 'order.js', 'hk-order-said': 'order.js',
    'hk-own-scroll': 'scrollbar.js', 'hk-scroll-track': 'scrollbar.js', 'hk-scroll-handle': 'scrollbar.js',
    'hk-scroll-arrow': 'scrollbar.js', 'down': 'scrollbar.js', 'dragging': 'scrollbar.js',
    'hk-tooltip': 'tooltip.js', 'shown': 'tooltip.js',
};

/** The part with that id, or undefined. */
export const partOf = id => parts.find(p => p.id === id);
/** A part's tier, its group's: 'look', 'part' or 'pattern'. */
export const tierOf = part => groups.find(g => g.id === part.group)?.tier;

/** An option's values, an on/off option's as two, an order's as every choice of its items in every order. */
export const valuesOf = option => option.values ?? (option.order ? orderValues(option) : [{ id: 'off', name: 'Off' }, { id: 'on', name: 'On', how: option.how }]);

/** Every choice of some of `ids` in every order, as the ids of an order option's values: "none" first. */
function orderIds(ids) {
    const out = [];
    const grow = (taken, left) => {
        out.push(taken.length ? taken.join('-') : 'none');
        left.forEach((id, i) => grow([...taken, id], left.filter((_, j) => j !== i)));
    };
    grow([], ids);
    return out;
}

/** An order option's items, in the order a value names them, then those it leaves out: [{ ...item, on }]. */
export function orderOf(option, value) {
    const on = value === 'none' ? [] : String(value).split('-');
    return [...on.map(id => option.order.find(i => i.id === id)), ...option.order.filter(i => !on.includes(i.id))]
        .filter(Boolean).map(i => ({ ...i, on: on.includes(i.id) }));
}

const ordered = new WeakMap();
function orderValues(option) {
    if (!ordered.has(option)) {
        ordered.set(option, orderIds(option.order.map(i => i.id)).map(id => {
            const items = orderOf(option, id).filter(i => i.on);
            return { id, name: items.length ? items.map(i => i.name).join(', ') : 'Nothing', how: option.howOf(items.map(i => i.id)) };
        }));
    }
    return ordered.get(option);
}

/** Whether an option, or one of its values, is in the kit now. */
export const isBuilt = (option, value) => (value?.state ?? option.state ?? 'built') === 'built';

/**
 * When a part, an option or one of its values not built yet comes: `word` beside its name
 * ("agreed", "waiting"), `when` ending a sentence ("a project needs it", "a project wants it"),
 * `says` a sentence of its own, `tip` its tooltip.
 */
export function laterOf(thing, value) {
    const t = value?.state ? value : thing;
    if (t.state === 'waiting') {
        const when = `a project wants it${t.wants ? ` (${t.wants})` : ''}`;
        return { word: 'waiting', when, says: `Not built: waiting until ${when}.`, tip: `Waiting, not built: built when ${when}` };
    }
    const when = 'a project needs it';
    return { word: 'agreed', when, says: `Not built yet: built when ${when}.`, tip: `Agreed, not built yet: built when ${when}` };
}

/**
 * Each option of a part as `get(optionId)` names it, where that value is built, else its default;
 * an option not allowed with the others picked (`needs`) is at its default too.
 */
export function pickedOf(part, get) {
    const picked = {};
    for (const o of part.options ?? []) {
        const v = get(o.id);
        picked[o.id] = valuesOf(o).some(x => x.id === v && isBuilt(o, x)) ? v : o.default;
    }
    for (const o of part.options ?? []) if (whyNot(o, picked) || whyNotValue(valuesOf(o).find(v => v.id === picked[o.id]), picked)) picked[o.id] = o.default;
    return picked;
}

/**
 * Why one value of an option is not shown with the others picked, or '' when it is. A value's
 * `needs` is one set of conditions as an option's, or a list of sets any one of which will do;
 * its `why` the house's reason.
 */
export function whyNotValue(value, picked) {
    if (!value?.needs) return '';
    const met = set => Object.entries(set).every(([other, allowed]) => allowed.includes(picked[other]));
    return [value.needs].flat().some(met) ? '' : value.why ?? 'not with these';
}

/**
 * Every condition of an option's `needs` the others picked do not meet, each `{ option, allowed,
 * why }`: the other option's id, the values it would need, the house's reason. [] when shown.
 */
export function needsOf(option, picked) {
    return Object.entries(option.needs ?? {}).filter(([other, allowed]) => !allowed.includes(picked[other]))
        .map(([other, allowed]) => ({ option: other, allowed, why: (typeof option.why === 'object' ? option.why[other] : option.why) ?? '' }));
}

/**
 * A value's unmet conditions, as needsOf's, one list for each of its sets (any one set will do,
 * the value's `why` on each); [] when the value is shown.
 */
export function needsOfValue(value, picked) {
    if (!value?.needs) return [];
    const sets = [value.needs].flat().map(set => needsOf({ needs: set, why: value.why }, picked));
    return sets.some(s => s.length === 0) ? [] : sets;
}

/** Why an option is not shown with the others picked, or '' when it is. */
export function whyNot(option, picked) {
    for (const [other, allowed] of Object.entries(option.needs ?? {})) {
        if (!allowed.includes(picked[other])) return (typeof option.why === 'object' ? option.why[other] : option.why) ?? 'not with ' + other;
    }
    return '';
}
