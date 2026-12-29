import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 4173;
const DIST_DIR = path.resolve('dist');
const SCREENSHOTS_DIR = path.resolve('screenshots');

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

// MIME types dictionary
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

// Start simple static HTTP server
const server = http.createServer((req, res) => {
  let reqPath = req.url.split('?')[0];
  if (reqPath === '/') reqPath = '/index.html';
  const filePath = path.join(DIST_DIR, reqPath);

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*'
    });
    fs.createReadStream(filePath).pipe(res);
  } else {
    // SPA fallback
    const fallback = path.join(DIST_DIR, 'index.html');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    fs.createReadStream(fallback).pipe(res);
  }
});

await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve));
console.log(`Server running at http://127.0.0.1:${PORT}`);

// Launch Chrome
const chromePaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
];
const chromeExe = chromePaths.find((p) => fs.existsSync(p));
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

// Helper to wait
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(2500);

// Connect via CDP WebSocket
async function getWebSocketDebuggerUrl() {
  const res = await fetch('http://127.0.0.1:9222/json/list');
  const targets = await res.json();
  const pageTarget = targets.find((t) => t.type === 'page');
  return pageTarget.webSocketDebuggerUrl;
}

const wsUrl = await getWebSocketDebuggerUrl();
console.log('Connecting to WebSocket CDP:', wsUrl);

const ws = new WebSocket(wsUrl);

let msgId = 1;
const pendingCallbacks = new Map();

ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.id && pendingCallbacks.has(data.id)) {
    const cb = pendingCallbacks.get(data.id);
    pendingCallbacks.delete(data.id);
    cb(data);
  }
};

