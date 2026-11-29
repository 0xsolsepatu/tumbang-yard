// Screenshot runner for Tumbang Yard: serves game/, opens each ?shot=N
// scene in headless Chromium over the DevTools protocol, waits for the
// scene to signal it is ready, and captures a 1280x720 PNG into
// screenshots/. Usage: node shots.mjs [port]
// (Chromium binary: the Playwright cache under ~/.cache/ms-playwright.)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const gameRoot = join(here, 'game');
const shotsDir = join(here, 'screenshots');
const port = Number(process.argv[2] || 8123);
const chrome = join(homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

const names = { 1: '1-bridge.png', 2: '2-collapse.png', 3: '3-flight.png', 4: '4-complete.png' };

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function httpJson(url) {
  const res = await fetch(url);
  return res.json();
}

// Minimal DevTools client over the built-in WebSocket.
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const events = [];
    ws.onopen = () => resolve({ ws, nextId, pending, events });
    ws.onerror = (err) => reject(err);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else if (msg.method) {
        events.push(msg);
      }
    };
  });
}

function send(client, method, params) {
  return new Promise((resolve, reject) => {
    const id = client.nextId++;
    client.pending.set(id, (msg) => {
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    });
    client.ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}

async function waitForShot(client, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const r = await send(client, 'Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
    if (r && r.result && r.result.value) return true;
    await sleep(150);
  }
  return false;
}

async function main() {
  await mkdir(shotsDir, { recursive: true });
  const server = createServer(async (req, res) => {
    try {
      const path = normalize(join(gameRoot, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html'));
      if (!path.startsWith(gameRoot)) {
        res.writeHead(403);
        res.end();
        return;
      }
      const body = await readFile(path);
      res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

  const debugPort = 9333;
  const chromeProc = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--force-device-scale-factor=1', `--remote-debugging-port=${debugPort}`,
    '--window-size=1280,720', 'about:blank',
  ], { stdio: 'ignore' });

  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try {
        targets = await httpJson(`http://127.0.0.1:${debugPort}/json`);
        break;
      } catch {
        await sleep(250);
      }
    }
    if (!targets) throw new Error('Chromium DevTools did not come up');
    const page = targets.find((t) => t.type === 'page');
    const client = await connect(page.webSocketDebuggerUrl);
    await send(client, 'Page.enable');
    await send(client, 'Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    for (const n of [1, 2, 3, 4]) {
      await send(client, 'Page.navigate', { url: `http://127.0.0.1:${port}/?shot=${n}` });
      const ready = await waitForShot(client, 20000);
      if (!ready) {
        console.log(`shot ${n}: NOT READY (page did not signal)`);
        continue;
      }
      // One extra beat so the banner and the last dust settle in the frame.
      await sleep(400);
      const shot = await send(client, 'Page.captureScreenshot', { format: 'png' });
      const out = join(shotsDir, names[n]);
      await writeFile(out, Buffer.from(shot.data, 'base64'));
      console.log(`shot ${n}: wrote ${out}`);
    }
    client.ws.close();
  } finally {
    chromeProc.kill();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
