export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'director'
  | 'manager'
  | 'cashier'
  | 'accountant'
  | 'sales'
  | 'inventory'
  | 'purchase'
  | 'custom'
  | 'viewer';

export type UserStatus = 'active' | 'inactive' | 'suspended';

export type DataScope = 'own' | 'assigned' | 'department' | 'all_departments' | 'all';

export interface TemporaryPermissionGrant {
  permission: string;
  effect: 'allow' | 'deny';
  expiresAt: string; // ISO UTC timestamp
  grantedBy: string;
  grantedByName?: string;
  grantedAt: string;
  reason?: string;
}

export interface PermissionHistoryEntry {
  changedAt: string;
  changedBy: string;
  changedByName: string;
  summary: string;
  reason?: string;
  addedAllow?: string[];
  addedDeny?: string[];
  removed?: string[];
}

export interface PermissionOverrides {
  allow: string[];
  deny: string[];
}

export type Language = 'en' | 'bn';

export interface UserProfile {
  uid: string;
  companyId: string;
  employeeId?: string;
  email: string;
  username?: string;
  displayName: string;
  phone?: string;
  photoURL?: string;
  designation?: string;
  department?: string;
  joiningDate?: string;
  address?: string;
  emergencyContact?: string;
  role: UserRole;
  roleId?: string;
  active: boolean;
  status?: UserStatus;
  dataScope?: DataScope;
  permissionOverrides?: PermissionOverrides;
  temporaryPermissions?: TemporaryPermissionGrant[];
  permissionHistory?: PermissionHistoryEntry[];
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
  sessionVersion?: number;
  failedLoginCount?: number;
  isOnline?: boolean;
  lastLoginAt?: string;
  lastLogoutAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface RoleTemplate {
  id: string;
  companyId: string;
  name: string;
  nameBn?: string;
  description?: string;
  baseRole: UserRole;
  permissions: string[];
  defaultDataScope: DataScope;
  isSystem: boolean;
  isProtected?: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface ApprovalLimits {
  maxDiscountWithoutApprovalPaisa: number;
  maxExpenseWithoutApprovalPaisa: number;
  maxRefundWithoutApprovalPaisa: number;
  purchaseApprovalLimitPaisa: number;
  customerCreditLimitApprovalPaisa: number;
  invoiceCancellationRequiresApproval: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AccessConfig {
  companyId: string;
  customDesignations: string[];
  approvalLimits: ApprovalLimits;
  updatedAt: string;
  updatedBy?: string;
}

export type ApprovalActionType =
  | 'discount'
  | 'expense'
  | 'refund'
  | 'invoice_cancellation'
  | 'purchase'
  | 'credit_limit';

export interface ApprovalRequest {
  id: string;
  companyId: string;
  type: ApprovalActionType;
  recordId: string;
  recordRef: string;
  amountPaisa: number;
  reason: string;
  requestedBy: string;
  requestedByName: string;
  status: 'pending' | 'reviewed' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: string;
  decisionReason?: string;
  isOverride?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserSession {
  id: string;
  companyId: string;
  userId: string;
  userName: string;
  userEmail: string;
  sessionVersion: number;
  deviceInfo: string;
  active: boolean;
  startedAt: string;
  lastActiveAt: string;
  endedAt?: string;
}

export interface CompanySettings {
  companyId: string;
  businessName: string;
  subtitle: string;
  addressBn: string;
  addressEn: string;
  phone1: string;
  phone2: string;
  website: string;
  email: string;
  logoUrl: string;
  currency: string;
  receiptPrefix: string;
  invoicePrefix: string;
  defaultVatPercent: number;
  lowStockThreshold: number;
  expiryAlertDays: number;
  fiscalYearLabel: string;
  lockedUntilDate?: string;
  receiptFooter: string;
  seeded?: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export interface Account {
  id: string;
  companyId: string;
  code: string;
  name: string;
  nameBn: string;
  type: AccountType;
  subType: string;
  balancePaisa: number; // Positive = normal balance (Assets/Expenses debit; Liabilities/Equity/Income credit)
  openingBalancePaisa: number;
  isPaymentAccount: boolean;
  isSystem: boolean;
  active: boolean;
  accountNumber?: string;
  provider?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export const PRODUCT_CATEGORIES = [
  'Medical Reagents',
  'Biochemistry Reagents',
  'Hematology Reagents',
  'Immunology Reagents',
  'Diagnostic Kits',
  'Laboratory Consumables',
  'Medical Equipment',
  'Medical Machinery',
  'Spare Parts',
  'Accessories',
  'Other Products',
] as const;

export interface Product {
  id: string;
  companyId: string;
  name: string;
  sku: string;
  barcode?: string;
  category: string;
  brand?: string;
  manufacturer?: string;
  unit: string;
  purchasePricePaisa: number; // Weighted Average Cost
  wholesalePricePaisa?: number;
  retailPricePaisa: number;
  minStock: number;
  currentStock: number;
  warrantyMonths?: number;
  trackBatch: boolean;
  trackSerial: boolean;
  imageUrl?: string;
  description?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface InventoryBatch {
  id: string;
  companyId: string;
  productId: string;
  productName: string;
  batchNumber: string;
  serialNumbers?: string[];
  mfgDate?: string;
  expiryDate?: string;
  quantity: number;
  unitCostPaisa: number;
  supplierId?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface StockMovement {
  id: string;
  companyId: string;
  productId: string;
  productName: string;
  type: 'purchase' | 'sale' | 'sale_return' | 'purchase_return' | 'adjustment' | 'damage' | 'opening';
  qtyChange: number;
  balanceAfter: number;
  unitCostPaisa: number;
  batchNumber?: string;
  refNumber?: string;
  note?: string;
  createdAt: string;
  createdBy?: string;
}

export interface Customer {
  id: string;
  companyId: string;
  code: string;
  name: string;
  orgName?: string;
  customerType: 'diagnostic_center' | 'hospital' | 'clinic' | 'pharmacy' | 'individual';
  phone: string;
  email?: string;
  address?: string;
  openingBalancePaisa: number;
  currentBalancePaisa: number; // Positive = customer owes DMS
  creditLimitPaisa?: number;
  paymentTerms?: string;
  customPricesPaisa?: Record<string, number>; // productId -> custom unit price in paisa
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface Supplier {
  id: string;
  companyId: string;
  code: string;
  companyName: string;
  contactPerson?: string;
  phone: string;
  email?: string;
  address?: string;
  openingBalancePaisa: number;
  currentBalancePaisa: number; // Positive = DMS owes supplier
  paymentTerms?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface LineItem {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  qty: number;
  unitPricePaisa: number;
  unitCostPaisa: number;
  discountPaisa: number;
  totalPaisa: number;
  batchNumber?: string;
  serialNumber?: string;
  expiryDate?: string;
}

export interface SplitPayment {
  accountId: string;
  accountName: string;
  method: string;
  amountPaisa: number;
  reference?: string;
}

export interface Sale {
  id: string;
  companyId: string;
  invoiceNumber: string;
  receiptNumber: string;
  type: 'sale' | 'return';
  date: string; // YYYY-MM-DD
  customerId: string;
  customerName: string;
  customerPhone?: string;
  customerOrg?: string;
  items: LineItem[];
  subtotalPaisa: number;
  discountPaisa: number;
  vatPaisa: number;
  transportPaisa: number;
  grandTotalPaisa: number;
  cogsPaisa: number;
  previousDuePaisa: number;
  paidPaisa: number;
  duePaisa: number;
  payments: SplitPayment[];
  remarks?: string;
  status: 'posted' | 'returned' | 'cancelled';
  journalEntryId?: string;
  receiptId?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  createdByName?: string;
}

export interface Purchase {
  id: string;
  companyId: string;
  invoiceNumber: string;
  type: 'order' | 'purchase' | 'return';
  date: string;
  supplierId: string;
  supplierName: string;
  items: LineItem[];
  subtotalPaisa: number;
  discountPaisa: number;
  vatPaisa: number;
  transportPaisa: number;
  otherChargesPaisa: number;
  grandTotalPaisa: number;
  paidPaisa: number;
  duePaisa: number;
  paymentAccountId?: string;
  paymentAccountName?: string;
  remarks?: string;
  status: 'pending' | 'posted' | 'returned' | 'cancelled';
  journalEntryId?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  createdByName?: string;
}

export interface Receipt {
  id: string;
  companyId: string;
  receiptNumber: string;
  receiptType: 'sale' | 'collection';
  date: string;
  time: string;
  invoiceNumber?: string;
  customerId?: string;
  customerName: string;
  orgName?: string;
  customerPhone?: string;
  customerAddress?: string;
  items?: LineItem[];
  subtotalPaisa: number;
  discountPaisa: number;
  vatPaisa: number;
  transportPaisa: number;
  previousDuePaisa: number;
  grandTotalPaisa: number;
  paidPaisa: number;
  duePaisa: number;
  payments: SplitPayment[];
  amountInWordsBn: string;
  amountInWordsEn: string;
  preparedBy: string;
  note?: string;
  printCount: number;
  saleId?: string;
  paymentId?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface Payment {
  id: string;
  companyId: string;
  paymentNumber: string;
  type: 'customer_receipt' | 'supplier_payment' | 'customer_advance';
  partyId: string;
  partyName: string;
  amountPaisa: number;
  accountId: string;
  accountName: string;
  method: string;
  date: string;
  reference?: string;
  note?: string;
  journalEntryId?: string;
  receiptId?: string;
  status: 'posted' | 'reversed';
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  createdByName?: string;
}

export interface IncomeExpense {
  id: string;
  companyId: string;
  voucherNumber: string;
  entryType: 'income' | 'expense';
  category: string;
  accountId: string;
  accountName: string;
  paymentAccountId: string;
  paymentAccountName: string;
  amountPaisa: number;
  date: string;
  description: string;
  reference?: string;
  status: 'posted' | 'reversed';
  journalEntryId?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  createdByName?: string;
}

export interface JournalLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  debitPaisa: number;
  creditPaisa: number;
  memo?: string;
}

export interface JournalEntry {
  id: string;
  companyId: string;
  entryNumber: string;
  date: string;
  postingDate: string;
  referenceType: 'sale' | 'sale_return' | 'purchase' | 'purchase_return' | 'payment' | 'expense' | 'income' | 'transfer' | 'adjustment' | 'manual' | 'reversal' | 'closing';
  referenceId?: string;
  referenceNumber?: string;
  description: string;
  totalDebitPaisa: number;
  totalCreditPaisa: number;
  lines: JournalLine[];
  status: 'posted' | 'reversed';
  reversalOfId?: string;
  reversedByEntryId?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  createdByName?: string;
}

export interface MachineAsset {
  id: string;
  companyId: string;
  machineName: string;
  brand: string;
  model: string;
  serialNumber: string;
  customerId: string;
  customerName: string;
  saleDate?: string;
  installationDate?: string;
  warrantyStart?: string;
  warrantyEnd?: string;
  nextServiceDate?: string;
  status: 'active' | 'under_service' | 'warranty_expired' | 'decommissioned';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceOrder {
  id: string;
  companyId: string;
  orderNumber: string;
  machineId: string;
  machineName: string;
  serialNumber: string;
  customerName: string;
  complaint: string;
  technician: string;
  sparePartsUsed?: string;
  costPaisa: number;
  chargePaisa: number;
  serviceDate: string;
  nextServiceDate?: string;
  status: 'open' | 'in_progress' | 'completed' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  companyId: string;
  userId: string;
  userName: string;
  action: string;
  module: string;
  recordId: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  reason?: string;
  createdAt: string;
}

export type ModuleKey =
  | 'dashboard'
  | 'products'
  | 'inventory'
  | 'purchases'
  | 'purchase_orders'
  | 'pos'
  | 'receipts'
  | 'customers'
  | 'suppliers'
  | 'customer_payments'
  | 'supplier_payments'
  | 'income'
  | 'expenses'
  | 'accounts_cashbook'
  | 'chart_of_accounts'
  | 'journal_entries'
  | 'general_ledger'
  | 'trial_balance'
  | 'profit_loss'
  | 'balance_sheet'
  | 'cash_flow'
  | 'machinery_services'
  | 'reports'
  | 'notifications'
  | 'users'
  | 'audit_logs'
  | 'backup'
  | 'settings';
