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

/** Lightweight syntax tinting over already-plain source text (escaped before wrapping). */
export function highlightCode(raw, lang = '') {
    const cleanLang = (lang || '').toLowerCase();
    if (!raw) return '';
    if (cleanLang === 'diff') {
        return raw.split('\n').map(line => {
            const cls = line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : line.startsWith('@@') ? 'hunk' : '';
            return `<span class="ag-diff-line ${cls}">${esc(line)}</span>`;
        }).join('\n');
    }

    const allowHashComments = HASH_COMMENT_LANGS.has(cleanLang);
    const tokenRe = allowHashComments
        ? /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:[._]\d+)*\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g
        : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:[._]\d+)*\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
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
    return str
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
        .replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
}

function renderInline(text) {
    // Protect inline code spans and links in slots so emphasis syntax inside backticks or URLs stays literal.
    const slots = [];
    let s = esc(text).replace(/`([^`\n]+)`/g, (_, code) => {
        const idx = slots.push(`<code class="ag-inline-code">${code}</code>`) - 1;
        return `\u0000${idx}\u0000`;
    });

    // Links: [label](https://... or http://...)
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
        const idx = slots.push(`<a class="ag-md-link" href="${url}" target="_blank" rel="noopener noreferrer">${formatEmphasis(label)}</a>`) - 1;
        return `\u0000${idx}\u0000`;
    });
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

function splitTableCells(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
}

/** Renders Markdown text into safe structured HTML for the session conversation stream. */
export function renderMarkdown(source) {
    const raw = String(source ?? '').replace(/\r\n/g, '\n');
    if (!raw.trim()) return '';

    // Split out fenced code blocks first so their contents are never parsed as prose.
    const parts = [];
    const fenceRe = /```([^\n`]*)\n([\s\S]*?)```/g;
    let last = 0;
    let m;
    while ((m = fenceRe.exec(raw)) !== null) {
        if (m.index > last) parts.push({ kind: 'prose', text: raw.slice(last, m.index) });
        parts.push({ kind: 'code', lang: m[1].trim(), code: m[2] });
        last = fenceRe.lastIndex;
    }
    if (last < raw.length) {
        const tail = raw.slice(last);
        const unclosed = /^([\s\S]*?)```([^\n`]*)\n([\s\S]*)$/.exec(tail);
        if (unclosed) {
            if (unclosed[1]) parts.push({ kind: 'prose', text: unclosed[1] });
            parts.push({ kind: 'code', lang: unclosed[2].trim(), code: unclosed[3] });
        } else {
            parts.push({ kind: 'prose', text: tail });
        }
    }

    return parts.map(part => {
        if (part.kind === 'code') return renderCodeBlock(part.lang, part.code);
        return renderProse(part.text);
    }).join('');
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

        // Blockquote
        if (/^\s*>\s?/.test(line)) {
            const qLines = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                qLines.push(lines[i].replace(/^\s*>\s?/, ''));
                i++;
            }
            out.push(`<blockquote class="ag-md-quote">${qLines.map(renderInline).join('<br>')}</blockquote>`);
            continue;
        }

        // Unordered list
        if (/^\s*[-*•]\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
                items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
                i++;
            }
            out.push(`<ul class="ag-md-list">${items.map(it => `<li>${renderInline(it)}</li>`).join('')}</ul>`);
            continue;
        }

        // Ordered list
        if (/^\s*\d+\.\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
                items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
                i++;
            }
            out.push(`<ol class="ag-md-list ag-md-ol">${items.map(it => `<li>${renderInline(it)}</li>`).join('')}</ol>`);
            continue;
        }

        // Paragraph (collect contiguous plain lines)
        const para = [];
        while (
            i < lines.length
            && lines[i].trim()
            && !/^(#{1,6})\s+/.test(lines[i].trim())
            && !/^\s*[-*•]\s+/.test(lines[i])
            && !/^\s*\d+\.\s+/.test(lines[i])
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
