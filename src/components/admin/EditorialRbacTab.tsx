import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Shield,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  ArrowLeftRight,
  Lock,
  Save,
  RotateCcw,
  Clock,
  Pencil,
} from 'lucide-react';
import { toPersianDigits } from '../../utils/supportChatStore';

type AccessLevel = 'NONE' | 'READ' | 'WRITE' | 'FULL';
type AccessActionType = 'VIEW' | 'EDIT' | 'APPROVE' | 'DELETE';

interface RbacSectionDef {
  key: string;
  labelFa: string;
  descriptionFa: string;
  category: 'orders' | 'content' | 'catalog' | 'system';
  sensitive?: boolean;
}

interface RbacCategoryDef {
  id: 'orders' | 'content' | 'catalog' | 'system';
  labelFa: string;
}

interface EffectiveGrant {
  level: AccessLevel;
  actions: AccessActionType[];
  source: 'SUPER_ADMIN' | 'ROLE_DEFAULT' | 'ROLE_OVERRIDE' | 'USER_OVERRIDE';
  expiresAt?: string | null;
}

interface RbacRoleItem {
  id: string;
  label: string;
  desc: string;
  isBuiltin: boolean;
  userCount: number;
  permissions: string[];
  effectiveGrants: Record<string, EffectiveGrant>;
}

interface RbacStaffItem {
  id: string;
  username: string;
  displayName: string;
  role: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  permissions: string[];
  effectiveGrants: Record<string, EffectiveGrant>;
  overrideCount: number;
}

interface RbacOverrideRecord {
  id: string;
  targetType: 'ROLE' | 'USER';
  targetId: string;
  permissionKey: string;
  accessLevel: AccessLevel;
  actions: AccessActionType[];
  expiresAt?: string | null;
  isExpired?: boolean;
  updatedAt: string;
  updatedBy: string;
}

interface RbacSnapshot {
  sections: RbacSectionDef[];
  categories: RbacCategoryDef[];
  accessLevels: Array<{ id: AccessLevel; label: string }>;
  accessActions: Array<{ id: AccessActionType; label: string }>;
  roles: RbacRoleItem[];
  staff: RbacStaffItem[];
  overrides: RbacOverrideRecord[];
}

interface DraftGrantRow {
  mode: 'INHERIT' | 'SET';
  level: AccessLevel;
  actions: AccessActionType[];
  expiresAt: string; // datetime-local value or ''
}

const LEVEL_LABELS: Record<AccessLevel, string> = {
  NONE: 'عدم دسترسی',
  READ: 'فقط مشاهده (خواندنی)',
  WRITE: 'مشاهده و ویرایش',
  FULL: 'دسترسی کامل',
};

const ACTION_LABELS: Record<AccessActionType, string> = {
  VIEW: 'مشاهده',
  EDIT: 'ثبت و ویرایش',
  APPROVE: 'تایید و انتشار',
  DELETE: 'حذف',
};

const ALL_ACTIONS: AccessActionType[] = ['VIEW', 'EDIT', 'APPROVE', 'DELETE'];

function actionsForLevel(level: AccessLevel): AccessActionType[] {
  switch (level) {
    case 'FULL':
      return ['VIEW', 'EDIT', 'APPROVE', 'DELETE'];
    case 'WRITE':
      return ['VIEW', 'EDIT'];
    case 'READ':
      return ['VIEW'];
    default:
      return [];
  }
}

function inferLevelFromActions(actions: AccessActionType[]): AccessLevel {
  const s = new Set(actions);
  if (s.size === 0) return 'NONE';
  if (s.has('DELETE') && s.has('APPROVE') && s.has('EDIT') && s.has('VIEW')) return 'FULL';
  if (s.has('EDIT') || s.has('APPROVE') || s.has('DELETE')) return 'WRITE';
  return 'READ';
}

