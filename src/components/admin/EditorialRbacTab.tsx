import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { toPersianDigits } from '../../utils/supportChatStore';

type AdminRole = 'SUPER_ADMIN' | 'PUBLISHER' | 'EDITOR' | 'AUTHOR';

interface StaffUserItem {
  id: string;
  username: string;
  displayName: string;
  role: AdminRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

interface RoleDef {
  id: AdminRole;
  label: string;
  desc: string;
}

const ROLE_LABELS: Record<AdminRole, string> = {
  SUPER_ADMIN: 'مدیر کل',
  PUBLISHER: 'ناشر / سردبیر',
  EDITOR: 'ویراستار',
  AUTHOR: 'نویسنده',
};

export const EditorialRbacTab: React.FC = () => {
  const [actor, setActor] = useState<{ username: string; displayName: string; role: AdminRole } | null>(null);
  const [staff, setStaff] = useState<StaffUserItem[]>([]);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // New staff form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('AUTHOR');
  const [newPassword, setNewPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Switch/login staff modal form
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const meRes = await fetch('/api/v1/admin/me', { credentials: 'include' });
      const meData = await meRes.json().catch(() => null);
      if (meRes.ok && meData?.actor) {
        setActor(meData.actor);
      }

      const staffRes = await fetch('/api/v1/admin/staff', { credentials: 'include' });
      const staffData = await staffRes.json().catch(() => null);
      if (staffRes.ok && staffData) {
        setStaff(Array.isArray(staffData.staff) ? staffData.staff : []);
        setRoles(Array.isArray(staffData.roles) ? staffData.roles : []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          username: newUsername,
          displayName: newDisplayName,
          role: newRole,
          password: newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ ok: false, text: data?.error || 'خطا در ایجاد حساب همکار تحریریه.' });
        return;
      }
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNotice({ ok: true, text: `حساب «${data.user.displayName}» با نقش ${ROLE_LABELS[data.user.role as AdminRole] || data.user.role} ایجاد شد.` });
      await loadData();
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (user: StaffUserItem) => {
    const res = await fetch(`/api/v1/admin/staff/${encodeURIComponent(user.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ active: !user.active }),
    });
    if (res.ok) {
      setNotice({ ok: true, text: `وضعیت دسترسی «${user.displayName}» به‌روزرسانی شد.` });
      await loadData();
    }
  };

  const handleChangeRole = async (user: StaffUserItem, role: AdminRole) => {
    const res = await fetch(`/api/v1/admin/staff/${encodeURIComponent(user.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      setNotice({ ok: true, text: `نقش «${user.displayName}» به ${ROLE_LABELS[role]} تغییر یافت.` });
      await loadData();
    }
  };

  const handleDeleteStaff = async (user: StaffUserItem) => {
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
      setNotice({ ok: true, text: `ورود موفق با حساب «${data.actor?.displayName}» (${ROLE_LABELS[data.actor?.role as AdminRole] || data.actor?.role}).` });
      window.location.reload();
    } finally {
      setLoggingIn(false);
    }
  };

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
              سطح دسترسی تاییدشده از کوکی امضاشده سرور:{' '}
              <span className="font-bold text-[var(--accent-primary)]">
                {actor ? `${ROLE_LABELS[actor.role] || actor.role} (${actor.role})` : 'نامشخص'}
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

      {/* Role Permissions Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {(roles.length > 0
          ? roles
          : [
              { id: 'SUPER_ADMIN' as AdminRole, label: 'مدیر کل (Super Admin)', desc: 'دسترسی کامل به بودجه، کلیدهای امنیتی، تنظیمات، تیم و انتشار' },
              { id: 'PUBLISHER' as AdminRole, label: 'ناشر / سردبیر (Publisher)', desc: 'انتشار نهایی، زمان‌بندی، بازگشت نسخه، انتشار یوتیوب و RSS' },
              { id: 'EDITOR' as AdminRole, label: 'ویراستار (Editor)', desc: 'بازبینی و تایید اسکریپت، صوت و ویدئو و اجرای تولید TTS' },
              { id: 'AUTHOR' as AdminRole, label: 'نویسنده (Author)', desc: 'ویرایش متن بخش‌ها، یادداشت‌های برنامه و ارسال برای بازبینی' },
            ]
        ).map((r) => (
          <div key={r.id} className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1.5">
            <div className="font-black text-[var(--text-main)]">{r.label}</div>
            <div className="font-mono text-[10px] text-[var(--accent-primary)]" dir="ltr">{r.id}</div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">{r.desc}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Staff List & Create Account (SUPER_ADMIN) */}
        <div className="lg:col-span-8 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--accent-primary)]" />
              <h3 className="text-sm font-bold">اعضای تیم تحریریه و تولید رسانه ({toPersianDigits(staff.length)})</h3>
            </div>
          </div>

          {actor?.role !== 'SUPER_ADMIN' ? (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300">
              تنها «مدیر کل (SUPER_ADMIN)» مجاز به مشاهده و مدیریت لیست همکاران تحریریه است.
            </div>
          ) : (
            <>
              <form onSubmit={handleCreateStaff} className="p-4 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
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
                  <span className="text-[11px] text-[var(--text-muted)] block">نقش تحریریه</span>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as AdminRole)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                  >
                    <option value="AUTHOR">نویسنده (AUTHOR)</option>
                    <option value="EDITOR">ویراستار (EDITOR)</option>
                    <option value="PUBLISHER">ناشر (PUBLISHER)</option>
                    <option value="SUPER_ADMIN">مدیر کل (SUPER_ADMIN)</option>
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
                  disabled={creating}
                  className="px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[#F7F3EA] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creating ? 'در حال ثبت...' : 'افزودن همکار'}</span>
                </button>
              </form>

              {staff.length === 0 ? (
                <div className="p-6 text-center text-[var(--text-muted)]">
                  هنوز همکار تحریریه‌ای تعریف نشده است. می‌توانید حساب‌های نویسنده، ویراستار و ناشر ایجاد کنید.
                </div>
              ) : (
                <div className="space-y-2">
                  {staff.map((u) => (
                    <div
                      key={u.id}
                      className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold flex items-center gap-2">
                          <span>{u.displayName}</span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]" dir="ltr">@{u.username}</span>
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                          آخرین ورود: {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('fa-IR') : 'هنوز وارد نشده'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={u.role}
                          onChange={(e) => void handleChangeRole(u, e.target.value as AdminRole)}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] font-bold"
                        >
                          <option value="AUTHOR">نویسنده</option>
                          <option value="EDITOR">ویراستار</option>
                          <option value="PUBLISHER">ناشر / سردبیر</option>
                          <option value="SUPER_ADMIN">مدیر کل</option>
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
            </>
          )}
        </div>

        {/* Staff Account Switcher / Re-Auth */}
        <div className="lg:col-span-4 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
            <KeyRound className="w-4 h-4 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-bold">ورود با حساب تحریریه / تغییر کاربر</h3>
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
  );
};
