import {
  ApprovalLimits,
  DataScope,
  ModuleKey,
  RoleTemplate,
  UserProfile,
  UserRole,
} from '../types/erp';
import { BOOTSTRAPPED_ADMIN_EMAIL, COMPANY_ID } from '../firebase';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'print'
  | 'export'
  | 'approve'
  | 'reject'
  | 'cancel'
  | 'reprint';

export type SpecialPermission =
  | 'collect_payment'
  | 'refund_payment'
  | 'change_selling_price'
  | 'change_purchase_price'
  | 'apply_discount'
  | 'view_purchase_cost'
  | 'view_gross_profit'
  | 'view_net_profit'
  | 'view_financial_reports'
  | 'view_all_employees'
  | 'manage_users'
  | 'manage_roles'
  | 'manage_settings'
  | 'access_backup'
  | 'restore_backup';

export type PermissionModuleKey =
  | 'dashboard'
  | 'products'
  | 'inventory'
  | 'batch_management'
  | 'expiry_management'
  | 'purchases'
  | 'purchase_orders'
  | 'purchase_returns'
  | 'pos'
  | 'sales_returns'
  | 'receipts'
  | 'customers'
  | 'suppliers'
  | 'customer_payments'
  | 'supplier_payments'
  | 'income'
  | 'expenses'
  | 'cashbook'
  | 'bank_accounts'
  | 'chart_of_accounts'
  | 'journal_entries'
  | 'general_ledger'
  | 'trial_balance'
  | 'profit_loss'
  | 'balance_sheet'
  | 'cash_flow'
  | 'machinery_services'
  | 'reports'
  | 'users'
  | 'audit_logs'
  | 'backup'
  | 'settings';

export interface PermissionModuleDef {
  key: PermissionModuleKey;
  en: string;
  bn: string;
  group: 'overview' | 'sales_inventory' | 'parties' | 'accounting' | 'admin';
}

export const PERMISSION_MODULES: PermissionModuleDef[] = [
  { key: 'dashboard', en: 'Dashboard', bn: 'ড্যাশবোর্ড', group: 'overview' },
  { key: 'products', en: 'Products', bn: 'পণ্যসমূহ', group: 'sales_inventory' },
  { key: 'inventory', en: 'Inventory', bn: 'ইনভেন্টরি', group: 'sales_inventory' },
  { key: 'batch_management', en: 'Batch Management', bn: 'ব্যাচ ব্যবস্থাপনা', group: 'sales_inventory' },
  { key: 'expiry_management', en: 'Expiry Management', bn: 'মেয়াদ ব্যবস্থাপনা', group: 'sales_inventory' },
  { key: 'purchases', en: 'Purchases', bn: 'ক্রয় হিসাব', group: 'sales_inventory' },
  { key: 'purchase_orders', en: 'Purchase Orders', bn: 'ক্রয় আদেশ', group: 'sales_inventory' },
  { key: 'purchase_returns', en: 'Purchase Returns', bn: 'ক্রয় ফেরত', group: 'sales_inventory' },
  { key: 'pos', en: 'Sales / POS', bn: 'বিক্রয় / পিওএস', group: 'sales_inventory' },
  { key: 'sales_returns', en: 'Sales Returns', bn: 'বিক্রয় ফেরত', group: 'sales_inventory' },
  { key: 'receipts', en: 'Money Receipts', bn: 'মানি রিসিপ্ট', group: 'sales_inventory' },
  { key: 'customers', en: 'Customer Management', bn: 'গ্রাহক ব্যবস্থাপনা', group: 'parties' },
  { key: 'suppliers', en: 'Supplier Management', bn: 'সরবরাহকারী ব্যবস্থাপনা', group: 'parties' },
  { key: 'customer_payments', en: 'Customer Payments', bn: 'গ্রাহক আদায়', group: 'parties' },
  { key: 'supplier_payments', en: 'Supplier Payments', bn: 'সরবরাহকারী পরিশোধ', group: 'parties' },
  { key: 'income', en: 'Income', bn: 'আয়', group: 'accounting' },
  { key: 'expenses', en: 'Expenses', bn: 'ব্যয়', group: 'accounting' },
  { key: 'cashbook', en: 'Cashbook', bn: 'ক্যাশবুক', group: 'accounting' },
  { key: 'bank_accounts', en: 'Bank Accounts', bn: 'ব্যাংক হিসাব', group: 'accounting' },
  { key: 'chart_of_accounts', en: 'Chart of Accounts', bn: 'হিসাব তালিকা', group: 'accounting' },
  { key: 'journal_entries', en: 'Journal Entries', bn: 'জাবেদা এন্ট্রি', group: 'accounting' },
  { key: 'general_ledger', en: 'General Ledger', bn: 'সাধারণ খতিয়ান', group: 'accounting' },
  { key: 'trial_balance', en: 'Trial Balance', bn: 'রেওয়ামিল', group: 'accounting' },
  { key: 'profit_loss', en: 'Profit & Loss', bn: 'লাভ-ক্ষতি হিসাব', group: 'accounting' },
  { key: 'balance_sheet', en: 'Balance Sheet', bn: 'উদ্বৃত্তপত্র', group: 'accounting' },
  { key: 'cash_flow', en: 'Cash Flow', bn: 'নগদ প্রবাহ', group: 'accounting' },
  { key: 'machinery_services', en: 'Machinery Services', bn: 'যন্ত্রপাতি সার্ভিস', group: 'admin' },
  { key: 'reports', en: 'Reports', bn: 'রিপোর্টসমূহ', group: 'admin' },
  { key: 'users', en: 'User Management', bn: 'ব্যবহারকারী ব্যবস্থাপনা', group: 'admin' },
  { key: 'audit_logs', en: 'Audit Logs', bn: 'অডিট লগ', group: 'admin' },
  { key: 'backup', en: 'Backup & Restore', bn: 'ব্যাকআপ ও রিস্টোর', group: 'admin' },
  { key: 'settings', en: 'System Settings', bn: 'সিস্টেম সেটিংস', group: 'admin' },
];

