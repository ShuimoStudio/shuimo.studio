import { devices, expect, test, type Page } from '@playwright/test';

async function geometry(page: Page) {
  return page.evaluate(() => {
    const overlay = document.querySelector<HTMLIFrameElement>('#shuimo-dest-frame');
    const doc = overlay?.contentDocument ?? document;
    const slot = doc.querySelector<HTMLIFrameElement>('#chat-frame');
    const live = document.querySelector<HTMLIFrameElement>('#ink-live') ?? slot;
    const rail = doc.querySelector('.studio-rail')?.getBoundingClientRect();
    const r = live?.getBoundingClientRect();
    const bot = live?.contentDocument?.querySelector('.body')?.getBoundingClientRect();
    if (!r || !bot || !rail || !live || !r.width) return null;
    if (slot) {
      const s = slot.getBoundingClientRect();
      if (!doc.querySelector('.pl-shell.right-on') ||
          Math.abs(r.x - s.x) > 1 || Math.abs(r.y - s.y) > 1 ||
          r.right >= doc.documentElement.clientWidth ||
          getComputedStyle(live).visibility === 'hidden') return null;
    }
    return {
      size: [r.width, r.height, bot.width, bot.height].map(Math.round),
      bar: [rail.x, rail.top, rail.width, rail.height].map(Math.round),
      dock: [r.x, r.y].map(Math.round)
    };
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
    test('holds the rail and actual chassis size through travel, return, scrolling and refresh', async ({ page }) => {
      await page.route('**/audio/**', route => route.abort());
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const curtain = page.getByRole('button', { name: 'Click anywhere to begin' });
      if (await curtain.isVisible()) await curtain.click();
      await page.frameLocator('#ink-live').frameLocator('#busic-frame').locator('#stage').waitFor({state:'attached'});
      await page.locator('#site-header').waitFor();
      await page.waitForFunction(() => getComputedStyle(document.querySelector('#site-header')!).opacity === '1');
      await page.evaluate(() => {
        const f = document.querySelector<HTMLIFrameElement>('#ink-live')!;
        const samples: number[][] = [];
        (window as any).__dockSamples = samples;
        const read = () => {
          if (f.getAnimations().some(a => a.id === 'shuimo-dock-flight')) {
            const rect = f.getBoundingClientRect();
            const bot = f.contentDocument?.querySelector('.body')?.getBoundingClientRect();
            if (bot) samples.push([rect.width, rect.height, bot.width, bot.height].map(Math.round));
          }
          requestAnimationFrame(read);
        };
        requestAnimationFrame(read);
      });
      await expect.poll(() => geometry(page)).not.toBeNull();
      const first = (await geometry(page))!;
      const enter = async () => {
        await page.getByRole('link', { name: 'Browse Playlists' }).click();
        await expect(page).toHaveURL(/playlist(?:\.html)?\?from=home/);
        await expect.poll(() => geometry(page)).not.toBeNull();
      };
      await enter();
      await expect.poll(async () => (await geometry(page))?.size).toEqual(first.size);
      await expect.poll(async () => (await geometry(page))?.bar).toEqual(first.bar);
      const frames = await page.evaluate(() => (window as any).__dockSamples as number[][]);
      if (name === 'desktop') expect(frames.length).toBeGreaterThan(5);
      for (const frame of frames) expect(frame).toEqual(first.size);
      const docked = (await geometry(page))!;
      const shop = page.frameLocator('#shuimo-dest-frame');
      const toggle = shop.getByRole('button', { name: 'Toggle Ink Bot panel' });
      await toggle.click();
      await expect.poll(() => geometry(page)).toBeNull();
      await expect.poll(() => shop.locator('.studio-rail').evaluate(el => {
        const r = el.getBoundingClientRect();
        return [r.x, r.top, r.width, r.height].map(Math.round);
      })).toEqual(first.bar);
      await toggle.click();
      await expect.poll(() => geometry(page)).toEqual(docked);
      await shop.locator('body').evaluate(el => el.ownerDocument.defaultView?.scrollTo(0, 440));
      await expect.poll(() => geometry(page)).toEqual(docked);
      if (viewport.width <= 960) {
        const menu = shop.locator('#pl-menu-toggle');
        await menu.click();
        await expect(shop.getByRole('navigation', {name:'Primary'})).toBeVisible();
        await menu.press('Escape');
        await expect(shop.getByRole('navigation', {name:'Primary'})).toBeHidden();
      }
      await page.goBack();
      await enter();
      await expect.poll(() => geometry(page)).toEqual(docked);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect.poll(() => geometry(page)).toEqual(docked);
    });
  });
}
