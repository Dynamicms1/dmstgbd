import React, { useMemo, useState } from 'react';
import { Eye, Search } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { formatBDT, formatDateDDMMYYYY } from '../utils/formatters';

export function ReceiptsView() {
  const { receipts, setSelectedReceipt } = useErp();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'sale' | 'collection'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return receipts.filter((r) => {
      const tOk = typeFilter === 'all' || r.receiptType === typeFilter;
      const qOk =
        !q ||
        r.receiptNumber.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        (r.invoiceNumber || '').toLowerCase().includes(q) ||
        (r.customerPhone || '').toLowerCase().includes(q);
      return tOk && qOk;
    });
  }, [receipts, search, typeFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search receipt no, invoice, customer, phone..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs">
            {(
              [
                ['all', 'All'],
                ['sale', 'Sale Receipts'],
                ['collection', 'Due Collections'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setTypeFilter(k)}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer ${
                  typeFilter === k ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-3 px-4 font-medium">Receipt No</th>
                <th className="text-left py-3 px-4 font-medium">Type</th>
                <th className="text-left py-3 px-4 font-medium">Date</th>
                <th className="text-left py-3 px-4 font-medium">Customer</th>
                <th className="text-right py-3 px-4 font-medium">Bill / Prev Due</th>
                <th className="text-right py-3 px-4 font-medium">Paid</th>
                <th className="text-right py-3 px-4 font-medium">Due</th>
                <th className="text-right py-3 px-4 font-medium">Prints</th>
                <th className="text-right py-3 px-4 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4 font-mono font-semibold text-[#0B2545] dark:text-teal-300">{r.receiptNumber}</td>
                  <td className="py-3 px-4 capitalize text-slate-600 dark:text-slate-400">
                    {r.receiptType === 'collection' ? 'Due Collection' : 'Sale Invoice'}
                  </td>
                  <td className="py-3 px-4 tabular-nums whitespace-nowrap">{formatDateDDMMYYYY(r.date)}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium">{r.customerName}</div>
                    {r.customerPhone && <div className="text-[10px] text-slate-500 tabular-nums">{r.customerPhone}</div>}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">{formatBDT(r.grandTotalPaisa)}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#0D9488]">{formatBDT(r.paidPaisa)}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-amber-700">{formatBDT(r.duePaisa)}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-slate-500">{r.printCount}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      onClick={() => setSelectedReceipt(r)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#0B2545] text-white rounded-md hover:bg-[#133B6B] cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" /> A4 / 80mm
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={9} className="py-10 text-center text-slate-400">No money receipts found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
