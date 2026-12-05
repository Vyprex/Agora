// Safe zero-dependency Markdown renderer for session messages and thinking blocks.
// Escapes all raw HTML first, renders fenced code blocks with Copy/Wrap controls and lightweight
// token tinting, plus headings, lists, tables, blockquotes, inline code, emphasis, and links.

import { esc } from './format.js';
import { iconSvg } from './house-kit/icons.js';

const KEYWORDS = new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'default', 'delete',
    'else', 'enum', 'export', 'extends', 'false', 'finally', 'fn', 'for', 'from', 'function',
    'if', 'impl', 'import', 'in', 'interface', 'let', 'match', 'mut', 'new', 'null', 'pub',
    'return', 'self', 'static', 'struct', 'switch', 'this', 'throw', 'true', 'try', 'type',
    'typeof', 'undefined', 'use', 'var', 'void', 'while', 'yield', 'SELECT', 'FROM', 'WHERE',
    'CREATE', 'TABLE', 'ALTER', 'INDEX', 'INSERT', 'UPDATE', 'DELETE', 'BEGIN', 'COMMIT',
]);

const HASH_COMMENT_LANGS = new Set([
    'sh', 'bash', 'zsh', 'shell', 'py', 'python', 'rb', 'ruby', 'yaml', 'yml', 'toml', 'ini',
    'conf', 'dockerfile', 'makefile', 'perl', 'r', 'powershell', 'ps1',
]);

const PLAIN_LANGS = new Set([
    '', 'text', 'txt', 'plain', 'plaintext', 'log', 'output', 'console',
]);

/** Lightweight syntax tinting over already-plain source text (escaped before wrapping). */
export function highlightCode(raw, lang = '') {
    const cleanLang = (lang || '').trim().split(/\s+/)[0].toLowerCase();
    if (!raw) return '';
    if (PLAIN_LANGS.has(cleanLang)) return esc(raw);
    if (cleanLang === 'diff') {
        return raw.split('\n').map(line => {
            let cls = '';
            if (line.startsWith('@@')) cls = 'hunk';
            else if (
                line.startsWith('diff --git ')
                || line.startsWith('index ')
                || line.startsWith('--- ')
                || line.startsWith('+++ ')
                || line.startsWith('\\ No newline')
            ) cls = 'meta';
            else if (line.startsWith('+')) cls = 'add';
            else if (line.startsWith('-')) cls = 'del';
            return `<span class="ag-diff-line ${cls}">${esc(line)}</span>`;
        }).join('\n');
    }

    const allowHashComments = HASH_COMMENT_LANGS.has(cleanLang);
    const tokenRe = allowHashComments
        ? /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|(?<![A-Za-z0-9_])'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b\d+(?:[._]\d+)*\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g
        : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|(?<![A-Za-z0-9_])'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\b\d+(?:[._]\d+)*\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = tokenRe.exec(raw)) !== null) {
        if (m.index > last) out += esc(raw.slice(last, m.index));
        const tok = m[0];
        if (tok.startsWith('//') || tok.startsWith('/*') || (allowHashComments && tok.startsWith('#'))) {
            out += `<span class="ag-tok-com">${esc(tok)}</span>`;
        } else if (tok[0] === '"' || tok[0] === "'" || tok[0] === '`') {
            out += `<span class="ag-tok-str">${esc(tok)}</span>`;
        } else if (/^\d/.test(tok)) {
            out += `<span class="ag-tok-num">${esc(tok)}</span>`;
        } else if (KEYWORDS.has(tok)) {
            out += `<span class="ag-tok-kw">${esc(tok)}</span>`;
        } else {
            out += esc(tok);
        }
        last = tokenRe.lastIndex;
    }
    if (last < raw.length) out += esc(raw.slice(last));
    return out;
}

