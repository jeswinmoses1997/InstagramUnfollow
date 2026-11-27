import http from 'node:http';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInstagram } from './lib/instagram.js';
import { createRunner } from './lib/runner.js';
import { readExport } from './lib/export.js';

const root = import.meta.dirname;
const PORT = Number(process.env.PORT) || 3000;
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];

const data = process.env.DATA_DIR || path.join(root, 'data');
const instagram = createInstagram(path.join(data, 'chrome-profile'));
const runner = createRunner({ file: path.join(data, 'state.json'), instagram });

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 30_000_000) throw new Error('Request too large');
  }
  return raw ? JSON.parse(raw) : {};
}

const actions = {
  '/api/open': async () => { await instagram.open(); },
  '/api/import': async (body) => {
    runner.assertFree();
    runner.importList(readExport(body.files));
  },
  '/api/start': async () => {
    runner.assertFree();
    if (!runner.status().list) throw new Error('Import your Instagram files first.');
    runner.run().catch((e) => console.error(e.message));
  },
  '/api/stop': async () => { runner.stop(); },
  '/api/keep': async (body) => { runner.setKeep(body.ids); },
};

http.createServer(async (req, res) => {
  // Only this page, on this laptop, may control the app.
  if (!HOSTS.includes(req.headers.host)) return send(res, 403, { error: 'Forbidden' });
  try {
    if (req.method === 'GET' && req.url === '/') {
      return send(res, 200, fs.readFileSync(path.join(root, 'public', 'index.html')), 'text/html; charset=utf-8');
    }
    if (req.method === 'GET' && req.url === '/api/status') {
      return send(res, 200, { ...runner.status(), loggedIn: Boolean(await instagram.userId()) });
    }
    if (req.method === 'POST' && actions[req.url]) {
      // Custom header cannot be set cross-site without permission, which is never given.
      if (req.headers['x-local-app'] !== '1') return send(res, 403, { error: 'Forbidden' });
      await actions[req.url](await readJson(req));
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    send(res, 400, { error: e.message });
  }
}).on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Is the app already running?` : e.message);
  process.exit(1);
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Open http://localhost:${PORT}`);
  // Stop a Mac from sleeping while the app runs.
  if (process.platform === 'darwin') spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' }).on('error', () => {});
});