export const PERMISSION_ACTIONS: { key: PermissionAction; en: string; bn: string }[] = [
  { key: 'view', en: 'View', bn: 'দেখা' },
  { key: 'create', en: 'Create', bn: 'তৈরি' },
  { key: 'edit', en: 'Edit', bn: 'সম্পাদনা' },
  { key: 'delete', en: 'Delete', bn: 'মুছা' },
  { key: 'print', en: 'Print', bn: 'প্রিন্ট' },
  { key: 'export', en: 'Export', bn: 'এক্সপোর্ট' },
  { key: 'approve', en: 'Approve', bn: 'অনুমোদন' },
  { key: 'reject', en: 'Reject', bn: 'প্রত্যাখ্যান' },
  { key: 'cancel', en: 'Cancel', bn: 'বাতিল' },
  { key: 'reprint', en: 'Reprint', bn: 'পুনঃপ্রিন্ট' },
];

export const SPECIAL_PERMISSIONS: { key: SpecialPermission; en: string; bn: string; category: string }[] = [
  { key: 'collect_payment', en: 'Collect Payment', bn: 'পেমেন্ট সংগ্রহ', category: 'Financial' },
  { key: 'refund_payment', en: 'Refund Payment', bn: 'পেমেন্ট ফেরত', category: 'Financial' },
  { key: 'change_selling_price', en: 'Change Selling Price', bn: 'বিক্রয় মূল্য পরিবর্তন', category: 'Pricing' },
  { key: 'change_purchase_price', en: 'Change Purchase Price', bn: 'ক্রয় মূল্য পরিবর্তন', category: 'Pricing' },
  { key: 'apply_discount', en: 'Apply Discount', bn: 'ছাড় প্রদান', category: 'Pricing' },
  { key: 'view_purchase_cost', en: 'View Purchase Cost', bn: 'ক্রয় খরচ দেখা', category: 'Confidential' },
  { key: 'view_gross_profit', en: 'View Gross Profit', bn: 'মোট লাভ দেখা', category: 'Confidential' },
  { key: 'view_net_profit', en: 'View Net Profit', bn: 'নিট লাভ দেখা', category: 'Confidential' },
  { key: 'view_financial_reports', en: 'View Financial Reports', bn: 'আর্থিক রিপোর্ট দেখা', category: 'Confidential' },
  { key: 'view_all_employees', en: 'View All Employees', bn: 'সকল কর্মী দেখা', category: 'HR / Admin' },
  { key: 'manage_users', en: 'Manage Users', bn: 'ব্যবহারকারী পরিচালনা', category: 'HR / Admin' },
  { key: 'manage_roles', en: 'Manage Roles', bn: 'রোল পরিচালনা', category: 'HR / Admin' },
  { key: 'manage_settings', en: 'Manage Settings', bn: 'সেটিংস পরিচালনা', category: 'System' },
  { key: 'access_backup', en: 'Access Backup', bn: 'ব্যাকআপ ডাউনলোড', category: 'System' },
  { key: 'restore_backup', en: 'Restore Backup', bn: 'ব্যাকআপ রিস্টোর', category: 'System' },
];

