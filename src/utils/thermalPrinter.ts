import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ReceiptData } from '../types/receipt';
import { buildEscPosReceiptBase64 } from './escPosReceipt';
import { getStoreProfile } from './storeProfile';

export interface PairedBluetoothPrinter {
  name: string;
  address: string;
  isPrinterLike?: boolean;
  deviceType?: string;
  isPaired?: boolean;
}

export interface ScanPrintersResult {
  printers: PairedBluetoothPrinter[];
  discoveryStarted?: boolean;
  bleScanStarted?: boolean;
  scanError?: string;
}

interface ThermalPrinterPlugin {
  getStatus: () => Promise<{ supported: boolean; enabled: boolean; hasPermission: boolean }>;
  requestBtPermission: () => Promise<{ granted: boolean }>;
  openBluetoothSettings: () => Promise<void>;
  enableBluetooth: () => Promise<{ enabled: boolean; prompted?: boolean }>;
  getPairedPrinters: () => Promise<{ printers: PairedBluetoothPrinter[] }>;
  scanPrinters: () => Promise<ScanPrintersResult>;
  printEscPos: (options: { macAddress: string; base64Data: string }) => Promise<void>;
}

const ThermalPrinter = registerPlugin<ThermalPrinterPlugin>('ThermalPrinter');

interface AndroidThermalPrintBridge {
  isBluetoothSupported: () => boolean;
  isBluetoothEnabled: () => boolean;
  hasBluetoothPermission: () => boolean;
  requestBluetoothPermission: () => void;
  openBluetoothSettings: () => void;
  getPairedPrinters: () => string;
  printEscPos: (macAddress: string, base64Data: string, callbackId: string) => void;
}

declare global {
  interface Window {
    AndroidThermalPrint?: AndroidThermalPrintBridge;
    __onThermalPrintResult?: (callbackId: string, success: boolean, errorMessage: string) => void;
    __onBluetoothPermissionResult?: (granted: boolean) => void;
  }
}

const SAVED_PRINTER_KEY = 'tari_thermal_printer_v1';

const pendingCallbacks = new Map<
  string,
  { resolve: () => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }
>();

function ensureGlobalResultHandler(): void {
  if (typeof window === 'undefined') return;
  if (!window.__onThermalPrintResult) {
    window.__onThermalPrintResult = (callbackId, success, errorMessage) => {
      const pending = pendingCallbacks.get(callbackId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingCallbacks.delete(callbackId);
      if (success) {
        pending.resolve();
      } else {
        pending.reject(new Error(errorMessage || 'Gagal mencetak ke printer Bluetooth.'));
      }
    };
  }
}

function hasCapacitorPlugin(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('ThermalPrinter');
}

export function isThermalBridgeAvailable(): boolean {
  if (hasCapacitorPlugin()) return true;
  return (
    typeof window !== 'undefined' &&
    Boolean(window.AndroidThermalPrint) &&
    typeof window.AndroidThermalPrint?.printEscPos === 'function'
  );
}

export async function getThermalPrinterStatus(): Promise<{
  available: boolean;
  supported: boolean;
  enabled: boolean;
  hasPermission: boolean;
}> {
  if (hasCapacitorPlugin()) {
    try {
      const res = await ThermalPrinter.getStatus();
      return {
        available: true,
        supported: Boolean(res.supported),
        enabled: Boolean(res.enabled),
        hasPermission: Boolean(res.hasPermission),
      };
    } catch {
      // fall through to JS interface
    }
  }

  const bridge = typeof window !== 'undefined' ? window.AndroidThermalPrint : undefined;
  if (!bridge) {
    return { available: false, supported: false, enabled: false, hasPermission: false };
  }
  return {
    available: true,
    supported: bridge.isBluetoothSupported(),
    enabled: bridge.isBluetoothEnabled(),
    hasPermission: bridge.hasBluetoothPermission(),
  };
}

export async function requestBluetoothPermission(): Promise<boolean> {
  if (hasCapacitorPlugin()) {
    try {
      const res = await ThermalPrinter.requestBtPermission();
      return Boolean(res.granted);
    } catch {
      // fall through
    }
  }

  const bridge = typeof window !== 'undefined' ? window.AndroidThermalPrint : undefined;
  if (!bridge) return false;
  if (bridge.hasBluetoothPermission()) return true;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(bridge.hasBluetoothPermission());
    }, 15000);

    window.__onBluetoothPermissionResult = (granted: boolean) => {
      clearTimeout(timer);
      resolve(Boolean(granted));
    };
    bridge.requestBluetoothPermission();
  });
}

export async function openBluetoothSettings(): Promise<void> {
  if (hasCapacitorPlugin()) {
    try {
      await ThermalPrinter.openBluetoothSettings();
      return;
    } catch {
      // fall through
    }
  }
  window.AndroidThermalPrint?.openBluetoothSettings();
}

