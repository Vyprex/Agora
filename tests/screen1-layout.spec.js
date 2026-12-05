import { test, expect } from '@playwright/test';
import {
  attachErrorCollector,
  openPrototype,
  openSessionFromDrawer,
  typeLikePerson,
  waitFrames,
} from './helpers.mjs';

test.describe('Screen 1 — narrow 2x2 layout, composer, keyboard & pop-out sync', () => {
  test('2x2 narrow panes keep zero horizontal overflow, floating suggest, stream floor and hidden jump rail', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const errors = await openPrototype(page);

    // Switch to 2x2 layout preset via Customize view popover.
    await page.getByRole('button', { name: 'Customize view' }).click();
    const customize = page.locator('hk-popover[aria-label="Customize view"]');
    await expect(customize).toBeVisible();
    await customize.locator('[data-layout-preset="4-grid"]').click();
    await waitFrames(page, 3);

    // Verify workspace splitters expose aria-valuemin=25 and aria-valuemax=75.
    const splitters = page.getByRole('separator', { name: /Resize (columns|rows)/ });
    expect(await splitters.count()).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < (await splitters.count()); i++) {
      await expect(splitters.nth(i)).toHaveAttribute('aria-valuemin', '25');
      await expect(splitters.nth(i)).toHaveAttribute('aria-valuemax', '75');
    }

    // Check first occupied pane geometry: stream floor >= 96 px, no horizontal overflow, jump rail hidden below 460 px.
    const metrics = await page.evaluate(() => {
      const shell = document.querySelector('.ag-session-shell');
      const streamWrap = shell.querySelector('.ag-stream-wrap');
      const rail = shell.querySelector('.ag-jump-rail');
      const composer = shell.querySelector('textarea[data-composer-input]');
      return {
        shellWidth: shell.getBoundingClientRect().width,
        shellOverflow: shell.scrollWidth - shell.clientWidth,
        streamHeight: streamWrap.getBoundingClientRect().height,
        railDisplay: rail ? getComputedStyle(rail).display : 'none',
        composerPresent: !!composer,
      };
    });
    expect(metrics.shellOverflow).toBeLessThanOrEqual(1);
    expect(metrics.streamHeight).toBeGreaterThanOrEqual(96);
    if (metrics.shellWidth <= 460) {
      expect(metrics.railDisplay).toBe('none');
    }

    // Floating slash suggest opens above the composer without overflowing below viewport.
    const composer = page.locator('.ag-session-shell textarea[data-composer-input]').first();
    await typeLikePerson(composer, '/gri');
    const suggest = page.getByRole('listbox', { name: 'Slash commands and skills' });
    await expect(suggest).toBeVisible();
    const suggestPos = await page.evaluate(() => {
      const pop = document.querySelector('.ag-composer-suggest');
      const comp = pop.closest('.ag-composer-wrap')?.querySelector('.ag-composer') || document.querySelector('.ag-composer');
      const pr = pop.getBoundingClientRect();
      const cr = comp.getBoundingClientRect();
      return {
        position: getComputedStyle(pop).position,
        popBottom: pr.bottom,
        compTop: cr.top,
        viewportHeight: window.innerHeight,
      };
    });
    expect(suggestPos.position).toBe('absolute');
    expect(suggestPos.popBottom).toBeLessThanOrEqual(suggestPos.compTop + 2);
    expect(suggestPos.popBottom).toBeLessThanOrEqual(suggestPos.viewportHeight);

    expect(errors).toEqual([]);
  });

  test('composer slash Tab completes without sending, Enter sends, @ file inserts only and image paste attaches', async ({ page }) => {
    const errors = await openPrototype(page);
    await openSessionFromDrawer(page, 'Idempotent retry key for warehouse sync worker');

    const composer = page.getByPlaceholder('Message session (/ commands, @ files)…');
    const sendBtn = page.getByRole('button', { name: 'Send', exact: true });
    await expect(sendBtn).toBeDisabled();

    // 1. Slash command Tab autocompletes without sending.
    await typeLikePerson(composer, '/gri');
    const slashList = page.getByRole('listbox', { name: 'Slash commands and skills' });
    await expect(slashList).toBeVisible();
    await page.keyboard.press('Tab');
    await page.waitForTimeout(80);
    await expect(composer).toHaveValue('/grill-me ');
    await expect(slashList).toHaveCount(0);

    // 2. Slash command Enter accepts and sends immediately (session becomes working).
    await composer.fill('');
    await typeLikePerson(composer, '/gri');
    await expect(slashList).toBeVisible();
    await page.keyboard.press('Enter');
    await waitFrames(page, 2);
    const activeComposer = page.locator('textarea[data-composer-input]').first();
    await expect(activeComposer).toHaveValue('');
    await expect(page.locator('.ag-stream')).toContainText('/grill-me');

    // Interrupt the started turn so we can send a normal message with @ file mention next.
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await waitFrames(page, 2);
    await expect(composer).toBeVisible();

    // 3. @ file mention Enter inserts without sending; sending extracts file pill.
    await typeLikePerson(composer, 'Inspect @retry');
    const fileList = page.getByRole('listbox', { name: 'Files in folder' });
    await expect(fileList).toBeVisible();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
    await expect(composer).toHaveValue(/Inspect @\S+/);
    await expect(sendBtn).toBeEnabled();
    await sendBtn.click();
    await waitFrames(page, 2);
    await expect(page.locator('.ag-file-refs .ag-file-pill').last()).toBeVisible();

    // Stop turn so composer returns to idle Send button before image paste check.
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await waitFrames(page, 2);

    // 4. Pasting a clipboard image attaches a thumbnail chip with remove button.
    await composer.focus();
    await composer.evaluate(el => {
      const dt = new DataTransfer();
      const pngBytes = new Uint8Array([
        137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1,
        8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0,
        5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
      ]);
      const file = new File([pngBytes], 'trace-shot.png', { type: 'image/png' });
      dt.items.add(file);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    const thumb = page.locator('.ag-attach-chip img.ag-attach-thumb');
    await expect(thumb).toBeVisible();
    await expect(sendBtn).toBeEnabled();
    await page.getByRole('button', { name: /Remove trace-shot\.png/ }).click();
    await expect(thumb).toHaveCount(0);
    await expect(sendBtn).toBeDisabled();

    expect(errors).toEqual([]);
  });

  test('keyboard shortcuts, ARIA hygiene and narrow slide-over Inspector Escape/inert work', async ({ page }) => {
    await page.setViewportSize({ width: 1020, height: 740 });
    const errors = await openPrototype(page);

    // Drawer rows never nest interactive buttons inside role="button".
    const nestedButtons = await page.evaluate(() => {
      return document.querySelectorAll('.ag-drawer-row [role="button"] button, .ag-drawer-row button button').length;
    });
    expect(nestedButtons).toBe(0);

    // Focused drawer row supports P (pin), U (unread), R (inline rename + Escape focus return).
    const drawer = page.getByRole('complementary', { name: 'Sessions list' });
    const targetHit = drawer.getByRole('button', { name: 'Invoice rounding rules for partial-month upgrades', exact: true });
    await targetHit.focus();
    await page.waitForTimeout(80);
    await page.keyboard.press('u');
    await expect(page.locator('.hk-messages')).toContainText(/unread|read/i);

    await targetHit.focus();
    await page.waitForTimeout(80);
    await page.keyboard.press('r');
    const renameInput = drawer.getByRole('textbox', { name: 'Rename session' });
    await expect(renameInput).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(renameInput).toHaveCount(0);

    // Narrow pane slide-over Inspector: in 2-col mode (< 760 px pane), Ctrl+I opens backdrop + inert main, Escape closes & restores focus.
    await page.keyboard.press('Alt+2');
    await waitFrames(page, 2);
    const inspToggle = page.getByRole('button', { name: 'Toggle session inspector' }).first();
    await inspToggle.click();
    await waitFrames(page, 2);

    const inspState = await page.evaluate(() => {
      const shell = document.querySelector('.ag-session-shell.inspector-open');
      const main = shell?.querySelector('.ag-session-main');
      const backdrop = shell?.querySelector('.ag-inspector-backdrop');
      return {
        open: !!shell,
        width: shell?.clientWidth ?? 0,
        mainInert: main?.inert ?? false,
        backdropVisible: backdrop ? getComputedStyle(backdrop).pointerEvents !== 'none' : false,
      };
    });
    expect(inspState.open).toBe(true);
    expect(inspState.width).toBeLessThan(760);
    expect(inspState.mainInert).toBe(true);

    await page.keyboard.press('Escape');
    await waitFrames(page, 2);
    await expect(inspToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(inspToggle).toBeFocused();

    // Drawer collapse hides drawer with inert and reveal button brings it back.
    await page.getByRole('button', { name: 'Hide sessions list' }).click();
    await waitFrames(page, 2);
    expect(await page.locator('.ag-drawer-wrap').evaluate(el => el.inert)).toBe(true);
    await page.getByRole('button', { name: 'Show sessions list' }).click({ force: true });
    await waitFrames(page, 2);
    expect(await page.locator('.ag-drawer-wrap').evaluate(el => el.inert)).toBe(false);

    expect(errors).toEqual([]);
  });

  test('standalone pop-out window syncs drafts, supports Ctrl+F/Ctrl+I, docks back and notifies on End', async ({ page, context }) => {
    const errors = await openPrototype(page);
    const title = 'Idempotent retry key for warehouse sync worker';

    // Open pop-out from drawer row action.
    const popupPromise = context.waitForEvent('page');
    await page.getByRole('button', { name: `Pop out ${title}` }).click({ force: true });
    const popup = await popupPromise;
    const popupErrors = attachErrorCollector(popup);
    await popup.waitForLoadState('domcontentloaded');
    await expect(popup.getByRole('button', { name: 'Dock back' })).toBeVisible();
    await waitFrames(popup, 2);

    // Type draft in pop-out and test Ctrl+F + Ctrl+I inside pop-out.
    const popComposer = popup.getByPlaceholder('Message session (/ commands, @ files)…');
    await typeLikePerson(popComposer, 'Draft written inside pop-out');

    await popup.keyboard.press('Control+f');
    await expect(popup.getByRole('search', { name: 'Find in session' })).toBeVisible();
    await popup.keyboard.press('Escape');
    await expect(popup.getByRole('search', { name: 'Find in session' })).toBeHidden();

    await popup.keyboard.press('Control+i');
    await expect(popup.getByRole('button', { name: 'Toggle session inspector' })).toHaveAttribute('aria-pressed', 'true');
    await popup.keyboard.press('Control+i');

    // Dock back closes pop-out, notifies main window, docks session directly into workspace, and preserves synced draft.
    const closePromise = popup.waitForEvent('close');
    await popup.getByRole('button', { name: 'Dock back' }).click();
    await closePromise;
    await expect(page.locator('.hk-messages')).toContainText('Session docked back into workspace');
    const dockedPane = page.locator('.ag-session-shell').filter({ hasText: title }).first();
    await expect(dockedPane).toBeVisible();
    await expect(dockedPane.getByPlaceholder('Message session (/ commands, @ files)…')).toHaveValue(
      'Draft written inside pop-out'
    );

    // Re-open pop-out and End session from pop-out -> closes pop-out and toasts main window.
    const popup2Promise = context.waitForEvent('page');
    await page.getByRole('button', { name: `Pop out ${title}` }).click({ force: true });
    const popup2 = await popup2Promise;
    const popup2Errors = attachErrorCollector(popup2);
    await popup2.waitForLoadState('domcontentloaded');
    await expect(popup2.getByRole('button', { name: 'Session menu' })).toBeVisible();

    await popup2.getByRole('button', { name: 'Session menu' }).click();
    await popup2.locator('hk-popover[aria-label="Session menu"]').getByRole('button', { name: 'End session' }).click();
    const endDlg = popup2.getByRole('dialog', { name: 'End session?' });
    await expect(endDlg).toBeVisible();
    const close2Promise = popup2.waitForEvent('close');
    await endDlg.getByRole('button', { name: 'End session' }).click();
    await close2Promise;

    await expect(page.locator('.hk-messages')).toContainText('Session ended');
    expect(errors).toEqual([]);
    expect(popupErrors).toEqual([]);
    expect(popup2Errors).toEqual([]);
  });
});
