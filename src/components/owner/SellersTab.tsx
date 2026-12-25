import React, { useMemo, useState } from 'react';
import { Activity, KeyRound, Plus, Search, Shield, Store, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/db';
import { formatDate } from '../../lib/formatters';
import { AuditLog, Branch, UserProfile, UserRole } from '../../types';

interface SellersTabProps {
  sellers: UserProfile[];
  branches: Branch[];
  onRefresh: () => void | Promise<void>;
  currentUserId?: string;
  currentUser: UserProfile | null;
}

export const SellersTab: React.FC<SellersTabProps> = ({
  sellers,
  branches,
  onRefresh,
  currentUserId,
  currentUser,
}) => {
  const { resetPassword } = useAuth();
  const isOwner = currentUser?.role === 'owner';
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [activityUser, setActivityUser] = useState<UserProfile | null>(null);
  const [activityLogs, setActivityLogs] = useState<AuditLog[]>([]);
  const [isLoadingActivity, setIsLoadingActivity] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [notice, setNotice] = useState('');
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [error, setError] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('seller');
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return sellers.filter(user => {
      const matchesSearch = !query ||
        [user.full_name, user.email, user.phone || ''].some(value => value.toLowerCase().includes(query));
      return matchesSearch && (roleFilter === 'all' || user.role === roleFilter);
    });
  }, [sellers, search, roleFilter]);

  const openCreate = () => {
    setEditingUser(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setRole('seller');
    setBranchIds([]);
    setIsActive(true);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (user: UserProfile) => {
    setEditingUser(user);
    setFullName(user.full_name);
    setEmail(user.email);
    setPhone(user.phone || '');
    setRole(user.role);
    setBranchIds(user.assigned_branch_ids || []);
    setIsActive(user.is_active);
    setError('');
    setModalOpen(true);
  };

  const toggleBranch = (branchId: string) => {
    setBranchIds(current => current.includes(branchId)
      ? current.filter(id => id !== branchId)
      : [...current, branchId]);
  };

  const saveUser = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!currentUser || fullName.trim().length < 2) {
      setError('Enter the staff member’s full name.');
      return;
    }
    if (!editingUser && !email.trim()) {
      setError('Enter the email of an existing Supabase Auth account.');
      return;
    }
    if (role !== 'owner' && branchIds.length === 0) {
      setError('Assign at least one active branch to this account.');
      return;
    }
    if (editingUser && editingUser.id === currentUserId) {
      setError('You cannot change your own account access.');
      return;
    }
    if (role === 'owner' && !isOwner) {
      setError('Only an owner can create or promote an owner account.');
      return;
    }
    if (role === 'admin' && !isOwner) {
      setError('Only an owner can create or promote an administrator.');
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        await db.updateSeller(editingUser.id, {
          full_name: fullName.trim(),
          phone: phone.trim() || undefined,
          role,
          is_active: isActive,
        }, role === 'owner' ? [] : branchIds);
        setNoticeIsError(false);
        setNotice(`Updated access for ${fullName.trim()}.`);
      } else {
        await db.createSeller({
          email: email.trim().toLowerCase(),
          full_name: fullName.trim(),
          phone: phone.trim() || undefined,
          role,
          is_active: isActive,
        }, role === 'owner' ? [] : branchIds);
        setNoticeIsError(false);
        setNotice(`Linked ${email.trim()} to the ${role} role. They can sign in after confirming their Supabase Auth email.`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this staff account.');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (user: UserProfile, nextStatus: boolean) => {
    if (user.role === 'owner' || user.id === currentUserId) return;
    if (user.is_active && !window.confirm(`Deactivate ${user.full_name}? Their business history will be preserved.`)) return;
    try {
      await db.updateSeller(user.id, { is_active: nextStatus });
      setNoticeIsError(false);
      setNotice(`${user.full_name} is now ${nextStatus ? 'active' : 'deactivated'}.`);
      await onRefresh();
    } catch (statusError) {
      setNoticeIsError(true);
      setNotice(statusError instanceof Error ? statusError.message : 'Could not update account status.');
    }
  };

  const sendPasswordReset = async (user: UserProfile) => {
    try {
      await resetPassword(user.email);
      setNoticeIsError(false);
      setNotice(`If ${user.email} is registered, Supabase will email a password reset link.`);
    } catch (resetError) {
      setNoticeIsError(true);
      setNotice(resetError instanceof Error ? resetError.message : 'Could not send a password reset email.');
    }
  };

  const viewActivity = async (user: UserProfile) => {
    setActivityUser(user);
    setActivityLogs([]);
    setIsLoadingActivity(true);
    try {
      const logs = await db.getAuditLogs();
      setActivityLogs(logs.filter(log => log.performed_by === user.id));
    } catch (activityError) {
      setNoticeIsError(true);
      setNotice(activityError instanceof Error ? activityError.message : 'Could not load user activity.');
    } finally {
      setIsLoadingActivity(false);
    }
  };

  const canEdit = (user: UserProfile) =>
    user.id !== currentUserId && user.role !== 'owner' &&
    (isOwner || user.role === 'seller');

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">People &amp; access</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">Staff management</h1>
          <p className="mt-1 text-sm text-slate-600">Manage Supabase Auth accounts, authorized roles, branches, and account status.</p>
        </div>
        <button onClick={openCreate} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800">
          <Plus className="h-4 w-4" />
          Add user
        </button>
      </header>

      {notice && (
        <div role={noticeIsError ? 'alert' : 'status'} className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${noticeIsError ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
          <span>{notice}</span>
          <button onClick={() => setNotice('')} className="ml-3 font-bold" aria-label="Dismiss notification">×</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Accounts you can manage</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{sellers.length}</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="text-xs font-semibold text-emerald-800">Active</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-900">{sellers.filter(user => user.is_active).length}</div>
        </div>
        <div className="col-span-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:col-span-1">
          <div className="text-xs font-semibold text-slate-500">Administrators</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-800">{sellers.filter(user => user.role === 'admin').length}</div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <label className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search name, email, or phone"
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
          />
        </label>
        <select value={roleFilter} onChange={event => setRoleFilter(event.target.value as 'all' | UserRole)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium">
          <option value="all">All roles</option>
          {isOwner && <option value="owner">Owner</option>}
          <option value="admin">Administrator</option>
          <option value="seller">Seller / cashier</option>
        </select>
      </div>

      {filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <UserRound className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-3 font-bold text-slate-900">No matching staff accounts</h2>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredUsers.map(user => {
            const assignedBranches = user.role === 'owner'
              ? branches
              : branches.filter(branch => (user.assigned_branch_ids || []).includes(branch.id));
            return (
              <article key={user.id} className={`rounded-2xl border bg-white p-5 shadow-sm ${user.is_active ? 'border-slate-200' : 'border-slate-200 opacity-75'}`}>
                <div className="flex items-start gap-3">
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-black ${user.role === 'owner' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-white'}`}>
                    {user.full_name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-bold text-slate-900">{user.full_name}</h2>
                    <p className="truncate font-mono text-[11px] text-slate-500">{user.email}</p>
                  </div>
                  <span className={`rounded px-2 py-1 text-[10px] font-bold uppercase ${user.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                    {user.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-2 text-xs text-slate-600">
                  <Shield className="h-4 w-4 text-slate-400" />
                  <span className="font-semibold capitalize">{user.role === 'admin' ? 'Administrator' : user.role === 'seller' ? 'Seller / cashier' : 'Owner'}</span>
                </div>
                <div className="mt-2 flex items-start gap-2 text-xs text-slate-600">
                  <Store className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <span>{user.role === 'owner' ? 'All active branches' : assignedBranches.map(branch => branch.name).join(', ') || 'No branch assigned'}</span>
                </div>
                <p className="mt-3 text-[11px] text-slate-400">Added {formatDate(user.created_at)}</p>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                  {canEdit(user) && (
                    <button onClick={() => openEdit(user)} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">
                      Edit access
                    </button>
                  )}
                  {user.role !== 'owner' && user.id !== currentUserId && (
                    <>
                      <button onClick={() => void sendPasswordReset(user)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">
                        <KeyRound className="h-3.5 w-3.5" />
                        Reset password
                      </button>
                      <button onClick={() => void viewActivity(user)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">
                        <Activity className="h-3.5 w-3.5" />
                        Activity
                      </button>
                      {canEdit(user) && (
                        <button onClick={() => void changeStatus(user, !user.is_active)} className={`rounded-lg px-3 py-2 text-xs font-bold ${user.is_active ? 'bg-rose-50 text-rose-700 hover:bg-rose-100' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'}`}>
                          {user.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <section role="dialog" aria-modal="true" aria-labelledby="staff-form-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 id="staff-form-title" className="font-bold text-slate-900">{editingUser ? `Edit ${editingUser.full_name}` : 'Add staff profile'}</h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">×</button>
            </header>
            <form onSubmit={saveUser} className="space-y-4 p-6">
              {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}
              <label className="block text-xs font-bold text-slate-700">
                Full name
                <input required minLength={2} value={fullName} onChange={event => setFullName(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm font-normal text-slate-900" />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Supabase Auth email
                  <input required type="email" disabled={Boolean(editingUser)} value={email} onChange={event => setEmail(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm font-normal text-slate-900 disabled:bg-slate-100" />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Phone number
                  <input type="tel" value={phone} onChange={event => setPhone(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm font-normal text-slate-900" />
                </label>
              </div>

              <label className="block text-xs font-bold text-slate-700">
                Role
                <select value={role} onChange={event => setRole(event.target.value as UserRole)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900">
                  <option value="seller">Seller / cashier</option>
                  {isOwner && <option value="admin">Administrator</option>}
                  {isOwner && <option value="owner">Owner</option>}
                </select>
              </label>

              {!editingUser && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  First create this login in Supabase Authentication → Users and confirm its email. Then enter the same email here to assign the staff role and branches. This form never handles or stores passwords.
                </p>
              )}

              {role !== 'owner' && (
                <fieldset>
                  <legend className="text-xs font-bold text-slate-800">Authorized branches</legend>
                  <p className="mb-2 mt-1 text-[11px] text-slate-500">Select every branch this account may access.</p>
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
                    {branches.filter(branch => branch.is_active).map(branch => (
                      <label key={branch.id} className="flex min-h-10 items-center gap-3 text-sm text-slate-800">
                        <input type="checkbox" checked={branchIds.includes(branch.id)} onChange={() => toggleBranch(branch.id)} />
                        <span className="font-semibold">{branch.name}</span>
                        <span className="ml-auto font-mono text-xs text-slate-500">{branch.code}</span>
                      </label>
                    ))}
                    {branches.every(branch => !branch.is_active) && <p className="text-xs text-slate-500">Create an active branch before assigning staff.</p>}
                  </div>
                </fieldset>
              )}

              <label className="flex min-h-10 items-center gap-2 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={isActive} onChange={event => setIsActive(event.target.checked)} />
                Account is active
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60">
                  {saving ? 'Saving…' : editingUser ? 'Save changes' : 'Link staff profile'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {activityUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="staff-activity-title" className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 id="staff-activity-title" className="font-bold text-slate-900">User activity</h2>
                <p className="mt-1 text-xs text-slate-500">{activityUser.full_name}</p>
              </div>
              <button onClick={() => setActivityUser(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close activity">×</button>
            </div>
            {isLoadingActivity ? (
              <p className="py-8 text-center text-sm text-slate-500">Loading activity…</p>
            ) : activityLogs.length ? (
              <ul className="mt-4 divide-y divide-slate-100">
                {activityLogs.map(log => (
                  <li key={log.id} className="py-3">
                    <div className="text-sm font-semibold text-slate-800">{log.action.replaceAll('_', ' ')}</div>
                    <p className="mt-1 text-xs text-slate-600">{log.details}</p>
                    <time className="mt-1 block text-[11px] text-slate-400">{formatDate(log.created_at)}</time>
                  </li>
                ))}
              </ul>
            ) : <p className="py-8 text-center text-sm text-slate-500">No activity records are available for this account.</p>}
          </section>
        </div>
      )}

    </div>
  );
};