export const DATA_SCOPES: { key: DataScope; en: string; bn: string; desc: string }[] = [
  { key: 'own', en: 'Own Records Only', bn: 'শুধুমাত্র নিজের রেকর্ড', desc: 'User sees only records they personally created.' },
  { key: 'assigned', en: 'Assigned Records Only', bn: 'নির্ধারিত রেকর্ড', desc: 'User sees records explicitly assigned to them.' },
  { key: 'department', en: 'Own Department', bn: 'নিজের বিভাগ', desc: 'User sees records belonging to their department.' },
  { key: 'all_departments', en: 'All Department Records', bn: 'সকল বিভাগের রেকর্ড', desc: 'User sees operational records across departments.' },
  { key: 'all', en: 'All Business Records', bn: 'সম্পূর্ণ ব্যবসার রেকর্ড', desc: 'Unrestricted scope across all permitted modules.' },
];

export const SCOPED_DATA_MODULES: { en: string; bn: string }[] = [
  { en: 'Sales', bn: 'বিক্রয়' },
  { en: 'Purchases', bn: 'ক্রয়' },
  { en: 'Customers', bn: 'গ্রাহক' },
  { en: 'Suppliers', bn: 'সরবরাহকারী' },
  { en: 'Payments', bn: 'পেমেন্ট' },
  { en: 'Expenses', bn: 'ব্যয়' },
  { en: 'Reports', bn: 'রিপোর্ট' },
  { en: 'Cashbook', bn: 'ক্যাশবুক' },
];

export const DEFAULT_DESIGNATIONS: string[] = [
  'Director',
  'Manager',
  'Cashier',
  'Accountant',
  'Sales Executive',
  'Purchase Operator',
  'Inventory Manager',
];

export const DEFAULT_DEPARTMENTS: string[] = [
  'Management',
  'Sales & POS',
  'Accounts & Finance',
  'Inventory & Warehouse',
  'Procurement / Purchase',
  'Technical Service',
  'Administration',
];

export const DEFAULT_APPROVAL_LIMITS: ApprovalLimits = {
  maxDiscountWithoutApprovalPaisa: 50000, // ৳500
  maxExpenseWithoutApprovalPaisa: 200000, // ৳2,000
  maxRefundWithoutApprovalPaisa: 100000, // ৳1,000
  purchaseApprovalLimitPaisa: 2500000, // ৳25,000
  customerCreditLimitApprovalPaisa: 5000000, // ৳50,000
  invoiceCancellationRequiresApproval: true,
};

export function permKey(module: PermissionModuleKey, action: PermissionAction): string {
  return `${module}.${action}`;
}

export const ALL_PERMISSION_KEYS: string[] = [
  ...PERMISSION_MODULES.flatMap((m) => PERMISSION_ACTIONS.map((a) => permKey(m.key, a.key))),
  ...SPECIAL_PERMISSIONS.map((s) => s.key),
];

