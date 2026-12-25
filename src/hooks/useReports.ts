import { useState, useEffect, useCallback } from 'react';
import { db } from '../db/schema';
import type { DebtRecord, StockMutation } from '../db/schema';

export type ReportPeriod = 'today' | '7days' | 'month' | 'year' | 'all' | 'custom';

export interface ReportSummary {
  totalInValue: number;           // Modal yang dikeluarkan untuk barang masuk
  totalOutValue: number;          // Omzet kotor dari barang keluar
  totalGrossProfit: number;       // Total estimasi keuntungan kotor
  totalNetRealizedProfit: number; // Laba bersih yang uangnya sudah masuk/cair (siap diambil)
  unpaidKasbonProfit: number;     // Porsi laba yang masih tertahan di kasbon belum lunas
  totalInQty: number;             // Volume barang masuk (unit)
  totalOutQty: number;            // Volume barang keluar (unit)
  netCashflowEstimate: number;    // Omzet Keluar - Belanja Masuk
  mutationCount: number;
}

export function calculateRealizedNetProfit(
  mutations: StockMutation[],
  debts: DebtRecord[]
): { totalNetRealizedProfit: number; unpaidKasbonProfit: number } {
  const debtByBatchId = new Map<string, DebtRecord>();
  for (const d of debts) {
    if (d.type === 'PIUTANG' && d.batch_id) {
      debtByBatchId.set(d.batch_id, d);
    }
  }

  let totalGrossProfit = 0;
  let totalNetRealizedProfitRaw = 0;

  for (const m of mutations) {
    if (m.type !== 'OUT') continue;
    totalGrossProfit += m.gross_profit;

    let realizedRatio = 1;
    if (m.batch_id) {
      const linkedDebt = debtByBatchId.get(m.batch_id);
      if (linkedDebt && linkedDebt.status !== 'PAID' && linkedDebt.total_amount > 0) {
        realizedRatio = Math.max(0, Math.min(1, linkedDebt.paid_amount / linkedDebt.total_amount));
      }
    }
    totalNetRealizedProfitRaw += m.gross_profit * realizedRatio;
  }

  const totalNetRealizedProfit = Math.round(totalNetRealizedProfitRaw);
  const unpaidKasbonProfit = Math.max(0, totalGrossProfit - totalNetRealizedProfit);
  return { totalNetRealizedProfit, unpaidKasbonProfit };
}

export function useReports(
  period: ReportPeriod = 'today',
  startDate?: string,
  endDate?: string,
  customYear?: number,
  customMonth?: number
) {
  const [summary, setSummary] = useState<ReportSummary>({
    totalInValue: 0,
    totalOutValue: 0,
    totalGrossProfit: 0,
    totalNetRealizedProfit: 0,
    unpaidKasbonProfit: 0,
    totalInQty: 0,
    totalOutQty: 0,
    netCashflowEstimate: 0,
    mutationCount: 0,
  });
  const [periodMutations, setPeriodMutations] = useState<StockMutation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const refresh = useCallback(async () => {
    try {
      const [allMutations, allDebts] = await Promise.all([
        db.stock_mutations.toArray(),
        db.debts.where('type').equals('PIUTANG').toArray(),
      ]);
      const now = new Date();

      const filtered = allMutations.filter(m => {
        const itemDate = new Date(m.timestamp);

        if (period === 'all') return true;

        if (period === 'today') {
          return itemDate.toDateString() === now.toDateString();
        }

        if (period === '7days') {
          const sevenDaysAgo = new Date();
          sevenDaysAgo.setDate(now.getDate() - 7);
          sevenDaysAgo.setHours(0, 0, 0, 0);
          return itemDate >= sevenDaysAgo;
        }

        if (period === 'month') {
          const targetYear = customYear ?? now.getFullYear();
          const targetMonth = customMonth ?? now.getMonth();
          return itemDate.getFullYear() === targetYear && itemDate.getMonth() === targetMonth;
        }

        if (period === 'year') {
          const targetYear = customYear ?? now.getFullYear();
          return itemDate.getFullYear() === targetYear;
        }

        if (period === 'custom') {
          if (startDate && endDate) {
            const start = new Date(startDate + 'T00:00:00');
            const end = new Date(endDate + 'T23:59:59.999');
            return itemDate >= start && itemDate <= end;
          } else if (startDate) {
            const start = new Date(startDate + 'T00:00:00');
            return itemDate >= start;
          } else if (endDate) {
            const end = new Date(endDate + 'T23:59:59.999');
            return itemDate <= end;
          }
          return true;
        }

        return true;
      });

      let totalInValue = 0;
      let totalOutValue = 0;
      let totalGrossProfit = 0;
      let totalInQty = 0;
      let totalOutQty = 0;

      for (const m of filtered) {
        if (m.type === 'IN') {
          totalInQty += m.quantity;
          totalInValue += m.quantity * m.unit_cost;
        } else if (m.type === 'OUT') {
          totalOutQty += m.quantity;
          totalOutValue += m.quantity * m.unit_price;
          totalGrossProfit += m.gross_profit;
        }
      }

      const { totalNetRealizedProfit, unpaidKasbonProfit } = calculateRealizedNetProfit(filtered, allDebts);

      setSummary({
        totalInValue,
        totalOutValue,
        totalGrossProfit,
        totalNetRealizedProfit,
        unpaidKasbonProfit,
        totalInQty,
        totalOutQty,
        netCashflowEstimate: totalOutValue - totalInValue,
        mutationCount: filtered.length,
      });

      // Sort newest first
      filtered.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      setPeriodMutations(filtered);
    } catch (error) {
      console.error('Error generating reports:', error);
    } finally {
      setLoading(false);
    }
  }, [period, startDate, endDate, customYear, customMonth]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return {
    summary,
    periodMutations,
    loading,
    refresh,
  };
}
