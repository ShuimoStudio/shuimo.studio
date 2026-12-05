import { devices, expect, test, type Page } from '@playwright/test';

async function dockBox(page: Page) {
  return page.evaluate(() => {
    const overlay = document.querySelector<HTMLIFrameElement>('#shuimo-dest-frame');
    const doc = overlay?.contentDocument ?? document;
    const slot = doc.querySelector<HTMLIFrameElement>('#chat-frame');
    const live = overlay ? document.querySelector<HTMLIFrameElement>('#ink-live') : slot;
    const r = live?.getBoundingClientRect();
    const bot = live?.contentDocument?.querySelector('.bot')?.getBoundingClientRect();
    if (!r || !bot || !doc.querySelector('.pl-shell.right-on') ||
        Math.abs(r.right - doc.documentElement.clientWidth) > 1 ||
        !live || getComputedStyle(live).visibility === 'hidden') return null;
    return [r.top, r.width, r.height, bot.width, bot.height].map(Math.round);
  });
}

for (const [name, use] of Object.entries({
  desktop: { ...devices['Desktop Chrome'], viewport: { width: 1363, height: 936 } },
  phone: devices['iPhone 13'],
  tablet: devices['iPad (gen 7)'],
  'tablet landscape': devices['iPad (gen 7) landscape']
})) {
  test.describe(`Playlist drawer: ${name}`, () => {
    const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = use;
    test.use({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent });
    test('has one dock geometry on entry, return, scrolling and refresh', async ({ page }) => {
      await page.route('**/audio/**', route => route.abort());
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const curtain = page.getByRole('button', { name: 'Click anywhere to begin' });
      if (await curtain.isVisible()) await curtain.click();
      const enter = async () => {
        await page.getByRole('link', { name: 'Browse Playlists' }).click();
        await expect(page).toHaveURL(/playlist(?:\.html)?\?from=home/);
        await expect.poll(() => dockBox(page)).not.toBeNull();
      };
      await enter();
      const first = (await dockBox(page))!;
      expect(first[0]).toBe(0);
      expect(first[4]).toBeLessThanOrEqual(first[2] + 1);
      await page.goBack();
      await enter();
      await expect.poll(() => dockBox(page)).toEqual(first);
      const shop = page.frameLocator('#shuimo-dest-frame');
      await shop.locator('body').evaluate(el => el.ownerDocument.defaultView?.scrollTo(0, 440));
      await expect.poll(() => dockBox(page)).toEqual(first);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect.poll(() => dockBox(page)).toEqual(first);
    });
  });
}
