import React, { useMemo, useState } from 'react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { Download, RotateCcw, X } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { COMPANY_ID, db } from '../firebase';
import { ROLE_LABELS } from '../constants/accounts';
import { UserRole } from '../types/erp';
import { formatBDT, formatDateDDMMYYYY, formatDateTimeDDMMYYYY, todayISO } from '../utils/formatters';
import { exportTableToPdf, exportToCsv, exportToExcel } from '../utils/exporters';
import { resetDemoDataForLiveLaunch } from '../services/erpService';
import { recordSecurityActivity } from '../services/userManagementService';

export function ReportsView() {
  const { sales, purchases, products, customers, suppliers, journals, accounts, profile, hasPermission, notify } = useErp();
  const canExport = hasPermission('reports.export');

  const guardExport = (reportTitle: string, fn: () => void) => {
    if (!canExport) {
      return notify('Export blocked: you do not have reports.export permission.', 'error');
    }
    fn();
    if (profile) {
      recordSecurityActivity({
        actor: profile,
        action: 'report_export',
        module: 'reports',
        recordId: reportTitle.toLowerCase().replace(/\s+/g, '_'),
        summary: `Exported ${reportTitle}`,
      });
    }
  };

  const reportCards = [
    {
      title: 'Sales Report',
      desc: `${sales.length} invoices posted`,
      onExcel: () =>
        exportToExcel(
          'DMS-Sales-Report.xlsx',
          'Sales',
          ['Date', 'Invoice', 'Receipt', 'Customer', 'Total (BDT)', 'Paid (BDT)', 'Due (BDT)', 'COGS (BDT)', 'Status'],
          sales.map((s) => [formatDateDDMMYYYY(s.date), s.invoiceNumber, s.receiptNumber, s.customerName, s.grandTotalPaisa / 100, s.paidPaisa / 100, s.duePaisa / 100, s.cogsPaisa / 100, s.status])
        ),
      onPdf: () =>
        exportTableToPdf(
          'Sales Report',
          `Generated ${formatDateDDMMYYYY(todayISO())}`,
          ['Date', 'Receipt', 'Customer', 'Total', 'Paid', 'Due'],
          sales.map((s) => [formatDateDDMMYYYY(s.date), s.receiptNumber, s.customerName, formatBDT(s.grandTotalPaisa, false), formatBDT(s.paidPaisa, false), formatBDT(s.duePaisa, false)]),
          'DMS-Sales-Report.pdf'
        ),
      onCsv: () =>
        exportToCsv(
          'DMS-Sales-Report.csv',
          ['Date', 'Invoice', 'Receipt', 'Customer', 'Total', 'Paid', 'Due'],
          sales.map((s) => [s.date, s.invoiceNumber, s.receiptNumber, s.customerName, s.grandTotalPaisa / 100, s.paidPaisa / 100, s.duePaisa / 100])
        ),
    },
    {
      title: 'Purchase Report',
      desc: `${purchases.length} records`,
      onExcel: () =>
        exportToExcel(
          'DMS-Purchase-Report.xlsx',
          'Purchases',
          ['Date', 'Invoice', 'Type', 'Supplier', 'Grand Total (BDT)', 'Paid (BDT)', 'Due (BDT)'],
          purchases.map((p) => [formatDateDDMMYYYY(p.date), p.invoiceNumber, p.type, p.supplierName, p.grandTotalPaisa / 100, p.paidPaisa / 100, p.duePaisa / 100])
        ),
      onPdf: () =>
        exportTableToPdf(
          'Purchase Report',
          `Generated ${formatDateDDMMYYYY(todayISO())}`,
          ['Date', 'Invoice', 'Supplier', 'Total', 'Paid', 'Due'],
          purchases.map((p) => [formatDateDDMMYYYY(p.date), p.invoiceNumber, p.supplierName, formatBDT(p.grandTotalPaisa, false), formatBDT(p.paidPaisa, false), formatBDT(p.duePaisa, false)]),
          'DMS-Purchase-Report.pdf'
        ),
      onCsv: () =>
        exportToCsv(
          'DMS-Purchase-Report.csv',
          ['Date', 'Invoice', 'Supplier', 'Total', 'Paid', 'Due'],
          purchases.map((p) => [p.date, p.invoiceNumber, p.supplierName, p.grandTotalPaisa / 100, p.paidPaisa / 100, p.duePaisa / 100])
        ),
    },
    {
      title: 'Inventory Valuation (WAC)',
      desc: `${products.length} products`,
      onExcel: () =>
        exportToExcel(
          'DMS-Inventory-Valuation.xlsx',
          'Inventory',
          ['SKU', 'Name', 'Category', 'Stock', 'WAC Cost (BDT)', 'Retail (BDT)', 'Total Value (BDT)'],
          products.map((p) => [p.sku, p.name, p.category, p.currentStock, p.purchasePricePaisa / 100, p.retailPricePaisa / 100, (p.currentStock * p.purchasePricePaisa) / 100])
        ),
      onPdf: () =>
        exportTableToPdf(
          'Inventory Valuation Report',
          `Weighted Average Cost — ${formatDateDDMMYYYY(todayISO())}`,
          ['SKU', 'Product', 'Stock', 'WAC Cost', 'Total Value'],
          products.map((p) => [p.sku, p.name, `${p.currentStock} ${p.unit}`, formatBDT(p.purchasePricePaisa, false), formatBDT(p.currentStock * p.purchasePricePaisa, false)]),
          'DMS-Inventory-Valuation.pdf'
        ),
      onCsv: () =>
        exportToCsv(
          'DMS-Inventory-Valuation.csv',
          ['SKU', 'Name', 'Stock', 'WAC Cost', 'Value'],
          products.map((p) => [p.sku, p.name, p.currentStock, p.purchasePricePaisa / 100, (p.currentStock * p.purchasePricePaisa) / 100])
        ),
    },
    {
      title: 'Receivables & Payables Aging',
      desc: `${customers.length} customers · ${suppliers.length} suppliers`,
      onExcel: () =>
        exportToExcel(
          'DMS-Receivables.xlsx',
          'Receivables',
          ['Code', 'Customer', 'Org', 'Phone', 'Due Balance (BDT)'],
          customers.map((c) => [c.code, c.name, c.orgName || '', c.phone, c.currentBalancePaisa / 100])
        ),
      onPdf: () =>
        exportTableToPdf(
          'Customer Receivables Statement',
          `As of ${formatDateDDMMYYYY(todayISO())}`,
          ['Code', 'Customer', 'Phone', 'Due (BDT)'],
          customers.map((c) => [c.code, c.orgName || c.name, c.phone, formatBDT(c.currentBalancePaisa, false)]),
          'DMS-Receivables.pdf'
        ),
      onCsv: () =>
        exportToCsv(
          'DMS-Receivables.csv',
          ['Code', 'Customer', 'Phone', 'Due'],
          customers.map((c) => [c.code, c.name, c.phone, c.currentBalancePaisa / 100])
        ),
    },
    {
      title: 'Journal Register & Trial Balance',
      desc: `${journals.length} journal entries · ${accounts.length} GL accounts`,
      onExcel: () =>
        exportToExcel(
          'DMS-Journal-Register.xlsx',
          'Journals',
          ['Date', 'Entry No', 'Type', 'Description', 'Debit (BDT)', 'Credit (BDT)', 'Status'],
          journals.map((j) => [formatDateDDMMYYYY(j.date), j.entryNumber, j.referenceType, j.description, j.totalDebitPaisa / 100, j.totalCreditPaisa / 100, j.status])
        ),
      onPdf: () =>
        exportTableToPdf(
          'Journal Register',
          `Double-Entry Audit Log — ${formatDateDDMMYYYY(todayISO())}`,
          ['Date', 'Entry No', 'Type', 'Debit', 'Credit', 'Status'],
          journals.map((j) => [formatDateDDMMYYYY(j.date), j.entryNumber, j.referenceType, formatBDT(j.totalDebitPaisa, false), formatBDT(j.totalCreditPaisa, false), j.status]),
          'DMS-Journal-Register.pdf'
        ),
      onCsv: () =>
        exportToCsv(
          'DMS-Journal-Register.csv',
          ['Date', 'Entry No', 'Type', 'Description', 'Debit', 'Credit'],
          journals.map((j) => [j.date, j.entryNumber, j.referenceType, j.description, j.totalDebitPaisa / 100, j.totalCreditPaisa / 100])
        ),
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {reportCards.map((rc) => (
        <div key={rc.title} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{rc.title}</h3>
            <p className="text-xs text-slate-500 mt-1">{rc.desc}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button onClick={() => guardExport(`${rc.title} PDF`, rc.onPdf)} className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0B2545] text-white rounded-lg cursor-pointer">
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
            <button onClick={() => guardExport(`${rc.title} Excel`, rc.onExcel)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              Excel
            </button>
            <button onClick={() => guardExport(`${rc.title} CSV`, rc.onCsv)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              CSV
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function NotificationsView() {
  const { products, batches, customers, machines, settings } = useErp();

  const alerts = useMemo(() => {
    const out: { level: 'high' | 'medium'; title: string; detail: string }[] = [];
    const today = todayISO();
    const expLimit = new Date();
    expLimit.setDate(expLimit.getDate() + (settings.expiryAlertDays || 90));
    const expISO = expLimit.toISOString().slice(0, 10);

    products
      .filter((p) => {
        if (!p.active) return false;
        const threshold = p.minStock ?? settings.lowStockThreshold;
        return threshold > 0 && p.currentStock <= threshold;
      })
      .forEach((p) => {
        out.push({ level: p.currentStock === 0 ? 'high' : 'medium', title: `Low Stock: ${p.name}`, detail: `Current: ${p.currentStock} ${p.unit} (Min: ${p.minStock})` });
      });

    batches
      .filter((b) => b.quantity > 0 && b.expiryDate && b.expiryDate <= expISO)
      .forEach((b) => {
        out.push({ level: b.expiryDate! < today ? 'high' : 'medium', title: `${b.expiryDate! < today ? 'Expired' : 'Near Expiry'}: ${b.productName}`, detail: `Batch ${b.batchNumber} · Qty ${b.quantity} · Exp ${formatDateDDMMYYYY(b.expiryDate)}` });
      });

    customers
      .filter((c) => c.currentBalancePaisa > 0)
      .forEach((c) => {
        out.push({ level: 'medium', title: `Customer Due: ${c.orgName || c.name}`, detail: `Outstanding balance: ${formatBDT(c.currentBalancePaisa)} · Tel: ${c.phone}` });
      });

    machines
      .filter((m) => m.nextServiceDate && m.nextServiceDate <= expISO)
      .forEach((m) => {
        out.push({ level: 'medium', title: `Service Due: ${m.machineName}`, detail: `SN ${m.serialNumber} (${m.customerName}) · Scheduled ${formatDateDDMMYYYY(m.nextServiceDate)}` });
      });

    return out;
  }, [products, batches, customers, machines, settings]);

  return (
    <div className="space-y-3">
      {alerts.map((a, idx) => (
        <div key={idx} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between gap-4 text-xs">
          <div>
            <div className={`font-semibold ${a.level === 'high' ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
              {a.title}
            </div>
            <div className="text-slate-500 mt-0.5 tabular-nums">{a.detail}</div>
          </div>
          <span className="text-[11px] text-slate-400 uppercase font-medium">{a.level === 'high' ? 'Urgent' : 'Reminder'}</span>
        </div>
      ))}
      {alerts.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-400">
          All stock, batch expiries, receivables, and machine warranties are in good standing.
        </div>
      )}
    </div>
  );
}

export function UsersView() {
  const { users, profile, refreshSection, notify } = useErp();

  const updateRole = async (uid: string, role: UserRole) => {
    try {
      await updateDoc(doc(db, 'users', uid), { role, updatedAt: new Date().toISOString() });
      await refreshSection('users');
      notify('User role updated.', 'success');
    } catch {
      notify('Permission denied or update failed.', 'error');
    }
  };

  const toggleActive = async (uid: string, current: boolean) => {
    try {
      await updateDoc(doc(db, 'users', uid), { active: !current, updatedAt: new Date().toISOString() });
      await refreshSection('users');
      notify(`User ${!current ? 'activated' : 'deactivated'}.`, 'success');
    } catch {
      notify('Update failed.', 'error');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
        User Management &amp; Role-Based Access Control
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="text-left py-3 px-4">User</th>
              <th className="text-left py-3 px-4">Email</th>
              <th className="text-left py-3 px-4">Role</th>
              <th className="text-left py-3 px-4">Last Login</th>
              <th className="text-left py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.uid} className="border-t border-slate-100 dark:border-slate-800">
                <td className="py-3 px-4 font-medium">{u.displayName}</td>
                <td className="py-3 px-4 font-mono text-slate-600">{u.email}</td>
                <td className="py-3 px-4">
                  <select
                    disabled={profile?.role !== 'super_admin' || u.uid === profile?.uid}
                    value={u.role}
                    onChange={(e) => updateRole(u.uid, e.target.value as UserRole)}
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {(Object.keys(ROLE_LABELS) as UserRole[]).map((rk) => (
                      <option key={rk} value={rk}>{ROLE_LABELS[rk].en}</option>
                    ))}
                  </select>
                </td>
                <td className="py-3 px-4 tabular-nums text-slate-500">{formatDateTimeDDMMYYYY(u.lastLoginAt)}</td>
                <td className="py-3 px-4">
                  <button
                    disabled={u.uid === profile?.uid}
                    onClick={() => toggleActive(u.uid, u.active)}
                    className={`text-xs font-medium hover:underline cursor-pointer disabled:opacity-50 ${u.active ? 'text-[#0D9488]' : 'text-red-600'}`}
                  >
                    {u.active ? 'Active' : 'Inactive'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AuditLogsView() {
  const { auditLogs } = useErp();
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Immutable Security &amp; Audit Logs</div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="text-left py-3 px-4">Timestamp</th>
              <th className="text-left py-3 px-4">User</th>
              <th className="text-left py-3 px-4">Module</th>
              <th className="text-left py-3 px-4">Action</th>
              <th className="text-left py-3 px-4">Summary</th>
            </tr>
          </thead>
          <tbody>
            {auditLogs.map((l) => (
              <tr key={l.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="py-2.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">{formatDateTimeDDMMYYYY(l.createdAt)}</td>
                <td className="py-2.5 px-4 font-medium">{l.userName}</td>
                <td className="py-2.5 px-4 capitalize text-slate-500">{l.module}</td>
                <td className="py-2.5 px-4 font-mono text-slate-600">{l.action}</td>
                <td className="py-2.5 px-4">{l.summary}</td>
              </tr>
            ))}
            {auditLogs.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-400">No audit entries yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BackupView() {
  const { accounts, products, batches, customers, suppliers, sales, purchases, receipts, payments, expenses, journals, machines, serviceOrders, profile, language, hasPermission, refreshAll, notify } = useErp();
  const isSuperAdmin = profile?.role === 'super_admin';
  const isBn = language === 'bn';
  const [showResetModal, setShowResetModal] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  const handleJsonBackup = () => {
    if (!hasPermission('access_backup')) {
      return notify('Backup blocked: you do not have access_backup permission.', 'error');
    }
    const dump = {
      exportedAt: new Date().toISOString(),
      company: 'Dynamic Medical Service (DMS)',
      collections: { accounts, products, batches, customers, suppliers, sales, purchases, receipts, payments, expenses, journals, machines, serviceOrders },
    };
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DMS-ERP-Backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    if (profile) {
      recordSecurityActivity({
        actor: profile,
        action: 'data_backup',
        module: 'backup',
        recordId: `backup-${todayISO()}`,
        summary: 'Downloaded full JSON database backup',
      });
    }
    notify('Full JSON backup downloaded from live Firestore records.', 'success');
  };

  const handleConfirmLiveReset = async () => {
    if (!profile || !isSuperAdmin || confirmText.trim().toUpperCase() !== 'RESET') return;
    setResetting(true);
    try {
      const res = await resetDemoDataForLiveLaunch(profile);
      await refreshAll();
      setShowResetModal(false);
      setConfirmText('');
      notify(
        isBn
          ? `লাইভ রিসেট সম্পন্ন হয়েছে! ${res.deletedTransactions} টি ডেমো লেনদেন মুছে ফেলা হয়েছে এবং ${res.resetProducts} টি প্রোডাক্ট ঠিক রেখে স্টক ও ব্যালেন্স 0 করা হয়েছে।`
          : `Live reset complete! Cleared ${res.deletedTransactions} demo records; zeroed ${res.resetAccounts} accounts, ${res.resetParties} parties, and stock for ${res.resetProducts} products (catalog kept).`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Live reset failed.', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs">
        <h3 className="text-base font-semibold">Database Backup &amp; Export</h3>
        <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
          Download a complete snapshot of your live Firestore collections as JSON or export individual Excel/CSV tables from the Reports module. For automated nightly cloud backups, enable scheduled Firestore exports in Google Cloud Console.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 tabular-nums text-slate-600 dark:text-slate-400 py-2">
          <div>Accounts: <strong>{accounts.length}</strong></div>
          <div>Products: <strong>{products.length}</strong></div>
          <div>Customers: <strong>{customers.length}</strong></div>
          <div>Suppliers: <strong>{suppliers.length}</strong></div>
          <div>Sales: <strong>{sales.length}</strong></div>
          <div>Journals: <strong>{journals.length}</strong></div>
        </div>
        <button onClick={handleJsonBackup} className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B2545] text-white font-medium rounded-lg cursor-pointer">
          <Download className="w-4 h-4" /> Download Complete JSON Backup
        </button>
      </div>

      {isSuperAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl p-6 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-red-600 dark:text-red-400">
            {isBn ? 'ডেমো ডেটা রিসেট (নতুন লাইভ শুরুর জন্য)' : 'Reset Demo Data for Live Launch'}
          </h3>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            {isBn
              ? 'এটি Cash in Hand, Supplier Payables, Customer Receivables, Inventory Value, Low Stock এবং সকল ডেমো লেনদেন (Sales, Purchases, Payments, Expenses, Journals, Batches) 0 করে দেবে। আপনার যোগ করা সব Products (নাম, SKU, দাম), Customers, Suppliers ও Users ঠিক থাকবে—শুধু প্রোডাক্টের স্টক 0 হবে।'
              : 'Clears all demo transactions (sales, purchases, receipts, payments, expenses, journals, batches) and resets Cash in Hand, Supplier Payables, Customer Receivables, Inventory Value, and Low Stock to 0. All added Products (names, SKUs, prices), Customers, Suppliers, and Users are preserved with 0 stock quantity.'}
          </p>
          <button
            type="button"
            onClick={() => { setConfirmText(''); setShowResetModal(true); }}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-medium rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {isBn ? 'সব ব্যালেন্স ও স্টক জিরো করুন' : 'Reset Balances & Stock to Zero'}
          </button>
        </div>
      )}

      {showResetModal && isSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-red-600">
                {isBn ? 'ডেমো ডেটা রিসেট নিশ্চিত করুন' : 'Confirm Live-Launch Reset'}
              </h3>
              <button type="button" onClick={() => setShowResetModal(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                {isBn
                  ? 'আগে চাইলে উপরের "Download Complete JSON Backup" বাটন দিয়ে একটি ব্যাকআপ রেখে নিন। নিশ্চিত করতে নিচের বক্সে RESET লিখুন।'
                  : 'You can download a JSON backup first. To confirm clearing demo transactions and resetting all balances & product stock to 0 (keeping all products), type RESET below.'}
              </p>
              <input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="RESET"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={resetting || confirmText.trim().toUpperCase() !== 'RESET'}
                onClick={handleConfirmLiveReset}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium cursor-pointer disabled:opacity-50"
              >
                {resetting ? (isBn ? 'রিসেট হচ্ছে...' : 'Resetting...') : (isBn ? 'হ্যাঁ, জিরো করুন' : 'Confirm Reset')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SettingsView() {
  const { settings, profile, refreshSection, notify } = useErp();
  const [form, setForm] = useState({ ...settings });
  const [saving, setSaving] = useState(false);

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 180 * 1024) {
      return notify('Please select a logo image under 180 KB.', 'error');
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, logoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', COMPANY_ID), {
        ...form,
        companyId: COMPANY_ID,
        updatedAt: new Date().toISOString(),
        updatedBy: profile.uid,
      });
      await refreshSection('settings');
      notify('Company settings saved.', 'success');
    } catch {
      notify('Only Super Admin can modify system settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-3xl space-y-4 text-xs">
      <div className="flex items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <img src={form.logoUrl} alt="Company Logo" referrerPolicy="no-referrer" className="w-16 h-16 object-contain border border-slate-200 rounded-lg p-1 bg-white" />
        <div className="space-y-1">
          <div className="font-semibold text-sm">Company Logo</div>
          <input type="file" accept="image/*" onChange={handleLogoFile} className="text-xs" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block font-medium mb-1">Business Name</label>
          <input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
        </div>
        <div>
          <label className="block font-medium mb-1">Subtitle</label>
          <input value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-medium mb-1">Official Address (Bengali)</label>
          <input value={form.addressBn} onChange={(e) => setForm({ ...form, addressBn: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bengali" />
        </div>
        <div>
          <label className="block font-medium mb-1">Phone 1</label>
          <input value={form.phone1} onChange={(e) => setForm({ ...form, phone1: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
        </div>
        <div>
          <label className="block font-medium mb-1">Phone 2</label>
          <input value={form.phone2} onChange={(e) => setForm({ ...form, phone2: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
        </div>
        <div>
          <label className="block font-medium mb-1">Website</label>
          <input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
        </div>
        <div>
          <label className="block font-medium mb-1">Receipt Prefix</label>
          <input value={form.receiptPrefix} onChange={(e) => setForm({ ...form, receiptPrefix: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
        </div>
        <div>
          <label className="block font-medium mb-1">Default VAT (%)</label>
          <input type="number" step="0.1" value={form.defaultVatPercent} onChange={(e) => setForm({ ...form, defaultVatPercent: Number(e.target.value) || 0 })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
        </div>
        <div>
          <label className="block font-medium mb-1">Expiry Alert Days</label>
          <input type="number" value={form.expiryAlertDays} onChange={(e) => setForm({ ...form, expiryAlertDays: Number(e.target.value) || 90 })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-medium mb-1">Receipt Footer</label>
          <textarea rows={2} value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
        </div>
      </div>

      <button type="submit" disabled={saving} className="px-5 py-2.5 bg-[#0B2545] text-white font-medium rounded-lg cursor-pointer disabled:opacity-60">
        {saving ? 'Saving...' : 'Save Settings'}
      </button>
    </form>
  );
}
