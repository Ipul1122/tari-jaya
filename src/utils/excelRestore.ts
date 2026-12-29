import * as XLSX from 'xlsx';
import { db } from '../db/schema';

export interface RestoreExcelResult {
  productsCount: number;
  debtsCount: number;
  mutationsCount: number;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  januari: 0,
  january: 0,
  feb: 1,
  februari: 1,
  february: 1,
  mar: 2,
  maret: 2,
  march: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  june: 5,
  jul: 6,
  juli: 6,
  july: 6,
  agu: 7,
  agt: 7,
  agustus: 7,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
  december: 11,
};

/**
 * Parse tanggal/waktu dari Excel (format Indonesia seperti "25 Des 2026, 18.14",
 * "5 Agu 2026, 09:05", "25/12/2026 18.14", ISO string, atau serial number Excel)
 * menjadi Date object yang valid, atau null jika tidak terbaca.
 */
export function parseExcelDateValue(raw: unknown): Date | null {
  if (raw === null || raw === undefined) return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw;
  }

  // Excel serial date number (e.g. 46381.7597)
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000) {
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const str = String(raw).trim();
  if (!str || str === '-') return null;

  // 1. ISO format (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...)
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (isoDateOnly) {
    const d = new Date(
      Number(isoDateOnly[1]),
      Number(isoDateOnly[2]) - 1,
      Number(isoDateOnly[3]),
      12,
      0,
      0
    );
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (/^\d{4}-\d{2}-\d{2}[T\s]/.test(str)) {
    const d = new Date(str);
    if (!Number.isNaN(d.getTime())) return d;
  }

  // 2. Indonesian / English text month: "25 Des 2026, 18.14" / "25 Des 2026 18:14" / "25 Des 2026"
  const textMonthMatch =
    /^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})(?:[,\s]+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?/.exec(
      str
    );
  if (textMonthMatch) {
    const day = Number(textMonthMatch[1]);
    const monthKey = textMonthMatch[2].toLowerCase();
    const year = Number(textMonthMatch[3]);
    const hour = textMonthMatch[4] !== undefined ? Number(textMonthMatch[4]) : 12;
    const minute = textMonthMatch[5] !== undefined ? Number(textMonthMatch[5]) : 0;
    const second = textMonthMatch[6] !== undefined ? Number(textMonthMatch[6]) : 0;
    const month = MONTH_MAP[monthKey];

    if (month !== undefined && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      const d = new Date(year, month, day, hour, minute, second);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  // 3. Numeric DD/MM/YYYY or DD-MM-YYYY (with optional HH.mm / HH:mm)
  const dmyMatch =
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\s]+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?/.exec(str);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]) - 1;
    const year = Number(dmyMatch[3]);
    const hour = dmyMatch[4] !== undefined ? Number(dmyMatch[4]) : 12;
    const minute = dmyMatch[5] !== undefined ? Number(dmyMatch[5]) : 0;
    const second = dmyMatch[6] !== undefined ? Number(dmyMatch[6]) : 0;
    const d = new Date(year, month, day, hour, minute, second);
    if (!Number.isNaN(d.getTime())) return d;
  }

  // 4. Native fallback
  const fallback = new Date(str);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function toIsoOrFallback(raw: unknown, fallbackIso: string): string {
  const parsed = parseExcelDateValue(raw);
  return parsed ? parsed.toISOString() : fallbackIso;
}

