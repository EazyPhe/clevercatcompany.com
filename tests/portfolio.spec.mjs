import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir = process.env.W1_OUTPUT;
const origin = process.env.W1_BASE_URL;
const phone = { width: 360, height: 800 };
const navigation = ['/work/', '/capabilities/', '/about/', '/contact/'];
const projects = [
  ['ManeSlice', 'maneslice', 'Working prototype', 'does not measure physical printer movement'],
  ['Connected Show Control', 'connected-show-control', 'In development', 'does not claim a completed Android-to-DMX control path'],
  ['Project Command Center', 'project-command-center', 'Internal working tool', 'are not exposed through this website'],
];
const blocked = new WeakMap();
const save = (name, value) => writeFile(join(dir, name), JSON.stringify(value, null, 2) + '\n');
const capture = (page, label, fullPage = false) => page.screenshot({
  path: join(dir, 'clevercat-' + label + '-' + process.env.W1_BUILD + '.png'), fullPage,
});

test.beforeAll(async ({ browser, request }) => {
  await save('browser.json', { name: browser.browserType().name(), version: browser.version() });
  const manifest = JSON.parse(await readFile(join(dir, 'dist-manifest.json'), 'utf8'));
  for (const file of manifest.filter(file => file.path.endsWith('.html'))) {
    const route = '/' + file.path.replace(/index\.html$/, '');
    const response = await request.get(route);
    expect(createHash('sha256').update(await response.body()).digest('hex'), route).toBe(file.sha256);
  }
});

test.beforeEach(async ({ context }) => {
  const unexpected = [];
  blocked.set(context, unexpected);
  await context.route('**/*', route => {
    const request = route.request();
    if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
    unexpected.push(request.method() + ' ' + request.url());
    return route.abort();
  });
});
test.afterEach(async ({ context }) => {
  expect(blocked.get(context), 'Unexpected external resource or non-GET request').toEqual([]);
});

