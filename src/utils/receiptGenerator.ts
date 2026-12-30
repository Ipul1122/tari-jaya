import type { CustomerSalesContainer } from './customerGrouping';
import type { HistoryGroupContainer } from './historyGrouping';
import type { ReceiptData, ReceiptItem } from '../types/receipt';
import { formatCurrency, formatNumber } from './formatters';
import { getStoreProfile, hasStoreBankAccount } from './storeProfile';

function computeContainerPaymentSummary(
  mutations: Array<{
    quantity: number;
    unit_price: number;
    batch_id?: string;
    is_unpaid_kasbon?: boolean;
    debt_id?: number;
    debt_paid_amount?: number;
    debt_remaining_amount?: number;
    debt_due_date?: string;
  }>,
  totalValue: number,
  hasKasbon: boolean
): { paidAmount: number; remainingDebt: number; dueDate?: string } {
  if (!hasKasbon) {
    return { paidAmount: totalValue, remainingDebt: 0, dueDate: undefined };
  }

  const seenDebtKeys = new Set<string>();
  let totalPaid = 0;
  let totalRemaining = 0;
  let earliestDueDate: string | undefined;

  for (const m of mutations) {
    const subtotal = m.quantity * m.unit_price;
    if (m.is_unpaid_kasbon) {
      const debtKey =
        m.debt_id !== undefined
          ? `debt-${m.debt_id}`
          : m.batch_id
          ? `batch-${m.batch_id}`
          : null;

      if (debtKey) {
        if (seenDebtKeys.has(debtKey)) continue;
        seenDebtKeys.add(debtKey);
      }

      const paid = m.debt_paid_amount ?? 0;
      const rem = m.debt_remaining_amount ?? Math.max(0, subtotal - paid);
      totalPaid += paid;
      totalRemaining += rem;

      if (m.debt_due_date && (!earliestDueDate || m.debt_due_date < earliestDueDate)) {
        earliestDueDate = m.debt_due_date;
      }
    } else {
      // Mutasi non-kasbon (lunas) dalam kontainer yang sama sudah dibayar penuh
      totalPaid += subtotal;
    }
  }

  return {
    paidAmount: Math.min(totalValue, Math.max(0, Math.round(totalPaid))),
    remainingDebt: Math.max(0, Math.round(totalRemaining)),
    dueDate: earliestDueDate,
  };
}

export function buildReceiptFromCustomerContainer(
  container: CustomerSalesContainer
): ReceiptData {
  const items: ReceiptItem[] = container.mutations.map((m) => ({
    name: m.product_name,
    quantity: m.quantity,
    unitPrice: m.unit_price,
    subtotal: m.quantity * m.unit_price,
  }));

  const firstBatchId = container.mutations.find((m) => m.batch_id)?.batch_id;
  const receiptNumber = firstBatchId || `TRX-${new Date(container.latestTimestamp).getTime().toString().slice(-6)}`;
  const payment = computeContainerPaymentSummary(
    container.mutations,
    container.totalValue,
    container.hasKasbon
  );

  return {
    receiptNumber,
    date: container.latestTimestamp,
    customerName: container.customerName,
    items,
    totalAmount: container.totalValue,
    paymentType: container.hasKasbon ? 'NYICIL' : 'LUNAS',
    paidAmount: payment.paidAmount,
    remainingDebt: payment.remainingDebt,
    dueDate: payment.dueDate,
  };
}

export function buildReceiptFromHistoryContainer(
  container: HistoryGroupContainer
): ReceiptData {
  const items: ReceiptItem[] = container.mutations.map((m) => ({
    name: m.product_name,
    quantity: m.quantity,
    unitPrice: m.unit_price,
    subtotal: m.quantity * m.unit_price,
  }));

  const firstBatchId = container.mutations.find((m) => m.batch_id)?.batch_id;
  const receiptNumber = firstBatchId || `TRX-${new Date(container.latestTimestamp).getTime().toString().slice(-6)}`;
  const payment = computeContainerPaymentSummary(
    container.mutations,
    container.totalValue,
    Boolean(container.hasKasbon)
  );

  return {
    receiptNumber,
    date: container.latestTimestamp,
    customerName: container.title,
    items,
    totalAmount: container.totalValue,
    paymentType: container.hasKasbon ? 'NYICIL' : 'LUNAS',
    paidAmount: payment.paidAmount,
    remainingDebt: payment.remainingDebt,
    dueDate: payment.dueDate,
  };
}

