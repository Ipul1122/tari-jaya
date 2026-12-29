import React, { useState, useEffect } from 'react';
import {
  X,
  Minus,
  Plus,
  RotateCcw,
  Check,
  Type,
  Eye,
  Store,
  CreditCard,
  MapPin,
  Phone,
  Save,
} from 'lucide-react';
import {
  DEFAULT_DISPLAY_SCALE,
  DISPLAY_SCALE_PRESETS,
  DISPLAY_SCALE_STEP,
  MAX_DISPLAY_SCALE,
  MIN_DISPLAY_SCALE,
} from '../../utils/displayScale';
import {
  getStoreProfile,
  resetStoreProfile,
  saveStoreProfile,
  type StoreProfile,
} from '../../utils/storeProfile';
import { useToast } from '../common/Toast';

interface DisplaySettingsViewProps {
  isOpen: boolean;
  scalePercent: number;
  onChangeScale: (nextPercent: number) => void;
  onClose: () => void;
}

type SettingsTab = 'display' | 'store';

export const DisplaySettingsView: React.FC<DisplaySettingsViewProps> = ({
  isOpen,
  scalePercent,
  onChangeScale,
  onClose,
}) => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<SettingsTab>('display');
  const [profile, setProfile] = useState<StoreProfile>(() => getStoreProfile());

  useEffect(() => {
    if (isOpen) {
      setProfile(getStoreProfile());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFieldChange = (field: keyof StoreProfile, value: string) => {
    setProfile((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveProfile = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const saved = saveStoreProfile(profile);
    setProfile(saved);
    showToast('Profil toko & info rekening berhasil disimpan!', 'success');
  };

  const handleResetProfile = () => {
    const defaults = resetStoreProfile();
    setProfile(defaults);
    showToast('Profil toko dikembalikan ke pengaturan awal.', 'info');
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#FAF8F5] flex flex-col pt-safe pb-safe animate-fade-in text-slate-900"
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Aplikasi"
    >
      {/* Header */}
      <div className="bg-white border-b border-stone-200 shrink-0">
        <div className="flex items-center justify-between px-4 py-3.5">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
              {activeTab === 'display' ? <Type className="w-5 h-5" /> : <Store className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Pengaturan Aplikasi</h2>
              <p className="text-[11px] text-stone-500 font-medium">
                {activeTab === 'display'
                  ? 'Perbesar atau perkecil tulisan & tombol'
                  : 'Ubah nama toko, alamat & rekening di struk'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pengaturan"
            className="w-9 h-9 rounded-full flex items-center justify-center text-stone-500 hover:text-stone-800 hover:bg-stone-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Settings Menu Tabs */}
        <div className="px-4 pb-3">
          <div className="flex bg-stone-100 p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('display')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition min-h-[40px] ${
                activeTab === 'display'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-stone-500 hover:text-slate-700'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Ukuran Tampilan</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('store')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition min-h-[40px] ${
                activeTab === 'store'
                  ? 'bg-white text-orange-700 shadow-xs'
                  : 'text-stone-500 hover:text-slate-700'
              }`}
            >
              <Store className="w-3.5 h-3.5" />
              <span>Custom Nama Toko</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tab 1: Ukuran Tampilan */}
      {activeTab === 'display' && (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Fine Step Control */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Ukuran Saat Ini
                </span>
                <span className="text-sm font-black text-orange-700 bg-orange-50 border border-orange-200 px-2.5 py-0.5 rounded-lg font-mono">
                  {scalePercent}%
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onChangeScale(scalePercent - DISPLAY_SCALE_STEP)}
                  disabled={scalePercent <= MIN_DISPLAY_SCALE}
                  className="flex items-center justify-center space-x-2 py-3 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 disabled:opacity-40 text-slate-900 font-bold text-xs active:scale-95 transition min-h-[48px]"
                >
                  <Minus className="w-4 h-4 stroke-[3]" />
                  <span>Perkecil (A-)</span>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeScale(scalePercent + DISPLAY_SCALE_STEP)}
                  disabled={scalePercent >= MAX_DISPLAY_SCALE}
                  className="flex items-center justify-center space-x-2 py-3 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-bold text-xs active:scale-95 transition min-h-[48px]"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                  <span>Perbesar (A+)</span>
                </button>
              </div>
            </div>

            {/* Preset Options */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-2.5">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Pilihan Cepat
              </h3>

              <div className="space-y-2">
                {DISPLAY_SCALE_PRESETS.map((preset) => {
                  const isSelected = scalePercent === preset.percent;
                  return (
                    <button
                      key={preset.percent}
                      type="button"
                      onClick={() => onChangeScale(preset.percent)}
                      className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition active:scale-[0.99] min-h-[52px] ${
                        isSelected
                          ? 'bg-orange-50 border-orange-400 text-orange-950 shadow-2xs'
                          : 'bg-stone-50/70 hover:bg-stone-100 border-stone-200 text-slate-800'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold">
                          {preset.label}{' '}
                          <span className="font-mono text-stone-500">({preset.percent}%)</span>
                        </p>
                        <p className="text-[11px] text-stone-500 mt-0.5">{preset.description}</p>
                      </div>
                      {isSelected && <Check className="w-5 h-5 text-orange-600 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Preview */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-2.5">
              <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
                <Eye className="w-3.5 h-3.5 text-orange-600" />
                <span>Contoh Tampilan</span>
              </div>

              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Semen Tiga Roda 50kg</p>
                    <p className="text-xs text-stone-500">Stok: 24 sak</p>
                  </div>
                  <span className="text-sm font-black text-emerald-700 font-mono">Rp 65.000</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="py-2 px-3 rounded-xl bg-red-600 text-white font-bold text-xs text-center">
                    + Barang
                  </div>
                  <div className="py-2 px-3 rounded-xl bg-emerald-600 text-white font-bold text-xs text-center">
                    - Kasir
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 bg-white border-t border-stone-200 grid grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onChangeScale(DEFAULT_DISPLAY_SCALE)}
              className="flex items-center justify-center space-x-1.5 py-3 px-3 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 font-bold text-xs active:scale-95 transition min-h-[46px]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Normal</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex items-center justify-center space-x-1.5 py-3 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shadow-sm active:scale-95 transition min-h-[46px]"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>Selesai</span>
            </button>
          </div>
        </>
      )}

      {/* Tab 2: Custom Nama Toko & Rekening */}
      {activeTab === 'store' && (
        <form onSubmit={handleSaveProfile} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Identitas Toko */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-3">
              <div className="flex items-center space-x-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
                <Store className="w-4 h-4 text-orange-600" />
                <span>Identitas Toko (Tampil di Header &amp; Struk)</span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Toko *
                </label>
                <input
                  type="text"
                  required
                  value={profile.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  placeholder="Contoh: Tari Jaya"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 font-semibold focus:outline-none focus:border-orange-500 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Jenis Usaha / Subjudul
                </label>
                <input
                  type="text"
                  value={profile.subtitle}
                  onChange={(e) => handleFieldChange('subtitle', e.target.value)}
                  placeholder="Contoh: Toko Material & Bahan Bangunan"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 focus:outline-none focus:border-orange-500 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Keterangan / Slogan (Opsional)
                </label>
                <input
                  type="text"
                  value={profile.tagline}
                  onChange={(e) => handleFieldChange('tagline', e.target.value)}
                  placeholder="Contoh: Penyedia Material, Semen, Pasir & Besi"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 focus:outline-none focus:border-orange-500 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-stone-400" />
                  <span>Alamat Toko</span>
                </label>
                <textarea
                  rows={2}
                  value={profile.address}
                  onChange={(e) => handleFieldChange('address', e.target.value)}
                  placeholder="Contoh: Jl. Raya Utama No. 12, Kec. ..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-stone-400" />
                  <span>No. HP / WhatsApp Toko</span>
                </label>
                <input
                  type="tel"
                  value={profile.phone}
                  onChange={(e) => handleFieldChange('phone', e.target.value)}
                  placeholder="Contoh: 0812-3456-7890"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 font-mono focus:outline-none focus:border-orange-500 min-h-[44px]"
                />
              </div>
            </div>

            {/* Nomor Rekening Toko (Tampil di Bagian Bawah Struk) */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-3">
              <div className="flex items-center space-x-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>Rekening Toko (Muncul di Bawah Struk)</span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Bank / E-Wallet
                </label>
                <input
                  type="text"
                  value={profile.bankName}
                  onChange={(e) => handleFieldChange('bankName', e.target.value)}
                  placeholder="Contoh: BRI / BCA / Mandiri / DANA"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 focus:outline-none focus:border-emerald-500 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nomor Rekening
                </label>
                <input
                  type="text"
                  value={profile.bankAccountNumber}
                  onChange={(e) => handleFieldChange('bankAccountNumber', e.target.value)}
                  placeholder="Contoh: 1234-5678-9012"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 font-mono focus:outline-none focus:border-emerald-500 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Atas Nama (a.n.)
                </label>
                <input
                  type="text"
                  value={profile.bankAccountHolder}
                  onChange={(e) => handleFieldChange('bankAccountHolder', e.target.value)}
                  placeholder="Contoh: Tari Jaya"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 focus:outline-none focus:border-emerald-500 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Catatan Kaki Struk
                </label>
                <input
                  type="text"
                  value={profile.receiptFooter}
                  onChange={(e) => handleFieldChange('receiptFooter', e.target.value)}
                  placeholder="Barang yang sudah dibeli mohon dicek kembali."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-300 text-xs text-slate-900 focus:outline-none focus:border-orange-500 min-h-[44px]"
                />
              </div>
            </div>
          </div>

          <div className="p-4 bg-white border-t border-stone-200 grid grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleResetProfile}
              className="flex items-center justify-center space-x-1.5 py-3 px-3 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 font-bold text-xs active:scale-95 transition min-h-[46px]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Default</span>
            </button>

            <button
              type="submit"
              className="flex items-center justify-center space-x-1.5 py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm active:scale-95 transition min-h-[46px]"
            >
              <Save className="w-4 h-4" />
              <span>Simpan Profil</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
