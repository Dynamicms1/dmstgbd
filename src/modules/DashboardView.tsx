import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useErp } from '../context/ErpContext';
import { ACCOUNT_IDS } from '../constants/accounts';
import { formatBDT, todayISO } from '../utils/formatters';
import { T } from '../constants/i18n';
import { loadStarterCatalog } from '../services/erpService';
import { ArrowRight, PackagePlus } from 'lucide-react';

type RangeKey = 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'year' | 'custom';

function getDateBounds(range: RangeKey, customStart: string, customEnd: string): [string, string] {
  const today = todayISO();
  const d = new Date(today + 'T00:00:00');
  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);

  if (range === 'today') return [today, today];
  if (range === 'yesterday') {
    const y = new Date(d);
    y.setDate(y.getDate() - 1);
    return [fmt(y), fmt(y)];
  }
  if (range === 'week') {
    const w = new Date(d);
    w.setDate(w.getDate() - 6);
    return [fmt(w), today];
  }
  if (range === 'month') {
    const m = new Date(d.getFullYear(), d.getMonth(), 1);
    return [fmt(m), today];
  }
  if (range === 'last_month') {
    const s = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const e = new Date(d.getFullYear(), d.getMonth(), 0);
    return [fmt(s), fmt(e)];
  }
  if (range === 'year') {
    return [`${d.getFullYear()}-01-01`, today];
  }
  return [customStart || today, customEnd || today];
}

