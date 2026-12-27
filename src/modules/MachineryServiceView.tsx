import React, { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Plus } from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { COMPANY_ID, db } from '../firebase';
import { formatBDT, formatDateDDMMYYYY, todayISO, toPaisa } from '../utils/formatters';
import { createServiceOrderRecord } from '../services/erpService';

export function MachineryServiceView() {
  const { machines, serviceOrders, customers, refreshSection, notify } = useErp();
  const [tab, setTab] = useState<'assets' | 'orders'>('assets');
  const [mForm, setMForm] = useState({ machineName: '', brand: '', model: '', serialNumber: '', customerId: '', warrantyEnd: '', nextServiceDate: '' });
  const [sForm, setSForm] = useState({ machineId: '', complaint: '', technician: '', sparePartsUsed: '', cost: '0', charge: '0', nextServiceDate: '' });

  const handleAddMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = customers.find((c) => c.id === mForm.customerId);
    if (!cust) return notify('Select a customer.', 'error');
    const now = new Date().toISOString();
    await setDoc(doc(db, 'machineAssets', `mac-${Date.now()}`), {
      companyId: COMPANY_ID,
      machineName: mForm.machineName.trim(),
      brand: mForm.brand.trim(),
      model: mForm.model.trim(),
      serialNumber: mForm.serialNumber.trim(),
      customerId: cust.id,
      customerName: cust.orgName || cust.name,
      saleDate: todayISO(),
      installationDate: todayISO(),
      warrantyStart: todayISO(),
      warrantyEnd: mForm.warrantyEnd,
      nextServiceDate: mForm.nextServiceDate,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    setMForm({ machineName: '', brand: '', model: '', serialNumber: '', customerId: '', warrantyEnd: '', nextServiceDate: '' });
    await refreshSection('machines');
    notify('Machine asset registered.', 'success');
  };

  const handleAddOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = machines.find((x) => x.id === sForm.machineId);
    if (!m) return notify('Select a registered machine.', 'error');
    await createServiceOrderRecord({
      machineId: m.id,
      machineName: m.machineName,
      serialNumber: m.serialNumber,
      customerName: m.customerName,
      complaint: sForm.complaint.trim(),
      technician: sForm.technician.trim(),
      sparePartsUsed: sForm.sparePartsUsed.trim(),
      costPaisa: toPaisa(sForm.cost),
      chargePaisa: toPaisa(sForm.charge),
      serviceDate: todayISO(),
      nextServiceDate: sForm.nextServiceDate,
      status: 'open',
    });
    setSForm({ machineId: '', complaint: '', technician: '', sparePartsUsed: '', cost: '0', charge: '0', nextServiceDate: '' });
    await refreshSection('serviceOrders');
    notify('Service work order created.', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs w-fit">
        <button onClick={() => setTab('assets')} className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${tab === 'assets' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Registered Machines ({machines.length})
        </button>
        <button onClick={() => setTab('orders')} className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${tab === 'orders' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-600 dark:text-slate-400'}`}>
          Service Work Orders ({serviceOrders.length})
        </button>
      </div>

      {tab === 'assets' ? (
        <div className="space-y-4">
          <form onSubmit={handleAddMachine} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <input required placeholder="Machine Name *" value={mForm.machineName} onChange={(e) => setMForm({ ...mForm, machineName: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Brand / Model" value={mForm.brand} onChange={(e) => setMForm({ ...mForm, brand: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required placeholder="Serial Number *" value={mForm.serialNumber} onChange={(e) => setMForm({ ...mForm, serialNumber: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono" />
            <select required value={mForm.customerId} onChange={(e) => setMForm({ ...mForm, customerId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="">Customer...</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.orgName || c.name}</option>)}
            </select>
            <input type="date" title="Warranty End" value={mForm.warrantyEnd} onChange={(e) => setMForm({ ...mForm, warrantyEnd: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="date" title="Next Service Date" value={mForm.nextServiceDate} onChange={(e) => setMForm({ ...mForm, nextServiceDate: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0B2545] text-white font-medium rounded-lg cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Register Machine
            </button>
          </form>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-3 px-4">Machine</th>
                  <th className="text-left py-3 px-4">Serial No</th>
                  <th className="text-left py-3 px-4">Customer</th>
                  <th className="text-left py-3 px-4">Warranty End</th>
                  <th className="text-left py-3 px-4">Next Service</th>
                  <th className="text-left py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {machines.map((m) => (
                  <tr key={m.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-3 px-4 font-medium">{m.machineName} <span className="text-slate-400">({m.brand})</span></td>
                    <td className="py-3 px-4 font-mono">{m.serialNumber}</td>
                    <td className="py-3 px-4">{m.customerName}</td>
                    <td className="py-3 px-4 tabular-nums">{formatDateDDMMYYYY(m.warrantyEnd)}</td>
                    <td className="py-3 px-4 tabular-nums">{formatDateDDMMYYYY(m.nextServiceDate)}</td>
                    <td className="py-3 px-4 capitalize">{m.status.replace('_', ' ')}</td>
                  </tr>
                ))}
                {machines.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-400">No machinery registered yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleAddOrder} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <select required value={sForm.machineId} onChange={(e) => setSForm({ ...sForm, machineId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="">Select Machine...</option>
              {machines.map((m) => <option key={m.id} value={m.id}>{m.machineName} [{m.serialNumber}]</option>)}
            </select>
            <input required placeholder="Complaint / Issue *" value={sForm.complaint} onChange={(e) => setSForm({ ...sForm, complaint: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required placeholder="Service Technician *" value={sForm.technician} onChange={(e) => setSForm({ ...sForm, technician: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Spare Parts Used" value={sForm.sparePartsUsed} onChange={(e) => setSForm({ ...sForm, sparePartsUsed: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="number" step="0.01" placeholder="Service Charge (BDT)" value={sForm.charge} onChange={(e) => setSForm({ ...sForm, charge: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
            <button type="submit" className="px-4 py-2 bg-[#0D9488] text-white font-medium rounded-lg cursor-pointer">Create Work Order</button>
          </form>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-3 px-4">Order No</th>
                  <th className="text-left py-3 px-4">Machine / Serial</th>
                  <th className="text-left py-3 px-4">Customer</th>
                  <th className="text-left py-3 px-4">Complaint</th>
                  <th className="text-left py-3 px-4">Technician</th>
                  <th className="text-right py-3 px-4">Charge</th>
                  <th className="text-left py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody>
                {serviceOrders.map((o) => (
                  <tr key={o.id} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-3 px-4 font-mono">{o.orderNumber}</td>
                    <td className="py-3 px-4">{o.machineName} <div className="text-[10px] font-mono text-slate-500">{o.serialNumber}</div></td>
                    <td className="py-3 px-4">{o.customerName}</td>
                    <td className="py-3 px-4">{o.complaint}</td>
                    <td className="py-3 px-4">{o.technician}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatBDT(o.chargePaisa)}</td>
                    <td className="py-3 px-4 capitalize">{o.status}</td>
                  </tr>
                ))}
                {serviceOrders.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-400">No service work orders yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
