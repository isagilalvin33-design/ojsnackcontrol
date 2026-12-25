import React, { useMemo, useState } from 'react';
import { Branch, UserProfile } from '../../types';
import { db } from '../../lib/db';
import { Plus, Edit2, Store, MapPin, Phone, User, Users, UserPlus, Search } from 'lucide-react';

interface BranchesTabProps {
  branches: Branch[];
  sellers: UserProfile[];
  onRefresh: () => void;
}

export const BranchesTab: React.FC<BranchesTabProps> = ({ branches, sellers, onRefresh }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [assignmentBranch, setAssignmentBranch] = useState<Branch | null>(null);
  const [selectedSellerIds, setSelectedSellerIds] = useState<string[]>([]);
  const [assignmentError, setAssignmentError] = useState('');
  const [isSavingAssignments, setIsSavingAssignments] = useState(false);
  const [isSavingBranch, setIsSavingBranch] = useState(false);
  const [branchSearch, setBranchSearch] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [statusIsError, setStatusIsError] = useState(false);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [location, setLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [managerName, setManagerName] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const filteredBranches = useMemo(() => {
    const query = branchSearch.trim().toLowerCase();
    if (!query) return branches;
    return branches.filter(branch =>
      [branch.name, branch.code, branch.location, branch.manager_name || '']
        .some(value => value.toLowerCase().includes(query))
    );
  }, [branches, branchSearch]);
  const activeBranchCount = branches.filter(branch => branch.is_active).length;

  const openCreateModal = () => {
    setEditingBranch(null);
    setName('');
    setCode(`KLA-0${branches.length + 1}`);
    setLocation('');
    setPhone('+256 ');
    setManagerName('');
    setIsActive(true);
    setErrorMsg('');
    setModalOpen(true);
  };

  const openEditModal = (branch: Branch) => {
    setEditingBranch(branch);
    setName(branch.name);
    setCode(branch.code);
    setLocation(branch.location);
    setPhone(branch.phone);
    setManagerName(branch.manager_name || '');
    setIsActive(branch.is_active);
    setErrorMsg('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!name.trim() || !code.trim() || !location.trim()) {
      setErrorMsg('Name, Code, and Location are required fields');
      return;
    }

    setIsSavingBranch(true);
    try {
      if (editingBranch) {
        await db.updateBranch(editingBranch.id, {
          name: name.trim(),
          code: code.trim().toUpperCase(),
          location: location.trim(),
          phone: phone.trim(),
          manager_name: managerName.trim() || undefined,
          is_active: isActive,
        });
      } else {
        await db.createBranch({
          name: name.trim(),
          code: code.trim().toUpperCase(),
          location: location.trim(),
          phone: phone.trim(),
          manager_name: managerName.trim() || undefined,
          is_active: isActive,
        });
      }
      setModalOpen(false);
      setStatusIsError(false);
      setStatusMessage(editingBranch ? `${name.trim()} branch details were updated.` : `${name.trim()} branch was created and inventory initialized.`);
      await onRefresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Operation failed';
      setErrorMsg(message.includes('duplicate key') || message.includes('branches_code')
        ? 'That branch code is already in use. Choose a unique code.'
        : message);
    } finally {
      setIsSavingBranch(false);
    }
  };

  const toggleBranchStatus = async (branch: Branch) => {
    if (branch.is_active && !window.confirm(`Deactivate ${branch.name}? Sales and inventory history will be preserved.`)) {
      return;
    }
    try {
      await db.updateBranch(branch.id, { is_active: !branch.is_active });
      setStatusIsError(false);
      setStatusMessage(`${branch.name} is now ${branch.is_active ? 'inactive' : 'active'}.`);
      await onRefresh();
    } catch (err) {
      setStatusIsError(true);
      setStatusMessage(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const openAssignmentModal = (branch: Branch) => {
    setAssignmentBranch(branch);
    setSelectedSellerIds(
      sellers
        .filter(seller => seller.role === 'seller' && (seller.assigned_branch_ids || []).includes(branch.id))
        .map(seller => seller.id)
    );
    setAssignmentError('');
  };

  const toggleSellerAssignment = (sellerId: string) => {
    setSelectedSellerIds(current =>
      current.includes(sellerId)
        ? current.filter(id => id !== sellerId)
        : [...current, sellerId]
    );
  };

  const saveSellerAssignments = async () => {
    if (!assignmentBranch) return;
    setIsSavingAssignments(true);
    setAssignmentError('');
    try {
      await db.assignSellersToBranch(assignmentBranch.id, selectedSellerIds);
      setStatusIsError(false);
      setStatusMessage(`Seller assignments for ${assignmentBranch.name} were updated.`);
      setAssignmentBranch(null);
      onRefresh();
    } catch (err: any) {
      setAssignmentError(err.message || 'Could not update branch assignments');
    } finally {
      setIsSavingAssignments(false);
    }
  };

  return (
    <div className="space-y-6">
      {statusMessage && (
        <div role={statusIsError ? 'alert' : 'status'} className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${statusIsError ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
          <span>{statusMessage}</span>
          <button onClick={() => setStatusMessage('')} className="ml-3 font-bold" aria-label="Dismiss notification">×</button>
        </div>
      )}
      <div className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Locations</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">Branches</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Manage shop locations, contact details, and cashier access. Archived branches keep their sales and stock history.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2"
        >
          <Plus className="w-4 h-4" />
          <span>Add branch</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold text-slate-500">Total branches</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{branches.length}</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="text-xs font-semibold text-emerald-800">Open for sales</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-900">{activeBranchCount}</div>
        </div>
        <div className="col-span-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:col-span-1">
          <div className="text-xs font-semibold text-slate-500">Archived</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-700">{branches.length - activeBranchCount}</div>
        </div>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={branchSearch}
          onChange={event => setBranchSearch(event.target.value)}
          placeholder="Search branches by name, code, location, or manager"
          aria-label="Search branches"
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
        />
      </div>

      {filteredBranches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Store className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            {branches.length === 0 ? 'No branches yet' : 'No branches match your search'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {branches.length === 0
              ? 'Add your first shop location to start organizing inventory and staff access.'
              : 'Try a different name, branch code, location, or manager.'}
          </p>
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filteredBranches.map(branch => {
          const assignedSellers = sellers.filter(s =>
            (s.assigned_branch_ids || []).includes(branch.id)
          );

          return (
            <div
              key={branch.id}
              className={`bg-white border rounded-2xl p-5 shadow-xs flex flex-col justify-between transition-all hover:shadow-sm ${
                branch.is_active ? 'border-slate-200/90' : 'border-slate-200/60 bg-slate-50/50 opacity-80'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                      <Store className="w-5 h-5 text-slate-700" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900 leading-tight">{branch.name}</h2>
                      <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded mt-1 inline-block">
                        {branch.code}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border cursor-pointer transition-colors ${
                      branch.is_active
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {branch.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <div className="mt-4 space-y-2.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-700">{branch.location}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="font-mono text-slate-800">{branch.phone}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>Manager: <strong className="text-slate-800">{branch.manager_name || 'Unassigned'}</strong></span>
                  </div>
                </div>

                <div className="mt-4 pt-3.5 border-t border-slate-100 text-xs">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                    <Users className="w-3.5 h-3.5" />
                    <span>Assigned Cashiers ({assignedSellers.length}):</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {assignedSellers.length === 0 ? (
                      <span className="text-slate-400 text-xs italic">No cashier assigned</span>
                    ) : (
                      assignedSellers.map(s => (
                        <span
                          key={s.id}
                          className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold"
                        >
                          {s.full_name}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                <button
                  onClick={() => openAssignmentModal(branch)}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Assign Sellers</span>
                </button>
                <button
                  onClick={() => openEditModal(branch)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Branch</span>
                </button>
                <button
                  onClick={() => toggleBranchStatus(branch)}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition-colors ${branch.is_active ? 'bg-rose-50 text-rose-700 hover:bg-rose-100' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'}`}
                >
                  {branch.is_active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Branch Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                {editingBranch ? 'Edit Branch Location' : 'Add New Retail Branch'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Branch Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Entebbe Road Branch"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Branch Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={e => setCode(e.target.value)}
                    placeholder="e.g. ENT-05"
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 uppercase font-mono text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+256 700 000 000"
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Physical Location / Address *
                </label>
                <input
                  type="text"
                  required
                  value={location}
                  onChange={e => setLocation(e.target.value)}
                  placeholder="e.g. Freedom City Mall, Namasuba, Entebbe Rd"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Branch Manager Name
                </label>
                <input
                  type="text"
                  value={managerName}
                  onChange={e => setManagerName(e.target.value)}
                  placeholder="e.g. Florence Nabukenya"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="activeBranchCheck"
                  checked={isActive}
                  onChange={e => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded text-slate-900 focus:ring-slate-900 cursor-pointer"
                />
                <label htmlFor="activeBranchCheck" className="text-xs text-slate-700 font-medium cursor-pointer">
                  Branch is currently open and active for sales
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingBranch}
                  className="px-4 py-2.5 text-xs font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors shadow-xs cursor-pointer disabled:opacity-60"
                >
                {isSavingBranch ? 'Saving…' : editingBranch ? 'Update Branch' : 'Create Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {assignmentBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900">Assign Sellers</h2>
                <p className="mt-1 text-xs text-slate-500">{assignmentBranch.name} ({assignmentBranch.code})</p>
              </div>
              <button
                onClick={() => setAssignmentBranch(null)}
                className="min-h-10 min-w-10 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center font-bold"
                aria-label="Close seller assignments"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              {assignmentError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
                  {assignmentError}
                </div>
              )}
              <p className="text-xs text-slate-600">
                Select the active seller accounts authorized to make sales at this branch.
              </p>
              <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-xl max-h-64 overflow-y-auto">
                {sellers.filter(seller => seller.role === 'seller' && seller.is_active).length === 0 ? (
                  <p className="text-xs text-slate-500">No active seller accounts yet. Add one under Staff &amp; Branch Access.</p>
                ) : (
                  sellers
                    .filter(seller => seller.role === 'seller' && seller.is_active)
                    .map(seller => (
                      <label key={seller.id} className="flex min-h-11 items-center gap-3 px-2 text-sm text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedSellerIds.includes(seller.id)}
                          onChange={() => toggleSellerAssignment(seller.id)}
                          className="w-4 h-4 rounded text-slate-900 focus:ring-slate-900 cursor-pointer"
                        />
                        <span className="font-semibold">{seller.full_name}</span>
                        <span className="ml-auto text-xs text-slate-500">{seller.email}</span>
                      </label>
                    ))
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setAssignmentBranch(null)}
                  className="px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveSellerAssignments}
                  disabled={isSavingAssignments}
                  className="px-4 py-2.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-xl"
                >
                  {isSavingAssignments ? 'Saving…' : 'Save Assignments'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
