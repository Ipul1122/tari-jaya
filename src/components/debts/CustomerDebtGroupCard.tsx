import React, { useState } from 'react';
import type { DebtRecord } from '../../db/schema';
import type { CustomerDebtGroup } from '../../utils/debtGrouping';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { getStoreProfile, hasStoreBankAccount } from '../../utils/storeProfile';
import {
  Calendar,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  Clock,
  Pencil,
  Trash2,
  Wallet,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';

interface CustomerDebtGroupCardProps {
  group: CustomerDebtGroup;
  onPay: (debt: DebtRecord) => void;
  onEdit: (debt: DebtRecord) => void;
  onDelete: (debt: DebtRecord) => void;
}

export const CustomerDebtGroupCard: React.FC<CustomerDebtGroupCardProps> = ({
  group,
  onPay,
  onEdit,
  onDelete,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  const handleWhatsAppSummary = () => {
    if (!group.phone) return;
    const cleanPhone = group.phone.replace(/\D/g, '');
    const phoneWithCountry = cleanPhone.startsWith('0')
      ? '62' + cleanPhone.slice(1)
      : cleanPhone.startsWith('62')
      ? cleanPhone
      : '62' + cleanPhone;

    const store = getStoreProfile();
    const activeDebts = group.debts.filter(
      (d) => d.status !== 'PAID' && d.total_amount > d.paid_amount
    );
    const detailLines = activeDebts.map((d, idx) => {
      const rem = Math.max(0, d.total_amount - d.paid_amount);
      const dateLabel = formatDate(d.created_at);
      const notePart = d.notes ? ` (${d.notes})` : '';
      return `${idx + 1}. ${dateLabel}${notePart}: Sisa ${formatCurrency(rem)}`;
    });

    const lines = [
      `Halo Bpk/Ibu ${group.personName},`,
      ``,
      `Berikut rekap tagihan kasbon di *${store.name}* (${activeDebts.length} nota belum lunas):`,
      ...detailLines,
      ``,
      `*Total Sisa Tagihan: ${formatCurrency(group.remainingAmount)}*`,
    ];

    if (hasStoreBankAccount(store)) {
      lines.push(``);
      lines.push(
        `Rekening transfer: ${[store.bankName, store.bankAccountNumber].filter(Boolean).join(' - ')}${
          store.bankAccountHolder ? ` a.n. ${store.bankAccountHolder}` : ''
        }`
      );
    }

    lines.push(``, `Terima kasih.`);
    window.open(
      `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(lines.join('\n'))}`,
      '_blank'
    );
  };

  return (
    <div
      className={`rounded-2xl bg-white border transition shadow-sm overflow-hidden ${
        group.isFullyPaid
          ? 'border-emerald-200 bg-emerald-50/20'
          : group.hasOverdue
          ? 'border-red-300 ring-1 ring-red-200'
          : 'border-sky-200/90'
      }`}
    >
      {/* Top Summary Section */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider bg-sky-100 text-sky-800 border border-sky-200">
            <Layers className="w-3 h-3" />
            <span>Gabungan • {group.totalCount} Nota</span>
          </span>

          {group.isFullyPaid ? (
            <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Semua Lunas</span>
            </span>
          ) : group.hasOverdue ? (
            <span className="flex items-center gap-1 text-[11px] font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Ada Lewat Tempo</span>
            </span>
          ) : (
            <span className="flex items-center gap-1 text-[11px] font-bold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
              <Clock className="w-3.5 h-3.5 text-sky-600" />
              <span>{group.activeCount} Belum Lunas</span>
            </span>
          )}
        </div>

        {/* Customer Name & Phone */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-extrabold text-slate-900 break-words leading-snug">
              {group.personName}
            </h4>
            {group.phone && (
              <p className="text-xs text-stone-500 font-mono mt-0.5">{group.phone}</p>
            )}
          </div>
          <div className="text-right shrink-0">
            <span className="text-[10px] font-bold text-stone-400 uppercase block">
              Total Sisa
            </span>
            <span
              className={`text-sm font-black font-mono ${
                group.isFullyPaid ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {formatCurrency(group.remainingAmount)}
            </span>
          </div>
        </div>

        {/* Combined Financial Bar */}
        <div className="mt-3 p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-2">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-[10px] text-stone-500 font-semibold block">
                Total Semua Nota
              </span>
              <span className="font-mono font-extrabold text-slate-900">
                {formatCurrency(group.totalAmount)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-stone-500 font-semibold block">
                Total Dibayar
              </span>
              <span className="font-mono font-extrabold text-emerald-700">
                {formatCurrency(group.paidAmount)}
              </span>
            </div>
          </div>

          <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                group.isFullyPaid ? 'bg-emerald-500' : 'bg-sky-500'
              }`}
              style={{ width: `${group.percentPaid}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-stone-500 font-medium">
            <span>Terbayar {group.percentPaid}%</span>
            <span>
              {group.paidCount} lunas • {group.activeCount} aktif
            </span>
          </div>
        </div>

        {/* Combined Actions */}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs active:scale-[0.99] transition min-h-[42px]"
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            <span>{isExpanded ? 'Tutup Rincian Nota' : `Lihat ${group.totalCount} Nota`}</span>
          </button>

          {group.phone && !group.isFullyPaid && (
            <button
              type="button"
              onClick={handleWhatsAppSummary}
              className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs active:scale-95 transition min-h-[42px] shrink-0"
              title="Kirim Rekap Tagihan via WhatsApp"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Tagih WA</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Individual Notas by Date */}
      {isExpanded && (
        <div className="border-t border-stone-200 bg-stone-50/80 p-3 space-y-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 px-1">
            Rincian Nota per Tanggal ({group.totalCount} Nota)
          </p>

          {group.debts.map((debt) => {
            const rem = Math.max(0, debt.total_amount - debt.paid_amount);
            const isPaid = debt.status === 'PAID' || rem <= 0;
            const isOverdue = !isPaid && !!debt.due_date && debt.due_date < today;

            return (
              <div
                key={debt.id}
                className={`p-3 rounded-xl bg-white border space-y-2 ${
                  isPaid
                    ? 'border-emerald-200/80'
                    : isOverdue
                    ? 'border-red-200'
                    : 'border-stone-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center flex-wrap gap-1.5 text-[11px] font-bold text-slate-800">
                      <Calendar className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      <span>{formatDate(debt.created_at)}</span>
                      {debt.batch_id && (
                        <span className="text-[10px] font-mono text-stone-400">
                          #{debt.batch_id}
                        </span>
                      )}
                    </div>
                    {debt.notes && (
                      <p className="text-[11px] text-stone-600 mt-1 break-words leading-snug">
                        {debt.notes}
                      </p>
                    )}
                    {debt.due_date && !isPaid && (
                      <p
                        className={`text-[10px] font-semibold mt-1 ${
                          isOverdue ? 'text-red-600' : 'text-amber-700'
                        }`}
                      >
                        Jatuh Tempo: {formatDate(debt.due_date)}
                      </p>
                    )}
                  </div>

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      isPaid
                        ? 'bg-emerald-100 text-emerald-700'
                        : isOverdue
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {isPaid ? 'Lunas' : isOverdue ? 'Lewat Tempo' : debt.status === 'PARTIAL' ? 'Dicicil' : 'Belum Bayar'}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-stone-100">
                  <span className="text-stone-500">
                    Total: <b className="font-mono text-slate-800">{formatCurrency(debt.total_amount)}</b>
                  </span>
                  <span className={isPaid ? 'text-emerald-700 font-bold' : 'text-red-600 font-bold'}>
                    {isPaid ? 'Lunas' : `Sisa: ${formatCurrency(rem)}`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  {!isPaid && (
                    <button
                      type="button"
                      onClick={() => onPay(debt)}
                      className="flex-1 flex items-center justify-center gap-1 py-2 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px] active:scale-95 transition min-h-[38px]"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>Bayar / Cicil</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEdit(debt)}
                    className="flex items-center justify-center gap-1 py-2 px-2.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[11px] active:scale-95 transition min-h-[38px]"
                    title="Ubah Nota"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(debt)}
                    className="flex items-center justify-center p-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 active:scale-95 transition min-h-[38px]"
                    title="Hapus Nota"
                    aria-label="Hapus Nota"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