export const ERP_MODULE_TO_PERM: Record<ModuleKey, PermissionModuleKey> = {
  dashboard: 'dashboard',
  products: 'products',
  inventory: 'inventory',
  purchases: 'purchases',
  purchase_orders: 'purchase_orders',
  pos: 'pos',
  receipts: 'receipts',
  customers: 'customers',
  suppliers: 'suppliers',
  customer_payments: 'customer_payments',
  supplier_payments: 'supplier_payments',
  income: 'income',
  expenses: 'expenses',
  accounts_cashbook: 'cashbook',
  chart_of_accounts: 'chart_of_accounts',
  journal_entries: 'journal_entries',
  general_ledger: 'general_ledger',
  trial_balance: 'trial_balance',
  profit_loss: 'profit_loss',
  balance_sheet: 'balance_sheet',
  cash_flow: 'cash_flow',
  machinery_services: 'machinery_services',
  reports: 'reports',
  notifications: 'dashboard',
  users: 'users',
  audit_logs: 'audit_logs',
  backup: 'backup',
  settings: 'settings',
};

const modPerms = (mods: PermissionModuleKey[], actions: PermissionAction[]): string[] =>
  mods.flatMap((m) => actions.map((a) => permKey(m, a)));

const nowIso = () => new Date().toISOString();

// Conservative, configurable least-privilege default role templates.
// Only Super Admin is protected; all others are fully editable in Firestore.
export function getDefaultRoleTemplates(): RoleTemplate[] {
  const ts = nowIso();
  return [
    {
      id: 'role-super_admin',
      companyId: COMPANY_ID,
      name: 'Super Admin',
      nameBn: 'সুপার অ্যাডমিন / মালিক',
      description: 'Protected system owner role with unrestricted access.',
      baseRole: 'super_admin',
      permissions: [...ALL_PERMISSION_KEYS],
      defaultDataScope: 'all',
      isSystem: true,
      isProtected: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-director',
      companyId: COMPANY_ID,
      name: 'Director',
      nameBn: 'পরিচালক',
      description: 'Configurable executive oversight, reports, and approval authority.',
      baseRole: 'director',
      permissions: [
        ...modPerms(
          [
            'dashboard', 'products', 'inventory', 'batch_management', 'expiry_management',
            'purchases', 'purchase_orders', 'pos', 'receipts', 'customers', 'suppliers',
            'customer_payments', 'supplier_payments', 'income', 'expenses', 'cashbook',
            'bank_accounts', 'trial_balance', 'profit_loss', 'balance_sheet', 'cash_flow',
            'machinery_services', 'reports', 'audit_logs',
          ],
          ['view', 'print', 'export', 'approve', 'reject']
        ),
        'view_purchase_cost',
        'view_gross_profit',
        'view_net_profit',
        'view_financial_reports',
        'view_all_employees',
      ],
      defaultDataScope: 'all',
      isSystem: true,
      isProtected: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-manager',
      companyId: COMPANY_ID,
      name: 'Manager',
      nameBn: 'ম্যানেজার',
      description: 'Operations management for sales, purchases, stock, and reviews.',
      baseRole: 'manager',
      permissions: [
        ...modPerms(
          [
            'dashboard', 'products', 'inventory', 'batch_management', 'expiry_management',
            'purchases', 'purchase_orders', 'purchase_returns', 'pos', 'sales_returns',
            'receipts', 'customers', 'suppliers', 'customer_payments', 'supplier_payments',
            'income', 'expenses', 'cashbook', 'machinery_services', 'reports',
          ],
          ['view', 'create', 'edit', 'print', 'approve', 'reject', 'reprint']
        ),
        'collect_payment',
        'apply_discount',
        'view_purchase_cost',
        'view_gross_profit',
      ],
      defaultDataScope: 'all_departments',
      isSystem: true,
      isProtected: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-cashier',
      companyId: COMPANY_ID,
      name: 'Cashier',
      nameBn: 'ক্যাশিয়ার',
      description: 'Counter POS sales, receipts, and customer collections only.',
      baseRole: 'cashier',
      permissions: [
        ...modPerms(['dashboard', 'products', 'customers'], ['view']),
        ...modPerms(['pos', 'receipts', 'customer_payments'], ['view', 'create', 'print']),
        'collect_payment',
        'apply_discount',
      ],
      defaultDataScope: 'own',
      isSystem: true,
      isProtected: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-accountant',
      companyId: COMPANY_ID,
      name: 'Accountant',
      nameBn: 'হিসাবরক্ষক',
      description: 'Double-entry accounting, ledgers, expenses, and financial statements.',
      baseRole: 'accountant',
      permissions: [
        ...modPerms(
          [
            'dashboard', 'receipts', 'customers', 'suppliers', 'customer_payments',
            'supplier_payments', 'income', 'expenses', 'cashbook', 'bank_accounts',
            'chart_of_accounts', 'journal_entries', 'general_ledger', 'trial_balance',
            'profit_loss', 'balance_sheet', 'cash_flow', 'reports',
          ],
          ['view', 'create', 'edit', 'print', 'export']
        ),
        'collect_payment',
        'view_purchase_cost',
        'view_gross_profit',
        'view_net_profit',
        'view_financial_reports',
      ],
      defaultDataScope: 'all',
      isSystem: true,
      isProtected: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-sales',
      companyId: COMPANY_ID,
      name: 'Sales Executive',
      nameBn: 'সেলস এক্সিকিউটিভ',
      description: 'POS sales, customer follow-up, and receipt printing.',
      baseRole: 'sales',
      permissions: [
        ...modPerms(['dashboard', 'products', 'machinery_services'], ['view']),
        ...modPerms(['pos', 'receipts', 'customers', 'customer_payments'], ['view', 'create', 'print']),
        'collect_payment',
        'apply_discount',
      ],
      defaultDataScope: 'own',
      isSystem: true,
      isProtected: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-purchase',
      companyId: COMPANY_ID,
      name: 'Purchase Operator',
      nameBn: 'ক্রয় অপারেটর',
      description: 'Supplier management, purchase orders, and stock intake.',
      baseRole: 'purchase',
      permissions: [
        ...modPerms(['dashboard', 'products', 'inventory', 'batch_management', 'expiry_management'], ['view']),
        ...modPerms(['purchases', 'purchase_orders', 'purchase_returns', 'suppliers', 'supplier_payments'], ['view', 'create', 'edit', 'print']),
        'change_purchase_price',
        'view_purchase_cost',
      ],
      defaultDataScope: 'department',
      isSystem: true,
      isProtected: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-inventory',
      companyId: COMPANY_ID,
      name: 'Inventory Manager',
      nameBn: 'ইনভেন্টরি ম্যানেজার',
      description: 'Product catalog, stock adjustments, batches, and expiry tracking.',
      baseRole: 'inventory',
      permissions: [
        ...modPerms(
          ['dashboard', 'products', 'inventory', 'batch_management', 'expiry_management', 'machinery_services'],
          ['view', 'create', 'edit', 'print']
        ),
        'reports.view',
        'reports.print',
      ],
      defaultDataScope: 'department',
      isSystem: true,
      isProtected: false,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'role-custom',
      companyId: COMPANY_ID,
      name: 'Custom Role',
      nameBn: 'কাস্টম রোল',
      description: 'Blank custom template — grant only the exact permissions needed.',
      baseRole: 'custom',
      permissions: ['dashboard.view'],
      defaultDataScope: 'own',
      isSystem: true,
      isProtected: false,
      createdAt: ts,
      updatedAt: ts,
    },
  ];
}

