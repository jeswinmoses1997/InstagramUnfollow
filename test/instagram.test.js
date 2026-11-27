// Runs the real clicking code in headless Chrome against fake pages.
// Every request is intercepted, so Instagram is never contacted.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInstagram } from '../lib/instagram.js';

const profile = (followedBy) => `<!doctype html>
${followedBy === null ? '' : `<script type="application/json">{"user":{"username":"someone","friendship_status":{"followed_by":${followedBy}}}}</script>`}
<header><button id="b" onclick="d.hidden=false">Following</button></header>
<div role="dialog" id="d" hidden><span onclick="b.textContent='Follow';d.hidden=true">Unfollow</span></div>`;

let html = '';
let status = 200;
let api = '{}';
const instagram = createInstagram(fs.mkdtempSync(path.join(os.tmpdir(), 'iu-chrome-')), {
  headless: true,
  speed: 0.02,
  prepare: (context) => context.route('**/*', (route) => route.fulfill(
    route.request().url().includes('/graphql/')
      ? { contentType: 'application/json', body: api }
      : { status, contentType: 'text/html', body: html })),
});
after(() => instagram.close());

async function attempt(followedBy, code = 200) {
  html = profile(followedBy);
  status = code;
  return instagram.unfollow({ username: 'someone' });
}

test('unfollows, protects followers, skips unknowns and stops on 429', async () => {
  await instagram.open();
  assert.equal(await attempt(false), 'unfollowed');
  assert.equal(await attempt(true), 'follows you');
  assert.equal(await attempt(null), 'unconfirmed');
  await assert.rejects(attempt(false, 429), /429/);
});

test('reads the relationship from data the page fetches', async () => {
  const body = `<header><button id="b" onclick="d.hidden=false">Following</button></header>
<div role="dialog" id="d" hidden><span onclick="b.textContent='Follow';d.hidden=true">Unfollow</span></div>
<script>fetch('/graphql/query')</script>`;
  status = 200;
  for (const [followedBy, expected] of [[true, 'follows you'], [false, 'unfollowed']]) {
    html = body;
    api = JSON.stringify({ data: { user: { username: 'someone', friendship_status: { followed_by: followedBy } } } });
    assert.equal(await instagram.unfollow({ username: 'someone' }), expected);
  }
});
