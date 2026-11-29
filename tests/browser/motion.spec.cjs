const {test, expect} = require('@playwright/test');

test.beforeEach(async ({page, request}) => {
  const {initData} = await (await request.post('/__fixture/reset')).json();
  await page.addInitScript(initData => {
    window.__telegramEvents = {};
    window.Telegram = {WebApp: {
      initData, initDataUnsafe: {start_param: 'p_1'},
      ready() {}, expand() {}, setHeaderColor() {}, setBackgroundColor() {}, setBottomBarColor() {},
      onEvent(name, fn) {window.__telegramEvents[name] = fn;},
      BackButton: {onClick(fn) {window.__telegramBack = fn;}, show() {}, hide() {}},
      HapticFeedback: {impactOccurred() {}, notificationOccurred() {}},
    }};
  }, initData);
  await page.route('https://telegram.org/js/**', route => route.fulfill({body: ''}));
  await page.goto('/');
  await expect(page.locator('.pet-art')).toBeVisible();
});

test('greeting is cosmetic and does not restart the breathing timeline', async ({page}) => {
  const writes = [];
  page.on('request', r => {if(r.method() === 'POST' && r.url().includes('/api/')) writes.push(r.url());});
  await page.locator('.pet-motion').evaluate(el => {window.__breathing = el.getAnimations()[0];});
  await page.locator('[data-click="pet-greet"]').click();
  await expect(page.locator('.pet-scene')).toHaveAttribute('data-reaction', 'pat');
  expect(await page.locator('.pet-motion').evaluate(el => el.getAnimations()[0] === window.__breathing)).toBe(true);
  await expect(page.locator('.pet-expression')).toBeVisible();
  await expect(page.locator('.pet-expression')).toHaveCSS('transition-property', 'opacity');
  expect(await page.locator('.pet-actor').evaluate(el => getComputedStyle(el).animationName)).toBe('pet-pat');
  await expect(page.locator('.pet-scene')).not.toHaveAttribute('data-reaction');
  expect(await page.locator('.pet-motion').evaluate(el => el.getAnimations()[0] === window.__breathing)).toBe(true);
  expect(writes).toEqual([]);
});

test('level and name refresh preserve the scene, focus and idle animation', async ({page}) => {
  const actor = await page.locator('.pet-motion').elementHandle();
  const landscape = await page.locator('.scene-landscape').elementHandle();
  await page.locator('[data-click="pet-greet"]').focus();
  await page.locator('.pet-motion').evaluate(el => {window.__breathing = el.getAnimations()[0];});
  await page.route('**/api/pet/1', async route => {
    const response = await route.fetch();
    const pet = await response.json();
    await route.fulfill({json: {...pet, level: 2, name: 'Новое имя'}});
  });
  await page.evaluate(() => window.__telegramEvents.activated());
  await expect(page.locator('.scene-level')).toContainText('Ур. 2');
  await expect(page.locator('.hero-title')).toHaveText('Новое имя');
  expect(await actor.evaluate(el => el.isConnected)).toBe(true);
  expect(await landscape.evaluate(el => el.isConnected)).toBe(true);
  await expect(page.locator('[data-click="pet-greet"]')).toBeFocused();
  expect(await actor.evaluate(el => el.getAnimations()[0] === window.__breathing)).toBe(true);
});

test('care confirms once and keeps idle and action motion independent', async ({page}) => {
  const writes = [];
  page.on('request', r => {if(r.method() === 'POST' && r.url().includes('/api/action')) writes.push(r.postDataJSON());});
  await page.locator('[data-action="care"][data-code="feed"]').click();
  await expect(page.locator('.pet-scene')).toHaveAttribute('data-reaction', 'feed');
  expect(await page.locator('.pet-motion').evaluate(el => getComputedStyle(el).animationName)).toBe('pet-breathe');
  expect(await page.locator('.pet-actor').evaluate(el => getComputedStyle(el).animationName)).toBe('pet-feed');
  expect(writes).toHaveLength(1);
});

test('switching pets discards a late reaction portrait', async ({page}) => {
  await page.route('**/dragon_happy.jpg', async route => {
    await new Promise(resolve => setTimeout(resolve, 700));
    await route.continue();
  });
  await page.locator('[data-click="pet-greet"]').click();
  await page.locator('[data-click="picker"]').click();
  await page.locator('[data-pet="2"]').click();
  await expect(page.locator('.pet-scene')).toHaveAttribute('data-pet-id', '2');
  await page.waitForTimeout(850);
  await expect(page.locator('.pet-expression')).toHaveCount(0);
  await expect(page.locator('.pet-scene')).not.toHaveAttribute('data-reaction');
});