export function findRoleTemplateForUser(
  user: UserProfile,
  roles: RoleTemplate[]
): RoleTemplate | undefined {
  if (user.roleId) {
    const byId = roles.find((r) => r.id === user.roleId);
    if (byId) return byId;
  }
  const byBase = roles.find((r) => r.baseRole === user.role);
  if (byBase) return byBase;
  return getDefaultRoleTemplates().find((r) => r.baseRole === user.role);
}

/**
 * Deterministic Permission Evaluation Engine
 * Priority order (strictly enforced):
 *   1. Protected Super Admin system policy
 *   2. Explicit per-user deny (permanent or active temporary)
 *   3. Active temporary per-user allow (server/provided reference timestamp)
 *   4. Explicit per-user allow
 *   5. Assigned role template permission
 *   6. Default deny
 */
export function evaluatePermission(
  user: UserProfile | null | undefined,
  permissionKey: string,
  roles: RoleTemplate[],
  nowMs: number = Date.now()
): boolean {
  if (!user) return false;

  // Inactive or suspended users are always blocked
  const effectiveStatus = user.status || (user.active ? 'active' : 'inactive');
  if (effectiveStatus !== 'active' || !user.active) return false;

  // 1. Protected Super Admin system policy
  const isProtectedAdmin =
    user.role === 'super_admin' ||
    user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  if (isProtectedAdmin) return true;

  // 2. Explicit per-user deny (permanent or active temporary deny)
  const permanentDeny = user.permissionOverrides?.deny || [];
  if (permanentDeny.includes(permissionKey)) return false;

  const activeTemp = (user.temporaryPermissions || []).filter((tp) => {
    const exp = Date.parse(tp.expiresAt);
    return Number.isFinite(exp) && exp > nowMs;
  });
  if (activeTemp.some((tp) => tp.permission === permissionKey && tp.effect === 'deny')) {
    return false;
  }

  // 3. Active temporary per-user allow
  if (activeTemp.some((tp) => tp.permission === permissionKey && tp.effect === 'allow')) {
    return true;
  }

  // 4. Explicit per-user allow
  const permanentAllow = user.permissionOverrides?.allow || [];
  if (permanentAllow.includes(permissionKey)) return true;

  // 5. Assigned role template permission
  const roleTpl = findRoleTemplateForUser(user, roles);
  if (roleTpl && roleTpl.permissions.includes(permissionKey)) {
    return true;
  }

  // 6. Default deny
  return false;
}

