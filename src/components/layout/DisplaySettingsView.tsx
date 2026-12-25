import React from 'react';
import { X, Minus, Plus, RotateCcw, Check, Type, Eye } from 'lucide-react';
import {
  DEFAULT_DISPLAY_SCALE,
  DISPLAY_SCALE_PRESETS,
  DISPLAY_SCALE_STEP,
  MAX_DISPLAY_SCALE,
  MIN_DISPLAY_SCALE,
} from '../../utils/displayScale';

interface DisplaySettingsViewProps {
  isOpen: boolean;
  scalePercent: number;
  onChangeScale: (nextPercent: number) => void;
  onClose: () => void;
}

export const DisplaySettingsView: React.FC<DisplaySettingsViewProps> = ({
  isOpen,
  scalePercent,
  onChangeScale,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#FAF8F5] flex flex-col pt-safe pb-safe animate-fade-in text-slate-900"
      role="dialog"
      aria-modal="true"
      aria-label="Pengaturan Ukuran Tampilan"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 bg-white border-b border-stone-200 shrink-0">
        <div className="flex items-center space-x-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center shrink-0">
            <Type className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Pengaturan Ukuran Tampilan</h2>
            <p className="text-[11px] text-stone-500 font-medium">
              Perbesar atau perkecil tulisan &amp; tombol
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

      {/* Content */}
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

      {/* Footer Actions */}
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
    </div>
  );
};
