import React, { useState } from 'react';
import {
  Activity,
  Archive,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  ClipboardList,
  CreditCard,
  FileBarChart2,
  FileCheck,
  FileText,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt as ReceiptIcon,
  RefreshCw,
  Scale,
  Settings,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Sun,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import { ModuleKey } from '../types/erp';
import { ROLE_LABELS } from '../constants/accounts';
import { labelFor } from '../constants/i18n';

interface NavGroup {
  label: string;
  labelBn: string;
  items: { key: ModuleKey; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    labelBn: 'সারসংক্ষেপ',
    items: [
      { key: 'dashboard', icon: LayoutDashboard },
      { key: 'notifications', icon: Bell },
    ],
  },
  {
    label: 'Sales & Inventory',
    labelBn: 'বিক্রয় ও মজুদ',
    items: [
      { key: 'pos', icon: ShoppingCart },
      { key: 'receipts', icon: ReceiptIcon },
      { key: 'products', icon: Package },
      { key: 'inventory', icon: Boxes },
      { key: 'purchases', icon: ShoppingBag },
      { key: 'purchase_orders', icon: ClipboardList },
    ],
  },
  {
    label: 'Parties & Payments',
    labelBn: 'গ্রাহক ও সরবরাহকারী',
    items: [
      { key: 'customers', icon: Users },
      { key: 'customer_payments', icon: CreditCard },
      { key: 'suppliers', icon: Truck },
      { key: 'supplier_payments', icon: Wallet },
    ],
  },
  {
    label: 'Double-Entry Accounting',
    labelBn: 'দ্বৈত দাখিলা হিসাব',
    items: [
      { key: 'income', icon: TrendingUp },
      { key: 'expenses', icon: TrendingDown },
      { key: 'accounts_cashbook', icon: Building2 },
      { key: 'chart_of_accounts', icon: BookOpen },
      { key: 'journal_entries', icon: FileText },
      { key: 'general_ledger', icon: FileCheck },
      { key: 'trial_balance', icon: Scale },
      { key: 'profit_loss', icon: BarChart3 },
      { key: 'balance_sheet', icon: FileBarChart2 },
      { key: 'cash_flow', icon: Activity },
    ],
  },
  {
    label: 'Operations & Admin',
    labelBn: 'পরিচালনা ও প্রশাসন',
    items: [
      { key: 'machinery_services', icon: Wrench },
      { key: 'reports', icon: FileBarChart2 },
      { key: 'users', icon: Shield },
      { key: 'audit_logs', icon: ClipboardList },
      { key: 'backup', icon: Archive },
      { key: 'settings', icon: Settings },
    ],
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    profile,
    settings,
    language,
    setLanguage,
    darkMode,
    toggleDarkMode,
    activeModule,
    setActiveModule,
    canViewModule,
    refreshAll,
    dataLoading,
    logout,
  } = useErp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!profile) return null;

  const handleNav = (key: ModuleKey) => {
    setActiveModule(key);
    setMobileMenuOpen(false);
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0B2545] text-slate-200">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
        <button
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
        >
          <img
            src={settings.logoUrl}
            alt="DMS Logo"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded bg-white p-0.5 object-contain shrink-0"
          />
          <span className="font-semibold text-white text-sm truncate">DMS ERP</span>
        </button>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-slate-300 hover:text-white cursor-pointer"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {NAV_GROUPS.map((group) => {
          const allowedItems = group.items.filter((it) => canViewModule(it.key));
          if (!allowedItems.length) return null;
          return (
            <div key={group.label}>
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400">
                {language === 'bn' ? group.labelBn : group.label}
              </div>
              <div className="space-y-0.5">
                {allowedItems.map((it) => {
                  const Icon = it.icon;
                  const active = activeModule === it.key;
                  return (
                    <button
                      key={it.key}
                      onClick={() => handleNav(it.key)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#0D9488] text-white'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{labelFor(it.key, language)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* User Footer */}
      <div className="p-3 border-t border-white/10 space-y-2">
        <div className="px-2 py-1">
          <div className="text-xs font-medium text-white truncate">{profile.displayName}</div>
          <div className="text-[11px] text-slate-400 truncate">
            {ROLE_LABELS[profile.role]?.[language] || profile.role}
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white bg-white/5 hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          {language === 'bn' ? 'লগ আউট' : 'Sign Out'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-64 max-w-[80vw] h-full shadow-xl">{SidebarContent}</div>
          <div
            className="flex-1 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400">DMS</span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-white truncate">
                {labelFor(activeModule, language)}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => refreshAll()}
              disabled={dataLoading}
              title="Refresh data from Firestore"
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              {language === 'en' ? 'বাংলা' : 'EN'}
            </button>
            <button
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Pending Viewer Notice */}
        {profile.role === 'viewer' && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 no-print">
            Your account currently has <strong>Viewer</strong> access. Please ask the Super Admin (<span className="font-mono">dmesbd1@gmail.com</span>) to assign your operational role in User Management.
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 no-print">
          {(
            [
              { key: 'dashboard', label: 'Home', icon: LayoutDashboard },
              { key: 'pos', label: 'POS', icon: ShoppingCart },
              { key: 'products', label: 'Stock', icon: Package },
              { key: 'receipts', label: 'Receipts', icon: ReceiptIcon },
              { key: 'reports', label: 'Reports', icon: FileBarChart2 },
            ] as const
          ).filter((item) => canViewModule(item.key)).map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.key;
            return (
              <button
                key={item.key}
                onClick={() => handleNav(item.key)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                  active ? 'text-[#0D9488]' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