export function canUserAccessErpModule(
  user: UserProfile | null | undefined,
  module: ModuleKey,
  roles: RoleTemplate[],
  nowMs: number = Date.now()
): boolean {
  if (!user) return false;
  const effectiveStatus = user.status || (user.active ? 'active' : 'inactive');
  if (effectiveStatus !== 'active' || !user.active) return false;

  // Notifications visible to active signed-in users with dashboard view
  const permMod = ERP_MODULE_TO_PERM[module];
  if (!permMod) return false;
  if (module === 'users') {
    return (
      evaluatePermission(user, 'users.view', roles, nowMs) ||
      evaluatePermission(user, 'manage_users', roles, nowMs)
    );
  }
  if (module === 'backup') {
    return (
      evaluatePermission(user, 'backup.view', roles, nowMs) ||
      evaluatePermission(user, 'access_backup', roles, nowMs)
    );
  }
  if (module === 'settings') {
    return (
      evaluatePermission(user, 'settings.view', roles, nowMs) ||
      evaluatePermission(user, 'manage_settings', roles, nowMs)
    );
  }
  return evaluatePermission(user, permKey(permMod, 'view'), roles, nowMs);
}

export function getEffectiveDataScope(
  user: UserProfile | null | undefined,
  roles: RoleTemplate[]
): DataScope {
  if (!user) return 'own';
  if (user.role === 'super_admin' || user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return 'all';
  }
  if (user.dataScope) return user.dataScope;
  return findRoleTemplateForUser(user, roles)?.defaultDataScope || 'own';
}

export function getRoleDisplayLabel(role: UserRole, lang: 'en' | 'bn' = 'en'): string {
  const map: Record<UserRole, { en: string; bn: string }> = {
    super_admin: { en: 'Super Admin', bn: 'সুপার অ্যাডমিন' },
    admin: { en: 'Administrator', bn: 'অ্যাডমিনিস্ট্রেটর' },
    director: { en: 'Director', bn: 'পরিচালক' },
    manager: { en: 'Manager', bn: 'ম্যানেজার' },
    cashier: { en: 'Cashier', bn: 'ক্যাশিয়ার' },
    accountant: { en: 'Accountant', bn: 'হিসাবরক্ষক' },
    sales: { en: 'Sales Executive', bn: 'সেলস এক্সিকিউটিভ' },
    inventory: { en: 'Inventory Manager', bn: 'ইনভেন্টরি ম্যানেজার' },
    purchase: { en: 'Purchase Operator', bn: 'ক্রয় অপারেটর' },
    custom: { en: 'Custom Role', bn: 'কাস্টম রোল' },
    viewer: { en: 'Viewer', bn: 'দর্শক' },
  };
  return map[role]?.[lang] || role;
}
