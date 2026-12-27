import React, { useState } from 'react';
import { useErp } from '../context/ErpContext';
import { formatBDT, formatDateDDMMYYYY, formatDateTimeDDMMYYYY, todayISO } from '../utils/formatters';
import { adjustStockTransaction } from '../services/erpService';
import { SlidersHorizontal } from 'lucide-react';

export function InventoryView() {
  const { products, batches, movements, profile, refreshAll, notify } = useErp();
  const [tab, setTab] = useState<'valuation' | 'batches' | 'movements' | 'adjust'>('valuation');
  const [adjProdId, setAdjProdId] = useState('');
  const [adjType, setAdjType] = useState<'adjustment' | 'damage'>('damage');
  const [adjQty, setAdjQty] = useState('-1');
  const [adjNote, setAdjNote] = useState('');
  const [busy, setBusy] = useState(false);

  const canAdjust = ['super_admin', 'admin', 'manager', 'inventory'].includes(profile?.role || '');
  const totalValue = products.reduce((s, p) => s + Math.max(0, p.currentStock) * p.purchasePricePaisa, 0);
  const today = todayISO();

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const prod = products.find((p) => p.id === adjProdId);
    if (!prod) return notify('Select a product.', 'error');
    const qty = Number(adjQty);
    if (!qty) return notify('Enter non-zero quantity change.', 'error');
    setBusy(true);
    try {
      await adjustStockTransaction({ user: profile, product: prod, type: adjType, qtyChange: qty, note: adjNote || adjType });
      await refreshAll();
      notify('Stock adjusted with balanced double-entry journal.', 'success');
      setAdjNote('');
      setTab('movements');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stock adjustment failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs">
          {(
            [
              ['valuation', 'Stock Valuation (WAC)'],
              ['batches', 'Batch & Expiry'],
              ['movements', 'Stock Ledger'],
              ...(canAdjust ? [['adjust', 'Adjust / Damage']] : []),
            ] as [typeof tab, string][]
          ).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer ${
                tab === k ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          Total Valuation: <span className="font-bold text-[#0B2545] dark:text-white">{formatBDT(totalValue)}</span>
        </div>
      </div>

      {tab === 'valuation' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-3 px-4 font-medium">Product</th>
                  <th className="text-left py-3 px-4 font-medium">Category</th>
                  <th className="text-right py-3 px-4 font-medium">Stock On Hand</th>
                  <th className="text-right py-3 px-4 font-medium">Weighted Avg Cost</th>
                  <th className="text-right py-3 px-4 font-medium">Total Valuation</th>
                  <th className="text-right py-3 px-4 font-medium">Est. Margin/Unit</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-3 px-4 font-medium">{p.name}</td>
                    <td className="py-3 px-4 text-slate-500">{p.category}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">{p.currentStock} {p.unit}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatBDT(p.purchasePricePaisa)}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatBDT(p.currentStock * p.purchasePricePaisa)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#0D9488] dark:text-teal-400">
                      {formatBDT(p.retailPricePaisa - p.purchasePricePaisa)}
                    </td>
                  </tr>
                ))}
                {products.length === 0 && (
                  <tr><td colSpan={6} className="py-8 text-center text-slate-400">No inventory items yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'batches' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-3 px-4 font-medium">Product</th>
                  <th className="text-left py-3 px-4 font-medium">Batch / Lot No</th>
                  <th className="text-left py-3 px-4 font-medium">Mfg Date</th>
                  <th className="text-left py-3 px-4 font-medium">Expiry Date</th>
                  <th className="text-right py-3 px-4 font-medium">Qty</th>
                  <th className="text-right py-3 px-4 font-medium">Unit Cost</th>
                  <th className="text-left py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => {
                  const expired = b.expiryDate && b.expiryDate < today;
                  const daysLeft = b.expiryDate
                    ? Math.ceil((new Date(b.expiryDate).getTime() - new Date(today).getTime()) / 86400000)
                    : null;
                  const nearExpiry = daysLeft !== null && daysLeft >= 0 && daysLeft <= 90;
                  return (
                    <tr key={b.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-3 px-4 font-medium">{b.productName}</td>
                      <td className="py-3 px-4 font-mono">{b.batchNumber}</td>
                      <td className="py-3 px-4 tabular-nums">{formatDateDDMMYYYY(b.mfgDate)}</td>
                      <td className="py-3 px-4 tabular-nums">{formatDateDDMMYYYY(b.expiryDate)}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold">{b.quantity}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{formatBDT(b.unitCostPaisa)}</td>
                      <td className={`py-3 px-4 font-medium ${expired ? 'text-red-600' : nearExpiry ? 'text-amber-600' : 'text-[#0D9488]'}`}>
                        {expired ? 'Expired' : nearExpiry ? `Expires in ${daysLeft}d` : 'Valid'}
                      </td>
                    </tr>
                  );
                })}
                {batches.length === 0 && (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-400">No batch records yet. Enter a Batch No while recording purchases.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'movements' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-3 px-4 font-medium">Date &amp; Time</th>
                  <th className="text-left py-3 px-4 font-medium">Product</th>
                  <th className="text-left py-3 px-4 font-medium">Type</th>
                  <th className="text-left py-3 px-4 font-medium">Reference</th>
                  <th className="text-right py-3 px-4 font-medium">Change</th>
                  <th className="text-right py-3 px-4 font-medium">Balance</th>
                  <th className="text-left py-3 px-4 font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2.5 px-4 tabular-nums whitespace-nowrap text-slate-500">{formatDateTimeDDMMYYYY(m.createdAt)}</td>
                    <td className="py-2.5 px-4 font-medium">{m.productName}</td>
                    <td className="py-2.5 px-4 capitalize text-slate-600 dark:text-slate-400">{m.type.replace('_', ' ')}</td>
                    <td className="py-2.5 px-4 font-mono">{m.refNumber || '-'}</td>
                    <td className={`py-2.5 px-4 text-right tabular-nums font-semibold ${m.qtyChange >= 0 ? 'text-[#0D9488]' : 'text-red-600'}`}>
                      {m.qtyChange > 0 ? `+${m.qtyChange}` : m.qtyChange}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{m.balanceAfter}</td>
                    <td className="py-2.5 px-4 text-slate-500 max-w-[200px] truncate">{m.note}</td>
                  </tr>
                ))}
                {movements.length === 0 && (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-400">No stock movements recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'adjust' && canAdjust && (
        <form
          onSubmit={handleAdjust}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 max-w-lg space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <SlidersHorizontal className="w-4 h-4 text-[#0D9488]" />
            Stock Adjustment / Damaged Stock
          </div>
          <p className="text-slate-500">
            Creates an immutable stock movement and a balanced double-entry journal (Dr Inventory Loss &amp; Damage / Cr Inventory for reductions).
          </p>
          <div>
            <label className="block font-medium mb-1">Product *</label>
            <select required value={adjProdId} onChange={(e) => setAdjProdId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="">Select product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} (Stock: {p.currentStock})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Type</label>
              <select value={adjType} onChange={(e) => setAdjType(e.target.value as 'adjustment' | 'damage')} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="damage">Damaged / Expired</option>
                <option value="adjustment">Manual Adjustment</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Qty Change (- to deduct)</label>
              <input type="number" required value={adjQty} onChange={(e) => setAdjQty(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Reason / Note *</label>
            <input required value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="e.g., Cold-chain breach, expired lot" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <button type="submit" disabled={busy} className="px-4 py-2 bg-[#0B2545] text-white font-medium rounded-lg cursor-pointer disabled:opacity-60">
            {busy ? 'Posting...' : 'Post Adjustment'}
          </button>
        </form>
      )}
    </div>
  );
}
