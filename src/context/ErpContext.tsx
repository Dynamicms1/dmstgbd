import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  COMPANY_ID,
  db,
  testConnection,
} from '../firebase';
import { DEFAULT_COMPANY_SETTINGS } from '../constants/accounts';
import {
  AccessConfig,
  Account,
  ApprovalRequest,
  AuditLog,
  CompanySettings,
  Customer,
  DataScope,
  IncomeExpense,
  InventoryBatch,
  JournalEntry,
  Language,
  MachineAsset,
  ModuleKey,
  Payment,
  Product,
  Purchase,
  Receipt,
  RoleTemplate,
  Sale,
  ServiceOrder,
  StockMovement,
  Supplier,
  UserProfile,
  UserSession,
} from '../types/erp';
import { fetchCollectionList, initializeCompanyAndCOA } from '../services/erpService';
import {
  canUserAccessErpModule,
  DEFAULT_APPROVAL_LIMITS,
  evaluatePermission,
  getDefaultRoleTemplates,
  getEffectiveDataScope,
} from '../constants/permissions';
import { initializeAccessSystem, recordSecurityActivity } from '../services/userManagementService';

const DEFAULT_ACCESS_CONFIG: AccessConfig = {
  companyId: COMPANY_ID,
  customDesignations: [],
  approvalLimits: DEFAULT_APPROVAL_LIMITS,
  updatedAt: new Date().toISOString(),
};

interface ToastMsg {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ErpContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  settings: CompanySettings;
  language: Language;
  setLanguage: (l: Language) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  activeModule: ModuleKey;
  setActiveModule: (m: ModuleKey) => void;
  dataLoading: boolean;
  accounts: Account[];
  products: Product[];
  batches: InventoryBatch[];
  movements: StockMovement[];
  customers: Customer[];
  suppliers: Supplier[];
  sales: Sale[];
  purchases: Purchase[];
  receipts: Receipt[];
  payments: Payment[];
  expenses: IncomeExpense[];
  journals: JournalEntry[];
  machines: MachineAsset[];
  serviceOrders: ServiceOrder[];
  auditLogs: AuditLog[];
  users: UserProfile[];
  roles: RoleTemplate[];
  accessConfig: AccessConfig;
  approvalRequests: ApprovalRequest[];
  userSessions: UserSession[];
  hasPermission: (permissionKey: string) => boolean;
  canViewModule: (module: ModuleKey) => boolean;
  dataScope: DataScope;
  refreshAll: () => Promise<void>;
  refreshSection: (section: string) => Promise<void>;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
  logout: () => Promise<void>;
  selectedReceipt: Receipt | null;
  setSelectedReceipt: (r: Receipt | null) => void;
}

const ErpContext = createContext<ErpContextValue | undefined>(undefined);

