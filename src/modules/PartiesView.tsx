import React, { useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Plus, Share2, Tag, X } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { COMPANY_ID, db } from '../firebase';
import { Customer, Supplier } from '../types/erp';
import {
  buildWhatsAppUrl,
  formatBDT,
  formatDateDDMMYYYY,
  newIdempotencyKey,
  todayISO,
  toPaisa,
} from '../utils/formatters';
import {
  recordCustomerPaymentTransaction,
  recordSupplierPaymentTransaction,
} from '../services/erpService';
import { CustomerPricesModal } from '../components/CustomerPricesModal';

export function CustomersView() {
  const { customers, products, sales, payments, profile, refreshSection, notify } = useErp();
  const [showAdd, setShowAdd] = useState(false);
  const [ledgerCust, setLedgerCust] = useState<Customer | null>(null);
  const [pricingCust, setPricingCust] = useState<Customer | null>(null);
  const [form, setForm] = useState({
    name: '',
    orgName: '',
    customerType: 'diagnostic_center' as Customer['customerType'],
    phone: '',
    email: '',
    address: '',
    creditLimit: '0',
    paymentTerms: 'Net 15 Days',
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const now = new Date().toISOString();
    const id = `cust-${Date.now()}`;
    await setDoc(doc(db, 'customers', id), {
      companyId: COMPANY_ID,
      code: `CUS-${Date.now().toString().slice(-4)}`,
      name: form.name.trim(),
      orgName: form.orgName.trim(),
      customerType: form.customerType,
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      openingBalancePaisa: 0,
      currentBalancePaisa: 0,
      creditLimitPaisa: Math.max(0, toPaisa(form.creditLimit)),
      paymentTerms: form.paymentTerms.trim(),
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: profile.uid,
    });
    setShowAdd(false);
    setForm({ name: '', orgName: '', customerType: 'diagnostic_center', phone: '', email: '', address: '', creditLimit: '0', paymentTerms: 'Net 15 Days' });
    await refreshSection('customers');
    notify('Customer added.', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-xs text-slate-500 tabular-nums">
          Total Receivables: <span className="font-bold text-amber-700 dark:text-amber-400">{formatBDT(customers.reduce((s, c) => s + Math.max(0, c.currentBalancePaisa), 0))}</span>
        </div>
        <button onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0B2545] text-white rounded-lg cursor-pointer">
          <Plus className="w-4 h-4" /> Add Customer
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-3 px-4 font-medium">Code</th>
                <th className="text-left py-3 px-4 font-medium">Customer / Organization</th>
                <th className="text-left py-3 px-4 font-medium">Type</th>
                <th className="text-left py-3 px-4 font-medium">Phone</th>
                <th className="text-right py-3 px-4 font-medium">Current Due</th>
                <th className="text-right py-3 px-4 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-3 px-4 font-mono text-slate-500">{c.code}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium">{c.name}</div>
                    {c.orgName && <div className="text-[11px] text-slate-500">{c.orgName}</div>}
                  </td>
                  <td className="py-3 px-4 capitalize text-slate-600">{c.customerType.replace('_', ' ')}</td>
                  <td className="py-3 px-4 tabular-nums">{c.phone}</td>
                  <td className={`py-3 px-4 text-right tabular-nums font-semibold ${c.currentBalancePaisa > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-[#0D9488]'}`}>
                    {formatBDT(c.currentBalancePaisa)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    <button
                      onClick={() => setPricingCust(c)}
                      className="inline-flex items-center gap-1 text-[#0D9488] dark:text-teal-300 font-medium hover:underline cursor-pointer"
                    >
                      <Tag className="w-3 h-3" />
                      Prices{Object.keys(c.customPricesPaisa || {}).length > 0 ? ` (${Object.keys(c.customPricesPaisa || {}).length})` : ''}
                    </button>
                    <button onClick={() => setLedgerCust(c)} className="text-[#0B2545] dark:text-teal-300 font-medium hover:underline cursor-pointer">
                      Ledger
                    </button>
                    {c.currentBalancePaisa > 0 && c.phone && (
                      <a
                        href={buildWhatsAppUrl(c.phone, `Dear ${c.orgName || c.name}, gentle reminder from Dynamic Medical Service (DMS). Your current due balance is ${formatBDT(c.currentBalancePaisa)}. Contact: 01712344467.`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0D9488] hover:underline font-medium"
                      >
                        <Share2 className="w-3 h-3" /> Remind
                      </a>
                    )}
                  </td>
                </tr>
              ))}
              {customers.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">No customers yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Add Customer</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <input required placeholder="Contact / Customer Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Hospital / Diagnostic Center / Clinic Name" value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid grid-cols-2 gap-2">
              <select value={form.customerType} onChange={(e) => setForm({ ...form, customerType: e.target.value as Customer['customerType'] })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="diagnostic_center">Diagnostic Center</option>
                <option value="hospital">Hospital</option>
                <option value="clinic">Clinic</option>
                <option value="pharmacy">Pharmacy</option>
                <option value="individual">Individual</option>
              </select>
              <input required placeholder="Mobile *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="number" placeholder="Credit Limit (BDT)" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#0B2545] text-white rounded-lg cursor-pointer">Save Customer</button>
            </div>
          </form>
        </div>
      )}

      {ledgerCust && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto text-xs">
            <div className="flex justify-between items-start pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-semibold">{ledgerCust.orgName || ledgerCust.name} — Customer Ledger</h3>
                <p className="text-slate-500 mt-0.5 tabular-nums">Phone: {ledgerCust.phone} · Current Due: {formatBDT(ledgerCust.currentBalancePaisa)}</p>
              </div>
              <button onClick={() => setLedgerCust(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-2 px-3">Date</th>
                  <th className="text-left py-2 px-3">Reference</th>
                  <th className="text-left py-2 px-3">Type</th>
                  <th className="text-right py-2 px-3">Bill (+)</th>
                  <th className="text-right py-2 px-3">Paid (-)</th>
                </tr>
              </thead>
              <tbody>
                {sales.filter((s) => s.customerId === ledgerCust.id).map((s) => (
                  <tr key={s.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2 px-3 tabular-nums">{formatDateDDMMYYYY(s.date)}</td>
                    <td className="py-2 px-3 font-mono">{s.receiptNumber}</td>
                    <td className="py-2 px-3">Sale Invoice</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatBDT(s.grandTotalPaisa)}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-[#0D9488]">{formatBDT(s.paidPaisa)}</td>
                  </tr>
                ))}
                {payments.filter((p) => p.partyId === ledgerCust.id && p.type === 'customer_receipt').map((p) => (
                  <tr key={p.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2 px-3 tabular-nums">{formatDateDDMMYYYY(p.date)}</td>
                    <td className="py-2 px-3 font-mono">{p.paymentNumber}</td>
                    <td className="py-2 px-3">Due Collection</td>
                    <td className="py-2 px-3 text-right">-</td>
                    <td className="py-2 px-3 text-right tabular-nums text-[#0D9488]">{formatBDT(p.amountPaisa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {pricingCust && profile && (
        <CustomerPricesModal
          customer={pricingCust}
          products={products}
          user={profile}
          onClose={() => setPricingCust(null)}
          onSaved={async () => {
            await refreshSection('customers');
          }}
          notify={notify}
        />
      )}
    </div>
  );
}

export function SuppliersView() {
  const { suppliers, profile, refreshSection, notify } = useErp();
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ companyName: '', contactPerson: '', phone: '', email: '', address: '', paymentTerms: 'Net 30 Days' });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const now = new Date().toISOString();
    const id = `sup-${Date.now()}`;
    await setDoc(doc(db, 'suppliers', id), {
      companyId: COMPANY_ID,
      code: `SUP-${Date.now().toString().slice(-4)}`,
      companyName: form.companyName.trim(),
      contactPerson: form.contactPerson.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: form.address.trim(),
      openingBalancePaisa: 0,
      currentBalancePaisa: 0,
      paymentTerms: form.paymentTerms.trim(),
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: profile.uid,
    });
    setShowAdd(false);
    setForm({ companyName: '', contactPerson: '', phone: '', email: '', address: '', paymentTerms: 'Net 30 Days' });
    await refreshSection('suppliers');
    notify('Supplier added.', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-xs text-slate-500 tabular-nums">
          Total Payables: <span className="font-bold text-slate-900 dark:text-white">{formatBDT(suppliers.reduce((s, x) => s + Math.max(0, x.currentBalancePaisa), 0))}</span>
        </div>
        <button onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0B2545] text-white rounded-lg cursor-pointer">
          <Plus className="w-4 h-4" /> Add Supplier
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-3 px-4 font-medium">Code</th>
                <th className="text-left py-3 px-4 font-medium">Company Name</th>
                <th className="text-left py-3 px-4 font-medium">Contact Person</th>
                <th className="text-left py-3 px-4 font-medium">Phone</th>
                <th className="text-right py-3 px-4 font-medium">Payable Due</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-3 px-4 font-mono text-slate-500">{s.code}</td>
                  <td className="py-3 px-4 font-medium">{s.companyName}</td>
                  <td className="py-3 px-4">{s.contactPerson || '-'}</td>
                  <td className="py-3 px-4 tabular-nums">{s.phone}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatBDT(s.currentBalancePaisa)}</td>
                </tr>
              ))}
              {suppliers.length === 0 && (
                <tr><td colSpan={5} className="py-8 text-center text-slate-400">No suppliers yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Add Supplier</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <input required placeholder="Company Name *" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Contact Person" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required placeholder="Phone *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#0B2545] text-white rounded-lg cursor-pointer">Save Supplier</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function PaymentsView({ mode }: { mode: 'customer' | 'supplier' }) {
  const { profile, settings, customers, suppliers, accounts, payments, refreshAll, notify, setSelectedReceipt } = useErp();
  const [partyId, setPartyId] = useState('');
  const [accountId, setAccountId] = useState('acc-1000');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [isAdvance, setIsAdvance] = useState(false);
  const [busy, setBusy] = useState(false);

  const paymentAccounts = useMemo(() => accounts.filter((a) => a.isPaymentAccount && a.active), [accounts]);
  const filteredPayments = useMemo(
    () =>
      payments.filter((p) =>
        mode === 'customer' ? p.type === 'customer_receipt' || p.type === 'customer_advance' : p.type === 'supplier_payment'
      ),
    [payments, mode]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const acc = paymentAccounts.find((a) => a.id === accountId);
    if (!acc) return notify('Select a payment account.', 'error');
    const amountPaisa = toPaisa(amount);
    if (amountPaisa <= 0) return notify('Enter a valid amount.', 'error');

    setBusy(true);
    try {
      if (mode === 'customer') {
        const cust = customers.find((c) => c.id === partyId);
        if (!cust) return notify('Select a customer.', 'error');
        const receipt = await recordCustomerPaymentTransaction({
          user: profile,
          settings,
          customer: cust,
          amountPaisa,
          account: acc,
          method: acc.provider || acc.name,
          date,
          reference,
          note,
          isAdvance,
          idempotencyKey: newIdempotencyKey('col'),
        });
        setAmount('');
        setReference('');
        setNote('');
        await refreshAll();
        setSelectedReceipt(receipt);
        notify(`Payment collected with Money Collection Receipt ${receipt.receiptNumber}.`, 'success');
      } else {
        const sup = suppliers.find((s) => s.id === partyId);
        if (!sup) return notify('Select a supplier.', 'error');
        await recordSupplierPaymentTransaction({
          user: profile,
          supplier: sup,
          amountPaisa,
          account: acc,
          method: acc.provider || acc.name,
          date,
          reference,
          note,
          idempotencyKey: newIdempotencyKey('spay'),
        });
        setAmount('');
        setReference('');
        setNote('');
        await refreshAll();
        notify('Supplier payment posted (Dr Accounts Payable / Cr Cash/Bank).', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 max-w-2xl space-y-4 text-xs">
        <div>
          <h3 className="text-sm font-semibold">
            {mode === 'customer' ? 'Collect Customer Due / Advance' : 'Record Supplier Payment'}
          </h3>
          <p className="text-slate-500 mt-0.5">
            {mode === 'customer'
              ? 'Posts Dr Cash/Bank/MFS and Cr Accounts Receivable (or Customer Advances) — prevents double-counting sales revenue.'
              : 'Posts Dr Accounts Payable and Cr Cash/Bank/MFS.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">{mode === 'customer' ? 'Customer *' : 'Supplier *'}</label>
            <select required value={partyId} onChange={(e) => setPartyId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="">Select...</option>
              {mode === 'customer'
                ? customers.map((c) => <option key={c.id} value={c.id}>{c.orgName || c.name} (Due: {formatBDT(c.currentBalancePaisa)})</option>)
                : suppliers.map((s: Supplier) => <option key={s.id} value={s.id}>{s.companyName} (Due: {formatBDT(s.currentBalancePaisa)})</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Account *</label>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {paymentAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatBDT(a.balancePaisa)})</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Amount (BDT) *</label>
            <input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
          </div>
          <div>
            <label className="block font-medium mb-1">Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <input placeholder="Transaction Ref / Cheque No" value={reference} onChange={(e) => setReference(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <input placeholder="Note / Remarks" value={note} onChange={(e) => setNote(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
        </div>

        {mode === 'customer' && (
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={isAdvance} onChange={(e) => setIsAdvance(e.target.checked)} />
            Record as Customer Advance (Liability, not clearing previous due)
          </label>
        )}

        <div>
          <button type="submit" disabled={busy} className="px-5 py-2.5 bg-[#0D9488] hover:bg-[#0F766E] text-white font-medium rounded-lg cursor-pointer disabled:opacity-60">
            {busy ? 'Posting...' : mode === 'customer' ? 'Collect & Generate Receipt' : 'Post Supplier Payment'}
          </button>
        </div>
      </form>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Payment History</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-3 px-4">Date</th>
                <th className="text-left py-3 px-4">Voucher No</th>
                <th className="text-left py-3 px-4">Party</th>
                <th className="text-left py-3 px-4">Account / Method</th>
                <th className="text-left py-3 px-4">Ref</th>
                <th className="text-right py-3 px-4">Amount</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.map((p) => (
                <tr key={p.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-3 px-4 tabular-nums">{formatDateDDMMYYYY(p.date)}</td>
                  <td className="py-3 px-4 font-mono">{p.paymentNumber}</td>
                  <td className="py-3 px-4 font-medium">{p.partyName}</td>
                  <td className="py-3 px-4">{p.accountName} ({p.method})</td>
                  <td className="py-3 px-4 font-mono text-slate-500">{p.reference || '-'}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#0D9488]">{formatBDT(p.amountPaisa)}</td>
                </tr>
              ))}
              {filteredPayments.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">No payments recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
