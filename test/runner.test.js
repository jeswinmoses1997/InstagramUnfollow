// Uses a fake Instagram; never touches a real account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRunner, GAP_SECONDS, MAX_UNCONFIRMED } from '../lib/runner.js';

function setup({ count = 3, unfollow } = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'iu-')), 'state.json');
  const calls = [];
  const waits = [];
  let logins = 0;
  const instagram = {
    open: async () => {},
    isOpen: () => true,
    userId: async () => (++logins > 2 ? '1' : null),
    unfollow: unfollow ?? (async (u) => { calls.push(u.id); return 'unfollowed'; }),
  };
  const runner = createRunner({ file, instagram, wait: async (ms) => { waits.push(ms); } });
  const load = () => runner.importList({
    followingCount: count, followerCount: 1,
    notFollowingBack: Array.from({ length: count }, (_, i) => ({ id: 'u' + i, username: 'u' + i })),
  });
  return { runner, load, calls, waits };
}

test('kept accounts are not unfollowed', async () => {
  const { runner, load, calls } = setup();
  load();
  runner.setKeep(['u1']);
  await runner.start();
  assert.deepEqual(calls, ['u0', 'u2']);
});

test('works through the whole list with no daily limit', async () => {
  const { runner, load, calls, waits } = setup({ count: 500 });
  load();
  await runner.start();
  assert.equal(calls.length, 500);
  assert.ok(Math.max(...waits) <= GAP_SECONDS[1] * 1000);
});

test('does nothing before files are imported', async () => {
  const { runner } = setup();
  await assert.rejects(runner.run(), /Import your Instagram files/);
});

test('a block from Instagram stops the run', async () => {
  let attempts = 0;
  const { runner, load } = setup({ unfollow: async () => { attempts++; throw new Error('blocked'); } });
  load();
  await runner.start();
  assert.equal(attempts, 1);
  assert.match(runner.status().message, /Stopped: blocked/);
});

test('stops when profiles cannot be checked', async () => {
  let attempts = 0;
  const { runner, load } = setup({ count: 50, unfollow: async () => { attempts++; return 'unconfirmed'; } });
  load();
  await runner.start();
  assert.equal(attempts, MAX_UNCONFIRMED);
});

test('one click waits for login and unfollows everyone', async () => {
  const { runner, load, calls } = setup();
  load();
  await runner.run();
  assert.equal(calls.length, 3);
});
