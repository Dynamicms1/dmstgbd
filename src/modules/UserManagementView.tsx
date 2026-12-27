import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { useErp } from '../context/ErpContext';
import {
  ApprovalActionType,
  ApprovalLimits,
  DataScope,
  RoleTemplate,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types/erp';
import {
  DATA_SCOPES,
  DEFAULT_DEPARTMENTS,
  DEFAULT_DESIGNATIONS,
  evaluatePermission,
  findRoleTemplateForUser,
  getRoleDisplayLabel,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  permKey,
  SCOPED_DATA_MODULES,
  SPECIAL_PERMISSIONS,
} from '../constants/permissions';
import {
  backfillLoginDirectory,
  changeEmployeeStatus,
  createEmployeeProfile,
  decideApprovalRequest,
  deleteEmployeeAccount,
  deleteUnusedRole,
  generateEmployeeId,
  grantTemporaryPermission,
  logoutAllUserSessions,
  removeExpiredOrSingleTempPermission,
  saveAccessConfig,
  saveRoleTemplate,
  saveUserPermissions,
  sendEmployeePasswordReset,
  submitApprovalRequest,
  updateEmployeeProfile,
} from '../services/userManagementService';
import { runPermissionTestSuite } from '../utils/permissionTests';
import { formatBDT, formatDateDDMMYYYY, formatDateTimeDDMMYYYY, toPaisa } from '../utils/formatters';

type TabKey = 'users' | 'roles' | 'matrix' | 'scope' | 'approvals' | 'activity' | 'tests';

const MODULE_GROUPS = [
  { key: 'overview', en: 'Overview', bn: 'সারসংক্ষেপ' },
  { key: 'sales_inventory', en: 'Sales & Inventory', bn: 'বিক্রয় ও মজুদ' },
  { key: 'parties', en: 'Parties & Payments', bn: 'গ্রাহক ও সরবরাহকারী' },
  { key: 'accounting', en: 'Double-Entry Accounting', bn: 'দ্বৈত দাখিলা হিসাব' },
  { key: 'admin', en: 'Operations & Administration', bn: 'পরিচালনা ও প্রশাসন' },
] as const;

export function UserManagementView() {
  const {
    profile,
    language,
    users,
    roles,
    accessConfig,
    approvalRequests,
    userSessions,
    auditLogs,
    refreshSection,
    notify,
  } = useErp();

  const isBn = language === 'bn';
  const isSuperAdmin = profile?.role === 'super_admin';
  const isAdmin = isSuperAdmin || profile?.role === 'admin';

  useEffect(() => {
    if (profile && isSuperAdmin && users.length > 0) {
      backfillLoginDirectory(profile, users);
    }
  }, [isSuperAdmin, profile?.uid, users.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const [tab, setTab] = useState<TabKey>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busy, setBusy] = useState(false);

  // User modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [viewingUser, setViewingUser] = useState<UserProfile | null>(null);
  const [deletingUser, setDeletingUser] = useState<UserProfile | null>(null);
  const [permTargetUser, setPermTargetUser] = useState<UserProfile | null>(null);
  const [activityFilterUser, setActivityFilterUser] = useState<string>('all');
  const [activityFilterModule, setActivityFilterModule] = useState<string>('all');
  const [activitySearch, setActivitySearch] = useState('');

  // Create / Edit User Form
  const allDesignations = useMemo(
    () => Array.from(new Set([...DEFAULT_DESIGNATIONS, ...(accessConfig.customDesignations || [])])),
    [accessConfig.customDesignations]
  );
  const [newDesigText, setNewDesigText] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [userForm, setUserForm] = useState({
    displayName: '',
    email: '',
    username: '',
    password: '',
    confirmPassword: '',
    phone: '',
    photoURL: '',
    designation: 'Cashier',
    department: 'Sales & POS',
    joiningDate: new Date().toISOString().slice(0, 10),
    address: '',
    emergencyContact: '',
    role: 'cashier' as UserRole,
    roleId: 'role-cashier',
    status: 'active' as UserStatus,
    dataScope: 'own' as DataScope,
    mustChangePassword: true,
    twoFactorEnabled: false,
  });

  // Role Management state
  const [selectedRoleId, setSelectedRoleId] = useState<string>(roles[1]?.id || roles[0]?.id || 'role-cashier');
  const [roleDraft, setRoleDraft] = useState<RoleTemplate | null>(null);
  const [showNewRoleModal, setShowNewRoleModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleNameBn, setNewRoleNameBn] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRoleScope, setNewRoleScope] = useState<DataScope>('own');

  // Permission Matrix state (for per-user override or role edit)
  const [matrixAllow, setMatrixAllow] = useState<Set<string>>(new Set());
  const [matrixDeny, setMatrixDeny] = useState<Set<string>>(new Set());
  const [matrixScope, setMatrixScope] = useState<DataScope>('own');
  const [matrixReason, setMatrixReason] = useState('');
  const [showSummaryConfirm, setShowSummaryConfirm] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    overview: true,
    sales_inventory: true,
    parties: true,
    accounting: true,
    admin: true,
  });

  // Temporary Permission form
  const [tempPermKey, setTempPermKey] = useState('reports.export');
  const [tempPermEffect, setTempPermEffect] = useState<'allow' | 'deny'>('allow');
  const [tempPermExpiry, setTempPermExpiry] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 16);
  });
  const [tempPermReason, setTempPermReason] = useState('');

  // Approval Config & Request form
  const [limitsForm, setLimitsForm] = useState<ApprovalLimits>(accessConfig.approvalLimits);
  const [showNewApproval, setShowNewApproval] = useState(false);
  const [aprForm, setAprForm] = useState({
    type: 'discount' as ApprovalActionType,
    recordRef: '',
    amount: '',
    reason: '',
  });
  const [decisionNote, setDecisionNote] = useState<Record<string, string>>({});

  // Test Runner
  const [testResults, setTestResults] = useState(() => runPermissionTestSuite(roles));

  // Derived KPI counts
  const stats = useMemo(() => {
    const effStatus = (u: UserProfile) => u.status || (u.active ? 'active' : 'inactive');
    const desigLower = (u: UserProfile) => (u.designation || '').toLowerCase();
    const activeSessions = userSessions.filter((s) => s.active);
    const loggedInSet = new Set(activeSessions.map((s) => s.userId));
    users.forEach((u) => {
      if (u.isOnline) loggedInSet.add(u.uid);
    });

    const directors = users.filter((u) => u.role === 'director' || desigLower(u).includes('director')).length;
    const managers = users.filter((u) => u.role === 'manager' || desigLower(u).includes('manager')).length;
    const cashiers = users.filter((u) => u.role === 'cashier' || desigLower(u).includes('cashier')).length;
    const accountants = users.filter((u) => u.role === 'accountant' || desigLower(u).includes('accountant')).length;
    const other = Math.max(0, users.length - (directors + managers + cashiers + accountants));

    return {
      total: users.length,
      active: users.filter((u) => effStatus(u) === 'active').length,
      inactive: users.filter((u) => effStatus(u) !== 'active').length,
      directors,
      managers,
      cashiers,
      accountants,
      other,
      online: loggedInSet.size,
    };
  }, [users, userSessions]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const effStatus = u.status || (u.active ? 'active' : 'inactive');
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && effStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.employeeId || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const filteredLogs = useMemo(() => {
    const q = activitySearch.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (activityFilterUser !== 'all' && l.userId !== activityFilterUser) return false;
      if (activityFilterModule !== 'all' && l.module !== activityFilterModule) return false;
      if (!q) return true;
      return (
        (l.summary || '').toLowerCase().includes(q) ||
        (l.action || '').toLowerCase().includes(q) ||
        (l.userName || '').toLowerCase().includes(q) ||
        (l.recordId || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, activityFilterUser, activityFilterModule, activitySearch]);

  const openCreateUser = () => {
    setEditingUser(null);
    setShowPassword(false);
    setUserForm({
      displayName: '',
      email: '',
      username: '',
      password: '',
      confirmPassword: '',
      phone: '',
      photoURL: '',
      designation: 'Cashier',
      department: 'Sales & POS',
      joiningDate: new Date().toISOString().slice(0, 10),
      address: '',
      emergencyContact: '',
      role: 'cashier',
      roleId: 'role-cashier',
      status: 'active',
      dataScope: 'own',
      mustChangePassword: true,
      twoFactorEnabled: false,
    });
    setShowCreateModal(true);
  };

  const openEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setShowPassword(false);
    setUserForm({
      displayName: u.displayName || '',
      email: u.email || '',
      username: u.username || '',
      password: '',
      confirmPassword: '',
      phone: u.phone || '',
      photoURL: u.photoURL || '',
      designation: u.designation || 'Cashier',
      department: u.department || 'Sales & POS',
      joiningDate: u.joiningDate || u.createdAt.slice(0, 10),
      address: u.address || '',
      emergencyContact: u.emergencyContact || '',
      role: u.role,
      roleId: u.roleId || `role-${u.role}`,
      status: u.status || (u.active ? 'active' : 'inactive'),
      dataScope: u.dataScope || findRoleTemplateForUser(u, roles)?.defaultDataScope || 'own',
      mustChangePassword: u.mustChangePassword ?? false,
      twoFactorEnabled: u.twoFactorEnabled ?? false,
    });
    setShowCreateModal(true);
  };

  const handleSaveUserForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!editingUser) {
      if (userForm.password.length < 6) {
        notify(
          isBn ? 'লগিন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' : 'Login password must be at least 6 characters.',
          'error'
        );
        return;
      }
      if (userForm.password !== userForm.confirmPassword) {
        notify(
          isBn ? 'পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মিলছে না।' : 'Password and Confirm Password do not match.',
          'error'
        );
        return;
      }
    }
    setBusy(true);
    try {
      if (editingUser) {
        await updateEmployeeProfile({
          actor: profile,
          target: editingUser,
          updates: {
            displayName: userForm.displayName,
            username: userForm.username,
            phone: userForm.phone,
            photoURL: userForm.photoURL,
            designation: userForm.designation,
            department: userForm.department,
            joiningDate: userForm.joiningDate,
            address: userForm.address,
            emergencyContact: userForm.emergencyContact,
            role: userForm.role,
            roleId: userForm.roleId,
            status: userForm.status,
            dataScope: userForm.dataScope,
            mustChangePassword: userForm.mustChangePassword,
            twoFactorEnabled: userForm.twoFactorEnabled,
          },
        });
        notify(isBn ? 'কর্মীর তথ্য আপডেট হয়েছে।' : 'Employee profile updated.', 'success');
      } else {
        const created = await createEmployeeProfile({
          actor: profile,
          existingUsers: users,
          displayName: userForm.displayName,
          email: userForm.email,
          password: userForm.password,
          username: userForm.username,
          phone: userForm.phone,
          photoURL: userForm.photoURL,
          designation: userForm.designation,
          department: userForm.department,
          joiningDate: userForm.joiningDate,
          address: userForm.address,
          emergencyContact: userForm.emergencyContact,
          role: userForm.role,
          roleId: userForm.roleId,
          status: userForm.status,
          dataScope: userForm.dataScope,
          mustChangePassword: userForm.mustChangePassword,
          twoFactorEnabled: userForm.twoFactorEnabled,
        });
        notify(
          isBn
            ? `নতুন কর্মী অ্যাকাউন্ট তৈরি হয়েছে (${created.employeeId} / @${created.username})। এখন ইউজার আইডি ও পাসওয়ার্ড দিয়ে সরাসরি লগিন করতে পারবেন।`
            : `Employee account created (${created.employeeId} / @${created.username}). They can now sign in directly with User ID/Username/Email and Password.`,
          'success'
        );
      }
      setShowCreateModal(false);
      await refreshSection('users');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save user.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!profile || !deletingUser) return;
    setBusy(true);
    try {
      await deleteEmployeeAccount(profile, deletingUser);
      notify(
        isBn
          ? `${deletingUser.displayName} এর অ্যাকাউন্ট সফলভাবে ডিলিট করা হয়েছে।`
          : `Deleted user account for ${deletingUser.displayName}.`,
        'success'
      );
      setDeletingUser(null);
      await refreshSection('users');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to delete user.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddCustomDesignation = async () => {
    if (!profile || !newDesigText.trim()) return;
    const next = Array.from(new Set([...(accessConfig.customDesignations || []), newDesigText.trim()]));
    try {
      await saveAccessConfig({
        actor: profile,
        customDesignations: next,
        approvalLimits: accessConfig.approvalLimits,
      });
      setUserForm((prev) => ({ ...prev, designation: newDesigText.trim() }));
      setNewDesigText('');
      notify('Custom designation added.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add designation.', 'error');
    }
  };

  const openManagePermissions = (u: UserProfile) => {
    setPermTargetUser(u);
    setMatrixAllow(new Set(u.permissionOverrides?.allow || []));
    setMatrixDeny(new Set(u.permissionOverrides?.deny || []));
    setMatrixScope(u.dataScope || findRoleTemplateForUser(u, roles)?.defaultDataScope || 'own');
    setMatrixReason('');
    setTab('matrix');
  };

  const handleStatusChange = async (target: UserProfile, status: UserStatus) => {
    if (!profile) return;
    setBusy(true);
    try {
      await changeEmployeeStatus({ actor: profile, target, status });
      await refreshSection('users');
      notify(`User status updated to ${status}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutAll = async (target: UserProfile) => {
    if (!profile) return;
    setBusy(true);
    try {
      await logoutAllUserSessions(profile, target);
      notify(`All sessions revoked for ${target.displayName}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to revoke sessions.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (target: UserProfile) => {
    if (!profile) return;
    try {
      await sendEmployeePasswordReset(profile, target);
      notify(`Password reset email sent to ${target.email}.`, 'success');
    } catch (err) {
      notify(
        err instanceof Error && err.message.includes('operation-not-allowed')
          ? 'Enable Email/Password in Firebase Console to send reset emails.'
          : err instanceof Error
          ? err.message
          : 'Password reset failed.',
        'error'
      );
    }
  };

  // Cycle user override: inherit -> allow -> deny -> inherit
  const cycleUserPerm = (key: string) => {
    if (!permTargetUser || permTargetUser.role === 'super_admin') return;
    const isAllowed = matrixAllow.has(key);
    const isDenied = matrixDeny.has(key);
    const nextAllow = new Set(matrixAllow);
    const nextDeny = new Set(matrixDeny);
    if (!isAllowed && !isDenied) {
      nextAllow.add(key);
    } else if (isAllowed) {
      nextAllow.delete(key);
      nextDeny.add(key);
    } else {
      nextDeny.delete(key);
    }
    setMatrixAllow(nextAllow);
    setMatrixDeny(nextDeny);
  };

  const activeRoleTemplate = useMemo(
    () => roleDraft || roles.find((r) => r.id === selectedRoleId) || roles[0],
    [roleDraft, roles, selectedRoleId]
  );

  const toggleRolePerm = (key: string) => {
    if (!activeRoleTemplate || activeRoleTemplate.isProtected || !isSuperAdmin) return;
    const set = new Set(activeRoleTemplate.permissions);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    setRoleDraft({ ...activeRoleTemplate, permissions: Array.from(set) });
  };

  const applyBulkRoleAction = (action: 'all' | 'none' | 'view' | 'create' | 'edit' | 'print') => {
    if (!activeRoleTemplate || activeRoleTemplate.isProtected || !isSuperAdmin) return;
    const set = new Set(action === 'none' ? [] : activeRoleTemplate.permissions);
    if (action === 'all') {
      PERMISSION_MODULES.forEach((m) => PERMISSION_ACTIONS.forEach((a) => set.add(permKey(m.key, a.key))));
      SPECIAL_PERMISSIONS.forEach((s) => set.add(s.key));
    } else if (action !== 'none') {
      PERMISSION_MODULES.forEach((m) => set.add(permKey(m.key, action)));
    }
    setRoleDraft({ ...activeRoleTemplate, permissions: Array.from(set) });
  };

  const handleSaveRole = async () => {
    if (!profile || !activeRoleTemplate) return;
    setBusy(true);
    try {
      await saveRoleTemplate(profile, activeRoleTemplate);
      setRoleDraft(null);
      await refreshSection('roles');
      notify(`Role "${activeRoleTemplate.name}" saved.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save role.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !newRoleName.trim()) return;
    const slug = newRoleName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30);
    const id = `role-custom-${slug}-${Date.now().toString(36)}`;
    const newTpl: RoleTemplate = {
      id,
      companyId: 'dms-main',
      name: newRoleName.trim(),
      nameBn: newRoleNameBn.trim() || newRoleName.trim(),
      description: newRoleDesc.trim(),
      baseRole: 'custom',
      permissions: ['dashboard.view'],
      defaultDataScope: newRoleScope,
      isSystem: false,
      isProtected: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: profile.uid,
    };
    setBusy(true);
    try {
      await saveRoleTemplate(profile, newTpl);
      setShowNewRoleModal(false);
      setNewRoleName('');
      setNewRoleNameBn('');
      setNewRoleDesc('');
      setSelectedRoleId(id);
      setRoleDraft(newTpl);
      await refreshSection('roles');
      notify('Custom role created.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create role.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicateRole = async (r: RoleTemplate) => {
    if (!profile) return;
    const id = `role-copy-${Date.now().toString(36)}`;
    const copy: RoleTemplate = {
      ...r,
      id,
      name: `${r.name} (Copy)`,
      baseRole: 'custom',
      isSystem: false,
      isProtected: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: profile.uid,
    };
    try {
      await saveRoleTemplate(profile, copy);
      setSelectedRoleId(id);
      setRoleDraft(copy);
      await refreshSection('roles');
      notify(`Duplicated "${r.name}".`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Duplicate failed.', 'error');
    }
  };

  const handleDeleteRole = async (r: RoleTemplate) => {
    if (!profile) return;
    try {
      await deleteUnusedRole(profile, r, users);
      await refreshSection('roles');
      setSelectedRoleId(roles[0]?.id || 'role-cashier');
      setRoleDraft(null);
      notify(`Role "${r.name}" deleted.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cannot delete role.', 'error');
    }
  };

  const handleConfirmSaveUserPerms = async () => {
    if (!profile || !permTargetUser) return;
    setBusy(true);
    try {
      await saveUserPermissions({
        actor: profile,
        target: permTargetUser,
        allow: Array.from(matrixAllow),
        deny: Array.from(matrixDeny),
        dataScope: matrixScope,
        reason: matrixReason || 'Updated via Permission Matrix',
      });
      setShowSummaryConfirm(false);
      await refreshSection('users');
      notify(`Permissions saved for ${permTargetUser.displayName}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save permissions.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGrantTemp = async () => {
    if (!profile || !permTargetUser) return;
    try {
      await grantTemporaryPermission({
        actor: profile,
        target: permTargetUser,
        permission: tempPermKey,
        effect: tempPermEffect,
        expiresAtIso: new Date(tempPermExpiry).toISOString(),
        reason: tempPermReason || 'Temporary operational grant',
      });
      setTempPermReason('');
      await refreshSection('users');
      notify('Temporary permission granted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to grant temporary permission.', 'error');
    }
  };

  const handleCleanupExpired = async (target: UserProfile, perm?: string) => {
    if (!profile) return;
    const count = await removeExpiredOrSingleTempPermission({
      actor: profile,
      target,
      permissionToRemove: perm,
    });
    if (count > 0) {
      await refreshSection('users');
      notify(perm ? 'Temporary permission revoked.' : `Cleaned ${count} expired grant(s).`, 'success');
    } else {
      notify('No expired grants found.', 'info');
    }
  };

  const handleSaveApprovalLimits = async () => {
    if (!profile) return;
    setBusy(true);
    try {
      await saveAccessConfig({
        actor: profile,
        customDesignations: accessConfig.customDesignations || [],
        approvalLimits: limitsForm,
      });
      notify('Financial approval limits saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save limits.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    try {
      await submitApprovalRequest({
        actor: profile,
        type: aprForm.type,
        recordRef: aprForm.recordRef || `REQ-${Date.now().toString().slice(-4)}`,
        amountPaisa: toPaisa(aprForm.amount),
        reason: aprForm.reason,
      });
      setShowNewApproval(false);
      setAprForm({ type: 'discount', recordRef: '', amount: '', reason: '' });
      notify('Approval request submitted.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Submission failed.', 'error');
    }
  };

  const handleDecideApproval = async (reqId: string, decision: 'reviewed' | 'approved' | 'rejected') => {
    if (!profile) return;
    const reqObj = approvalRequests.find((r) => r.id === reqId);
    if (!reqObj) return;
    try {
      await decideApprovalRequest({
        actor: profile,
        request: reqObj,
        decision,
        decisionReason: decisionNote[reqId] || `${decision} by ${profile.displayName}`,
      });
      notify(`Request marked as ${decision}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Decision blocked.', 'error');
    }
  };

  const tabs: { key: TabKey; en: string; bn: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'users', en: 'Users Dashboard', bn: 'ইউজার ড্যাশবোর্ড', icon: Users },
    { key: 'roles', en: 'Role Templates', bn: 'রোল টেমপ্লেট', icon: Shield },
    { key: 'matrix', en: 'Permission Matrix', bn: 'পারমিশন ম্যাট্রিক্স', icon: KeyRound },
    { key: 'scope', en: 'Data Scope', bn: 'ডেটা স্কোপ', icon: Database },
    { key: 'approvals', en: 'Approval Workflow', bn: 'অনুমোদন ওয়ার্কফ্লো', icon: CheckCircle2 },
    { key: 'activity', en: 'Activity & Sessions', bn: 'কার্যক্রম ও সেশন', icon: Activity },
    { key: 'tests', en: 'Permission Tests', bn: 'পারমিশন টেস্ট', icon: ShieldCheck },
  ];

  const statusBadge = (status: UserStatus) => {
    if (status === 'active') return 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300 border-teal-200 dark:border-teal-800';
    if (status === 'suspended') return 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    return 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 border-red-200 dark:border-red-800';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#0D9488]" />
            {isBn ? 'ব্যবহারকারী, রোল ও পারমিশন নিয়ন্ত্রণ' : 'User Management, Roles & Granular Permissions'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isBn
              ? 'ফায়ারবেস সিকিউরিটি রুলস ও অডিট লগ দ্বারা সুরক্ষিত এন্টারপ্রাইজ অ্যাক্সেস কন্ট্রোল।'
              : 'Enterprise RBAC enforced by Firestore security rules, live session checks, and immutable audit logs.'}
          </p>
        </div>
        {isSuperAdmin && (
          <button
            onClick={openCreateUser}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0D9488] hover:bg-[#0F766E] text-white rounded-lg cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            {isBn ? 'নতুন কর্মী যোগ করুন' : 'Create New User'}
          </button>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl text-xs overflow-x-auto">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg font-medium whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-white dark:bg-slate-900 text-[#0B2545] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {isBn ? t.bn : t.en}
            </button>
          );
        })}
      </div>

      {/* ─── TAB 1: USERS DASHBOARD ─────────────────────────────────── */}
      {tab === 'users' && (
        <div className="space-y-4">
          {/* 9 Summary KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2.5">
            {[
              { label: isBn ? 'মোট ইউজার' : 'Total Users', value: stats.total, color: 'text-[#0B2545] dark:text-white' },
              { label: isBn ? 'সক্রিয়' : 'Active', value: stats.active, color: 'text-[#0D9488]' },
              { label: isBn ? 'নিষ্ক্রিয়/সাসপেন্ড' : 'Inactive', value: stats.inactive, color: 'text-red-600' },
              { label: isBn ? 'পরিচালক' : 'Directors', value: stats.directors, color: 'text-indigo-600 dark:text-indigo-400' },
              { label: isBn ? 'ম্যানেজার' : 'Managers', value: stats.managers, color: 'text-blue-600 dark:text-blue-400' },
              { label: isBn ? 'ক্যাশিয়ার' : 'Cashiers', value: stats.cashiers, color: 'text-amber-600 dark:text-amber-400' },
              { label: isBn ? 'হিসাবরক্ষক' : 'Accountants', value: stats.accountants, color: 'text-emerald-600 dark:text-emerald-400' },
              { label: isBn ? 'অন্যান্য কর্মী' : 'Others', value: stats.other, color: 'text-slate-700 dark:text-slate-300' },
              { label: isBn ? 'অনলাইনে আছেন' : 'Logged-in', value: stats.online, color: 'text-[#0D9488]' },
            ].map((k) => (
              <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                <div className="text-[11px] text-slate-500 truncate">{k.label}</div>
                <div className={`text-lg font-bold tabular-nums mt-0.5 ${k.color}`}>{k.value}</div>
              </div>
            ))}
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isBn ? 'নাম, এমপ্লয়ি আইডি, মোবাইল বা ইমেইল খুঁজুন...' : 'Search by name, employee ID, phone, email...'}
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">{isBn ? 'সকল রোল' : 'All Roles'}</option>
              {roles.map((r) => (
                <option key={r.id} value={r.baseRole}>{isBn ? r.nameBn || r.name : r.name}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all">{isBn ? 'সকল স্ট্যাটাস' : 'All Status'}</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="text-left py-3 px-3">Emp ID</th>
                    <th className="text-left py-3 px-3">Employee</th>
                    <th className="text-left py-3 px-3">Designation</th>
                    <th className="text-left py-3 px-3">Role</th>
                    <th className="text-left py-3 px-3">Mobile</th>
                    <th className="text-left py-3 px-3">Username / Email</th>
                    <th className="text-left py-3 px-3">Status</th>
                    <th className="text-left py-3 px-3">Last Login</th>
                    <th className="text-left py-3 px-3">Created</th>
                    <th className="text-right py-3 px-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const st = (u.status || (u.active ? 'active' : 'inactive')) as UserStatus;
                    const isSelf = u.uid === profile?.uid;
                    const isTargetSuper = u.role === 'super_admin';
                    return (
                      <tr key={u.uid} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">{u.employeeId || '-'}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            {u.photoURL ? (
                              <img src={u.photoURL} alt={u.displayName} referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover border border-slate-200" />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-[#0B2545] text-white flex items-center justify-center text-[11px] font-bold">
                                {(u.displayName || 'U').slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="font-medium text-slate-900 dark:text-white flex items-center gap-1">
                                {u.displayName}
                                {u.isOnline && <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" title="Online" />}
                              </div>
                              <div className="text-[10px] text-slate-400">{u.department || '-'}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{u.designation || '-'}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-medium text-[#0B2545] dark:text-teal-300">
                            {getRoleDisplayLabel(u.role, language)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-600 dark:text-slate-400">{u.phone || '-'}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          <div>{u.username ? `@${u.username}` : '-'}</div>
                          <div className="text-slate-400">{u.email}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-medium capitalize ${statusBadge(st)}`}>
                            {st}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-[11px] text-slate-500">{u.lastLoginAt ? formatDateTimeDDMMYYYY(u.lastLoginAt) : '-'}</td>
                        <td className="py-2.5 px-3 tabular-nums text-[11px] text-slate-500">{formatDateDDMMYYYY(u.createdAt)}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => setViewingUser(u)} title="View Profile" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><Eye className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" /></button>
                            {(isSuperAdmin || (isAdmin && !isTargetSuper)) && (
                              <button onClick={() => openEditUser(u)} title="Edit User" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><Edit3 className="w-3.5 h-3.5 text-blue-600" /></button>
                            )}
                            {isSuperAdmin && !isTargetSuper && (
                              <button onClick={() => openManagePermissions(u)} title="Manage Permissions" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><KeyRound className="w-3.5 h-3.5 text-[#0D9488]" /></button>
                            )}
                            {isAdmin && (
                              <button onClick={() => handleResetPassword(u)} title="Reset Password" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><Lock className="w-3.5 h-3.5 text-indigo-600" /></button>
                            )}
                            <button onClick={() => { setActivityFilterUser(u.uid); setTab('activity'); }} title="View Activity" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><Activity className="w-3.5 h-3.5 text-slate-500" /></button>
                            {isAdmin && !isSelf && !isTargetSuper && (
                              <>
                                {st !== 'active' ? (
                                  <button onClick={() => handleStatusChange(u, 'active')} title="Activate" className="p-1.5 rounded hover:bg-teal-50 dark:hover:bg-teal-950 cursor-pointer"><UserCheck className="w-3.5 h-3.5 text-teal-600" /></button>
                                ) : (
                                  <>
                                    <button onClick={() => handleStatusChange(u, 'inactive')} title="Deactivate" className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950 cursor-pointer"><UserX className="w-3.5 h-3.5 text-red-600" /></button>
                                    <button onClick={() => handleStatusChange(u, 'suspended')} title="Suspend" className="p-1.5 rounded hover:bg-amber-50 dark:hover:bg-amber-950 cursor-pointer"><ShieldAlert className="w-3.5 h-3.5 text-amber-600" /></button>
                                  </>
                                )}
                                <button onClick={() => handleLogoutAll(u)} title="Logout All Sessions" className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><LogOut className="w-3.5 h-3.5 text-rose-600" /></button>
                              </>
                            )}
                            {isSuperAdmin && !isSelf && !isTargetSuper && (
                              <button onClick={() => setDeletingUser(u)} title={isBn ? 'ইউজার ডিলিট করুন (সুপার এডমিন)' : 'Delete User (Super Admin Only)'} className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950 cursor-pointer"><Trash2 className="w-3.5 h-3.5 text-red-600" /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="lg:hidden space-y-3">
            {filteredUsers.map((u) => {
              const st = (u.status || (u.active ? 'active' : 'inactive')) as UserStatus;
              return (
                <div key={u.uid} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[#0B2545] text-white flex items-center justify-center font-bold shrink-0">
                        {(u.displayName || 'U').slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{u.displayName}</div>
                        <div className="text-[11px] text-slate-500 truncate">{u.designation || '-'} · {getRoleDisplayLabel(u.role, language)}</div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">{u.employeeId || ''} {u.email}</div>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-medium capitalize shrink-0 ${statusBadge(st)}`}>{st}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button onClick={() => setViewingUser(u)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">Profile</button>
                    {(isSuperAdmin || (isAdmin && u.role !== 'super_admin')) && (
                      <button onClick={() => openEditUser(u)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">Edit</button>
                    )}
                    {isSuperAdmin && u.role !== 'super_admin' && (
                      <button onClick={() => openManagePermissions(u)} className="px-2.5 py-1.5 rounded-lg bg-[#0D9488] text-white cursor-pointer">Permissions</button>
                    )}
                    {isAdmin && u.uid !== profile?.uid && u.role !== 'super_admin' && (
                      <button onClick={() => handleLogoutAll(u)} className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 cursor-pointer">Logout All</button>
                    )}
                    {isSuperAdmin && u.uid !== profile?.uid && u.role !== 'super_admin' && (
                      <button onClick={() => setDeletingUser(u)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 cursor-pointer">
                        <Trash2 className="w-3 h-3" /> {isBn ? 'ডিলিট' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ─── TAB 2: ROLE MANAGEMENT ─────────────────────────────────── */}
      {tab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{isBn ? 'রোল টেমপ্লেটসমূহ' : 'Role Templates'}</h3>
              {isSuperAdmin && (
                <button onClick={() => setShowNewRoleModal(true)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#0D9488] text-white rounded-lg cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> New Role
                </button>
              )}
            </div>
            {roles.map((r) => {
              const memberCount = users.filter((u) => u.roleId === r.id || (!u.roleId && u.role === r.baseRole)).length;
              const selected = activeRoleTemplate?.id === r.id;
              return (
                <div
                  key={r.id}
                  onClick={() => { setSelectedRoleId(r.id); setRoleDraft(null); }}
                  className={`p-3 rounded-xl border cursor-pointer transition-colors text-xs ${
                    selected
                      ? 'bg-[#0B2545] text-white border-[#0B2545]'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#0D9488]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold flex items-center gap-1.5">
                      {r.isProtected && <Lock className="w-3 h-3 text-teal-300" />}
                      {isBn ? r.nameBn || r.name : r.name}
                    </span>
                    <span className={`text-[10px] tabular-nums ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                      {memberCount} user(s) · {r.permissions.length} perms
                    </span>
                  </div>
                  <p className={`text-[11px] mt-1 ${selected ? 'text-slate-300' : 'text-slate-500'}`}>{r.description}</p>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 text-xs">
            {activeRoleTemplate && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h4 className="text-sm font-bold flex items-center gap-2">
                      {activeRoleTemplate.name}
                      {activeRoleTemplate.isProtected && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-teal-100 text-teal-800 font-medium">Protected System Policy</span>
                      )}
                    </h4>
                    <p className="text-slate-500 mt-0.5">
                      Default Scope: <strong>{activeRoleTemplate.defaultDataScope}</strong> · Assigned Members:{' '}
                      <strong>
                        {users.filter((u) => u.roleId === activeRoleTemplate.id || (!u.roleId && u.role === activeRoleTemplate.baseRole)).length}
                      </strong>
                    </p>
                  </div>
                  {isSuperAdmin && (
                    <div className="flex flex-wrap gap-1.5">
                      <button onClick={() => handleDuplicateRole(activeRoleTemplate)} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer">
                        <Copy className="w-3.5 h-3.5" /> Duplicate
                      </button>
                      {!activeRoleTemplate.isSystem && !activeRoleTemplate.isProtected && (
                        <button onClick={() => handleDeleteRole(activeRoleTemplate)} className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 text-red-600 rounded-lg cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      )}
                      {!activeRoleTemplate.isProtected && (
                        <button onClick={handleSaveRole} disabled={busy} className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0D9488] text-white rounded-lg cursor-pointer disabled:opacity-60">
                          <Save className="w-3.5 h-3.5" /> Save Role
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Role Members */}
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 mb-1.5">Role Members</div>
                  <div className="flex flex-wrap gap-1.5">
                    {users
                      .filter((u) => u.roleId === activeRoleTemplate.id || (!u.roleId && u.role === activeRoleTemplate.baseRole))
                      .map((m) => (
                        <span key={m.uid} className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-[11px]">
                          {m.displayName} ({m.designation || m.role})
                        </span>
                      ))}
                    {users.filter((u) => u.roleId === activeRoleTemplate.id || (!u.roleId && u.role === activeRoleTemplate.baseRole)).length === 0 && (
                      <span className="text-slate-400">No users currently assigned.</span>
                    )}
                  </div>
                </div>

                {!activeRoleTemplate.isProtected && isSuperAdmin && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2">
                    <button onClick={() => applyBulkRoleAction('all')} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer">Select All</button>
                    <button onClick={() => applyBulkRoleAction('none')} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer">Deselect All</button>
                    <button onClick={() => applyBulkRoleAction('view')} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer">All View</button>
                    <button onClick={() => applyBulkRoleAction('create')} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer">All Create</button>
                    <button onClick={() => applyBulkRoleAction('edit')} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer">All Edit</button>
                    <button onClick={() => applyBulkRoleAction('print')} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer">All Print</button>
                    <select
                      value={activeRoleTemplate.defaultDataScope}
                      onChange={(e) => setRoleDraft({ ...activeRoleTemplate, defaultDataScope: e.target.value as DataScope })}
                      className="ml-auto px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {DATA_SCOPES.map((ds) => (
                        <option key={ds.key} value={ds.key}>Scope: {ds.en}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Special Permissions */}
                <div className="pt-2">
                  <div className="text-[11px] font-semibold text-slate-500 mb-2">Special &amp; Confidential Permissions</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                    {SPECIAL_PERMISSIONS.map((sp) => {
                      const checked = activeRoleTemplate.isProtected || activeRoleTemplate.permissions.includes(sp.key);
                      return (
                        <label key={sp.key} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={activeRoleTemplate.isProtected || !isSuperAdmin}
                            onChange={() => toggleRolePerm(sp.key)}
                          />
                          <span>{isBn ? sp.bn : sp.en}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Role 32-Module Matrix */}
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                      <tr>
                        <th className="text-left py-2 px-3 sticky left-0 bg-slate-50 dark:bg-slate-950">Module (32)</th>
                        {PERMISSION_ACTIONS.map((a) => (
                          <th key={a.key} className="py-2 px-1.5 text-center whitespace-nowrap">{isBn ? a.bn : a.en}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {PERMISSION_MODULES.map((m) => (
                        <tr key={m.key} className="border-t border-slate-100 dark:border-slate-800">
                          <td className="py-1.5 px-3 font-medium sticky left-0 bg-white dark:bg-slate-900 whitespace-nowrap">{isBn ? m.bn : m.en}</td>
                          {PERMISSION_ACTIONS.map((a) => {
                            const key = permKey(m.key, a.key);
                            const checked = activeRoleTemplate.isProtected || activeRoleTemplate.permissions.includes(key);
                            return (
                              <td key={a.key} className="py-1.5 px-1.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={activeRoleTemplate.isProtected || !isSuperAdmin}
                                  onChange={() => toggleRolePerm(key)}
                                  className="cursor-pointer"
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 3: GRANULAR PERMISSION MATRIX (PER-USER OVERRIDES) ─── */}
      {tab === 'matrix' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Select Employee for Custom Overrides</label>
              <select
                value={permTargetUser?.uid || ''}
                onChange={(e) => {
                  const found = users.find((u) => u.uid === e.target.value) || null;
                  if (found) openManagePermissions(found);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 min-w-[240px]"
              >
                <option value="">-- Choose Employee --</option>
                {users.filter((u) => u.role !== 'super_admin').map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.designation || u.role})
                  </option>
                ))}
              </select>
            </div>
            {permTargetUser && (
              <>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Data Scope</label>
                  <select
                    value={matrixScope}
                    onChange={(e) => setMatrixScope(e.target.value as DataScope)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {DATA_SCOPES.map((ds) => (
                      <option key={ds.key} value={ds.key}>{isBn ? ds.bn : ds.en}</option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] text-slate-500 mb-1">Change Reason</label>
                  <input
                    value={matrixReason}
                    onChange={(e) => setMatrixReason(e.target.value)}
                    placeholder="e.g., Allow purchase view only"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="flex items-end gap-2 ml-auto">
                  <button
                    onClick={() => { setMatrixAllow(new Set()); setMatrixDeny(new Set()); }}
                    className="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset to Role
                  </button>
                  <button
                    disabled={!isSuperAdmin}
                    onClick={() => setShowSummaryConfirm(true)}
                    className="inline-flex items-center gap-1 px-4 py-2 bg-[#0D9488] text-white font-medium rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Permissions
                  </button>
                </div>
              </>
            )}
          </div>

          {!permTargetUser ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-slate-400">
              Select an employee above (or click the Key icon in the Users table) to configure Inherit / Allow / Deny overrides and temporary permissions.
              <div className="mt-2 text-[11px]">Priority: 1. Protected Super Admin → 2. Explicit Deny → 3. Active Temporary Allow → 4. Explicit Allow → 5. Role Default → 6. Default Deny</div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Legend */}
              <div className="flex flex-wrap items-center gap-4 px-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>Click any cell to cycle:</span>
                <span className="inline-flex items-center gap-1"><span className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 inline-flex items-center justify-center">—</span> Inherit Role</span>
                <span className="inline-flex items-center gap-1"><span className="w-4 h-4 rounded bg-teal-600 text-white inline-flex items-center justify-center"><Check className="w-3 h-3" /></span> Explicit Allow</span>
                <span className="inline-flex items-center gap-1"><span className="w-4 h-4 rounded bg-red-600 text-white inline-flex items-center justify-center"><X className="w-3 h-3" /></span> Explicit Deny</span>
                <span className="ml-auto font-medium">Role: {getRoleDisplayLabel(permTargetUser.role, language)}</span>
              </div>

              {/* Special Permissions Overrides */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                <h4 className="font-semibold mb-2.5">Special &amp; Financial Permissions</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {SPECIAL_PERMISSIONS.map((sp) => {
                    const isA = matrixAllow.has(sp.key);
                    const isD = matrixDeny.has(sp.key);
                    const roleHas = evaluatePermission({ ...permTargetUser, permissionOverrides: { allow: [], deny: [] } }, sp.key, roles);
                    return (
                      <button
                        key={sp.key}
                        type="button"
                        onClick={() => cycleUserPerm(sp.key)}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-left cursor-pointer ${
                          isA
                            ? 'bg-teal-50 dark:bg-teal-950/40 border-teal-500'
                            : isD
                            ? 'bg-red-50 dark:bg-red-950/40 border-red-500'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div>
                          <div className="font-medium">{isBn ? sp.bn : sp.en}</div>
                          <div className="text-[10px] text-slate-400">Role default: {roleHas ? 'Allow' : 'Deny'}</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${isA ? 'bg-teal-600 text-white' : isD ? 'bg-red-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}>
                          {isA ? 'ALLOW' : isD ? 'DENY' : 'INHERIT'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Collapsible 32-Module Groups */}
              {MODULE_GROUPS.map((grp) => {
                const open = expandedGroups[grp.key];
                const grpMods = PERMISSION_MODULES.filter((m) => m.group === grp.key);
                return (
                  <div key={grp.key} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedGroups((prev) => ({ ...prev, [grp.key]: !open }))}
                      className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-950 font-semibold cursor-pointer"
                    >
                      <span>{isBn ? grp.bn : grp.en} ({grpMods.length})</span>
                      {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                    {open && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px]">
                          <thead className="text-slate-500 border-b border-slate-100 dark:border-slate-800">
                            <tr>
                              <th className="text-left py-2 px-3 sticky left-0 bg-white dark:bg-slate-900">Module</th>
                              {PERMISSION_ACTIONS.map((a) => (
                                <th key={a.key} className="py-2 px-1.5 text-center whitespace-nowrap">{isBn ? a.bn : a.en}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {grpMods.map((m) => (
                              <tr key={m.key} className="border-t border-slate-100 dark:border-slate-800">
                                <td className="py-2 px-3 font-medium sticky left-0 bg-white dark:bg-slate-900 whitespace-nowrap">{isBn ? m.bn : m.en}</td>
                                {PERMISSION_ACTIONS.map((a) => {
                                  const key = permKey(m.key, a.key);
                                  const isA = matrixAllow.has(key);
                                  const isD = matrixDeny.has(key);
                                  const roleHas = findRoleTemplateForUser(permTargetUser, roles)?.permissions.includes(key);
                                  return (
                                    <td key={a.key} className="py-1.5 px-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() => cycleUserPerm(key)}
                                        className={`w-6 h-6 rounded inline-flex items-center justify-center font-bold cursor-pointer border ${
                                          isA
                                            ? 'bg-teal-600 text-white border-teal-700'
                                            : isD
                                            ? 'bg-red-600 text-white border-red-700'
                                            : roleHas
                                            ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                                        }`}
                                        title={isA ? 'Explicit Allow' : isD ? 'Explicit Deny' : roleHas ? 'Inherited: Allow' : 'Inherited: Deny'}
                                      >
                                        {isA ? '✓' : isD ? '✕' : roleHas ? '•' : ''}
                                      </button>
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Temporary Permissions Panel */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold flex items-center gap-1.5"><Clock className="w-4 h-4 text-[#0D9488]" /> Temporary Permissions (Auto-Expiring)</h4>
                  {isSuperAdmin && (
                    <button onClick={() => handleCleanupExpired(permTargetUser)} className="text-[11px] text-[#0D9488] hover:underline cursor-pointer">
                      Clean Expired Now
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  <select value={tempPermKey} onChange={(e) => setTempPermKey(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    {SPECIAL_PERMISSIONS.map((s) => <option key={s.key} value={s.key}>{s.en}</option>)}
                    {PERMISSION_MODULES.map((m) => (
                      <option key={`${m.key}.export`} value={`${m.key}.export`}>{m.en} — Export</option>
                    ))}
                    {PERMISSION_MODULES.map((m) => (
                      <option key={`${m.key}.view`} value={`${m.key}.view`}>{m.en} — View</option>
                    ))}
                  </select>
                  <select value={tempPermEffect} onChange={(e) => setTempPermEffect(e.target.value as 'allow' | 'deny')} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="allow">Allow</option>
                    <option value="deny">Deny</option>
                  </select>
                  <input type="datetime-local" value={tempPermExpiry} onChange={(e) => setTempPermExpiry(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  <input placeholder="Reason" value={tempPermReason} onChange={(e) => setTempPermReason(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                  <button disabled={!isSuperAdmin} onClick={handleGrantTemp} className="px-3 py-2 bg-[#0B2545] text-white rounded-lg cursor-pointer disabled:opacity-50">Grant Temp</button>
                </div>
                {(permTargetUser.temporaryPermissions || []).length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    {(permTargetUser.temporaryPermissions || []).map((tp, idx) => {
                      const expired = Date.parse(tp.expiresAt) <= Date.now();
                      return (
                        <div key={idx} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px]">
                          <div>
                            <span className={`font-bold mr-2 ${tp.effect === 'allow' ? 'text-teal-600' : 'text-red-600'}`}>{tp.effect.toUpperCase()}</span>
                            <span className="font-mono">{tp.permission}</span>
                            <span className="ml-2 text-slate-500">expires {formatDateTimeDDMMYYYY(tp.expiresAt)}</span>
                            {expired && <span className="ml-2 text-red-600 font-semibold">(EXPIRED)</span>}
                          </div>
                          {isSuperAdmin && (
                            <button onClick={() => handleCleanupExpired(permTargetUser, tp.permission)} className="text-red-600 hover:underline cursor-pointer">Revoke</button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Permission Change History */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <h4 className="font-semibold">Permission Change History</h4>
                {(permTargetUser.permissionHistory || []).slice(0, 8).map((h, i) => (
                  <div key={i} className="border-t border-slate-100 dark:border-slate-800 pt-2 text-[11px] flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-medium">{h.summary}</span>
                      {h.reason && <span className="text-slate-500"> — {h.reason}</span>}
                    </div>
                    <span className="text-slate-400 tabular-nums">{h.changedByName} · {formatDateTimeDDMMYYYY(h.changedAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 4: DATA ACCESS SCOPE ───────────────────────────────── */}
      {tab === 'scope' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            {DATA_SCOPES.map((ds) => (
              <div key={ds.key} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
                <div className="font-bold text-[#0B2545] dark:text-teal-300">{isBn ? ds.bn : ds.en}</div>
                <p className="text-[11px] text-slate-500">{ds.desc}</p>
              </div>
            ))}
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <h4 className="font-semibold mb-2">Protected Modules Subject to Data Scope</h4>
            <div className="flex flex-wrap gap-2">
              {SCOPED_DATA_MODULES.map((m) => (
                <span key={m.en} className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-medium">{isBn ? m.bn : m.en}</span>
              ))}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="text-left py-2.5 px-4">Employee</th>
                  <th className="text-left py-2.5 px-4">Department</th>
                  <th className="text-left py-2.5 px-4">Role</th>
                  <th className="text-left py-2.5 px-4">Effective Data Scope</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const scopeVal = u.dataScope || findRoleTemplateForUser(u, roles)?.defaultDataScope || 'own';
                  return (
                    <tr key={u.uid} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-2.5 px-4 font-medium">{u.displayName}</td>
                      <td className="py-2.5 px-4 text-slate-500">{u.department || '-'}</td>
                      <td className="py-2.5 px-4">{getRoleDisplayLabel(u.role, language)}</td>
                      <td className="py-2.5 px-4">
                        <select
                          disabled={!isSuperAdmin || u.role === 'super_admin'}
                          value={scopeVal}
                          onChange={async (e) => {
                            if (!profile) return;
                            try {
                              await updateEmployeeProfile({
                                actor: profile,
                                target: u,
                                updates: { dataScope: e.target.value as DataScope },
                                reason: 'Data scope updated',
                              });
                              await refreshSection('users');
                              notify('Data scope updated.', 'success');
                            } catch (err) {
                              notify(err instanceof Error ? err.message : 'Update failed.', 'error');
                            }
                          }}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          {DATA_SCOPES.map((ds) => (
                            <option key={ds.key} value={ds.key}>{isBn ? ds.bn : ds.en}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── TAB 5: FINANCIAL APPROVAL WORKFLOW ─────────────────────── */}
      {tab === 'approvals' && (
        <div className="space-y-4 text-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Configurable Financial Approval Limits</h3>
              {isSuperAdmin && (
                <button onClick={handleSaveApprovalLimits} disabled={busy} className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0D9488] text-white rounded-lg cursor-pointer">
                  <Save className="w-3.5 h-3.5" /> Save Limits
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { key: 'maxDiscountWithoutApprovalPaisa', label: 'Max Discount w/o Approval (৳)' },
                { key: 'maxExpenseWithoutApprovalPaisa', label: 'Max Expense w/o Approval (৳)' },
                { key: 'maxRefundWithoutApprovalPaisa', label: 'Max Cash Refund w/o Approval (৳)' },
                { key: 'purchaseApprovalLimitPaisa', label: 'Purchase Approval Limit (৳)' },
                { key: 'customerCreditLimitApprovalPaisa', label: 'Customer Credit Limit (৳)' },
              ].map((fld) => (
                <div key={fld.key}>
                  <label className="block text-[11px] text-slate-500 mb-1">{fld.label}</label>
                  <input
                    type="number"
                    disabled={!isSuperAdmin}
                    value={(limitsForm[fld.key as keyof ApprovalLimits] as number) / 100}
                    onChange={(e) => setLimitsForm({ ...limitsForm, [fld.key]: toPaisa(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                  />
                </div>
              ))}
              <label className="flex items-center gap-2 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin}
                  checked={limitsForm.invoiceCancellationRequiresApproval}
                  onChange={(e) => setLimitsForm({ ...limitsForm, invoiceCancellationRequiresApproval: e.target.checked })}
                />
                <span>Invoice Cancellation Requires Approval</span>
              </label>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Approval Request Queue (Cashier → Manager → Director → Owner)</h3>
              <button onClick={() => setShowNewApproval(true)} className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0B2545] text-white rounded-lg cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Submit Request
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="text-left py-2.5 px-4">Ref / Type</th>
                    <th className="text-left py-2.5 px-4">Requested By</th>
                    <th className="text-right py-2.5 px-4">Amount</th>
                    <th className="text-left py-2.5 px-4">Reason</th>
                    <th className="text-left py-2.5 px-4">Status</th>
                    <th className="text-right py-2.5 px-4">Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {approvalRequests.map((req) => {
                    const isSelf = req.requestedBy === profile?.uid;
                    const canDecide = (isSuperAdmin || ['admin', 'director', 'manager'].includes(profile?.role || '')) && (req.status === 'pending' || req.status === 'reviewed');
                    return (
                      <tr key={req.id} className="border-t border-slate-100 dark:border-slate-800">
                        <td className="py-2.5 px-4">
                          <div className="font-mono font-semibold">{req.recordRef}</div>
                          <div className="text-[10px] text-slate-500 uppercase">{req.type.replace('_', ' ')}</div>
                        </td>
                        <td className="py-2.5 px-4">{req.requestedByName}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-medium">{formatBDT(req.amountPaisa)}</td>
                        <td className="py-2.5 px-4 max-w-[220px]">{req.reason}</td>
                        <td className="py-2.5 px-4">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            req.status === 'approved' ? 'bg-teal-100 text-teal-800' :
                            req.status === 'rejected' ? 'bg-red-100 text-red-800' :
                            req.status === 'reviewed' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'
                          }`}>{req.status}</span>
                          {req.isOverride && <div className="text-[10px] text-indigo-600 mt-0.5">Override</div>}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {canDecide ? (
                            <div className="flex flex-col items-end gap-1">
                              <input
                                placeholder="Decision reason..."
                                value={decisionNote[req.id] || ''}
                                onChange={(e) => setDecisionNote((prev) => ({ ...prev, [req.id]: e.target.value }))}
                                className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-40"
                              />
                              <div className="flex gap-1">
                                {profile?.role === 'manager' && req.status === 'pending' && !isSelf && (
                                  <button onClick={() => handleDecideApproval(req.id, 'reviewed')} className="px-2 py-1 bg-blue-600 text-white rounded text-[10px] cursor-pointer">Review</button>
                                )}
                                {(!isSelf || isSuperAdmin) && (
                                  <>
                                    <button onClick={() => handleDecideApproval(req.id, 'approved')} className="px-2 py-1 bg-teal-600 text-white rounded text-[10px] cursor-pointer">{isSelf ? 'Override Approve' : 'Approve'}</button>
                                    <button onClick={() => handleDecideApproval(req.id, 'rejected')} className="px-2 py-1 bg-red-600 text-white rounded text-[10px] cursor-pointer">Reject</button>
                                  </>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">{req.decidedByName || (isSelf ? 'Self-approval blocked' : '-')}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {approvalRequests.length === 0 && (
                    <tr><td colSpan={6} className="py-8 text-center text-slate-400">No approval requests yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 6: ACTIVITY LOG & ACTIVE SESSIONS ──────────────────── */}
      {tab === 'activity' && (
        <div className="space-y-4 text-xs">
          {/* Active Sessions */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Active Login Sessions ({userSessions.filter((s) => s.active).length})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="text-left py-2 px-4">Employee</th>
                    <th className="text-left py-2 px-4">Email</th>
                    <th className="text-left py-2 px-4">Started</th>
                    <th className="text-left py-2 px-4">Status</th>
                    <th className="text-right py-2 px-4">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {userSessions.slice(0, 15).map((s) => (
                    <tr key={s.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-2 px-4 font-medium">{s.userName}</td>
                      <td className="py-2 px-4 font-mono text-[11px] text-slate-500">{s.userEmail}</td>
                      <td className="py-2 px-4 tabular-nums text-slate-500">{formatDateTimeDDMMYYYY(s.startedAt)}</td>
                      <td className="py-2 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${s.active ? 'bg-teal-100 text-teal-800' : 'bg-slate-100 text-slate-500'}`}>
                          {s.active ? 'Active' : 'Ended'}
                        </span>
                      </td>
                      <td className="py-2 px-4 text-right">
                        {isAdmin && s.active && s.userId !== profile?.uid && (
                          <button
                            onClick={() => {
                              const target = users.find((u) => u.uid === s.userId);
                              if (target) handleLogoutAll(target);
                            }}
                            className="text-red-600 hover:underline cursor-pointer"
                          >
                            Logout All
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {userSessions.length === 0 && (
                    <tr><td colSpan={5} className="py-6 text-center text-slate-400">No session records yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Activity Log */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold mr-auto">Immutable Employee Activity Log</h3>
              <input value={activitySearch} onChange={(e) => setActivitySearch(e.target.value)} placeholder="Filter logs..." className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <select value={activityFilterUser} onChange={(e) => setActivityFilterUser(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="all">All Users</option>
                {users.map((u) => <option key={u.uid} value={u.uid}>{u.displayName}</option>)}
              </select>
              <select value={activityFilterModule} onChange={(e) => setActivityFilterModule(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="all">All Modules</option>
                <option value="auth">Auth</option>
                <option value="users">Users</option>
                <option value="roles">Roles</option>
                <option value="approvals">Approvals</option>
                <option value="sales">Sales</option>
                <option value="purchases">Purchases</option>
                <option value="reports">Reports</option>
                <option value="backup">Backup</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="text-left py-2.5 px-3">Timestamp</th>
                    <th className="text-left py-2.5 px-3">Employee</th>
                    <th className="text-left py-2.5 px-3">Module / Action</th>
                    <th className="text-left py-2.5 px-3">Record ID</th>
                    <th className="text-left py-2.5 px-3">Summary &amp; Changes</th>
                    <th className="text-left py-2.5 px-3">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.slice(0, 100).map((l) => (
                    <tr key={l.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="py-2 px-3 tabular-nums text-slate-500 whitespace-nowrap">{formatDateTimeDDMMYYYY(l.createdAt)}</td>
                      <td className="py-2 px-3 font-medium whitespace-nowrap">{l.userName}</td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="capitalize text-slate-500">{l.module}</span>
                        <div className="font-mono text-[#0B2545] dark:text-teal-300">{l.action}</div>
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-400">{l.recordId}</td>
                      <td className="py-2 px-3">
                        <div>{l.summary}</div>
                        {(l.previousValue || l.newValue) && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {l.previousValue ? `Prev: ${l.previousValue}` : ''} {l.newValue ? `→ New: ${l.newValue}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-500">{l.reason || '-'}</td>
                    </tr>
                  ))}
                  {filteredLogs.length === 0 && (
                    <tr><td colSpan={6} className="py-8 text-center text-slate-400">No matching activity records.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 7: AUTOMATED PERMISSION TESTS ──────────────────────── */}
      {tab === 'tests' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">Automated RBAC Permission Test Suite</h3>
              <p className="text-[11px] text-slate-500">
                {testResults.filter((r) => r.passed).length} / {testResults.length} security assertions passed
              </p>
            </div>
            <button
              onClick={() => setTestResults(runPermissionTestSuite(roles))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0D9488] text-white rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Run Tests Again
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {testResults.map((tr) => (
              <div key={tr.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {tr.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                  )}
                  <div>
                    <div className="font-medium">{tr.id}: {isBn ? tr.nameBn : tr.name}</div>
                    <div className="text-[11px] text-slate-500">Expected: {tr.expected} · Actual: {tr.actual}</div>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${tr.passed ? 'bg-teal-100 text-teal-800' : 'bg-red-100 text-red-800'}`}>
                  {tr.passed ? 'PASS' : 'FAIL'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─── CREATE / EDIT EMPLOYEE MODAL ───────────────────────────── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveUserForm} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">{editingUser ? `Edit Employee (${editingUser.employeeId || editingUser.displayName})` : 'Create New Employee'}</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {!editingUser && (
              <div className="p-2.5 rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-[11px] text-teal-800 dark:text-teal-200">
                {isBn
                  ? <>অটো-জেনারেটেড এমপ্লয়ি আইডি: <strong>{generateEmployeeId(users)}</strong>। এখানে পাসওয়ার্ড দিয়ে তৈরি করলে কর্মী সরাসরি ইউজার আইডি/ইউজারনেম/ইমেইল ও পাসওয়ার্ড দিয়ে লগিন করতে পারবেন। নিরাপত্তার জন্য পাসওয়ার্ড Firestore-এ সংরক্ষণ করা হয় না।</>
                  : <>Employee ID will be auto-generated as <strong>{generateEmployeeId(users)}</strong>. This creates a real Firebase Auth login so the employee can immediately sign in using their User ID, Username, or Email and Password. Passwords are never stored in Firestore.</>}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Full Name *</label>
                <input required value={userForm.displayName} onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">Email Address *</label>
                <input required type="email" disabled={!!editingUser} value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60" />
              </div>
              <div>
                <label className="block font-medium mb-1">Username / User ID</label>
                <input value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} placeholder="e.g. rahim" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">Mobile Number</label>
                <input value={userForm.phone} onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
              </div>
              {!editingUser && (
                <>
                  <div>
                    <label className="block font-medium mb-1">{isBn ? 'লগিন পাসওয়ার্ড *' : 'Login Password *'}</label>
                    <div className="relative">
                      <input
                        required
                        minLength={6}
                        type={showPassword ? 'text' : 'password'}
                        value={userForm.password}
                        onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                        placeholder={isBn ? 'কমপক্ষে ৬ অক্ষর' : 'Minimum 6 characters'}
                        autoComplete="new-password"
                        className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-2 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                        title={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">{isBn ? 'কনফার্ম পাসওয়ার্ড *' : 'Confirm Password *'}</label>
                    <input
                      required
                      minLength={6}
                      type={showPassword ? 'text' : 'password'}
                      value={userForm.confirmPassword}
                      onChange={(e) => setUserForm({ ...userForm, confirmPassword: e.target.value })}
                      placeholder={isBn ? 'পাসওয়ার্ড পুনরায় লিখুন' : 'Re-enter password'}
                      autoComplete="new-password"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block font-medium mb-1">Designation (Separate from Role)</label>
                <select value={userForm.designation} onChange={(e) => setUserForm({ ...userForm, designation: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {allDesignations.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                {isSuperAdmin && (
                  <div className="flex gap-1 mt-1">
                    <input value={newDesigText} onChange={(e) => setNewDesigText(e.target.value)} placeholder="Add custom designation..." className="flex-1 px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                    <button type="button" onClick={handleAddCustomDesignation} className="px-2 py-1 text-[11px] bg-slate-200 dark:bg-slate-700 rounded cursor-pointer">Add</button>
                  </div>
                )}
              </div>
              <div>
                <label className="block font-medium mb-1">Department</label>
                <select value={userForm.department} onChange={(e) => setUserForm({ ...userForm, department: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {DEFAULT_DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Security Role Template</label>
                <select
                  disabled={editingUser?.role === 'super_admin'}
                  value={userForm.roleId}
                  onChange={(e) => {
                    const tpl = roles.find((r) => r.id === e.target.value);
                    if (tpl) setUserForm({ ...userForm, roleId: tpl.id, role: tpl.baseRole, dataScope: tpl.defaultDataScope });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {roles.filter((r) => r.baseRole !== 'super_admin' || editingUser?.role === 'super_admin').map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Account Status</label>
                <select disabled={editingUser?.uid === profile?.uid} value={userForm.status} onChange={(e) => setUserForm({ ...userForm, status: e.target.value as UserStatus })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Data Scope</label>
                <select value={userForm.dataScope} onChange={(e) => setUserForm({ ...userForm, dataScope: e.target.value as DataScope })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  {DATA_SCOPES.map((ds) => <option key={ds.key} value={ds.key}>{ds.en}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Joining Date</label>
                <input type="date" value={userForm.joiningDate} onChange={(e) => setUserForm({ ...userForm, joiningDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">Address</label>
                <input value={userForm.address} onChange={(e) => setUserForm({ ...userForm, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-medium mb-1">Emergency Contact</label>
                <input value={userForm.emergencyContact} onChange={(e) => setUserForm({ ...userForm, emergencyContact: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={userForm.mustChangePassword} onChange={(e) => setUserForm({ ...userForm, mustChangePassword: e.target.checked })} />
                  <span>Force Password Change on First Login</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={userForm.twoFactorEnabled} onChange={(e) => setUserForm({ ...userForm, twoFactorEnabled: e.target.checked })} />
                  <span>Optional 2FA Policy Flag</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#0D9488] text-white font-medium cursor-pointer disabled:opacity-60">
                {busy ? 'Saving...' : editingUser ? 'Save Changes' : 'Create Employee'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ─── VIEW PROFILE MODAL ─────────────────────────────────────── */}
      {viewingUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">{viewingUser.displayName}</h3>
              <button onClick={() => setViewingUser(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div><span className="text-slate-500">Employee ID:</span><div className="font-mono font-semibold">{viewingUser.employeeId || '-'}</div></div>
              <div><span className="text-slate-500">Status:</span><div className="capitalize font-semibold">{viewingUser.status || (viewingUser.active ? 'active' : 'inactive')}</div></div>
              <div><span className="text-slate-500">Designation:</span><div>{viewingUser.designation || '-'}</div></div>
              <div><span className="text-slate-500">Security Role:</span><div className="font-semibold text-[#0D9488]">{getRoleDisplayLabel(viewingUser.role, language)}</div></div>
              <div><span className="text-slate-500">Department:</span><div>{viewingUser.department || '-'}</div></div>
              <div><span className="text-slate-500">Data Scope:</span><div>{viewingUser.dataScope || 'role_default'}</div></div>
              <div><span className="text-slate-500">Email:</span><div className="font-mono text-[11px]">{viewingUser.email}</div></div>
              <div><span className="text-slate-500">Mobile:</span><div>{viewingUser.phone || '-'}</div></div>
              <div><span className="text-slate-500">Emergency Contact:</span><div>{viewingUser.emergencyContact || '-'}</div></div>
              <div><span className="text-slate-500">Joining Date:</span><div>{viewingUser.joiningDate || '-'}</div></div>
              <div className="col-span-2"><span className="text-slate-500">Address:</span><div>{viewingUser.address || '-'}</div></div>
            </div>
          </div>
        </div>
      )}

      {/* ─── DELETE USER CONFIRMATION MODAL (SUPER ADMIN ONLY) ─────── */}
      {deletingUser && isSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl w-full max-w-md p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-red-600 flex items-center gap-2">
                <Trash2 className="w-4 h-4" />
                {isBn ? 'ইউজার অ্যাকাউন্ট ডিলিট করুন' : 'Delete User Account'}
              </h3>
              <button onClick={() => setDeletingUser(null)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2 text-slate-700 dark:text-slate-300">
              <p>
                {isBn
                  ? <>আপনি কি নিশ্চিতভাবে <strong>{deletingUser.displayName}</strong> ({deletingUser.employeeId || deletingUser.email}) এর অ্যাকাউন্ট ডিলিট করতে চান?</>
                  : <>Are you sure you want to delete the account for <strong>{deletingUser.displayName}</strong> ({deletingUser.employeeId || deletingUser.email})?</>}
              </p>
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-[11px] text-red-700 dark:text-red-300">
                {isBn
                  ? 'এটি ইউজারের প্রোফাইল, ইউজারনেম লগিন ম্যাপিং এবং ERP অ্যাক্সেস সাথে সাথে বাতিল করে দেবে। প্রয়োজনে Firebase Console → Authentication থেকেও Auth লগিন রেকর্ড মুছে ফেলতে পারেন।'
                  : 'This immediately removes the user profile, login directory mapping, and all ERP access. You may also remove the email login entry in Firebase Console → Authentication if desired.'}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeletingUser(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDeleteUser}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium cursor-pointer disabled:opacity-60"
              >
                {busy ? (isBn ? 'ডিলিট হচ্ছে...' : 'Deleting...') : (isBn ? 'হ্যাঁ, ডিলিট করুন' : 'Delete Account')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── PERMISSION SUMMARY CONFIRM MODAL ───────────────────────── */}
      {showSummaryConfirm && permTargetUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Confirm Permission Summary</h3>
            <p className="text-slate-600 dark:text-slate-400">
              Saving overrides for <strong>{permTargetUser.displayName}</strong>:
            </p>
            <div className="space-y-1 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div>Explicit Allow: <strong className="text-teal-600">{matrixAllow.size}</strong></div>
              <div>Explicit Deny: <strong className="text-red-600">{matrixDeny.size}</strong></div>
              <div>Data Scope: <strong>{matrixScope}</strong></div>
              <div>Reason: <strong>{matrixReason || 'Updated via Permission Matrix'}</strong></div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowSummaryConfirm(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
              <button onClick={handleConfirmSaveUserPerms} disabled={busy} className="px-4 py-2 rounded-lg bg-[#0D9488] text-white font-medium cursor-pointer">Confirm &amp; Save</button>
            </div>
          </div>
        </div>
      )}

      {/* ─── NEW ROLE MODAL ─────────────────────────────────────────── */}
      {showNewRoleModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateRole} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Create Custom Role Template</h3>
            <input required placeholder="Role Name (English)" value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input placeholder="Role Name (Bengali)" value={newRoleNameBn} onChange={(e) => setNewRoleNameBn(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bengali" />
            <input placeholder="Description" value={newRoleDesc} onChange={(e) => setNewRoleDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <select value={newRoleScope} onChange={(e) => setNewRoleScope(e.target.value as DataScope)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {DATA_SCOPES.map((ds) => <option key={ds.key} value={ds.key}>Default Scope: {ds.en}</option>)}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewRoleModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#0D9488] text-white font-medium cursor-pointer">Create Role</button>
            </div>
          </form>
        </div>
      )}

      {/* ─── NEW APPROVAL REQUEST MODAL ─────────────────────────────── */}
      {showNewApproval && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitApproval} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Submit Financial Approval Request</h3>
            <select value={aprForm.type} onChange={(e) => setAprForm({ ...aprForm, type: e.target.value as ApprovalActionType })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="discount">Discount Over Limit</option>
              <option value="expense">Expense Over Limit</option>
              <option value="refund">Cash Refund</option>
              <option value="invoice_cancellation">Invoice Cancellation</option>
              <option value="purchase">Purchase Approval</option>
              <option value="credit_limit">Customer Credit Limit</option>
            </select>
            <input required placeholder="Reference / Invoice No" value={aprForm.recordRef} onChange={(e) => setAprForm({ ...aprForm, recordRef: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required type="number" step="0.01" placeholder="Amount (BDT)" value={aprForm.amount} onChange={(e) => setAprForm({ ...aprForm, amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums" />
            <textarea required rows={3} placeholder="Business justification..." value={aprForm.reason} onChange={(e) => setAprForm({ ...aprForm, reason: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewApproval(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#0B2545] text-white font-medium cursor-pointer">Submit</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
