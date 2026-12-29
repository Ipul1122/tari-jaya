import type { ReceiptData } from '../types/receipt';
import { getStoreProfile, hasStoreBankAccount } from './storeProfile';

const LINE_WIDTH = 32; // Standard 58mm thermal printer (Font A: 32 chars/line)

const ESC = 0x1b;
const GS = 0x1d;

const CMD = {
  INIT: [ESC, 0x40],
  ALIGN_LEFT: [ESC, 0x61, 0x00],
  ALIGN_CENTER: [ESC, 0x61, 0x01],
  BOLD_ON: [ESC, 0x45, 0x01],
  BOLD_OFF: [ESC, 0x45, 0x00],
  SIZE_NORMAL: [GS, 0x21, 0x00],
  SIZE_DOUBLE_H: [GS, 0x21, 0x01],
  SIZE_DOUBLE_HW: [GS, 0x21, 0x11],
  FEED_4: [ESC, 0x64, 0x04],
  CUT_PARTIAL: [GS, 0x56, 0x42, 0x00],
} as const;

function toAscii(input: string): string {
  return input
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2022\u00b7]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7e]/g, '');
}

function formatRp(amount: number): string {
  const rounded = Math.round(amount || 0);
  const absStr = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded < 0 ? `-Rp ${absStr}` : `Rp ${absStr}`;
}

function formatQty(qty: number): string {
  if (Number.isInteger(qty)) return String(qty);
  return String(qty).replace('.', ',');
}

function wrapText(text: string, width = LINE_WIDTH): string[] {
  const clean = toAscii(text).trim();
  if (!clean) return [''];
  if (clean.length <= width) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > width) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += width) {
        lines.push(word.slice(i, i + width));
      }
      continue;
    }

    const next = current ? `${current} ${word}` : word;
    if (next.length <= width) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatRow(left: string, right: string, width = LINE_WIDTH): string[] {
  const cleanLeft = toAscii(left).trim();
  const cleanRight = toAscii(right).trim();

  if (cleanLeft.length + 1 + cleanRight.length <= width) {
    const spaces = width - cleanLeft.length - cleanRight.length;
    return [cleanLeft + ' '.repeat(spaces) + cleanRight];
  }

  // If combined exceeds 32 chars, wrap left and put right on the last line
  const leftLines = wrapText(cleanLeft, width);
  const last = leftLines[leftLines.length - 1];
  if (last.length + 1 + cleanRight.length <= width) {
    const spaces = width - last.length - cleanRight.length;
    leftLines[leftLines.length - 1] = last + ' '.repeat(spaces) + cleanRight;
  } else {
    leftLines.push(' '.repeat(Math.max(0, width - cleanRight.length)) + cleanRight);
  }
  return leftLines;
}

function pushText(bytes: number[], text: string): void {
  const ascii = toAscii(text);
  for (let i = 0; i < ascii.length; i++) {
    bytes.push(ascii.charCodeAt(i) & 0x7f);
  }
}

function pushLine(bytes: number[], text = ''): void {
  pushText(bytes, text);
  bytes.push(0x0a);
}

function pushCmd(bytes: number[], cmd: readonly number[]): void {
  for (let i = 0; i < cmd.length; i++) {
    bytes.push(cmd[i]);
  }
}

function bytesToBase64(bytes: number[]): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.slice(i, i + CHUNK);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Build raw ESC/POS bytes (58mm, 32-column) for ReceiptData.
 */
