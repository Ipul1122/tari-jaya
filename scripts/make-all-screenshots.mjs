import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 4173;
const DIST_DIR = path.resolve('dist');
const SCREENSHOTS_DIR = path.resolve('screenshots');

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

const server = http.createServer((req, res) => {
  let reqPath = req.url.split('?')[0];
  if (reqPath === '/') reqPath = '/index.html';
  const filePath = path.join(DIST_DIR, reqPath);

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*'
    });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    fs.createReadStream(path.join(DIST_DIR, 'index.html')).pipe(res);
  }
});

await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));

const chromeExe = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const tempProfile = path.resolve('temp_chrome_profile');

const chrome = spawn(chromeExe, [
  '--headless=new',
  '--remote-debugging-port=9222',
  '--no-first-run',
  '--no-default-browser-check',
  `--user-data-dir=${tempProfile}`,
  '--window-size=430,950',
  `http://127.0.0.1:${PORT}`
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(2000);

const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);

let msgId = 1;
const callbacks = new Map();

ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.id && callbacks.has(data.id)) {
    const cb = callbacks.get(data.id);
    callbacks.delete(data.id);
    cb(data);
  }
};

function sendCommand(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = msgId++;
    callbacks.set(id, (res) => {
      if (res.error) reject(new Error(res.error.message || JSON.stringify(res.error)));
      else resolve(res.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await new Promise((r) => {
  if (ws.readyState === WebSocket.OPEN) r();
  else ws.onopen = r;
});

// Setup mobile emulation (412x890, high DPI device scale factor 2.5)
await sendCommand('Emulation.setDeviceMetricsOverride', {
  width: 412,
  height: 890,
  deviceScaleFactor: 2.5,
  mobile: true,
  screenOrientation: { angle: 0, type: 'portraitPrimary' }
});
await sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true });

async function reloadAndClean() {
  await sendCommand('Page.reload');
  await sleep(1500);
}

async function capture(filename) {
  const result = await sendCommand('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 92,
    captureBeyondViewport: false
  });
  const filePath = path.join(SCREENSHOTS_DIR, filename);
  fs.writeFileSync(filePath, Buffer.from(result.data, 'base64'));
  console.log(`[SAVED] screenshots/${filename}`);
}

// 3. Drawer Barang Masuk (+ Pembelian)
console.log('3. Opening Pembelian (Masuk) Drawer...');
await reloadAndClean();
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Barang' || b.textContent.includes('Pembelian (Masuk)'));
    if (btn) btn.click();
  })()`
});
await sleep(1500);

// Click "Pilih" on the first product
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const pilihBtns = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Pilih');
    if (pilihBtns[0]) pilihBtns[0].click();
  })()`
});
await sleep(600);

// Increment quantity
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const plusBtn = document.querySelector('button[title="Tambah 1 unit"]');
    if (plusBtn) plusBtn.click();
  })()`
});
await sleep(800);
await capture('04-barang-masuk-kulakan.jpg');

// 4. Drawer Barang Keluar / Kasir (- Penjualan)
console.log('4. Opening Penjualan (Keluar) Drawer...');
await reloadAndClean();
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Kasir' || b.textContent.includes('Penjualan (Keluar)'));
    if (btn) btn.click();
  })()`
});
await sleep(1500);

// Click "Pilih" on first and second items
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const pilihBtns = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Pilih');
    if (pilihBtns[0]) pilihBtns[0].click();
    if (pilihBtns[1]) pilihBtns[1].click();
  })()`
});
await sleep(800);
await capture('05-kasir-barang-keluar.jpg');

console.log('Done recapturing 04 and 05!');

ws.close();
chrome.kill();
server.close();
process.exit(0);
