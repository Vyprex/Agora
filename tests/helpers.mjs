import { expect } from '@playwright/test';

/**
 * Attaches pageerror and console-error collectors to a Playwright page so every test can prove
 * zero runtime errors occurred during the interaction.
 */
export function attachErrorCollector(page) {
  const errors = [];
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  return errors;
}

/**
 * Waits for `frames` animation frames so ResizeObserver callbacks and layout measurements settle
 * before a test reads geometry or computed state.
 */
export async function waitFrames(page, frames = 2) {
  await page.evaluate(
    count =>
      new Promise(done => {
        let left = count;
        const step = () => (left-- > 0 ? requestAnimationFrame(step) : done());
        step();
      }),
    frames
  );
}

/**
 * Types text at a human pace and pauses briefly before the next key or focus change so input
 * handlers, debounced suggestions, and DOM updates settle as they do under real typing.
 */
export async function typeLikePerson(locator, text, { delay = 22, settleMs = 90 } = {}) {
  await locator.click();
  await locator.pressSequentially(text, { delay });
  await locator.page().waitForTimeout(settleMs);
}

/**
 * Opens the prototype index, waits for the initial Screen 1 workspace to render, and returns the
 * error collector array.
 */
export async function openPrototype(page) {
  const errors = attachErrorCollector(page);
  await page.goto('/index.html');
  await expect(page.getByRole('complementary', { name: 'Sessions list' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Session menu' })).toBeVisible();
  await waitFrames(page, 2);
  return errors;
}

/**
 * Opens a session in the main workspace by clicking its accessible row button in the Sessions
 * drawer and waiting for the session title button to match.
 */
export async function openSessionFromDrawer(page, title) {
  const drawer = page.getByRole('complementary', { name: 'Sessions list' });
  const rowBtn = drawer.getByRole('button', { name: title, exact: true });
  await expect(rowBtn).toBeVisible();
  await rowBtn.click();
  await expect(page.locator('.ag-pane-title-btn', { hasText: title }).first()).toBeVisible();
  await waitFrames(page, 2);
}

/**
 * Switches the prototype bar scenario and waits for the workspace to reflect it.
 */
export async function selectScenario(page, label) {
  const bar = page.getByRole('complementary', { name: 'Prototype controls' });
  await expect(bar).toBeVisible();
  await bar.getByRole('radio', { name: label, exact: true }).click();
  await waitFrames(page, 2);
}
