import { AccountType, CompanySettings, ModuleKey, UserRole } from '../types/erp';
import { COMPANY_ID } from '../firebase';

export const DMS_LOGO_URL = '/src/assets/images/dms_logo_mark_1798264309074.jpg';
export const DMS_LOGIN_HERO_URL = '/src/assets/images/dms_login_hero_1798264310736.jpg';
export const DMS_SAMPLE_REAGENT_IMG = '/src/assets/images/prod_biochemistry_reagent_1798264309190.jpg';
export const DMS_SAMPLE_ANALYZER_IMG = '/src/assets/images/prod_hematology_analyzer_1798264311152.jpg';

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyId: COMPANY_ID,
  businessName: 'Dynamic Medical Service (DMS)',
  subtitle: 'MEDICAL REAGENTS & MACHINERIES',
  addressBn: 'টাঙ্গাইল মেডিকেল কলেজ রোড, সাবালিয়া, টাঙ্গাইল',
  addressEn: 'Tangail Medical College Road, Sabalia, Tangail, Bangladesh',
  phone1: '01712344467',
  phone2: '01776-655009',
  website: 'https://dynamicms.vercel.app/',
  email: 'dmesbd1@gmail.com',
  logoUrl: DMS_LOGO_URL,
  currency: 'BDT',
  receiptPrefix: 'DMS',
  invoicePrefix: 'INV',
  defaultVatPercent: 0,
  lowStockThreshold: 10,
  expiryAlertDays: 90,
  fiscalYearLabel: 'FY 2026-2027',
  receiptFooter: 'Thank you for doing business with Dynamic Medical Service (DMS). Goods sold are subject to standard medical storage & warranty terms.',
  seeded: false,
  updatedAt: new Date().toISOString(),
};

export interface SeedAccountDef {
  id: string;
  code: string;
  name: string;
  nameBn: string;
  type: AccountType;
  subType: string;
  isPaymentAccount: boolean;
  isSystem: boolean;
  provider?: string;
}

