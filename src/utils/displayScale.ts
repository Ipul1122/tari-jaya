const DISPLAY_SCALE_KEY = 'tari_display_scale_percent_v1';

export const MIN_DISPLAY_SCALE = 80;
export const MAX_DISPLAY_SCALE = 150;
export const DEFAULT_DISPLAY_SCALE = 100;
export const DISPLAY_SCALE_STEP = 10;

export interface DisplayScalePreset {
  label: string;
  description: string;
  percent: number;
}

export const DISPLAY_SCALE_PRESETS: DisplayScalePreset[] = [
  { label: 'Kecil', description: 'Muat lebih banyak data di layar', percent: 80 },
  { label: 'Normal', description: 'Ukuran standar bawaan', percent: 100 },
  { label: 'Besar', description: 'Lebih jelas & nyaman dibaca', percent: 125 },
  { label: 'Ekstra Besar', description: 'Sangat jelas untuk orang tua', percent: 150 },
];

export function clampDisplayScale(percent: number): number {
  if (!Number.isFinite(percent)) return DEFAULT_DISPLAY_SCALE;
  return Math.max(MIN_DISPLAY_SCALE, Math.min(MAX_DISPLAY_SCALE, Math.round(percent)));
}

export function getSavedDisplayScale(): number {
  try {
    const raw = localStorage.getItem(DISPLAY_SCALE_KEY);
    if (!raw) return DEFAULT_DISPLAY_SCALE;
    return clampDisplayScale(Number(raw));
  } catch {
    return DEFAULT_DISPLAY_SCALE;
  }
}

export function applyDisplayScale(percent: number): number {
  const clamped = clampDisplayScale(percent);
  if (typeof document !== 'undefined') {
    // Tailwind uses rem units for fonts, spacing, buttons, and icons
    document.documentElement.style.fontSize = `${(16 * clamped) / 100}px`;
  }
  try {
    localStorage.setItem(DISPLAY_SCALE_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
  return clamped;
}

export function initDisplayScale(): number {
  return applyDisplayScale(getSavedDisplayScale());
}
