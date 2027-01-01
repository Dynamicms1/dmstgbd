import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { COMPANY_ID, db, handleFirestoreError, OperationType } from '../firebase';
import {
  ACCOUNT_IDS,
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_COMPANY_SETTINGS,
  DMS_SAMPLE_ANALYZER_IMG,
  DMS_SAMPLE_REAGENT_IMG,
} from '../constants/accounts';
import {
  Account,
  AccountType,
  CompanySettings,
  Customer,
  JournalEntry,
  JournalLine,
  LineItem,
  MachineAsset,
  Product,
  Purchase,
  Receipt,
  Sale,
  ServiceOrder,
  SplitPayment,
  Supplier,
  UserProfile,
} from '../types/erp';
import {
  amountToWordsBn,
  amountToWordsEn,
  nowTimeDhaka,
  todayISO,
} from '../utils/formatters';

// Calculate signed balance delta based on normal balance rule:
// Assets & Expenses increase with DEBIT (+debit - credit)
// Liabilities, Equity & Income increase with CREDIT (+credit - debit)
export function computeBalanceDelta(type: AccountType, debitPaisa: number, creditPaisa: number): number {
  if (type === 'asset' || type === 'expense') {
    return debitPaisa - creditPaisa;
  }
  return creditPaisa - debitPaisa;
}

export async function logAudit(
  user: UserProfile,
  action: string,
  module: string,
  recordId: string,
  summary: string
): Promise<void> {
  try {
    const id = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await setDoc(doc(db, 'auditLogs', id), {
      companyId: COMPANY_ID,
      userId: user.uid,
      userName: user.displayName || user.email,
      action,
      module,
      recordId,
      summary: summary.slice(0, 490),
      createdAt: new Date().toISOString(),
    });
  } catch (e) {
    // Non-fatal for audit helper; log context
    console.warn('Audit log write skipped:', e);
  }
}

