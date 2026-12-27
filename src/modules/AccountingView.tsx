import React, { useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Download, Plus, RotateCcw } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { COMPANY_ID, db } from '../firebase';
import { AccountType, JournalLine } from '../types/erp';
import { formatBDT, formatDateDDMMYYYY, newIdempotencyKey, todayISO, toPaisa } from '../utils/formatters';
import {
  recordIncomeExpenseTransaction,
  recordManualJournalTransaction,
  reverseJournalEntryTransaction,
} from '../services/erpService';
import { exportTableToPdf, exportToExcel } from '../utils/exporters';

export function IncomeExpenseView({ mode }: { mode: 'income' | 'expense' }) {
  const { profile, accounts, expenses, refreshAll, notify } = useErp();
  const [catAccId, setCatAccId] = useState('');
  const [payAccId, setPayAccId] = useState('acc-1000');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);

  const catAccounts = useMemo(
    () => accounts.filter((a) => a.type === mode && a.code !== '4000' && a.code !== '5000'),
    [accounts, mode]
  );
  const paymentAccounts = useMemo(() => accounts.filter((a) => a.isPaymentAccount && a.active), [accounts]);
  const list = useMemo(() => expenses.filter((e) => e.entryType === mode), [expenses, mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const cat = catAccounts.find((a) => a.id === catAccId);
    const pay = paymentAccounts.find((a) => a.id === payAccId);
    if (!cat || !pay) return notify('Select both category and payment account.', 'error');
    const amountPaisa = toPaisa(amount);
    if (amountPaisa <= 0) return notify('Enter a valid amount.', 'error');
    setBusy(true);
    try {
      await recordIncomeExpenseTransaction({
        user: profile,
        entryType: mode,
        categoryAccount: cat,
        paymentAccount: pay,
        amountPaisa,
        date,
        description,
        reference,
        idempotencyKey: newIdempotencyKey(mode),
      });
      setAmount('');
      setDescription('');
      setReference('');
      await refreshAll();
      notify(`${mode === 'income' ? 'Income' : 'Expense'} voucher posted with balanced GL entry.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to post voucher.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 max-w-2xl space-y-4 text-xs">
        <h3 className="text-sm font-semibold">{mode === 'income' ? 'Record Non-Sales Income' : 'Record Business Expense'}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Category Account *</label>
            <select required value={catAccId} onChange={(e) => setCatAccId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="">Select category...</option>
              {catAccounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Cash / Bank / MFS Account *</label>
            <select value={payAccId} onChange={(e) => setPayAccId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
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
          <div className="sm:col-span-2">
            <label className="block font-medium mb-1">Description *</label>
            <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Details of voucher" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
        </div>
        <button type="submit" disabled={busy} className="px-5 py-2.5 bg-[#0B2545] text-white font-medium rounded-lg cursor-pointer disabled:opacity-60">
          {busy ? 'Posting...' : `Post ${mode === 'income' ? 'Income' : 'Expense'}`}
        </button>
      </form>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold capitalize">{mode} Register</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-3 px-4">Date</th>
                <th className="text-left py-3 px-4">Voucher</th>
                <th className="text-left py-3 px-4">Category</th>
                <th className="text-left py-3 px-4">Description</th>
                <th className="text-left py-3 px-4">Account</th>
                <th className="text-right py-3 px-4">Amount</th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-3 px-4 tabular-nums">{formatDateDDMMYYYY(e.date)}</td>
                  <td className="py-3 px-4 font-mono">{e.voucherNumber}</td>
                  <td className="py-3 px-4">{e.category}</td>
                  <td className="py-3 px-4">{e.description}</td>
                  <td className="py-3 px-4">{e.paymentAccountName}</td>
                  <td className={`py-3 px-4 text-right tabular-nums font-semibold ${mode === 'income' ? 'text-[#0D9488]' : 'text-red-600'}`}>{formatBDT(e.amountPaisa)}</td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">No vouchers recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function CashbookView() {
  const { profile, accounts, journals, refreshAll, notify } = useErp();
  const paymentAccounts = useMemo(() => accounts.filter((a) => a.isPaymentAccount), [accounts]);
  const [fromId, setFromId] = useState('acc-1000');
  const [toId, setToId] = useState('acc-1010');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (fromId === toId) return notify('Select two different accounts.', 'error');
    const fromAcc = paymentAccounts.find((a) => a.id === fromId);
    const toAcc = paymentAccounts.find((a) => a.id === toId);
    const amountPaisa = toPaisa(amount);
    if (!fromAcc || !toAcc || amountPaisa <= 0) return;
    setBusy(true);
    try {
      await recordManualJournalTransaction({
        user: profile,
        date: todayISO(),
        description: `Transfer from ${fromAcc.name} to ${toAcc.name}${note ? `: ${note}` : ''}`,
        referenceType: 'transfer',
        lines: [
          { accountId: toAcc.id, accountCode: toAcc.code, accountName: toAcc.name, accountType: toAcc.type, debitPaisa: amountPaisa, creditPaisa: 0, memo: 'Fund Transfer In' },
          { accountId: fromAcc.id, accountCode: fromAcc.code, accountName: fromAcc.name, accountType: fromAcc.type, debitPaisa: 0, creditPaisa: amountPaisa, memo: 'Fund Transfer Out' },
        ],
        idempotencyKey: newIdempotencyKey('trf'),
      });
      setAmount('');
      setNote('');
      await refreshAll();
      notify('Internal transfer posted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Transfer failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const cashMovements = useMemo(() => {
    const ids = new Set(paymentAccounts.map((a) => a.id));
    const rows: { date: string; ref: string; desc: string; account: string; inPaisa: number; outPaisa: number }[] = [];
    journals
      .filter((j) => j.status === 'posted')
      .forEach((j) => {
        j.lines.forEach((l) => {
          if (ids.has(l.accountId)) {
            rows.push({
              date: j.date,
              ref: j.entryNumber,
              desc: j.description,
              account: l.accountName,
              inPaisa: l.debitPaisa,
              outPaisa: l.creditPaisa,
            });
          }
        });
      });
    return rows;
  }, [journals, paymentAccounts]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {paymentAccounts.map((a) => (
          <div key={a.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">{a.name}</div>
            <div className="text-lg font-bold tabular-nums mt-1 text-[#0B2545] dark:text-white">{formatBDT(a.balancePaisa)}</div>
          </div>
        ))}
      </div>

      <form onSubmit={handleTransfer} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
        <h3 className="text-sm font-semibold">Internal Fund Transfer (Deposit / Withdrawal / MFS)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            {paymentAccounts.map((a) => <option key={a.id} value={a.id}>From: {a.name}</option>)}
          </select>
          <select value={toId} onChange={(e) => setToId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            {paymentAccounts.map((a) => <option key={a.id} value={a.id}>To: {a.name}</option>)}
          </select>
          <input type="number" step="0.01" min="0.01" required placeholder="Amount (BDT)" value={amount} onChange={(e) => setAmount(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
          <input placeholder="Note / Slip No" value={note} onChange={(e) => setNote(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
        </div>
        <button type="submit" disabled={busy} className="px-4 py-2 bg-[#0D9488] text-white font-medium rounded-lg cursor-pointer">
          {busy ? 'Transferring...' : 'Post Balanced Transfer'}
        </button>
      </form>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Cashbook &amp; Bankbook Ledger</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-2.5 px-4">Date</th>
                <th className="text-left py-2.5 px-4">Journal</th>
                <th className="text-left py-2.5 px-4">Account</th>
                <th className="text-left py-2.5 px-4">Description</th>
                <th className="text-right py-2.5 px-4">Cash In (Dr)</th>
                <th className="text-right py-2.5 px-4">Cash Out (Cr)</th>
              </tr>
            </thead>
            <tbody>
              {cashMovements.map((m, idx) => (
                <tr key={idx} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-2.5 px-4 tabular-nums">{formatDateDDMMYYYY(m.date)}</td>
                  <td className="py-2.5 px-4 font-mono">{m.ref}</td>
                  <td className="py-2.5 px-4">{m.account}</td>
                  <td className="py-2.5 px-4 max-w-xs truncate">{m.desc}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums text-[#0D9488]">{m.inPaisa > 0 ? formatBDT(m.inPaisa) : '-'}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums text-red-600">{m.outPaisa > 0 ? formatBDT(m.outPaisa) : '-'}</td>
                </tr>
              ))}
              {cashMovements.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">No cash or bank transactions yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ChartOfAccountsView() {
  const { accounts, profile, refreshSection, notify } = useErp();
  const [form, setForm] = useState({ code: '', name: '', nameBn: '', type: 'expense' as AccountType, isPayment: false });
  const canAdd = ['super_admin', 'admin', 'accountant'].includes(profile?.role || '');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const now = new Date().toISOString();
    const id = `acc-${form.code.replace(/[^0-9a-zA-Z]/g, '')}-${Date.now().toString().slice(-3)}`;
    await setDoc(doc(db, 'accounts', id), {
      companyId: COMPANY_ID,
      code: form.code.trim(),
      name: form.name.trim(),
      nameBn: form.nameBn.trim() || form.name.trim(),
      type: form.type,
      subType: form.isPayment ? 'bank' : form.type,
      balancePaisa: 0,
      openingBalancePaisa: 0,
      isPaymentAccount: form.isPayment,
      isSystem: false,
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: profile.uid,
    });
    setForm({ code: '', name: '', nameBn: '', type: 'expense', isPayment: false });
    await refreshSection('accounts');
    notify('Account added to Chart of Accounts.', 'success');
  };

  return (
    <div className="space-y-4">
      {canAdd && (
        <form onSubmit={handleAdd} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs items-center">
          <input required placeholder="Code (e.g. 1050)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
          <input required placeholder="Account Name (EN)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <input placeholder="Account Name (BN)" value={form.nameBn} onChange={(e) => setForm({ ...form, nameBn: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bengali" />
          <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as AccountType })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            <option value="asset">Asset</option>
            <option value="liability">Liability</option>
            <option value="equity">Equity</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
          </select>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={form.isPayment} onChange={(e) => setForm({ ...form, isPayment: e.target.checked })} />
            Cash/Bank Acc
          </label>
          <button type="submit" className="inline-flex items-center justify-center gap-1 px-3 py-2 bg-[#0B2545] text-white font-medium rounded-lg cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="text-left py-3 px-4">Code</th>
                <th className="text-left py-3 px-4">Account Name</th>
                <th className="text-left py-3 px-4">Bengali Title</th>
                <th className="text-left py-3 px-4">Type</th>
                <th className="text-right py-3 px-4">Balance (BDT)</th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="py-2.5 px-4 font-mono text-slate-500">{a.code}</td>
                  <td className="py-2.5 px-4 font-medium">{a.name}</td>
                  <td className="py-2.5 px-4 font-bengali text-slate-600 dark:text-slate-400">{a.nameBn}</td>
                  <td className="py-2.5 px-4 capitalize text-slate-500">{a.type}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums font-semibold">{formatBDT(a.balancePaisa)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function JournalEntriesView() {
  const { accounts, journals, profile, refreshAll, notify } = useErp();
  const [desc, setDesc] = useState('');
  const [date, setDate] = useState(todayISO());
  const [lines, setLines] = useState<{ accountId: string; debit: string; credit: string }[]>([
    { accountId: 'acc-1000', debit: '', credit: '' },
    { accountId: 'acc-3000', debit: '', credit: '' },
  ]);
  const [busy, setBusy] = useState(false);

  const totalDr = lines.reduce((s, l) => s + Math.max(0, toPaisa(l.debit)), 0);
  const totalCr = lines.reduce((s, l) => s + Math.max(0, toPaisa(l.credit)), 0);
  const isBalanced = totalDr > 0 && totalDr === totalCr;

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!isBalanced) return notify('Total Debit must strictly equal Total Credit.', 'error');
    setBusy(true);
    try {
      const payloadLines: JournalLine[] = lines
        .filter((l) => toPaisa(l.debit) > 0 || toPaisa(l.credit) > 0)
        .map((l) => {
          const acc = accounts.find((a) => a.id === l.accountId)!;
          return {
            accountId: acc.id,
            accountCode: acc.code,
            accountName: acc.name,
            accountType: acc.type,
            debitPaisa: Math.max(0, toPaisa(l.debit)),
            creditPaisa: Math.max(0, toPaisa(l.credit)),
          };
        });
      await recordManualJournalTransaction({
        user: profile,
        date,
        description: desc,
        lines: payloadLines,
        idempotencyKey: newIdempotencyKey('mjrn'),
      });
      setDesc('');
      setLines([
        { accountId: 'acc-1000', debit: '', credit: '' },
        { accountId: 'acc-3000', debit: '', credit: '' },
      ]);
      await refreshAll();
      notify('Balanced journal entry posted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Journal post failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handlePost} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-xs">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <h3 className="text-sm font-semibold">Manual Double-Entry Journal (Owner Capital, Drawings, Adjustments)</h3>
          <button type="button" onClick={() => setLines([...lines, { accountId: 'acc-1000', debit: '', credit: '' }])} className="text-[#0D9488] font-medium hover:underline cursor-pointer">
            + Add Line
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <input required placeholder="Description (e.g. Owner capital investment)" value={desc} onChange={(e) => setDesc(e.target.value)} className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
        </div>
        <div className="space-y-2">
          {lines.map((l, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2">
              <select value={l.accountId} onChange={(e) => { const c = [...lines]; c[idx].accountId = e.target.value; setLines(c); }} className="col-span-6 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name} ({a.type})</option>)}
              </select>
              <input type="number" step="0.01" min="0" placeholder="Debit (৳)" value={l.debit} onChange={(e) => { const c = [...lines]; c[idx].debit = e.target.value; if (e.target.value) c[idx].credit = ''; setLines(c); }} className="col-span-3 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums text-right" />
              <input type="number" step="0.01" min="0" placeholder="Credit (৳)" value={l.credit} onChange={(e) => { const c = [...lines]; c[idx].credit = e.target.value; if (e.target.value) c[idx].debit = ''; setLines(c); }} className="col-span-3 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums text-right" />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className={`tabular-nums font-semibold ${isBalanced ? 'text-[#0D9488]' : 'text-red-600'}`}>
            Debit: {formatBDT(totalDr)} · Credit: {formatBDT(totalCr)} {isBalanced ? '(Balanced)' : '(Unbalanced)'}
          </div>
          <button type="submit" disabled={busy || !isBalanced} className="px-4 py-2 bg-[#0B2545] text-white font-medium rounded-lg cursor-pointer disabled:opacity-50">
            Post Journal Entry
          </button>
        </div>
      </form>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Journal Register (Immutable)</div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {journals.map((j) => (
            <div key={j.id} className="p-4 text-xs space-y-2">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <span className="font-mono font-semibold text-[#0B2545] dark:text-teal-300">{j.entryNumber}</span>
                  <span className="text-slate-400 mx-2">·</span>
                  <span className="tabular-nums text-slate-500">{formatDateDDMMYYYY(j.date)}</span>
                  <span className="text-slate-400 mx-2">·</span>
                  <span className="capitalize text-slate-500">{j.referenceType.replace('_', ' ')}</span>
                  {j.status === 'reversed' && <span className="ml-2 text-red-600 font-semibold">(Reversed)</span>}
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="font-semibold">{formatBDT(j.totalDebitPaisa)}</span>
                  {j.status === 'posted' && j.referenceType === 'manual' && ['super_admin', 'admin', 'accountant'].includes(profile?.role || '') && (
                    <button
                      onClick={async () => {
                        if (!profile) return;
                        if (!window.confirm(`Reverse immutable journal ${j.entryNumber}?`)) return;
                        await reverseJournalEntryTransaction(profile, j);
                        await refreshAll();
                        notify('Reversal journal entry posted.', 'success');
                      }}
                      className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reverse
                    </button>
                  )}
                </div>
              </div>
              <div className="text-slate-600 dark:text-slate-400">{j.description}</div>
              <div className="grid grid-cols-12 text-[11px] bg-slate-50 dark:bg-slate-950 rounded-lg px-3 py-1.5 gap-2">
                {j.lines.map((l, idx) => (
                  <React.Fragment key={idx}>
                    <div className="col-span-6">{l.accountCode} {l.accountName}</div>
                    <div className="col-span-3 text-right tabular-nums">{l.debitPaisa > 0 ? `Dr ${formatBDT(l.debitPaisa)}` : ''}</div>
                    <div className="col-span-3 text-right tabular-nums">{l.creditPaisa > 0 ? `Cr ${formatBDT(l.creditPaisa)}` : ''}</div>
                  </React.Fragment>
                ))}
              </div>
            </div>
          ))}
          {journals.length === 0 && <div className="py-8 text-center text-xs text-slate-400">No posted journal entries yet.</div>}
        </div>
      </div>
    </div>
  );
}

export function GeneralLedgerView() {
  const { accounts, journals } = useErp();
  const [selectedAccId, setSelectedAccId] = useState('acc-1000');

  const account = accounts.find((a) => a.id === selectedAccId);
  const rows = useMemo(() => {
    const out: { date: string; ref: string; desc: string; dr: number; cr: number }[] = [];
    journals
      .slice()
      .reverse()
      .forEach((j) => {
        j.lines.forEach((l) => {
          if (l.accountId === selectedAccId) {
            out.push({ date: j.date, ref: j.entryNumber, desc: j.description, dr: l.debitPaisa, cr: l.creditPaisa });
          }
        });
      });
    return out;
  }, [journals, selectedAccId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select value={selectedAccId} onChange={(e) => setSelectedAccId(e.target.value)} className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name} ({formatBDT(a.balancePaisa)})</option>)}
        </select>
        {account && (
          <div className="text-xs font-semibold tabular-nums">
            Current Ledger Balance: <span className="text-[#0B2545] dark:text-teal-300">{formatBDT(account.balancePaisa)}</span>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="text-left py-3 px-4">Date</th>
              <th className="text-left py-3 px-4">Journal</th>
              <th className="text-left py-3 px-4">Description</th>
              <th className="text-right py-3 px-4">Debit</th>
              <th className="text-right py-3 px-4">Credit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                <td className="py-2.5 px-4 tabular-nums">{formatDateDDMMYYYY(r.date)}</td>
                <td className="py-2.5 px-4 font-mono">{r.ref}</td>
                <td className="py-2.5 px-4">{r.desc}</td>
                <td className="py-2.5 px-4 text-right tabular-nums">{r.dr > 0 ? formatBDT(r.dr) : '-'}</td>
                <td className="py-2.5 px-4 text-right tabular-nums">{r.cr > 0 ? formatBDT(r.cr) : '-'}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-400">No entries posted to this account yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function TrialBalanceView() {
  const { accounts } = useErp();
  const rows = accounts
    .filter((a) => a.balancePaisa !== 0)
    .map((a) => {
      const isDebitNormal = a.type === 'asset' || a.type === 'expense';
      const dr = isDebitNormal ? (a.balancePaisa > 0 ? a.balancePaisa : 0) : a.balancePaisa < 0 ? -a.balancePaisa : 0;
      const cr = !isDebitNormal ? (a.balancePaisa > 0 ? a.balancePaisa : 0) : a.balancePaisa < 0 ? -a.balancePaisa : 0;
      return { code: a.code, name: a.name, type: a.type, dr, cr };
    });
  const totDr = rows.reduce((s, r) => s + r.dr, 0);
  const totCr = rows.reduce((s, r) => s + r.cr, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className={`text-xs font-semibold tabular-nums ${totDr === totCr ? 'text-[#0D9488]' : 'text-red-600'}`}>
          {totDr === totCr ? 'Trial Balance Verified: Total Debit = Total Credit' : 'Trial Balance Out of Balance — Review Journal Entries'}
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => exportTableToPdf('Trial Balance', `As of ${formatDateDDMMYYYY(todayISO())}`, ['Code', 'Account', 'Type', 'Debit (BDT)', 'Credit (BDT)'], rows.map((r) => [r.code, r.name, r.type, r.dr / 100, r.cr / 100]), 'DMS-Trial-Balance.pdf')}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            onClick={() => exportToExcel('DMS-Trial-Balance.xlsx', 'TrialBalance', ['Code', 'Account', 'Type', 'Debit', 'Credit'], rows.map((r) => [r.code, r.name, r.type, r.dr / 100, r.cr / 100]))}
            className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
          >
            Excel
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="text-left py-3 px-4">Code</th>
              <th className="text-left py-3 px-4">Account Name</th>
              <th className="text-left py-3 px-4">Category</th>
              <th className="text-right py-3 px-4">Debit (BDT)</th>
              <th className="text-right py-3 px-4">Credit (BDT)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code} className="border-t border-slate-100 dark:border-slate-800">
                <td className="py-2.5 px-4 font-mono">{r.code}</td>
                <td className="py-2.5 px-4 font-medium">{r.name}</td>
                <td className="py-2.5 px-4 capitalize text-slate-500">{r.type}</td>
                <td className="py-2.5 px-4 text-right tabular-nums">{r.dr > 0 ? formatBDT(r.dr) : '-'}</td>
                <td className="py-2.5 px-4 text-right tabular-nums">{r.cr > 0 ? formatBDT(r.cr) : '-'}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-[#0B2545] bg-slate-50 dark:bg-slate-950 font-bold">
              <td colSpan={3} className="py-3 px-4">Totals</td>
              <td className="py-3 px-4 text-right tabular-nums">{formatBDT(totDr)}</td>
              <td className="py-3 px-4 text-right tabular-nums">{formatBDT(totCr)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ProfitLossView() {
  const { accounts } = useErp();
  const income = accounts.filter((a) => a.type === 'income' && a.balancePaisa !== 0);
  const cogs = accounts.filter((a) => a.code === '5000');
  const opExp = accounts.filter((a) => a.type === 'expense' && a.code !== '5000' && a.balancePaisa !== 0);

  const totalIncome = income.reduce((s, a) => s + a.balancePaisa, 0);
  const totalCogs = cogs.reduce((s, a) => s + a.balancePaisa, 0);
  const grossProfit = totalIncome - totalCogs;
  const totalOpExp = opExp.reduce((s, a) => s + a.balancePaisa, 0);
  const netProfit = grossProfit - totalOpExp;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-3xl space-y-5 text-xs">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
        <h3 className="text-base font-bold text-[#0B2545] dark:text-white">Profit &amp; Loss Statement (Income Statement)</h3>
        <p className="text-slate-500">Generated strictly from posted Double-Entry General Ledger balances</p>
      </div>

      <div className="space-y-2">
        <div className="font-semibold text-slate-700 dark:text-slate-300">Revenue &amp; Income</div>
        {income.map((a) => (
          <div key={a.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 tabular-nums">
            <span>{a.code} {a.name}</span><span>{formatBDT(a.balancePaisa)}</span>
          </div>
        ))}
        <div className="flex justify-between font-bold pt-1 tabular-nums"><span>Total Income</span><span>{formatBDT(totalIncome)}</span></div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between py-1 tabular-nums"><span>Cost of Goods Sold (5000)</span><span>-{formatBDT(totalCogs)}</span></div>
        <div className="flex justify-between font-bold text-sm text-[#0D9488] py-2 border-y border-slate-200 dark:border-slate-800 tabular-nums">
          <span>Gross Profit</span><span>{formatBDT(grossProfit)}</span>
        </div>
      </div>

      <div className="space-y-2">
        <div className="font-semibold text-slate-700 dark:text-slate-300">Operating Expenses &amp; Discounts</div>
        {opExp.map((a) => (
          <div key={a.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 tabular-nums">
            <span>{a.code} {a.name}</span><span>{formatBDT(a.balancePaisa)}</span>
          </div>
        ))}
        <div className="flex justify-between font-bold pt-1 tabular-nums"><span>Total Operating Expenses</span><span>{formatBDT(totalOpExp)}</span></div>
      </div>

      <div className={`flex justify-between font-bold text-base py-3 border-t-2 border-[#0B2545] tabular-nums ${netProfit >= 0 ? 'text-[#0D9488]' : 'text-red-600'}`}>
        <span>Net Profit / (Loss)</span><span>{formatBDT(netProfit)}</span>
      </div>
    </div>
  );
}

export function BalanceSheetView() {
  const { accounts } = useErp();
  const assets = accounts.filter((a) => a.type === 'asset' && a.balancePaisa !== 0);
  const liabilities = accounts.filter((a) => a.type === 'liability' && a.balancePaisa !== 0);
  const equity = accounts.filter((a) => a.type === 'equity' && a.balancePaisa !== 0);
  const currentEarnings =
    accounts.filter((a) => a.type === 'income').reduce((s, a) => s + a.balancePaisa, 0) -
    accounts.filter((a) => a.type === 'expense').reduce((s, a) => s + a.balancePaisa, 0);

  const totalAssets = assets.reduce((s, a) => s + a.balancePaisa, 0);
  const totalLiab = liabilities.reduce((s, a) => s + a.balancePaisa, 0);
  const totalEq = equity.reduce((s, a) => s + a.balancePaisa, 0) + currentEarnings;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#0B2545] dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">Assets</h3>
        {assets.map((a) => (
          <div key={a.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 tabular-nums">
            <span>{a.code} {a.name}</span><span>{formatBDT(a.balancePaisa)}</span>
          </div>
        ))}
        <div className="flex justify-between font-bold text-sm pt-2 border-t-2 border-[#0B2545] tabular-nums">
          <span>Total Assets</span><span>{formatBDT(totalAssets)}</span>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">Liabilities</h3>
          {liabilities.map((a) => (
            <div key={a.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 tabular-nums">
              <span>{a.code} {a.name}</span><span>{formatBDT(a.balancePaisa)}</span>
            </div>
          ))}
          <div className="flex justify-between font-semibold tabular-nums"><span>Total Liabilities</span><span>{formatBDT(totalLiab)}</span></div>
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">Equity</h3>
          {equity.map((a) => (
            <div key={a.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 tabular-nums">
              <span>{a.code} {a.name}</span><span>{formatBDT(a.balancePaisa)}</span>
            </div>
          ))}
          <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800 tabular-nums">
            <span>Current Period Net Earnings</span><span>{formatBDT(currentEarnings)}</span>
          </div>
          <div className="flex justify-between font-semibold tabular-nums"><span>Total Equity</span><span>{formatBDT(totalEq)}</span></div>
        </div>

        <div className="flex justify-between font-bold text-sm pt-2 border-t-2 border-[#0B2545] tabular-nums">
          <span>Total Liabilities &amp; Equity</span><span>{formatBDT(totalLiab + totalEq)}</span>
        </div>
      </div>
    </div>
  );
}

export function CashFlowView() {
  const { accounts, journals } = useErp();
  const cashAccIds = new Set(accounts.filter((a) => a.isPaymentAccount).map((a) => a.id));

  let operatingIn = 0, operatingOut = 0, financingIn = 0, financingOut = 0;
  journals.filter((j) => j.status === 'posted').forEach((j) => {
    j.lines.forEach((l) => {
      if (!cashAccIds.has(l.accountId)) return;
      if (j.referenceType === 'manual' && j.description.toLowerCase().includes('capital')) {
        financingIn += l.debitPaisa;
        financingOut += l.creditPaisa;
      } else if (j.referenceType !== 'transfer') {
        operatingIn += l.debitPaisa;
        operatingOut += l.creditPaisa;
      }
    });
  });

  const netOperating = operatingIn - operatingOut;
  const netFinancing = financingIn - financingOut;
  const endingCash = accounts.filter((a) => a.isPaymentAccount).reduce((s, a) => s + a.balancePaisa, 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-2xl space-y-4 text-xs tabular-nums">
      <h3 className="text-base font-bold text-[#0B2545] dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">Cash Flow Statement</h3>
      <div className="space-y-2">
        <div className="font-semibold">Operating Cash Flows</div>
        <div className="flex justify-between"><span>Cash Receipts (Sales, Collections &amp; Income)</span><span className="text-[#0D9488]">{formatBDT(operatingIn)}</span></div>
        <div className="flex justify-between"><span>Cash Payments (Purchases, Suppliers &amp; Expenses)</span><span className="text-red-600">-{formatBDT(operatingOut)}</span></div>
        <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-1"><span>Net Operating Cash Flow</span><span>{formatBDT(netOperating)}</span></div>
      </div>
      <div className="space-y-2">
        <div className="font-semibold">Financing Cash Flows</div>
        <div className="flex justify-between"><span>Capital Inflows</span><span>{formatBDT(financingIn)}</span></div>
        <div className="flex justify-between"><span>Drawings / Outflows</span><span>-{formatBDT(financingOut)}</span></div>
        <div className="flex justify-between font-semibold border-t border-slate-200 dark:border-slate-800 pt-1"><span>Net Financing Cash Flow</span><span>{formatBDT(netFinancing)}</span></div>
      </div>
      <div className="flex justify-between text-base font-bold border-t-2 border-[#0B2545] pt-3">
        <span>Total Liquid Cash, Bank &amp; MFS Balance</span><span>{formatBDT(endingCash)}</span>
      </div>
    </div>
  );
}