export function buildEscPosReceiptBytes(receipt: ReceiptData): number[] {
  const bytes: number[] = [];
  const dash = '-'.repeat(LINE_WIDTH);
  const doubleDash = '='.repeat(LINE_WIDTH);

  const dateObj = new Date(receipt.date);
  const formattedDate = dateObj.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const formattedTime = dateObj.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const isNyicil = receipt.paymentType === 'NYICIL';
  const remaining = receipt.remainingDebt ?? receipt.totalAmount - (receipt.paidAmount || 0);
  const store = getStoreProfile();

  pushCmd(bytes, CMD.INIT);

  // Header
  pushCmd(bytes, CMD.ALIGN_CENTER);
  pushCmd(bytes, CMD.BOLD_ON);
  pushCmd(bytes, CMD.SIZE_DOUBLE_HW);
  for (const nameLine of wrapText(store.name.toUpperCase(), 16)) {
    pushLine(bytes, nameLine);
  }
  pushCmd(bytes, CMD.SIZE_NORMAL);
  if (store.subtitle) {
    for (const l of wrapText(store.subtitle.toUpperCase())) pushLine(bytes, l);
  }
  pushCmd(bytes, CMD.BOLD_OFF);
  if (store.tagline) {
    for (const l of wrapText(store.tagline)) pushLine(bytes, l);
  }
  if (store.address) {
    for (const l of wrapText(store.address)) pushLine(bytes, l);
  }
  if (store.phone) {
    for (const l of wrapText(`Telp: ${store.phone}`)) pushLine(bytes, l);
  }
  pushLine(bytes, dash);

  // Transaction Info
  pushCmd(bytes, CMD.ALIGN_LEFT);
  for (const l of formatRow('No. Struk:', `#${receipt.receiptNumber}`)) pushLine(bytes, l);
  for (const l of formatRow('Tanggal:', `${formattedDate} ${formattedTime}`)) pushLine(bytes, l);
  for (const l of formatRow('Customer:', receipt.customerName.toUpperCase())) pushLine(bytes, l);
  if (receipt.customerPhone) {
    for (const l of formatRow('No. HP:', receipt.customerPhone)) pushLine(bytes, l);
  }
  pushLine(bytes, dash);

  // Items
  pushCmd(bytes, CMD.BOLD_ON);
  pushLine(bytes, 'DAFTAR BARANG:');
  pushCmd(bytes, CMD.BOLD_OFF);

  for (const item of receipt.items) {
    for (const nameLine of wrapText(item.name)) {
      pushLine(bytes, nameLine);
    }
    const qtyPrice = `${formatQty(item.quantity)} x ${formatRp(item.unitPrice)}`;
    const subtotal = formatRp(item.subtotal);
    for (const row of formatRow(qtyPrice, subtotal)) {
      pushLine(bytes, row);
    }
  }

  pushLine(bytes, doubleDash);

  // Totals & Payment
  pushCmd(bytes, CMD.BOLD_ON);
  pushCmd(bytes, CMD.SIZE_DOUBLE_H);
  for (const l of formatRow('TOTAL', formatRp(receipt.totalAmount))) {
    pushLine(bytes, l);
  }
  pushCmd(bytes, CMD.SIZE_NORMAL);
  pushCmd(bytes, CMD.BOLD_OFF);

  for (const l of formatRow('Pembayaran:', isNyicil ? 'NYICIL (KASBON)' : 'LUNAS')) {
    pushLine(bytes, l);
  }

  if (isNyicil) {
    for (const l of formatRow('Uang Muka (DP):', formatRp(receipt.paidAmount || 0))) {
      pushLine(bytes, l);
    }
    pushCmd(bytes, CMD.BOLD_ON);
    for (const l of formatRow('Sisa Kasbon:', formatRp(remaining))) {
      pushLine(bytes, l);
    }
    pushCmd(bytes, CMD.BOLD_OFF);
    if (receipt.dueDate) {
      for (const l of formatRow('Jatuh Tempo:', receipt.dueDate)) {
        pushLine(bytes, l);
      }
    }
  }

  pushLine(bytes, dash);

  // Bank Account (if configured)
  if (hasStoreBankAccount(store)) {
    pushCmd(bytes, CMD.ALIGN_CENTER);
    pushCmd(bytes, CMD.BOLD_ON);
    pushLine(bytes, 'REKENING TOKO:');
    const bankLine = [store.bankName, store.bankAccountNumber].filter(Boolean).join(' ');
    for (const l of wrapText(bankLine)) pushLine(bytes, l);
    pushCmd(bytes, CMD.BOLD_OFF);
    if (store.bankAccountHolder) {
      for (const l of wrapText(`a.n. ${store.bankAccountHolder}`)) pushLine(bytes, l);
    }
    pushLine(bytes, dash);
  }

  // Footer
  pushCmd(bytes, CMD.ALIGN_CENTER);
  pushCmd(bytes, CMD.BOLD_ON);
  pushLine(bytes, 'TERIMA KASIH');
  pushCmd(bytes, CMD.BOLD_OFF);
  for (const l of wrapText(store.receiptFooter)) pushLine(bytes, l);

  pushCmd(bytes, CMD.FEED_4);
  pushCmd(bytes, CMD.CUT_PARTIAL);

  return bytes;
}

export function buildEscPosReceiptBase64(receipt: ReceiptData): string {
  return bytesToBase64(buildEscPosReceiptBytes(receipt));
}
