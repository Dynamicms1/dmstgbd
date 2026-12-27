import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, COMPANY_ID, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AccessConfig,
  ApprovalActionType,
  ApprovalLimits,
  ApprovalRequest,
  DataScope,
  PermissionHistoryEntry,
  RoleTemplate,
  TemporaryPermissionGrant,
  UserProfile,
  UserRole,
  UserStatus,
} from '../types/erp';
import {
  DEFAULT_APPROVAL_LIMITS,
  DEFAULT_DESIGNATIONS,
  getDefaultRoleTemplates,
} from '../constants/permissions';

const safeStr = (val: string | undefined, max: number) => (val || '').trim().slice(0, max);

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function recordSecurityActivity(params: {
  actor: UserProfile;
  action: string;
  module: string;
  recordId: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  reason?: string;
}): Promise<void> {
  if (!auth.currentUser) return;
  try {
    const id = newId('aud');
    const payload: Record<string, unknown> = {
      companyId: COMPANY_ID,
      userId: auth.currentUser.uid,
      userName: safeStr(params.actor.displayName || params.actor.email, 120),
      action: safeStr(params.action, 80),
      module: safeStr(params.module, 60),
      recordId: safeStr(params.recordId, 128),
      summary: safeStr(params.summary, 500),
      createdAt: new Date().toISOString(),
    };
    if (params.previousValue !== undefined) payload.previousValue = safeStr(params.previousValue, 500);
    if (params.newValue !== undefined) payload.newValue = safeStr(params.newValue, 500);
    if (params.reason !== undefined && params.reason.trim()) payload.reason = safeStr(params.reason, 400);
    await setDoc(doc(db, 'auditLogs', id), payload);
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export async function initializeAccessSystem(user: UserProfile): Promise<void> {
  if (!auth.currentUser || user.role !== 'super_admin') return;
  try {
    const defaults = getDefaultRoleTemplates();
    const existingSnap = await getDocs(
      query(collection(db, 'roles'), where('companyId', '==', COMPANY_ID))
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    let writes = 0;

    for (const tpl of defaults) {
      if (!existingIds.has(tpl.id)) {
        batch.set(doc(db, 'roles', tpl.id), tpl);
        writes++;
      }
    }

    const cfgRef = doc(db, 'accessConfig', COMPANY_ID);
    const cfgSnap = await getDoc(cfgRef);
    if (!cfgSnap.exists()) {
      const cfg: AccessConfig = {
        companyId: COMPANY_ID,
        customDesignations: [],
        approvalLimits: DEFAULT_APPROVAL_LIMITS,
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid,
      };
      batch.set(cfgRef, cfg);
      writes++;
    }

    if (writes > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('Access system bootstrap skipped:', err);
  }
}

export function generateEmployeeId(existingUsers: UserProfile[]): string {
  const year = new Date().getFullYear();
  let maxSeq = 0;
  for (const u of existingUsers) {
    const match = (u.employeeId || '').match(/(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxSeq) maxSeq = num;
    }
  }
  return `EMP-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function normalizeLoginKey(raw?: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

/**
 * Resolves a login identifier (email, username, or Employee ID) to a Firebase Auth email.
 */
export async function resolveLoginEmail(identifier: string): Promise<string> {
  const trimmed = identifier.trim().toLowerCase();
  if (!trimmed) {
    throw new Error('Please enter your Email, User ID, or Username.');
  }
  if (trimmed.includes('@')) {
    return trimmed;
  }
  const key = normalizeLoginKey(trimmed);
  if (!key) {
    throw new Error('Invalid User ID or Username format.');
  }
  const snap = await getDoc(doc(db, 'loginDirectory', key));
  if (!snap.exists()) {
    throw new Error('No account found for this User ID / Username.');
  }
  const data = snap.data();
  if (data.active === false) {
    throw new Error('This account is inactive or suspended. Contact Super Admin.');
  }
  const email = String(data.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('Invalid login mapping for this User ID.');
  }
  return email;
}

/**
 * Ensures every existing employee profile has valid loginDirectory mappings
 * for both username and Employee ID so login works from any phone or computer.
 */
export async function backfillLoginDirectory(
  actor: UserProfile,
  existingUsers: UserProfile[]
): Promise<void> {
  if (actor.role !== 'super_admin' || existingUsers.length === 0) return;
  try {
    const now = new Date().toISOString();
    const batch = writeBatch(db);
    let writes = 0;

    for (const u of existingUsers) {
      const emailNorm = safeStr((u.email || '').trim().toLowerCase(), 200);
      if (!emailNorm || !emailNorm.includes('@') || !u.uid) continue;
      const isActive = u.active && (!u.status || u.status === 'active');
      const keys = Array.from(
        new Set([normalizeLoginKey(u.username), normalizeLoginKey(u.employeeId)].filter(Boolean))
      );
      for (const key of keys) {
        const ref = doc(db, 'loginDirectory', key);
        const snap = await getDoc(ref);
        if (!snap.exists() || snap.data().email !== emailNorm || snap.data().active !== isActive || snap.data().uid !== u.uid) {
          batch.set(ref, {
            companyId: COMPANY_ID,
            uid: u.uid,
            email: emailNorm,
            active: isActive,
            updatedAt: now,
          });
          writes++;
        }
      }
    }

    if (writes > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('Login directory sync skipped:', err);
  }
}

/**
 * Creates a real Firebase Auth account using a secondary app instance so the
 * currently signed-in Super Admin is NEVER logged out, then saves the employee
 * profile and loginDirectory mappings in Firestore.
 * SECURITY: Never stores any plain-text or temporary password in Firestore.
 */
export async function createEmployeeProfile(params: {
  actor: UserProfile;
  existingUsers: UserProfile[];
  displayName: string;
  email: string;
  password: string;
  username?: string;
  phone?: string;
  photoURL?: string;
  designation: string;
  department: string;
  joiningDate?: string;
  address?: string;
  emergencyContact?: string;
  role: UserRole;
  roleId?: string;
  status: UserStatus;
  dataScope: DataScope;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
}): Promise<UserProfile> {
  const actor = params.actor;
  if (params.role === 'super_admin' && actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can create a Super Admin account.');
  }
  if (actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can create employee accounts directly.');
  }

  const emailNorm = params.email.trim().toLowerCase();
  if (!emailNorm || !emailNorm.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (params.existingUsers.some((u) => u.email.toLowerCase() === emailNorm)) {
    throw new Error('An employee profile with this email already exists.');
  }

  const rawPassword = params.password || '';
  if (rawPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const usernameRaw = (params.username || emailNorm.split('@')[0]).trim();
  const usernameKey = normalizeLoginKey(usernameRaw);
  if (
    usernameKey &&
    params.existingUsers.some((u) => normalizeLoginKey(u.username) === usernameKey)
  ) {
    throw new Error('This Username is already taken by another employee.');
  }

  const employeeId = generateEmployeeId(params.existingUsers);
  const employeeIdKey = normalizeLoginKey(employeeId);

  // Create real Firebase Auth user on an isolated secondary app instance
  const secondaryName = `dms-user-creator-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getAuth(secondaryApp);

  let uid: string;
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, emailNorm, rawPassword);
    uid = cred.user.uid;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed') || msg.includes('configuration-not-found')) {
      throw new Error(
        'Email/Password sign-in is not enabled yet. Please enable Email/Password under Firebase Console → Authentication → Sign-in method, then try again.'
      );
    }
    if (code === 'auth/email-already-in-use') {
      throw new Error('This email address already has a Firebase login account.');
    }
    if (code === 'auth/weak-password') {
      throw new Error('Password is too weak. Please use at least 6 characters.');
    }
    if (code === 'auth/invalid-email') {
      throw new Error('Please enter a valid email address.');
    }
    throw new Error(msg || 'Failed to create login account.');
  } finally {
    try {
      await signOut(secondaryAuth);
    } catch {
      // Ignore cleanup sign-out errors
    }
    try {
      await deleteApp(secondaryApp);
    } catch {
      // Ignore secondary app disposal errors
    }
  }

  const now = new Date().toISOString();
  const profile: UserProfile = {
    uid,
    companyId: COMPANY_ID,
    employeeId,
    email: safeStr(emailNorm, 200),
    username: safeStr(usernameRaw, 80),
    displayName: safeStr(params.displayName, 120),
    phone: safeStr(params.phone, 40),
    photoURL: safeStr(params.photoURL, 1000),
    designation: safeStr(params.designation, 80),
    department: safeStr(params.department, 80),
    joiningDate: safeStr(params.joiningDate || now.slice(0, 10), 20),
    address: safeStr(params.address, 300),
    emergencyContact: safeStr(params.emergencyContact, 120),
    role: params.role,
    roleId: safeStr(params.roleId || `role-${params.role}`, 128),
    active: params.status === 'active',
    status: params.status,
    dataScope: params.dataScope,
    permissionOverrides: { allow: [], deny: [] },
    temporaryPermissions: [],
    permissionHistory: [
      {
        changedAt: now,
        changedBy: actor.uid,
        changedByName: safeStr(actor.displayName, 120),
        summary: `Account created with role ${params.role} (${params.designation})`,
      },
    ],
    mustChangePassword: params.mustChangePassword ?? true,
    twoFactorEnabled: params.twoFactorEnabled ?? false,
    sessionVersion: 1,
    failedLoginCount: 0,
    isOnline: false,
    createdAt: now,
    updatedAt: now,
    createdBy: actor.uid,
    updatedBy: actor.uid,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), profile);

    const dirPayload = {
      companyId: COMPANY_ID,
      uid,
      email: safeStr(emailNorm, 200),
      active: params.status === 'active',
      updatedAt: now,
    };
    if (usernameKey) {
      batch.set(doc(db, 'loginDirectory', usernameKey), dirPayload);
    }
    if (employeeIdKey && employeeIdKey !== usernameKey) {
      batch.set(doc(db, 'loginDirectory', employeeIdKey), dirPayload);
    }

    await batch.commit();

    await recordSecurityActivity({
      actor,
      action: 'user_create',
      module: 'users',
      recordId: uid,
      summary: `Created employee ${employeeId} (${profile.displayName}) as ${params.designation} / ${params.role}`,
      newValue: `${params.email} · ${params.role} · ${params.status}`,
    });
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
  }
}

