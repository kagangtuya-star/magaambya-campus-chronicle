import { expect as baseExpect, test } from '@playwright/test';

// The fixture uses next dev, which compiles routes on their first request.
const expect = baseExpect.configure({ timeout: 30_000 });

for (const mode of ['url', 'cross-site-url', 'opaque-html']) {
  test(`${mode}: popup authentication, business API, SPA navigation, logout and reload without cookies`, async ({ page, context }) => {
    await context.addCookies([{ name: 'cc_session', value: 'unusable_cookie_must_not_be_sent', url: 'http://127.0.0.1:3205' }]);
    await page.addInitScript(() => {
      const credentials: string[] = [];
      Object.defineProperty(window, '__embedCredentials', { value: credentials });
      const originalFetch = window.fetch;
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('/api/')) credentials.push(init?.credentials ?? (input instanceof Request ? input.credentials : 'default'));
        return originalFetch.call(window, input, init);
      };
    });
    const calls: Array<{ url: string; cookie?: string; auth?: string; origin?: string }> = [];
    let issuedToken = '';
    page.on('request', async req => {
      if (req.url().includes(':3205/api/')) {
        const headers = await req.allHeaders();
        calls.push({ url: req.url(), cookie: headers.cookie, auth: headers.authorization, origin: headers.origin });
      }
    });
    page.on('response', async res => {
      if (res.url().endsWith('/api/embed/exchange') && res.ok()) issuedToken = (await res.json()).sessionToken;
    });
    const host = mode === 'url' ? '127.0.0.1' : 'localhost';
    await page.goto(`http://${host}:3206/host${mode === 'opaque-html' ? '?opaque=1' : ''}`);
    const app = mode === 'opaque-html' ? page.frameLocator('iframe').frameLocator('iframe') : page.frameLocator('iframe');
    await expect(app.getByTestId('sealchat-redirect-login')).toBeEnabled();
    const popupPromise = context.waitForEvent('page');
    await app.getByTestId('sealchat-redirect-login').click();
    const popup = await popupPromise;
    await popup.getByRole('link', { name: '确认登录' }).waitFor();
    // The ancestor sandbox remains, while the auth popup has a real origin and opener.
    expect(await popup.evaluate(() => window.origin)).toBe('http://127.0.0.1:3206');
    expect(await popup.evaluate(() => window.opener !== null)).toBe(true);
    await popup.getByRole('link', { name: '确认登录' }).click();
    await expect(app.getByText('我的战役书卷')).toBeVisible();
    await app.getByTestId('create-campaign-btn').click();
    await app.getByTestId('campaign-name-input').fill(`Embed ${mode} ${Date.now()}`);
    await app.getByTestId('submit-create-campaign-btn').click();
    await expect(app.getByRole('link', { name: 'GM 工坊' })).toBeVisible();
    await app.getByRole('link', { name: 'GM 工坊' }).click();
    await expect(app.getByTestId('gm-tab-npcs')).toBeVisible();
    expect(calls.length).toBeGreaterThan(4);
    expect(calls.every(call => !call.cookie)).toBe(true);
    const modes = await app.locator('body').evaluate(() => (window as unknown as { __embedCredentials: string[] }).__embedCredentials);
    expect(modes.length).toBeGreaterThan(4);
    expect(modes.every(value => value === 'omit')).toBe(true);
    const business = calls.filter(call => /\/api\/(campaigns|rule-packs)/.test(call.url));
    expect(business.length).toBeGreaterThan(1);
    expect(business.every(call => call.auth?.startsWith('Bearer '))).toBe(true);
    if (mode === 'opaque-html') expect(calls.some(call => call.origin === 'null')).toBe(true);
    expect(issuedToken).toBeTruthy();
    const storageAvailable = await app.locator('body').evaluate(() => {
      try {
        sessionStorage.setItem('test-storage-probe', 'ok');
        sessionStorage.removeItem('test-storage-probe');
        return true;
      } catch { return false; }
    });
    if (mode === 'url') expect(storageAvailable).toBe(true);
    if (mode === 'opaque-html') expect(storageAvailable).toBe(false);
    await page.reload();
    if (!storageAvailable) {
      await expect(app.getByTestId('sealchat-redirect-login')).toBeEnabled();
      const secondPopup = context.waitForEvent('page');
      await app.getByTestId('sealchat-redirect-login').click();
      await (await secondPopup).getByRole('link', { name: '确认登录' }).click();
    }
    await expect(app.getByText('我的战役书卷')).toBeVisible();
    await app.getByTitle('退出登录').click();
    await expect(app.getByTestId('sealchat-redirect-login')).toBeEnabled();
    const revoked = await context.request.get('http://127.0.0.1:3205/api/embed/session', {
      headers: { Origin: mode === 'opaque-html' ? 'null' : 'http://127.0.0.1:3205', Authorization: `Bearer ${issuedToken}` },
    });
    expect(revoked.status()).toBe(401);
  });
}

test('blocked popup shows an error and stays inside the frame', async ({ page }) => {
  await page.addInitScript(() => { window.open = () => null; });
  await page.goto('http://localhost:3206/host');
  const app = page.frameLocator('iframe');
  await app.getByTestId('sealchat-redirect-login').click();
  await expect(app.getByText('弹窗被浏览器拦截，请允许弹窗后重试')).toBeVisible();
  expect(page.frames().some(frame => frame.url().includes('/auth/sealchat/start'))).toBe(false);
});
