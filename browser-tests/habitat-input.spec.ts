import { expect, test } from '@playwright/test';

test('draft world name survives workspace switches and warns before a reload', async ({ page }) => {
  await page.goto('./');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Start this world').click();
  await button('Pause simulation').click();
  await expect(button('Resume simulation')).toBeVisible();
  await page.getByLabel('World name', { exact: true }).fill('Pond reserve');
  await button('Save world').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await page.getByLabel('World name', { exact: true }).fill('South shore');
  await button('Lab').click();
  await button('Living Worlds').click();
  await expect(page.getByLabel('World name', { exact: true })).toHaveValue('South shore');
  await expect(page.getByText('Unsaved changes', { exact: true })).toBeVisible();
  const warning = page.waitForEvent('dialog');
  const reload = page.evaluate(() => location.reload());
  const dialog = await warning;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await reload;
  await expect(page.getByLabel('World name', { exact: true })).toHaveValue('South shore');
  await button('Save world').click();
  await expect(page.getByRole('heading', { level: 1, name: 'South shore' })).toBeVisible();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
});

test('narrow habitat editor places a zoomed and panned stroke, supports keyboard edits and sleeps when settled', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.animationCallbacks = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => raf(time => { window.animationCallbacks++; callback(time); });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Start this world').click();
  await button('Edit habitat').click();
  const map = page.getByRole('application', { name: 'Habitat editing map' });
  const observed = page.getByLabel('Local observation');
  await expect(button('Done editing')).toBeEnabled();
  const tick = await page.getByTestId('tick').innerText();
  await button('Zoom in').click();
  await button('Pan').click();
  await map.focus();
  await map.press('ArrowRight');
  await map.press('ArrowRight');
  await button('Brush').click();
  await page.getByLabel('Habitat tool').selectOption('sanctuary');
  await map.scrollIntoViewIfNeeded();
  const bounds = (await map.boundingBox())!;
  const zoom = 1.25 * Math.min(bounds.width / 960, bounds.height / 576);
  // Fit starts at (480, 288). Two keyboard pan steps move the camera right 48 units.
  const x = bounds.x + bounds.width / 2 + 12 * zoom;
  const y = bounds.y + bounds.height / 2 + 12 * zoom;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 48 * zoom, y, { steps: 2 });
  await page.mouse.up();
  await expect(page.getByRole('status', { name: '' }).filter({ hasText: 'Mark sanctuary applied to 3 cells.' })).toBeVisible();
  await expect(observed).toContainText('Cell 25, 13');
  await expect(observed).toContainText('Sanctuary');
  await button('Undo edit').click();
  await expect(observed).not.toContainText('Sanctuary');
  await button('Redo edit').click();
  await expect(observed).toContainText('Sanctuary');
  await map.focus();
  await map.press('ArrowDown');
  await map.press('Enter');
  await expect(observed).toContainText('Cell 25, 14');
  await expect(observed).toContainText('Sanctuary');
  await expect(page.getByTestId('tick')).toHaveText(tick);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const idleFrames = await page.evaluate(async () => {
    // Two presentation frames allow the last acknowledgement to reach the map.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const start = window.animationCallbacks;
    await new Promise<void>(resolve => setTimeout(resolve, 240));
    return window.animationCallbacks - start;
  });
  expect(idleFrames).toBe(0);
  await map.press('Escape');
  await expect(button('Edit habitat')).toBeVisible();
  await expect(button('Resume simulation')).toBeVisible();
  expect(errors).toEqual([]);
});
