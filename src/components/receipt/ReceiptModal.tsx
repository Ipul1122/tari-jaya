import React, { useState, useEffect, useMemo } from 'react';
import type { ReceiptData } from '../../types/receipt';
import { ReceiptContent } from './ReceiptContent';
import { formatReceiptWhatsAppText } from '../../utils/receiptGenerator';
import { printReceipt } from '../../utils/printReceipt';
import {
  clearSavedPrinter,
  getPairedPrinters,
  getSavedPrinter,
  getThermalPrinterStatus,
  isThermalBridgeAvailable,
  openBluetoothSettings,
  printTestThermalReceipt,
  printThermalReceipt,
  requestBluetoothPermission,
  savePrinter,
  type PairedBluetoothPrinter,
} from '../../utils/thermalPrinter';
import { getKnownCustomers } from '../../db/debtOperations';
import { useToast } from '../common/Toast';
import {
  X,
  Printer,
  MessageCircle,
  Copy,
  Check,
  Receipt,
  Phone,
  AlertCircle,
  Bluetooth,
  RefreshCw,
  Settings,
  Loader2,
} from 'lucide-react';

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  receipt: ReceiptData | null;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  isOpen,
  onClose,
  receipt,
}) => {
  const { showToast } = useToast();
  const [copied, setCopied] = useState<boolean>(false);
  const [phone, setPhone] = useState<string>('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [showPrinterPicker, setShowPrinterPicker] = useState<boolean>(false);
  const [savedPrinter, setSavedPrinter] = useState<PairedBluetoothPrinter | null>(() =>
    getSavedPrinter()
  );
  const [pairedPrinters, setPairedPrinters] = useState<PairedBluetoothPrinter[]>([]);
  const [btStatusMessage, setBtStatusMessage] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const hasThermalBridge = isThermalBridgeAvailable();

  useEffect(() => {
    if (!isOpen || !receipt) return;
    setPhoneError(null);
    if (receipt.customerPhone) {
      setPhone(receipt.customerPhone);
    } else if (receipt.customerName && receipt.customerName !== 'Pelanggan Umum') {
      getKnownCustomers()
        .then((list) => {
          const match = list.find(
            (c) => c.name.toLowerCase() === receipt.customerName.toLowerCase()
          );
          if (match?.phone) {
            setPhone(match.phone);
          } else {
            setPhone('');
          }
        })
        .catch(() => setPhone(''));
    } else {
      setPhone('');
    }
  }, [isOpen, receipt]);

  const currentReceipt = useMemo<ReceiptData | null>(() => {
    if (!receipt) return null;
    return {
      ...receipt,
      customerPhone: phone.trim() || receipt.customerPhone,
    };
  }, [receipt, phone]);

  if (!isOpen || !receipt || !currentReceipt) return null;

  const refreshPairedPrinters = async () => {
    if (!hasThermalBridge) return;
    setBtStatusMessage(null);
    let status = getThermalPrinterStatus();
    if (!status.supported) {
      setBtStatusMessage('Perangkat ini tidak mendukung Bluetooth.');
      setPairedPrinters([]);
      return;
    }
    if (!status.hasPermission) {
      const granted = await requestBluetoothPermission();
      status = getThermalPrinterStatus();
      if (!granted && !status.hasPermission) {
        setBtStatusMessage('Izin Bluetooth diperlukan untuk melihat printer.');
        setPairedPrinters([]);
        return;
      }
    }
    if (!status.enabled) {
      setBtStatusMessage('Bluetooth HP belum aktif. Aktifkan Bluetooth lalu Muat Ulang.');
      setPairedPrinters([]);
      return;
    }
    const list = getPairedPrinters();
    setPairedPrinters(list);
    if (list.length === 0) {
      setBtStatusMessage(
        'Belum ada printer yang dipasangkan. Buka Pengaturan Bluetooth HP dan hubungkan ke printer (misal RPP02N, PIN: 0000 / 1234).'
      );
    }
  };

  const handleOpenPrinterPicker = async () => {
    const next = !showPrinterPicker;
    setShowPrinterPicker(next);
    if (next) {
      await refreshPairedPrinters();
    }
  };

  const handleSelectPrinter = (printer: PairedBluetoothPrinter) => {
    savePrinter(printer);
    setSavedPrinter(printer);
    setPrintError(null);
    setShowPrinterPicker(false);
    showToast(`Printer dipilih: ${printer.name}`, 'success');
  };

  const handleTestPrint = async () => {
    if (!savedPrinter) return;
    setPrintError(null);
    setIsPrinting(true);
    try {
      await printTestThermalReceipt(savedPrinter.address);
      showToast(`Test cetak berhasil ke ${savedPrinter.name}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test cetak gagal';
      setPrintError(msg);
      showToast(msg, 'error');
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrint = async () => {
    setPrintError(null);
    if (!hasThermalBridge) {
      printReceipt(currentReceipt);
      return;
    }

    if (!savedPrinter) {
      setShowPrinterPicker(true);
      await refreshPairedPrinters();
      showToast('Pilih printer Bluetooth terlebih dahulu', 'info');
      return;
    }

    const status = getThermalPrinterStatus();
    if (!status.hasPermission) {
      const granted = await requestBluetoothPermission();
      if (!granted) {
        const msg = 'Izin Bluetooth diperlukan untuk mencetak struk';
        setPrintError(msg);
        showToast(msg, 'error');
        return;
      }
    }
    if (!getThermalPrinterStatus().enabled) {
      const msg = 'Aktifkan Bluetooth HP terlebih dahulu';
      setPrintError(msg);
      showToast(msg, 'error');
      setShowPrinterPicker(true);
      await refreshPairedPrinters();
      return;
    }

    setIsPrinting(true);
    try {
      await printThermalReceipt(savedPrinter.address, currentReceipt);
      showToast(`Struk berhasil dicetak ke ${savedPrinter.name}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mencetak struk Bluetooth';
      setPrintError(msg);
      showToast(msg, 'error');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleSystemPrint = () => {
    printReceipt(currentReceipt);
  };

  const handleCopyText = async () => {
    try {
      const text = formatReceiptWhatsAppText(currentReceipt);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast('Teks struk berhasil disalin ke clipboard', 'success');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast('Gagal menyalin teks struk', 'error');
    }
  };

  const handleShareWhatsApp = () => {
    const cleanDigits = phone.replace(/\D/g, '');
    if (!cleanDigits) {
      setPhoneError('Nomor WhatsApp wajib diisi sebelum mengirim');
      showToast('Harap masukkan nomor WhatsApp pelanggan terlebih dahulu!', 'error');
      return;
    }
    if (cleanDigits.length < 8) {
      setPhoneError('Nomor WhatsApp minimal 8 digit angka');
      showToast('Nomor WhatsApp tidak valid (minimal 8 digit)', 'error');
      return;
    }

    setPhoneError(null);
    const formattedPhone = cleanDigits.startsWith('0')
      ? `62${cleanDigits.slice(1)}`
      : cleanDigits.startsWith('62')
      ? cleanDigits
      : `62${cleanDigits}`;

    const text = formatReceiptWhatsAppText(currentReceipt);
    const encoded = encodeURIComponent(text);
    const url = `https://wa.me/${formattedPhone}?text=${encoded}`;
    showToast(`Mengarahkan ke WhatsApp (${formattedPhone})...`, 'info');
    window.open(url, '_blank');
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#FAF8F5] flex flex-col pt-safe pb-safe animate-fade-in print:p-0 print:bg-white print:static">
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-receipt, #printable-receipt * {
            visibility: visible !important;
          }
          #printable-receipt {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 360px !important;
            box-shadow: none !important;
            border: 1px dashed #333 !important;
            margin: 0 auto !important;
            padding: 10px !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div 
        className="w-full h-full bg-[#FAF8F5] flex flex-col overflow-hidden print:shadow-none print:border-none print:max-h-none print:w-full print:bg-white print:overflow-visible"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header */}
        <div className="px-4 py-3.5 bg-white border-b border-stone-200 flex items-center justify-between shrink-0 no-print sticky top-0 z-10">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center">
              <Receipt className="w-4 h-4 stroke-[2.5]" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Struk Transaksi</h3>
              <p className="text-[11px] text-stone-500">Tari Jaya • Bahan Bangunan</p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Tutup"
            className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Receipt Preview */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 bg-stone-100/70 flex justify-center print:bg-white print:p-0 print:overflow-visible">
          <ReceiptContent receipt={currentReceipt} />
        </div>

        {/* WhatsApp Phone Section */}
        <div className="p-3 bg-emerald-50/70 border-t border-emerald-200/80 space-y-1.5 no-print shrink-0">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-emerald-950 flex items-center space-x-1.5">
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
              <span>Tujuan WhatsApp Pelanggan</span>
            </label>
            {phone.trim().replace(/\D/g, '').length >= 8 ? (
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-200/70 px-2 py-0.5 rounded-full">
                Nomor Terisi
              </span>
            ) : (
              <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                Wajib Diisi
              </span>
            )}
          </div>

          <div className="relative">
            <Phone className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setPhoneError(null);
              }}
              placeholder="Contoh: 08123456789..."
              className={`w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-white border text-slate-900 font-mono focus:outline-none focus:ring-2 min-h-[38px] ${
                phoneError ? 'border-red-400 focus:ring-red-400/30' : 'border-stone-300 focus:border-emerald-500 focus:ring-emerald-500/20'
              }`}
            />
          </div>

          {phoneError ? (
            <p className="text-[11px] text-red-600 font-medium flex items-center gap-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{phoneError}</span>
            </p>
          ) : !phone.trim() ? (
            <p className="text-[11px] text-amber-800 font-medium">
              * Masukkan nomor WhatsApp pelanggan untuk mengirimkan struk.
            </p>
          ) : (
            <p className="text-[11px] text-emerald-800">
              Kirim ke: <b className="font-mono">{phone}</b> ({receipt.customerName})
            </p>
          )}
        </div>

        {/* Thermal Bluetooth Printer Bar (Android APK only) */}
        {hasThermalBridge && (
          <div className="px-3 py-2 bg-slate-50 border-t border-stone-200 no-print shrink-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Bluetooth className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="text-[11px] font-bold text-slate-700 break-words">
                  {savedPrinter ? `Printer: ${savedPrinter.name}` : 'Printer 58mm belum dipilih'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {savedPrinter && (
                  <button
                    type="button"
                    onClick={handleTestPrint}
                    disabled={isPrinting}
                    className="text-[11px] font-bold text-emerald-700 bg-emerald-100 hover:bg-emerald-200 disabled:opacity-50 px-2 py-1 rounded-lg transition"
                  >
                    Test
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenPrinterPicker}
                  className="text-[11px] font-bold text-blue-700 bg-blue-100 hover:bg-blue-200 px-2.5 py-1 rounded-lg transition"
                >
                  {showPrinterPicker ? 'Tutup' : savedPrinter ? 'Ganti' : 'Pilih Printer'}
                </button>
              </div>
            </div>

            {printError && (
              <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-700 flex items-start gap-1.5 leading-snug">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                <span className="break-words flex-1">{printError}</span>
              </div>
            )}

            {showPrinterPicker && (
              <div className="bg-white border border-stone-200 rounded-xl p-2.5 space-y-2 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-800">
                    Perangkat Bluetooth Tersambung
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openBluetoothSettings()}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-stone-700 bg-stone-100 hover:bg-stone-200 px-2 py-1 rounded-lg transition"
                    >
                      <Settings className="w-3 h-3" />
                      <span>Pengaturan BT</span>
                    </button>
                    <button
                      type="button"
                      onClick={refreshPairedPrinters}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 px-2 py-1 rounded-lg transition"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Muat Ulang</span>
                    </button>
                  </div>
                </div>

                {btStatusMessage && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 leading-snug">
                    {btStatusMessage}
                  </p>
                )}

                {pairedPrinters.length > 0 && (
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {pairedPrinters.map((device) => {
                      const isSelected = savedPrinter?.address === device.address;
                      return (
                        <button
                          key={device.address}
                          type="button"
                          onClick={() => handleSelectPrinter(device)}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left border transition ${
                            isSelected
                              ? 'bg-blue-50 border-blue-300 text-blue-900'
                              : 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold break-words flex items-center flex-wrap gap-1.5">
                              <span>{device.name}</span>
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
                            </p>
                            <p className="text-[10px] font-mono text-stone-500">{device.address}</p>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="pt-1 border-t border-stone-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleSystemPrint}
                    className="text-[10px] font-semibold text-stone-500 hover:text-slate-800 underline"
                  >
                    Cetak via Sistem / Simpan PDF
                  </button>
                  {savedPrinter && (
                    <button
                      type="button"
                      onClick={() => {
                        clearSavedPrinter();
                        setSavedPrinter(null);
                      }}
                      className="text-[10px] font-semibold text-red-600 hover:text-red-700"
                    >
                      Hapus Pilihan
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Modal Footer Actions */}
        <div className="p-3 bg-white border-t border-stone-200 space-y-2 shrink-0 no-print">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={isPrinting}
              className="flex items-center justify-center space-x-1.5 py-2.5 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-xs shadow-sm active:scale-95 transition min-h-[42px]"
            >
              {isPrinting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>{isPrinting ? 'Mencetak...' : 'Cetak Struk'}</span>
            </button>

            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="flex items-center justify-center space-x-1.5 py-2.5 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm active:scale-95 transition min-h-[42px]"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={handleCopyText}
              className="flex items-center justify-center space-x-1.5 py-2.5 px-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs active:scale-95 transition min-h-[42px]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Tersalin' : 'Salin'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-50 font-bold text-xs active:scale-[0.99] transition text-center"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
