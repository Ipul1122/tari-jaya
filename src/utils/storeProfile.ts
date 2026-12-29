export interface StoreProfile {
  name: string;
  subtitle: string;
  tagline: string;
  address: string;
  phone: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  receiptFooter: string;
}

const STORE_PROFILE_KEY = 'tari_store_profile_v1';
export const STORE_PROFILE_UPDATED_EVENT = 'tari-store-profile-updated';

export const DEFAULT_STORE_PROFILE: StoreProfile = {
  name: 'Tari Jaya',
  subtitle: 'Toko Material & Bahan Bangunan',
  tagline: 'Penyedia Material, Semen, Pasir & Besi',
  address: '',
  phone: '',
  bankName: '',
  bankAccountNumber: '',
  bankAccountHolder: '',
  receiptFooter: 'Barang yang sudah dibeli mohon dicek kembali.',
};

export function getStoreProfile(): StoreProfile {
  try {
    const raw = localStorage.getItem(STORE_PROFILE_KEY);
    if (!raw) return { ...DEFAULT_STORE_PROFILE };
    const parsed = JSON.parse(raw) as Partial<StoreProfile>;
    return {
      name: (parsed.name ?? DEFAULT_STORE_PROFILE.name).trim() || DEFAULT_STORE_PROFILE.name,
      subtitle: parsed.subtitle ?? DEFAULT_STORE_PROFILE.subtitle,
      tagline: parsed.tagline ?? DEFAULT_STORE_PROFILE.tagline,
      address: parsed.address ?? DEFAULT_STORE_PROFILE.address,
      phone: parsed.phone ?? DEFAULT_STORE_PROFILE.phone,
      bankName: parsed.bankName ?? DEFAULT_STORE_PROFILE.bankName,
      bankAccountNumber: parsed.bankAccountNumber ?? DEFAULT_STORE_PROFILE.bankAccountNumber,
      bankAccountHolder: parsed.bankAccountHolder ?? DEFAULT_STORE_PROFILE.bankAccountHolder,
      receiptFooter: parsed.receiptFooter ?? DEFAULT_STORE_PROFILE.receiptFooter,
    };
  } catch {
    return { ...DEFAULT_STORE_PROFILE };
  }
}

export function saveStoreProfile(profile: StoreProfile): StoreProfile {
  const sanitized: StoreProfile = {
    name: profile.name.trim() || DEFAULT_STORE_PROFILE.name,
    subtitle: profile.subtitle.trim(),
    tagline: profile.tagline.trim(),
    address: profile.address.trim(),
    phone: profile.phone.trim(),
    bankName: profile.bankName.trim(),
    bankAccountNumber: profile.bankAccountNumber.trim(),
    bankAccountHolder: profile.bankAccountHolder.trim(),
    receiptFooter: profile.receiptFooter.trim() || DEFAULT_STORE_PROFILE.receiptFooter,
  };
  try {
    localStorage.setItem(STORE_PROFILE_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STORE_PROFILE_UPDATED_EVENT, { detail: sanitized }));
  }
  return sanitized;
}

export function resetStoreProfile(): StoreProfile {
  try {
    localStorage.removeItem(STORE_PROFILE_KEY);
  } catch {
    // ignore storage errors
  }
  const defaults = { ...DEFAULT_STORE_PROFILE };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STORE_PROFILE_UPDATED_EVENT, { detail: defaults }));
  }
  return defaults;
}

export function hasStoreBankAccount(profile: StoreProfile): boolean {
  return Boolean(profile.bankName.trim() || profile.bankAccountNumber.trim());
}