export function ErpProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS);
  const [language, setLanguageState] = useState<Language>(() => {
    return (localStorage.getItem('dms_lang') as Language) || 'en';
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('dms_theme') === 'dark';
  });
  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [dataLoading, setDataLoading] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<InventoryBatch[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<IncomeExpense[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [machines, setMachines] = useState<MachineAsset[]>([]);
  const [serviceOrders, setServiceOrders] = useState<ServiceOrder[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [roles, setRoles] = useState<RoleTemplate[]>(() => getDefaultRoleTemplates());
  const [accessConfig, setAccessConfig] = useState<AccessConfig>(DEFAULT_ACCESS_CONFIG);
  const [approvalRequests, setApprovalRequests] = useState<ApprovalRequest[]>([]);
  const [userSessions, setUserSessions] = useState<UserSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [loginSessionVersion, setLoginSessionVersion] = useState<number>(1);

  const setLanguage = (l: Language) => {
    setLanguageState(l);
    localStorage.setItem('dms_lang', l);
  };

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('dms_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('dms_theme', 'light');
    }
  }, [darkMode]);

  const toggleDarkMode = () => setDarkMode((prev) => !prev);

  const notify = useCallback((text: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'settings', COMPANY_ID));
      if (snap.exists()) {
        setSettings({ ...DEFAULT_COMPANY_SETTINGS, ...(snap.data() as CompanySettings) });
      }
    } catch {
      // Keep defaults
    }
  }, []);

  const refreshSection = useCallback(async (section: string) => {
    if (!auth.currentUser) return;
    try {
      switch (section) {
        case 'accounts': {
          const list = await fetchCollectionList<Account>('accounts', 'code', 100);
          list.sort((a, b) => a.code.localeCompare(b.code));
          setAccounts(list);
          break;
        }
        case 'products':
          setProducts(await fetchCollectionList<Product>('products', 'createdAt', 300));
          break;
        case 'batches':
          setBatches(await fetchCollectionList<InventoryBatch>('inventoryBatches', 'createdAt', 300));
          break;
        case 'movements':
          setMovements(await fetchCollectionList<StockMovement>('stockMovements', 'createdAt', 200));
          break;
        case 'customers':
          setCustomers(await fetchCollectionList<Customer>('customers', 'createdAt', 300));
          break;
        case 'suppliers':
          setSuppliers(await fetchCollectionList<Supplier>('suppliers', 'createdAt', 200));
          break;
        case 'sales':
          setSales(await fetchCollectionList<Sale>('sales', 'createdAt', 200));
          break;
        case 'purchases':
          setPurchases(await fetchCollectionList<Purchase>('purchases', 'createdAt', 200));
          break;
        case 'receipts':
          setReceipts(await fetchCollectionList<Receipt>('receipts', 'createdAt', 200));
          break;
        case 'payments':
          setPayments(await fetchCollectionList<Payment>('payments', 'createdAt', 200));
          break;
        case 'expenses':
          setExpenses(await fetchCollectionList<IncomeExpense>('expenses', 'createdAt', 200));
          break;
        case 'journals':
          setJournals(await fetchCollectionList<JournalEntry>('journalEntries', 'createdAt', 250));
          break;
        case 'machines':
          setMachines(await fetchCollectionList<MachineAsset>('machineAssets', 'createdAt', 200));
          break;
        case 'serviceOrders':
          setServiceOrders(await fetchCollectionList<ServiceOrder>('serviceOrders', 'createdAt', 200));
          break;
        case 'auditLogs':
          setAuditLogs(await fetchCollectionList<AuditLog>('auditLogs', 'createdAt', 200));
          break;
        case 'users':
          setUsers(await fetchCollectionList<UserProfile>('users', 'createdAt', 100));
          break;
        case 'roles': {
          const rList = await fetchCollectionList<RoleTemplate>('roles', 'createdAt', 100);
          if (rList.length > 0) setRoles(rList);
          break;
        }
        case 'accessConfig': {
          const snap = await getDoc(doc(db, 'accessConfig', COMPANY_ID));
          if (snap.exists()) setAccessConfig(snap.data() as AccessConfig);
          break;
        }
        case 'approvalRequests':
          setApprovalRequests(await fetchCollectionList<ApprovalRequest>('approvalRequests', 'createdAt', 200));
          break;
        case 'userSessions':
          setUserSessions(await fetchCollectionList<UserSession>('userSessions', 'startedAt', 200));
          break;
        case 'settings':
          await loadSettings();
          break;
      }
    } catch (e) {
      console.warn(`Refresh section ${section} skipped:`, e);
    }
  }, [loadSettings]);

  const refreshAll = useCallback(async () => {
    if (!auth.currentUser || !profile) return;
    setDataLoading(true);
    try {
      await Promise.all([
        loadSettings(),
        refreshSection('accounts'),
        refreshSection('products'),
        refreshSection('batches'),
        refreshSection('movements'),
        refreshSection('customers'),
        refreshSection('suppliers'),
        refreshSection('sales'),
        refreshSection('purchases'),
        refreshSection('receipts'),
        refreshSection('payments'),
        refreshSection('expenses'),
        refreshSection('journals'),
        refreshSection('machines'),
        refreshSection('serviceOrders'),
        refreshSection('roles'),
        refreshSection('accessConfig'),
        refreshSection('approvalRequests'),
        refreshSection('userSessions'),
        ...(profile.role === 'super_admin' || profile.role === 'admin' || profile.role === 'director'
          ? [refreshSection('auditLogs'), refreshSection('users')]
          : []),
      ]);
    } finally {
      setDataLoading(false);
    }
  }, [loadSettings, profile, refreshSection]);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const now = new Date().toISOString();
        const isBootstrappedAdmin =
          user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && user.emailVerified;

        let loadedProfile: UserProfile;
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          const resolvedRole = isBootstrappedAdmin ? 'super_admin' : data.role;
          const resolvedStatus = isBootstrappedAdmin ? 'active' : (data.status || (data.active ? 'active' : 'inactive'));
          loadedProfile = {
            ...data,
            uid: user.uid,
            role: resolvedRole,
            active: isBootstrappedAdmin ? true : data.active && resolvedStatus === 'active',
            status: resolvedStatus,
          };
          setLoginSessionVersion(loadedProfile.sessionVersion || 1);
          try {
            await updateDoc(userRef, {
              lastLoginAt: now,
              isOnline: true,
              photoURL: user.photoURL || data.photoURL || '',
              updatedAt: now,
            });
          } catch (updErr) {
            console.warn('Login presence update skipped:', updErr);
          }
        } else if (!user.emailVerified && !isBootstrappedAdmin) {
          // Email/Password account exists in Firebase Auth, but has no linked users/{uid} profile doc
          // (e.g., created with an older random ID before Auth UID linking).
          const isBnLang = localStorage.getItem('dms_lang') === 'bn';
          notify(
            isBnLang
              ? 'এই লগিন অ্যাকাউন্টটি কোনো ERP প্রোফাইলের সাথে লিংক করা নেই। Super Admin কে User Management থেকে এটি ডিলিট করে পাসওয়ার্ডসহ পুনরায় তৈরি করতে বলুন।'
              : 'This login account is not linked to an ERP profile yet. Ask Super Admin to delete and recreate this user in User Management with a Login Password.',
            'error'
          );
          await signOut(auth).catch(() => {});
          setProfile(null);
          return;
        } else {
          loadedProfile = {
            uid: user.uid,
            companyId: COMPANY_ID,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'DMS User',
            phone: '',
            photoURL: user.photoURL || '',
            role: isBootstrappedAdmin ? 'super_admin' : 'viewer',
            active: true,
            status: 'active',
            sessionVersion: 1,
            isOnline: true,
            lastLoginAt: now,
            createdAt: now,
            updatedAt: now,
          };
          setLoginSessionVersion(1);
          await setDoc(userRef, loadedProfile);
        }

        await initializeCompanyAndCOA(loadedProfile);
        await initializeAccessSystem(loadedProfile);
        setProfile(loadedProfile);

        // Register active session record & login activity log (non-blocking)
        try {
          const sessId = `sess-${user.uid.slice(0, 12)}-${Date.now()}`;
          const sessDoc: UserSession = {
            id: sessId,
            companyId: COMPANY_ID,
            userId: user.uid,
            userName: loadedProfile.displayName,
            userEmail: loadedProfile.email,
            sessionVersion: loadedProfile.sessionVersion || 1,
            deviceInfo: navigator.userAgent.slice(0, 160),
            active: true,
            startedAt: now,
            lastActiveAt: now,
          };
          await setDoc(doc(db, 'userSessions', sessId), sessDoc);
          setCurrentSessionId(sessId);
          await recordSecurityActivity({
            actor: loadedProfile,
            action: 'login',
            module: 'auth',
            recordId: sessId,
            summary: `${loadedProfile.displayName} signed in`,
          });
        } catch (sErr) {
          console.warn('Session tracking skipped:', sErr);
        }
      } catch (err) {
        console.error('Auth profile sync error:', err);
        const detail = err instanceof Error ? err.message : '';
        notify(
          detail && detail.length < 140
            ? `Could not synchronize user profile: ${detail}`
            : 'Could not synchronize user profile with database.',
          'error'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [notify]);

  useEffect(() => {
    if (profile && profile.active) {
      refreshAll();
    }
  }, [profile?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep Dashboard figures, balances, and Recent Sales live in real time across tabs and users
  useEffect(() => {
    if (!auth.currentUser || !profile || !profile.active) return;

    let cancelled = false;
    const unsubs: Array<() => void> = [];

    const toMs = (val: unknown): number => {
      if (!val) return 0;
      if (typeof val === 'string') return Date.parse(val) || 0;
      if (typeof val === 'object' && val !== null && 'seconds' in val) {
        return Number((val as { seconds: number }).seconds) * 1000;
      }
      return 0;
    };

    const subscribeList = <T,>(
      colName: string,
      orderField: string,
      maxCount: number,
      onData: (rows: T[]) => void,
      sortDir: 'asc' | 'desc' = 'desc'
    ) => {
      const sortRows = (rows: T[]): T[] => {
        if (orderField === 'code') {
          return [...rows].sort((a, b) =>
            String((a as Record<string, unknown>).code || '').localeCompare(
              String((b as Record<string, unknown>).code || '')
            )
          );
        }
        return [...rows].sort((a, b) => {
          const diff =
            toMs((a as Record<string, unknown>)[orderField]) -
            toMs((b as Record<string, unknown>)[orderField]);
          return sortDir === 'asc' ? diff : -diff;
        });
      };

      const attachFallback = () => {
        if (cancelled) return;
        const fallbackQ = query(
          collection(db, colName),
          where('companyId', '==', COMPANY_ID),
          limit(maxCount)
        );
        const unsubFb = onSnapshot(
          fallbackQ,
          (snap) => {
            const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
            onData(sortRows(rows));
          },
          (err) => console.warn(`Live listener skipped for ${colName}:`, err)
        );
        unsubs.push(unsubFb);
      };

      const q = query(
        collection(db, colName),
        where('companyId', '==', COMPANY_ID),
        orderBy(orderField, sortDir),
        limit(maxCount)
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
          onData(orderField === 'code' ? sortRows(rows) : rows);
        },
        () => attachFallback()
      );
      unsubs.push(unsub);
    };

    subscribeList<Account>('accounts', 'code', 100, setAccounts, 'asc');
    subscribeList<Product>('products', 'createdAt', 300, setProducts);
    subscribeList<InventoryBatch>('inventoryBatches', 'createdAt', 300, setBatches);
    subscribeList<Customer>('customers', 'createdAt', 300, setCustomers);
    subscribeList<Supplier>('suppliers', 'createdAt', 200, setSuppliers);
    subscribeList<Sale>('sales', 'createdAt', 200, setSales);
    subscribeList<Purchase>('purchases', 'createdAt', 200, setPurchases);
    subscribeList<Payment>('payments', 'createdAt', 200, setPayments);
    subscribeList<IncomeExpense>('expenses', 'createdAt', 200, setExpenses);
    subscribeList<RoleTemplate>('roles', 'createdAt', 100, (rows) => {
      if (rows.length > 0) setRoles(rows);
    });
    subscribeList<ApprovalRequest>('approvalRequests', 'createdAt', 200, setApprovalRequests);
    subscribeList<UserSession>('userSessions', 'startedAt', 200, setUserSessions);

    // Live listener on current user profile for instant role, status, permission, and session revocation enforcement
    const unsubSelf = onSnapshot(
      doc(db, 'users', profile.uid),
      (snap) => {
        if (!snap.exists()) return;
        const fresh = snap.data() as UserProfile;
        const isBootstrappedAdmin =
          auth.currentUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
          auth.currentUser?.emailVerified;
        const nextStatus = isBootstrappedAdmin ? 'active' : (fresh.status || (fresh.active ? 'active' : 'inactive'));
        setProfile({
          ...fresh,
          uid: profile.uid,
          role: isBootstrappedAdmin ? 'super_admin' : fresh.role,
          active: isBootstrappedAdmin ? true : fresh.active && nextStatus === 'active',
          status: nextStatus,
        });
        if (!isBootstrappedAdmin && (fresh.sessionVersion || 1) > loginSessionVersion) {
          notify('Your session was signed out by an administrator.', 'info');
          signOut(auth).catch(() => {});
        }
      },
      (err) => console.warn('Self profile listener skipped:', err)
    );
    unsubs.push(unsubSelf);

    const unsubCfg = onSnapshot(
      doc(db, 'accessConfig', COMPANY_ID),
      (snap) => {
        if (snap.exists()) setAccessConfig(snap.data() as AccessConfig);
      },
      () => {}
    );
    unsubs.push(unsubCfg);

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [profile?.uid, profile?.active, loginSessionVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasPermission = useCallback(
    (permissionKey: string) => evaluatePermission(profile, permissionKey, roles),
    [profile, roles]
  );

  const canViewModule = useCallback(
    (module: ModuleKey) => canUserAccessErpModule(profile, module, roles),
    [profile, roles]
  );

  const dataScope: DataScope = getEffectiveDataScope(profile, roles);

  const logout = async () => {
    const now = new Date().toISOString();
    if (profile && auth.currentUser) {
      try {
        await updateDoc(doc(db, 'users', profile.uid), {
          isOnline: false,
          lastLogoutAt: now,
          updatedAt: now,
        });
        if (currentSessionId) {
          await updateDoc(doc(db, 'userSessions', currentSessionId), {
            active: false,
            endedAt: now,
            lastActiveAt: now,
          });
        }
        await recordSecurityActivity({
          actor: profile,
          action: 'logout',
          module: 'auth',
          recordId: currentSessionId || profile.uid,
          summary: `${profile.displayName} signed out`,
        });
      } catch {
        // Proceed with sign out even if audit write fails
      }
    }
    setCurrentSessionId(null);
    await signOut(auth);
    setActiveModule('dashboard');
  };

  return (
    <ErpContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        settings,
        language,
        setLanguage,
        darkMode,
        toggleDarkMode,
        activeModule,
        setActiveModule,
        dataLoading,
        accounts,
        products,
        batches,
        movements,
        customers,
        suppliers,
        sales,
        purchases,
        receipts,
        payments,
        expenses,
        journals,
        machines,
        serviceOrders,
        auditLogs,
        users,
        roles,
        accessConfig,
        approvalRequests,
        userSessions,
        hasPermission,
        canViewModule,
        dataScope,
        refreshAll,
        refreshSection,
        notify,
        logout,
        selectedReceipt,
        setSelectedReceipt,
      }}
    >
      {children}
      {/* Toast Notifications */}
      <div className="fixed bottom-20 md:bottom-6 right-4 z-[9999] flex flex-col gap-2 max-w-sm no-print">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-lg text-sm font-medium border shadow-sm transition-all ${
              t.type === 'success'
                ? 'bg-teal-700 text-white border-teal-800'
                : t.type === 'error'
                ? 'bg-red-700 text-white border-red-800'
                : 'bg-[#0B2545] text-white border-slate-800'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ErpContext.Provider>
  );
}

export function useErp(): ErpContextValue {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error('useErp must be used inside ErpProvider');
  return ctx;
}