export const DEFAULT_CHART_OF_ACCOUNTS: SeedAccountDef[] = [
  // ASSETS
  { id: 'acc-1000', code: '1000', name: 'Cash in Hand', nameBn: 'নগদ তহবিল', type: 'asset', subType: 'cash', isPaymentAccount: true, isSystem: true, provider: 'Cash' },
  { id: 'acc-1010', code: '1010', name: 'Bank Account', nameBn: 'ব্যাংক হিসাব', type: 'asset', subType: 'bank', isPaymentAccount: true, isSystem: true, provider: 'Bank' },
  { id: 'acc-1020', code: '1020', name: 'bKash', nameBn: 'বিকাশ', type: 'asset', subType: 'mfs', isPaymentAccount: true, isSystem: true, provider: 'bKash' },
  { id: 'acc-1030', code: '1030', name: 'Nagad', nameBn: 'নগদ মোবাইল', type: 'asset', subType: 'mfs', isPaymentAccount: true, isSystem: true, provider: 'Nagad' },
  { id: 'acc-1040', code: '1040', name: 'Rocket', nameBn: 'রকেট', type: 'asset', subType: 'mfs', isPaymentAccount: true, isSystem: true, provider: 'Rocket' },
  { id: 'acc-1100', code: '1100', name: 'Accounts Receivable', nameBn: 'প্রাপ্য হিসাব', type: 'asset', subType: 'current_asset', isPaymentAccount: false, isSystem: true },
  { id: 'acc-1200', code: '1200', name: 'Inventory', nameBn: 'মজুদ পণ্য', type: 'asset', subType: 'current_asset', isPaymentAccount: false, isSystem: true },
  { id: 'acc-1300', code: '1300', name: 'Advance to Suppliers', nameBn: 'সরবরাহকারীকে অগ্রিম', type: 'asset', subType: 'current_asset', isPaymentAccount: false, isSystem: true },
  { id: 'acc-1500', code: '1500', name: 'Fixed Assets', nameBn: 'স্থায়ী সম্পদ', type: 'asset', subType: 'fixed_asset', isPaymentAccount: false, isSystem: true },
  { id: 'acc-1510', code: '1510', name: 'Machinery & Equipment', nameBn: 'যন্ত্রপাতি ও সরঞ্জাম', type: 'asset', subType: 'fixed_asset', isPaymentAccount: false, isSystem: true },

  // LIABILITIES
  { id: 'acc-2000', code: '2000', name: 'Accounts Payable', nameBn: 'প্রদেয় হিসাব', type: 'liability', subType: 'current_liability', isPaymentAccount: false, isSystem: true },
  { id: 'acc-2100', code: '2100', name: 'VAT Payable', nameBn: 'ভ্যাট প্রদেয়', type: 'liability', subType: 'current_liability', isPaymentAccount: false, isSystem: true },
  { id: 'acc-2110', code: '2110', name: 'Tax Payable', nameBn: 'কর প্রদেয়', type: 'liability', subType: 'current_liability', isPaymentAccount: false, isSystem: true },
  { id: 'acc-2200', code: '2200', name: 'Customer Advances', nameBn: 'গ্রাহকের অগ্রিম', type: 'liability', subType: 'current_liability', isPaymentAccount: false, isSystem: true },
  { id: 'acc-2300', code: '2300', name: 'Other Liabilities', nameBn: 'অন্যান্য দায়', type: 'liability', subType: 'current_liability', isPaymentAccount: false, isSystem: true },

  // EQUITY
  { id: 'acc-3000', code: '3000', name: 'Owner Capital', nameBn: 'মালিকের মূলধন', type: 'equity', subType: 'equity', isPaymentAccount: false, isSystem: true },
  { id: 'acc-3010', code: '3010', name: 'Additional Capital', nameBn: 'অতিরিক্ত মূলধন', type: 'equity', subType: 'equity', isPaymentAccount: false, isSystem: true },
  { id: 'acc-3100', code: '3100', name: 'Retained Earnings', nameBn: 'সংরক্ষিত আয়', type: 'equity', subType: 'equity', isPaymentAccount: false, isSystem: true },
  { id: 'acc-3200', code: '3200', name: 'Owner Drawings', nameBn: 'মালিকের উত্তোলন', type: 'equity', subType: 'equity', isPaymentAccount: false, isSystem: true },

  // INCOME
  { id: 'acc-4000', code: '4000', name: 'Product Sales', nameBn: 'পণ্য বিক্রয়', type: 'income', subType: 'revenue', isPaymentAccount: false, isSystem: true },
  { id: 'acc-4010', code: '4010', name: 'Machinery Sales', nameBn: 'যন্ত্রপাতি বিক্রয়', type: 'income', subType: 'revenue', isPaymentAccount: false, isSystem: true },
  { id: 'acc-4100', code: '4100', name: 'Service Income', nameBn: 'সার্ভিসিং আয়', type: 'income', subType: 'service_income', isPaymentAccount: false, isSystem: true },
  { id: 'acc-4110', code: '4110', name: 'Installation Income', nameBn: 'ইনস্টলেশন আয়', type: 'income', subType: 'service_income', isPaymentAccount: false, isSystem: true },
  { id: 'acc-4200', code: '4200', name: 'Other Income', nameBn: 'অন্যান্য আয়', type: 'income', subType: 'other_income', isPaymentAccount: false, isSystem: true },

  // EXPENSES
  { id: 'acc-5000', code: '5000', name: 'Cost of Goods Sold', nameBn: 'বিক্রীত পণ্যের ব্যয়', type: 'expense', subType: 'cogs', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5050', code: '5050', name: 'Sales Discounts', nameBn: 'বিক্রয় বাট্টা', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5100', code: '5100', name: 'Office Rent', nameBn: 'অফিস ভাড়া', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5110', code: '5110', name: 'Employee Salary', nameBn: 'কর্মচারীর বেতন', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5120', code: '5120', name: 'Electricity', nameBn: 'বিদ্যুৎ বিল', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5130', code: '5130', name: 'Internet', nameBn: 'ইন্টারনেট বিল', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5140', code: '5140', name: 'Transportation', nameBn: 'যাতায়াত ও পরিবহন', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5150', code: '5150', name: 'Delivery Charges', nameBn: 'ডেলিভারি খরচ', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5160', code: '5160', name: 'Marketing', nameBn: 'মার্কেটিং খরচ', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5170', code: '5170', name: 'Maintenance', nameBn: 'রক্ষণাবেক্ষণ', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5180', code: '5180', name: 'Office Supplies', nameBn: 'অফিস সামগ্রী', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5190', code: '5190', name: 'Depreciation', nameBn: 'অবচয়', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5200', code: '5200', name: 'Inventory Loss & Damage', nameBn: 'মজুদ ক্ষতি ও নষ্ট', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
  { id: 'acc-5290', code: '5290', name: 'Other Expenses', nameBn: 'অন্যান্য ব্যয়', type: 'expense', subType: 'operating', isPaymentAccount: false, isSystem: true },
];

export const ACCOUNT_IDS = {
  CASH: 'acc-1000',
  BANK: 'acc-1010',
  BKASH: 'acc-1020',
  NAGAD: 'acc-1030',
  ROCKET: 'acc-1040',
  AR: 'acc-1100',
  INVENTORY: 'acc-1200',
  ADV_SUPPLIER: 'acc-1300',
  AP: 'acc-2000',
  VAT_PAYABLE: 'acc-2100',
  CUST_ADVANCE: 'acc-2200',
  CAPITAL: 'acc-3000',
  RETAINED: 'acc-3100',
  DRAWINGS: 'acc-3200',
  SALES: 'acc-4000',
  MACHINERY_SALES: 'acc-4010',
  SERVICE_INCOME: 'acc-4100',
  OTHER_INCOME: 'acc-4200',
  COGS: 'acc-5000',
  DISCOUNT: 'acc-5050',
  INV_LOSS: 'acc-5200',
};

export const ROLE_LABELS: Record<UserRole, { en: string; bn: string }> = {
  super_admin: { en: 'Super Admin / Owner', bn: 'সুপার অ্যাডমিন / মালিক' },
  admin: { en: 'Administrator', bn: 'অ্যাডমিনিস্ট্রেটর' },
  director: { en: 'Director', bn: 'পরিচালক' },
  manager: { en: 'Manager', bn: 'ম্যানেজার' },
  cashier: { en: 'Cashier', bn: 'ক্যাশিয়ার' },
  accountant: { en: 'Accountant', bn: 'হিসাবরক্ষক' },
  sales: { en: 'Sales Executive', bn: 'সেলস এক্সিকিউটিভ' },
  inventory: { en: 'Inventory Manager', bn: 'ইনভেন্টরি ম্যানেজার' },
  purchase: { en: 'Purchase Operator', bn: 'ক্রয় অপারেটর' },
  custom: { en: 'Custom Role', bn: 'কাস্টম রোল' },
  viewer: { en: 'Viewer (Pending Role)', bn: 'দর্শক (অনুমোদনের অপেক্ষায়)' },
};

const ALL_MODULES: ModuleKey[] = [
  'dashboard', 'products', 'inventory', 'purchases', 'purchase_orders',
  'pos', 'receipts', 'customers', 'suppliers', 'customer_payments',
  'supplier_payments', 'income', 'expenses', 'accounts_cashbook',
  'chart_of_accounts', 'journal_entries', 'general_ledger', 'trial_balance',
  'profit_loss', 'balance_sheet', 'cash_flow', 'machinery_services',
  'reports', 'notifications', 'users', 'audit_logs', 'backup', 'settings',
];

export const ROLE_PERMISSIONS: Record<UserRole, ModuleKey[]> = {
  super_admin: ALL_MODULES,
  admin: ALL_MODULES.filter((m) => m !== 'settings'),
  director: [
    'dashboard', 'products', 'inventory', 'purchases', 'purchase_orders',
    'pos', 'receipts', 'customers', 'suppliers', 'customer_payments',
    'supplier_payments', 'income', 'expenses', 'accounts_cashbook',
    'trial_balance', 'profit_loss', 'balance_sheet', 'cash_flow',
    'machinery_services', 'reports', 'audit_logs', 'notifications',
  ],
  manager: [
    'dashboard', 'products', 'inventory', 'purchases', 'purchase_orders',
    'pos', 'receipts', 'customers', 'suppliers', 'customer_payments',
    'supplier_payments', 'income', 'expenses', 'accounts_cashbook',
    'machinery_services', 'reports', 'notifications',
  ],
  cashier: [
    'dashboard', 'products', 'pos', 'receipts', 'customers', 'customer_payments',
    'notifications',
  ],
  accountant: [
    'dashboard', 'receipts', 'customers', 'suppliers', 'customer_payments',
    'supplier_payments', 'income', 'expenses', 'accounts_cashbook',
    'chart_of_accounts', 'journal_entries', 'general_ledger', 'trial_balance',
    'profit_loss', 'balance_sheet', 'cash_flow', 'reports', 'notifications',
  ],
  sales: [
    'dashboard', 'products', 'pos', 'receipts', 'customers', 'customer_payments',
    'machinery_services', 'notifications',
  ],
  inventory: [
    'dashboard', 'products', 'inventory', 'machinery_services', 'reports', 'notifications',
  ],
  purchase: [
    'dashboard', 'products', 'inventory', 'purchases', 'purchase_orders',
    'suppliers', 'supplier_payments', 'notifications',
  ],
  custom: ['dashboard', 'notifications'],
  viewer: ['dashboard', 'products', 'notifications'],
};

export function canAccessModule(role: UserRole, module: ModuleKey): boolean {
  return (ROLE_PERMISSIONS[role] || []).includes(module);
}