export async function updateEmployeeProfile(params: {
  actor: UserProfile;
  target: UserProfile;
  updates: Partial<UserProfile>;
  reason?: string;
}): Promise<void> {
  const { actor, target, updates, reason } = params;
  if (target.role === 'super_admin' && actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can modify a Super Admin account.');
  }
  if (updates.role === 'super_admin' && actor.role !== 'super_admin') {
    throw new Error('Managers or Admins cannot grant Super Admin role.');
  }

  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    updatedAt: now,
    updatedBy: actor.uid,
  };

  const allowedKeys: (keyof UserProfile)[] = [
    'displayName',
    'username',
    'phone',
    'photoURL',
    'designation',
    'department',
    'joiningDate',
    'address',
    'emergencyContact',
    'role',
    'roleId',
    'status',
    'active',
    'dataScope',
    'mustChangePassword',
    'twoFactorEnabled',
    'notes',
  ];

  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      payload[key] = updates[key];
    }
  }
  if (updates.status !== undefined) {
    payload.active = updates.status === 'active';
  }

  try {
    await updateDoc(doc(db, 'users', target.uid), payload);

    // Keep loginDirectory in sync when Super Admin updates username or status
    if (actor.role === 'super_admin') {
      const nextActive =
        updates.status !== undefined ? updates.status === 'active' : (updates.active ?? target.active);
      const oldUsernameKey = normalizeLoginKey(target.username);
      const nextUsernameKey =
        updates.username !== undefined ? normalizeLoginKey(updates.username) : oldUsernameKey;
      const empIdKey = normalizeLoginKey(target.employeeId);
      const emailNorm = safeStr((target.email || '').trim().toLowerCase(), 200);

      if (emailNorm && (updates.username !== undefined || updates.status !== undefined || updates.active !== undefined)) {
        const dirBatch = writeBatch(db);
        const dirPayload = {
          companyId: COMPANY_ID,
          uid: target.uid,
          email: emailNorm,
          active: nextActive,
          updatedAt: now,
        };
        if (oldUsernameKey && oldUsernameKey !== nextUsernameKey && oldUsernameKey !== empIdKey) {
          dirBatch.delete(doc(db, 'loginDirectory', oldUsernameKey));
        }
        if (nextUsernameKey) {
          dirBatch.set(doc(db, 'loginDirectory', nextUsernameKey), dirPayload);
        }
        if (empIdKey) {
          dirBatch.set(doc(db, 'loginDirectory', empIdKey), dirPayload);
        }
        await dirBatch.commit();
      }
    }

    await recordSecurityActivity({
      actor,
      action: 'user_update',
      module: 'users',
      recordId: target.uid,
      summary: `Updated profile for ${target.displayName} (${target.employeeId || target.email})`,
      previousValue: `${target.designation || '-'} / ${target.role} / ${target.status || (target.active ? 'active' : 'inactive')}`,
      newValue: `${updates.designation || target.designation || '-'} / ${updates.role || target.role} / ${updates.status || target.status || (target.active ? 'active' : 'inactive')}`,
      reason,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
  }
}

export async function changeEmployeeStatus(params: {
  actor: UserProfile;
  target: UserProfile;
  status: UserStatus;
  reason?: string;
}): Promise<void> {
  const { actor, target, status, reason } = params;
  if (target.uid === actor.uid) {
    throw new Error('You cannot deactivate or suspend your own account.');
  }
  if (target.role === 'super_admin' && actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can change status of a Super Admin.');
  }

  const prevStatus = target.status || (target.active ? 'active' : 'inactive');
  const now = new Date().toISOString();
  const nextSessionVersion = status === 'active' ? (target.sessionVersion || 1) : (target.sessionVersion || 1) + 1;

  try {
    await updateDoc(doc(db, 'users', target.uid), {
      status,
      active: status === 'active',
      sessionVersion: nextSessionVersion,
      updatedAt: now,
      updatedBy: actor.uid,
    });
    await recordSecurityActivity({
      actor,
      action: status === 'suspended' ? 'user_suspend' : status === 'active' ? 'user_activate' : 'user_deactivate',
      module: 'users',
      recordId: target.uid,
      summary: `Changed status of ${target.displayName} from ${prevStatus} to ${status}`,
      previousValue: prevStatus,
      newValue: status,
      reason,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
  }
}

export async function saveUserPermissions(params: {
  actor: UserProfile;
  target: UserProfile;
  allow: string[];
  deny: string[];
  dataScope: DataScope;
  reason: string;
}): Promise<void> {
  const { actor, target, allow, deny, dataScope, reason } = params;
  if (actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can customize per-user permissions.');
  }
  if (target.role === 'super_admin') {
    throw new Error('Protected Super Admin permissions cannot be restricted.');
  }

  // Ensure no key is in both allow & deny (deny wins)
  const cleanDeny = Array.from(new Set(deny)).slice(0, 400);
  const denySet = new Set(cleanDeny);
  const cleanAllow = Array.from(new Set(allow.filter((k) => !denySet.has(k)))).slice(0, 400);

  const prevAllow = new Set(target.permissionOverrides?.allow || []);
  const prevDeny = new Set(target.permissionOverrides?.deny || []);

  const addedAllow = cleanAllow.filter((k) => !prevAllow.has(k));
  const addedDeny = cleanDeny.filter((k) => !prevDeny.has(k));
  const removed = [
    ...Array.from(prevAllow).filter((k) => !cleanAllow.includes(k)),
    ...Array.from(prevDeny).filter((k) => !cleanDeny.includes(k)),
  ];

  const now = new Date().toISOString();
  const historyEntry: PermissionHistoryEntry = {
    changedAt: now,
    changedBy: actor.uid,
    changedByName: safeStr(actor.displayName, 120),
    summary: `+${addedAllow.length} allow, +${addedDeny.length} deny, -${removed.length} removed · Scope: ${dataScope}`,
    reason: safeStr(reason, 300),
    addedAllow: addedAllow.slice(0, 20),
    addedDeny: addedDeny.slice(0, 20),
    removed: removed.slice(0, 20),
  };

  const nextHistory = [historyEntry, ...(target.permissionHistory || [])].slice(0, 50);

  try {
    await updateDoc(doc(db, 'users', target.uid), {
      permissionOverrides: { allow: cleanAllow, deny: cleanDeny },
      dataScope,
      permissionHistory: nextHistory,
      updatedAt: now,
      updatedBy: actor.uid,
    });
    await recordSecurityActivity({
      actor,
      action: 'permission_change',
      module: 'users',
      recordId: target.uid,
      summary: `Updated custom permissions for ${target.displayName}: ${historyEntry.summary}`,
      previousValue: `allow:${prevAllow.size} deny:${prevDeny.size} scope:${target.dataScope || 'role_default'}`,
      newValue: `allow:${cleanAllow.length} deny:${cleanDeny.length} scope:${dataScope}`,
      reason,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
  }
}

export async function grantTemporaryPermission(params: {
  actor: UserProfile;
  target: UserProfile;
  permission: string;
  effect: 'allow' | 'deny';
  expiresAtIso: string;
  reason: string;
}): Promise<void> {
  const { actor, target, permission, effect, expiresAtIso, reason } = params;
  if (actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can grant temporary permissions.');
  }
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs) || expMs <= Date.now()) {
    throw new Error('Expiry date/time must be in the future.');
  }

  const now = new Date().toISOString();
  const grant: TemporaryPermissionGrant = {
    permission,
    effect,
    expiresAt: new Date(expMs).toISOString(),
    grantedBy: actor.uid,
    grantedByName: safeStr(actor.displayName, 120),
    grantedAt: now,
    reason: safeStr(reason, 200),
  };

  const activeExisting = (target.temporaryPermissions || []).filter(
    (g) => Date.parse(g.expiresAt) > Date.now() && g.permission !== permission
  );
  const nextTemp = [grant, ...activeExisting].slice(0, 50);

  const historyEntry: PermissionHistoryEntry = {
    changedAt: now,
    changedBy: actor.uid,
    changedByName: safeStr(actor.displayName, 120),
    summary: `Temporary ${effect.toUpperCase()} granted: ${permission} until ${grant.expiresAt.slice(0, 16).replace('T', ' ')}`,
    reason: safeStr(reason, 200),
  };
  const nextHistory = [historyEntry, ...(target.permissionHistory || [])].slice(0, 50);

  try {
    await updateDoc(doc(db, 'users', target.uid), {
      temporaryPermissions: nextTemp,
      permissionHistory: nextHistory,
      updatedAt: now,
      updatedBy: actor.uid,
    });
    await recordSecurityActivity({
      actor,
      action: 'temp_permission_grant',
      module: 'users',
      recordId: target.uid,
      summary: historyEntry.summary,
      newValue: `${permission} (${effect}) expires ${grant.expiresAt}`,
      reason,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
  }
}

export async function removeExpiredOrSingleTempPermission(params: {
  actor: UserProfile;
  target: UserProfile;
  permissionToRemove?: string;
}): Promise<number> {
  const { actor, target, permissionToRemove } = params;
  if (actor.role !== 'super_admin') return 0;

  const existing = target.temporaryPermissions || [];
  const nowMs = Date.now();
  const kept = existing.filter((g) => {
    if (permissionToRemove && g.permission === permissionToRemove) return false;
    return Date.parse(g.expiresAt) > nowMs;
  });
  const removedCount = existing.length - kept.length;
  if (removedCount === 0) return 0;

  const now = new Date().toISOString();
  await updateDoc(doc(db, 'users', target.uid), {
    temporaryPermissions: kept,
    updatedAt: now,
    updatedBy: actor.uid,
  });

  await recordSecurityActivity({
    actor,
    action: permissionToRemove ? 'temp_permission_revoke' : 'temp_permission_expired',
    module: 'users',
    recordId: target.uid,
    summary: permissionToRemove
      ? `Revoked temporary permission ${permissionToRemove} from ${target.displayName}`
      : `Automatically cleaned up ${removedCount} expired temporary permission(s) for ${target.displayName}`,
  });
  return removedCount;
}

export async function saveRoleTemplate(
  actor: UserProfile,
  role: RoleTemplate
): Promise<void> {
  if (actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can create or edit role templates.');
  }
  if (role.id === 'role-super_admin' || role.baseRole === 'super_admin') {
    throw new Error('The protected Super Admin role cannot be modified.');
  }

  const now = new Date().toISOString();
  const cleanRole: RoleTemplate = {
    ...role,
    companyId: COMPANY_ID,
    name: safeStr(role.name, 80),
    nameBn: safeStr(role.nameBn, 120),
    description: safeStr(role.description, 300),
    permissions: Array.from(new Set(role.permissions)).slice(0, 400),
    updatedAt: now,
    updatedBy: actor.uid,
    createdAt: role.createdAt || now,
    createdBy: role.createdBy || actor.uid,
  };

  try {
    await setDoc(doc(db, 'roles', cleanRole.id), cleanRole);
    await recordSecurityActivity({
      actor,
      action: 'role_save',
      module: 'roles',
      recordId: cleanRole.id,
      summary: `Saved role template "${cleanRole.name}" with ${cleanRole.permissions.length} permissions`,
      newValue: `scope:${cleanRole.defaultDataScope} perms:${cleanRole.permissions.length}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `roles/${cleanRole.id}`);
  }
}

export async function deleteUnusedRole(
  actor: UserProfile,
  role: RoleTemplate,
  allUsers: UserProfile[]
): Promise<void> {
  if (actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can delete role templates.');
  }
  if (role.isSystem || role.isProtected || role.id === 'role-super_admin') {
    throw new Error('System roles cannot be deleted.');
  }
  const assignedCount = allUsers.filter(
    (u) => u.roleId === role.id || (!u.roleId && u.role === role.baseRole)
  ).length;
  if (assignedCount > 0) {
    throw new Error(`Cannot delete role "${role.name}" while ${assignedCount} user(s) are assigned to it.`);
  }

  try {
    await deleteDoc(doc(db, 'roles', role.id));
    await recordSecurityActivity({
      actor,
      action: 'role_delete',
      module: 'roles',
      recordId: role.id,
      summary: `Deleted unused custom role "${role.name}"`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `roles/${role.id}`);
  }
}

export async function saveAccessConfig(params: {
  actor: UserProfile;
  customDesignations: string[];
  approvalLimits: ApprovalLimits;
}): Promise<void> {
  if (params.actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can update designations and approval limits.');
  }
  const now = new Date().toISOString();
  const cleanDesig = Array.from(
    new Set(
      params.customDesignations
        .map((d) => safeStr(d, 60))
        .filter((d) => d && !DEFAULT_DESIGNATIONS.includes(d))
    )
  ).slice(0, 50);

  const cfg: AccessConfig = {
    companyId: COMPANY_ID,
    customDesignations: cleanDesig,
    approvalLimits: {
      ...params.approvalLimits,
      updatedAt: now,
      updatedBy: params.actor.uid,
    },
    updatedAt: now,
    updatedBy: params.actor.uid,
  };

  try {
    await setDoc(doc(db, 'accessConfig', COMPANY_ID), cfg);
    await recordSecurityActivity({
      actor: params.actor,
      action: 'approval_config_update',
      module: 'settings',
      recordId: COMPANY_ID,
      summary: `Updated custom designations (${cleanDesig.length}) and financial approval limits`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accessConfig/${COMPANY_ID}`);
  }
}

export async function submitApprovalRequest(params: {
  actor: UserProfile;
  type: ApprovalActionType;
  recordRef: string;
  recordId?: string;
  amountPaisa: number;
  reason: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const id = newId('apr');
  const reqDoc: ApprovalRequest = {
    id,
    companyId: COMPANY_ID,
    type: params.type,
    recordId: safeStr(params.recordId || id, 128),
    recordRef: safeStr(params.recordRef, 80),
    amountPaisa: Math.max(0, Math.round(params.amountPaisa)),
    reason: safeStr(params.reason, 400),
    requestedBy: params.actor.uid,
    requestedByName: safeStr(params.actor.displayName, 120),
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, 'approvalRequests', id), reqDoc);
    await recordSecurityActivity({
      actor: params.actor,
      action: 'approval_request',
      module: 'approvals',
      recordId: id,
      summary: `Submitted ${params.type} approval request for ${params.recordRef} (৳${(params.amountPaisa / 100).toFixed(2)})`,
      reason: params.reason,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `approvalRequests/${id}`);
  }
}

export async function decideApprovalRequest(params: {
  actor: UserProfile;
  request: ApprovalRequest;
  decision: 'reviewed' | 'approved' | 'rejected';
  decisionReason: string;
}): Promise<void> {
  const { actor, request, decision, decisionReason } = params;
  const isSuper = actor.role === 'super_admin';

  // Prevent self-approval unless Super Admin explicitly overrides with reason
  if (request.requestedBy === actor.uid && !isSuper) {
    throw new Error('You cannot approve or reject your own transaction request.');
  }
  if (request.requestedBy === actor.uid && isSuper && !decisionReason.trim()) {
    throw new Error('A recorded reason is required for Super Admin self-override.');
  }

  const now = new Date().toISOString();
  const updates: Record<string, unknown> = {
    status: decision,
    decisionReason: safeStr(decisionReason, 400),
    isOverride: isSuper && request.requestedBy === actor.uid,
    updatedAt: now,
  };

  if (decision === 'reviewed') {
    updates.reviewedBy = actor.uid;
    updates.reviewedByName = safeStr(actor.displayName, 120);
    updates.reviewedAt = now;
  } else {
    updates.decidedBy = actor.uid;
    updates.decidedByName = safeStr(actor.displayName, 120);
    updates.decidedAt = now;
  }

  try {
    await updateDoc(doc(db, 'approvalRequests', request.id), updates);
    await recordSecurityActivity({
      actor,
      action: `approval_${decision}`,
      module: 'approvals',
      recordId: request.id,
      summary: `${decision.toUpperCase()} ${request.type} request ${request.recordRef}${updates.isOverride ? ' (Super Admin Override)' : ''}`,
      previousValue: request.status,
      newValue: decision,
      reason: decisionReason,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `approvalRequests/${request.id}`);
  }
}

export async function logoutAllUserSessions(
  actor: UserProfile,
  target: UserProfile
): Promise<void> {
  if (actor.role !== 'super_admin' && actor.role !== 'admin') {
    throw new Error('Only Administrators can log out user sessions.');
  }
  if (target.role === 'super_admin' && actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can revoke Super Admin sessions.');
  }

  const now = new Date().toISOString();
  const nextVersion = (target.sessionVersion || 1) + 1;

  try {
    await updateDoc(doc(db, 'users', target.uid), {
      sessionVersion: nextVersion,
      isOnline: false,
      lastLogoutAt: now,
      updatedAt: now,
      updatedBy: actor.uid,
    });

    const sessSnap = await getDocs(
      query(
        collection(db, 'userSessions'),
        where('companyId', '==', COMPANY_ID),
        where('userId', '==', target.uid),
        where('active', '==', true)
      )
    );
    const batch = writeBatch(db);
    sessSnap.docs.forEach((d) => {
      batch.update(d.ref, { active: false, endedAt: now, lastActiveAt: now });
    });
    if (sessSnap.size > 0) await batch.commit();

    await recordSecurityActivity({
      actor,
      action: 'session_revoke_all',
      module: 'users',
      recordId: target.uid,
      summary: `Revoked all active sessions for ${target.displayName} (${sessSnap.size} active session(s) ended)`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
  }
}

export async function sendEmployeePasswordReset(
  actor: UserProfile,
  target: UserProfile
): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, target.email);
    await recordSecurityActivity({
      actor,
      action: 'password_reset',
      module: 'users',
      recordId: target.uid,
      summary: `Sent Firebase Auth password reset link to ${target.email}`,
    });
  } catch (error) {
    await recordSecurityActivity({
      actor,
      action: 'password_reset_attempted',
      module: 'users',
      recordId: target.uid,
      summary: `Password reset attempted for ${target.email}`,
      reason: error instanceof Error ? error.message.slice(0, 200) : 'Email provider not configured',
    });
    throw error;
  }
}

/**
 * Deletes an employee account profile, revokes active sessions, and removes
 * username/employeeId loginDirectory entries. Restricted exclusively to Super Admin.
 */
export async function deleteEmployeeAccount(
  actor: UserProfile,
  target: UserProfile
): Promise<void> {
  if (actor.role !== 'super_admin') {
    throw new Error('Only Super Admin can delete user accounts.');
  }
  if (target.uid === actor.uid) {
    throw new Error('You cannot delete your own account.');
  }
  if (target.role === 'super_admin') {
    throw new Error('Super Admin accounts cannot be deleted.');
  }

  const now = new Date().toISOString();
  try {
    const sessSnap = await getDocs(
      query(
        collection(db, 'userSessions'),
        where('companyId', '==', COMPANY_ID),
        where('userId', '==', target.uid),
        where('active', '==', true)
      )
    );

    const batch = writeBatch(db);
    sessSnap.docs.forEach((d) => {
      batch.update(d.ref, { active: false, endedAt: now, lastActiveAt: now });
    });

    const usernameKey = normalizeLoginKey(target.username);
    const employeeIdKey = normalizeLoginKey(target.employeeId);
    if (usernameKey) {
      batch.delete(doc(db, 'loginDirectory', usernameKey));
    }
    if (employeeIdKey && employeeIdKey !== usernameKey) {
      batch.delete(doc(db, 'loginDirectory', employeeIdKey));
    }

    batch.delete(doc(db, 'users', target.uid));
    await batch.commit();

    await recordSecurityActivity({
      actor,
      action: 'user_delete',
      module: 'users',
      recordId: target.uid,
      summary: `Deleted employee account ${target.employeeId || target.uid} (${target.displayName} · ${target.email})`,
      previousValue: `${target.role} · ${target.designation || '-'} · ${target.status || (target.active ? 'active' : 'inactive')}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${target.uid}`);
  }
}