export async function enableBluetooth(): Promise<boolean> {
  if (hasCapacitorPlugin()) {
    try {
      const res = await ThermalPrinter.enableBluetooth();
      return Boolean(res.enabled);
    } catch {
      await openBluetoothSettings();
      return false;
    }
  }
  await openBluetoothSettings();
  return false;
}

export async function scanBluetoothPrinters(): Promise<ScanPrintersResult> {
  if (hasCapacitorPlugin()) {
    try {
      const res = await ThermalPrinter.scanPrinters();
      const printers = Array.isArray(res.printers)
        ? res.printers.filter(
            (item): item is PairedBluetoothPrinter =>
              Boolean(item) && typeof item.address === 'string' && typeof item.name === 'string'
          )
        : [];
      return {
        printers,
        discoveryStarted: res.discoveryStarted,
        bleScanStarted: res.bleScanStarted,
        scanError: res.scanError,
      };
    } catch (err) {
      const fallback = await getPairedPrinters();
      return {
        printers: fallback,
        scanError: err instanceof Error ? err.message : 'Scan gagal, menampilkan perangkat tersambung.',
      };
    }
  }
  const fallback = await getPairedPrinters();
  return { printers: fallback };
}

export async function getPairedPrinters(): Promise<PairedBluetoothPrinter[]> {
  if (hasCapacitorPlugin()) {
    try {
      const res = await ThermalPrinter.getPairedPrinters();
      if (Array.isArray(res.printers)) {
        return res.printers.filter(
          (item): item is PairedBluetoothPrinter =>
            Boolean(item) && typeof item.address === 'string' && typeof item.name === 'string'
        );
      }
    } catch {
      // fall through
    }
  }

  const bridge = typeof window !== 'undefined' ? window.AndroidThermalPrint : undefined;
  if (!bridge) return [];
  try {
    const raw = bridge.getPairedPrinters();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PairedBluetoothPrinter =>
        Boolean(item) && typeof item.address === 'string' && typeof item.name === 'string'
    );
  } catch {
    return [];
  }
}

export function getSavedPrinter(): PairedBluetoothPrinter | null {
  try {
    const raw = localStorage.getItem(SAVED_PRINTER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.address === 'string' && typeof parsed.name === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function savePrinter(printer: PairedBluetoothPrinter): void {
  try {
    localStorage.setItem(
      SAVED_PRINTER_KEY,
      JSON.stringify({ name: printer.name, address: printer.address })
    );
  } catch {
    // ignore storage errors
  }
}

export function clearSavedPrinter(): void {
  try {
    localStorage.removeItem(SAVED_PRINTER_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function printRawEscPosBase64(macAddress: string, base64: string): Promise<void> {
  if (hasCapacitorPlugin()) {
    await ThermalPrinter.printEscPos({ macAddress, base64Data: base64 });
    return;
  }

  const bridge = typeof window !== 'undefined' ? window.AndroidThermalPrint : undefined;
  if (!bridge) {
    throw new Error('Printer Bluetooth hanya tersedia di aplikasi Android.');
  }

  ensureGlobalResultHandler();

  const callbackId = `tp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingCallbacks.delete(callbackId);
      reject(new Error('Waktu koneksi ke printer habis. Pastikan printer menyala.'));
    }, 15000);

    pendingCallbacks.set(callbackId, { resolve, reject, timer });
    bridge.printEscPos(macAddress, base64, callbackId);
  });
}

export function printThermalReceipt(macAddress: string, receipt: ReceiptData): Promise<void> {
  return printRawEscPosBase64(macAddress, buildEscPosReceiptBase64(receipt));
}

export function printTestThermalReceipt(macAddress: string): Promise<void> {
  const lines = [
    0x1b, 0x40,       // ESC @ init
    0x1b, 0x61, 0x01, // Center
    0x1b, 0x45, 0x01, // Bold ON
  ];
  const push = (str: string) => {
    for (let i = 0; i < str.length; i++) lines.push(str.charCodeAt(i) & 0x7f);
    lines.push(0x0a);
  };
  const storeName = getStoreProfile().name.toUpperCase().replace(/[^\x20-\x7e]/g, '').slice(0, 32) || 'TARI JAYA';
  push(storeName);
  lines.push(0x1b, 0x45, 0x00); // Bold OFF
  push('--------------------------------');
  push('TEST PRINTER 58MM BERHASIL!');
  push('Bluetooth siap cetak struk.');
  push('--------------------------------');
  lines.push(0x1b, 0x64, 0x04); // Feed 4 lines

  const binary = String.fromCharCode(...lines);
  return printRawEscPosBase64(macAddress, btoa(binary));
}
