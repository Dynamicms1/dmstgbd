/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorBoundary } from './components/ErrorBoundary';
import { ErpProvider, useErp } from './context/ErpContext';
import { LoginScreen } from './components/LoginScreen';
import { Layout } from './components/Layout';
import { ReceiptModal } from './components/ReceiptModal';
import { DashboardView } from './modules/DashboardView';
import { ProductsView } from './modules/ProductsView';
import { InventoryView } from './modules/InventoryView';
import { PosView } from './modules/PosView';
import { PurchasesView } from './modules/PurchasesView';
import { ReceiptsView } from './modules/ReceiptsView';
import { CustomersView, PaymentsView, SuppliersView } from './modules/PartiesView';
import {
  BalanceSheetView,
  CashbookView,
  CashFlowView,
  ChartOfAccountsView,
  GeneralLedgerView,
  IncomeExpenseView,
  JournalEntriesView,
  ProfitLossView,
  TrialBalanceView,
} from './modules/AccountingView';
import { MachineryServiceView } from './modules/MachineryServiceView';
import {
  AuditLogsView,
  BackupView,
  NotificationsView,
  ReportsView,
  SettingsView,
} from './modules/AdminOpsView';
import { UserManagementView } from './modules/UserManagementView';

function AppContent() {
  const { authReady, firebaseUser, profile, activeModule, canViewModule, selectedReceipt, setSelectedReceipt, logout } = useErp();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0D9488] border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="text-xs font-medium text-slate-500">Connecting to Dynamic Medical Service ERP...</div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LoginScreen />;
  }

  const effectiveStatus = profile.status || (profile.active ? 'active' : 'inactive');
  if (!profile.active || effectiveStatus !== 'active') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            {effectiveStatus === 'suspended' ? 'Account Suspended' : 'Account Deactivated'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Your DMS ERP account has been {effectiveStatus === 'suspended' ? 'suspended' : 'deactivated'} by an administrator. Contact the owner to restore access.
          </p>
          <button
            onClick={logout}
            className="px-4 py-2 text-xs font-medium bg-[#0B2545] text-white rounded-lg cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const allowed = canViewModule(activeModule);

  const renderModule = () => {
    if (!allowed) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
          Your role ({profile.role}) does not have permission to access this module.
        </div>
      );
    }

    switch (activeModule) {
      case 'dashboard':
        return <DashboardView />;
      case 'products':
        return <ProductsView />;
      case 'inventory':
        return <InventoryView />;
      case 'purchases':
        return <PurchasesView isOrderMode={false} />;
      case 'purchase_orders':
        return <PurchasesView isOrderMode={true} />;
      case 'pos':
        return <PosView />;
      case 'receipts':
        return <ReceiptsView />;
      case 'customers':
        return <CustomersView />;
      case 'suppliers':
        return <SuppliersView />;
      case 'customer_payments':
        return <PaymentsView mode="customer" />;
      case 'supplier_payments':
        return <PaymentsView mode="supplier" />;
      case 'income':
        return <IncomeExpenseView mode="income" />;
      case 'expenses':
        return <IncomeExpenseView mode="expense" />;
      case 'accounts_cashbook':
        return <CashbookView />;
      case 'chart_of_accounts':
        return <ChartOfAccountsView />;
      case 'journal_entries':
        return <JournalEntriesView />;
      case 'general_ledger':
        return <GeneralLedgerView />;
      case 'trial_balance':
        return <TrialBalanceView />;
      case 'profit_loss':
        return <ProfitLossView />;
      case 'balance_sheet':
        return <BalanceSheetView />;
      case 'cash_flow':
        return <CashFlowView />;
      case 'machinery_services':
        return <MachineryServiceView />;
      case 'reports':
        return <ReportsView />;
      case 'notifications':
        return <NotificationsView />;
      case 'users':
        return <UserManagementView />;
      case 'audit_logs':
        return <AuditLogsView />;
      case 'backup':
        return <BackupView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <Layout>
      {renderModule()}
      {selectedReceipt && (
        <ReceiptModal
          receipt={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ErpProvider>
        <AppContent />
      </ErpProvider>
    </ErrorBoundary>
  );
}
