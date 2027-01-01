import React, { useMemo, useState } from 'react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { Download, Edit2, Plus, Search, X } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { COMPANY_ID, db, handleFirestoreError, OperationType } from '../firebase';
import { PRODUCT_CATEGORIES, Product } from '../types/erp';
import { formatBDT, toPaisa } from '../utils/formatters';
import { exportToCsv, exportToExcel } from '../utils/exporters';
import { logAudit } from '../services/erpService';

export function ProductsView() {
  const { products, profile, refreshSection, notify } = useErp();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    barcode: '',
    category: PRODUCT_CATEGORIES[0] as string,
    brand: '',
    manufacturer: '',
    unit: 'Box',
    purchasePrice: '0',
    wholesalePrice: '0',
    retailPrice: '0',
    minStock: '5',
    warrantyMonths: '0',
    trackBatch: true,
    trackSerial: false,
    description: '',
  });

  const canEdit = ['super_admin', 'admin', 'director', 'manager', 'inventory', 'purchase'].includes(profile?.role || '');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const catOk = catFilter === 'All' || p.category === catFilter;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [products, search, catFilter]);

  const openNew = () => {
    setEditing(null);
    setForm({
      name: '',
      sku: `DMS-${Date.now().toString().slice(-5)}`,
      barcode: '',
      category: PRODUCT_CATEGORIES[0],
      brand: '',
      manufacturer: '',
      unit: 'Kit',
      purchasePrice: '0',
      wholesalePrice: '0',
      retailPrice: '0',
      minStock: '5',
      warrantyMonths: '0',
      trackBatch: true,
      trackSerial: false,
      description: '',
    });
    setShowModal(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      sku: p.sku,
      barcode: p.barcode || '',
      category: p.category,
      brand: p.brand || '',
      manufacturer: p.manufacturer || '',
      unit: p.unit,
      purchasePrice: String(p.purchasePricePaisa / 100),
      wholesalePrice: String((p.wholesalePricePaisa || 0) / 100),
      retailPrice: String(p.retailPricePaisa / 100),
      minStock: String(p.minStock || 0),
      warrantyMonths: String(p.warrantyMonths || 0),
      trackBatch: !!p.trackBatch,
      trackSerial: !!p.trackSerial,
      description: p.description || '',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    const now = new Date().toISOString();
    try {
      const payload = {
        companyId: COMPANY_ID,
        name: form.name.trim(),
        sku: form.sku.trim(),
        barcode: form.barcode.trim(),
        category: form.category,
        brand: form.brand.trim(),
        manufacturer: form.manufacturer.trim(),
        unit: form.unit.trim() || 'Pcs',
        purchasePricePaisa: Math.max(0, toPaisa(form.purchasePrice)),
        wholesalePricePaisa: Math.max(0, toPaisa(form.wholesalePrice)),
        retailPricePaisa: Math.max(0, toPaisa(form.retailPrice)),
        minStock: Math.max(0, Number(form.minStock) || 0),
        warrantyMonths: Math.max(0, Number(form.warrantyMonths) || 0),
        trackBatch: form.trackBatch,
        trackSerial: form.trackSerial,
        description: form.description.trim(),
        active: true,
        updatedAt: now,
        updatedBy: profile.uid,
      };
      if (editing) {
        await updateDoc(doc(db, 'products', editing.id), payload);
        await logAudit(profile, 'UPDATE_PRODUCT', 'products', editing.id, `Updated ${payload.name}`);
        notify('Product updated.', 'success');
      } else {
        const id = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        await setDoc(doc(db, 'products', id), {
          ...payload,
          currentStock: 0,
          createdAt: now,
          createdBy: profile.uid,
        });
        await logAudit(profile, 'CREATE_PRODUCT', 'products', id, `Created ${payload.name}`);
        notify('Product created. Record a purchase to add opening stock & cost.', 'success');
      }
      setShowModal(false);
      await refreshSection('products');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'products');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = (type: 'xlsx' | 'csv') => {
    const headers = ['SKU', 'Barcode', 'Name', 'Category', 'Brand', 'Unit', 'WAC Cost (BDT)', 'Retail Price (BDT)', 'Stock', 'Min Stock', 'Value (BDT)'];
    const rows = filtered.map((p) => [
      p.sku,
      p.barcode || '',
      p.name,
      p.category,
      p.brand || '',
      p.unit,
      p.purchasePricePaisa / 100,
      p.retailPricePaisa / 100,
      p.currentStock,
      p.minStock,
      (p.currentStock * p.purchasePricePaisa) / 100,
    ]);
    if (type === 'xlsx') exportToExcel('DMS-Products.xlsx', 'Products', headers, rows);
    else exportToCsv('DMS-Products.csv', headers, rows);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, barcode, brand..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="All">All Categories</option>
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            CSV
          </button>
          {canEdit && (
            <button
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0B2545] hover:bg-[#133B6B] text-white rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Product
            </button>
          )}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-3 px-4 font-medium">Product</th>
                <th className="text-left py-3 px-4 font-medium">SKU / Barcode</th>
                <th className="text-left py-3 px-4 font-medium">Category</th>
                <th className="text-right py-3 px-4 font-medium">WAC Cost</th>
                <th className="text-right py-3 px-4 font-medium">Retail Price</th>
                <th className="text-right py-3 px-4 font-medium">Stock</th>
                <th className="text-right py-3 px-4 font-medium">Value</th>
                {canEdit && <th className="text-right py-3 px-4 font-medium">Action</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900 dark:text-white">{p.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.brand || 'DMS'}{p.trackBatch ? ' · Batch Tracked' : ''}{p.trackSerial ? ' · Serial Tracked' : ''}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                    <div>{p.sku}</div>
                    {p.barcode && <div className="text-[10px]">{p.barcode}</div>}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{p.category}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{formatBDT(p.purchasePricePaisa)}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-medium">{formatBDT(p.retailPricePaisa)}</td>
                  <td className={`py-3 px-4 text-right tabular-nums font-semibold ${p.currentStock <= p.minStock ? 'text-red-600 dark:text-red-400' : 'text-[#0D9488] dark:text-teal-400'}`}>
                    {p.currentStock} {p.unit}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">{formatBDT(p.currentStock * p.purchasePricePaisa)}</td>
                  {canEdit && (
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => openEdit(p)}
                        className="p-1.5 text-slate-500 hover:text-[#0B2545] dark:hover:text-white cursor-pointer"
                        title="Edit product"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No products found. Click "Add Product" to create your first item.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold">{editing ? 'Edit Product' : 'Add New Product'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 text-slate-500 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Product Name *</label>
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">SKU / Product Code *</label>
                <input required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Barcode</label>
                <input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Category</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Unit *</label>
                <input required value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="Kit / Box / Can / Unit" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">Brand</label>
                <input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">Manufacturer</label>
                <input value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">Default Purchase Cost (BDT)</label>
                <input type="number" step="0.01" min="0" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">Retail Price (BDT) *</label>
                <input type="number" step="0.01" min="0" required value={form.retailPrice} onChange={(e) => setForm({ ...form, retailPrice: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">Wholesale Price (BDT)</label>
                <input type="number" step="0.01" min="0" value={form.wholesalePrice} onChange={(e) => setForm({ ...form, wholesalePrice: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">Minimum Stock Alert</label>
                <input type="number" min="0" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              <div>
                <label className="block font-medium mb-1">Warranty (Months)</label>
                <input type="number" min="0" value={form.warrantyMonths} onChange={(e) => setForm({ ...form, warrantyMonths: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              <div className="flex items-center gap-5 pt-5">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.trackBatch} onChange={(e) => setForm({ ...form, trackBatch: e.target.checked })} />
                  Batch / Expiry Tracked
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={form.trackSerial} onChange={(e) => setForm({ ...form, trackSerial: e.target.checked })} />
                  Serial Tracked
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Description</label>
                <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium bg-[#0B2545] text-white rounded-lg cursor-pointer disabled:opacity-60">
                {saving ? 'Saving...' : editing ? 'Update Product' : 'Create Product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
