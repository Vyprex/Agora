// How a list in kit.html narrows, read-only: at each window width, its rows' tracks, gap and end
// room, what hides, the title's cell against what its first title needs and the longest title's words, and, with its first row
// opened, where the sub-rows' last column ends against the rows'. Then, on a bare grid, whether
// minmax(floor, width) columns fill before a minmax(need, 1fr) title grows.
// Usage: node kit/web/tools/narrowing.mjs [part?options] [widths]
//   default: the queue (list?sub-rows=on&picks=off&picture=cover&head=none&search=none&sort=none&bar=progress&gap=24),
//   1400,1300,1200,1100,1000,900,800
import { launch, wait } from '../../../checks/browser.mjs';
import { serveKit } from '../test/server.mjs';
const place = process.argv[2] ?? 'list?sub-rows=on&picks=off&picture=cover&head=none&search=none&sort=none&bar=progress&gap=24';
const widths = (process.argv[3] ?? '1400,1300,1200,1100,1000,900,800').split(',').map(Number);
const { server, port } = await serveKit();
const p = await launch({ width: 1400, height: 1000 });
const stage = `document.querySelector('.kc-stage iframe').contentDocument`;
const until = async (expr, ms = 5000) => { for (let t = 0; t < ms; t += 100) { if (await p.js(expr)) return true; await wait(100); } return false; };
try {
  for (const width of widths) {
    await p.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
    await p.open(`http://localhost:${port}/kit.html#${place}`, 300);
    await p.reload(1500);
    await until(`${stage}?.readyState === 'complete'`);
    await wait(400);
    await p.js(`(() => { const t = ${stage}.querySelector('.hk-row-toggle'); t?.click(); })()`);
    await wait(600);
    const r = await p.js(`(() => { const d = ${stage};
      const row = d.querySelector('.hk-row-group > .hk-row'); const list = row.closest('hk-picks, .hk-list');
      const L = list.getBoundingClientRect(); const s = getComputedStyle(row);
      const cells = [...row.children].filter(c => getComputedStyle(c).display !== 'none');
      const titleText = row.querySelector('.hk-row-text > :first-child');
      const main = row.querySelector('.hk-row-main');
      const sub = d.querySelector('.hk-sub-rows'); const subRow = sub?.querySelector('.hk-row');
      const subList = sub?.querySelector('.hk-list'); const sb = sub?.querySelector('hk-scrollbar');
      const R = e => Math.round(e.getBoundingClientRect().right - L.left);
      return { list: Math.round(L.width), tracks: s.gridTemplateColumns, gap: s.columnGap, pad: s.paddingLeft + ' / ' + s.paddingRight,
        cells: cells.map(c => Math.round(c.getBoundingClientRect().width)).join(' '),
        lastRight: R(cells.at(-1)), lastTextRight: Math.round(Math.max(...[...cells.at(-1).getClientRects()].map(x => x.right)) - L.left),
        titleCell: Math.round(main.parentElement === row ? main.getBoundingClientRect().width : 0), titleNeeds: titleText.scrollWidth, titleShown: titleText.clientWidth,
        longest: Math.max(...[...list.querySelectorAll('.hk-row-group > .hk-row .hk-row-text > :first-child')].map(e => e.scrollWidth)),
        hiding: list.dataset.hkHiding ?? '', squeezed: list.hasAttribute('data-hk-squeezed'),
        sub: sub ? { box: Math.round(sub.getBoundingClientRect().left - L.left) + '..' + R(sub), scrollbar: sb.hidden ? 'hidden' : Math.round(sb.getBoundingClientRect().width), subPad: getComputedStyle(subRow).paddingRight, subLastRight: R(subRow.lastElementChild), subTracks: getComputedStyle(subRow).gridTemplateColumns, overflows: sub.querySelector('.hk-scroll-area').scrollHeight > sub.querySelector('.hk-scroll-area').clientHeight } : null }; })()`);
    console.log(width, JSON.stringify(r));
  }
  await p.open('data:text/html,<body style="margin:0">', 300);
  const grid = await p.js(`(() => { const out = {};
    for (const w of [1100, 800, 700, 618]) {
      document.body.innerHTML = '<div id=g style="display:grid;width:' + w + 'px;column-gap:24px;grid-template-columns:32px minmax(174px,1fr) minmax(140px,220px) minmax(100px,120px) minmax(84px,88px)"><i></i><i></i><i></i><i></i><i></i></div>';
      out[w] = getComputedStyle(g).gridTemplateColumns; }
    return out; })()`);
  console.log('bare grid', JSON.stringify(grid));
} finally { await p.close(); server.kill(); }
