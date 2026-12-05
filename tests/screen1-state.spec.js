import { test, expect } from '@playwright/test';
import {
  openPrototype,
  openSessionFromDrawer,
  selectScenario,
  typeLikePerson,
  waitFrames,
} from './helpers.mjs';

test.describe('Screen 1 — state guards, multi-queue, switching & presets', () => {
  test('live countdowns never duplicate their reset prefix across ticks', async ({ page }) => {
    const errors = await openPrototype(page);

    // Check on-credits banner prefix on s-agy-search.
    await openSessionFromDrawer(page, 'Prototype screen layout and house-kit wiring');
    const creditsReset = page.locator('.ag-notices-stack [data-live-reset]').first();
    await expect(creditsReset).toBeVisible();
    await page.waitForTimeout(1200);
    const creditsText = await creditsReset.textContent();
    expect(creditsText).not.toMatch(/resets in\s+resets in/i);

    // Check continue-at-reset banner and Account popover reset prefixes on s-agy-limits.
    await openSessionFromDrawer(page, 'WebView2 debugging port reachability check');
    const bannerNotice = page.locator('.ag-notices-stack .hk-notice').first();
    await expect(bannerNotice).toBeVisible();
    await page.waitForTimeout(1200);
    const bannerText = await bannerNotice.textContent();
    expect(bannerText).not.toMatch(/resets in\s+resets in/i);
    expect(bannerText).not.toMatch(/\bin\s+resets in\b/i);

    await page.locator('button.ag-account-chip').first().click();
    const accPopover = page.getByRole('dialog', { name: 'Account and session details' }).or(
      page.locator('hk-popover[aria-label="Account and session details"]')
    );
    await expect(accPopover).toBeVisible();
    const popReset = accPopover.locator('[data-live-reset]').first();
    await expect(popReset).toBeVisible();
    await page.waitForTimeout(1200);
    expect(await popReset.textContent()).not.toMatch(/resets in\s+resets in/i);

    expect(errors).toEqual([]);
  });

  test('read-only and state guards block commands on stopped-limit and terminal sessions', async ({ page }) => {
    const errors = await openPrototype(page);

    // stopped-limit disables composer, keeps account switching available.
    await openSessionFromDrawer(page, 'Release notes draft for v0.4');
    const limitComposer = page.getByPlaceholder(/stopped at account limit/i);
    await expect(limitComposer).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();

    // Open in real CLI is disabled for in-terminal and stopped-restart sessions.
    await openSessionFromDrawer(page, 'Interactive rebase and merge verification');
    await page.getByRole('button', { name: 'Session menu' }).click();
    const menu = page.locator('hk-popover[aria-label="Session menu"]');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Open in real CLI' })).toBeDisabled();
    await page.keyboard.press('Escape');

    // Resume here from in-terminal opens warning dialog and clears terminal state.
    await page.getByRole('button', { name: 'Resume here' }).click();
    const warnDialog = page.getByRole('dialog', { name: 'Session still running in terminal' });
    await expect(warnDialog).toBeVisible();
    await warnDialog.getByRole('button', { name: 'Resume anyway' }).click();
    await expect(warnDialog).toBeHidden();
    await expect(page.getByPlaceholder('Message session (/ commands, @ files)…')).toBeEnabled();

    // stopped-restart also disables Open in real CLI.
    await openSessionFromDrawer(page, 'Zero-downtime index backfill script');
    await page.getByRole('button', { name: 'Session menu' }).click();
    await expect(page.locator('hk-popover[aria-label="Session menu"]').getByRole('button', { name: 'Open in real CLI' })).toBeDisabled();

    expect(errors).toEqual([]);
  });

  test('rewind disables Files only when no diffs exist and preserves existing drafts', async ({ page }) => {
    const errors = await openPrototype(page);

    // s-long-path has 0 diffs, so Files only is disabled.
    await openSessionFromDrawer(page, 'Idempotent retry key for warehouse sync worker');
    const firstRewind = page.getByRole('button', { name: 'Rewind here' }).first();
    await firstRewind.click({ force: true });
    const rewindDialog = page.getByRole('dialog', { name: 'Rewind session' });
    await expect(rewindDialog).toBeVisible();
    await expect(rewindDialog.locator('button[data-rewind-mode="files"]')).toBeDisabled();
    await rewindDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(rewindDialog).toBeHidden();

    // s-auth-refactor has diffs: write a draft first, rewind, and confirm draft is preserved.
    await openSessionFromDrawer(page, 'Session cookie rotation and replay guard');
    const composer = page.getByPlaceholder('Message session (/ commands, @ files)…');
    await typeLikePerson(composer, 'Keep this draft intact');
    await page.getByRole('button', { name: 'Rewind here' }).first().click({ force: true });
    await expect(rewindDialog).toBeVisible();
    await expect(rewindDialog.locator('button[data-rewind-mode="files"]')).toBeEnabled();
    await rewindDialog.locator('button[data-rewind-mode="conversation"]').click();
    await expect(rewindDialog).toBeHidden();
    await expect(composer).toHaveValue(/Keep this draft intact/);

    expect(errors).toEqual([]);
  });

  test('multi-message queue supports Queue, Edit without clobbering draft, Remove and Send now', async ({ page }) => {
    const errors = await openPrototype(page);
    await openSessionFromDrawer(page, 'Streaming JSONL parser allocation pass');

    // Starts with 1 queued message (q-1) and switchAtNextStop note.
    await expect(page.locator('.ag-notices-stack')).toContainText(
      'Waiting for current turn, background work and queued message'
    );
    await expect(page.locator('.ag-queued-banner')).toHaveCount(1);

    // Queue a second message while working.
    const composer = page.getByPlaceholder('Queue a message for this turn (/ commands, @ files)…');
    await typeLikePerson(composer, 'Follow-up benchmark comparison');
    await page.getByRole('button', { name: 'Queue', exact: true }).click();
    await expect(page.locator('.ag-queued-banner')).toHaveCount(2);
    await expect(page.locator('.ag-queued-banner').first()).toContainText('Queued 1/2');

    // Type a draft, click Edit on second queued item, confirm both draft and queued text remain.
    await typeLikePerson(composer, 'Existing draft note');
    await page.locator('.ag-queued-banner').nth(1).getByRole('button', { name: 'Edit' }).click();
    await expect(page.locator('.ag-queued-banner')).toHaveCount(1);
    await expect(composer).toBeFocused();
    await expect(composer).toHaveValue(/Existing draft note/);
    await expect(composer).toHaveValue(/Follow-up benchmark comparison/);

    // Clear composer and queue another item, then test Remove.
    await composer.fill('');
    await typeLikePerson(composer, 'Disposable queued note');
    await page.getByRole('button', { name: 'Queue', exact: true }).click();
    await expect(page.locator('.ag-queued-banner')).toHaveCount(2);
    await page.locator('.ag-queued-banner').nth(1).getByRole('button', { name: 'Remove' }).click();
    await expect(page.locator('.ag-queued-banner')).toHaveCount(1);

    // Send now interrupts current turn and promotes queued message.
    await page.locator('.ag-queued-banner').first().getByRole('button', { name: 'Send now' }).click();
    await expect(page.locator('.ag-queued-banner')).toHaveCount(0);
    await expect(page.locator('.ag-stream')).toContainText(
      'Also measure peak RSS on the 50 MB synthetic transcript fixture before committing.'
    );

    expect(errors).toEqual([]);
  });

  test('switching respects automations, credits, fallback notes, stale refresh and cancels permissions', async ({ page }) => {
    const errors = await openPrototype(page);

    // 1. Stale figures hint and Refresh button on s-agy-limits, plus skipped credit account note.
    await openSessionFromDrawer(page, 'WebView2 debugging port reachability check');
    await expect(page.locator('.ag-notices-stack')).toContainText('Main is on credits and was skipped by automation');
    await page.locator('button.ag-account-chip').first().click();
    const accPopover = page.locator('hk-popover[aria-label="Account and session details"]');
    await expect(accPopover).toContainText('Figures are over an hour old — refresh before switching.');
    await accPopover.getByRole('button', { name: 'Refresh' }).click();
    await expect(accPopover).not.toContainText('Figures are over an hour old');
    await page.keyboard.press('Escape');

    // 2. Failed resume shows paused-automation note.
    await openSessionFromDrawer(page, 'SQLite WAL checkpoint lock investigation');
    await expect(page.locator('.ag-notices-stack')).toContainText('Automations paused for this session until you act.');

    // 3. Exempt + model fallback + Switch all on s-docs-cleanup.
    await openSessionFromDrawer(page, 'Release notes draft for v0.4');
    await expect(page.locator('.ag-notices-stack')).toContainText('exempt from automations');
    await expect(page.locator('.ag-notices-stack')).toContainText('falls back to Sonnet 4.6');
    await page.getByRole('button', { name: /Switch all/ }).click();
    await expect(page.locator('.hk-messages')).toContainText('Switched');

    // 4. Countdown Switch now on s-sync-engine routes to Personal after Reset.
    await page.getByRole('complementary', { name: 'Prototype controls' }).getByRole('button', { name: 'Reset' }).click();
    await waitFrames(page, 2);
    await openSessionFromDrawer(page, 'Git sync conflict-free per-PC file layout');
    await expect(page.locator('.ag-notices-stack [data-live-countdown="cd-claude-work"]')).toBeVisible();
    await page.getByRole('button', { name: 'Switch now' }).click();
    await expect(page.locator('button.ag-account-chip').first()).toContainText('Personal');
    await expect(page.locator('.ag-stream')).toContainText('Switched');

    // 5. All-refused scenario recomputes Continue at reset cleanly.
    await selectScenario(page, 'All refused');
    await expect(page.locator('.ag-notices-stack')).toContainText('Every Claude Code account is refused.');
    await page.getByRole('button', { name: 'Continue at reset' }).click();
    await expect(page.locator('.ag-notices-stack')).toContainText('Continue at reset queued');

    expect(errors).toEqual([]);
  });

  test('toggling a Settings transcript checkbox while on Raw trace switches preset to custom', async ({ page }) => {
    const errors = await openPrototype(page);

    await page.getByRole('link', { name: 'Settings' }).click();
    const presets = page.getByRole('group', { name: 'Transcript presets' });
    await expect(presets).toBeVisible();

    const rawBtn = presets.getByRole('button', { name: 'Raw trace' });
    await rawBtn.click();
    await expect(rawBtn).toHaveClass(/is-active/);

    const thinkingBox = page.getByLabel('Show thinking blocks open by default');
    await expect(thinkingBox).toBeChecked();
    await thinkingBox.uncheck();

    await expect(rawBtn).not.toHaveClass(/is-active/);
    await expect(thinkingBox).not.toBeChecked();
    await expect(page.getByLabel('Always show turn token counts and timing')).toBeChecked();

    expect(errors).toEqual([]);
  });
});
