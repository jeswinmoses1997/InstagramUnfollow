import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readExport } from '../lib/export.js';

const follower = (u) => ({ title: '', string_list_data: [{ href: `https://www.instagram.com/${u}`, value: u }] });
const followed = (u) => ({ title: u, string_list_data: [{ href: `https://www.instagram.com/_u/${u}` }] });
const file = (name, data) => ({ name, text: JSON.stringify(data) });
const following = file('following.json', { relationships_following: ['a', 'b', 'c'].map(followed) });

test('finds who does not follow back across several follower files', () => {
  const result = readExport([following, file('followers_1.json', [follower('a')]), file('followers_2.json', [follower('c')])]);
  assert.deepEqual(result.notFollowingBack.map((u) => u.username), ['b']);
});

test('refuses missing or unreadable follower data', () => {
  assert.throws(() => readExport([following]), /followers/);
  assert.throws(() => readExport([following, file('followers_1.json', [{ string_list_data: [] }])]), /Nothing was imported/);
});
