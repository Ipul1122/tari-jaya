import type { DebtRecord } from '../db/schema';

export interface CustomerDebtGroup {
  groupKey: string;
  personName: string;
  phone?: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  percentPaid: number;
  activeCount: number;
  paidCount: number;
  totalCount: number;
  isFullyPaid: boolean;
  hasOverdue: boolean;
  latestTimestamp: string;
  debts: DebtRecord[];
}

function normalizePhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return '0' + digits.slice(2);
  return digits;
}

/**
 * Kelompokkan catatan piutang/kasbon per pelanggan meski tanggal belanjanya berbeda.
 * Kunci cerdas: jika ada 2 pelanggan bernama sama tetapi No. HP berbeda,
 * sistem otomatis memisahkan mereka agar tidak salah gabung.
 */
export function groupDebtsByCustomer(debts: DebtRecord[]): CustomerDebtGroup[] {
  // Deteksi nama yang memiliki > 1 nomor HP berbeda
  const phonesByName = new Map<string, Set<string>>();
  for (const d of debts) {
    const nameKey = d.person_name.trim().toLowerCase();
    const phoneKey = normalizePhone(d.phone);
    if (!phoneKey) continue;
    const set = phonesByName.get(nameKey) || new Set<string>();
    set.add(phoneKey);
    phonesByName.set(nameKey, set);
  }

  const groupMap = new Map<string, DebtRecord[]>();
  for (const d of debts) {
    const nameKey = d.person_name.trim().toLowerCase();
    const phoneKey = normalizePhone(d.phone);
    const distinctPhones = phonesByName.get(nameKey);

    // Pisahkan berdasarkan No. HP hanya jika nama tersebut punya >1 nomor HP berbeda
    const groupKey =
      distinctPhones && distinctPhones.size > 1
        ? `${nameKey}|${phoneKey}`
        : nameKey;

    const list = groupMap.get(groupKey) || [];
    list.push(d);
    groupMap.set(groupKey, list);
  }

  const today = new Date().toISOString().slice(0, 10);
  const groups: CustomerDebtGroup[] = [];

  for (const [groupKey, list] of groupMap.entries()) {
    list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    let totalAmount = 0;
    let paidAmount = 0;
    let activeCount = 0;
    let paidCount = 0;
    let hasOverdue = false;
    let phone: string | undefined;

    for (const d of list) {
      totalAmount += d.total_amount;
      paidAmount += d.paid_amount;
      if (!phone && d.phone?.trim()) phone = d.phone.trim();

      const rem = Math.max(0, d.total_amount - d.paid_amount);
      if (d.status === 'PAID' || rem <= 0) {
        paidCount++;
      } else {
        activeCount++;
        if (d.due_date && d.due_date < today) {
          hasOverdue = true;
        }
      }
    }

    const remainingAmount = Math.max(0, totalAmount - paidAmount);
    const percentPaid =
      totalAmount > 0 ? Math.min(100, Math.round((paidAmount / totalAmount) * 100)) : 100;

    groups.push({
      groupKey,
      personName: list[0].person_name.trim(),
      phone,
      totalAmount,
      paidAmount,
      remainingAmount,
      percentPaid,
      activeCount,
      paidCount,
      totalCount: list.length,
      isFullyPaid: activeCount === 0,
      hasOverdue,
      latestTimestamp: list[0].updated_at || list[0].created_at,
      debts: list,
    });
  }

  // Urutkan: belum lunas (lewat tempo paling atas) -> terbaru, lalu yang sudah lunas
  groups.sort((a, b) => {
    if (a.isFullyPaid !== b.isFullyPaid) return a.isFullyPaid ? 1 : -1;
    if (a.hasOverdue !== b.hasOverdue) return a.hasOverdue ? -1 : 1;
    return new Date(b.latestTimestamp).getTime() - new Date(a.latestTimestamp).getTime();
  });

  return groups;
}