export function buildReceiptFromCheckout(
  items: Array<{ product: { name: string }; quantity: number; unitPrice: number }>,
  customerName: string,
  customerPhone: string | undefined,
  totalAmount: number,
  isKasbon: boolean,
  dpAmount: number,
  dueDate: string | undefined,
  batchId: string
): ReceiptData {
  return {
    receiptNumber: batchId,
    date: new Date().toISOString(),
    customerName,
    customerPhone: customerPhone || undefined,
    items: items.map((i) => ({
      name: i.product.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      subtotal: i.quantity * i.unitPrice,
    })),
    totalAmount,
    paymentType: isKasbon ? 'NYICIL' : 'LUNAS',
    paidAmount: isKasbon ? dpAmount : totalAmount,
    remainingDebt: isKasbon ? Math.max(0, totalAmount - dpAmount) : 0,
    dueDate: dueDate || undefined,
  };
}

export function buildReceiptFromMutation(
  m: {
    id?: number;
    product_name: string;
    quantity: number;
    unit_price: number;
    timestamp: string;
    customer_name?: string;
    notes?: string;
    batch_id?: string;
    is_unpaid_kasbon?: boolean;
    debt_paid_amount?: number;
    debt_remaining_amount?: number;
    debt_due_date?: string;
  }
): ReceiptData {
  const isKasbon =
    m.is_unpaid_kasbon !== undefined
      ? m.is_unpaid_kasbon
      : !!m.notes && m.notes.toLowerCase().includes('kasbon');
  const totalAmount = m.quantity * m.unit_price;
  return {
    receiptNumber: m.batch_id || `TRX-${m.id || Date.now()}`,
    date: m.timestamp,
    customerName: m.customer_name || 'Pelanggan Umum',
    items: [{
      name: m.product_name,
      quantity: m.quantity,
      unitPrice: m.unit_price,
      subtotal: totalAmount,
    }],
    totalAmount,
    paymentType: isKasbon ? 'NYICIL' : 'LUNAS',
    paidAmount: isKasbon ? (m.debt_paid_amount ?? 0) : totalAmount,
    remainingDebt: isKasbon ? (m.debt_remaining_amount ?? totalAmount) : 0,
    dueDate: isKasbon ? m.debt_due_date : undefined,
  };
}

export function formatReceiptWhatsAppText(receipt: ReceiptData): string {
  const formattedDate = new Date(receipt.date).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const store = getStoreProfile();
  const lines = [`*${store.name.toUpperCase()}*`];
  if (store.subtitle) lines.push(`_${store.subtitle}_`);
  if (store.address) lines.push(store.address);
  if (store.phone) lines.push(`Telp/WA: ${store.phone}`);

  lines.push(
    `=============================`,
    `*No. Struk:* #${receipt.receiptNumber}`,
    `*Tanggal:* ${formattedDate}`,
    `*Customer:* ${receipt.customerName}`,
    `-----------------------------`,
    `*DAFTAR BARANG:*`,
    ...receipt.items.map(
      (item) =>
        `• ${item.name}\n  ${formatNumber(item.quantity)} x ${formatCurrency(item.unitPrice)} = ${formatCurrency(item.subtotal)}`
    ),
    `-----------------------------`,
    `*TOTAL: ${formatCurrency(receipt.totalAmount)}*`,
    `*STATUS: ${receipt.paymentType === 'LUNAS' ? 'LUNAS' : 'NYICIL (KASBON)'}*`
  );

  if (receipt.paymentType === 'NYICIL') {
    if (receipt.paidAmount !== undefined) {
      lines.push(`*Uang Muka (DP):* ${formatCurrency(receipt.paidAmount)}`);
    }
    if (receipt.remainingDebt !== undefined) {
      lines.push(`*Sisa Kasbon:* ${formatCurrency(receipt.remainingDebt)}`);
    }
    if (receipt.dueDate) {
      lines.push(`*Jatuh Tempo:* ${receipt.dueDate}`);
    }
  }

  if (hasStoreBankAccount(store)) {
    lines.push(`-----------------------------`);
    lines.push(`*REKENING TOKO:*`);
    lines.push([store.bankName, store.bankAccountNumber].filter(Boolean).join(' - '));
    if (store.bankAccountHolder) {
      lines.push(`a.n. ${store.bankAccountHolder}`);
    }
  }

  lines.push(`=============================`);
  lines.push(`_Terima Kasih atas belanja di ${store.name}!_`);

  return lines.join('\n');
}
