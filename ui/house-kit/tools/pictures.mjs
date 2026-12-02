// Pictures of a part of kit.html for the owner to look at, read-only: each width and theme, closed
// and with its first row opened, the list's columns as drawn, and the printed markup.
// Usage: node kit/web/tools/pictures.mjs <folder> <part?options> [widths] [themes] [option]
//   e.g. node kit/web/tools/pictures.mjs out "list?sub-rows=on&picks=off&head=none" 1400,1100 midnight,amber hide
// Writes <folder>/<part>-<width>-<theme>-closed.png and -opened.png, <folder>/markup.html and, with
// an option named, <folder>/<part>-side-<option>.png, the side scrolled to that option's control;
// prints, per picture, the stage's width, the first row's columns and what the list hides.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, wait } from '../../../checks/browser.mjs';
import { serveKit } from '../test/server.mjs';

const [folder, place, widths = '1400,1100', themes = 'midnight,amber', option] = process.argv.slice(2);
if (!folder || !place) { console.error('usage: pictures.mjs <folder> <part?options> [widths] [themes]'); process.exit(2); }
mkdirSync(folder, { recursive: true });
const part = place.split('?')[0];
const { server, port } = await serveKit();
const p = await launch({ width: 1400, height: 1000 });
const stage = `document.querySelector('.kc-stage iframe').contentDocument`;
const until = async (expr, ms = 5000) => { for (let t = 0; t < ms; t += 100) { if (await p.js(expr)) return true; await wait(100); } return false; };
const read = () => p.js(`(() => { const d = ${stage}, row = d.querySelector('.hk-row'), list = row?.closest('[data-hk-hiding], .hk-list, ul, ol') ?? row?.parentElement;
    const host = d.querySelector('#stage') ?? d.body;
    return { stage: Math.round(host.getBoundingClientRect().width),
        columns: row ? [...row.children].map(c => Math.round(c.getBoundingClientRect().width)).join(' ') : null,
        hiding: d.querySelector('[data-hk-hiding]')?.dataset.hkHiding ?? '', squeezed: !!d.querySelector('[data-hk-squeezed]'),
        cut: row ? [...d.querySelectorAll('.hk-row .hk-title, .hk-row-text')].filter(e => e.scrollWidth > e.clientWidth).length : 0 }; })()`);

try {
    for (const width of widths.split(',').map(Number)) {
        for (const theme of themes.split(',')) {
            await p.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
            await p.open(`http://localhost:${port}/kit.html#${place}`, 300);
            await p.reload(1500);
            await until(`${stage}?.readyState === 'complete'`);
            // Chosen through the top bar's menu, as a person does: it paints the page and the stage and is stored.
            await p.click('[data-menu="kc-theme"]'); await wait(300);
            await p.js(`document.querySelector('#kc-theme [data-value=${JSON.stringify(theme)}]').click()`);
            if (!(await until(`document.getElementById('kc-theme').getAttribute('value') === ${JSON.stringify(theme)}`))) throw new Error(`theme ${theme} not chosen`);
            await wait(400);
            const name = join(folder, `${part}-${width}-${theme}`);
            await p.shot(`${name}-closed.png`);
            console.log(`${width} ${theme} closed`, JSON.stringify(await read()));
            const opened = await p.js(`(() => { const t = ${stage}.querySelector('.hk-row-toggle'); if (!t) return false; t.click(); return true; })()`);
            if (opened) {
                await wait(600);
                await p.shot(`${name}-opened.png`);
                console.log(`${width} ${theme} opened`, JSON.stringify(await read()));
            }
        }
    }
    if (option) {
        const there = await p.js(`(() => { const o = document.querySelector('[data-option=${JSON.stringify(option)}]'); if (!o) return false; o.scrollIntoView({ block: 'center' }); return true; })()`);
        if (!there) throw new Error(`no option ${option} on the side`);
        await wait(300);
        await p.shot(join(folder, `${part}-side-${option}.png`));
        console.log(`side: ${option}`, await p.js(`document.querySelector('[data-option=${JSON.stringify(option)}]').innerText.replace(/\\s+/g, ' ')`));
    }
    const markup = await p.js(`document.getElementById('kc-code')?.textContent ?? ''`);
    writeFileSync(join(folder, 'markup.html'), markup);
    console.log(`markup: ${markup.split('\n').length} lines in ${join(folder, 'markup.html')}`);
    console.log('page errors:', p.errors.length ? p.errors : 'none');
} finally {
    await p.close();
    server.kill();
}
