import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { LineItem } from '../types/erp';
import { formatBDT, formatDateDDMMYYYY, newIdempotencyKey, todayISO, toPaisa } from '../utils/formatters';
import { createPurchaseTransaction } from '../services/erpService';

export function PurchasesView({ isOrderMode = false }: { isOrderMode?: boolean }) {
  const { profile, suppliers, products, accounts, purchases, refreshAll, notify } = useErp();
  const [supplierId, setSupplierId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [items, setItems] = useState<Array<LineItem & { mfgDate?: string }>>([]);
  const [discount, setDiscount] = useState('0');
  const [vat, setVat] = useState('0');
  const [transport, setTransport] = useState('0');
  const [other, setOther] = useState('0');
  const [paid, setPaid] = useState('0');
  const [paymentAccountId, setPaymentAccountId] = useState('acc-1000');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  const paymentAccounts = useMemo(() => accounts.filter((a) => a.isPaymentAccount && a.active), [accounts]);
  const selectedSupplier = suppliers.find((s) => s.id === supplierId) || suppliers[0];

  const filteredList = useMemo(
    () => purchases.filter((p) => (isOrderMode ? p.type === 'order' : p.type === 'purchase')),
    [purchases, isOrderMode]
  );

  const subtotalPaisa = items.reduce((s, it) => s + it.totalPaisa, 0);
  const grandTotalPaisa = Math.max(
    0,
    subtotalPaisa - toPaisa(discount) + toPaisa(vat) + toPaisa(transport) + toPaisa(other)
  );

  const addItem = () => {
    const p = products[0];
    if (!p) return notify('Create at least one product first.', 'error');
    setItems((prev) => [
      ...prev,
      {
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        unit: p.unit,
        qty: 1,
        unitPricePaisa: p.purchasePricePaisa || 0,
        unitCostPaisa: p.purchasePricePaisa || 0,
        discountPaisa: 0,
        totalPaisa: p.purchasePricePaisa || 0,
        batchNumber: '',
        expiryDate: '',
        mfgDate: '',
      },
    ]);
  };

  const updateRow = (idx: number, patch: Partial<LineItem & { mfgDate?: string }>) => {
    setItems((prev) => {
      const copy = [...prev];
      const next = { ...copy[idx], ...patch };
      if (patch.productId) {
        const p = products.find((x) => x.id === patch.productId);
        if (p) {
          next.productName = p.name;
          next.sku = p.sku;
          next.unit = p.unit;
          next.unitPricePaisa = p.purchasePricePaisa || 0;
        }
      }
      next.totalPaisa = Math.max(0, next.unitPricePaisa * next.qty);
      copy[idx] = next;
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!selectedSupplier) return notify('Create a supplier first.', 'error');
    if (items.length === 0) return notify('Add at least one item.', 'error');
    if (!isOrderMode && grandTotalPaisa <= 0) {
      return notify('Enter a Unit Cost greater than 0 before confirming the purchase.', 'error');
    }
    const paidPaisa = isOrderMode ? 0 : Math.max(0, toPaisa(paid));
    const payAcc = paymentAccounts.find((a) => a.id === paymentAccountId) || paymentAccounts[0];
    if (!isOrderMode && paidPaisa > 0 && !payAcc) {
      return notify('No payment account available. Refresh to initialize Chart of Accounts.', 'error');
    }
    setBusy(true);
    try {
      const res = await createPurchaseTransaction({
        user: profile,
        date,
        supplier: selectedSupplier,
        items,
        discountPaisa: Math.max(0, toPaisa(discount)),
        vatPaisa: Math.max(0, toPaisa(vat)),
        transportPaisa: Math.max(0, toPaisa(transport)),
        otherChargesPaisa: Math.max(0, toPaisa(other)),
        paidPaisa,
        paymentAccount: payAcc,
        remarks,
        isOrderOnly: isOrderMode,
        idempotencyKey: newIdempotencyKey(isOrderMode ? 'po' : 'pur'),
      });
      setItems([]);
      setDiscount('0');
      setVat('0');
      setTransport('0');
      setOther('0');
      setPaid('0');
      setRemarks('');
      await refreshAll();
      notify(`${isOrderMode ? 'Purchase Order' : 'Purchase'} ${res.invoiceNumber} saved${isOrderMode ? '.' : ' with updated stock & GL entry.'}`, 'success');
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Purchase save failed.';
      if (msg.startsWith('{')) {
        try {
          const parsed = JSON.parse(msg);
          if (parsed?.error) msg = parsed.error;
        } catch {
          // Keep original message
        }
      }
      notify(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold">{isOrderMode ? 'New Purchase Order (PO)' : 'Record Purchase & Receive Stock'}</h3>
          <button type="button" onClick={addItem} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0D9488] text-white rounded-lg font-medium cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add Product Row
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium mb-1">Supplier *</label>
            <select value={selectedSupplier?.id || ''} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {suppliers.length === 0 && <option value="">Add a supplier first</option>}
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.companyName}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Remarks</label>
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Invoice ref / delivery note" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
        </div>

        {items.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-2 px-3">Product</th>
                  <th className="text-left py-2 px-3">Batch No</th>
                  <th className="text-left py-2 px-3">Expiry</th>
                  <th className="text-right py-2 px-3 w-20">Qty</th>
                  <th className="text-right py-2 px-3 w-28">Unit Cost (৳)</th>
                  <th className="text-right py-2 px-3 w-28">Total</th>
                  <th className="w-8"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="p-2">
                      <select value={it.productId} onChange={(e) => updateRow(idx, { productId: e.target.value })} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </td>
                    <td className="p-2">
                      <input value={it.batchNumber || ''} onChange={(e) => updateRow(idx, { batchNumber: e.target.value })} placeholder="LOT-2026" className="w-28 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
                    </td>
                    <td className="p-2">
                      <input type="date" value={it.expiryDate || ''} onChange={(e) => updateRow(idx, { expiryDate: e.target.value })} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                    </td>
                    <td className="p-2">
                      <input type="number" min="1" value={it.qty} onChange={(e) => updateRow(idx, { qty: Math.max(1, Number(e.target.value) || 1) })} className="w-16 text-right px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
                    </td>
                    <td className="p-2">
                      <input type="number" step="0.01" min="0" value={it.unitPricePaisa / 100} onChange={(e) => updateRow(idx, { unitPricePaisa: Math.max(0, toPaisa(e.target.value)) })} className="w-24 text-right px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
                    </td>
                    <td className="p-2 text-right font-semibold tabular-nums">{formatBDT(it.totalPaisa)}</td>
                    <td className="p-2 text-center">
                      <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-2">
          <div>
            <label className="block text-[11px] text-slate-500 mb-0.5">Discount (৳)</label>
            <input type="number" step="0.01" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-0.5">VAT (৳)</label>
            <input type="number" step="0.01" min="0" value={vat} onChange={(e) => setVat(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-0.5">Transport (৳)</label>
            <input type="number" step="0.01" min="0" value={transport} onChange={(e) => setTransport(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-0.5">Other (৳)</label>
            <input type="number" step="0.01" min="0" value={other} onChange={(e) => setOther(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
          </div>
          {!isOrderMode && (
            <>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Paid Now (৳)</label>
                <input type="number" step="0.01" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Payment Account</label>
                <select value={paymentAccountId} onChange={(e) => setPaymentAccountId(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {paymentAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="text-sm font-bold text-[#0B2545] dark:text-white tabular-nums">
            Grand Total: {formatBDT(grandTotalPaisa)}
            {!isOrderMode && (
              <span className="ml-4 text-xs font-medium text-amber-700 dark:text-amber-400">
                Due: {formatBDT(Math.max(0, grandTotalPaisa - toPaisa(paid)))}
              </span>
            )}
          </div>
          <button type="submit" disabled={busy || items.length === 0 || !selectedSupplier} className="px-5 py-2.5 bg-[#0B2545] hover:bg-[#133B6B] text-white font-medium rounded-lg cursor-pointer disabled:opacity-50">
            {busy ? 'Saving...' : isOrderMode ? 'Create Purchase Order' : 'Confirm Purchase & Add Stock'}
          </button>
        </div>
      </form>

      {/* History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          {isOrderMode ? 'Purchase Order History' : 'Purchase History'}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-3 px-4 font-medium">Date</th>
                <th className="text-left py-3 px-4 font-medium">Invoice No</th>
                <th className="text-left py-3 px-4 font-medium">Supplier</th>
                <th className="text-right py-3 px-4 font-medium">Items</th>
                <th className="text-right py-3 px-4 font-medium">Grand Total</th>
                <th className="text-right py-3 px-4 font-medium">Paid</th>
                <th className="text-right py-3 px-4 font-medium">Due</th>
                <th className="text-left py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-3 px-4 tabular-nums">{formatDateDDMMYYYY(p.date)}</td>
                  <td className="py-3 px-4 font-mono font-medium">{p.invoiceNumber}</td>
                  <td className="py-3 px-4">{p.supplierName}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{p.items.length}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-medium">{formatBDT(p.grandTotalPaisa)}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-[#0D9488]">{formatBDT(p.paidPaisa)}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-amber-700">{formatBDT(p.duePaisa)}</td>
                  <td className="py-3 px-4 capitalize text-slate-600">{p.status}</td>
                </tr>
              ))}
              {filteredList.length === 0 && (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">No records yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
