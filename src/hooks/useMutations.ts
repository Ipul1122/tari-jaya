import { useState, useEffect, useCallback } from 'react';
import { db } from '../db/schema';
import type { StockMutation, Product, DebtRecord } from '../db/schema';

export interface MutationWithProduct extends StockMutation {
  product_name: string;
  is_unpaid_kasbon?: boolean;
  debt_id?: number;
  debt_paid_amount?: number;
  debt_remaining_amount?: number;
  debt_due_date?: string;
}

function resolveLinkedDebtForMutation(
  m: StockMutation,
  debtByBatchId: Map<string, DebtRecord>,
  debtsByPerson: Map<string, DebtRecord[]>
): DebtRecord | null {
  if (m.type !== 'OUT') return null;
  if (m.batch_id && debtByBatchId.has(m.batch_id)) {
    return debtByBatchId.get(m.batch_id) || null;
  }

  const notesLower = (m.notes || '').toLowerCase();
  if (!notesLower.includes('kasbon')) return null;

  let personName = m.customer_name?.trim() || '';
  if (!personName && m.notes) {
    const match = m.notes.trim().match(/^Kasbon:\s*([^(\n-]+)/i);
    if (match && match[1]) personName = match[1].trim();
  }
  if (!personName) return null;

  const candidates = debtsByPerson.get(personName.toLowerCase());
  if (!candidates || candidates.length === 0) return null;

  const mDate = m.timestamp.slice(0, 10);
  const sameDay = candidates.find((d) => d.created_at.slice(0, 10) === mDate);
  if (sameDay) return sameDay;

  // If all debts for this person are already PAID, return the latest PAID record
  const anyUnpaid = candidates.find((d) => d.status !== 'PAID' && d.paid_amount < d.total_amount);
  return anyUnpaid || candidates[0];
}

export function useMutations(
  filterType: 'ALL' | 'IN' | 'OUT' = 'ALL',
  filterDate?: string, // YYYY-MM-DD
  productId?: number
) {
  const [mutations, setMutations] = useState<MutationWithProduct[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const refresh = useCallback(async () => {
    try {
      const [allMutations, allProducts, allPiutang] = await Promise.all([
        db.stock_mutations.toArray(),
        db.products.toArray(),
        db.debts.where('type').equals('PIUTANG').toArray(),
      ]);

      const prodMap = new Map<number, Product>();
      allProducts.forEach((p) => {
        if (p.id) prodMap.set(p.id, p);
      });

      const debtByBatchId = new Map<string, DebtRecord>();
      const debtsByPerson = new Map<string, DebtRecord[]>();
      for (const d of allPiutang) {
        if (d.batch_id) debtByBatchId.set(d.batch_id, d);
        const key = d.person_name.trim().toLowerCase();
        const arr = debtsByPerson.get(key) || [];
        arr.push(d);
        debtsByPerson.set(key, arr);
      }

      let list = allMutations;

      if (filterType !== 'ALL') {
        list = list.filter((m) => m.type === filterType);
      }

      if (productId) {
        list = list.filter((m) => m.product_id === productId);
      }

      if (filterDate) {
        list = list.filter((m) => m.timestamp.startsWith(filterDate));
      }

      // Sort newest first
      list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      const enriched: MutationWithProduct[] = list.map((m) => {
        const linkedDebt = resolveLinkedDebtForMutation(m, debtByBatchId, debtsByPerson);
        let notes = m.notes;
        let isUnpaidKasbon = !!m.notes && m.notes.toLowerCase().includes('kasbon');
        let debtPaidAmount: number | undefined;
        let debtRemainingAmount: number | undefined;
        let debtDueDate: string | undefined;

        if (linkedDebt) {
          const remaining = Math.max(0, linkedDebt.total_amount - linkedDebt.paid_amount);
          const isPaid = linkedDebt.status === 'PAID' || remaining <= 0;
          isUnpaidKasbon = !isPaid;
          debtPaidAmount = linkedDebt.paid_amount;
          debtRemainingAmount = remaining;
          debtDueDate = linkedDebt.due_date;

          if (isPaid && notes && notes.toLowerCase().includes('kasbon')) {
            notes = `Pembeli: ${linkedDebt.person_name} (Lunas)`;
          } else if (!isPaid && notes && notes.toLowerCase().includes('kasbon')) {
            notes = `Kasbon: ${linkedDebt.person_name} (Sisa Rp ${remaining.toLocaleString('id-ID')})`;
          }
        }

        return {
          ...m,
          notes,
          product_name: prodMap.get(m.product_id)?.name || 'Produk Dihapus',
          is_unpaid_kasbon: isUnpaidKasbon,
          debt_id: linkedDebt?.id,
          debt_paid_amount: debtPaidAmount,
          debt_remaining_amount: debtRemainingAmount,
          debt_due_date: debtDueDate,
        };
      });

      setMutations(enriched);
    } catch (error) {
      console.error('Error loading mutations:', error);
    } finally {
      setLoading(false);
    }
  }, [filterType, filterDate, productId]);

  useEffect(() => {
    refresh();
    const handleUpdate = () => {
      refresh();
    };
    window.addEventListener('tari-mutations-updated', handleUpdate);
    window.addEventListener('tari-debts-updated', handleUpdate);
    return () => {
      window.removeEventListener('tari-mutations-updated', handleUpdate);
      window.removeEventListener('tari-debts-updated', handleUpdate);
    };
  }, [refresh]);

  return {
    mutations,
    loading,
    refresh,
  };
}