function sendCommand(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = msgId++;
    pendingCallbacks.set(id, (res) => {
      if (res.error) reject(new Error(res.error.message || JSON.stringify(res.error)));
      else resolve(res.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await new Promise((resolve) => {
  if (ws.readyState === WebSocket.OPEN) resolve();
  else ws.onopen = resolve;
});

// Configure mobile viewport (Pixel 7 / iPhone 14 style, 412x890, high DPI)
await sendCommand('Emulation.setDeviceMetricsOverride', {
  width: 412,
  height: 890,
  deviceScaleFactor: 2.5,
  mobile: true,
  screenOrientation: { angle: 0, type: 'portraitPrimary' }
});
await sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true });

console.log('Mobile viewport configured.');

// Seed database with realistic material building store data
console.log('Seeding IndexedDB with Tari Jaya materials...');
await sleep(1500);
await sendCommand('Runtime.evaluate', {
  awaitPromise: true,
  expression: `(async () => {
    return new Promise((resolve, reject) => {
      const openReq = indexedDB.open('OfflineStoreInventoryDB');
      openReq.onsuccess = async () => {
        const db = openReq.result;
        const tx = db.transaction(['categories', 'products', 'stock_mutations', 'debts', 'settings'], 'readwrite');
        
        // Clear old
        tx.objectStore('categories').clear();
        tx.objectStore('products').clear();
        tx.objectStore('stock_mutations').clear();
        tx.objectStore('debts').clear();
        
        // Mark dummy cleaned
        tx.objectStore('settings').put({ key: 'dummy_cleaned_v2', value: true });

        // Add Categories
        const categories = [
          { id: 1, name: 'Semen & Adukan', created_at: new Date().toISOString() },
          { id: 2, name: 'Besi & Baja', created_at: new Date().toISOString() },
          { id: 3, name: 'Pasir & Bata', created_at: new Date().toISOString() },
          { id: 4, name: 'Cat & Pelapis', created_at: new Date().toISOString() },
          { id: 5, name: 'Kayu & Papan', created_at: new Date().toISOString() },
          { id: 6, name: 'Pipa & Sanitasi', created_at: new Date().toISOString() }
        ];
        for (const c of categories) {
          tx.objectStore('categories').add(c);
        }

        const now = new Date().toISOString();
        const yesterday = new Date(Date.now() - 86400000).toISOString();

        // Add Products (Realistic building materials)
        const products = [
          {
            id: 1,
            category_id: 1,
            name: 'Semen Tiga Roda 50kg',
            current_stock: 145,
            cost_price: 64000,
            selling_price: 72000,
            notes: 'Gudang A - Palet Utama',
            created_at: now,
            updated_at: now
          },
          {
            id: 2,
            category_id: 1,
            name: 'Semen Gresik 40kg',
            current_stock: 6, // STOK MENIPIS!
            cost_price: 52000,
            selling_price: 58500,
            notes: 'Sisa stok gudang depan',
            created_at: now,
            updated_at: now
          },
          {
            id: 3,
            category_id: 2,
            name: 'Besi Beton 10mm Ulir SNI',
            current_stock: 4, // STOK MENIPIS!
            cost_price: 74000,
            selling_price: 84000,
            notes: 'Besi kontruksi standar proyek',
            created_at: now,
            updated_at: now
          },
          {
            id: 4,
            category_id: 2,
            name: 'Besi Beton 8mm Polos SNI',
            current_stock: 82,
            cost_price: 49000,
            selling_price: 56000,
            notes: 'Rak Besi Luar',
            created_at: now,
            updated_at: now
          },
          {
            id: 5,
            category_id: 3,
            name: 'Pasir Cor Extra (1 Colt/Rit)',
            current_stock: 18,
            cost_price: 480000,
            selling_price: 575000,
            notes: 'Pasir hitam ayak kualitas cor',
            created_at: now,
            updated_at: now
          },
          {
            id: 6,
            category_id: 3,
            name: 'Bata Merah Press Jumbo',
            current_stock: 4500,
            cost_price: 680,
            selling_price: 880,
            notes: 'Halaman samping timur',
            created_at: now,
            updated_at: now
          },
          {
            id: 7,
            category_id: 4,
            name: 'Cat Dulux Catylac Putih 5kg',
            current_stock: 24,
            cost_price: 128000,
            selling_price: 148000,
            notes: 'Etalase Cat Interior',
            created_at: now,
            updated_at: now
          },
          {
            id: 8,
            category_id: 5,
            name: 'Triplek Meranti 9mm 122x244',
            current_stock: 35,
            cost_price: 89000,
            selling_price: 104000,
            notes: 'Gudang Kayu Rak Atas',
            created_at: now,
            updated_at: now
          },
          {
            id: 9,
            category_id: 6,
            name: 'Pipa PVC Rucika D 3 inch (4m)',
            current_stock: 28,
            cost_price: 68000,
            selling_price: 82000,
            notes: 'Gudang Pipa Belakang',
            created_at: now,
            updated_at: now
          }
        ];
        for (const p of products) {
          tx.objectStore('products').add(p);
        }

        // Add Stock Mutations
        const mutations = [
          {
            id: 1,
            product_id: 1,
            type: 'OUT',
            quantity: 15,
            unit_cost: 64000,
            unit_price: 72000,
            gross_profit: 120000,
            notes: 'Lunas Tunai',
            customer_name: 'Pak Haji Slamet',
            batch_id: 'OUT-101',
            timestamp: now
          },
          {
            id: 2,
            product_id: 3,
            type: 'OUT',
            quantity: 6,
            unit_cost: 74000,
            unit_price: 84000,
            gross_profit: 60000,
            notes: 'Kasbon Proyek Tahap 2',
            customer_name: 'Mandor Budi (Ruko Blok A)',
            batch_id: 'OUT-102',
            timestamp: now
          },
          {
            id: 3,
            product_id: 5,
            type: 'OUT',
            quantity: 1,
            unit_cost: 480000,
            unit_price: 575000,
            gross_profit: 95000,
            notes: 'Kirim Jl. Melati No. 4',
            customer_name: 'Pak Yanto',
            batch_id: 'OUT-103',
            timestamp: now
          },
          {
            id: 4,
            product_id: 1,
            type: 'IN',
            quantity: 100,
            unit_cost: 64000,
            unit_price: 72000,
            gross_profit: 0,
            notes: 'Faktur PT Semen Maju Abadi',
            customer_name: 'Distributor PT Semen Maju',
            batch_id: 'IN-201',
            timestamp: yesterday
          },
          {
            id: 5,
            product_id: 7,
            type: 'OUT',
            quantity: 3,
            unit_cost: 128000,
            unit_price: 148000,
            gross_profit: 60000,
            notes: 'Lunas Transfer',
            customer_name: 'Ibu Dian Safitri',
            batch_id: 'OUT-104',
            timestamp: now
          }
        ];
        for (const m of mutations) {
          tx.objectStore('stock_mutations').add(m);
        }

        // Add Debts / Kasbon
        const debts = [
          {
            id: 1,
            type: 'PIUTANG',
            person_name: 'Mandor Budi (Ruko Blok A)',
            phone: '081234567890',
            total_amount: 1850000,
            paid_amount: 500000,
            due_date: '2026-10-28',
            status: 'PARTIAL',
            notes: 'Bahan cor sloof dan pembesian ruko tahap 2',
            batch_id: 'OUT-102',
            created_at: yesterday,
            updated_at: now
          },
          {
            id: 2,
            type: 'PIUTANG',
            person_name: 'Pak Joko (Renovasi Rumah)',
            phone: '085712345678',
            total_amount: 780000,
            paid_amount: 0,
            due_date: '2026-10-25',
            status: 'UNPAID',
            notes: 'Pasir cor 1 rit + semen 3 sak',
            batch_id: 'OUT-105',
            created_at: now,
            updated_at: now
          },
          {
            id: 3,
            type: 'PIUTANG',
            person_name: 'Tukang Ahmad',
            phone: '087899887766',
            total_amount: 320000,
            paid_amount: 0,
            due_date: '2026-10-22',
            status: 'UNPAID',
            notes: 'Beli pipa PVC dan fitting',
            batch_id: 'OUT-106',
            created_at: yesterday,
            updated_at: now
          },
          {
            id: 4,
            type: 'PIUTANG',
            person_name: 'CV Mitra Bangun Persada',
            phone: '081122334455',
            total_amount: 4500000,
            paid_amount: 4500000,
            due_date: '2026-10-15',
            status: 'PAID',
            notes: 'Pelunasan borongan semen 60 sak',
            batch_id: 'OUT-099',
            created_at: '2026-10-10T09:00:00.000Z',
            updated_at: yesterday
          }
        ];
        for (const d of debts) {
          tx.objectStore('debts').add(d);
        }

        tx.oncomplete = () => resolve(true);
        tx.onerror = (e) => reject(e);
      };
      openReq.onerror = (e) => reject(e);
    });
  })()`
});

console.log('Seeding completed. Reloading page...');
await sendCommand('Page.reload');
await sleep(2000);

// Helper function to capture screenshot as JPEG
async function captureScreenshot(filename) {
  const result = await sendCommand('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 92,
    captureBeyondViewport: false
  });
  const filePath = path.join(SCREENSHOTS_DIR, filename);
  fs.writeFileSync(filePath, Buffer.from(result.data, 'base64'));
  console.log(`Saved screenshot: ${filename}`);
}

// Helper to click element by text or selector
async function clickElement(selectorOrText) {
  await sendCommand('Runtime.evaluate', {
    expression: `(() => {
      const el = document.querySelector('${selectorOrText}');
      if (el) { el.click(); return true; }
      // Search by text in buttons
      const buttons = Array.from(document.querySelectorAll('button, a'));
      const target = buttons.find(b => b.textContent.includes('${selectorOrText}') || (b.getAttribute('aria-label') && b.getAttribute('aria-label').includes('${selectorOrText}')));
      if (target) { target.click(); return true; }
      return false;
    })()`
  });
  await sleep(1000);
}

// 1. Capture Dashboard Utama
console.log('1. Capturing Dashboard Utama...');
await captureScreenshot('01-dashboard-utama.jpg');

// 2. Capture Tambah Material Modal (from dashboard "+ Material Baru" or button)
console.log('2. Opening Modal Tambah Material...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Barang Baru') || b.textContent.includes('Material Baru') || b.textContent.includes('Tambah Material'));
    if (btn) btn.click();
  })()`
});
await sleep(1200);
// Pre-fill some fields to make the screenshot look realistic
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const nameInput = document.querySelector('input[placeholder*="Nama"], input[placeholder*="Contoh"]');
    if (nameInput) {
      nameInput.value = 'Cat No Drop Abu-Abu 4kg';
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const costInput = document.querySelector('input[placeholder*="modal"], input[placeholder*="beli"], input[name*="cost"]');
    if (costInput) {
      costInput.value = '185000';
      costInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const sellInput = document.querySelector('input[placeholder*="jual"], input[name*="sell"]');
    if (sellInput) {
      sellInput.value = '215000';
      sellInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
  })()`
});
await sleep(600);
await captureScreenshot('03-modal-tambah-material.jpg');

