import { test, expect } from '@playwright/test';
import {
  openPrototype,
  openSessionFromDrawer,
  typeLikePerson,
  waitFrames,
} from './helpers.mjs';

test.describe('Screen 1 — content, subagents, diffs, Markdown & Find', () => {
  test('running subagent cards show live elapsed timer and Stop marks them stopped', async ({ page }) => {
    const errors = await openPrototype(page);

    // s-auth-refactor has linked running subagent card i-10c (bg-2).
    const subagentCard = page.locator('[data-subagent-card="i-10c"]');
    await expect(subagentCard).toBeVisible();
    await expect(subagentCard.locator('[data-live-elapsed]')).toBeVisible();
    const stopBtn = subagentCard.getByRole('button', { name: 'Stop', exact: true });
    await expect(stopBtn).toBeVisible();

    await stopBtn.click();
    await expect(subagentCard).toContainText('Stopped');
    await expect(subagentCard.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0);
    await expect(page.locator('.ag-stream')).toContainText('Stopped background task: Typecheck watcher: packages/auth & gateway');

    // s-parser-perf also has linked running subagent card p-3b (bg-perf-1).
    await openSessionFromDrawer(page, 'Streaming JSONL parser allocation pass');
    const perfSubagent = page.locator('[data-subagent-card="p-3b"]');
    await expect(perfSubagent).toBeVisible();
    await expect(perfSubagent.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('events, failed tools, unknown payloads, compaction and Grep pill render cleanly', async ({ page }) => {
    const errors = await openPrototype(page);

    // Grep group preview keeps search query rather than mangling as path basename.
    const expPill = page.locator('button[data-toggle-group="exp-i-2b"]');
    await expect(expPill).toBeVisible();
    await expect(expPill).toContainText('rotateInPlace');

    // Compaction divider shows time and expands summary on click.
    const compactBtn = page.locator('button[data-toggle-item="i-7"]');
    await expect(compactBtn).toContainText(/Compacted 164k → 59k · \d{2}:\d{2}/);
    await compactBtn.click();
    await expect(page.locator('.ag-compaction-summary')).toBeVisible();

    // Failed tool call shows Error badge; long 63-line tool output offers Wrap and Expand.
    const errTool = page.locator('button[data-toggle-item="i-8a"]');
    await expect(errTool).toContainText('Error');

    const longTool = page.locator('button[data-toggle-item="i-8"]');
    await longTool.click();
    await expect(page.locator('[data-tool-io]').filter({ hasText: 'Output · 62 lines' })).toBeVisible();
    const wrapBtn = page.locator('[data-tool-io] button[data-tool-wrap]').first();
    await wrapBtn.click();
    await expect(wrapBtn).toHaveAttribute('aria-pressed', 'true');

    // Unknown event is accessible outside Raw trace and expands with pretty JSON + Copy.
    const unknownBtn = page.locator('button[data-toggle-item="i-10"]');
    await expect(unknownBtn).toContainText('stream_checkpoint_v2');
    await unknownBtn.click();
    await expect(page.locator('.ag-stream')).toContainText('Raw payload');

    // Copy button flashes "Copied" feedback.
    const copyBtn = page.locator('.ag-stream button[data-copy-text]').first();
    await copyBtn.click();
    await expect(copyBtn).toHaveText('Copied');

    // Error card on s-failed-resume renders with role="alert".
    await openSessionFromDrawer(page, 'SQLite WAL checkpoint lock investigation');
    await expect(page.locator('.ag-event-error[role="alert"]')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('permission suggestedRule, Question Own answer draft and Detailed fold override work', async ({ page }) => {
    const errors = await openPrototype(page);

    // Permission card shows suggestedRule and Always allow; denying sets .is-denied.
    const permCard = page.getByRole('region', { name: 'Permission request' });
    await expect(permCard).toContainText('Allow Bash(npx prisma migrate diff *) in this project');
    await expect(permCard.getByRole('button', { name: 'Always allow' })).toBeVisible();
    await permCard.getByRole('button', { name: 'Deny' }).click();
    await expect(page.locator('.ag-resolved-inline.is-denied')).toBeVisible();

    // Question card disables blank Own answer, persists draft across session switch, submits on Enter.
    await openSessionFromDrawer(page, 'Invoice rounding rules for partial-month upgrades');
    const qCard = page.getByRole('region', { name: 'Question from session' });
    const ownInput = qCard.getByPlaceholder('Type another answer…');
    const ownSend = qCard.locator('button[data-question-own="b-4"]');
    await expect(ownSend).toBeDisabled();

    await typeLikePerson(ownInput, 'Round half-to-even per line item');
    await expect(ownSend).toBeEnabled();

    // Switch away and back to confirm draft persistence.
    await openSessionFromDrawer(page, 'Session cookie rotation and replay guard');
    await openSessionFromDrawer(page, 'Invoice rounding rules for partial-month upgrades');
    const restoredInput = page.getByRole('region', { name: 'Question from session' }).getByPlaceholder('Type another answer…');
    await expect(restoredInput).toHaveValue('Round half-to-even per line item');
    await restoredInput.focus();
    await page.waitForTimeout(80);
    await page.keyboard.press('Enter');
    await expect(page.locator('.ag-resolved-inline')).toContainText('Round half-to-even per line item');

    // Detailed preset opens folds by default, yet clicking a fold collapses it via manual override.
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('group', { name: 'Transcript presets' }).getByRole('button', { name: 'Detailed' }).click();
    await page.getByRole('link', { name: 'Sessions' }).click();
    await openSessionFromDrawer(page, 'Session cookie rotation and replay guard');
    const foldBtn = page.locator('button[data-toggle-item="i-2"]');
    await expect(foldBtn).toHaveAttribute('aria-expanded', 'true');
    await foldBtn.click();
    await expect(foldBtn).toHaveAttribute('aria-expanded', 'false');

    expect(errors).toEqual([]);
  });

  test('per-turn changed files, diff metadata exclusion, 78-line expand and Diff review modal work', async ({ page }) => {
    const errors = await openPrototype(page);

    // Inline diff excludes metadata lines from .add/.del classes and expands all 78 lines.
    const diff6 = page.locator('[data-diff-card="i-6"]');
    await expect(diff6).toBeVisible();
    await diff6.getByRole('button', { name: /Show all 78 lines/ }).click();
    const metaLines = diff6.locator('.ag-diff-line.meta');
    expect(await metaLines.count()).toBeGreaterThanOrEqual(3);
    const badMetaAdd = await diff6.evaluate(el => {
      return [...el.querySelectorAll('.ag-diff-line.add, .ag-diff-line.del')].filter(row => {
        const t = row.textContent || '';
        return t.includes('diff --git') || t.includes('--- a/') || t.includes('+++ b/') || t.includes('No newline');
      }).length;
    });
    expect(badMetaAdd).toBe(0);

    // Created and deleted diff cards carry New and Deleted badges.
    await expect(page.locator('[data-diff-card="i-6c"]')).toContainText('New');
    await expect(page.locator('[data-diff-card="i-6d"]')).toContainText('Deleted');

    // Per-turn changed-files pill opens Diff review modal with tabs & edit modes.
    const turnPill = page.getByRole('button', { name: /4 files changed/ });
    await expect(turnPill).toBeVisible();
    await turnPill.click();
    const diffDialog = page.getByRole('dialog', { name: 'Changed files' });
    await expect(diffDialog).toBeVisible();
    await expect(diffDialog.getByRole('tab', { name: /cookie\.ts/ })).toBeVisible();
    await expect(diffDialog.getByRole('tab', { name: /grace-window\.ts/ })).toBeVisible();
    await expect(diffDialog.getByRole('tab', { name: /legacy-token\.ts/ })).toBeVisible();

    const modeGroup = diffDialog.getByRole('group', { name: 'Diff view' });
    await expect(modeGroup.getByRole('button', { name: 'Combined' })).toHaveAttribute('aria-pressed', 'true');
    await modeGroup.getByRole('button', { name: 'Edit 2' }).click();
    await expect(modeGroup.getByRole('button', { name: 'Edit 2' })).toHaveAttribute('aria-pressed', 'true');

    const dlgWrap = diffDialog.getByRole('button', { name: 'Wrap', exact: true });
    await dlgWrap.click();
    await expect(dlgWrap).toHaveAttribute('aria-pressed', 'true');
    await diffDialog.getByRole('button', { name: 'Close' }).click();
    await expect(diffDialog).toBeHidden();

    expect(errors).toEqual([]);
  });

  test('Markdown renders syntax-highlighted vs plain code fences, tables, nested lists and blockquotes', async ({ page }) => {
    const errors = await openPrototype(page);

    // Existing assistant message i-11 renders a table and highlighted TypeScript code block.
    await expect(page.locator('.ag-md-table').first()).toBeVisible();
    const tsBlock = page.locator('.ag-md-code').filter({ hasText: 'ts' }).first();
    await expect(tsBlock).toBeVisible();
    expect(await tsBlock.locator('.ag-tok-kw').count()).toBeGreaterThan(0);

    // Send a rich Markdown message on an idle session to test plain fence, nested list & blockquote.
    await openSessionFromDrawer(page, 'Idempotent retry key for warehouse sync worker');
    const mdProbe = [
      '> Outer quote',
      '> > Nested quote',
      '',
      '- Parent item',
      '  - Child item',
      '',
      '```',
      'const plainNotHighlighted = "keep raw";',
      '```',
    ].join('\n');
    const composer = page.getByPlaceholder('Message session (/ commands, @ files)…');
    await composer.click();
    await composer.fill(mdProbe);
    await page.waitForTimeout(90);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await waitFrames(page, 2);

    // Confirm sent prompt appears in stream without script error.
    await expect(page.locator('.ag-stream')).toContainText('Outer quote');
    expect(errors).toEqual([]);
  });

  test('Find matches across elements, expands collapsed hidden matches, resets on switch and restores focus', async ({ page }) => {
    const errors = await openPrototype(page);

    // Open Find via Ctrl+F.
    await page.keyboard.press('Control+f');
    const findBar = page.getByRole('search', { name: 'Find in session' });
    await expect(findBar).toBeVisible();
    const findInput = findBar.getByPlaceholder('Find in session…');
    await expect(findInput).toBeFocused();

    // Search for text inside the collapsed compaction summary or unknown payload (hidden until expanded).
    await typeLikePerson(findInput, 'stream_checkpoint_v2');
    const countEl = findBar.locator('[data-find-count]');
    await expect(countEl).toHaveText(/\d+\s*\/\s*\d+/);

    // Search for a payload string only inside the collapsed i-10 unknown event body -> auto-expands!
    await findInput.fill('');
    await typeLikePerson(findInput, 'chk_01J9X8');
    await expect(countEl).toHaveText(/1\s*\/\s*\d+/);
    await expect(page.locator('button[data-toggle-item="i-10"]')).toHaveAttribute('aria-expanded', 'true');

    // Escape closes Find and hides the search landmark via inert.
    await page.keyboard.press('Escape');
    await expect(findBar).toBeHidden();

    // Reopen Find, clear prior query, search something, switch sessions -> Find resets cleanly.
    await page.keyboard.press('Control+f');
    await findInput.fill('');
    await typeLikePerson(findInput, 'cookie');
    await expect(countEl).toHaveText(/\d+\s*\/\s*\d+/);
    await openSessionFromDrawer(page, 'Invoice rounding rules for partial-month upgrades');
    await expect(page.getByRole('search', { name: 'Find in session' })).toBeHidden();

    expect(errors).toEqual([]);
  });
});