function toDatetimeLocal(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const EditorialRbacTab: React.FC = () => {
  const [actor, setActor] = useState<{ username: string; displayName: string; role: string } | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [myPermissions, setMyPermissions] = useState<string[]>([]);
  const [myPermissionDetails, setMyPermissionDetails] = useState<Record<string, EffectiveGrant>>({});

  const [snapshot, setSnapshot] = useState<RbacSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [rbacSubTab, setRbacSubTab] = useState<'by_target' | 'by_section' | 'roles_staff'>('by_target');

  // Target -> Sections editor state
  const [targetType, setTargetType] = useState<'ROLE' | 'USER'>('ROLE');
  const [selectedTargetId, setSelectedTargetId] = useState<string>('EDITOR');
  const [targetDrafts, setTargetDrafts] = useState<Record<string, DraftGrantRow>>({});

  // Section -> Targets (Reverse) editor state
  const [selectedSectionKey, setSelectedSectionKey] = useState<string>('orders.operations');
  const [sectionDrafts, setSectionDrafts] = useState<Record<string, DraftGrantRow>>({});

  // Custom Role Create / Edit / Delete state
  const [newRoleId, setNewRoleId] = useState('');
  const [newRoleLabel, setNewRoleLabel] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRolePreset, setNewRolePreset] = useState<'EMPTY' | 'ORDERS' | 'CONTENT' | 'FINANCE'>('EMPTY');
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editRoleLabel, setEditRoleLabel] = useState('');
  const [editRoleDesc, setEditRoleDesc] = useState('');
  const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);
  const [reassignRoleOnDelete, setReassignRoleOnDelete] = useState<string>('AUTHOR');

  // New staff form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<string>('AUTHOR');
  const [newPassword, setNewPassword] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);

  // Account switcher
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setAccessError(null);
    setActor(null);
    setIsSuperAdmin(false);
    setMyPermissions([]);
    setMyPermissionDetails({});
    setSnapshot(null);
    try {
      const meRes = await fetch('/api/v1/admin/me', { credentials: 'include' });
      const meData = await meRes.json().catch(() => null);
      if (!meRes.ok || !meData?.actor || !Array.isArray(meData.permissions)) {
        setAccessError('هویت یا مجوزهای فعلی از سرور قابل تأیید نیست. برای جلوگیری از نمایش وضعیت پیش‌فرض، ویرایش RBAC قفل شد.');
        return;
      }
      {
        setActor(meData.actor);
        const superFlag = Boolean(meData.isSuperAdmin || meData.actor.role === 'SUPER_ADMIN');
        setIsSuperAdmin(superFlag);
        setMyPermissions(Array.isArray(meData.permissions) ? meData.permissions : []);
        setMyPermissionDetails(meData.permissionDetails || {});

        if (superFlag) {
          const rbacRes = await fetch('/api/v1/admin/rbac', { credentials: 'include' });
          const rbacData = await rbacRes.json().catch(() => null);
          if (rbacRes.ok && rbacData?.success) {
            setSnapshot({
              sections: rbacData.sections || [],
              categories: rbacData.categories || [],
              accessLevels: rbacData.accessLevels || [],
              accessActions: rbacData.accessActions || [],
              roles: rbacData.roles || [],
              staff: rbacData.staff || [],
              overrides: rbacData.overrides || [],
            });
          } else {
            setAccessError('هویت شما تأیید شد، اما دریافت ماتریس RBAC مجاز/موفق نبود. ابزار ویرایش نقش‌ها قفل ماند.');
          }
        }
      }
    } catch {
      setActor(null);
      setIsSuperAdmin(false);
      setMyPermissions([]);
      setMyPermissionDetails({});
      setSnapshot(null);
      setAccessError('ارتباط با سرور برای تأیید هویت یا دریافت ماتریس RBAC برقرار نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Ensure selectedTargetId stays valid when snapshot/targetType changes
  useEffect(() => {
    if (!snapshot) return;
    if (targetType === 'ROLE') {
      const editableRoles = snapshot.roles.filter((r) => r.id !== 'SUPER_ADMIN');
      if (!editableRoles.some((r) => r.id === selectedTargetId)) {
        setSelectedTargetId(editableRoles[0]?.id || 'EDITOR');
      }
    } else {
      if (!snapshot.staff.some((u) => u.username === selectedTargetId)) {
        setSelectedTargetId(snapshot.staff[0]?.username || '');
      }
    }
  }, [snapshot, targetType, selectedTargetId]);

  // Sync Target -> Sections draft whenever snapshot or target changes
  useEffect(() => {
    if (!snapshot || !selectedTargetId) return;
    const nextDrafts: Record<string, DraftGrantRow> = {};

    const overrideMap = new Map<string, RbacOverrideRecord>();
    for (const ov of snapshot.overrides) {
      if (ov.targetType === targetType && ov.targetId.toLowerCase() === selectedTargetId.toLowerCase()) {
        overrideMap.set(ov.permissionKey, ov);
      }
    }

    const effectiveMap: Record<string, EffectiveGrant> =
      targetType === 'ROLE'
        ? snapshot.roles.find((r) => r.id === selectedTargetId)?.effectiveGrants || {}
        : snapshot.staff.find((u) => u.username === selectedTargetId)?.effectiveGrants || {};

    for (const sec of snapshot.sections) {
      const ov = overrideMap.get(sec.key);
      const eff = effectiveMap[sec.key];
      if (ov) {
        nextDrafts[sec.key] = {
          mode: 'SET',
          level: ov.accessLevel,
          actions: ov.actions || [],
          expiresAt: toDatetimeLocal(ov.expiresAt),
        };
      } else {
        nextDrafts[sec.key] = {
          mode: 'INHERIT',
          level: eff?.level || 'NONE',
          actions: eff?.actions || [],
          expiresAt: '',
        };
      }
    }
    setTargetDrafts(nextDrafts);
  }, [snapshot, targetType, selectedTargetId]);

  // Sync Section -> Targets draft whenever snapshot or selectedSectionKey changes
  useEffect(() => {
    if (!snapshot || !selectedSectionKey) return;
    const nextDrafts: Record<string, DraftGrantRow> = {};

    const findOv = (tType: 'ROLE' | 'USER', tId: string) =>
      snapshot.overrides.find(
        (ov) =>
          ov.permissionKey === selectedSectionKey &&
          ov.targetType === tType &&
          ov.targetId.toLowerCase() === tId.toLowerCase()
      );

    for (const role of snapshot.roles) {
      if (role.id === 'SUPER_ADMIN') continue;
      const ov = findOv('ROLE', role.id);
      const eff = role.effectiveGrants?.[selectedSectionKey];
      const key = `ROLE:${role.id}`;
      nextDrafts[key] = ov
        ? {
            mode: 'SET',
            level: ov.accessLevel,
            actions: ov.actions || [],
            expiresAt: toDatetimeLocal(ov.expiresAt),
          }
        : {
            mode: 'INHERIT',
            level: eff?.level || 'NONE',
            actions: eff?.actions || [],
            expiresAt: '',
          };
    }

    for (const user of snapshot.staff) {
      const ov = findOv('USER', user.username);
      const eff = user.effectiveGrants?.[selectedSectionKey];
      const key = `USER:${user.username}`;
      nextDrafts[key] = ov
        ? {
            mode: 'SET',
            level: ov.accessLevel,
            actions: ov.actions || [],
            expiresAt: toDatetimeLocal(ov.expiresAt),
          }
        : {
            mode: 'INHERIT',
            level: eff?.level || 'NONE',
            actions: eff?.actions || [],
            expiresAt: '',
          };
    }

    setSectionDrafts(nextDrafts);
  }, [snapshot, selectedSectionKey]);

  const roleLabelsMap = useMemo(() => {
    const m: Record<string, string> = {
      SUPER_ADMIN: 'مدیر کل',
      PUBLISHER: 'ناشر / سردبیر',
      EDITOR: 'ویراستار',
      AUTHOR: 'نویسنده',
    };
    if (snapshot?.roles) {
      for (const r of snapshot.roles) m[r.id] = r.label;
    }
    return m;
  }, [snapshot]);

  const applySnapshot = (nextSnap?: RbacSnapshot) => {
    if (nextSnap) setSnapshot(nextSnap);
  };

  const updateDraftLevel = (
    setter: React.Dispatch<React.SetStateAction<Record<string, DraftGrantRow>>>,
    rowKey: string,
    nextLevel: AccessLevel
  ) => {
    setter((prev) => {
      const cur = prev[rowKey] || { mode: 'INHERIT', level: 'NONE', actions: [], expiresAt: '' };
      return {
        ...prev,
        [rowKey]: {
          ...cur,
          mode: 'SET',
          level: nextLevel,
          actions: actionsForLevel(nextLevel),
        },
      };
    });
  };

  const toggleDraftAction = (
    setter: React.Dispatch<React.SetStateAction<Record<string, DraftGrantRow>>>,
    rowKey: string,
    action: AccessActionType
  ) => {
    setter((prev) => {
      const cur = prev[rowKey] || { mode: 'INHERIT', level: 'NONE', actions: [], expiresAt: '' };
      const set = new Set<AccessActionType>(cur.actions);
      if (set.has(action)) {
        if (action === 'VIEW') {
          set.clear(); // removing VIEW disables all actions
        } else {
          set.delete(action);
        }
      } else {
        set.add(action);
        set.add('VIEW'); // any edit/approve/delete requires VIEW
      }
      const nextActions = ALL_ACTIONS.filter((a) => set.has(a));
      return {
        ...prev,
        [rowKey]: {
          ...cur,
          mode: 'SET',
          actions: nextActions,
          level: inferLevelFromActions(nextActions),
        },
      };
    });
  };

  const setDraftInherit = (
    setter: React.Dispatch<React.SetStateAction<Record<string, DraftGrantRow>>>,
    rowKey: string
  ) => {
    setter((prev) => ({
      ...prev,
      [rowKey]: {
        ...(prev[rowKey] || { level: 'NONE', actions: [], expiresAt: '' }),
        mode: 'INHERIT',
        expiresAt: '',
      },
    }));
  };

  const handleSaveTargetPermissions = async () => {
    if (!selectedTargetId || !snapshot) return;
    setSaving(true);
    setNotice(null);
    try {
      const grants = snapshot.sections.map((sec) => {
        const row = targetDrafts[sec.key];
        if (!row || row.mode === 'INHERIT') {
          return { permissionKey: sec.key, mode: 'INHERIT' as const };
        }
        return {
          permissionKey: sec.key,
          mode: 'SET' as const,
          level: row.level,
          actions: row.actions,
          expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
        };
      });

      const res = await fetch('/api/v1/admin/rbac/target', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          targetType,
          targetId: selectedTargetId,
          grants,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'خطا در ذخیره سطح دسترسی.' });
        return;
      }
      applySnapshot(data.snapshot);
      setNotice({ ok: true, text: 'تنظیمات دسترسی با موفقیت در سرور ذخیره و فوراً اعمال شد.' });
    } finally {
      setSaving(false);
    }
  };

  const handleResetTargetToDefault = async () => {
    if (!selectedTargetId) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/admin/rbac/target', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          targetType,
          targetId: selectedTargetId,
          resetToDefault: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'خطا در بازنشانی دسترسی‌ها.' });
        return;
      }
      applySnapshot(data.snapshot);
      setNotice({ ok: true, text: 'تمام دسترسی‌های این هدف به پیش‌فرض سیستم/نقش بازگردانده شد.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSectionAssignments = async () => {
    if (!selectedSectionKey || !snapshot) return;
    setSaving(true);
    setNotice(null);
    try {
      const assignments: Array<{
        targetType: 'ROLE' | 'USER';
        targetId: string;
        mode: 'INHERIT' | 'SET';
        level?: AccessLevel;
        actions?: AccessActionType[];
        expiresAt?: string | null;
      }> = [];

      for (const role of snapshot.roles) {
        if (role.id === 'SUPER_ADMIN') continue;
        const row = sectionDrafts[`ROLE:${role.id}`];
        if (!row || row.mode === 'INHERIT') {
          assignments.push({ targetType: 'ROLE', targetId: role.id, mode: 'INHERIT' });
        } else {
          assignments.push({
            targetType: 'ROLE',
            targetId: role.id,
            mode: 'SET',
            level: row.level,
            actions: row.actions,
            expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
          });
        }
      }

      for (const user of snapshot.staff) {
        const row = sectionDrafts[`USER:${user.username}`];
        if (!row || row.mode === 'INHERIT') {
          assignments.push({ targetType: 'USER', targetId: user.username, mode: 'INHERIT' });
        } else {
          assignments.push({
            targetType: 'USER',
            targetId: user.username,
            mode: 'SET',
            level: row.level,
            actions: row.actions,
            expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
          });
        }
      }

      const res = await fetch('/api/v1/admin/rbac/section', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          permissionKey: selectedSectionKey,
          assignments,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'خطا در ذخیره انتساب معکوس بخش.' });
        return;
      }
      applySnapshot(data.snapshot);
      setNotice({ ok: true, text: 'دسترسی نقش‌ها و کاربران برای این بخش با موفقیت ذخیره شد.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const presetPermissions: Record<typeof newRolePreset, string[]> = {
        EMPTY: [],
        ORDERS: ['dashboard.briefing', 'orders.operations', 'orders.notifications', 'catalog.manage'],
        CONTENT: ['dashboard.briefing', 'cms.content', 'cms.design', 'podcast.edit'],
        FINANCE: ['dashboard.briefing', 'orders.payments_refunds', 'finances.governance'],
      };
      const grants = presetPermissions[newRolePreset].map((permissionKey) => ({
        permissionKey,
        level: 'WRITE' as AccessLevel,
        actions: ['VIEW', 'EDIT'] as AccessActionType[],
      }));

      const res = await fetch('/api/v1/admin/rbac/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: newRoleId,
          label: newRoleLabel,
          desc: newRoleDesc,
          grants,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'خطا در ساخت نقش جدید.' });
        return;
      }
      applySnapshot(data.snapshot);
      setNewRoleId('');
      setNewRoleLabel('');
      setNewRoleDesc('');
      setNewRolePreset('EMPTY');
      setNotice({ ok: true, text: `نقش جدید «${data.role?.label}» (${data.role?.id}) ایجاد شد.` });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRoleMeta = async (roleId: string) => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/admin/rbac/roles/${encodeURIComponent(roleId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ label: editRoleLabel, desc: editRoleDesc }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'خطا در ویرایش نقش.' });
        return;
      }
      applySnapshot(data.snapshot);
      setEditingRoleId(null);
      setNotice({ ok: true, text: 'مشخصات نقش به‌روزرسانی شد.' });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteRole = async (roleId: string) => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/v1/admin/rbac/roles/${encodeURIComponent(roleId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reassignToRole: reassignRoleOnDelete }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'خطا در حذف نقش.' });
        return;
      }
      applySnapshot(data.snapshot);
      setDeletingRoleId(null);
      setNotice({
        ok: true,
        text: `نقش «${roleId}» حذف شد (${toPersianDigits(data.reassignedUsers || 0)} همکار به ${roleLabelsMap[reassignRoleOnDelete] || reassignRoleOnDelete} منتقل شدند).`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingStaff(true);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          username: newUsername,
          displayName: newDisplayName,
          role: newStaffRole,
          password: newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'خطا در ایجاد حساب همکار.' });
        return;
      }
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNotice({
        ok: true,
        text: `حساب «${data.user.displayName}» با نقش ${roleLabelsMap[data.user.role] || data.user.role} ایجاد شد.`,
      });
      await loadData();
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleToggleActive = async (user: RbacStaffItem) => {
    const res = await fetch(`/api/v1/admin/staff/${encodeURIComponent(user.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ active: !user.active }),
    });
    if (res.ok) {
      setNotice({ ok: true, text: `وضعیت حساب «${user.displayName}» به‌روزرسانی شد.` });
      await loadData();
    }
  };

  const handleChangeStaffRole = async (user: RbacStaffItem, role: string) => {
    const res = await fetch(`/api/v1/admin/staff/${encodeURIComponent(user.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      setNotice({ ok: true, text: `نقش «${user.displayName}» به ${roleLabelsMap[role] || role} تغییر یافت.` });
      await loadData();
    }
  };

  const handleDeleteStaff = async (user: RbacStaffItem) => {
    const res = await fetch(`/api/v1/admin/staff/${encodeURIComponent(user.id)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setNotice({ ok: true, text: `حساب «${user.displayName}» حذف شد.` });
      await loadData();
    }
  };

  const handleStaffSwitchLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username: loginUser, password: loginPass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'ورود ناموفق بود.' });
        return;
      }
      setLoginPass('');
      setNotice({ ok: true, text: `ورود موفق با حساب «${data.actor?.displayName}».` });
      window.location.reload();
    } finally {
      setLoggingIn(false);
    }
  };

  const activeSectionDef = useMemo(
    () => snapshot?.sections.find((s) => s.key === selectedSectionKey) || null,
    [snapshot, selectedSectionKey]
  );

  const renderPermissionMatrixRow = (
    rowKey: string,
    title: string,
    subtitle: string,
    draft: DraftGrantRow | undefined,
    effective: EffectiveGrant | undefined,
    onLevelChange: (lvl: AccessLevel) => void,
    onActionToggle: (act: AccessActionType) => void,
    onInherit: () => void,
    onExpiryChange: (val: string) => void,
    allowInherit: boolean
  ) => {
    const current = draft || { mode: 'INHERIT', level: 'NONE', actions: [], expiresAt: '' };
    const isInherited = current.mode === 'INHERIT';
    const displayLevel: AccessLevel = isInherited ? (effective?.level || 'NONE') : current.level;
    const displayActions: AccessActionType[] = isInherited ? (effective?.actions || []) : current.actions;

    return (
      <div
        key={rowKey}
        className={`p-3.5 rounded-xl border transition-colors space-y-2.5 ${
          displayLevel === 'NONE'
            ? 'bg-[var(--bg-main)] border-[var(--border-color)]'
            : 'bg-[var(--bg-main)] border-[var(--border-active)]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5 max-w-md">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[var(--text-main)]">{title}</span>
              {effective?.source === 'USER_OVERRIDE' && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                  استثنای کاربر
                </span>
              )}
              {effective?.source === 'ROLE_OVERRIDE' && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                  تنظیم سفارشی نقش
                </span>
              )}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">{subtitle}</div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Access Level Selector (میزان دسترسی) */}
            <label className="flex items-center gap-1.5">
              <span className="text-[10px] text-[var(--text-muted)]">میزان:</span>
              <select
                value={displayLevel}
                onChange={(e) => onLevelChange(e.target.value as AccessLevel)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold text-[11px]"
              >
                <option value="NONE">{LEVEL_LABELS.NONE}</option>
                <option value="READ">{LEVEL_LABELS.READ}</option>
                <option value="WRITE">{LEVEL_LABELS.WRITE}</option>
                <option value="FULL">{LEVEL_LABELS.FULL}</option>
              </select>
            </label>

            {allowInherit && (
              <button
                type="button"
                onClick={onInherit}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  isInherited
                    ? 'bg-[var(--badge-bg)] border-[var(--border-active)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
                title="بازگشت به مقدار پیش‌فرض / ارث‌بری"
              >
                {isInherited ? 'پیش‌فرض / ارث‌بری' : 'بازگشت به پیش‌فرض'}
              </button>
            )}
          </div>
        </div>

        {/* Access Types Checkboxes (انواع دسترسی) + Optional Expiration */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-color)]/60">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[10px] text-[var(--text-muted)] font-bold">انواع دسترسی:</span>
            {ALL_ACTIONS.map((act) => {
              const checked = displayActions.includes(act);
              return (
                <label
                  key={act}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] cursor-pointer select-none ${
                    checked
                      ? 'bg-[var(--badge-bg)] border-[var(--border-active)] text-[var(--text-main)] font-bold'
                      : 'bg-[var(--bg-surface)] border-[var(--border-color)] text-[var(--text-muted)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onActionToggle(act)}
                    className="accent-[var(--accent-primary)] cursor-pointer"
                  />
                  <span>{ACTION_LABELS[act]}</span>
                </label>
              );
            })}
          </div>

          <label className="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>انقضای موقت:</span>
            <input
              type="datetime-local"
              value={isInherited ? toDatetimeLocal(effective?.expiresAt) : current.expiresAt}
              onChange={(e) => onExpiryChange(e.target.value)}
              dir="ltr"
              className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-[10px] text-[var(--text-main)]"
            />
          </label>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="min-h-[35vh] flex items-center justify-center gap-3 text-sm text-[var(--text-muted)]" dir="rtl">
        <RefreshCw className="w-5 h-5 animate-spin" />
        در حال تأیید حساب و دریافت ماتریس دسترسی…
      </div>
    );
  }
  if (!actor) {
    return (
      <div className="min-h-[35vh] flex items-center justify-center p-4 text-right" dir="rtl">
        <section className="w-full max-w-xl rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-black text-[var(--text-main)]">هویت مدیر تأیید نشد</h2>
          <p role="alert" className="text-xs leading-6 text-[var(--text-muted)]">{accessError || 'برای مشاهده و مدیریت دسترسی‌ها باید نشست معتبر داشته باشید.'}</p>
          <form onSubmit={handleStaffSwitchLogin} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-bold">نام کاربری</span>
              <input value={loginUser} onChange={(event) => setLoginUser(event.target.value)} autoComplete="username" required className="w-full min-h-11 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-sm" dir="ltr" />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-bold">رمز عبور</span>
              <input type="password" value={loginPass} onChange={(event) => setLoginPass(event.target.value)} autoComplete="current-password" required className="w-full min-h-11 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] px-3 py-2 text-sm" dir="ltr" />
            </label>
            {notice && <p role="alert" className="text-xs text-rose-600">{notice.text}</p>}
            <button type="submit" disabled={loggingIn} className="min-h-11 w-full rounded-xl bg-[var(--accent-primary)] text-white font-bold text-sm disabled:opacity-50">
              {loggingIn ? 'در حال ورود…' : 'ورود و بارگذاری دوباره'}
            </button>
          </form>
          <button type="button" onClick={() => void loadData()} className="text-xs underline underline-offset-4 font-bold">تلاش مجدد برای بررسی نشست</button>
        </section>
      </div>
    );
  }
  if (isSuperAdmin && !snapshot) {
    return (
      <div className="min-h-[35vh] flex items-center justify-center p-4 text-right" dir="rtl">
        <section className="w-full max-w-xl rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 space-y-4">
          <h2 className="text-sm font-black">ماتریس دسترسی در دسترس نیست</h2>
          <p role="alert" className="text-xs leading-6 text-[var(--text-muted)]">{accessError || 'دادهٔ معتبر RBAC از سرور دریافت نشد؛ ابزار ویرایش قفل است.'}</p>
          <button type="button" onClick={() => void loadData()} className="min-h-10 rounded-xl px-4 py-2 bg-[var(--accent-primary)] text-white font-bold text-xs">تلاش مجدد</button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5 text-xs text-right" dir="rtl">
      {/* Current Actor Banner */}
      <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--badge-bg)] border border-[var(--border-active)] flex items-center justify-center text-[var(--accent-primary)]">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-black">
              حساب فعال نشست فعلی: {actor ? `${actor.displayName} (@${actor.username})` : 'در حال بررسی...'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
              نقش و دسترسی تاییدشده از سرور:{' '}
              <span className="font-bold text-[var(--accent-primary)]">
                {actor ? `${roleLabelsMap[actor.role] || actor.role} (${actor.role})` : 'نامشخص'}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="px-3.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>بروزرسانی</span>
        </button>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border font-bold flex items-center gap-2 ${
            notice.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-500'
          }`}
        >
          {notice.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Non-SuperAdmin Read-Only View + Account Switcher */}
      {!isSuperAdmin ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
              <Lock className="w-4 h-4 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold">دسترسی‌های فعلی حساب شما ({toPersianDigits(myPermissions.length)} بخش)</h3>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              تنظیم نقش‌ها و تخصیص دسترسی به بخش‌های سیستم تنها توسط «مدیر کل (SUPER_ADMIN)» انجام می‌شود. فهرست بخش‌ها و نوع عملیات مجاز برای حساب شما:
            </p>
            {myPermissions.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
                هنوز هیچ بخش فعالی برای این حساب تعریف نشده است. با مدیر کل هماهنگ کنید.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {myPermissions.map((pk) => {
                  const det = myPermissionDetails[pk];
                  return (
                    <div key={pk} className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[11px]" dir="ltr">{pk}</span>
                        <span className="px-2 py-0.5 rounded bg-[var(--badge-bg)] text-[var(--accent-primary)] text-[10px] font-bold">
                          {det ? LEVEL_LABELS[det.level] || det.level : 'فعال'}
                        </span>
                      </div>
                      {det?.actions && det.actions.length > 0 && (
                        <div className="text-[10px] text-[var(--text-muted)]">
                          مجاز به: {det.actions.map((a) => ACTION_LABELS[a] || a).join(' • ')}
                        </div>
                      )}
                      {det?.expiresAt && (
                        <div className="text-[10px] text-amber-700 dark:text-amber-300">
                          اعتبار موقت تا: {new Date(det.expiresAt).toLocaleString('fa-IR')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
              <KeyRound className="w-4 h-4 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold">تغییر حساب / ورود</h3>
            </div>
            <form onSubmit={handleStaffSwitchLogin} className="space-y-3">
              <label className="space-y-1 block">
                <span className="text-[11px] text-[var(--text-muted)] block">نام کاربری</span>
                <input
                  type="text"
                  required
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  dir="ltr"
                  placeholder="admin or sara.editor"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-[var(--text-muted)] block">رمز عبور</span>
                <input
                  type="password"
                  required
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                />
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={loggingIn}
                  className="flex-1 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{loggingIn ? 'در حال ورود...' : 'ورود / تغییر حساب'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/v1/admin/logout', { method: 'POST', credentials: 'include' });
                    window.location.href = '/';
                  }}
                  className="px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 font-bold flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>خروج</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : (
        /* SUPER_ADMIN FULL BIDIRECTIONAL RBAC MANAGEMENT */
        <div className="space-y-5">
          {/* Sub-Tabs Navigation */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-color)] pb-3">
            <button
              type="button"
              onClick={() => setRbacSubTab('by_target')}
              className={`px-4 py-2 rounded-xl font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                rbacSubTab === 'by_target'
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>نقش / کاربر ⟵ بخش‌ها</span>
            </button>

            <button
              type="button"
              onClick={() => setRbacSubTab('by_section')}
              className={`px-4 py-2 rounded-xl font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                rbacSubTab === 'by_section'
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)]'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>بخش ⟵ نقش‌ها و کاربران (معکوس)</span>
            </button>

            <button
              type="button"
              onClick={() => setRbacSubTab('roles_staff')}
              className={`px-4 py-2 rounded-xl font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                rbacSubTab === 'roles_staff'
                  ? 'bg-[var(--accent-primary)] text-[#F7F3EA]'
                  : 'bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>ساخت / حذف نقش و مدیریت همکاران</span>
            </button>
          </div>

          {/* ============================================================
              TAB 1: TARGET (ROLE / USER) -> SECTIONS
             ============================================================ */}
          {rbacSubTab === 'by_target' && snapshot && (
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">نوع انتخاب:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTargetType('ROLE')}
                        className={`px-3 py-2 rounded-xl font-bold cursor-pointer border ${
                          targetType === 'ROLE'
                            ? 'bg-[var(--accent-primary)] text-[#F7F3EA] border-[var(--accent-primary)]'
                            : 'bg-[var(--bg-main)] border-[var(--border-color)]'
                        }`}
                      >
                        بر اساس نقش
                      </button>
                      <button
                        type="button"
                        onClick={() => setTargetType('USER')}
                        className={`px-3 py-2 rounded-xl font-bold cursor-pointer border ${
                          targetType === 'USER'
                            ? 'bg-[var(--accent-primary)] text-[#F7F3EA] border-[var(--accent-primary)]'
                            : 'bg-[var(--bg-main)] border-[var(--border-color)]'
                        }`}
                      >
                        بر اساس همکار (استثنای کاربر)
                      </button>
                    </div>
                  </div>

                  {targetType === 'ROLE' ? (
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)] block">انتخاب نقش (SUPER_ADMIN همیشه کامل است):</span>
                      <select
                        value={selectedTargetId}
                        onChange={(e) => setSelectedTargetId(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold min-w-[240px]"
                      >
                        {snapshot.roles
                          .filter((r) => r.id !== 'SUPER_ADMIN')
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.label} ({r.id}) — {toPersianDigits(r.permissions.length)} بخش فعال
                            </option>
                          ))}
                      </select>
                    </label>
                  ) : (
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)] block">انتخاب همکار:</span>
                      <select
                        value={selectedTargetId}
                        onChange={(e) => setSelectedTargetId(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold min-w-[260px]"
                      >
                        {snapshot.staff.length === 0 ? (
                          <option value="">ابتدا همکار بسازید</option>
                        ) : (
                          snapshot.staff.map((u) => (
                            <option key={u.username} value={u.username}>
                              {u.displayName} (@{u.username}) — نقش: {roleLabelsMap[u.role] || u.role}
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || !selectedTargetId}
                    onClick={() => void handleResetTargetToDefault()}
                    className="px-3.5 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>بازنشانی به پیش‌فرض</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving || !selectedTargetId}
                    onClick={() => void handleSaveTargetPermissions()}
                    className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'در حال ذخیره...' : 'ذخیره سطح و انواع دسترسی'}</span>
                  </button>
                </div>
              </div>

              {targetType === 'USER' && snapshot.staff.length === 0 ? (
                <div className="p-6 text-center text-[var(--text-muted)]">
                  هیچ کاربر همکاری ثبت نشده است. از تب «ساخت و حذف نقش و مدیریت همکاران» ابتدا یک همکار ایجاد کنید.
                </div>
              ) : (
                <div className="space-y-5">
                  {snapshot.categories.map((cat) => {
                    const catSections = snapshot.sections.filter((s) => s.category === cat.id);
                    const effGrants =
                      targetType === 'ROLE'
                        ? snapshot.roles.find((r) => r.id === selectedTargetId)?.effectiveGrants
                        : snapshot.staff.find((u) => u.username === selectedTargetId)?.effectiveGrants;

                    return (
                      <div key={cat.id} className="space-y-2.5">
                        <h4 className="text-xs font-black text-[var(--accent-primary)] pb-1 border-b border-[var(--border-color)]">
                          {cat.labelFa}
                        </h4>
                        <div className="grid grid-cols-1 gap-2.5">
                          {catSections.map((sec) =>
                            renderPermissionMatrixRow(
                              sec.key,
                              sec.labelFa,
                              sec.descriptionFa,
                              targetDrafts[sec.key],
                              effGrants?.[sec.key],
                              (lvl) => updateDraftLevel(setTargetDrafts, sec.key, lvl),
                              (act) => toggleDraftAction(setTargetDrafts, sec.key, act),
                              () => setDraftInherit(setTargetDrafts, sec.key),
                              (exp) =>
                                setTargetDrafts((prev) => ({
                                  ...prev,
                                  [sec.key]: {
                                    ...(prev[sec.key] || { mode: 'SET', level: 'READ', actions: ['VIEW'], expiresAt: '' }),
                                    mode: 'SET',
                                    expiresAt: exp,
                                  },
                                })),
                              true
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ============================================================
              TAB 2: SECTION -> ROLES & USERS (REVERSE BIDIRECTIONAL)
             ============================================================ */}
          {rbacSubTab === 'by_section' && snapshot && (
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-[var(--border-color)]">
                <label className="space-y-1 flex-1 min-w-[260px] max-w-xl">
                  <span className="text-[11px] text-[var(--text-muted)] block">انتخاب بخش سیستم برای تعیین دسترسی نقش‌ها و کاربران:</span>
                  <select
                    value={selectedSectionKey}
                    onChange={(e) => setSelectedSectionKey(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-bold"
                  >
                    {snapshot.categories.map((cat) => (
                      <optgroup key={cat.id} label={cat.labelFa}>
                        {snapshot.sections
                          .filter((s) => s.category === cat.id)
                          .map((sec) => (
                            <option key={sec.key} value={sec.key}>
                              {sec.labelFa} ({sec.key})
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSectionAssignments()}
                  className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] text-[#F7F3EA] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'در حال ذخیره...' : 'ذخیره انتساب نقش‌ها و کاربران به این بخش'}</span>
                </button>
              </div>

              {activeSectionDef && (
                <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-black text-sm">{activeSectionDef.labelFa}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{activeSectionDef.descriptionFa}</div>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--accent-primary)]" dir="ltr">
                    {activeSectionDef.key}
                  </span>
                </div>
              )}

              {/* Roles for this Section */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-black text-[var(--accent-primary)]">دسترسی نقش‌ها به این بخش</h4>
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-[11px]">
                  <span className="font-bold">مدیر کل (SUPER_ADMIN)</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">همیشه دسترسی کامل (مشاهده، ویرایش، تایید، حذف)</span>
                </div>
                {snapshot.roles
                  .filter((r) => r.id !== 'SUPER_ADMIN')
                  .map((role) => {
                    const rowKey = `ROLE:${role.id}`;
                    return renderPermissionMatrixRow(
                      rowKey,
                      `${role.label} (${role.id})`,
                      role.desc || `${toPersianDigits(role.userCount)} همکار با این نقش`,
                      sectionDrafts[rowKey],
                      role.effectiveGrants?.[selectedSectionKey],
                      (lvl) => updateDraftLevel(setSectionDrafts, rowKey, lvl),
                      (act) => toggleDraftAction(setSectionDrafts, rowKey, act),
                      () => setDraftInherit(setSectionDrafts, rowKey),
                      (exp) =>
                        setSectionDrafts((prev) => ({
                          ...prev,
                          [rowKey]: {
                            ...(prev[rowKey] || { mode: 'SET', level: 'READ', actions: ['VIEW'], expiresAt: '' }),
                            mode: 'SET',
                            expiresAt: exp,
                          },
                        })),
                      true
                    );
                  })}
              </div>

              {/* Staff User Exceptions for this Section */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--border-color)]">
                <h4 className="text-xs font-black text-[var(--accent-primary)]">دسترسی اختصاصی همکاران (برخلاف یا افزوده بر نقش)</h4>
                {snapshot.staff.length === 0 ? (
                  <div className="text-[11px] text-[var(--text-muted)]">همکار مستقلی برای تنظیم استثنای فردی ثبت نشده است.</div>
                ) : (
                  snapshot.staff.map((u) => {
                    const rowKey = `USER:${u.username}`;
                    return renderPermissionMatrixRow(
                      rowKey,
                      `${u.displayName} (@${u.username})`,
                      `نقش پایه: ${roleLabelsMap[u.role] || u.role}`,
                      sectionDrafts[rowKey],
                      u.effectiveGrants?.[selectedSectionKey],
                      (lvl) => updateDraftLevel(setSectionDrafts, rowKey, lvl),
                      (act) => toggleDraftAction(setSectionDrafts, rowKey, act),
                      () => setDraftInherit(setSectionDrafts, rowKey),
                      (exp) =>
                        setSectionDrafts((prev) => ({
                          ...prev,
                          [rowKey]: {
                            ...(prev[rowKey] || { mode: 'SET', level: 'READ', actions: ['VIEW'], expiresAt: '' }),
                            mode: 'SET',
                            expiresAt: exp,
                          },
                        })),
                      true
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ============================================================
              TAB 3: CUSTOM ROLES CRUD + STAFF ACCOUNTS + ACCOUNT SWITCHER
             ============================================================ */}
          {rbacSubTab === 'roles_staff' && snapshot && (
            <div className="space-y-5">
              {/* Custom Roles Management */}
              <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
                <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
                  <Shield className="w-4 h-4 text-[var(--accent-primary)]" />
                  <h3 className="text-sm font-bold">ساخت و مدیریت نقش‌های سیستم ({toPersianDigits(snapshot.roles.length)})</h3>
                </div>

                {/* Create Custom Role Form */}
                <form
                  onSubmit={handleCreateCustomRole}
                  className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
                >
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">کد انگلیسی نقش (مثلاً ACCOUNTANT)</span>
                    <input
                      type="text"
                      required
                      value={newRoleId}
                      onChange={(e) => setNewRoleId(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                      placeholder="WAREHOUSE_OP"
                      dir="ltr"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">عنوان فارسی نقش</span>
                    <input
                      type="text"
                      required
                      value={newRoleLabel}
                      onChange={(e) => setNewRoleLabel(e.target.value)}
                      placeholder="اپراتور انبار و ارسال"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">توضیح کوتاه</span>
                    <input
                      type="text"
                      value={newRoleDesc}
                      onChange={(e) => setNewRoleDesc(e.target.value)}
                      placeholder="پیگیری سفارش‌ها و ثبت کد رهگیری"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[var(--text-muted)] block">الگوی اولیه دسترسی</span>
                    <select
                      value={newRolePreset}
                      onChange={(e) => setNewRolePreset(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                    >
                      <option value="EMPTY">بدون دسترسی اولیه (تنظیم دستی)</option>
                      <option value="ORDERS">عملیات سفارش و کاتالوگ (ویرایش)</option>
                      <option value="CONTENT">محتوا و پادکست (ویرایش)</option>
                      <option value="FINANCE">پرداخت و حاکمیت مالی (ویرایش)</option>
                    </select>
                  </label>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>ساخت نقش جدید</span>
                  </button>
                </form>

                {/* Roles Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {snapshot.roles.map((r) => (
                    <div key={r.id} className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] space-y-2.5">
                      {editingRoleId === r.id ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            aria-label={`نام نقش ${r.label}`}
value={editRoleLabel}
                            onChange={(e) => setEditRoleLabel(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                          />
                          <input
                            type="text"
                            aria-label={`توضیح نقش ${r.label}`}
value={editRoleDesc}
                            onChange={(e) => setEditRoleDesc(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveRoleMeta(r.id)}
                              className="px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] text-[#F7F3EA] font-bold cursor-pointer"
                            >
                              ذخیره
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRoleId(null)}
                              className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold cursor-pointer"
                            >
                              انصراف
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-black text-[var(--text-main)] flex items-center gap-2">
                                <span>{r.label}</span>
                                <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                                  {r.isBuiltin ? 'نقش استاندارد' : 'نقش سفارشی'}
                                </span>
                              </div>
                              <div className="font-mono text-[10px] text-[var(--accent-primary)] mt-0.5" dir="ltr">
                                {r.id}
                              </div>
                            </div>

                            {!r.isBuiltin && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRoleId(r.id);
                                    setEditRoleLabel(r.label);
                                    setEditRoleDesc(r.desc || '');
                                  }}
                                  className="p-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] hover:border-[var(--border-active)] cursor-pointer"
                                  title="ویرایش عنوان نقش"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeletingRoleId(r.id);
                                    setReassignRoleOnDelete('AUTHOR');
                                  }}
                                  className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500 border border-rose-500/30 cursor-pointer"
                                  title="حذف نقش سفارشی"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">{r.desc || 'بدون توضیح'}</p>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]/60 text-[11px]">
                            <span className="text-[var(--text-muted)]">
                              تعداد بخش مجاز: <strong className="text-[var(--text-main)]">{toPersianDigits(r.permissions.length)}</strong> • تعداد همکار: <strong className="text-[var(--text-main)]">{toPersianDigits(r.userCount)}</strong>
                            </span>
                            {r.id !== 'SUPER_ADMIN' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTargetType('ROLE');
                                  setSelectedTargetId(r.id);
                                  setRbacSubTab('by_target');
                                }}
                                className="text-[var(--accent-primary)] font-bold cursor-pointer hover:underline"
                              >
                                تنظیم دسترسی بخش‌ها ←
                              </button>
                            )}
                          </div>

                          {deletingRoleId === r.id && (
                            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-2">
                              <div className="font-bold text-rose-600 dark:text-rose-300">
                                تایید حذف نقش «{r.label}» — همکاران فعلی این نقش به کدام نقش منتقل شوند؟
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  aria-label={`نقش مقصد برای انتقال همکاران نقش ${r.label} در زمان حذف`}
value={reassignRoleOnDelete}
                                  onChange={(e) => setReassignRoleOnDelete(e.target.value)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                                >
                                  {snapshot.roles
                                    .filter((other) => other.id !== r.id && other.id !== 'SUPER_ADMIN')
                                    .map((other) => (
                                      <option key={other.id} value={other.id}>
                                        {other.label} ({other.id})
                                      </option>
                                    ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleConfirmDeleteRole(r.id)}
                                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                                >
                                  حذف قطعی نقش
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingRoleId(null)}
                                  className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold cursor-pointer"
                                >
                                  انصراف
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Staff List & Account Switcher */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-8 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
                    <Users className="w-4 h-4 text-[var(--accent-primary)]" />
                    <h3 className="text-sm font-bold">اعضای تیم و همکاران ({toPersianDigits(snapshot.staff.length)})</h3>
                  </div>

                  <form
                    onSubmit={handleCreateStaff}
                    className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
                  >
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)] block">نام کاربری (انگلیسی)</span>
                      <input
                        type="text"
                        required
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        placeholder="sara.editor"
                        dir="ltr"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)] block">نام نمایشی</span>
                      <input
                        type="text"
                        required
                        value={newDisplayName}
                        onChange={(e) => setNewDisplayName(e.target.value)}
                        placeholder="سارا کریمی"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)] block">نقش</span>
                      <select
                        value={newStaffRole}
                        onChange={(e) => setNewStaffRole(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                      >
                        {snapshot.roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label} ({r.id})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-[var(--text-muted)] block">رمز عبور (حداقل ۸ کاراکتر)</span>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        dir="ltr"
                        placeholder="••••••••"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={creatingStaff}
                      className="px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{creatingStaff ? 'در حال ثبت...' : 'افزودن همکار'}</span>
                    </button>
                  </form>

                  {snapshot.staff.length === 0 ? (
                    <div className="p-6 text-center text-[var(--text-muted)]">
                      هنوز همکاری تعریف نشده است. می‌توانید حساب‌های جدید بسازید و هر نقش یا دسترسی اختصاصی را به آن‌ها بدهید.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {snapshot.staff.map((u) => (
                        <div
                          key={u.id}
                          className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <div className="font-bold flex items-center gap-2">
                              <span>{u.displayName}</span>
                              <span className="font-mono text-[11px] text-[var(--text-muted)]" dir="ltr">@{u.username}</span>
                              {u.overrideCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px]">
                                  {toPersianDigits(u.overrideCount)} دسترسی اختصاصی
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                              {toPersianDigits(u.permissions.length)} بخش مجاز • آخرین ورود:{' '}
                              {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('fa-IR') : 'هنوز وارد نشده'}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setTargetType('USER');
                                setSelectedTargetId(u.username);
                                setRbacSubTab('by_target');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold hover:border-[var(--border-active)] cursor-pointer"
                            >
                              تنظیم بخش‌های این فرد
                            </button>
                            <select
                              aria-label={`نقش دسترسی کاربر ${u.username}`}
value={u.role}
                              onChange={(e) => void handleChangeStaffRole(u, e.target.value)}
                              className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                            >
                              {snapshot.roles.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => void handleToggleActive(u)}
                              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                                u.active
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-500'
                              }`}
                            >
                              {u.active ? 'فعال' : 'غیرفعال'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteStaff(u)}
                              className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500 cursor-pointer"
                              title="حذف حساب"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
                    <KeyRound className="w-4 h-4 text-[var(--accent-primary)]" />
                    <h3 className="text-sm font-bold">ورود با حساب همکار / تغییر کاربر</h3>
                  </div>
                  <form onSubmit={handleStaffSwitchLogin} className="space-y-3">
                    <label className="space-y-1 block">
                      <span className="text-[11px] text-[var(--text-muted)] block">نام کاربری</span>
                      <input
                        type="text"
                        required
                        value={loginUser}
                        onChange={(e) => setLoginUser(e.target.value)}
                        dir="ltr"
                        placeholder="admin or sara.editor"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="text-[11px] text-[var(--text-muted)] block">رمز عبور</span>
                      <input
                        type="password"
                        required
                        value={loginPass}
                        onChange={(e) => setLoginPass(e.target.value)}
                        dir="ltr"
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] font-mono"
                      />
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={loggingIn}
                        className="flex-1 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{loggingIn ? 'در حال ورود...' : 'ورود / تغییر حساب'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch('/api/v1/admin/logout', { method: 'POST', credentials: 'include' });
                          window.location.href = '/';
                        }}
                        className="px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>خروج</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