// Close modal
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const closeBtn = document.querySelector('button[aria-label="Tutup"], button[aria-label="Close"]');
    if (closeBtn) closeBtn.click();
    else {
      // Find X or Batal button
      const batal = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Batal'));
      if (batal) batal.click();
    }
  })()`
});
await sleep(800);

// 3. Capture Barang Masuk Drawer (+ Masuk)
console.log('3. Opening Barang Masuk (Stock In)...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Barang' || b.textContent.includes('Barang Masuk') || b.textContent.includes('+ Masuk'));
    if (btn) btn.click();
  })()`
});
await sleep(1200);
await captureScreenshot('04-barang-masuk-kulakan.jpg');

// Close drawer
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const closeBtn = document.querySelector('button[aria-label="Tutup Drawer"], button[aria-label="Tutup"]');
    if (closeBtn) closeBtn.click();
  })()`
});
await sleep(800);

// 4. Capture Barang Keluar / Kasir (- Keluar)
console.log('4. Opening Barang Keluar (Kasir/Stock Out)...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Kasir' || b.textContent.includes('Barang Keluar') || b.textContent.includes('- Keluar'));
    if (btn) btn.click();
  })()`
});
await sleep(1200);
await captureScreenshot('05-kasir-barang-keluar.jpg');

// Close drawer
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const closeBtn = document.querySelector('button[aria-label="Tutup Drawer"], button[aria-label="Tutup"]');
    if (closeBtn) closeBtn.click();
  })()`
});
await sleep(800);

// 5. Capture Struk / Nota Penjualan Modal
console.log('5. Opening Struk / Nota Penjualan...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    // Click on any receipt icon or view receipt button
    const receiptBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Lihat Nota') || b.textContent.includes('Struk') || b.querySelector('svg.lucide-receipt') || b.getAttribute('aria-label')?.includes('Nota'));
    if (receiptBtn) {
      receiptBtn.click();
    } else {
      // Click first mutation item
      const item = document.querySelector('[data-testid="customer-sales-card"], .cursor-pointer');
      if (item) item.click();
    }
  })()`
});
await sleep(1200);
await captureScreenshot('06-struk-nota-penjualan.jpg');

