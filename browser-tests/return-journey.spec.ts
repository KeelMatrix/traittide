import { test, expect, type Page, type TestInfo } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('reload from a scrolled attempt keeps the saved rescue in view even on a late load', async ({ page }) => {
  await page.setViewportSize({ width: 1080, height: 720 });
  await page.goto('./');
  await button(page, 'Try a challenge').click();
  await page.getByRole('article', { name: 'Meadow refuge' }).getByRole('button', { name: 'Start challenge' }).click();
  await button(page, 'Step').click();
  await button(page, 'Save attempt').click();
  await expect(page.getByText('Saved in this browser', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);

  // Keep load pending until the new screen is tall enough for native scroll restoration.
  const resume = page.getByRole('region', { name: 'Continue where you left off' })
    .getByRole('button', { name: /Meadow refuge/ });
  await page.route('**/deferred.svg', async route => {
    await resume.waitFor();
    await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
  }, { times: 1 });
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const image = new Image();
      image.hidden = true;
      image.src = './deferred.svg';
      document.body.append(image);
    });
  });
  await page.reload();
  await expect(resume).toBeInViewport();
});

async function capture(page: Page, info: TestInfo, name: string) {
  // Keep the top of the actual viewport in every image, including the result.
  await page.evaluate(() => window.scrollTo({top: 0, behavior: 'instant'}));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: info.outputPath(name + '.png') });
}

for (const screen of [{ name: 'laptop', width: 1280, height: 800 }, { name: 'narrow', width: 390, height: 844 }]) {
  test('finds a saved world and rescue on return at ' + screen.name + ' width', async ({page}, info) => {
    await page.setViewportSize(screen);
    page.on('dialog', d => d.accept());
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('./');
    await expect(page.getByText('Preview ready', {exact:true})).toBeVisible();
    await expect(button(page,'Start this world')).toBeInViewport();
    await expect(button(page,'Try a challenge')).toBeInViewport();
    await capture(page,info,'first-'+screen.name);
    await button(page,'Start this world').press('Enter');
    await expect(button(page,'Save world')).toBeInViewport();
    await expect(button(page,'Inspect a creature')).toBeInViewport();
    await button(page,'Pause simulation').click();
    await button(page,'Inspect a creature').click();
    await page.getByLabel('Creature name').fill('Pip');
    await button(page,'Bookmark creature').click();
    await page.getByLabel('World name',{exact:true}).fill('Willow Bend');
    await button(page,'Save world').click();
    await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
    const tick = await page.getByTestId('tick').textContent();
    await button(page,'Challenges').click();
    await page.getByRole('article',{name:'Meadow refuge'}).getByRole('button',{name:'Start challenge'}).click();
    await expect(button(page,'Inspect')).toHaveAttribute('aria-pressed','true');
    await expect(button(page,'Plant food')).toBeInViewport();
    await button(page,'Plant food').press('Enter');
    await page.getByText('Choose a cell by number',{exact:true}).click();
    await page.getByLabel('Column',{exact:true}).fill('2');
    await page.getByLabel('Row',{exact:true}).fill('11');
    await button(page,'Apply to cell').click();
    await expect(page.getByTestId('rescue-budget')).toHaveText('2 / 4 credits');
    await page.getByText('Choose a cell by number',{exact:true}).click();
    await capture(page,info,'active-'+screen.name);
    await expect(button(page,'Save attempt')).toBeInViewport();
    await button(page,'Save attempt').click();
    await expect(page.getByText('Saved in this browser',{exact:true})).toBeVisible();
    await page.reload();
    const returns = page.getByRole('region',{name:'Continue where you left off'});
    const world = returns.getByRole('button',{name:/Willow Bend/});
    const rescue = returns.getByRole('button',{name:/Meadow refuge/});
    await expect(world).toBeInViewport();
    await expect(world).toContainText('Pip');
    await expect(rescue).toBeInViewport();
    await expect(rescue).toContainText('2 credits left');
    await capture(page,info,'returning-'+screen.name);
    await world.press('Enter');
    await expect(button(page,'Resume simulation')).toBeVisible();
    await expect(page.getByTestId('tick')).toHaveText(tick!);
    await expect(page.getByRole('button',{name:/^Pip #\d+$/})).toBeVisible();
    await page.reload();
    await rescue.press('Enter');
    await expect(button(page,'Inspect')).toHaveAttribute('aria-pressed','true');
    await expect(page.getByTestId('rescue-budget')).toHaveText('2 / 4 credits');
    await button(page,'Return to Living Worlds').press('Enter');
    await expect(rescue).toBeFocused();
    await rescue.press('Enter');
    await page.getByText('Advance or abandon attempt',{exact:true}).click();
    await button(page,'Advance to deadline').click();
    await expect(page.getByRole('heading',{name:'Rescue succeeded'})).toBeFocused();
    await capture(page,info,'result-'+screen.name);
    await expect(page.getByRole('heading',{name:'Rescue succeeded'})).toBeInViewport();
    await button(page,'Return to Living Worlds').press('Enter');
    await expect(button(page,'Try a challenge')).toBeFocused();
    await expect(rescue).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