export function DashboardView() {
  const {
    profile,
    language,
    accounts,
    products,
    batches,
    sales,
    purchases,
    payments,
    expenses,
    customers,
    suppliers,
    settings,
    setActiveModule,
    refreshAll,
    notify,
  } = useErp();

  const tr = T[language];
  const [range, setRange] = useState<RangeKey>('month');
  const [customStart, setCustomStart] = useState(todayISO());
  const [customEnd, setCustomEnd] = useState(todayISO());
  const [loadingSeed, setLoadingSeed] = useState(false);

  const [startDate, endDate] = useMemo(
    () => getDateBounds(range, customStart, customEnd),
    [range, customStart, customEnd]
  );

  const inRange = (iso?: string) => !!iso && iso >= startDate && iso <= endDate;

  const stats = useMemo(() => {
    const postedSales = sales.filter((s) => s.status === 'posted' && inRange(s.date));
    const postedPurchases = purchases.filter((p) => p.type === 'purchase' && p.status === 'posted' && inRange(p.date));
    const custCollections = payments.filter(
      (p) => p.status === 'posted' && (p.type === 'customer_receipt' || p.type === 'customer_advance') && inRange(p.date)
    );
    const rangeExpenses = expenses.filter((e) => e.status === 'posted' && e.entryType === 'expense' && inRange(e.date));
    const rangeOtherIncome = expenses.filter((e) => e.status === 'posted' && e.entryType === 'income' && inRange(e.date));

    const salesTotal = postedSales.reduce((s, x) => s + x.grandTotalPaisa, 0);
    const cogsTotal = postedSales.reduce((s, x) => s + (x.cogsPaisa || 0), 0);
    const purchaseTotal = postedPurchases.reduce((s, x) => s + x.grandTotalPaisa, 0);
    const collectionTotal =
      custCollections.reduce((s, x) => s + x.amountPaisa, 0) +
      postedSales.reduce((s, x) => s + x.paidPaisa, 0);
    const expenseTotal = rangeExpenses.reduce((s, x) => s + x.amountPaisa, 0);
    const otherIncomeTotal = rangeOtherIncome.reduce((s, x) => s + x.amountPaisa, 0);
    const grossProfit = salesTotal - cogsTotal;
    const netProfit = grossProfit + otherIncomeTotal - expenseTotal;

    const accBal = (id: string) => accounts.find((a) => a.id === id)?.balancePaisa || 0;
    const cashBal = accBal(ACCOUNT_IDS.CASH);
    const bankBal = accounts
      .filter((a) => a.subType === 'bank')
      .reduce((s, a) => s + (a.balancePaisa || 0), 0);
    const bkashBal = accBal(ACCOUNT_IDS.BKASH);
    const nagadBal = accBal(ACCOUNT_IDS.NAGAD);

    const receivables = customers.reduce((s, c) => s + Math.max(0, c.currentBalancePaisa || 0), 0);
    const payables = suppliers.reduce((s, sp) => s + Math.max(0, sp.currentBalancePaisa || 0), 0);
    const inventoryVal = products.reduce(
      (s, p) => s + Math.max(0, p.currentStock || 0) * Math.max(0, p.purchasePricePaisa || 0),
      0
    );
    const lowStockCount = products.filter((p) => {
      if (!p.active) return false;
      const threshold = p.minStock ?? settings.lowStockThreshold;
      return threshold > 0 && p.currentStock <= threshold;
    }).length;

    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() + (settings.expiryAlertDays || 90));
    const thrISO = thresholdDate.toISOString().slice(0, 10);
    const expiringCount = batches.filter((b) => b.quantity > 0 && b.expiryDate && b.expiryDate <= thrISO).length;

    return {
      salesTotal,
      purchaseTotal,
      collectionTotal,
      expenseTotal,
      grossProfit,
      netProfit,
      cashBal,
      bankBal,
      bkashBal,
      nagadBal,
      receivables,
      payables,
      inventoryVal,
      lowStockCount,
      expiringCount,
    };
  }, [accounts, batches, customers, expenses, payments, products, purchases, sales, settings, suppliers, startDate, endDate]);

  // Compute each sale's live remaining due using FIFO allocation against the customer's real-time balance.
  // When a customer pays off their due via Money Collection Receipt, older sales are cleared first
  // so settled sales immediately show ৳0.00 on the Dashboard.
  const liveSaleDueMap = useMemo(() => {
    const map = new Map<string, number>();
    const customerMap = new Map(customers.map((c) => [c.id, c]));

    const toTimestamp = (val: unknown): number => {
      if (!val) return 0;
      if (typeof val === 'string') return Date.parse(val) || 0;
      if (typeof val === 'object' && val !== null && 'seconds' in val) {
        return Number((val as { seconds: number }).seconds) * 1000;
      }
      return 0;
    };

    const salesByCustomer = new Map<string, typeof sales>();
    for (const s of sales) {
      if (s.status !== 'posted') {
        map.set(s.id, 0);
        continue;
      }
      const list = salesByCustomer.get(s.customerId) || [];
      list.push(s);
      salesByCustomer.set(s.customerId, list);
    }

    salesByCustomer.forEach((custSales, customerId) => {
      const cust = customerMap.get(customerId);
      if (!cust) {
        // Fallback if customer record is missing: subtract posted customer receipts (oldest first)
        let creditLeft = payments
          .filter((p) => p.status === 'posted' && p.type === 'customer_receipt' && p.partyId === customerId)
          .reduce((sum, p) => sum + (p.amountPaisa || 0), 0);
        const oldestFirst = [...custSales].sort(
          (a, b) =>
            toTimestamp(a.createdAt) - toTimestamp(b.createdAt) ||
            (a.receiptNumber || '').localeCompare(b.receiptNumber || '')
        );
        for (const s of oldestFirst) {
          const origDue = Math.max(0, s.duePaisa || 0);
          const applied = Math.min(origDue, creditLeft);
          map.set(s.id, Math.max(0, origDue - applied));
          creditLeft -= applied;
        }
        return;
      }

      // Authoritative live balance: allocate from newest sale backwards (FIFO settlement)
      let remainingBalance = Math.max(0, cust.currentBalancePaisa || 0);
      const newestFirst = [...custSales].sort(
        (a, b) =>
          toTimestamp(b.createdAt) - toTimestamp(a.createdAt) ||
          (b.receiptNumber || '').localeCompare(a.receiptNumber || '')
      );
      for (const s of newestFirst) {
        const origDue = Math.max(0, s.duePaisa || 0);
        if (origDue === 0 || remainingBalance <= 0) {
          map.set(s.id, 0);
          continue;
        }
        const liveDue = Math.min(origDue, remainingBalance);
        map.set(s.id, liveDue);
        remainingBalance -= liveDue;
      }
    });

    return map;
  }, [customers, payments, sales]);

  // Daily Sales vs Purchase Trend (last 14 days)
  const trendData = useMemo(() => {
    const map: Record<string, { day: string; sales: number; purchases: number; expenses: number }> = {};
    const base = new Date(todayISO() + 'T00:00:00');
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(base);
      dt.setDate(dt.getDate() - i);
      const iso = dt.toISOString().slice(0, 10);
      map[iso] = { day: iso.slice(5), sales: 0, purchases: 0, expenses: 0 };
    }
    sales
      .filter((s) => s.status === 'posted' && map[s.date])
      .forEach((s) => { map[s.date].sales += s.grandTotalPaisa / 100; });
    purchases
      .filter((p) => p.type === 'purchase' && p.status === 'posted' && map[p.date])
      .forEach((p) => { map[p.date].purchases += p.grandTotalPaisa / 100; });
    expenses
      .filter((e) => e.status === 'posted' && e.entryType === 'expense' && map[e.date])
      .forEach((e) => { map[e.date].expenses += e.amountPaisa / 100; });
    return Object.values(map);
  }, [sales, purchases, expenses]);

  // Top Selling Products
  const topProducts = useMemo(() => {
    const totals: Record<string, { name: string; revenue: number; qty: number }> = {};
    sales
      .filter((s) => s.status === 'posted')
      .forEach((s) => {
        s.items.forEach((it) => {
          if (!totals[it.productId]) {
            totals[it.productId] = { name: it.productName.slice(0, 26), revenue: 0, qty: 0 };
          }
          totals[it.productId].revenue += it.totalPaisa / 100;
          totals[it.productId].qty += it.qty;
        });
      });
    return Object.values(totals)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [sales]);

  const handleLoadCatalog = async () => {
    if (!profile) return;
    setLoadingSeed(true);
    try {
      await loadStarterCatalog(profile);
      await refreshAll();
      notify('Starter medical catalog loaded (0 stock, 0 revenue). Record a purchase to add real stock!', 'success');
    } catch {
      notify('Failed to load starter catalog.', 'error');
    } finally {
      setLoadingSeed(false);
    }
  };

  const kpis = [
    { label: tr.todaySales, value: formatBDT(stats.salesTotal), accent: 'text-[#0B2545] dark:text-white' },
    { label: tr.todayPurchases, value: formatBDT(stats.purchaseTotal), accent: 'text-slate-900 dark:text-white' },
    { label: tr.todayCollections, value: formatBDT(stats.collectionTotal), accent: 'text-[#0D9488] dark:text-teal-400' },
    { label: tr.todayExpenses, value: formatBDT(stats.expenseTotal), accent: 'text-slate-900 dark:text-white' },
    { label: tr.grossProfit, value: formatBDT(stats.grossProfit), accent: stats.grossProfit >= 0 ? 'text-[#0D9488] dark:text-teal-400' : 'text-red-600' },
    { label: tr.netProfit, value: formatBDT(stats.netProfit), accent: stats.netProfit >= 0 ? 'text-[#0D9488] dark:text-teal-400' : 'text-red-600' },
    { label: tr.cashInHand, value: formatBDT(stats.cashBal), accent: 'text-slate-900 dark:text-white' },
    { label: tr.bankBalance, value: formatBDT(stats.bankBal), accent: 'text-slate-900 dark:text-white' },
    { label: tr.bkashBalance, value: formatBDT(stats.bkashBal), accent: 'text-slate-900 dark:text-white' },
    { label: tr.nagadBalance, value: formatBDT(stats.nagadBal), accent: 'text-slate-900 dark:text-white' },
    { label: tr.receivables, value: formatBDT(stats.receivables), accent: 'text-amber-700 dark:text-amber-400' },
    { label: tr.payables, value: formatBDT(stats.payables), accent: 'text-slate-900 dark:text-white' },
    { label: tr.inventoryValue, value: formatBDT(stats.inventoryVal), accent: 'text-[#0B2545] dark:text-white' },
    { label: tr.lowStock, value: String(stats.lowStockCount), accent: stats.lowStockCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-white' },
    { label: tr.expiringSoon, value: String(stats.expiringCount), accent: stats.expiringCount > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-white' },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            {settings.businessName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-bengali">
            {settings.addressBn} · {settings.phone1}, {settings.phone2}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs">
            {(
              [
                ['today', 'Today'],
                ['yesterday', 'Yesterday'],
                ['week', '7 Days'],
                ['month', 'This Month'],
                ['last_month', 'Last Month'],
                ['year', 'This Year'],
                ['custom', 'Custom'],
              ] as [RangeKey, string][]
            ).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setRange(k)}
                className={`px-2.5 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer ${
                  range === k
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          {range === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
              />
            </div>
          )}
        </div>
      </div>

      {/* Onboarding Banner (only when catalog is empty — NO fake statistics) */}
      {products.length === 0 && (profile?.role === 'super_admin' || profile?.role === 'admin' || profile?.role === 'manager') && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Ready to start live DMS operations
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Your Cloud Firestore database is connected with live double-entry accounts. Add your products manually or load the optional starter catalog (0 stock, 0 sales).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleLoadCatalog}
              disabled={loadingSeed}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0D9488] hover:bg-[#0F766E] text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <PackagePlus className="w-4 h-4" />
              {loadingSeed ? 'Loading...' : 'Load Starter Catalog'}
            </button>
            <button
              onClick={() => setActiveModule('purchases')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              Record Purchase
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 15 Real-Time KPI Summary Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{k.label}</div>
            <div className={`text-lg font-bold mt-1 tabular-nums tracking-tight ${k.accent}`}>
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Daily Sales, Purchases &amp; Expenses (Last 14 Days)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Live figures from posted Firestore transactions in BDT</p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 5, right: 16, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                <Tooltip
                  formatter={(v: unknown) => `৳ ${Number(v || 0).toLocaleString('en-IN')}`}
                  contentStyle={{ borderRadius: 8, fontSize: 12 }}
                />
                <Line type="monotone" dataKey="sales" name="Sales" stroke="#0D9488" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="purchases" name="Purchases" stroke="#0B2545" strokeWidth={2} dot={{ r: 2 }} />
                <Line type="monotone" dataKey="expenses" name="Expenses" stroke="#D97706" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
            Top-Selling Products
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">By total sales revenue (BDT)</p>
          {topProducts.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400 text-center">
              No posted sales yet. Record your first sale in Sales / POS.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topProducts} layout="vertical" margin={{ left: 10, right: 10 }}>
                  <XAxis type="number" tick={{ fontSize: 10 }} stroke="#64748b" />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 10 }} stroke="#64748b" />
                  <Tooltip formatter={(v: unknown) => `৳ ${Number(v || 0).toLocaleString('en-IN')}`} />
                  <Bar dataKey="revenue" fill="#0D9488" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Activity Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold">Recent Sales</h3>
            <button
              onClick={() => setActiveModule('pos')}
              className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
            >
              Open POS
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-2.5 px-4 font-medium">Receipt</th>
                  <th className="text-left py-2.5 px-4 font-medium">Customer</th>
                  <th className="text-right py-2.5 px-4 font-medium">Total</th>
                  <th className="text-right py-2.5 px-4 font-medium">Due</th>
                </tr>
              </thead>
              <tbody>
                {sales.slice(0, 6).map((s) => {
                  const liveDue = liveSaleDueMap.get(s.id) ?? 0;
                  return (
                    <tr key={s.id} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300">{s.receiptNumber}</td>
                      <td className="py-2.5 px-4 truncate max-w-[160px]">{s.customerOrg || s.customerName}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-medium">{formatBDT(s.grandTotalPaisa)}</td>
                      <td
                        className={`py-2.5 px-4 text-right tabular-nums ${
                          liveDue > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-[#0D9488] dark:text-teal-400'
                        }`}
                      >
                        {formatBDT(liveDue)}
                      </td>
                    </tr>
                  );
                })}
                {sales.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">No sales recorded yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold">Low Stock Alerts</h3>
            <button
              onClick={() => setActiveModule('inventory')}
              className="text-xs font-medium text-[#0D9488] hover:underline cursor-pointer"
            >
              Manage Stock
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-2.5 px-4 font-medium">Product</th>
                  <th className="text-left py-2.5 px-4 font-medium">SKU</th>
                  <th className="text-right py-2.5 px-4 font-medium">Stock</th>
                  <th className="text-right py-2.5 px-4 font-medium">Min</th>
                </tr>
              </thead>
              <tbody>
                {products
                  .filter((p) => {
                    if (!p.active) return false;
                    const threshold = p.minStock ?? settings.lowStockThreshold;
                    return threshold > 0 && p.currentStock <= threshold;
                  })
                  .slice(0, 6)
                  .map((p) => (
                    <tr key={p.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-2.5 px-4 truncate max-w-[180px]">{p.name}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{p.sku}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-red-600 dark:text-red-400">
                        {p.currentStock} {p.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-500">{p.minStock}</td>
                    </tr>
                  ))}
                {products.filter((p) => {
                  if (!p.active) return false;
                  const threshold = p.minStock ?? settings.lowStockThreshold;
                  return threshold > 0 && p.currentStock <= threshold;
                }).length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">All products are above minimum stock levels.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