// 5b. Capture Halaman Cetak Struk Bluetooth 58mm (Simulasi APK + RPP02N)
console.log('5b. Opening Cetak Struk Bluetooth 58mm...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    window.AndroidThermalPrint = {
      isBluetoothSupported: () => true,
      isBluetoothEnabled: () => true,
      hasBluetoothPermission: () => true,
      requestBluetoothPermission: () => {},
      openBluetoothSettings: () => {},
      getPairedPrinters: () => JSON.stringify([
        { name: 'RPP02N', address: 'DC:0D:30:8A:4F:12', isPrinterLike: true, deviceType: 'Dual', isPaired: true },
        { name: 'BT-58 Thermal', address: '66:22:19:4B:01:9E', isPrinterLike: true, deviceType: 'Classic', isPaired: true }
      ]),
      printEscPos: () => {}
    };
    const printBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Cetak Struk'));
    if (printBtn) printBtn.click();
  })()`
});
await sleep(900);
await captureScreenshot('11-cetak-struk-bluetooth.jpg');

// Close BluetoothPrintView & receipt modal
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const closeBtns = Array.from(document.querySelectorAll('button[aria-label="Tutup"]'));
    if (closeBtns.length > 0) closeBtns[closeBtns.length - 1].click();
  })()`
});
await sleep(500);
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const closeBtn = document.querySelector('button[aria-label="Tutup Struk"], button[aria-label="Tutup"], button[aria-label="Close"]');
    if (closeBtn) closeBtn.click();
  })()`
});
await sleep(800);

// 6. Capture Katalog Material
console.log('6. Navigating to Katalog Material...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = document.querySelector('button[aria-label="Barang"]');
    if (btn) btn.click();
  })()`
});
await sleep(1200);
await captureScreenshot('02-katalog-material.jpg');

// 7. Capture Buku Piutang (Kasbon)
console.log('7. Navigating to Buku Piutang...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = document.querySelector('button[aria-label="Piutang"]');
    if (btn) btn.click();
  })()`
});
await sleep(1200);
await captureScreenshot('07-buku-piutang-kasbon.jpg');

// 8. Capture Riwayat Transaksi
console.log('8. Navigating to Riwayat Mutasi...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = document.querySelector('button[aria-label="Riwayat"]');
    if (btn) btn.click();
  })()`
});
await sleep(1200);
await captureScreenshot('08-riwayat-mutasi-audit.jpg');

// 9. Capture Laporan Finansial
console.log('9. Navigating to Laporan Finansial...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = document.querySelector('button[aria-label="Laporan"]');
    if (btn) btn.click();
  })()`
});
await sleep(1200);
await captureScreenshot('09-laporan-finansial-cadangan.jpg');

// 10. Capture Pengaturan Ukuran Tampilan
console.log('10. Opening Pengaturan Ukuran Tampilan...');
await sendCommand('Runtime.evaluate', {
  expression: `(() => {
    const btn = document.querySelector('button[aria-label="Pengaturan Ukuran Tampilan"]');
    if (btn) btn.click();
  })()`
});
await sleep(800);
await captureScreenshot('10-pengaturan-ukuran-tampilan.jpg');

console.log('All screenshots captured successfully!');

// Clean up
ws.close();
chrome.kill();
server.close();
process.exit(0);