function formatEmphasis(str) {
    let out = str
        .replace(/\*\*\*(?!\s)((?:(?!\*\*\*).)+?)(?<!\s)\*\*\*/g, '<strong><em>$1</em></strong>')
        .replace(/\*\*(?!\s)((?:(?!\*\*).)+?)(?<!\s)\*\*/g, (_, inner) => `<strong>${formatEmphasis(inner)}</strong>`)
        .replace(/(?<![*\w])\*(?!\s)((?:[^*\n]|(?<=\w)\*(?=\w))+?)(?<!\s)\*(?!\*)/g, '<em>$1</em>')
        .replace(/~~(?!\s)((?:(?!~~)[^\n])+?)(?<!\s)~~/g, '<del>$1</del>');
    return out;
}

/** Scans [label](https://...) links supporting balanced parentheses inside URLs. */
function replaceLinksWithSlots(s, slots) {
    let out = '';
    let i = 0;
    while (i < s.length) {
        if (s[i] !== '[') {
            out += s[i++];
            continue;
        }
        // Find matching closing ']' on the same line.
        let closeBracket = -1;
        let bDepth = 1;
        for (let j = i + 1; j < s.length; j++) {
            if (s[j] === '\n') break;
            if (s[j] === '[') bDepth++;
            else if (s[j] === ']') {
                bDepth--;
                if (bDepth === 0) {
                    closeBracket = j;
                    break;
                }
            }
        }
        if (closeBracket === -1 || s[closeBracket + 1] !== '(') {
            out += s[i++];
            continue;
        }
        const urlStart = closeBracket + 2;
        const rest = s.slice(urlStart);
        if (!/^https?:\/\//.test(rest)) {
            out += s[i++];
            continue;
        }
        let closeParen = -1;
        let pDepth = 1;
        for (let j = urlStart; j < s.length; j++) {
            const ch = s[j];
            if (ch === '\n' || /\s/.test(ch)) break;
            if (ch === '(') pDepth++;
            else if (ch === ')') {
                pDepth--;
                if (pDepth === 0) {
                    closeParen = j;
                    break;
                }
            }
        }
        if (closeParen === -1) {
            out += s[i++];
            continue;
        }
        const label = s.slice(i + 1, closeBracket);
        const url = s.slice(urlStart, closeParen);
        const idx = slots.push(`<a class="ag-md-link" href="${url}" target="_blank" rel="noopener noreferrer">${formatEmphasis(label)}</a>`) - 1;
        out += `\u0000${idx}\u0000`;
        i = closeParen + 1;
    }
    return out;
}

function renderInline(text) {
    // Protect inline code spans and links in slots so emphasis syntax inside backticks or URLs stays literal.
    const slots = [];
    let s = esc(text).replace(/`([^`\n]+)`/g, (_, code) => {
        const idx = slots.push(`<code class="ag-inline-code">${code}</code>`) - 1;
        return `\u0000${idx}\u0000`;
    });

    // Links: [label](https://... or http://...) with balanced parentheses in URLs.
    s = replaceLinksWithSlots(s, slots);
    // Strong, emphasis, strikethrough.
    s = formatEmphasis(s);

    while (/\u0000\d+\u0000/.test(s)) {
        s = s.replace(/\u0000(\d+)\u0000/g, (_, idx) => slots[Number(idx)]);
    }
    return s;
}

function renderCodeBlock(lang, code) {
    const trimmed = code.replace(/\n$/, '');
    const safeLang = (lang || '').trim();
    const label = safeLang || 'text';
    const rawAttr = esc(trimmed);
    return `
        <div class="ag-md-code" data-code-block>
            <div class="ag-md-code-head">
                <span class="ag-md-code-lang ag-mono">${esc(label)}</span>
                <div class="ag-md-code-actions">
                    <button type="button" class="ag-micro-pill" data-code-wrap aria-pressed="false" title="Toggle line wrap">Wrap</button>
                    <button type="button" class="ag-micro-pill" data-copy-text="${rawAttr}" title="Copy code">
                        ${iconSvg('content')}
                        <span>Copy</span>
                    </button>
                </div>
            </div>
            <pre class="ag-md-code-pre"><code>${highlightCode(trimmed, safeLang)}</code></pre>
        </div>
    `;
}

function isTableRow(line) {
    return /^\s*\|.+\|\s*$/.test(line);
}

function isTableDivider(line) {
    return /^\s*\|[\s:|-]+\|\s*$/.test(line);
}

/** Splits Markdown table cells on unescaped pipes outside inline backtick code spans. */
function splitTableCells(line) {
    let inner = line.trim();
    if (inner.startsWith('|')) inner = inner.slice(1);
    if (inner.endsWith('|') && !inner.endsWith('\\|')) inner = inner.slice(0, -1);

    const cells = [];
    let cur = '';
    let inCode = false;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (ch === '\\' && inner[i + 1] === '|' && !inCode) {
            cur += '|';
            i++;
            continue;
        }
        if (ch === '`') {
            inCode = !inCode;
            cur += ch;
            continue;
        }
        if (ch === '|' && !inCode) {
            cells.push(cur.trim());
            cur = '';
            continue;
        }
        cur += ch;
    }
    cells.push(cur.trim());
    return cells;
}

