// Serves the kit folder on http://localhost:5178/, so kit.html can load the kit's modules (a
// browser refuses ES modules from file://). Usage: node kit/web/tools/serve.mjs [port]; port 0 takes
// one that is free, and says which.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const port = Number(process.argv[2] ?? 5178);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

createServer(async (req, res) => {
    const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!path.startsWith(root + sep) && path !== root) { res.writeHead(403).end(); return; }
    try {
        const body = await readFile(path.endsWith(sep) || path === root ? join(path, 'kit.html') : path);
        res.writeHead(200, { 'content-type': (types[extname(path)] ?? 'text/html') + '; charset=utf-8', 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end('not found'); }
}).on('error', e => {
    if (e.code !== 'EADDRINUSE') throw e;
    console.log(`Port ${port} is taken already: if that is this server, kit.html is on http://localhost:${port}/ (or give another port: node kit/web/tools/serve.mjs 5179)`);
    process.exit(1);
}).listen(port, '127.0.0.1', function () { console.log(`kit.html on http://localhost:${this.address().port}/`); });
