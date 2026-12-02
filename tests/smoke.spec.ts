import { test, expect, Page, Frame } from '@playwright/test';

/* Collects every console error, uncaught exception and failed/404 request. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => problems.push(`pageerror: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400) problems.push(`HTTP ${res.status()}: ${res.url()}`);
  });
  page.on('requestfailed', (req) => {
    const reason = req.failure()?.errorText || '';
    // browsers routinely abort in-flight media preloads on navigation; not a real failure
    if (reason === 'net::ERR_ABORTED' && (/\.(m4a|mp3|wav|ogg|mp4|webm)(\?|$)/.test(req.url()) || req.url().startsWith('blob:'))) return;
    problems.push(`requestfailed: ${req.url()} (${reason})`);
  });
  return problems;
}

async function enterSite(page: Page) {
  await page.goto('/');
  /* the boot curtain only plays once per browser profile — repeat visits
     land directly on stage-lit, so only click it when it is actually up */
  const curtain = page.locator('#dark-curtain');
  if (await curtain.isVisible()) await curtain.click();
  await page.locator('body.stage-lit').waitFor({ timeout: 10_000 });
}

function appFrame(page: Page): Promise<Frame> {
  return page.locator('.live-device iframe').contentFrame();
}

test.describe('Ink Bot studio site smoke test', () => {
  test('boots with zero JS errors and renders core content', async ({ page }) => {
    const problems = watch(page);
    await enterSite(page);

    await expect(page.locator('.hero-title')).toBeVisible();
    await expect(page.locator('#hero-download-btn')).toBeVisible();
    await expect(page.locator('#buy-lite-btn')).toBeVisible();
    await expect(page.locator('.os-card[data-arch="arm"]')).toBeVisible();
    await expect(page.locator('.os-card[data-arch="x86"]')).toBeVisible();
    await expect(page.locator('.os-card[data-os="win"]')).toHaveCount(0);
    await expect(page.locator('.os-card[data-os="linux"]')).toHaveCount(0);
    await expect(page.locator('#paused-platforms-note')).toContainText('Windows and Linux');
    await expect(page.locator('.site-footer a[href="help.html"]')).toBeVisible();
    await expect(page.locator('.site-footer a[href="privacy.html"]')).toBeVisible();

    // embedded live Ink Bot app (the LED face is painted on a canvas; #face svg is a hidden measurer)
    const frame = await appFrame(page);
    await expect(frame.locator('#face-panel')).toBeVisible({ timeout: 15_000 });
    // chat is enabled in the final v1.2.0 build (local demo replies via shim)
    await expect(frame.locator('#chat-input')).toBeEnabled();
    await frame.locator('#chat-input').fill('who are you');
    await expect(frame.locator('#send-btn')).toBeEnabled();

    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('theme toggle flips data-theme', async ({ page }) => {
    const problems = watch(page);
    await enterSite(page);

    const before = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.locator('#theme-toggle').click();
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(after).not.toBe(before);
    expect(['dark', 'light']).toContain(after);

    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('Playlist owns the breathing pilot light and Ink stays still', async ({ page }) => {
    const problems = watch(page);
    await enterSite(page);

    const animation = await page.evaluate(() => {
      const toggle = document.getElementById('theme-toggle')!;
      const label = toggle.querySelector('.hw-label')!;
      const playlist = document.querySelector('.nav-playlist')!;
      return {
        toggle: getComputedStyle(toggle).animationName,
        label: getComputedStyle(label).animationName,
        playlist: getComputedStyle(playlist, '::before').animationName
      };
    });
    expect(animation).toEqual({ toggle: 'none', label: 'none', playlist: 'navPilotBreathe' });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedAnimation = await page.locator('.nav-playlist').evaluate((element) =>
      getComputedStyle(element, '::before').animationName
    );
    expect(reducedAnimation).toBe('none');

    await page.goto('/playlist.html');
    await expect(page.locator('.pl-nav a[href="help.html"]')).toBeVisible();

    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('Help page is readable, themeable, and responsive', async ({ page }) => {
    const problems = watch(page);
    const externalRequests: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.protocol.startsWith('http') && url.origin !== 'http://127.0.0.1:4173') externalRequests.push(request.url());
    });
    await page.goto('/help.html');

    await expect(page).toHaveTitle(/Ink Bot Lite.*Help/i);
    await expect(page.locator('.help-hero h1')).toBeVisible();
    await expect(page.locator('#music')).toContainText('Trio One');
    await expect(page.locator('#music')).toContainText('20 jazz tracks');
    await expect(page.locator('#music')).not.toContainText('Trio Two');
    await expect(page.locator('#music')).toContainText('isolate');
    await expect(page.locator('#music')).toContainText('key always flips the screen');
    await expect(page.locator('#interface')).not.toContainText('8.7 MB');
    await expect(page.locator('#install')).not.toContainText('is not notarized');
    await expect(page.locator('#install')).toContainText('Apple has not notarized the preview');
    await expect(page.locator('#update')).toContainText('no in-app updater');
    await expect(page.locator('#uninstall')).toContainText('Trash');
    await expect(page.locator('#uninstall')).toContainText('~/Music/Busic Player');
    await expect(page.locator('#reset')).toContainText('defaults delete com.shuimo.inkbotlite');
    await expect(page.locator('#reset')).toContainText(/clear all memories/i);
    await expect(page.locator('#reset')).toContainText('WebKit');
    await expect(page.locator('#options')).toContainText('Relay temperature');
    await expect(page.locator('#options')).toContainText('Ask for Pro');
    await expect(page.locator('#options')).toContainText('500 characters');
    await expect(page.locator('#options')).toContainText('Atkinson Hyperlegible');
    await expect(page.locator('#chat')).toContainText('Cyrabit');
    await expect(page.locator('#chat')).toContainText(/clear all memories/i);
    await expect(page.locator('#chat')).toContainText('30-minute');
    await expect(page.locator('#quiet')).toContainText('three seconds');
    await expect(page.locator('#quiet')).toContainText('does not stop the music');
    await expect(page.locator('#troubleshooting')).toContainText('Force Quit');
    await expect(page.locator('#troubleshooting')).toContainText('Activity Monitor');
    await expect(page.locator('#troubleshooting')).toContainText('Safe Mode');
    await expect(page.locator('#shortcuts')).toContainText('Stop playback');
    await expect(page.locator('#shortcuts')).not.toContainText('Pause / stop recording');
    await expect(page.locator('#install')).toBeVisible();
    await expect(page.locator('#troubleshooting')).toBeVisible();
    await expect(page.locator('.site-footer a[href="help.html"]').first()).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.help-section')).toHaveCount(14);
    await expect(page.locator('.help-toc a')).toHaveCount(14);
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip-link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#help-content$/);
    await expect(page.locator('#help-content')).toBeFocused();
    const brokenAnchors = await page.locator('a[href^="#"]').evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')).filter((href) => !document.querySelector(href!))
    );
    expect(brokenAnchors, brokenAnchors.join(', ')).toEqual([]);

    const firstFaq = page.locator('.faq details').first();
    await firstFaq.locator('summary').click();
    await expect(firstFaq).toHaveAttribute('open', '');
    const crashFaq = page.locator('#troubleshooting details').filter({ hasText: 'keeps crashing' });
    await crashFaq.locator('summary').click();
    await expect(crashFaq).toHaveAttribute('open', '');

    const before = await page.evaluate(() => document.documentElement.dataset.theme);
    await page.locator('#theme-toggle').click();
    const after = await page.evaluate(() => document.documentElement.dataset.theme);
    expect(after).not.toBe(before);
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(after);

    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 844 }]) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth
      }));
      expect(overflow.scrollW, `Help horizontal overflow at ${vp.width}px`).toBeLessThanOrEqual(overflow.clientW + 1);
    }

    await page.locator('#nav-toggle').click();
    await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#site-nav')).toBeVisible();
    expect(await page.locator('#site-nav').evaluate((element) => getComputedStyle(element).backgroundColor))
      .toMatch(/^rgb\(/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'false');

    await page.context().setOffline(true);
    await page.locator('#theme-toggle').click();
    await page.locator('.help-toc a[href="#music"]').click();
    await expect(page).toHaveURL(/#music$/);
    await page.context().setOffline(false);

    expect(externalRequests, externalRequests.join('\n')).toEqual([]);
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('embedded player boots with the bundled BGM', async ({ page }) => {
    const problems = watch(page);
    const mediaUrls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/app/media/') || req.url().includes('/audio/')) mediaUrls.push(req.url());
    });
    await page.goto('/');
    await page.locator('#dark-curtain').click();
    await page.locator('body.stage-lit').waitFor({ timeout: 10_000 });

    const app = await appFrame(page);
    // open the Music tab inside the embedded app
    await app.locator('.tab[data-tab="music"]').click();

    // wait for the nested busic iframe
    const busic = app.frameLocator('#busic-frame');
    await busic.locator('#stage').waitFor({ timeout: 15_000 });
    await page.waitForTimeout(4000); // library fetch + default BGM autoplay

    // the default station: the bundled SHUIMO BGM tape (Grandma Says, track
    // 01 of Chinese Zen Ambient) + the user's empty MY MUSIC container
    const lib = await busic.locator('body').evaluate(() =>
      (window as any).busicLib ? (window as any).busicLib().playlists.map((p: any) => ({ id: p.id, n: (p.tracks || []).length })) : null);
    expect(lib, 'busicLib() missing').not.toBeNull();
    const bgm = (lib || []).find((p: any) => p.id === 'shuimo-bgm');
    expect(bgm, 'SHUIMO BGM playlist missing').toBeTruthy();
    expect(bgm!.n).toBe(3);
    expect((lib || []).find((p: any) => p.id === 'mine')!.n).toBe(0);

    // the BGM autoplays on boot — audio comes from the deployed catalog
    // file (/audio/Chinese Zen Ambient), the same track listeners buy
    const deck = await busic.locator('body').evaluate(() =>
      (window as any).__busicDbg ? (window as any).__busicDbg() : null);
    expect(deck, '__busicDbg missing').not.toBeNull();
    expect(deck.title).toBe('Grandma Says');
    expect(mediaUrls.some((u) => u.includes('/audio/'))).toBe(true);

    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('startup audio begins on the first press and hands off without restarting', async ({ page }) => {
    const problems = watch(page);
    await page.addInitScript(() => {
      (window as any).__introPlayed = false;
      (window as any).__shuimoAudioEvents = [];
      window.addEventListener('message', (event) => {
        if (event.origin !== location.origin || !event.data) return;
        const type = event.data.shuimoDeckStarting ? 'starting'
          : event.data.shuimoDeckPlaying ? 'playing'
          : event.data.shuimoDeckBlocked ? 'blocked' : '';
        if (!type) return;
        const audio = document.getElementById('bgm') as HTMLAudioElement | null;
        if (!audio) return;
        const time = audio.currentTime;
        setTimeout(() => {
          (window as any).__shuimoAudioEvents.push({ type, paused: audio.paused, time });
        }, 0);
      });
      const observer = new MutationObserver(() => {
        const audio = document.getElementById('bgm') as HTMLAudioElement | null;
        if (!audio) return;
        audio.addEventListener('play', () => { (window as any).__introPlayed = true; });
        observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
    });
    await page.goto('/');
    const curtain = page.locator('#dark-curtain');
    if (await curtain.isVisible()) await curtain.click();

    await expect.poll(async () => page.evaluate(() => (window as any).__introPlayed), { timeout: 1_500 }).toBe(true);

    const app = await appFrame(page);
    const busic = app.frameLocator('#busic-frame');
    await expect.poll(async () => page.evaluate(() =>
      ((window as any).__shuimoAudioEvents as Array<{ type: string }>).some((event) => event.type === 'playing')
    ), { timeout: 15_000 }).toBe(true);
    const deck = await busic.locator('body').evaluate(() => (window as any).__busicDbg());
    expect(deck).toMatchObject({ playing: true, paused: false, title: 'Grandma Says' });

    const events = await page.evaluate(() => (window as any).__shuimoAudioEvents as Array<{ type: string; paused: boolean; time: number }>);
    expect(events.some((event) => event.type === 'starting')).toBe(true);
    expect(events.some((event) => event.type === 'blocked')).toBe(false);
    const handoff = events.find((event) => event.type === 'playing');
    expect(handoff).toBeTruthy();
    expect(handoff!.paused).toBe(true);
    expect(deck.t).toBeGreaterThanOrEqual(Math.max(0, handoff!.time - 0.35));
    await expect.poll(async () => page.locator('#bgm').evaluate((audio: HTMLAudioElement) => audio.paused), { timeout: 3_000 }).toBe(true);
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('download modal points to the selected Mac architecture', async ({ page }) => {
    const problems = watch(page);
    await enterSite(page);

    for (const [arch, file] of [['arm', 'Ink-Bot-Lite-1.3.1-mac.pkg'], ['x86', 'Ink-Bot-Lite-1.3.1-mac-intel.pkg']]) {
      await page.locator(`.os-card[data-arch="${arch}"]`).click();
      await page.locator('#buy-lite-btn').click();
      await expect(page.locator('#modal-primary-link')).toHaveAttribute('href', new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      await page.locator('#modal-close-btn').click();
    }

    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('no horizontal overflow on desktop and mobile', async ({ page }) => {
    const problems = watch(page);

    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(vp);
      await enterSite(page);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth
      }));
      expect(overflow.scrollW, `horizontal overflow at ${vp.width}px`).toBeLessThanOrEqual(overflow.clientW + 1);
    }

    expect(problems, problems.join('\n')).toEqual([]);
  });
});