function safeText(val: string | undefined | null, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

function safeUserName(user: UserProfile): string {
  return safeText(user.displayName || user.email || 'DMS User', 120);
}

async function readAccountsForTx(
  tx: Parameters<Parameters<typeof runTransaction>[1]>[0],
  accountIds: string[]
): Promise<Map<string, number>> {
  const uniqueIds = Array.from(new Set(accountIds.filter(Boolean)));
  const balances = new Map<string, number>();
  for (const id of uniqueIds) {
    const snap = await tx.get(doc(db, 'accounts', id));
    if (!snap.exists()) {
      throw new Error(`Required ledger account "${id}" is missing. Refresh the page as Admin to initialize Chart of Accounts.`);
    }
    const val = snap.data().balancePaisa;
    balances.set(id, typeof val === 'number' && Number.isFinite(val) ? val : 0);
  }
  return balances;
}

export async function initializeCompanyAndCOA(user: UserProfile): Promise<void> {
  const settingsRef = doc(db, 'settings', COMPANY_ID);
  const now = new Date().toISOString();

  try {
    const snap = await getDoc(settingsRef);
    if (!snap.exists() && (user.role === 'super_admin' || user.role === 'admin')) {
      await setDoc(settingsRef, {
        ...DEFAULT_COMPANY_SETTINGS,
        updatedAt: now,
        updatedBy: user.uid,
      });
    }
  } catch (e) {
    console.warn('Settings init note:', e);
  }

  // Ensure all default Chart of Accounts exist (idempotent: only creates missing accounts)
  if (['super_admin', 'admin', 'manager', 'accountant'].includes(user.role)) {
    try {
      const existingAccs = await getDocs(
        query(collection(db, 'accounts'), where('companyId', '==', COMPANY_ID), limit(100))
      );
      const existingIds = new Set(existingAccs.docs.map((d) => d.id));
      const missing = DEFAULT_CHART_OF_ACCOUNTS.filter((def) => !existingIds.has(def.id));
      if (missing.length > 0) {
        const batch = writeBatch(db);
        for (const def of missing) {
          batch.set(doc(db, 'accounts', def.id), {
            companyId: COMPANY_ID,
            code: def.code,
            name: def.name,
            nameBn: def.nameBn,
            type: def.type,
            subType: def.subType,
            balancePaisa: 0,
            openingBalancePaisa: 0,
            isPaymentAccount: def.isPaymentAccount,
            isSystem: def.isSystem,
            active: true,
            provider: def.provider || '',
            createdAt: now,
            updatedAt: now,
            createdBy: user.uid,
          });
        }
        await batch.commit();
        if (existingAccs.empty) {
          await logAudit(user, 'INIT_COA', 'accounting', 'coa-default', 'Initialized default DMS Chart of Accounts');
        }
      }
    } catch (err) {
      console.warn('COA init note:', err);
    }
  }
}

// Optional starter catalog loader (triggered ONLY by explicit user button click, never auto-seeded stats)
export async function loadStarterCatalog(user: UserProfile): Promise<void> {
  const now = new Date().toISOString();
  const batch = writeBatch(db);

  const starterProducts = [
    {
      id: 'prod-bio-glu-100',
      name: 'Glucose GOD-PAP Reagent Kit (4x100ml)',
      sku: 'DMS-BIO-001',
      barcode: '8941234000011',
      category: 'Biochemistry Reagents',
      brand: 'Erba Mannheim',
      manufacturer: 'Erba Lachema',
      unit: 'Kit',
      purchasePricePaisa: 85000,
      wholesalePricePaisa: 110000,
      retailPricePaisa: 125000,
      minStock: 10,
      currentStock: 0,
      warrantyMonths: 0,
      trackBatch: true,
      trackSerial: false,
      imageUrl: DMS_SAMPLE_REAGENT_IMG,
      description: 'Enzymatic colorimetric test kit for quantitative glucose determination.',
    },
    {
      id: 'prod-bio-chol-100',
      name: 'Cholesterol Total Reagent Kit (2x100ml)',
      sku: 'DMS-BIO-002',
      barcode: '8941234000028',
      category: 'Biochemistry Reagents',
      brand: 'Human Diagnostics',
      manufacturer: 'Human GmbH',
      unit: 'Kit',
      purchasePricePaisa: 145000,
      wholesalePricePaisa: 185000,
      retailPricePaisa: 210000,
      minStock: 8,
      currentStock: 0,
      warrantyMonths: 0,
      trackBatch: true,
      trackSerial: false,
      imageUrl: DMS_SAMPLE_REAGENT_IMG,
      description: 'Lipid profile total cholesterol reagent for semi/fully automated analyzers.',
    },
    {
      id: 'prod-hem-dil-20l',
      name: 'Hematology 3-Part Diluent (20L)',
      sku: 'DMS-HEM-001',
      barcode: '8941234000035',
      category: 'Hematology Reagents',
      brand: 'Mindray',
      manufacturer: 'Mindray Bio-Medical',
      unit: 'Can',
      purchasePricePaisa: 220000,
      wholesalePricePaisa: 270000,
      retailPricePaisa: 300000,
      minStock: 6,
      currentStock: 0,
      warrantyMonths: 0,
      trackBatch: true,
      trackSerial: false,
      imageUrl: DMS_SAMPLE_REAGENT_IMG,
      description: 'Isotonic diluent for automated 3-part differential hematology analyzers.',
    },
    {
      id: 'prod-mac-hem-3p',
      name: 'Automated 3-Part Hematology Analyzer',
      sku: 'DMS-MAC-001',
      barcode: '8941234000042',
      category: 'Medical Machinery',
      brand: 'HemaFlow',
      manufacturer: 'NaviMed Diagnostics',
      unit: 'Unit',
      purchasePricePaisa: 28500000,
      wholesalePricePaisa: 34000000,
      retailPricePaisa: 37500000,
      minStock: 2,
      currentStock: 0,
      warrantyMonths: 12,
      trackBatch: false,
      trackSerial: true,
      imageUrl: DMS_SAMPLE_ANALYZER_IMG,
      description: '60 tests/hour compact automated hematology analyzer with touchscreen.',
    },
    {
      id: 'prod-con-tube-edta',
      name: 'EDTA K3 Vacuum Blood Collection Tube (100/Box)',
      sku: 'DMS-CON-001',
      barcode: '8941234000059',
      category: 'Laboratory Consumables',
      brand: 'BD Vacutainer',
      manufacturer: 'Becton Dickinson',
      unit: 'Box',
      purchasePricePaisa: 42000,
      wholesalePricePaisa: 52000,
      retailPricePaisa: 60000,
      minStock: 20,
      currentStock: 0,
      warrantyMonths: 0,
      trackBatch: true,
      trackSerial: false,
      description: '3ml lavender cap EDTA K3 vacuum blood collection tubes.',
    },
  ];

  for (const p of starterProducts) {
    batch.set(
      doc(db, 'products', p.id),
      {
        ...p,
        companyId: COMPANY_ID,
        active: true,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        updatedBy: user.uid,
      },
      { merge: true }
    );
  }

  batch.set(
    doc(db, 'customers', 'cust-walk-in'),
    {
      companyId: COMPANY_ID,
      code: 'CUS-0001',
      name: 'Walk-in Customer',
      orgName: 'Counter Sale',
      customerType: 'individual',
      phone: '01700000000',
      address: 'Tangail',
      openingBalancePaisa: 0,
      currentBalancePaisa: 0,
      creditLimitPaisa: 0,
      paymentTerms: 'Cash on Delivery',
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: user.uid,
    },
    { merge: true }
  );

  batch.set(
    doc(db, 'customers', 'cust-tangail-diag'),
    {
      companyId: COMPANY_ID,
      code: 'CUS-0002',
      name: 'Dr. Mahbubur Rahman',
      orgName: 'Tangail Diagnostic & Hospital',
      customerType: 'diagnostic_center',
      phone: '01711223344',
      address: 'Medical College Road, Tangail',
      openingBalancePaisa: 0,
      currentBalancePaisa: 0,
      creditLimitPaisa: 20000000,
      paymentTerms: 'Net 15 Days',
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: user.uid,
    },
    { merge: true }
  );

  batch.set(
    doc(db, 'suppliers', 'sup-dhaka-med'),
    {
      companyId: COMPANY_ID,
      code: 'SUP-0001',
      companyName: 'MedTech Diagnostics Bangladesh Ltd.',
      contactPerson: 'Kamrul Hasan',
      phone: '01811223344',
      address: 'Mitford Road, Dhaka',
      openingBalancePaisa: 0,
      currentBalancePaisa: 0,
      paymentTerms: 'Net 30 Days',
      active: true,
      createdAt: now,
      updatedAt: now,
      createdBy: user.uid,
    },
    { merge: true }
  );

  try {
    await batch.commit();
    await logAudit(user, 'LOAD_STARTER_CATALOG', 'settings', COMPANY_ID, 'Loaded starter medical catalog (0 stock, 0 revenue)');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

// Helper to format atomic counter IDs like DMS-2026-000001
function formatSeq(prefix: string, year: number, seq: number): string {
  return `${prefix}-${year}-${String(seq).padStart(6, '0')}`;
}

export async function createPurchaseTransaction(params: {
  user: UserProfile;
  date: string;
  supplier: Supplier;
  items: Array<LineItem & { mfgDate?: string }>;
  discountPaisa: number;
  vatPaisa: number;
  transportPaisa: number;
  otherChargesPaisa: number;
  paidPaisa: number;
  paymentAccount?: Account;
  remarks?: string;
  isOrderOnly?: boolean;
  idempotencyKey: string;
}): Promise<Purchase> {
  const { user, date, supplier, items, remarks, isOrderOnly, idempotencyKey } = params;
  if (!items.length) throw new Error('Please add at least one product.');
  if (items.length > 50) throw new Error('A single purchase can contain at most 50 line items.');

  const safeItems = items.map((it) => {
    const qty = Math.max(1, Math.round(Number(it.qty) || 0));
    const unitPricePaisa = Math.max(0, Math.round(Number(it.unitPricePaisa) || 0));
    const totalPaisa = Math.max(0, Math.round(Number(it.totalPaisa) || qty * unitPricePaisa));
    return {
      ...it,
      productName: safeText(it.productName, 180),
      sku: safeText(it.sku, 64),
      unit: safeText(it.unit, 40),
      qty,
      unitPricePaisa,
      unitCostPaisa: Math.max(0, Math.round(Number(it.unitCostPaisa) || unitPricePaisa)),
      discountPaisa: Math.max(0, Math.round(Number(it.discountPaisa) || 0)),
      totalPaisa,
      batchNumber: safeText(it.batchNumber, 80),
      mfgDate: safeText(it.mfgDate, 20),
      expiryDate: safeText(it.expiryDate, 20),
    };
  });

  const discountPaisa = Math.max(0, Math.round(Number(params.discountPaisa) || 0));
  const vatPaisa = Math.max(0, Math.round(Number(params.vatPaisa) || 0));
  const transportPaisa = Math.max(0, Math.round(Number(params.transportPaisa) || 0));
  const otherChargesPaisa = Math.max(0, Math.round(Number(params.otherChargesPaisa) || 0));
  const paidPaisa = Math.max(0, Math.round(Number(params.paidPaisa) || 0));
  const paymentAccount = params.paymentAccount;

  const now = new Date().toISOString();
  const safeDate = safeText(date || todayISO(), 20);
  const year = parseInt(safeDate.slice(0, 4), 10) || new Date().getFullYear();

  const subtotalPaisa = safeItems.reduce((s, it) => s + it.totalPaisa, 0);
  const grandTotalPaisa = Math.max(0, subtotalPaisa - discountPaisa + vatPaisa + transportPaisa + otherChargesPaisa);
  const effectivePaid = isOrderOnly ? 0 : Math.min(paidPaisa, grandTotalPaisa);
  const duePaisa = Math.max(0, grandTotalPaisa - effectivePaid);
  const postJournal = !isOrderOnly && grandTotalPaisa > 0;

  if (effectivePaid > 0 && !paymentAccount) {
    throw new Error('Select a payment account for the paid amount.');
  }

  try {
    return await runTransaction(db, async (tx) => {
      // Idempotency guard
      const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        throw new Error('This purchase was already submitted (duplicate prevented).');
      }

      // Counter
      const counterId = isOrderOnly ? `po_${year}` : `purchase_${year}`;
      const counterRef = doc(db, 'counters', counterId);
      const counterSnap = await tx.get(counterRef);
      const nextSeq = (counterSnap.exists() ? (counterSnap.data().value as number) : 0) + 1;
      const invoiceNumber = formatSeq(isOrderOnly ? 'PO' : 'PUR', year, nextSeq);

      // Read ALL required documents up front (strictly before any writes)
      const productSnaps: Record<string, Product> = {};
      if (!isOrderOnly) {
        for (const it of safeItems) {
          const pSnap = await tx.get(doc(db, 'products', it.productId));
          if (!pSnap.exists()) throw new Error(`Product not found: ${it.productName}`);
          productSnaps[it.productId] = { id: pSnap.id, ...(pSnap.data() as Omit<Product, 'id'>) };
        }
      }

      let currentSupplierBalance = 0;
      if (postJournal && duePaisa > 0) {
        const supSnap = await tx.get(doc(db, 'suppliers', supplier.id));
        if (!supSnap.exists()) throw new Error(`Supplier not found: ${supplier.companyName}`);
        const bal = supSnap.data().currentBalancePaisa;
        currentSupplierBalance = typeof bal === 'number' && Number.isFinite(bal) ? bal : 0;
      }

      const accountIdsToRead: string[] = [];
      if (postJournal) {
        accountIdsToRead.push(ACCOUNT_IDS.INVENTORY);
        if (effectivePaid > 0 && paymentAccount) accountIdsToRead.push(paymentAccount.id);
        if (duePaisa > 0) accountIdsToRead.push(ACCOUNT_IDS.AP);
      }
      const accountBalances = postJournal
        ? await readAccountsForTx(tx, accountIdsToRead)
        : new Map<string, number>();

      const jCounterRef = doc(db, 'counters', `journal_${year}`);
      const jCounterSnap = postJournal ? await tx.get(jCounterRef) : null;
      const nextJSeq = (jCounterSnap?.exists() ? (jCounterSnap.data().value as number) : 0) + 1;
      const entryNumber = formatSeq('JRN', year, nextJSeq);

      // Write idempotency & counter
      tx.set(idemRef, { companyId: COMPANY_ID, createdBy: user.uid, createdAt: now });
      tx.set(counterRef, { companyId: COMPANY_ID, value: nextSeq, updatedAt: now });

      const purchaseId = `pur-${Date.now()}-${nextSeq}`;
      let journalEntryId = '';

      if (!isOrderOnly) {
        // Weighted Average Cost update & Batch / Stock Movement creation
        const runningProductStock = new Map<string, { qty: number; cost: number }>();
        for (const it of safeItems) {
          const p = productSnaps[it.productId];
          const prevState = runningProductStock.get(p.id) || {
            qty: Math.max(0, Number(p.currentStock) || 0),
            cost: Math.max(0, Number(p.purchasePricePaisa) || 0),
          };
          const oldQty = prevState.qty;
          const oldCost = prevState.cost;
          const newQty = oldQty + it.qty;
          const landUnitCost = Math.round(
            (it.totalPaisa +
              (subtotalPaisa > 0
                ? ((transportPaisa + otherChargesPaisa - discountPaisa) * it.totalPaisa) / subtotalPaisa
                : 0)) /
              it.qty
          );
          const safeUnitCost = Number.isFinite(landUnitCost) ? Math.max(0, landUnitCost) : 0;
          const weightedAvgCost =
            newQty > 0 ? Math.round((oldQty * oldCost + it.qty * safeUnitCost) / newQty) : safeUnitCost;

          runningProductStock.set(p.id, { qty: newQty, cost: weightedAvgCost });

          tx.update(doc(db, 'products', p.id), {
            currentStock: newQty,
            purchasePricePaisa: weightedAvgCost,
            updatedAt: now,
            updatedBy: user.uid,
          });

          if (it.batchNumber) {
            const batchId = `bat-${nextSeq}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            tx.set(doc(db, 'inventoryBatches', batchId), {
              companyId: COMPANY_ID,
              productId: p.id,
              productName: safeText(p.name, 180),
              batchNumber: it.batchNumber,
              mfgDate: it.mfgDate || '',
              expiryDate: it.expiryDate || '',
              quantity: it.qty,
              unitCostPaisa: safeUnitCost,
              supplierId: supplier.id,
              createdAt: now,
              updatedAt: now,
              createdBy: user.uid,
            });
          }

          const movId = `mov-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          tx.set(doc(db, 'stockMovements', movId), {
            companyId: COMPANY_ID,
            productId: p.id,
            productName: safeText(p.name, 180),
            type: 'purchase',
            qtyChange: it.qty,
            balanceAfter: newQty,
            unitCostPaisa: safeUnitCost,
            batchNumber: it.batchNumber || '',
            refNumber: safeText(invoiceNumber, 80),
            note: safeText(`Purchase from ${supplier.companyName}`, 300),
            createdAt: now,
            createdBy: user.uid,
          });
        }

        // Double-entry Journal (only when grandTotalPaisa > 0 so journal stays strictly valid):
        // Dr Inventory (grandTotal)
        // Cr Payment Account (effectivePaid)
        // Cr Accounts Payable (duePaisa)
        if (postJournal) {
          const lines: JournalLine[] = [
            {
              accountId: ACCOUNT_IDS.INVENTORY,
              accountCode: '1200',
              accountName: 'Inventory',
              accountType: 'asset',
              debitPaisa: grandTotalPaisa,
              creditPaisa: 0,
              memo: invoiceNumber,
            },
          ];
          const accountDeltas = new Map<string, number>();
          const addDelta = (id: string, delta: number) => {
            accountDeltas.set(id, (accountDeltas.get(id) || 0) + delta);
          };

          addDelta(ACCOUNT_IDS.INVENTORY, grandTotalPaisa);

          if (effectivePaid > 0 && paymentAccount) {
            lines.push({
              accountId: paymentAccount.id,
              accountCode: paymentAccount.code,
              accountName: paymentAccount.name,
              accountType: paymentAccount.type,
              debitPaisa: 0,
              creditPaisa: effectivePaid,
              memo: safeText(`Paid to ${supplier.companyName}`, 120),
            });
            addDelta(paymentAccount.id, computeBalanceDelta(paymentAccount.type, 0, effectivePaid));
          }
          if (duePaisa > 0) {
            lines.push({
              accountId: ACCOUNT_IDS.AP,
              accountCode: '2000',
              accountName: 'Accounts Payable',
              accountType: 'liability',
              debitPaisa: 0,
              creditPaisa: duePaisa,
              memo: safeText(`Due to ${supplier.companyName}`, 120),
            });
            addDelta(ACCOUNT_IDS.AP, duePaisa);
            tx.update(doc(db, 'suppliers', supplier.id), {
              currentBalancePaisa: currentSupplierBalance + duePaisa,
              updatedAt: now,
            });
          }

          for (const [accId, delta] of accountDeltas.entries()) {
            const cur = accountBalances.get(accId) ?? 0;
            tx.update(doc(db, 'accounts', accId), {
              balancePaisa: cur + delta,
              updatedAt: now,
            });
          }

          if (lines.length >= 2 && lines.length <= 40) {
            journalEntryId = `jrn-${Date.now()}-${nextJSeq}`;
            tx.set(jCounterRef, { companyId: COMPANY_ID, value: nextJSeq, updatedAt: now });
            const journal: Omit<JournalEntry, 'id'> = {
              companyId: COMPANY_ID,
              entryNumber,
              date: safeDate,
              postingDate: todayISO(),
              referenceType: 'purchase',
              referenceId: purchaseId,
              referenceNumber: invoiceNumber,
              description: safeText(`Purchase ${invoiceNumber} from ${supplier.companyName}`, 300),
              totalDebitPaisa: grandTotalPaisa,
              totalCreditPaisa: grandTotalPaisa,
              lines,
              status: 'posted',
              idempotencyKey,
              createdAt: now,
              updatedAt: now,
              createdBy: user.uid,
              createdByName: safeUserName(user),
            };
            tx.set(doc(db, 'journalEntries', journalEntryId), journal);
          }
        }
      }

      const purchaseDoc: Omit<Purchase, 'id'> = {
        companyId: COMPANY_ID,
        invoiceNumber,
        type: isOrderOnly ? 'order' : 'purchase',
        date: safeDate,
        supplierId: supplier.id,
        supplierName: safeText(supplier.companyName, 180),
        items: safeItems,
        subtotalPaisa,
        discountPaisa,
        vatPaisa,
        transportPaisa,
        otherChargesPaisa,
        grandTotalPaisa,
        paidPaisa: effectivePaid,
        duePaisa,
        paymentAccountId: paymentAccount?.id || '',
        paymentAccountName: paymentAccount?.name || '',
        remarks: safeText(remarks, 300),
        status: isOrderOnly ? 'pending' : 'posted',
        journalEntryId,
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      };
      tx.set(doc(db, 'purchases', purchaseId), purchaseDoc);

      return { id: purchaseId, ...purchaseDoc };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'purchases');
  }
}

export async function createSaleTransaction(params: {
  user: UserProfile;
  settings: CompanySettings;
  date: string;
  customer: Customer;
  items: LineItem[];
  overallDiscountPaisa: number;
  vatPaisa: number;
  transportPaisa: number;
  payments: SplitPayment[];
  remarks?: string;
  allowNegativeStock?: boolean;
  idempotencyKey: string;
}): Promise<{ sale: Sale; receipt: Receipt }> {
  const { user, settings, date, customer, items, overallDiscountPaisa, vatPaisa, transportPaisa, payments, remarks, allowNegativeStock, idempotencyKey } = params;
  if (!items.length) throw new Error('Cart is empty.');
  if (items.length > 50) throw new Error('A single sale invoice can contain at most 50 line items.');
  const now = new Date().toISOString();
  const timeStr = nowTimeDhaka();
  const safeDate = safeText(date || todayISO(), 20);
  const year = parseInt(safeDate.slice(0, 4), 10) || new Date().getFullYear();

  const subtotalPaisa = items.reduce((s, it) => s + it.unitPricePaisa * it.qty, 0);
  const itemDiscountPaisa = items.reduce((s, it) => s + (it.discountPaisa || 0), 0);
  const totalDiscountPaisa = Math.max(0, itemDiscountPaisa + Math.max(0, overallDiscountPaisa));
  const netSalesRevenuePaisa = Math.max(0, subtotalPaisa + Math.max(0, transportPaisa));
  if (totalDiscountPaisa > netSalesRevenuePaisa + Math.max(0, vatPaisa)) {
    throw new Error('Total discount cannot exceed invoice total.');
  }
  const grandTotalPaisa = Math.max(0, netSalesRevenuePaisa + Math.max(0, vatPaisa) - totalDiscountPaisa);
  const totalPaidPaisa = payments.reduce((s, p) => s + Math.max(0, p.amountPaisa || 0), 0);
  const appliedPaidPaisa = Math.min(totalPaidPaisa, grandTotalPaisa);
  const duePaisa = Math.max(0, grandTotalPaisa - appliedPaidPaisa);

  try {
    return await runTransaction(db, async (tx) => {
      // Idempotency
      const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists()) {
        throw new Error('This sale was already posted (duplicate prevented).');
      }

      // Read products & customer fresh inside transaction
      const custRef = doc(db, 'customers', customer.id);
      const custSnap = await tx.get(custRef);
      const freshCustomerBalance = custSnap.exists()
        ? ((custSnap.data().currentBalancePaisa as number) || 0)
        : 0;

      const productMap: Record<string, Product> = {};
      for (const it of items) {
        const pSnap = await tx.get(doc(db, 'products', it.productId));
        if (!pSnap.exists()) throw new Error(`Product not found: ${it.productName}`);
        const p = { id: pSnap.id, ...(pSnap.data() as Omit<Product, 'id'>) };
        if (!allowNegativeStock && p.currentStock < it.qty) {
          throw new Error(`Insufficient stock for ${p.name}. Available: ${p.currentStock}, Requested: ${it.qty}`);
        }
        productMap[it.productId] = p;
      }

      // Pre-read all ledger accounts touched by this sale
      const accountIdsToRead = [
        ...payments.filter((p) => p.amountPaisa > 0).map((p) => p.accountId),
        ...(duePaisa > 0 ? [ACCOUNT_IDS.AR] : []),
        ...(totalDiscountPaisa > 0 ? [ACCOUNT_IDS.DISCOUNT] : []),
        ...(netSalesRevenuePaisa > 0 ? [ACCOUNT_IDS.SALES] : []),
        ...(vatPaisa > 0 ? [ACCOUNT_IDS.VAT_PAYABLE] : []),
        ACCOUNT_IDS.COGS,
        ACCOUNT_IDS.INVENTORY,
      ];
      const accountBalances = await readAccountsForTx(tx, accountIdsToRead);

      // Counters (atomic unique numbering: DMS-2026-000001)
      const invCounterRef = doc(db, 'counters', `sale_invoice_${year}`);
      const rcpCounterRef = doc(db, 'counters', `receipt_${year}`);
      const jrnCounterRef = doc(db, 'counters', `journal_${year}`);
      const [invCSnap, rcpCSnap, jrnCSnap] = await Promise.all([
        tx.get(invCounterRef),
        tx.get(rcpCounterRef),
        tx.get(jrnCounterRef),
      ]);
      const nextInv = (invCSnap.exists() ? (invCSnap.data().value as number) : 0) + 1;
      const nextRcp = (rcpCSnap.exists() ? (rcpCSnap.data().value as number) : 0) + 1;
      const nextJrn = (jrnCSnap.exists() ? (jrnCSnap.data().value as number) : 0) + 1;

      const invoiceNumber = formatSeq(settings.invoicePrefix || 'INV', year, nextInv);
      const receiptNumber = formatSeq(settings.receiptPrefix || 'DMS', year, nextRcp);
      const entryNumber = formatSeq('JRN', year, nextJrn);

      // Commit idempotency & counters
      tx.set(idemRef, { companyId: COMPANY_ID, createdBy: user.uid, createdAt: now });
      tx.set(invCounterRef, { companyId: COMPANY_ID, value: nextInv, updatedAt: now });
      tx.set(rcpCounterRef, { companyId: COMPANY_ID, value: nextRcp, updatedAt: now });

      // Reduce stock & compute COGS using Weighted Average Cost
      let totalCogsPaisa = 0;
      const enrichedItems: LineItem[] = [];
      for (const it of items) {
        const p = productMap[it.productId];
        const costPaisa = p.purchasePricePaisa || it.unitCostPaisa || 0;
        totalCogsPaisa += costPaisa * it.qty;
        const newStock = p.currentStock - it.qty;
        tx.update(doc(db, 'products', p.id), {
          currentStock: newStock,
          updatedAt: now,
          updatedBy: user.uid,
        });

        const movId = `mov-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        tx.set(doc(db, 'stockMovements', movId), {
          companyId: COMPANY_ID,
          productId: p.id,
          productName: safeText(p.name, 180),
          type: 'sale',
          qtyChange: -it.qty,
          balanceAfter: newStock,
          unitCostPaisa: costPaisa,
          batchNumber: safeText(it.batchNumber, 80),
          refNumber: safeText(invoiceNumber, 80),
          note: safeText(`Sale to ${customer.orgName || customer.name}`, 300),
          createdAt: now,
          createdBy: user.uid,
        });

        enrichedItems.push({ ...it, unitCostPaisa: costPaisa });
      }

      // Build Double-Entry Journal (ALWAYS strictly balanced)
      const lines: JournalLine[] = [];
      const accountDeltas = new Map<string, number>();
      const addDelta = (id: string, delta: number) => {
        accountDeltas.set(id, (accountDeltas.get(id) || 0) + delta);
      };

      // Debit side: Paid accounts (capped to grandTotal)
      let remainingToApply = appliedPaidPaisa;
      for (const pay of payments) {
        if (pay.amountPaisa <= 0 || remainingToApply <= 0) continue;
        const chunk = Math.min(pay.amountPaisa, remainingToApply);
        remainingToApply -= chunk;
        lines.push({
          accountId: pay.accountId,
          accountCode: pay.accountId.replace('acc-', ''),
          accountName: pay.accountName,
          accountType: 'asset',
          debitPaisa: chunk,
          creditPaisa: 0,
          memo: pay.reference || receiptNumber,
        });
        addDelta(pay.accountId, chunk);
      }
      // Debit: Accounts Receivable (if credit sale / partial)
      if (duePaisa > 0) {
        lines.push({
          accountId: ACCOUNT_IDS.AR,
          accountCode: '1100',
          accountName: 'Accounts Receivable',
          accountType: 'asset',
          debitPaisa: duePaisa,
          creditPaisa: 0,
          memo: safeText(`Due from ${customer.name}`, 120),
        });
        addDelta(ACCOUNT_IDS.AR, duePaisa);
        tx.update(custRef, {
          currentBalancePaisa: freshCustomerBalance + duePaisa,
          updatedAt: now,
        });
      }
      // Debit: Sales Discounts (so Revenue stays gross and Discount is visible in P&L)
      if (totalDiscountPaisa > 0) {
        lines.push({
          accountId: ACCOUNT_IDS.DISCOUNT,
          accountCode: '5050',
          accountName: 'Sales Discounts',
          accountType: 'expense',
          debitPaisa: totalDiscountPaisa,
          creditPaisa: 0,
          memo: invoiceNumber,
        });
        addDelta(ACCOUNT_IDS.DISCOUNT, totalDiscountPaisa);
      }
      // Credit: Product Sales Revenue
      if (netSalesRevenuePaisa > 0) {
        lines.push({
          accountId: ACCOUNT_IDS.SALES,
          accountCode: '4000',
          accountName: 'Product Sales',
          accountType: 'income',
          debitPaisa: 0,
          creditPaisa: netSalesRevenuePaisa,
          memo: invoiceNumber,
        });
        addDelta(ACCOUNT_IDS.SALES, netSalesRevenuePaisa);
      }
      // Credit: VAT Payable
      if (vatPaisa > 0) {
        lines.push({
          accountId: ACCOUNT_IDS.VAT_PAYABLE,
          accountCode: '2100',
          accountName: 'VAT Payable',
          accountType: 'liability',
          debitPaisa: 0,
          creditPaisa: vatPaisa,
          memo: invoiceNumber,
        });
        addDelta(ACCOUNT_IDS.VAT_PAYABLE, vatPaisa);
      }
      // COGS & Inventory reduction
      if (totalCogsPaisa > 0) {
        lines.push({
          accountId: ACCOUNT_IDS.COGS,
          accountCode: '5000',
          accountName: 'Cost of Goods Sold',
          accountType: 'expense',
          debitPaisa: totalCogsPaisa,
          creditPaisa: 0,
          memo: `COGS ${invoiceNumber}`,
        });
        lines.push({
          accountId: ACCOUNT_IDS.INVENTORY,
          accountCode: '1200',
          accountName: 'Inventory',
          accountType: 'asset',
          debitPaisa: 0,
          creditPaisa: totalCogsPaisa,
          memo: `Inv Out ${invoiceNumber}`,
        });
        addDelta(ACCOUNT_IDS.COGS, totalCogsPaisa);
        addDelta(ACCOUNT_IDS.INVENTORY, -totalCogsPaisa);
      }

      const totalDebit = lines.reduce((s, l) => s + l.debitPaisa, 0);
      const totalCredit = lines.reduce((s, l) => s + l.creditPaisa, 0);
      if (totalDebit !== totalCredit) {
        throw new Error(`Accounting invariant failed: Debit (${totalDebit}) != Credit (${totalCredit})`);
      }

      for (const [accId, delta] of accountDeltas.entries()) {
        if (delta === 0) continue;
        const cur = accountBalances.get(accId) ?? 0;
        tx.update(doc(db, 'accounts', accId), {
          balancePaisa: cur + delta,
          updatedAt: now,
        });
      }

      const saleId = `sal-${Date.now()}-${nextInv}`;
      const receiptId = `rcp-${Date.now()}-${nextRcp}`;
      let journalEntryId = '';

      if (totalDebit > 0 && lines.length >= 2) {
        journalEntryId = `jrn-${Date.now()}-${nextJrn}`;
        tx.set(jrnCounterRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });
        tx.set(doc(db, 'journalEntries', journalEntryId), {
          companyId: COMPANY_ID,
          entryNumber,
          date: safeDate,
          postingDate: todayISO(),
          referenceType: 'sale',
          referenceId: saleId,
          referenceNumber: invoiceNumber,
          description: safeText(`Sale ${invoiceNumber} (${receiptNumber}) to ${customer.orgName || customer.name}`, 300),
          totalDebitPaisa: totalDebit,
          totalCreditPaisa: totalCredit,
          lines,
          status: 'posted',
          idempotencyKey,
          createdAt: now,
          updatedAt: now,
          createdBy: user.uid,
          createdByName: safeUserName(user),
        });
      }

      const saleDoc: Omit<Sale, 'id'> = {
        companyId: COMPANY_ID,
        invoiceNumber,
        receiptNumber,
        type: 'sale',
        date: safeDate,
        customerId: customer.id,
        customerName: safeText(customer.name, 160),
        customerPhone: safeText(customer.phone, 40),
        customerOrg: safeText(customer.orgName, 180),
        items: enrichedItems,
        subtotalPaisa,
        discountPaisa: totalDiscountPaisa,
        vatPaisa,
        transportPaisa,
        grandTotalPaisa,
        cogsPaisa: totalCogsPaisa,
        previousDuePaisa: freshCustomerBalance,
        paidPaisa: appliedPaidPaisa,
        duePaisa,
        payments: payments.filter((p) => p.amountPaisa > 0),
        remarks: safeText(remarks, 300),
        status: 'posted',
        journalEntryId,
        receiptId,
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      };
      tx.set(doc(db, 'sales', saleId), saleDoc);

      const receiptDoc: Omit<Receipt, 'id'> = {
        companyId: COMPANY_ID,
        receiptNumber,
        receiptType: 'sale',
        date: safeDate,
        time: timeStr,
        invoiceNumber,
        customerId: customer.id,
        customerName: safeText(customer.name, 160),
        orgName: safeText(customer.orgName, 180),
        customerPhone: safeText(customer.phone, 40),
        customerAddress: safeText(customer.address, 300),
        items: enrichedItems,
        subtotalPaisa,
        discountPaisa: totalDiscountPaisa,
        vatPaisa,
        transportPaisa,
        previousDuePaisa: freshCustomerBalance,
        grandTotalPaisa,
        paidPaisa: appliedPaidPaisa,
        duePaisa,
        payments: payments.filter((p) => p.amountPaisa > 0),
        amountInWordsBn: amountToWordsBn(appliedPaidPaisa > 0 ? appliedPaidPaisa : grandTotalPaisa),
        amountInWordsEn: amountToWordsEn(appliedPaidPaisa > 0 ? appliedPaidPaisa : grandTotalPaisa),
        preparedBy: safeUserName(user),
        note: safeText(remarks, 300),
        printCount: 0,
        saleId,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
      };
      tx.set(doc(db, 'receipts', receiptId), receiptDoc);

      // Register machinery assets automatically for serial-tracked items
      for (const it of enrichedItems) {
        const p = productMap[it.productId];
        if (p.trackSerial && it.serialNumber) {
          const macId = `mac-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          const warrantyEndDate = new Date(safeDate);
          warrantyEndDate.setMonth(warrantyEndDate.getMonth() + (p.warrantyMonths || 12));
          const asset: Omit<MachineAsset, 'id'> = {
            companyId: COMPANY_ID,
            machineName: safeText(p.name, 180),
            brand: safeText(p.brand || 'DMS', 80),
            model: safeText(p.sku, 80),
            serialNumber: safeText(it.serialNumber, 80),
            customerId: customer.id,
            customerName: safeText(customer.orgName || customer.name, 180),
            saleDate: safeDate,
            installationDate: safeDate,
            warrantyStart: safeDate,
            warrantyEnd: warrantyEndDate.toISOString().slice(0, 10),
            status: 'active',
            createdAt: now,
            updatedAt: now,
          };
          tx.set(doc(db, 'machineAssets', macId), asset);
        }
      }

      return {
        sale: { id: saleId, ...saleDoc },
        receipt: { id: receiptId, ...receiptDoc },
      };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'sales');
  }
}

export async function recordCustomerPaymentTransaction(params: {
  user: UserProfile;
  settings: CompanySettings;
  customer: Customer;
  amountPaisa: number;
  account: Account;
  method: string;
  date: string;
  reference?: string;
  note?: string;
  isAdvance?: boolean;
  idempotencyKey: string;
}): Promise<Receipt> {
  const { user, settings, customer, amountPaisa, account, method, date, reference, note, isAdvance, idempotencyKey } = params;
  if (amountPaisa <= 0) throw new Error('Payment amount must be greater than zero.');
  const now = new Date().toISOString();
  const timeStr = nowTimeDhaka();
  const year = parseInt(date.slice(0, 4), 10) || new Date().getFullYear();

  try {
    return await runTransaction(db, async (tx) => {
      const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
      if ((await tx.get(idemRef)).exists()) {
        throw new Error('This payment was already recorded (duplicate prevented).');
      }

      const custRef = doc(db, 'customers', customer.id);
      const custSnap = await tx.get(custRef);
      const prevDue = custSnap.exists() ? ((custSnap.data().currentBalancePaisa as number) || 0) : 0;

      const creditAccId = isAdvance ? ACCOUNT_IDS.CUST_ADVANCE : ACCOUNT_IDS.AR;
      const creditAccName = isAdvance ? 'Customer Advances' : 'Accounts Receivable';
      const creditAccType: AccountType = isAdvance ? 'liability' : 'asset';

      const accountBalances = await readAccountsForTx(tx, [account.id, creditAccId]);

      const payCounterRef = doc(db, 'counters', `payment_${year}`);
      const rcpCounterRef = doc(db, 'counters', `receipt_${year}`);
      const jrnCounterRef = doc(db, 'counters', `journal_${year}`);
      const [payCSnap, rcpCSnap, jrnCSnap] = await Promise.all([
        tx.get(payCounterRef),
        tx.get(rcpCounterRef),
        tx.get(jrnCounterRef),
      ]);
      const nextPay = (payCSnap.exists() ? (payCSnap.data().value as number) : 0) + 1;
      const nextRcp = (rcpCSnap.exists() ? (rcpCSnap.data().value as number) : 0) + 1;
      const nextJrn = (jrnCSnap.exists() ? (jrnCSnap.data().value as number) : 0) + 1;

      const paymentNumber = formatSeq('COL', year, nextPay);
      const receiptNumber = formatSeq(settings.receiptPrefix || 'DMS', year, nextRcp);
      const entryNumber = formatSeq('JRN', year, nextJrn);

      tx.set(idemRef, { companyId: COMPANY_ID, createdBy: user.uid, createdAt: now });
      tx.set(payCounterRef, { companyId: COMPANY_ID, value: nextPay, updatedAt: now });
      tx.set(rcpCounterRef, { companyId: COMPANY_ID, value: nextRcp, updatedAt: now });
      tx.set(jrnCounterRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });

      const lines: JournalLine[] = [
        {
          accountId: account.id,
          accountCode: account.code,
          accountName: account.name,
          accountType: account.type,
          debitPaisa: amountPaisa,
          creditPaisa: 0,
          memo: reference || paymentNumber,
        },
        {
          accountId: creditAccId,
          accountCode: isAdvance ? '2200' : '1100',
          accountName: creditAccName,
          accountType: creditAccType,
          debitPaisa: 0,
          creditPaisa: amountPaisa,
          memo: safeText(`${isAdvance ? 'Advance' : 'Due Collection'} from ${customer.name}`, 120),
        },
      ];

      tx.update(doc(db, 'accounts', account.id), {
        balancePaisa: (accountBalances.get(account.id) ?? 0) + amountPaisa,
        updatedAt: now,
      });
      tx.update(doc(db, 'accounts', creditAccId), {
        balancePaisa: (accountBalances.get(creditAccId) ?? 0) + (isAdvance ? amountPaisa : -amountPaisa),
        updatedAt: now,
      });
      if (!isAdvance) {
        tx.update(custRef, {
          currentBalancePaisa: prevDue - amountPaisa,
          updatedAt: now,
        });
      }

      const paymentId = `pay-${Date.now()}-${nextPay}`;
      const receiptId = `rcp-${Date.now()}-${nextRcp}`;
      const journalEntryId = `jrn-${Date.now()}-${nextJrn}`;

      tx.set(doc(db, 'journalEntries', journalEntryId), {
        companyId: COMPANY_ID,
        entryNumber,
        date,
        postingDate: todayISO(),
        referenceType: 'payment',
        referenceId: paymentId,
        referenceNumber: paymentNumber,
        description: safeText(`${isAdvance ? 'Customer Advance' : 'Due Collection'} ${paymentNumber} from ${customer.orgName || customer.name}`, 300),
        totalDebitPaisa: amountPaisa,
        totalCreditPaisa: amountPaisa,
        lines,
        status: 'posted',
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      });

      tx.set(doc(db, 'payments', paymentId), {
        companyId: COMPANY_ID,
        paymentNumber,
        type: isAdvance ? 'customer_advance' : 'customer_receipt',
        partyId: customer.id,
        partyName: safeText(customer.orgName || customer.name, 180),
        amountPaisa,
        accountId: account.id,
        accountName: account.name,
        method,
        date,
        reference: safeText(reference, 80),
        note: safeText(note, 300),
        journalEntryId,
        receiptId,
        status: 'posted',
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      });

      const remainingDue = isAdvance ? prevDue : Math.max(0, prevDue - amountPaisa);
      const receiptDoc: Omit<Receipt, 'id'> = {
        companyId: COMPANY_ID,
        receiptNumber,
        receiptType: 'collection',
        date,
        time: timeStr,
        invoiceNumber: paymentNumber,
        customerId: customer.id,
        customerName: safeText(customer.name, 160),
        orgName: safeText(customer.orgName, 180),
        customerPhone: safeText(customer.phone, 40),
        customerAddress: safeText(customer.address, 300),
        items: [],
        subtotalPaisa: 0,
        discountPaisa: 0,
        vatPaisa: 0,
        transportPaisa: 0,
        previousDuePaisa: prevDue,
        grandTotalPaisa: prevDue,
        paidPaisa: amountPaisa,
        duePaisa: remainingDue,
        payments: [{ accountId: account.id, accountName: account.name, method, amountPaisa, reference: safeText(reference, 80) }],
        amountInWordsBn: amountToWordsBn(amountPaisa),
        amountInWordsEn: amountToWordsEn(amountPaisa),
        preparedBy: safeUserName(user),
        note: safeText(note || (isAdvance ? 'Advance Payment (Liability)' : 'Payment against previous due — NOT new sales revenue'), 300),
        printCount: 0,
        paymentId,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
      };
      tx.set(doc(db, 'receipts', receiptId), receiptDoc);

      return { id: receiptId, ...receiptDoc };
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'payments');
  }
}

export async function recordSupplierPaymentTransaction(params: {
  user: UserProfile;
  supplier: Supplier;
  amountPaisa: number;
  account: Account;
  method: string;
  date: string;
  reference?: string;
  note?: string;
  idempotencyKey: string;
}): Promise<void> {
  const { user, supplier, amountPaisa, account, method, date, reference, note, idempotencyKey } = params;
  if (amountPaisa <= 0) throw new Error('Payment amount must be greater than zero.');
  const now = new Date().toISOString();
  const year = parseInt(date.slice(0, 4), 10) || new Date().getFullYear();

  try {
    await runTransaction(db, async (tx) => {
      const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
      if ((await tx.get(idemRef)).exists()) {
        throw new Error('This supplier payment was already recorded.');
      }

      const supRef = doc(db, 'suppliers', supplier.id);
      const supSnap = await tx.get(supRef);
      if (!supSnap.exists()) throw new Error(`Supplier not found: ${supplier.companyName}`);
      const prevSupBal = typeof supSnap.data().currentBalancePaisa === 'number' ? (supSnap.data().currentBalancePaisa as number) : 0;

      const accountBalances = await readAccountsForTx(tx, [ACCOUNT_IDS.AP, account.id]);

      const payCRef = doc(db, 'counters', `payment_${year}`);
      const jrnCRef = doc(db, 'counters', `journal_${year}`);
      const [payCSnap, jrnCSnap] = await Promise.all([tx.get(payCRef), tx.get(jrnCRef)]);
      const nextPay = (payCSnap.exists() ? (payCSnap.data().value as number) : 0) + 1;
      const nextJrn = (jrnCSnap.exists() ? (jrnCSnap.data().value as number) : 0) + 1;
      const paymentNumber = formatSeq('SPAY', year, nextPay);
      const entryNumber = formatSeq('JRN', year, nextJrn);

      tx.set(idemRef, { companyId: COMPANY_ID, createdBy: user.uid, createdAt: now });
      tx.set(payCRef, { companyId: COMPANY_ID, value: nextPay, updatedAt: now });
      tx.set(jrnCRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });

      const lines: JournalLine[] = [
        {
          accountId: ACCOUNT_IDS.AP,
          accountCode: '2000',
          accountName: 'Accounts Payable',
          accountType: 'liability',
          debitPaisa: amountPaisa,
          creditPaisa: 0,
          memo: safeText(`Paid to ${supplier.companyName}`, 120),
        },
        {
          accountId: account.id,
          accountCode: account.code,
          accountName: account.name,
          accountType: account.type,
          debitPaisa: 0,
          creditPaisa: amountPaisa,
          memo: reference || paymentNumber,
        },
      ];

      tx.update(doc(db, 'accounts', ACCOUNT_IDS.AP), { balancePaisa: (accountBalances.get(ACCOUNT_IDS.AP) ?? 0) - amountPaisa, updatedAt: now });
      tx.update(doc(db, 'accounts', account.id), { balancePaisa: (accountBalances.get(account.id) ?? 0) - amountPaisa, updatedAt: now });
      tx.update(supRef, { currentBalancePaisa: prevSupBal - amountPaisa, updatedAt: now });

      const paymentId = `spay-${Date.now()}-${nextPay}`;
      const jrnId = `jrn-${Date.now()}-${nextJrn}`;

      tx.set(doc(db, 'journalEntries', jrnId), {
        companyId: COMPANY_ID,
        entryNumber,
        date,
        postingDate: todayISO(),
        referenceType: 'payment',
        referenceId: paymentId,
        referenceNumber: paymentNumber,
        description: safeText(`Supplier payment ${paymentNumber} to ${supplier.companyName}`, 300),
        totalDebitPaisa: amountPaisa,
        totalCreditPaisa: amountPaisa,
        lines,
        status: 'posted',
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      });

      tx.set(doc(db, 'payments', paymentId), {
        companyId: COMPANY_ID,
        paymentNumber,
        type: 'supplier_payment',
        partyId: supplier.id,
        partyName: safeText(supplier.companyName, 180),
        amountPaisa,
        accountId: account.id,
        accountName: account.name,
        method,
        date,
        reference: safeText(reference, 80),
        note: safeText(note, 300),
        journalEntryId: jrnId,
        status: 'posted',
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'payments');
  }
}

export async function recordIncomeExpenseTransaction(params: {
  user: UserProfile;
  entryType: 'income' | 'expense';
  categoryAccount: Account;
  paymentAccount: Account;
  amountPaisa: number;
  date: string;
  description: string;
  reference?: string;
  idempotencyKey: string;
}): Promise<void> {
  const { user, entryType, categoryAccount, paymentAccount, amountPaisa, date, description, reference, idempotencyKey } = params;
  if (amountPaisa <= 0) throw new Error('Amount must be greater than zero.');
  const now = new Date().toISOString();
  const year = parseInt(date.slice(0, 4), 10) || new Date().getFullYear();

  try {
    await runTransaction(db, async (tx) => {
      const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
      if ((await tx.get(idemRef)).exists()) {
        throw new Error('This voucher was already submitted.');
      }

      const accountBalances = await readAccountsForTx(tx, [categoryAccount.id, paymentAccount.id]);

      const vCRef = doc(db, 'counters', `${entryType}_${year}`);
      const jrnCRef = doc(db, 'counters', `journal_${year}`);
      const [vCSnap, jrnCSnap] = await Promise.all([tx.get(vCRef), tx.get(jrnCRef)]);
      const nextV = (vCSnap.exists() ? (vCSnap.data().value as number) : 0) + 1;
      const nextJrn = (jrnCSnap.exists() ? (jrnCSnap.data().value as number) : 0) + 1;
      const voucherNumber = formatSeq(entryType === 'income' ? 'INC' : 'EXP', year, nextV);
      const entryNumber = formatSeq('JRN', year, nextJrn);

      tx.set(idemRef, { companyId: COMPANY_ID, createdBy: user.uid, createdAt: now });
      tx.set(vCRef, { companyId: COMPANY_ID, value: nextV, updatedAt: now });
      tx.set(jrnCRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });

      const lines: JournalLine[] =
        entryType === 'expense'
          ? [
              { accountId: categoryAccount.id, accountCode: categoryAccount.code, accountName: categoryAccount.name, accountType: categoryAccount.type, debitPaisa: amountPaisa, creditPaisa: 0, memo: safeText(description, 120) },
              { accountId: paymentAccount.id, accountCode: paymentAccount.code, accountName: paymentAccount.name, accountType: paymentAccount.type, debitPaisa: 0, creditPaisa: amountPaisa, memo: voucherNumber },
            ]
          : [
              { accountId: paymentAccount.id, accountCode: paymentAccount.code, accountName: paymentAccount.name, accountType: paymentAccount.type, debitPaisa: amountPaisa, creditPaisa: 0, memo: voucherNumber },
              { accountId: categoryAccount.id, accountCode: categoryAccount.code, accountName: categoryAccount.name, accountType: categoryAccount.type, debitPaisa: 0, creditPaisa: amountPaisa, memo: safeText(description, 120) },
            ];

      const accountDeltas = new Map<string, number>();
      for (const l of lines) {
        const delta = computeBalanceDelta(l.accountType, l.debitPaisa, l.creditPaisa);
        accountDeltas.set(l.accountId, (accountDeltas.get(l.accountId) || 0) + delta);
      }
      for (const [accId, delta] of accountDeltas.entries()) {
        tx.update(doc(db, 'accounts', accId), {
          balancePaisa: (accountBalances.get(accId) ?? 0) + delta,
          updatedAt: now,
        });
      }

      const expId = `${entryType}-${Date.now()}-${nextV}`;
      const jrnId = `jrn-${Date.now()}-${nextJrn}`;

      tx.set(doc(db, 'journalEntries', jrnId), {
        companyId: COMPANY_ID,
        entryNumber,
        date,
        postingDate: todayISO(),
        referenceType: entryType,
        referenceId: expId,
        referenceNumber: voucherNumber,
        description: safeText(`${entryType === 'income' ? 'Income' : 'Expense'} ${voucherNumber}: ${description}`, 300),
        totalDebitPaisa: amountPaisa,
        totalCreditPaisa: amountPaisa,
        lines,
        status: 'posted',
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      });

      tx.set(doc(db, 'expenses', expId), {
        companyId: COMPANY_ID,
        voucherNumber,
        entryType,
        category: safeText(categoryAccount.name, 80),
        accountId: categoryAccount.id,
        accountName: categoryAccount.name,
        paymentAccountId: paymentAccount.id,
        paymentAccountName: paymentAccount.name,
        amountPaisa,
        date,
        description: safeText(description, 300),
        reference: safeText(reference, 80),
        status: 'posted',
        journalEntryId: jrnId,
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'expenses');
  }
}

export async function recordManualJournalTransaction(params: {
  user: UserProfile;
  date: string;
  description: string;
  referenceType?: JournalEntry['referenceType'];
  referenceNumber?: string;
  lines: JournalLine[];
  idempotencyKey: string;
}): Promise<void> {
  const { user, date, description, referenceType, referenceNumber, lines, idempotencyKey } = params;
  const cleanLines = lines.filter((l) => l.debitPaisa > 0 || l.creditPaisa > 0);
  if (cleanLines.length < 2) throw new Error('A double-entry journal requires at least 2 lines.');
  if (cleanLines.length > 40) throw new Error('A single journal entry can contain at most 40 lines.');
  const totalDebit = cleanLines.reduce((s, l) => s + l.debitPaisa, 0);
  const totalCredit = cleanLines.reduce((s, l) => s + l.creditPaisa, 0);
  if (totalDebit <= 0 || totalDebit !== totalCredit) {
    throw new Error(`Unbalanced entry: Total Debit (${totalDebit / 100}) must equal Total Credit (${totalCredit / 100}).`);
  }
  const now = new Date().toISOString();
  const year = parseInt(date.slice(0, 4), 10) || new Date().getFullYear();

  try {
    await runTransaction(db, async (tx) => {
      const idemRef = doc(db, 'idempotencyKeys', idempotencyKey);
      if ((await tx.get(idemRef)).exists()) throw new Error('Duplicate journal submission prevented.');

      const accountBalances = await readAccountsForTx(tx, cleanLines.map((l) => l.accountId));

      const jrnCRef = doc(db, 'counters', `journal_${year}`);
      const jrnCSnap = await tx.get(jrnCRef);
      const nextJrn = (jrnCSnap.exists() ? (jrnCSnap.data().value as number) : 0) + 1;
      const entryNumber = formatSeq('JRN', year, nextJrn);

      tx.set(idemRef, { companyId: COMPANY_ID, createdBy: user.uid, createdAt: now });
      tx.set(jrnCRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });

      const accountDeltas = new Map<string, number>();
      for (const l of cleanLines) {
        const delta = computeBalanceDelta(l.accountType, l.debitPaisa, l.creditPaisa);
        accountDeltas.set(l.accountId, (accountDeltas.get(l.accountId) || 0) + delta);
      }
      for (const [accId, delta] of accountDeltas.entries()) {
        tx.update(doc(db, 'accounts', accId), {
          balancePaisa: (accountBalances.get(accId) ?? 0) + delta,
          updatedAt: now,
        });
      }

      const jrnId = `jrn-${Date.now()}-${nextJrn}`;
      tx.set(doc(db, 'journalEntries', jrnId), {
        companyId: COMPANY_ID,
        entryNumber,
        date,
        postingDate: todayISO(),
        referenceType: referenceType || 'manual',
        referenceNumber: safeText(referenceNumber || entryNumber, 64),
        description: safeText(description, 300),
        totalDebitPaisa: totalDebit,
        totalCreditPaisa: totalCredit,
        lines: cleanLines,
        status: 'posted',
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'journalEntries');
  }
}

export async function reverseJournalEntryTransaction(user: UserProfile, entry: JournalEntry): Promise<void> {
  if (entry.status === 'reversed') throw new Error('This journal entry is already reversed.');
  const now = new Date().toISOString();
  const date = todayISO();
  const year = new Date().getFullYear();

  try {
    await runTransaction(db, async (tx) => {
      const accountBalances = await readAccountsForTx(tx, entry.lines.map((l) => l.accountId));
      const jrnCRef = doc(db, 'counters', `journal_${year}`);
      const jrnCSnap = await tx.get(jrnCRef);
      const nextJrn = (jrnCSnap.exists() ? (jrnCSnap.data().value as number) : 0) + 1;
      const revNumber = formatSeq('REV', year, nextJrn);
      const revId = `jrn-rev-${Date.now()}-${nextJrn}`;

      const revLines: JournalLine[] = entry.lines.map((l) => ({
        ...l,
        debitPaisa: l.creditPaisa,
        creditPaisa: l.debitPaisa,
        memo: `Reversal of ${entry.entryNumber}`,
      }));

      const accountDeltas = new Map<string, number>();
      for (const l of revLines) {
        const delta = computeBalanceDelta(l.accountType, l.debitPaisa, l.creditPaisa);
        accountDeltas.set(l.accountId, (accountDeltas.get(l.accountId) || 0) + delta);
      }
      for (const [accId, delta] of accountDeltas.entries()) {
        tx.update(doc(db, 'accounts', accId), {
          balancePaisa: (accountBalances.get(accId) ?? 0) + delta,
          updatedAt: now,
        });
      }

      tx.set(jrnCRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });
      tx.set(doc(db, 'journalEntries', revId), {
        companyId: COMPANY_ID,
        entryNumber: revNumber,
        date,
        postingDate: date,
        referenceType: 'reversal',
        referenceId: entry.id,
        referenceNumber: entry.entryNumber,
        description: safeText(`REVERSAL of ${entry.entryNumber}: ${entry.description}`, 300),
        totalDebitPaisa: entry.totalDebitPaisa,
        totalCreditPaisa: entry.totalCreditPaisa,
        lines: revLines,
        status: 'posted',
        reversalOfId: entry.id,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
        createdByName: safeUserName(user),
      });

      tx.update(doc(db, 'journalEntries', entry.id), {
        status: 'reversed',
        reversedByEntryId: revId,
        updatedAt: now,
        updatedBy: user.uid,
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'journalEntries');
  }
}

export async function adjustStockTransaction(params: {
  user: UserProfile;
  product: Product;
  type: 'adjustment' | 'damage';
  qtyChange: number; // positive adds stock, negative removes stock
  note: string;
}): Promise<void> {
  const { user, product, type, qtyChange, note } = params;
  if (qtyChange === 0) throw new Error('Quantity change cannot be zero.');
  const now = new Date().toISOString();
  const date = todayISO();
  const year = new Date().getFullYear();

  try {
    await runTransaction(db, async (tx) => {
      const pRef = doc(db, 'products', product.id);
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists()) throw new Error('Product not found.');
      const cur = (pSnap.data().currentStock as number) || 0;
      const cost = (pSnap.data().purchasePricePaisa as number) || 0;
      const next = cur + qtyChange;
      if (next < 0) throw new Error('Stock cannot go below zero.');

      const valuePaisa = Math.abs(qtyChange) * cost;
      const jrnCRef = doc(db, 'counters', `journal_${year}`);
      const jrnCSnap = await tx.get(jrnCRef);
      const nextJrn = (jrnCSnap.exists() ? (jrnCSnap.data().value as number) : 0) + 1;
      const entryNumber = formatSeq('ADJ', year, nextJrn);

      const accountBalances =
        valuePaisa > 0
          ? await readAccountsForTx(
              tx,
              qtyChange < 0
                ? [ACCOUNT_IDS.INV_LOSS, ACCOUNT_IDS.INVENTORY]
                : [ACCOUNT_IDS.INVENTORY, ACCOUNT_IDS.OTHER_INCOME]
            )
          : new Map<string, number>();

      tx.update(pRef, { currentStock: next, updatedAt: now, updatedBy: user.uid });
      tx.set(doc(db, 'stockMovements', `mov-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`), {
        companyId: COMPANY_ID,
        productId: product.id,
        productName: safeText(product.name, 180),
        type,
        qtyChange,
        balanceAfter: next,
        unitCostPaisa: cost,
        refNumber: entryNumber,
        note: safeText(note, 300),
        createdAt: now,
        createdBy: user.uid,
      });

      if (valuePaisa > 0) {
        const lines: JournalLine[] =
          qtyChange < 0
            ? [
                { accountId: ACCOUNT_IDS.INV_LOSS, accountCode: '5200', accountName: 'Inventory Loss & Damage', accountType: 'expense', debitPaisa: valuePaisa, creditPaisa: 0, memo: safeText(note, 120) },
                { accountId: ACCOUNT_IDS.INVENTORY, accountCode: '1200', accountName: 'Inventory', accountType: 'asset', debitPaisa: 0, creditPaisa: valuePaisa, memo: entryNumber },
              ]
            : [
                { accountId: ACCOUNT_IDS.INVENTORY, accountCode: '1200', accountName: 'Inventory', accountType: 'asset', debitPaisa: valuePaisa, creditPaisa: 0, memo: entryNumber },
                { accountId: ACCOUNT_IDS.OTHER_INCOME, accountCode: '4200', accountName: 'Other Income', accountType: 'income', debitPaisa: 0, creditPaisa: valuePaisa, memo: safeText(note, 120) },
              ];

        for (const l of lines) {
          tx.update(doc(db, 'accounts', l.accountId), {
            balancePaisa: (accountBalances.get(l.accountId) ?? 0) + computeBalanceDelta(l.accountType, l.debitPaisa, l.creditPaisa),
            updatedAt: now,
          });
        }
        tx.set(jrnCRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });
        tx.set(doc(db, 'journalEntries', `jrn-adj-${Date.now()}-${nextJrn}`), {
          companyId: COMPANY_ID,
          entryNumber,
          date,
          postingDate: date,
          referenceType: 'adjustment',
          referenceNumber: entryNumber,
          description: safeText(`Stock ${type}: ${product.name} (${qtyChange > 0 ? '+' : ''}${qtyChange}) - ${note}`, 300),
          totalDebitPaisa: valuePaisa,
          totalCreditPaisa: valuePaisa,
          lines,
          status: 'posted',
          createdAt: now,
          updatedAt: now,
          createdBy: user.uid,
          createdByName: safeUserName(user),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'stockMovements');
  }
}

export async function reverseSaleReturnTransaction(user: UserProfile, sale: Sale): Promise<void> {
  if (sale.status !== 'posted') throw new Error('Only posted sales can be returned.');
  const now = new Date().toISOString();
  const date = todayISO();
  const year = new Date().getFullYear();

  try {
    await runTransaction(db, async (tx) => {
      // ALL reads first (strictly before any writes)
      const jrnCRef = doc(db, 'counters', `journal_${year}`);
      const jrnCSnap = await tx.get(jrnCRef);
      const nextJrn = (jrnCSnap.exists() ? (jrnCSnap.data().value as number) : 0) + 1;
      const revNumber = formatSeq('SRET', year, nextJrn);

      const productSnaps: Array<{ ref: ReturnType<typeof doc>; curStock: number; item: LineItem }> = [];
      for (const it of sale.items) {
        const pRef = doc(db, 'products', it.productId);
        const pSnap = await tx.get(pRef);
        if (pSnap.exists()) {
          productSnaps.push({
            ref: pRef,
            curStock: (pSnap.data().currentStock as number) || 0,
            item: it,
          });
        }
      }

      let custBalance = 0;
      const custRef = doc(db, 'customers', sale.customerId);
      if (sale.duePaisa > 0) {
        const custSnap = await tx.get(custRef);
        if (custSnap.exists()) {
          custBalance = (custSnap.data().currentBalancePaisa as number) || 0;
        }
      }

      let origJournal: JournalEntry | null = null;
      let accountBalances = new Map<string, number>();
      if (sale.journalEntryId) {
        const jSnap = await tx.get(doc(db, 'journalEntries', sale.journalEntryId));
        if (jSnap.exists()) {
          origJournal = jSnap.data() as JournalEntry;
          accountBalances = await readAccountsForTx(tx, origJournal.lines.map((l) => l.accountId));
        }
      }

      // NOW perform all writes
      for (const ps of productSnaps) {
        const nextStock = ps.curStock + ps.item.qty;
        tx.update(ps.ref, { currentStock: nextStock, updatedAt: now, updatedBy: user.uid });
        tx.set(doc(db, 'stockMovements', `mov-ret-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`), {
          companyId: COMPANY_ID,
          productId: ps.item.productId,
          productName: safeText(ps.item.productName, 180),
          type: 'sale_return',
          qtyChange: ps.item.qty,
          balanceAfter: nextStock,
          unitCostPaisa: ps.item.unitCostPaisa,
          refNumber: revNumber,
          note: safeText(`Return of ${sale.invoiceNumber}`, 300),
          createdAt: now,
          createdBy: user.uid,
        });
      }

      if (sale.duePaisa > 0) {
        tx.update(custRef, {
          currentBalancePaisa: custBalance - sale.duePaisa,
          updatedAt: now,
        });
      }

      if (origJournal && sale.journalEntryId) {
        const revLines: JournalLine[] = origJournal.lines.map((l) => ({
          ...l,
          debitPaisa: l.creditPaisa,
          creditPaisa: l.debitPaisa,
          memo: `Sale return ${sale.invoiceNumber}`,
        }));
        const accountDeltas = new Map<string, number>();
        for (const l of revLines) {
          const delta = computeBalanceDelta(l.accountType, l.debitPaisa, l.creditPaisa);
          accountDeltas.set(l.accountId, (accountDeltas.get(l.accountId) || 0) + delta);
        }
        for (const [accId, delta] of accountDeltas.entries()) {
          tx.update(doc(db, 'accounts', accId), {
            balancePaisa: (accountBalances.get(accId) ?? 0) + delta,
            updatedAt: now,
          });
        }
        const revId = `jrn-sret-${Date.now()}-${nextJrn}`;
        tx.set(jrnCRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });
        tx.set(doc(db, 'journalEntries', revId), {
          companyId: COMPANY_ID,
          entryNumber: revNumber,
          date,
          postingDate: date,
          referenceType: 'sale_return',
          referenceId: sale.id,
          referenceNumber: sale.invoiceNumber,
          description: safeText(`Sales Return & Reversal for ${sale.invoiceNumber} (${sale.receiptNumber})`, 300),
          totalDebitPaisa: origJournal.totalDebitPaisa,
          totalCreditPaisa: origJournal.totalCreditPaisa,
          lines: revLines,
          status: 'posted',
          reversalOfId: sale.journalEntryId,
          createdAt: now,
          updatedAt: now,
          createdBy: user.uid,
          createdByName: safeUserName(user),
        });
        tx.update(doc(db, 'journalEntries', sale.journalEntryId), {
          status: 'reversed',
          reversedByEntryId: revId,
          updatedAt: now,
          updatedBy: user.uid,
        });
      }

      tx.update(doc(db, 'sales', sale.id), {
        status: 'returned',
        updatedAt: now,
        updatedBy: user.uid,
      });
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'sales');
  }
}

export async function incrementReceiptPrintCount(receiptId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'receipts', receiptId), {
      printCount: increment(1),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `receipts/${receiptId}`);
  }
}

export async function createServiceOrderRecord(
  order: Omit<ServiceOrder, 'id' | 'companyId' | 'orderNumber' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const now = new Date().toISOString();
  const year = new Date().getFullYear();
  try {
    await runTransaction(db, async (tx) => {
      const cRef = doc(db, 'counters', `service_${year}`);
      const cSnap = await tx.get(cRef);
      const next = (cSnap.exists() ? (cSnap.data().value as number) : 0) + 1;
      const orderNumber = formatSeq('SRV', year, next);
      tx.set(cRef, { companyId: COMPANY_ID, value: next, updatedAt: now });
      tx.set(doc(db, 'serviceOrders', `srv-${Date.now()}-${next}`), {
        ...order,
        companyId: COMPANY_ID,
        orderNumber,
        createdAt: now,
        updatedAt: now,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'serviceOrders');
  }
}

export async function saveCustomerCustomPrices(
  user: UserProfile,
  customer: Customer,
  customPricesPaisa: Record<string, number>
): Promise<void> {
  const cleaned: Record<string, number> = {};
  for (const [productId, price] of Object.entries(customPricesPaisa)) {
    if (!productId || !Number.isFinite(price) || price < 0) continue;
    cleaned[productId] = Math.round(price);
  }
  const now = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'customers', customer.id), {
      customPricesPaisa: cleaned,
      updatedAt: now,
    });
    await logAudit(
      user,
      'UPDATE_CUSTOMER_PRICES',
      'customers',
      customer.id,
      `Updated custom prices (${Object.keys(cleaned).length} items) for ${customer.orgName || customer.name}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `customers/${customer.id}`);
  }
}

export async function quickCreateProductWithStock(params: {
  user: UserProfile;
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  brand?: string;
  unit: string;
  purchasePricePaisa: number;
  retailPricePaisa: number;
  wholesalePricePaisa?: number;
  openingStock?: number;
  minStock?: number;
  trackBatch?: boolean;
  trackSerial?: boolean;
}): Promise<Product> {
  const { user } = params;
  const name = safeText(params.name, 180);
  const sku = safeText(params.sku, 64) || `DMS-${Date.now().toString().slice(-5)}`;
  if (!name) throw new Error('Product name is required.');
  const openingStock = Math.max(0, Math.round(Number(params.openingStock) || 0));
  const purchasePricePaisa = Math.max(0, Math.round(Number(params.purchasePricePaisa) || 0));
  const retailPricePaisa = Math.max(0, Math.round(Number(params.retailPricePaisa) || 0));
  const wholesalePricePaisa = Math.max(0, Math.round(Number(params.wholesalePricePaisa) || 0));
  const now = new Date().toISOString();
  const date = todayISO();
  const year = new Date().getFullYear();
  const id = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const productDoc: Omit<Product, 'id'> = {
    companyId: COMPANY_ID,
    name,
    sku,
    barcode: safeText(params.barcode, 64),
    category: safeText(params.category || 'Medical Reagents', 80),
    brand: safeText(params.brand, 80),
    manufacturer: '',
    unit: safeText(params.unit || 'Pcs', 40),
    purchasePricePaisa,
    wholesalePricePaisa,
    retailPricePaisa,
    minStock: Math.max(0, Math.round(Number(params.minStock) || 5)),
    currentStock: openingStock,
    warrantyMonths: 0,
    trackBatch: !!params.trackBatch,
    trackSerial: !!params.trackSerial,
    description: '',
    active: true,
    createdAt: now,
    updatedAt: now,
    createdBy: user.uid,
    updatedBy: user.uid,
  };

  try {
    if (openingStock <= 0) {
      await setDoc(doc(db, 'products', id), productDoc);
    } else {
      const valuePaisa = openingStock * purchasePricePaisa;
      await runTransaction(db, async (tx) => {
        const jrnCRef = doc(db, 'counters', `journal_${year}`);
        const jrnCSnap = valuePaisa > 0 ? await tx.get(jrnCRef) : null;
        const nextJrn = (jrnCSnap?.exists() ? (jrnCSnap.data().value as number) : 0) + 1;
        const accountBalances =
          valuePaisa > 0
            ? await readAccountsForTx(tx, [ACCOUNT_IDS.INVENTORY, ACCOUNT_IDS.CAPITAL])
            : new Map<string, number>();

        tx.set(doc(db, 'products', id), productDoc);
        tx.set(doc(db, 'stockMovements', `mov-opn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`), {
          companyId: COMPANY_ID,
          productId: id,
          productName: name,
          type: 'opening',
          qtyChange: openingStock,
          balanceAfter: openingStock,
          unitCostPaisa: purchasePricePaisa,
          refNumber: sku,
          note: 'Opening stock via POS Quick Add',
          createdAt: now,
          createdBy: user.uid,
        });

        if (valuePaisa > 0) {
          const entryNumber = formatSeq('OPN', year, nextJrn);
          tx.set(jrnCRef, { companyId: COMPANY_ID, value: nextJrn, updatedAt: now });
          tx.update(doc(db, 'accounts', ACCOUNT_IDS.INVENTORY), {
            balancePaisa: (accountBalances.get(ACCOUNT_IDS.INVENTORY) ?? 0) + valuePaisa,
            updatedAt: now,
          });
          tx.update(doc(db, 'accounts', ACCOUNT_IDS.CAPITAL), {
            balancePaisa: (accountBalances.get(ACCOUNT_IDS.CAPITAL) ?? 0) + valuePaisa,
            updatedAt: now,
          });
          tx.set(doc(db, 'journalEntries', `jrn-opn-${Date.now()}-${nextJrn}`), {
            companyId: COMPANY_ID,
            entryNumber,
            date,
            postingDate: date,
            referenceType: 'adjustment',
            referenceId: id,
            referenceNumber: sku,
            description: safeText(`Opening stock for ${name} (${openingStock} ${productDoc.unit})`, 300),
            totalDebitPaisa: valuePaisa,
            totalCreditPaisa: valuePaisa,
            lines: [
              { accountId: ACCOUNT_IDS.INVENTORY, accountCode: '1200', accountName: 'Inventory', accountType: 'asset', debitPaisa: valuePaisa, creditPaisa: 0, memo: sku },
              { accountId: ACCOUNT_IDS.CAPITAL, accountCode: '3000', accountName: 'Owner Capital', accountType: 'equity', debitPaisa: 0, creditPaisa: valuePaisa, memo: 'Opening Stock' },
            ],
            status: 'posted',
            createdAt: now,
            updatedAt: now,
            createdBy: user.uid,
            createdByName: safeUserName(user),
          });
        }
      });
    }
    await logAudit(
      user,
      'QUICK_CREATE_PRODUCT',
      'products',
      id,
      `Quick-added ${name}${openingStock > 0 ? ` (opening stock: ${openingStock})` : ''}`
    );
    return { id, ...productDoc };
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export async function fetchCollectionList<T>(colName: string, orderField = 'createdAt', maxCount = 200): Promise<T[]> {
  try {
    const q = query(
      collection(db, colName),
      where('companyId', '==', COMPANY_ID),
      orderBy(orderField, 'desc'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
  } catch {
    // Fallback without orderBy if index isn't built yet
    try {
      const qFallback = query(
        collection(db, colName),
        where('companyId', '==', COMPANY_ID),
        limit(maxCount)
      );
      const snap = await getDocs(qFallback);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  }
}

/**
 * Super Admin live-launch reset:
 * Clears demo transactions (sales, purchases, receipts, payments, expenses, journals,
 * batches, stock movements, approval requests) and resets all account balances,
 * customer/supplier balances, and product stock & min-stock quantities to 0.
 * Preserves ALL added products (names, SKUs, categories, prices, units), customers,
 * suppliers, Chart of Accounts, users, roles, settings, and audit logs.
 */
export async function resetDemoDataForLiveLaunch(actor: UserProfile): Promise<{
  deletedTransactions: number;
  resetProducts: number;
  resetAccounts: number;
  resetParties: number;
}> {
  if (actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can reset demo data.');
  }

  const now = new Date().toISOString();
  const clearCollections = [
    'sales',
    'purchases',
    'receipts',
    'payments',
    'expenses',
    'journalEntries',
    'inventoryBatches',
    'stockMovements',
    'approvalRequests',
  ];

  let batch = writeBatch(db);
  let ops = 0;
  const commitIfNeeded = async (force = false) => {
    if (ops >= 400 || (force && ops > 0)) {
      await batch.commit();
      batch = writeBatch(db);
      ops = 0;
    }
  };

  let deletedTransactions = 0;
  for (const colName of clearCollections) {
    const snap = await getDocs(
      query(collection(db, colName), where('companyId', '==', COMPANY_ID))
    );
    for (const d of snap.docs) {
      batch.delete(d.ref);
      ops++;
      deletedTransactions++;
      await commitIfNeeded();
    }
  }

  const accountsSnap = await getDocs(
    query(collection(db, 'accounts'), where('companyId', '==', COMPANY_ID))
  );
  let resetAccounts = 0;
  for (const d of accountsSnap.docs) {
    batch.update(d.ref, {
      balancePaisa: 0,
      openingBalancePaisa: 0,
      updatedAt: now,
    });
    ops++;
    resetAccounts++;
    await commitIfNeeded();
  }

  const customersSnap = await getDocs(
    query(collection(db, 'customers'), where('companyId', '==', COMPANY_ID))
  );
  let resetParties = 0;
  for (const d of customersSnap.docs) {
    batch.update(d.ref, {
      currentBalancePaisa: 0,
      openingBalancePaisa: 0,
      updatedAt: now,
    });
    ops++;
    resetParties++;
    await commitIfNeeded();
  }

  const suppliersSnap = await getDocs(
    query(collection(db, 'suppliers'), where('companyId', '==', COMPANY_ID))
  );
  for (const d of suppliersSnap.docs) {
    batch.update(d.ref, {
      currentBalancePaisa: 0,
      openingBalancePaisa: 0,
      updatedAt: now,
    });
    ops++;
    resetParties++;
    await commitIfNeeded();
  }

  const productsSnap = await getDocs(
    query(collection(db, 'products'), where('companyId', '==', COMPANY_ID))
  );
  let resetProducts = 0;
  for (const d of productsSnap.docs) {
    batch.update(d.ref, {
      currentStock: 0,
      minStock: 0,
      updatedAt: now,
      updatedBy: actor.uid,
    });
    ops++;
    resetProducts++;
    await commitIfNeeded();
  }

  await commitIfNeeded(true);

  await logAudit(
    actor,
    'LIVE_RESET',
    'settings',
    COMPANY_ID,
    `Live launch reset: cleared ${deletedTransactions} demo records; zeroed ${resetAccounts} accounts, ${resetParties} parties, and ${resetProducts} products (catalog preserved)`
  );

  return { deletedTransactions, resetProducts, resetAccounts, resetParties };
}
