import React, { useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Bookmark, Minus, PackagePlus, Plus, Printer, RotateCcw, Search, Tag, Trash2, UserPlus, X } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { COMPANY_ID, db } from '../firebase';
import { Customer, LineItem, PRODUCT_CATEGORIES, Product, Sale, SplitPayment } from '../types/erp';
import { formatBDT, formatDateDDMMYYYY, newIdempotencyKey, todayISO, toPaisa } from '../utils/formatters';
import {
  createSaleTransaction,
  quickCreateProductWithStock,
  reverseSaleReturnTransaction,
  saveCustomerCustomPrices,
} from '../services/erpService';
import { CustomerPricesModal } from '../components/CustomerPricesModal';

function getCustomerUnitPrice(product: Product, customer?: Customer): number {
  const custom = customer?.customPricesPaisa?.[product.id];
  return typeof custom === 'number' && Number.isFinite(custom) && custom >= 0
    ? custom
    : product.retailPricePaisa;
}

export function PosView() {
  const {
    profile,
    settings,
    products,
    customers,
    accounts,
    sales,
    receipts,
    refreshAll,
    notify,
    setSelectedReceipt,
  } = useErp();

  const [tab, setTab] = useState<'pos' | 'history'>('pos');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [cart, setCart] = useState<LineItem[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [overallDiscount, setOverallDiscount] = useState('0');
  const [vatPercent, setVatPercent] = useState(String(settings.defaultVatPercent || 0));
  const [transport, setTransport] = useState('0');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);

  // Split payments
  const paymentAccounts = useMemo(
    () => accounts.filter((a) => a.isPaymentAccount && a.active),
    [accounts]
  );
  const [payLines, setPayLines] = useState<{ accountId: string; method: string; amount: string; reference: string }[]>([
    { accountId: 'acc-1000', method: 'Cash', amount: '', reference: '' },
  ]);

  // Quick customer add modal
  const [showQuickCust, setShowQuickCust] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcOrg, setQcOrg] = useState('');
  const [qcPhone, setQcPhone] = useState('');

  // Customer custom pricing modal & inline save state
  const [showCustomPrices, setShowCustomPrices] = useState(false);
  const [savingPriceForProd, setSavingPriceForProd] = useState<string | null>(null);

  // Quick product add modal
  const canAddProduct = ['super_admin', 'admin', 'manager', 'inventory', 'purchase'].includes(profile?.role || '');
  const [showQuickProd, setShowQuickProd] = useState(false);
  const [qpSaving, setQpSaving] = useState(false);
  const [qpForm, setQpForm] = useState({
    name: '',
    sku: `DMS-${Date.now().toString().slice(-5)}`,
    barcode: '',
    category: PRODUCT_CATEGORIES[0] as string,
    brand: '',
    unit: 'Kit',
    purchasePrice: '0',
    retailPrice: '0',
    wholesalePrice: '0',
    openingStock: '0',
    minStock: '5',
    trackBatch: true,
    trackSerial: false,
  });

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.active) return false;
      const catOk = category === 'All' || p.category === category;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [products, search, category]);

  const selectedCustomer = customers.find((c) => c.id === customerId) || customers[0];
  const selectedCustomCount = Object.keys(selectedCustomer?.customPricesPaisa || {}).length;

  const subtotalPaisa = cart.reduce((s, it) => s + it.unitPricePaisa * it.qty, 0);
  const itemDiscountPaisa = cart.reduce((s, it) => s + (it.discountPaisa || 0), 0);
  const overallDiscountPaisa = Math.max(0, toPaisa(overallDiscount));
  const totalDiscountPaisa = itemDiscountPaisa + overallDiscountPaisa;
  const taxablePaisa = Math.max(0, subtotalPaisa - totalDiscountPaisa);
  const vatPaisa = Math.round((taxablePaisa * (parseFloat(vatPercent) || 0)) / 100);
  const transportPaisa = Math.max(0, toPaisa(transport));
  const grandTotalPaisa = taxablePaisa + vatPaisa + transportPaisa;
  const paidEnteredPaisa = payLines.reduce((s, pl) => s + Math.max(0, toPaisa(pl.amount)), 0);
  const duePaisa = Math.max(0, grandTotalPaisa - Math.min(paidEnteredPaisa, grandTotalPaisa));

  const applyCustomerPricesToCart = (cust?: Customer) => {
    setCart((prev) =>
      prev.map((item) => {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod) return item;
        const unitPricePaisa = getCustomerUnitPrice(prod, cust);
        return {
          ...item,
          unitPricePaisa,
          totalPaisa: Math.max(0, unitPricePaisa * item.qty - (item.discountPaisa || 0)),
        };
      })
    );
  };

  const handleCustomerChange = (nextId: string) => {
    setCustomerId(nextId);
    const nextCust = customers.find((c) => c.id === nextId);
    applyCustomerPricesToCart(nextCust);
  };

  const addToCart = (prodId: string) => {
    const p = products.find((x) => x.id === prodId);
    if (!p) return;
    if (p.currentStock <= 0) {
      notify(`${p.name} is out of stock. Record a purchase or add opening stock first.`, 'error');
      return;
    }
    const unitPricePaisa = getCustomerUnitPrice(p, selectedCustomer);
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.productId === p.id);
      if (idx >= 0) {
        if (prev[idx].qty + 1 > p.currentStock) {
          notify(`Only ${p.currentStock} ${p.unit} available in stock.`, 'error');
          return prev;
        }
        const copy = [...prev];
        const qty = copy[idx].qty + 1;
        copy[idx] = {
          ...copy[idx],
          qty,
          totalPaisa: copy[idx].unitPricePaisa * qty - copy[idx].discountPaisa,
        };
        return copy;
      }
      return [
        ...prev,
        {
          productId: p.id,
          productName: p.name,
          sku: p.sku,
          unit: p.unit,
          qty: 1,
          unitPricePaisa,
          unitCostPaisa: p.purchasePricePaisa,
          discountPaisa: 0,
          totalPaisa: unitPricePaisa,
          batchNumber: '',
          serialNumber: '',
        },
      ];
    });
  };

  const updateCartItem = (idx: number, patch: Partial<LineItem>) => {
    setCart((prev) => {
      const copy = [...prev];
      const next = { ...copy[idx], ...patch };
      const prod = products.find((p) => p.id === next.productId);
      if (prod && next.qty > prod.currentStock) {
        notify(`Max available stock: ${prod.currentStock}`, 'error');
        next.qty = prod.currentStock;
      }
      if (next.qty < 1) next.qty = 1;
      next.totalPaisa = Math.max(0, next.unitPricePaisa * next.qty - (next.discountPaisa || 0));
      copy[idx] = next;
      return copy;
    });
  };

  const handleQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const now = new Date().toISOString();
    const id = `cust-${Date.now()}`;
    await setDoc(doc(db, 'customers', id), {
      companyId: COMPANY_ID,
      code: `CUS-${Date.now().toString().slice(-4)}`,
      name: qcName.trim(),
      orgName: qcOrg.trim(),
      customerType: 'clinic',
      phone: qcPhone.trim(),
      openingBalancePaisa: 0,
      currentBalancePaisa: 0,
      creditLimitPaisa: 0,
      paymentTerms: 'Cash',
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: profile.uid,
    });
    await refreshAll();
    setCustomerId(id);
    setShowQuickCust(false);
    setQcName('');
    setQcOrg('');
    setQcPhone('');
    notify('Customer created and selected.', 'success');
  };

  const openQuickProductModal = () => {
    setQpForm({
      name: '',
      sku: `DMS-${Date.now().toString().slice(-5)}`,
      barcode: '',
      category: PRODUCT_CATEGORIES[0],
      brand: '',
      unit: 'Kit',
      purchasePrice: '0',
      retailPrice: '0',
      wholesalePrice: '0',
      openingStock: '0',
      minStock: '5',
      trackBatch: true,
      trackSerial: false,
    });
    setShowQuickProd(true);
  };

  const handleQuickProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setQpSaving(true);
    try {
      const openingStock = Math.max(0, Math.round(Number(qpForm.openingStock) || 0));
      const created = await quickCreateProductWithStock({
        user: profile,
        name: qpForm.name,
        sku: qpForm.sku,
        barcode: qpForm.barcode,
        category: qpForm.category,
        brand: qpForm.brand,
        unit: qpForm.unit,
        purchasePricePaisa: Math.max(0, toPaisa(qpForm.purchasePrice)),
        retailPricePaisa: Math.max(0, toPaisa(qpForm.retailPrice)),
        wholesalePricePaisa: Math.max(0, toPaisa(qpForm.wholesalePrice)),
        openingStock,
        minStock: Math.max(0, Number(qpForm.minStock) || 5),
        trackBatch: qpForm.trackBatch,
        trackSerial: qpForm.trackSerial,
      });
      await refreshAll();
      setShowQuickProd(false);
      notify(
        `Product "${created.name}" added${openingStock > 0 ? ` with ${openingStock} ${created.unit} stock.` : '.'}`,
        'success'
      );
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Failed to create product.';
      if (msg.startsWith('{')) {
        try {
          const parsed = JSON.parse(msg);
          if (parsed?.error) msg = parsed.error;
        } catch {
          // keep original
        }
      }
      notify(msg, 'error');
    } finally {
      setQpSaving(false);
    }
  };

  const handleSaveInlineCustomerPrice = async (productId: string, pricePaisa: number) => {
    if (!profile || !selectedCustomer) return;
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setSavingPriceForProd(productId);
    try {
      const nextMap: Record<string, number> = { ...(selectedCustomer.customPricesPaisa || {}) };
      if (pricePaisa === prod.retailPricePaisa) {
        delete nextMap[productId];
      } else {
        nextMap[productId] = pricePaisa;
      }
      await saveCustomerCustomPrices(profile, selectedCustomer, nextMap);
      await refreshAll();
      notify(
        pricePaisa === prod.retailPricePaisa
          ? `Reset ${prod.name} to regular price for ${selectedCustomer.orgName || selectedCustomer.name}.`
          : `Saved ${formatBDT(pricePaisa)} for ${selectedCustomer.orgName || selectedCustomer.name}.`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save customer price.', 'error');
    } finally {
      setSavingPriceForProd(null);
    }
  };

  const handleCheckout = async () => {
    if (!profile) return;
    if (!selectedCustomer) return notify('Please select or create a customer.', 'error');
    if (cart.length === 0) return notify('Add at least one product to the cart.', 'error');
    setBusy(true);
    try {
      const paymentsPayload: SplitPayment[] = payLines
        .filter((pl) => toPaisa(pl.amount) > 0)
        .map((pl) => {
          const acc = paymentAccounts.find((a) => a.id === pl.accountId);
          return {
            accountId: pl.accountId,
            accountName: acc?.name || 'Cash in Hand',
            method: pl.method,
            amountPaisa: toPaisa(pl.amount),
            reference: pl.reference.trim(),
          };
        });

      const { sale, receipt } = await createSaleTransaction({
        user: profile,
        settings,
        date,
        customer: selectedCustomer,
        items: cart,
        overallDiscountPaisa,
        vatPaisa,
        transportPaisa,
        payments: paymentsPayload,
        remarks,
        idempotencyKey: newIdempotencyKey('sale'),
      });

      setCart([]);
      setOverallDiscount('0');
      setTransport('0');
      setRemarks('');
      setPayLines([{ accountId: 'acc-1000', method: 'Cash', amount: '', reference: '' }]);
      await refreshAll();
      setSelectedReceipt(receipt);
      notify(`Sale ${sale.invoiceNumber} posted with Receipt ${receipt.receiptNumber}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReturn = async (sale: Sale) => {
    if (!profile) return;
    if (!window.confirm(`Process sales return and accounting reversal for ${sale.invoiceNumber}?`)) return;
    try {
      await reverseSaleReturnTransaction(profile, sale);
      await refreshAll();
      notify(`Sales return processed for ${sale.invoiceNumber}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Return failed.', 'error');
    }
  };

  const fillFullCash = () => {
    setPayLines([{ accountId: payLines[0]?.accountId || 'acc-1000', method: payLines[0]?.method || 'Cash', amount: (grandTotalPaisa / 100).toFixed(2), reference: '' }]);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs w-fit">
        <button
          onClick={() => setTab('pos')}
          className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${tab === 'pos' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
        >
          New Sale (POS)
        </button>
        <button
          onClick={() => setTab('history')}
          className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${tab === 'history' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}
        >
          Sales History ({sales.length})
        </button>
      </div>

      {tab === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Product Catalog */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      const exact = products.find((p) => p.barcode === search.trim() || p.sku.toLowerCase() === search.trim().toLowerCase());
                      if (exact) {
                        addToCart(exact.id);
                        setSearch('');
                      }
                    }
                  }}
                  placeholder="Scan barcode or search product name / SKU..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="All">All Categories</option>
                {PRODUCT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {canAddProduct && (
                <button
                  type="button"
                  onClick={openQuickProductModal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0B2545] hover:bg-[#133B6B] text-white rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <PackagePlus className="w-3.5 h-3.5" /> Quick Add
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredProducts.map((p) => {
                const effectivePrice = getCustomerUnitPrice(p, selectedCustomer);
                const hasCustomPrice = effectivePrice !== p.retailPricePaisa;
                return (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p.id)}
                    className={`text-left p-3.5 bg-white dark:bg-slate-900 border rounded-xl transition-colors cursor-pointer ${
                      hasCustomPrice
                        ? 'border-[#0D9488]/60 hover:border-[#0D9488]'
                        : 'border-slate-200 dark:border-slate-800 hover:border-[#0D9488]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium text-xs text-slate-900 dark:text-white line-clamp-2">{p.name}</div>
                      {hasCustomPrice && (
                        <span className="shrink-0 text-[10px] font-medium text-[#0D9488] dark:text-teal-300 inline-flex items-center gap-0.5">
                          <Tag className="w-2.5 h-2.5" /> Rate
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 font-mono">{p.sku}</div>
                    <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs tabular-nums">
                      <div className="flex items-baseline gap-1.5">
                        <span className={`font-bold ${hasCustomPrice ? 'text-[#0D9488] dark:text-teal-300' : 'text-[#0B2545] dark:text-white'}`}>
                          {formatBDT(effectivePrice)}
                        </span>
                        {hasCustomPrice && (
                          <span className="text-[10px] text-slate-400 line-through">
                            {formatBDT(p.retailPricePaisa)}
                          </span>
                        )}
                      </div>
                      <span className={p.currentStock > 0 ? 'text-[#0D9488] font-medium' : 'text-red-600 font-medium'}>
                        {p.currentStock} {p.unit}
                      </span>
                    </div>
                  </button>
                );
              })}
              {filteredProducts.length === 0 && (
                <div className="sm:col-span-2 py-12 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                  No matching products found.
                </div>
              )}
            </div>
          </div>

          {/* Right: Cart & Checkout */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 sticky top-18">
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label className="font-medium">Customer *</label>
                <div className="flex items-center gap-3">
                  {selectedCustomer && (
                    <button
                      type="button"
                      onClick={() => setShowCustomPrices(true)}
                      className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-[#0D9488] dark:hover:text-teal-300 font-medium hover:underline cursor-pointer"
                      title="Set custom product prices for this customer"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      Prices{selectedCustomCount > 0 ? ` (${selectedCustomCount})` : ''}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowQuickCust(true)}
                    className="inline-flex items-center gap-1 text-[#0D9488] font-medium hover:underline cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Quick Add
                  </button>
                </div>
              </div>
              <select
                value={selectedCustomer?.id || ''}
                onChange={(e) => handleCustomerChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {customers.length === 0 && <option value="">No customers yet</option>}
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.orgName ? `${c.orgName} — ` : ''}{c.name} ({c.phone})
                  </option>
                ))}
              </select>
              {selectedCustomer && (
                <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>Previous Due: {formatBDT(selectedCustomer.currentBalancePaisa)}</span>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="bg-transparent border-b border-slate-300 dark:border-slate-700 text-xs" />
                </div>
              )}
            </div>

            {/* Cart Items */}
            <div className="border-t border-b border-slate-200 dark:border-slate-800 py-3 space-y-2.5 max-h-64 overflow-y-auto">
              {cart.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">Select products to add to invoice</div>
              ) : (
                cart.map((it, idx) => {
                  const prod = products.find((p) => p.id === it.productId);
                  const regPrice = prod?.retailPricePaisa ?? it.unitPricePaisa;
                  const savedCustom = selectedCustomer?.customPricesPaisa?.[it.productId];
                  const activeCustomerRate =
                    typeof savedCustom === 'number' && Number.isFinite(savedCustom) ? savedCustom : regPrice;
                  const isCustomSaved = typeof savedCustom === 'number' && it.unitPricePaisa === savedCustom && savedCustom !== regPrice;
                  const isModified = !!selectedCustomer && it.unitPricePaisa !== activeCustomerRate;
                  const custLabel = selectedCustomer?.orgName || selectedCustomer?.name || 'customer';

                  return (
                    <div key={it.productId} className="text-xs space-y-1.5 pb-2 border-b border-slate-100 dark:border-slate-800 last:border-b-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-medium text-slate-900 dark:text-white leading-snug">{it.productName}</div>
                        <button onClick={() => setCart(cart.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-red-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 tabular-nums">
                        <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-700 rounded-md">
                          <button onClick={() => updateCartItem(idx, { qty: it.qty - 1 })} className="p-1 cursor-pointer"><Minus className="w-3 h-3" /></button>
                          <span className="px-2 font-medium">{it.qty}</span>
                          <button onClick={() => updateCartItem(idx, { qty: it.qty + 1 })} className="p-1 cursor-pointer"><Plus className="w-3 h-3" /></button>
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          value={it.unitPricePaisa / 100}
                          onChange={(e) => updateCartItem(idx, { unitPricePaisa: Math.max(0, toPaisa(e.target.value)) })}
                          className={`w-24 px-2 py-1 text-right border rounded bg-white dark:bg-slate-950 ${
                            isCustomSaved
                              ? 'border-[#0D9488] text-[#0D9488] dark:text-teal-300 font-semibold'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                          title="Unit price (BDT)"
                        />
                        <span className="font-semibold w-24 text-right">{formatBDT(it.totalPaisa)}</span>
                      </div>
                      {(isCustomSaved || isModified) && selectedCustomer && (
                        <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
                          <span className="text-slate-400">
                            {isCustomSaved
                              ? `Custom rate · Reg ${formatBDT(regPrice)}`
                              : `Reg ${formatBDT(regPrice)}`}
                          </span>
                          {isModified && (
                            <button
                              type="button"
                              disabled={savingPriceForProd === it.productId}
                              onClick={() => handleSaveInlineCustomerPrice(it.productId, it.unitPricePaisa)}
                              className="inline-flex items-center gap-1 text-[#0D9488] dark:text-teal-300 hover:underline font-medium cursor-pointer disabled:opacity-50"
                            >
                              <Bookmark className="w-2.5 h-2.5" />
                              {savingPriceForProd === it.productId
                                ? 'Saving...'
                                : it.unitPricePaisa === regPrice
                                ? `Reset rate for ${custLabel.slice(0, 18)}`
                                : `Save ${formatBDT(it.unitPricePaisa)} for ${custLabel.slice(0, 18)}`}
                            </button>
                          )}
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          placeholder="Batch No (opt)"
                          value={it.batchNumber || ''}
                          onChange={(e) => updateCartItem(idx, { batchNumber: e.target.value })}
                          className="px-2 py-1 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded bg-transparent"
                        />
                        <input
                          placeholder="Serial No (opt)"
                          value={it.serialNumber || ''}
                          onChange={(e) => updateCartItem(idx, { serialNumber: e.target.value })}
                          className="px-2 py-1 text-[11px] font-mono border border-slate-200 dark:border-slate-700 rounded bg-transparent"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Adjustments */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Discount (৳)</label>
                <input type="number" step="0.01" min="0" value={overallDiscount} onChange={(e) => setOverallDiscount(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">VAT (%)</label>
                <input type="number" step="0.1" min="0" value={vatPercent} onChange={(e) => setVatPercent(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Transport (৳)</label>
                <input type="number" step="0.01" min="0" value={transport} onChange={(e) => setTransport(e.target.value)} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
            </div>

            {/* Totals */}
            <div className="space-y-1 text-xs tabular-nums bg-slate-50 dark:bg-slate-950 p-3 rounded-lg">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{formatBDT(subtotalPaisa)}</span></div>
              {totalDiscountPaisa > 0 && <div className="flex justify-between text-slate-600"><span>Discount</span><span>-{formatBDT(totalDiscountPaisa)}</span></div>}
              {vatPaisa > 0 && <div className="flex justify-between text-slate-600"><span>VAT</span><span>{formatBDT(vatPaisa)}</span></div>}
              {transportPaisa > 0 && <div className="flex justify-between text-slate-600"><span>Transport</span><span>{formatBDT(transportPaisa)}</span></div>}
              <div className="flex justify-between text-sm font-bold text-[#0B2545] dark:text-white pt-1.5 border-t border-slate-200 dark:border-slate-800">
                <span>Grand Total</span><span>{formatBDT(grandTotalPaisa)}</span>
              </div>
            </div>

            {/* Payment Split */}
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium">Payments</span>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={fillFullCash} className="text-[#0D9488] hover:underline font-medium cursor-pointer">Full Paid</button>
                  <button
                    type="button"
                    onClick={() => setPayLines([...payLines, { accountId: 'acc-1020', method: 'bKash', amount: '', reference: '' }])}
                    className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                  >
                    + Split
                  </button>
                </div>
              </div>
              {payLines.map((pl, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5">
                  <select
                    value={pl.accountId}
                    onChange={(e) => {
                      const copy = [...payLines];
                      const acc = paymentAccounts.find((a) => a.id === e.target.value);
                      copy[idx] = { ...copy[idx], accountId: e.target.value, method: acc?.provider || acc?.name || 'Cash' };
                      setPayLines(copy);
                    }}
                    className="col-span-5 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {paymentAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Amount"
                    value={pl.amount}
                    onChange={(e) => {
                      const copy = [...payLines];
                      copy[idx].amount = e.target.value;
                      setPayLines(copy);
                    }}
                    className="col-span-4 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                  />
                  <input
                    placeholder="Ref"
                    value={pl.reference}
                    onChange={(e) => {
                      const copy = [...payLines];
                      copy[idx].reference = e.target.value;
                      setPayLines(copy);
                    }}
                    className="col-span-3 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ))}
              <div className="flex justify-between text-xs font-semibold tabular-nums pt-1">
                <span className="text-[#0D9488]">Paid: {formatBDT(Math.min(paidEnteredPaisa, grandTotalPaisa))}</span>
                <span className="text-amber-700 dark:text-amber-400">Due: {formatBDT(duePaisa)}</span>
              </div>
            </div>

            <button
              onClick={handleCheckout}
              disabled={busy || cart.length === 0 || !selectedCustomer}
              className="w-full py-2.5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Posting Sale & Journal...' : 'Confirm Sale & Print Receipt'}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-3 px-4 font-medium">Date</th>
                  <th className="text-left py-3 px-4 font-medium">Invoice / Receipt</th>
                  <th className="text-left py-3 px-4 font-medium">Customer</th>
                  <th className="text-right py-3 px-4 font-medium">Grand Total</th>
                  <th className="text-right py-3 px-4 font-medium">Paid</th>
                  <th className="text-right py-3 px-4 font-medium">Due</th>
                  <th className="text-left py-3 px-4 font-medium">Status</th>
                  <th className="text-right py-3 px-4 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-3 px-4 tabular-nums">{formatDateDDMMYYYY(s.date)}</td>
                    <td className="py-3 px-4 font-mono">
                      <div className="font-semibold">{s.receiptNumber}</div>
                      <div className="text-[10px] text-slate-500">{s.invoiceNumber}</div>
                    </td>
                    <td className="py-3 px-4">{s.customerOrg || s.customerName}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">{formatBDT(s.grandTotalPaisa)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-[#0D9488]">{formatBDT(s.paidPaisa)}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-amber-700">{formatBDT(s.duePaisa)}</td>
                    <td className="py-3 px-4 capitalize text-slate-600">{s.status}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => {
                          const r = receipts.find((x) => x.id === s.receiptId || x.receiptNumber === s.receiptNumber);
                          if (r) setSelectedReceipt(r);
                          else notify('Receipt record not loaded yet.', 'info');
                        }}
                        className="inline-flex items-center gap-1 text-[#0B2545] dark:text-teal-300 hover:underline font-medium cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Receipt
                      </button>
                      {s.status === 'posted' && ['super_admin', 'admin', 'manager'].includes(profile?.role || '') && (
                        <button
                          onClick={() => handleReturn(s)}
                          className="inline-flex items-center gap-1 text-red-600 hover:underline font-medium cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Return
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {sales.length === 0 && (
                  <tr><td colSpan={8} className="py-10 text-center text-slate-400">No sales invoices recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Quick Customer Modal */}
      {showQuickCust && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleQuickCustomer} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-sm p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold">Quick Add Customer</h3>
            <input required placeholder="Contact / Customer Name *" value={qcName} onChange={(e) => setQcName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Hospital / Diagnostic Center Name" value={qcOrg} onChange={(e) => setQcOrg(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required placeholder="Mobile Number *" value={qcPhone} onChange={(e) => setQcPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowQuickCust(false)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" className="px-3 py-1.5 bg-[#0D9488] text-white rounded-lg cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Product Modal */}
      {showQuickProd && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleQuickProduct}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-5 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <PackagePlus className="w-4 h-4 text-[#0D9488]" />
                Quick Add Product
              </h3>
              <button type="button" onClick={() => setShowQuickProd(false)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Product Name *</label>
                <input
                  required
                  value={qpForm.name}
                  onChange={(e) => setQpForm({ ...qpForm, name: e.target.value })}
                  placeholder="e.g., TSH Reagent Kit"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">SKU / Code *</label>
                <input
                  required
                  value={qpForm.sku}
                  onChange={(e) => setQpForm({ ...qpForm, sku: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Barcode</label>
                <input
                  value={qpForm.barcode}
                  onChange={(e) => setQpForm({ ...qpForm, barcode: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Category</label>
                <select
                  value={qpForm.category}
                  onChange={(e) => setQpForm({ ...qpForm, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Unit *</label>
                <input
                  required
                  value={qpForm.unit}
                  onChange={(e) => setQpForm({ ...qpForm, unit: e.target.value })}
                  placeholder="Kit / Box / Pcs"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Purchase Cost (৳)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={qpForm.purchasePrice}
                  onChange={(e) => setQpForm({ ...qpForm, purchasePrice: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Regular Selling Price (৳) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={qpForm.retailPrice}
                  onChange={(e) => setQpForm({ ...qpForm, retailPrice: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Opening Stock (Qty)</label>
                <input
                  type="number"
                  min="0"
                  value={qpForm.openingStock}
                  onChange={(e) => setQpForm({ ...qpForm, openingStock: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Brand</label>
                <input
                  value={qpForm.brand}
                  onChange={(e) => setQpForm({ ...qpForm, brand: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2 flex items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={qpForm.trackBatch} onChange={(e) => setQpForm({ ...qpForm, trackBatch: e.target.checked })} />
                  Batch / Expiry Tracked
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={qpForm.trackSerial} onChange={(e) => setQpForm({ ...qpForm, trackSerial: e.target.checked })} />
                  Serial Tracked
                </label>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Opening stock greater than 0 posts a balanced entry (Dr Inventory / Cr Owner Capital) so it is ready to sell immediately.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setShowQuickProd(false)} className="px-3.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={qpSaving} className="px-4 py-2 bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60">
                {qpSaving ? 'Saving...' : 'Add Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Special Prices Modal */}
      {showCustomPrices && selectedCustomer && profile && (
        <CustomerPricesModal
          customer={selectedCustomer}
          products={products}
          user={profile}
          onClose={() => setShowCustomPrices(false)}
          onSaved={async (updatedMap) => {
            await refreshAll();
            applyCustomerPricesToCart({ ...selectedCustomer, customPricesPaisa: updatedMap });
          }}
          notify={notify}
        />
      )}
    </div>
  );
}
