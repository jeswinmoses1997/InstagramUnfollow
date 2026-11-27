// Queue and pacing. Progress is saved so a restart carries on where it stopped.
import fs from 'node:fs';
import path from 'node:path';

// Short pause between accounts. There is no daily limit.
export const GAP_SECONDS = [3, 8];
// Give up if this many profiles in a row cannot be checked.
export const MAX_UNCONFIRMED = 5;

const between = (a, b) => a + Math.random() * (b - a);

export function createRunner({ file, instagram, now = Date.now, wait }) {
  let state = { list: null, keep: [], done: {} };
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (e) {
    if (e.code !== 'ENOENT') throw e; // do not silently lose saved progress
  }

  let job = null; // 'login' | 'unfollow'
  let message = 'Ready';
  let stopped = false;
  let wake = () => {};

  const pause = wait ?? ((ms) => new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    wake = () => { clearTimeout(timer); resolve(); };
  }));

  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(state, null, 2));
    fs.renameSync(file + '.tmp', file);
  }

  const queue = () => (state.list?.notFollowingBack ?? []).filter((u) => !state.done[u.id] && !state.keep.includes(u.id));

  function fail(error) {
    message = `Stopped: ${error.message}`;
  }

  function assertFree() {
    if (job) throw new Error('Another task is already running.');
  }

  function importList(result) {
    assertFree();
    state.list = { ...result, at: now() };
    // Accounts that could not be checked get another try.
    for (const [id, d] of Object.entries(state.done)) if (d.result === 'unconfirmed') delete state.done[id];
    save();
    message = `Imported: ${result.notFollowingBack.length} accounts do not follow you back.`;
  }

  async function start() {
    assertFree();
    if (!state.list) throw new Error('Import your Instagram files first.');
    job = 'unfollow';
    stopped = false;
    let unconfirmed = 0;
    try {
      while (!stopped && queue().length) {
        const target = queue()[0];
        message = `Visiting @${target.username}`;
        const result = await instagram.unfollow(target);
        state.done[target.id] = { username: target.username, result, at: now() };
        save();
        unconfirmed = result === 'unconfirmed' ? unconfirmed + 1 : 0;
        if (unconfirmed >= MAX_UNCONFIRMED) {
          throw new Error(`Could not check ${MAX_UNCONFIRMED} profiles in a row, so they were left alone.`);
        }
        if (stopped || !queue().length) break;
        message = `@${target.username}: ${result}.`;
        await pause(between(...GAP_SECONDS) * 1000);
      }
      message = stopped ? 'Stopped by you.' : 'All done.';
    } catch (e) {
      fail(e);
    } finally {
      job = null;
    }
  }

  // One click: open Chrome, wait for you to log in, unfollow.
  async function run() {
    assertFree();
    if (!state.list) throw new Error('Import your Instagram files first.');
    job = 'login';
    stopped = false;
    try {
      await instagram.open();
      while (!stopped && !(await instagram.userId())) {
        if (!instagram.isOpen()) throw new Error('The Chrome window was closed.');
        message = 'Log in inside the Chrome window. Unfollowing starts by itself after that.';
        await pause(2000);
      }
    } catch (e) {
      return fail(e);
    } finally {
      job = null;
    }
    if (stopped) {
      message = 'Stopped by you.';
      return;
    }
    await start();
  }

  function stop() {
    stopped = true;
    if (job) message = 'Stopping...';
    wake();
  }

  function setKeep(ids) {
    state.keep = ids.map(String);
    save();
  }

  function status() {
    return {
      job,
      message,
      list: state.list,
      keep: state.keep,
      done: state.done,
      remaining: queue().length,
    };
  }

  return { importList, start, run, stop, setKeep, status, assertFree };
}
