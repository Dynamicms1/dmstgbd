import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, Tag, X } from 'lucide-react';
import { Customer, Product, UserProfile } from '../types/erp';
import { formatBDT, toPaisa } from '../utils/formatters';
import { saveCustomerCustomPrices } from '../services/erpService';

interface CustomerPricesModalProps {
  customer: Customer;
  products: Product[];
  user: UserProfile;
  onClose: () => void;
  onSaved: (updatedMap: Record<string, number>) => Promise<void> | void;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function CustomerPricesModal({
  customer,
  products,
  user,
  onClose,
  onSaved,
  notify,
}: CustomerPricesModalProps) {
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  // Store draft inputs as strings (BDT taka) keyed by productId
  const [drafts, setDrafts] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    const existing = customer.customPricesPaisa || {};
    for (const [pid, paisa] of Object.entries(existing)) {
      if (typeof paisa === 'number' && Number.isFinite(paisa) && paisa >= 0) {
        init[pid] = String(paisa / 100);
      }
    }
    return init;
  });

  const activeProducts = useMemo(
    () => products.filter((p) => p.active),
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeProducts;
    return activeProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q)
    );
  }, [activeProducts, search]);

  const customCount = useMemo(() => {
    return Object.entries(drafts).filter(([, v]) => v.trim() !== '').length;
  }, [drafts]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const nextMap: Record<string, number> = {};
      for (const [pid, val] of Object.entries(drafts)) {
        const trimmed = val.trim();
        if (trimmed === '') continue;
        const paisa = toPaisa(trimmed);
        if (paisa >= 0) {
          nextMap[pid] = paisa;
        }
      }
      await saveCustomerCustomPrices(user, customer, nextMap);
      await onSaved(nextMap);
      notify(
        `Saved ${Object.keys(nextMap).length} custom price(s) for ${customer.orgName || customer.name}.`,
        'success'
      );
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save custom prices.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl flex flex-col max-h-[85vh] text-xs shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#0D9488]" />
              Special Prices — {customer.orgName || customer.name}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Set custom unit selling prices for this customer. Leave blank to use the regular retail price.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product name or SKU..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-y-auto flex-1">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 sticky top-0 z-10">
              <tr>
                <th className="text-left py-2.5 px-5 font-medium">Product</th>
                <th className="text-right py-2.5 px-3 font-medium">Regular Price</th>
                <th className="text-right py-2.5 px-3 font-medium w-40">Customer Price (৳)</th>
                <th className="text-center py-2.5 px-3 font-medium w-16">Reset</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const draftVal = drafts[p.id] ?? '';
                const hasCustom = draftVal.trim() !== '';
                const parsedPaisa = hasCustom ? toPaisa(draftVal) : p.retailPricePaisa;
                const diff = hasCustom && parsedPaisa !== p.retailPricePaisa;
                return (
                  <tr
                    key={p.id}
                    className={`border-t border-slate-100 dark:border-slate-800 ${
                      diff ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                    }`}
                  >
                    <td className="py-2.5 px-5">
                      <div className="font-medium text-slate-900 dark:text-white">{p.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {p.sku} · {p.unit}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-600 dark:text-slate-300">
                      {formatBDT(p.retailPricePaisa)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={draftVal}
                        placeholder={(p.retailPricePaisa / 100).toFixed(2)}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [p.id]: e.target.value,
                          }))
                        }
                        className={`w-32 text-right px-2.5 py-1.5 rounded-lg border tabular-nums bg-white dark:bg-slate-950 ${
                          hasCustom
                            ? 'border-[#0D9488] font-semibold text-[#0D9488] dark:text-teal-300'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {hasCustom ? (
                        <button
                          type="button"
                          onClick={() =>
                            setDrafts((prev) => {
                              const copy = { ...prev };
                              delete copy[p.id];
                              return copy;
                            })
                          }
                          title="Reset to regular price"
                          className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="text-slate-300 dark:text-slate-700">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    No products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 rounded-b-xl">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <strong className="text-slate-900 dark:text-white">{customCount}</strong> custom price(s) set
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Customer Prices'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
