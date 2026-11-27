// Drives a visible Chrome window. You log in yourself; no password is handled here.
// The app makes no API requests of its own: it only loads profiles and clicks.
import { chromium } from 'playwright-core';

const HOME = 'https://www.instagram.com/';

export class StopError extends Error {}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Looks through data the page loaded for "does this user follow me?".
// Returns true, false, or null when it is not stated.
export function followsMe(data, username) {
  let answer = null;
  const stack = [data];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (typeof node.username === 'string' && node.username.toLowerCase() === username) {
      const value = node.friendship_status?.followed_by ?? node.follows_viewer;
      if (value === true) return true;
      if (value === false) answer = false;
    }
    for (const child of Object.values(node)) stack.push(child);
  }
  return answer;
}

const parse = (text) => {
  try { return JSON.parse(text.replace(/^for \(;;\);/, '')); } catch { return null; }
};

export function createInstagram(profileDir, { headless = false, prepare, speed = 1 } = {}) {
  let context = null;
  let page = null;
  let opening = null;
  const wait = (min, max) => sleep((min + Math.random() * (max - min)) * speed);

  // Two quick clicks must not launch Chrome twice on the same profile.
  function open() {
    opening ??= launch().finally(() => { opening = null; });
    return opening;
  }

  const isOpen = () => Boolean(context && page && !page.isClosed());

  async function launch() {
    if (context && page && !page.isClosed()) return;
    if (context) await context.close().catch(() => {});
    context = await chromium.launchPersistentContext(profileDir, {
      channel: 'chrome',
      headless,
      viewport: null,
      serviceWorkers: 'block',
    });
    context.on('close', () => { context = null; page = null; });
    if (prepare) await prepare(context);
    page = context.pages()[0] ?? (await context.newPage());
    await page.goto(HOME, { waitUntil: 'domcontentloaded' });
  }

  async function close() {
    await context?.close();
  }

  async function userId() {
    if (!context) return null;
    const cookies = await context.cookies(HOME);
    if (!cookies.some((c) => c.name === 'sessionid')) return null;
    return cookies.find((c) => c.name === 'ds_user_id')?.value ?? null;
  }

  async function checkForBlock() {
    if (/\/(challenge|checkpoint|accounts\/login|accounts\/suspended)/.test(page.url())) {
      throw new StopError('Instagram is asking for verification or login. Check the Chrome window.');
    }
    if (await page.getByText(/Try Again Later|We restrict certain activity|Action Blocked|Please wait a few minutes/i).count()) {
      throw new StopError('Instagram showed a block warning.');
    }
  }

  // Opens a profile and collects the relationship data the page itself loads.
  async function visit(username) {
    const seen = [];
    const pending = [];
    let limited = false;
    const listen = (response) => {
      if (!response.url().startsWith(HOME)) return;
      if (response.status() === 429) limited = true;
      if (!['xhr', 'fetch'].includes(response.request().resourceType())) return;
      pending.push(response.text().then((t) => seen.push(parse(t))).catch(() => {}));
    };
    page.on('response', listen);
    try {
      const response = await page.goto(`${HOME}${encodeURIComponent(username)}/`, { waitUntil: 'domcontentloaded' });
      if (response?.status() === 429) limited = true;
      await wait(3000, 8000); // look at the profile
      await Promise.race([Promise.all(pending), sleep(5000)]);
    } finally {
      page.off('response', listen);
    }
    if (limited) throw new StopError('Instagram says too many requests (HTTP 429). Wait at least 24 hours.');
    await checkForBlock();
    const embedded = await page.locator('script[type="application/json"]').allTextContents();
    return followsMe([...seen, ...embedded.map(parse)], username);
  }

  // Returns 'unfollowed', 'follows you', 'not following', 'unavailable' or 'unconfirmed'.
  async function unfollow({ username }) {
    if (!isOpen()) throw new StopError('The Chrome window was closed. Press Start to carry on.');
    const answer = await visit(username);
    if (await page.getByText(/Sorry, this page isn't available|Profile isn't available/i).count()) return 'unavailable';
    if (answer === true || (await page.locator('header').getByText('Follows you', { exact: true }).count())) return 'follows you';
    const button = page.locator('header').getByRole('button', { name: /^(Following|Requested)/ }).first();
    if (!(await button.count())) {
      const follow = page.locator('header').getByRole('button', { name: /^Follow( Back)?$/ });
      return (await follow.count()) ? 'not following' : 'unconfirmed';
    }
    // Only act when Instagram's own data says they do not follow you.
    if (answer !== false) return 'unconfirmed';

    await page.mouse.wheel(0, 300);
    await wait(800, 2000);
    await page.mouse.wheel(0, -2000);
    await wait(800, 2000);

    try {
      await button.click({ timeout: 15000 });
      await wait(900, 2500);
      await page.getByRole('dialog').getByText('Unfollow', { exact: true }).click({ timeout: 15000 });
    } catch {
      throw new StopError(`Could not find the Unfollow button on @${username}. Instagram must be in English.`);
    }
    await wait(4000, 7000);
    await checkForBlock();
    try {
      await page.locator('header').getByRole('button', { name: /^Follow( Back)?$/ }).first().waitFor({ timeout: 15000 });
    } catch {
      throw new StopError(`Unfollow of @${username} did not take effect.`);
    }
    return 'unfollowed';
  }

  return { open, close, isOpen, userId, unfollow };
}