/** Splits source into prose and line-anchored fenced code blocks (backticks and tildes). */
function splitFencedBlocks(raw) {
    const lines = raw.split('\n');
    const parts = [];
    let proseBuf = [];
    let i = 0;

    const flushProse = () => {
        if (proseBuf.length) {
            parts.push({ kind: 'prose', text: proseBuf.join('\n') });
            proseBuf = [];
        }
    };

    while (i < lines.length) {
        const openMatch = /^[ \t]{0,3}(`{3,}|~{3,})([^\n]*)$/.exec(lines[i]);
        const isValidOpen = openMatch && !(openMatch[1][0] === '`' && openMatch[2].includes('`'));
        if (!isValidOpen) {
            proseBuf.push(lines[i]);
            i++;
            continue;
        }
        flushProse();
        const fenceChar = openMatch[1][0];
        const fenceLen = openMatch[1].length;
        const lang = openMatch[2].trim();
        const closeRe = new RegExp(`^[ \\t]{0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
        const codeLines = [];
        i++;
        while (i < lines.length && !closeRe.test(lines[i])) {
            codeLines.push(lines[i]);
            i++;
        }
        if (i < lines.length) i++; // consume closing fence
        parts.push({ kind: 'code', lang, code: codeLines.join('\n') });
    }
    flushProse();
    return parts;
}

/** Renders Markdown text into safe structured HTML for the session conversation stream. */
export function renderMarkdown(source) {
    const raw = String(source ?? '').replace(/\r\n/g, '\n');
    if (!raw.trim()) return '';

    const parts = splitFencedBlocks(raw);
    return parts.map(part => {
        if (part.kind === 'code') return renderCodeBlock(part.lang, part.code);
        return renderProse(part.text);
    }).join('');
}

function lineIndent(line) {
    let count = 0;
    for (let i = 0; i < line.length; i++) {
        if (line[i] === ' ') count++;
        else if (line[i] === '\t') count += 2;
        else break;
    }
    return count;
}

function matchListMarker(line) {
    const ul = /^([ \t]*)([-*•])\s+(.*)$/.exec(line);
    if (ul) return { type: 'ul', indent: lineIndent(ul[1]), text: ul[3] };
    const ol = /^([ \t]*)(\d+)\.\s+(.*)$/.exec(line);
    if (ol) return { type: 'ol', indent: lineIndent(ol[1]), text: ol[3] };
    return null;
}

function renderListBlock(lines, startIdx) {
    const first = matchListMarker(lines[startIdx]);
    if (!first) return { html: '', nextIdx: startIdx };

    const listType = first.type;
    const baseIndent = first.indent;
    const itemsHtml = [];
    let i = startIdx;

    while (i < lines.length) {
        const cur = matchListMarker(lines[i]);
        if (!cur || cur.indent !== baseIndent || cur.type !== listType) break;
        const itemLines = [cur.text];
        const nestedChunks = [];
        i++;

        while (i < lines.length) {
            if (!lines[i].trim()) break;
            const nextMarker = matchListMarker(lines[i]);
            if (nextMarker) {
                if (nextMarker.indent > baseIndent) {
                    const nested = renderListBlock(lines, i);
                    nestedChunks.push(nested.html);
                    i = nested.nextIdx;
                    continue;
                }
                break;
            }
            if (lineIndent(lines[i]) > baseIndent) {
                itemLines.push(lines[i].trim());
                i++;
                continue;
            }
            break;
        }
        itemsHtml.push(`<li>${itemLines.map(renderInline).join('<br>')}${nestedChunks.join('')}</li>`);
    }

    const tag = listType === 'ol' ? 'ol' : 'ul';
    const cls = listType === 'ol' ? 'ag-md-list ag-md-ol' : 'ag-md-list';
    return { html: `<${tag} class="${cls}">${itemsHtml.join('')}</${tag}>`, nextIdx: i };
}

function renderProse(text) {
    const lines = text.split('\n');
    const out = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        if (!line.trim()) { i++; continue; }

        // Horizontal rule
        if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
            out.push('<hr class="ag-md-hr">');
            i++;
            continue;
        }

        // Heading (# through ###### mapped onto h3..h6)
        const head = /^(#{1,6})\s+(.+)$/.exec(line.trim());
        if (head) {
            const mdLevel = head[1].length;
            const styleLevel = Math.min(4, mdLevel);
            const tagLevel = Math.min(6, mdLevel + 2);
            out.push(`<h${tagLevel} class="ag-md-h ag-md-h${styleLevel}">${renderInline(head[2])}</h${tagLevel}>`);
            i++;
            continue;
        }

        // Table
        if (isTableRow(line) && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
            const headers = splitTableCells(line);
            i += 2;
            const rows = [];
            while (i < lines.length && isTableRow(lines[i])) {
                rows.push(splitTableCells(lines[i]));
                i++;
            }
            out.push(`
                <div class="ag-md-table-wrap">
                    <table class="ag-md-table">
                        <thead><tr>${headers.map(h => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>
                        <tbody>${rows.map(r => `<tr>${headers.map((_, ci) => `<td>${renderInline(r[ci] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody>
                    </table>
                </div>
            `);
            continue;
        }

        // Blockquote (recursive, supporting nested quotes, lists, headings, and code blocks)
        if (/^\s*>\s?/.test(line)) {
            const qLines = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                qLines.push(lines[i].replace(/^\s*>\s?/, ''));
                i++;
            }
            out.push(`<blockquote class="ag-md-quote">${renderMarkdown(qLines.join('\n'))}</blockquote>`);
            continue;
        }

        // Unordered or ordered list (supporting nested sub-lists)
        if (matchListMarker(line)) {
            const parsed = renderListBlock(lines, i);
            out.push(parsed.html);
            i = parsed.nextIdx;
            continue;
        }

        // Paragraph (collect contiguous plain lines)
        const para = [];
        while (
            i < lines.length
            && lines[i].trim()
            && !/^(#{1,6})\s+/.test(lines[i].trim())
            && !matchListMarker(lines[i])
            && !/^\s*>\s?/.test(lines[i])
            && !/^\s*([-*_])\1{2,}\s*$/.test(lines[i])
            && !(isTableRow(lines[i]) && i + 1 < lines.length && isTableDivider(lines[i + 1]))
        ) {
            para.push(lines[i]);
            i++;
        }
        out.push(`<p class="ag-md-p">${para.map(renderInline).join('<br>')}</p>`);
    }

    return out.join('');
}