test('CC-01 Primary and phone navigation work with the keyboard', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Clever Cat Company');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://clevercatcompany.com/');
  const desktop = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(desktop).toBeVisible();
  expect(await desktop.getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual(navigation);
  await capture(page, 'home-1440x900-desktop');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('banner').getByRole('link', { name: 'Clever Cat Company home' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(desktop.getByRole('link', { name: 'Work' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(origin + '/work/');

  await page.setViewportSize(phone);
  await page.goto('/');
  const toggle = page.locator('summary', { hasText: 'Menu' });
  const mobile = page.getByRole('navigation', { name: 'Mobile navigation' });
  await expect(toggle).toBeVisible();
  await expect(mobile).toBeHidden();
  await capture(page, 'home-360x800-closed');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(mobile).toBeVisible();
  expect(await mobile.getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual([...navigation, '/contact/']);
  for (const link of await mobile.getByRole('link').all()) {
    await expect(link).toBeInViewport({ ratio: 1 });
    await link.click({ trial: true });
  }
  await capture(page, 'home-360x800-open');
  await page.keyboard.press('Space');
  await expect(mobile).toBeHidden();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(mobile.getByRole('link', { name: 'Work' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(origin + '/work/');
});

test('CC-02 Discipline filters show the intended projects and reset', async ({ page }) => {
  await page.goto('/work/');
  const group = page.getByRole('group', { name: 'Filter projects by discipline' });
  const visible = page.locator('#project-grid article:visible h3');
  for (const [name, query, expected] of [
    ['Software & Workflow', '?category=software', [projects[0][0], projects[2][0]]],
    ['Connected Devices & Control', '?category=connected', [projects[1][0]]],
    ['All projects', '', projects.map(project => project[0])],
  ]) {
    const button = group.getByRole('button', { name });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(group.locator('[aria-pressed=true]')).toHaveCount(1);
    await expect(visible).toHaveText(expected);
    await expect(page.getByRole('status')).toHaveText(expected.length === 1 ? '1 project' : expected.length + ' projects');
    await expect(page).toHaveURL(origin + '/work/' + query);
    if (query === '?category=connected') {
      await page.reload();
      await expect(visible).toHaveText(expected);
      await capture(page, 'work-1440x900-connected');
    }
  }
});

test('CC-03 Portfolio cards reach the three projects and their maturity notes', async ({ page }) => {
  for (const [name, slug, status, limitation] of projects) {
    await page.goto('/work/');
    await page.getByRole('link', { name: 'Explore ' + name, exact: true }).click();
    await expect(page).toHaveURL(origin + '/work/' + slug + '/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(page.getByText(status, { exact: true })).toBeVisible();
    await expect(page.getByText(limitation, { exact: false })).toBeVisible();
  }
});

test('CC-04 Contact exposes the approved email and readable fallback', async ({ page, context }) => {
  await page.goto('/contact/');
  const email = 'estinvilp3@gmail.com';
  const href = 'mailto:' + email + '?subject=Clever%20Cat%20Company%20conversation';
  const main = page.getByRole('main');
  for (const name of ['Email Clever Cat Company', email]) {
    const link = main.getByRole('link', { name, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', href);
  }
  await expect(main.getByText(/copy the address/)).toBeVisible();
  await expect(page.locator('form')).toHaveCount(0);
  await page.goto('/privacy/');
  await expect(page.getByText(/does not include analytics or advertising trackers/)).toBeVisible();
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('CC-05 Internal links and fragments resolve and a missing URL recovers', async ({ page }) => {
  const files = JSON.parse(await readFile(join(dir, 'dist-manifest.json'), 'utf8'));
  const pages = new Map();
  const records = [];
  for (const file of files.filter(file => file.path.endsWith('.html'))) {
    const path = '/' + file.path.replace(/index\.html$/, '');
    const response = await page.goto(path);
    pages.set(path, { status: response.status(), anchors: await page.locator('[id]').evaluateAll(nodes => nodes.map(node => node.id)) });
    const hrefs = await page.locator('a[href]').evaluateAll(links => [...new Set(links.map(link => link.href))]);
    for (const href of hrefs) {
      const url = new URL(href);
      if (![origin, 'https://clevercatcompany.com'].includes(url.origin)) continue;
      records.push({ from: path, target: url.pathname + url.search + url.hash });
    }
  }
  for (const record of records) {
    const url = new URL(record.target, origin);
    const target = pages.get(url.pathname);
    record.status = target?.status ?? null;
    record.fragmentFound = url.hash ? target?.anchors.includes(decodeURIComponent(url.hash.slice(1))) ?? false : null;
  }
  await save('links.json', records);
  expect(records.length).toBeGreaterThan(0);
  expect(records.filter(r => r.status !== 200 || r.fragmentFound === false)).toEqual([]);
  const missing = await page.goto('/w1-missing-page/');
  expect(missing.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText("Let's get you back to the work.");
  await expect(page.getByRole('link', { name: 'Return home' })).toHaveAttribute('href', '/');
  await page.getByRole('link', { name: 'Explore the projects' }).click();
  await expect(page).toHaveURL(origin + '/work/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Selected work');
});

test('CC-06 Narrow layouts fit and reduced motion is respected', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto('/');
  await capture(page, 'home-768x1024-tablet');
  await page.setViewportSize(phone);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const route of ['/', ...navigation, '/privacy/', ...projects.map(p => '/work/' + p[1] + '/'), '/w1-missing-page/']) {
    await page.goto(route);
    const geometry = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      width: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    }));
    expect(geometry.viewport, route).toBe(phone.width);
    expect(geometry.width, route).toBeLessThanOrEqual(geometry.viewport);
    await expect(page.locator('summary', { hasText: 'Menu' })).toBeInViewport({ ratio: 1 });
    if (route === '/') {
      const primary = page.getByRole('link', { name: 'Explore the work' });
      await expect(primary).toBeInViewport();
      expect(await primary.evaluate(node => parseFloat(getComputedStyle(node).transitionDuration))).toBeLessThan(0.001);
      await capture(page, 'home-360x800-full', true);
    }
  }
});
