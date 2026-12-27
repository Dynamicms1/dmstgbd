import {
  canUserAccessErpModule,
  evaluatePermission,
  getDefaultRoleTemplates,
  getEffectiveDataScope,
} from '../constants/permissions';
import { RoleTemplate, UserProfile } from '../types/erp';

export interface PermissionTestResult {
  id: string;
  name: string;
  nameBn: string;
  passed: boolean;
  expected: string;
  actual: string;
}

const ts = new Date().toISOString();

function makeUser(overrides: Partial<UserProfile>): UserProfile {
  return {
    uid: 'test-user',
    companyId: 'dms-main',
    email: 'test@dms.local',
    displayName: 'Test Employee',
    role: 'cashier',
    active: true,
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}

export function runPermissionTestSuite(customRoles?: RoleTemplate[]): PermissionTestResult[] {
  const roles = customRoles && customRoles.length > 0 ? customRoles : getDefaultRoleTemplates();
  const nowMs = Date.now();

  const cashier = makeUser({ uid: 'u-cashier', role: 'cashier', roleId: 'role-cashier' });
  const cashierWithDeny = makeUser({
    uid: 'u-cashier-deny',
    role: 'cashier',
    roleId: 'role-cashier',
    permissionOverrides: { allow: ['purchases.view'], deny: ['profit_loss.view', 'pos.export'] },
  });
  const cashierTempExpired = makeUser({
    uid: 'u-cashier-exp',
    role: 'cashier',
    roleId: 'role-cashier',
    temporaryPermissions: [
      {
        permission: 'reports.export',
        effect: 'allow',
        expiresAt: new Date(nowMs - 60_000).toISOString(),
        grantedBy: 'admin',
        grantedAt: new Date(nowMs - 3600_000).toISOString(),
      },
    ],
  });
  const cashierTempActive = makeUser({
    uid: 'u-cashier-active-temp',
    role: 'cashier',
    roleId: 'role-cashier',
    temporaryPermissions: [
      {
        permission: 'reports.export',
        effect: 'allow',
        expiresAt: new Date(nowMs + 3600_000).toISOString(),
        grantedBy: 'admin',
        grantedAt: ts,
      },
    ],
  });
  const manager = makeUser({ uid: 'u-manager', role: 'manager', roleId: 'role-manager' });
  const director = makeUser({ uid: 'u-director', role: 'director', roleId: 'role-director' });
  const accountant = makeUser({ uid: 'u-accountant', role: 'accountant', roleId: 'role-accountant' });
  const inactiveUser = makeUser({ uid: 'u-inactive', role: 'manager', active: false, status: 'inactive' });
  const suspendedUser = makeUser({ uid: 'u-suspended', role: 'director', active: false, status: 'suspended' });
  const superAdmin = makeUser({ uid: 'u-super', role: 'super_admin', roleId: 'role-super_admin' });

  const results: PermissionTestResult[] = [];

  const check = (
    id: string,
    name: string,
    nameBn: string,
    expectedBool: boolean,
    actualBool: boolean,
    detailExpected: string,
    detailActual: string
  ) => {
    results.push({
      id,
      name,
      nameBn,
      passed: expectedBool === actualBool,
      expected: detailExpected,
      actual: detailActual,
    });
  };

  // 1. Cashier cannot access Profit & Loss without permission
  const t1 = canUserAccessErpModule(cashier, 'profit_loss', roles, nowMs);
  check('T1', 'Cashier blocked from Profit & Loss', 'ক্যাশিয়ার লাভ-ক্ষতি দেখতে পারবে না', false, t1, 'DENIED', t1 ? 'ALLOWED' : 'DENIED');

  // 2. Cashier cannot edit purchase records without permission
  const t2 = evaluatePermission(cashier, 'purchases.edit', roles, nowMs);
  check('T2', 'Cashier blocked from editing Purchases', 'ক্যাশিয়ার ক্রয় এডিট করতে পারবে না', false, t2, 'DENIED', t2 ? 'ALLOWED' : 'DENIED');

  // 3. Manager cannot modify Super Admin / manage roles
  const t3 = evaluatePermission(manager, 'manage_roles', roles, nowMs) || evaluatePermission(manager, 'users.edit', roles, nowMs);
  check('T3', 'Manager cannot modify roles or Super Admin', 'ম্যানেজার সুপার অ্যাডমিন বা রোল পরিবর্তন করতে পারবে না', false, t3, 'DENIED', t3 ? 'ALLOWED' : 'DENIED');

  // 4. Director can view authorized financial reports but cannot restore backups by default
  const t4a = evaluatePermission(director, 'view_financial_reports', roles, nowMs);
  const t4b = evaluatePermission(director, 'restore_backup', roles, nowMs);
  check('T4', 'Director sees authorized reports, blocked from backup restore', 'পরিচালক অনুমোদিত রিপোর্ট দেখবে, ব্যাকআপ রিস্টোর ব্লক থাকবে', true, t4a && !t4b, 'Reports=YES, Restore=NO', `Reports=${t4a ? 'YES' : 'NO'}, Restore=${t4b ? 'YES' : 'NO'}`);

  // 5. Accountant cannot manage users unless permitted
  const t5 = evaluatePermission(accountant, 'manage_users', roles, nowMs);
  check('T5', 'Accountant blocked from User Management', 'হিসাবরক্ষক ইউজার ম্যানেজমেন্টে ঢুকতে পারবে না', false, t5, 'DENIED', t5 ? 'ALLOWED' : 'DENIED');

  // 6. Inactive & Suspended employees cannot log in / access dashboard
  const t6 = canUserAccessErpModule(inactiveUser, 'dashboard', roles, nowMs) || canUserAccessErpModule(suspendedUser, 'dashboard', roles, nowMs);
  check('T6', 'Inactive/Suspended employees blocked everywhere', 'নিষ্ক্রিয়/সাসপেন্ড কর্মীর অ্যাক্সেস সম্পূর্ণ বন্ধ', false, t6, 'DENIED', t6 ? 'ALLOWED' : 'DENIED');

  // 7. Denied permissions remain denied even via direct route lookup
  const t7 = canUserAccessErpModule(cashierWithDeny, 'profit_loss', roles, nowMs);
  check('T7', 'Explicit per-user Deny blocks direct module access', 'Deny পারমিশন সরাসরি URL এ গেলেও ব্লক থাকবে', false, t7, 'DENIED', t7 ? 'ALLOWED' : 'DENIED');

  // 8. Export is blocked without Export permission
  const t8 = evaluatePermission(cashier, 'reports.export', roles, nowMs);
  check('T8', 'Export blocked without Export permission', 'Export পারমিশন ছাড়া এক্সপোর্ট ব্লক', false, t8, 'DENIED', t8 ? 'ALLOWED' : 'DENIED');

  // 9. Per-user Allow grants targeted view without edit (Cashier view purchase only)
  const t9a = evaluatePermission(cashierWithDeny, 'purchases.view', roles, nowMs);
  const t9b = evaluatePermission(cashierWithDeny, 'purchases.edit', roles, nowMs);
  check('T9', 'Cashier custom override: view purchases YES, edit NO', 'কাস্টম ওভাররাইড: ক্রয় দেখা যাবে, এডিট বন্ধ', true, t9a && !t9b, 'View=YES, Edit=NO', `View=${t9a ? 'YES' : 'NO'}, Edit=${t9b ? 'YES' : 'NO'}`);

  // 10. Temporary permissions expire automatically
  const t10a = evaluatePermission(cashierTempExpired, 'reports.export', roles, nowMs);
  const t10b = evaluatePermission(cashierTempActive, 'reports.export', roles, nowMs);
  check('T10', 'Temporary permission active before expiry, auto-revoked after', 'অস্থায়ী পারমিশন মেয়াদ শেষ হলে স্বয়ংক্রিয় বাতিল', true, !t10a && t10b, 'Expired=NO, Active=YES', `Expired=${t10a ? 'YES' : 'NO'}, Active=${t10b ? 'YES' : 'NO'}`);

  // 11. Protected Super Admin policy always allows & Cashier scope stays "own"
  const t11a = evaluatePermission(superAdmin, 'settings.edit', roles, nowMs);
  const t11b = getEffectiveDataScope(cashier, roles) === 'own';
  check('T11', 'Super Admin protected policy & Cashier own-scope enforced', 'সুপার অ্যাডমিন সুরক্ষিত ও ক্যাশিয়ার Own Scope', true, t11a && t11b, 'SuperAdmin=YES, Scope=own', `SuperAdmin=${t11a ? 'YES' : 'NO'}, Scope=${getEffectiveDataScope(cashier, roles)}`);

  return results;
}