function toYmdOrUndefined(raw: unknown): string | undefined {
  const parsed = parseExcelDateValue(raw);
  if (!parsed) return undefined;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function restoreDatabaseFromExcel(file: File): Promise<RestoreExcelResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const now = new Date().toISOString();

  let productsCount = 0;
  let debtsCount = 0;
  let mutationsCount = 0;

  // 1. Pulihkan Sheet: Katalog & Sisa Stok
  const catalogSheet = workbook.Sheets['Katalog & Sisa Stok'];
  const productMapByName = new Map<string, number>();

  if (catalogSheet) {
    const rawProducts: Record<string, unknown>[] = XLSX.utils.sheet_to_json(catalogSheet);
    const existingProducts = await db.products.toArray();
    const existingMap = new Map(existingProducts.map((p) => [p.name.trim().toLowerCase(), p]));

    for (const row of rawProducts) {
      const name = String(row['Nama Barang'] || '').trim();
      if (!name) continue;

      const costPrice = Math.round(Number(row['Harga Modal (Rp)']) || 0);
      const sellingPrice = Math.round(Number(row['Harga Jual (Rp)']) || 0);
      const stock = Math.round(Number(row['Sisa Stok']) || 0);
      const notes =
        row['Catatan / Vendor'] && String(row['Catatan / Vendor']).trim() !== '-'
          ? String(row['Catatan / Vendor']).trim()
          : undefined;
      const updatedAt = toIsoOrFallback(row['Terakhir Diperbarui'], now);

      const existing = existingMap.get(name.toLowerCase());
      if (existing && existing.id) {
        await db.products.update(existing.id, {
          cost_price: costPrice,
          selling_price: sellingPrice,
          current_stock: stock,
          notes: notes || existing.notes,
          updated_at: updatedAt,
        });
        productMapByName.set(name.toLowerCase(), existing.id);
      } else {
        const newId = await db.products.add({
          name,
          cost_price: costPrice,
          selling_price: sellingPrice,
          current_stock: stock,
          notes,
          created_at: updatedAt,
          updated_at: updatedAt,
        });
        productMapByName.set(name.toLowerCase(), newId);
      }
      productsCount++;
    }
  }

  // Reload products map to ensure IDs exist for mutations
  const allCurrentProducts = await db.products.toArray();
  allCurrentProducts.forEach((p) => {
    if (p.id) productMapByName.set(p.name.trim().toLowerCase(), p.id);
  });

  // 2. Pulihkan Sheet: Buku Piutang Kasbon
  const debtSheet = workbook.Sheets['Buku Piutang Kasbon'];
  if (debtSheet) {
    const rawDebts: Record<string, unknown>[] = XLSX.utils.sheet_to_json(debtSheet);
    for (const row of rawDebts) {
      const personName = String(row['Nama Pelanggan'] || '').trim();
      if (!personName) continue;

      const totalAmount = Math.round(Number(row['Total Tagihan (Rp)']) || 0);
      const paidAmount = Math.round(Number(row['Sudah Dibayar (Rp)']) || 0);
      const rawStatus = String(row['Status'] || '').toUpperCase();
      const status =
        rawStatus === 'LUNAS' || paidAmount >= totalAmount
          ? 'PAID'
          : paidAmount > 0
          ? 'PARTIAL'
          : 'UNPAID';
      const phone =
        row['No. Telepon / WA'] && String(row['No. Telepon / WA']) !== '-'
          ? String(row['No. Telepon / WA']).trim()
          : undefined;
      const notes =
        row['Catatan Rincian'] && String(row['Catatan Rincian']) !== '-'
          ? String(row['Catatan Rincian']).trim()
          : undefined;
      const dueDate = toYmdOrUndefined(row['Jatuh Tempo']);
      const createdAt = toIsoOrFallback(row['Tanggal Dicatat'], now);

      await db.debts.add({
        type: 'PIUTANG',
        person_name: personName,
        phone,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        due_date: dueDate,
        status,
        notes,
        created_at: createdAt,
        updated_at: createdAt,
      });
      debtsCount++;
    }
  }

  // 3. Pulihkan Sheet: Riwayat Transaksi
  const mutationSheet = workbook.Sheets['Riwayat Transaksi'];
  if (mutationSheet) {
    const rawMutations: Record<string, unknown>[] = XLSX.utils.sheet_to_json(mutationSheet);
    for (const row of rawMutations) {
      const prodName = String(row['Nama Barang'] || '').trim();
      const prodId = productMapByName.get(prodName.toLowerCase());
      if (!prodId) continue;

      const typeStr = String(row['Tipe Mutasi'] || '').toUpperCase();
      const type: 'IN' | 'OUT' = typeStr.includes('MASUK') || typeStr === 'IN' ? 'IN' : 'OUT';
      const quantity = Math.round(Number(row['Jumlah (Qty)']) || 1);
      const unitPrice = Math.round(Number(row['Harga Satuan (Rp)']) || 0);
      const grossProfit = Math.round(Number(row['Laba Kotor (Rp)']) || 0);
      const notes =
        row['Catatan'] && String(row['Catatan']) !== '-'
          ? String(row['Catatan']).trim()
          : undefined;
      const timestamp = toIsoOrFallback(row['Waktu Transaksi'], now);

      await db.stock_mutations.add({
        product_id: prodId,
        type,
        quantity,
        unit_cost: type === 'IN' ? unitPrice : 0,
        unit_price: type === 'OUT' ? unitPrice : 0,
        gross_profit: grossProfit,
        notes,
        timestamp,
      });
      mutationsCount++;
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tari-mutations-updated'));
    window.dispatchEvent(new CustomEvent('tari-debts-updated'));
  }

  return { productsCount, debtsCount, mutationsCount };
}