test('a stale delayed portrait cannot overwrite a newer server pose', async ({page}) => {
  let release;
  const pending = new Promise(resolve => {release = resolve;});
  await page.route('**/dragon_sleep.jpg', async route => {await pending;await route.continue();});
  const actor = await page.locator('.pet-motion').elementHandle();
  let image = '/assets/pets/dragon_sleep.jpg';
  await page.route('**/api/pet/1', async route => {
    const response = await route.fetch();
    await route.fulfill({json: {...await response.json(), image}});
  });
  await page.evaluate(() => window.__telegramEvents.activated());
  await expect(page.locator('.pet-scene')).toHaveClass(/pose-sleep/);
  // Retain the loaded picture instead of flashing an unloaded image.
  await expect(page.locator('.pet-art')).toHaveAttribute('src', '/assets/pets/dragon_baby.jpg');
  image = '/assets/pets/dragon_baby.jpg';
  await page.evaluate(() => window.__telegramEvents.activated());
  await expect(page.locator('.pet-scene')).toHaveClass(/pose-idle/);
  release();
  await page.waitForTimeout(100);
  await expect(page.locator('.pet-art')).toHaveAttribute('src', image);
  expect(await actor.evaluate(el => el.isConnected)).toBe(true);
});

async function startCatch(page) {
  await page.locator('[data-root="games"]').click();
  await page.locator('[data-tab="arcade"]').click();
  await page.locator('[data-arcade-start="catch"]').click();
  await expect(page.locator('[data-arcade-falling]')).toBeVisible();
}

test('catch interpolates between ticks and pauses when Telegram is hidden', async ({page}) => {
  await startCatch(page);
  const item = page.locator('[data-arcade-falling]');
  const frames = await item.evaluate(async el => {
    const y = () => new DOMMatrix(getComputedStyle(el).transform).m42;
    const first = y(), top = getComputedStyle(el).top;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {first, next: y(), top, nextTop: getComputedStyle(el).top, animations: el.getAnimations().length};
  });
  expect(frames.animations).toBe(1);
  expect(frames.next).toBeGreaterThan(frames.first);
  expect(frames.nextTop).toBe(frames.top);
  await page.evaluate(() => window.__telegramEvents.deactivated());
  expect(await item.evaluate(el => el.getAnimations()[0].playState)).toBe('paused');
  const paused = await item.evaluate(el => el.getAnimations()[0].currentTime);
  await page.waitForTimeout(100);
  expect(await item.evaluate(el => el.getAnimations()[0].currentTime)).toBe(paused);
  await page.evaluate(() => window.__telegramEvents.activated());
  await expect.poll(() => item.evaluate(el => el.getAnimations()[0]?.currentTime || 0)).toBeGreaterThan(paused);
  await page.emulateMedia({reducedMotion: 'reduce'});
  await expect.poll(() => item.evaluate(el => el.getAnimations().length)).toBe(0);
});

test('reduced motion keeps feedback and playable controls without movement', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.locator('[data-click="pet-greet"]').click();
  await expect(page.locator('.pet-speech')).toContainText('приятно');
  await expect(page.locator('.pet-expression')).toHaveCount(0);
  expect(await page.locator('.pet-motion').evaluate(el => el.getAnimations().length)).toBe(0);
  await startCatch(page);
  expect(await page.locator('[data-arcade-falling]').evaluate(el => el.getAnimations().length)).toBe(0);
  await expect(page.locator('.arcade-lane-btn').first()).toBeEnabled();
});

test('mobile layout stays inside the viewport and reports no page errors', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('[data-root="world"]').click();
  await expect(page.locator('.world-map')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('extracted controllers render every main feature and keep native back history', async ({page}) => {
  test.setTimeout(60000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', r => {
    if(r.url().includes('/api/') && r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  const cases = [
    ['home', ['[data-tab="profile"]', '[data-tab="growth"]'], '[data-click="growth-back"]'],
    ['home', ['[data-tab="profile"]', '[data-tab="wardrobe"]'], '[data-click="wardrobe-back"]'],
    ['home', ['[data-tab="profile"]', '[data-tab="studio"]'], '[data-click="studio-back"]'],
    ['home', ['[data-tab="inventory"]'], '[data-click="inventory-back"]'],
    ['games', ['[data-tab="tasks"]'], '.task-summary'],
    ['games', ['[data-tab="business"]'], '[data-click="business-back"]'],
    ['trade', ['[data-tab="shop"]'], '[data-buy]'],
    ['trade', ['[data-tab="market"]'], '[data-click="market-back"]'],
    ['club', ['[data-tab="league"]'], '[data-click="league-back"]'],
    ['club', ['[data-tab="season"]'], '[data-click="season-back"]'],
    ['world', ['[data-map-location="farm"]', '[data-map-open="farm"]'], '[data-click="country-back"]'],
    ['world', ['[data-map-location="lake"]', '[data-map-open="lake"]'], '[data-click="country-back"]'],
    ['world', ['[data-map-location="house"]', '[data-map-open="house"]'], '[data-click="house-back"]'],
    ['world', ['[data-map-location="forest"]', '[data-map-open="forest"]'], '[data-action="chapter_start"]'],
  ];
  for(const [root, clicks, marker] of cases) {
    await test.step(`${root}: ${clicks.at(-1)}`, async () => {
    await page.locator(`[data-root="${root}"]`).click();
    for(const selector of clicks) await page.locator(selector).click();
    await expect(page.locator(marker).first()).toBeVisible();
    await expect(page.locator(`[data-root="${root}"]`)).toHaveAttribute('aria-current', 'page');
    await page.evaluate(() => window.__telegramBack());
    await expect(page.locator(clicks.at(-1)).first()).toBeVisible();
    });
  }
  expect(errors).toEqual([]);
});
