import React, { useState, useEffect, useMemo, useCallback } from 'react';
import type { ReceiptData } from '../../types/receipt';
import {
  enableBluetooth,
  getPairedPrinters,
  getSavedPrinter,
  getThermalPrinterStatus,
  isThermalBridgeAvailable,
  openBluetoothSettings,
  printTestThermalReceipt,
  printThermalReceipt,
  requestBluetoothPermission,
  savePrinter,
  scanBluetoothPrinters,
  type PairedBluetoothPrinter,
} from '../../utils/thermalPrinter';
import { formatCurrency } from '../../utils/formatters';
import { useToast } from '../common/Toast';
import {
  X,
  Bluetooth,
  BluetoothOff,
  Search,
  RefreshCw,
  Printer,
  Check,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Settings,
} from 'lucide-react';

interface BluetoothPrintViewProps {
  isOpen: boolean;
  onClose: () => void;
  receipt: ReceiptData;
}

export const BluetoothPrintView: React.FC<BluetoothPrintViewProps> = ({
  isOpen,
  onClose,
  receipt,
}) => {
  const { showToast } = useToast();
  const hasThermalBridge = isThermalBridgeAvailable();

  const [btSupported, setBtSupported] = useState(true);
  const [btEnabled, setBtEnabled] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [printers, setPrinters] = useState<PairedBluetoothPrinter[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<PairedBluetoothPrinter | null>(() =>
    getSavedPrinter()
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadStatusAndPaired = useCallback(async () => {
    if (!hasThermalBridge) return;
    setErrorMsg(null);
    const status = await getThermalPrinterStatus();
    setBtSupported(status.supported);
    setBtEnabled(status.enabled);
    setHasPermission(status.hasPermission);

    if (status.supported && status.enabled && status.hasPermission) {
      const paired = await getPairedPrinters();
      setPrinters(paired);
      // Auto-select RPP02N if no printer saved yet
      setSelectedPrinter((prev) => {
        if (prev) return prev;
        const rpp = paired.find((p) => p.name.toLowerCase().includes('rpp'));
        if (rpp) {
          savePrinter(rpp);
          return rpp;
        }
        return null;
      });
    } else {
      setPrinters([]);
    }
  }, [hasThermalBridge]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setSearchQuery('');
    loadStatusAndPaired();
  }, [isOpen, loadStatusAndPaired]);

  const handleRequestPermission = async () => {
    setErrorMsg(null);
    const granted = await requestBluetoothPermission();
    setHasPermission(granted);
    if (granted) {
      await loadStatusAndPaired();
    } else {
      setErrorMsg('Izin Bluetooth ditolak. Berikan izin Perangkat Terdekat / Bluetooth agar aplikasi bisa mencari printer RPP02N.');
    }
  };

  const handleEnableBluetooth = async () => {
    setErrorMsg(null);
    const enabledNow = await enableBluetooth();
    if (enabledNow) {
      await loadStatusAndPaired();
    } else {
      showToast('Aktifkan Bluetooth lalu tekan "Cari Printer (RPP02N)"', 'info');
    }
  };

  const handleScanPrinters = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!hasThermalBridge) {
      setErrorMsg('Fitur cetak Bluetooth langsung hanya tersedia di aplikasi Android (APK).');
      return;
    }

    let status = await getThermalPrinterStatus();
    setBtSupported(status.supported);
    setBtEnabled(status.enabled);
    setHasPermission(status.hasPermission);

    if (!status.supported) {
      setErrorMsg('Perangkat ini tidak mendukung Bluetooth.');
      return;
    }

    if (!status.hasPermission) {
      const granted = await requestBluetoothPermission();
      status = await getThermalPrinterStatus();
      setHasPermission(granted || status.hasPermission);
      if (!granted && !status.hasPermission) {
        setErrorMsg('Izin Bluetooth diperlukan untuk mencari printer RPP02N.');
        return;
      }
    }

    if (!status.enabled) {
      setErrorMsg('Bluetooth HP belum aktif. Tekan tombol "Aktifkan Bluetooth" di atas terlebih dahulu.');
      return;
    }

    setIsScanning(true);
    try {
      const result = await scanBluetoothPrinters();
      const found = result.printers;
      setPrinters(found);
      if (result.scanError) {
        setErrorMsg(`Info scan: ${result.scanError}`);
      } else if (found.length === 0) {
        setErrorMsg(
          'Belum ada perangkat Bluetooth ditemukan. Pastikan: (1) Printer menyala, (2) Bluetooth & Lokasi/GPS HP aktif, atau pasangkan dulu via Pengaturan Bluetooth (PIN: 0000 / 1234).'
        );
      } else {
        const rpp = found.find((p) => p.name.toLowerCase().includes('rpp'));
        if (rpp && !selectedPrinter) {
          savePrinter(rpp);
          setSelectedPrinter(rpp);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencari printer Bluetooth.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleSelectPrinter = (printer: PairedBluetoothPrinter) => {
    savePrinter(printer);
    setSelectedPrinter(printer);
    setErrorMsg(null);
    setSuccessMsg(null);
    showToast(`Printer dipilih: ${printer.name}`, 'success');
  };

  const handlePrintNow = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!hasThermalBridge) {
      setErrorMsg('Cetak Bluetooth langsung hanya berjalan di aplikasi Android (APK).');
      return;
    }

    const status = await getThermalPrinterStatus();
    setBtEnabled(status.enabled);
    setHasPermission(status.hasPermission);

    if (!status.hasPermission) {
      await handleRequestPermission();
      return;
    }
    if (!status.enabled) {
      setErrorMsg('Bluetooth HP belum aktif. Silakan aktifkan Bluetooth terlebih dahulu.');
      return;
    }
    if (!selectedPrinter) {
      setErrorMsg('Pilih nama printer Bluetooth terlebih dahulu (misal RPP02N).');
      return;
    }

    setIsPrinting(true);
    try {
      await printThermalReceipt(selectedPrinter.address, receipt);
      const msg = `Struk #${receipt.receiptNumber} berhasil dicetak ke ${selectedPrinter.name}!`;
      setSuccessMsg(msg);
      showToast(msg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mencetak struk ke printer Bluetooth.';
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleTestPrint = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!selectedPrinter) {
      setErrorMsg('Pilih printer Bluetooth terlebih dahulu (misal RPP02N).');
      return;
    }
    setIsPrinting(true);
    try {
      await printTestThermalReceipt(selectedPrinter.address);
      const msg = `Test cetak berhasil keluar di ${selectedPrinter.name}!`;
      setSuccessMsg(msg);
      showToast(msg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test cetak gagal.';
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsPrinting(false);
    }
  };

  const filteredPrinters = useMemo(() => {
    if (!searchQuery.trim()) return printers;
    const q = searchQuery.trim().toLowerCase();
    return printers.filter(
      (p) => p.name.toLowerCase().includes(q) || p.address.toLowerCase().includes(q)
    );
  }, [printers, searchQuery]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[110] bg-[#FAF8F5] flex flex-col pt-safe pb-safe animate-fade-in text-slate-900"
      role="dialog"
      aria-modal="true"
      aria-label="Cetak Struk Bluetooth 58mm"
    >
      {/* Header */}
      <div className="px-4 py-3.5 bg-white border-b border-stone-200 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
            <Bluetooth className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 break-words">
              Cetak Struk Thermal 58mm
            </h2>
            <p className="text-[11px] text-stone-500 font-medium break-words">
              #{receipt.receiptNumber} • {formatCurrency(receipt.totalAmount)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={isPrinting}
          aria-label="Tutup"
          className="w-9 h-9 rounded-full flex items-center justify-center text-stone-500 hover:text-stone-800 hover:bg-stone-100 transition shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {!hasThermalBridge && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-1.5">
            <p className="font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Buka dari Aplikasi Android (APK)</span>
            </p>
            <p className="text-[11px] leading-relaxed">
              Pencarian dan cetak langsung ke printer Bluetooth <b>RPP02N</b> hanya aktif saat aplikasi dijalankan dari <b>APK Android Tari Jaya</b> (bukan browser).
            </p>
          </div>
        )}

        {/* Step 1: Status & Aktivasi Bluetooth */}
        {hasThermalBridge && (
          <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {btEnabled ? (
                  <Bluetooth className="w-4 h-4 text-blue-600 shrink-0" />
                ) : (
                  <BluetoothOff className="w-4 h-4 text-red-600 shrink-0" />
                )}
                <span className="text-xs font-bold text-slate-900">1. Status Bluetooth HP</span>
              </div>
              <span
                className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                  btEnabled
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-red-100 text-red-700'
                }`}
              >
                {!btSupported ? 'Tidak Didukung' : btEnabled ? 'AKTIF' : 'NONAKTIF'}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {!hasPermission && (
                <button
                  type="button"
                  onClick={handleRequestPermission}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs min-h-[44px] active:scale-[0.99] transition"
                >
                  Izinkan Akses Bluetooth
                </button>
              )}
              {!btEnabled && (
                <button
                  type="button"
                  onClick={handleEnableBluetooth}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs min-h-[44px] active:scale-[0.99] transition"
                >
                  Aktifkan Bluetooth
                </button>
              )}
              <button
                type="button"
                onClick={() => openBluetoothSettings()}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs min-h-[44px] active:scale-[0.99] transition"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Pengaturan Bluetooth</span>
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Cari & Pilih Printer Bluetooth (RPP02N) */}
        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900">
              2. Cari &amp; Pilih Printer Bluetooth
            </span>
          </div>

          <button
            type="button"
            onClick={handleScanPrinters}
            disabled={isScanning || isPrinting || !hasThermalBridge}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs shadow-sm active:scale-[0.99] transition min-h-[46px]"
          >
            {isScanning ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>{isScanning ? 'Mencari Perangkat Bluetooth...' : 'Cari Printer Bluetooth Sekitar'}</span>
          </button>

          {/* Search Filter Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ketik nama printer (contoh: RPP02N)..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 focus:outline-none focus:border-blue-500 min-h-[42px]"
            />
          </div>

          {/* Printer List */}
          {filteredPrinters.length > 0 ? (
            <div className="space-y-2">
              {filteredPrinters.map((device) => {
                const isSelected = selectedPrinter?.address === device.address;
                return (
                  <button
                    key={device.address}
                    type="button"
                    onClick={() => handleSelectPrinter(device)}
                    className={`w-full flex items-center justify-between gap-2 p-3 rounded-xl border text-left transition active:scale-[0.99] min-h-[54px] ${
                      isSelected
                        ? 'bg-blue-50 border-blue-400 text-blue-950 shadow-2xs'
                        : 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-slate-900'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="text-xs font-extrabold break-words">{device.name}</span>
                        {device.isPrinterLike && (
                          <span className="text-[9px] font-extrabold uppercase bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                            Printer
                          </span>
                        )}
                        {device.deviceType && (
                          <span className="text-[9px] font-bold uppercase bg-stone-200 text-stone-700 px-1.5 py-0.5 rounded">
                            {device.deviceType}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] font-mono text-stone-500 mt-0.5">{device.address}</p>
                    </div>
                    {isSelected && <Check className="w-5 h-5 text-blue-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-stone-500 bg-stone-50 border border-stone-200 rounded-xl p-3 leading-relaxed">
              {isScanning
                ? 'Sedang memindai perangkat Bluetooth di sekitar. Pastikan mesin printer RPP02N menyala...'
                : 'Belum ada perangkat tampil. Pastikan Bluetooth HP aktif, nyalakan printer RPP02N, lalu tekan "Cari Printer Bluetooth (RPP02N)".'}
            </p>
          )}
        </div>

        {/* Status Feedback Banners */}
        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span className="break-words flex-1">{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="break-words flex-1 font-bold">{successMsg}</span>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="p-4 bg-white border-t border-stone-200 space-y-2 shrink-0">
        {selectedPrinter && (
          <p className="text-[11px] text-stone-600 text-center">
            Printer terpilih: <b className="text-slate-900">{selectedPrinter.name}</b> ({selectedPrinter.address})
          </p>
        )}

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleTestPrint}
            disabled={isPrinting || !selectedPrinter || !hasThermalBridge}
            className="py-3 px-2 rounded-xl border border-stone-300 bg-stone-50 hover:bg-stone-100 disabled:opacity-40 text-slate-800 font-bold text-xs active:scale-95 transition min-h-[48px]"
          >
            Test Cetak
          </button>

          <button
            type="button"
            onClick={handlePrintNow}
            disabled={isPrinting || !selectedPrinter || !hasThermalBridge}
            className="col-span-2 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-bold text-xs shadow-sm active:scale-[0.99] transition min-h-[48px]"
          >
            {isPrinting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            <span>{isPrinting ? 'Sedang Mencetak...' : 'Cetak Struk Sekarang'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
