import React, { useState } from 'react';
import { Expense, Branch, ExpenseCategory } from '../../types';
import { db } from '../../lib/db';
import { useAuth } from '../../context/AuthContext';
import { formatUGX, formatDate, EXPENSE_CATEGORY_LABELS } from '../../lib/formatters';
import { Plus, Trash2, Receipt, Filter, Wallet, Building2, Zap, Package, Truck, Coffee, Wrench } from 'lucide-react';

interface ExpensesTabProps {
  expenses: Expense[];
  branches: Branch[];
  onRefresh: () => void;
}

export const ExpensesTab: React.FC<ExpensesTabProps> = ({ expenses, branches, onRefresh }) => {
  const { currentUser } = useAuth();
  const isOwner = currentUser?.role === 'owner';
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');

  // Form State
  const [branchId, setBranchId] = useState<string>(''); // empty string = Central/HQ
  const [category, setCategory] = useState<ExpenseCategory>('packaging');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number>(50000);
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [receiptNumber, setReceiptNumber] = useState('');
  const [formError, setFormError] = useState('');

  const openAddModal = () => {
    setBranchId(branches[0]?.id || '');
    setCategory('packaging');
    setDescription('');
    setAmount(50000);
    setDate(new Date().toISOString().slice(0, 10));
    setReceiptNumber('');
    setFormError('');
    setModalOpen(true);
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || amount <= 0) {
      setFormError('Please enter a description and positive amount');
      return;
    }
    if (!currentUser) {
      setFormError('Your authenticated account could not be verified. Sign in again and retry.');
      return;
    }

    try {
      await db.createExpense({
        branchId: branchId ? branchId : null,
        category,
        description: description.trim(),
        amount: Number(amount),
        recordedBy: currentUser.id,
        date,
        receiptNumber: receiptNumber.trim() || undefined,
      });

      setModalOpen(false);
      onRefresh();
    } catch (err: any) {
      setFormError(err.message || 'Failed to record expense');
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (!isOwner || !window.confirm('Delete this recorded operating expense voucher?')) return;
    try {
      await db.deleteExpense(id);
      onRefresh();
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not delete the expense record.');
    }
  };

  // Filter expenses
  const filteredExpenses = expenses.filter(e => {
    const matchesBranch =
      selectedBranchFilter === 'all' ||
      (selectedBranchFilter === 'hq' ? !e.branch_id : e.branch_id === selectedBranchFilter);
    const matchesCategory = selectedCategoryFilter === 'all' || e.category === selectedCategoryFilter;
    return matchesBranch && matchesCategory;
  });

  const totalFilteredExpense = filteredExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Operating Expenses Ledger
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Record shop rents, Umeme electricity, NWSC water, takeaway packaging bags, and logistics to deduct from gross profits
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors shadow-xs shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Record Expense</span>
        </button>
      </div>

      {/* Filter and summary banner */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 p-5 bg-white border border-slate-200/90 rounded-2xl shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedBranchFilter}
            onChange={e => setSelectedBranchFilter(e.target.value)}
            className="px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-xs cursor-pointer"
          >
            <option value="all">All Locations ({expenses.length})</option>
            <option value="hq">Central / HQ Overhead</option>
            {branches.map(b => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={selectedCategoryFilter}
            onChange={e => setSelectedCategoryFilter(e.target.value)}
            className="px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-xs cursor-pointer"
          >
            <option value="all">All Expense Categories</option>
            {Object.entries(EXPENSE_CATEGORY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="text-right">
          <div className="text-[11px] text-slate-500 uppercase font-bold tracking-wider">Total Filtered Expenses</div>
          <div className="text-xl font-extrabold text-slate-900 tabular-nums font-mono mt-0.5">
            {formatUGX(totalFilteredExpense)}
          </div>
        </div>
      </div>

      {/* Expenses Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-3">Location / Outlet</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-3">Voucher Ref</th>
                <th className="py-3 px-4 text-right">Amount (UGX)</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 text-xs">
                    No operating expenses recorded matching your filter.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map(e => {
                  const catLabel = EXPENSE_CATEGORY_LABELS[e.category] || e.category;
                  const branchName = e.branch_name || (e.branch_id ? 'Branch' : 'Central HQ');

                  return (
                    <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 text-slate-600 font-mono text-[11px]">
                        {formatDate(e.date)}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-slate-900">
                        {branchName}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          {catLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-800 font-medium">
                        {e.description}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-500 text-[11px]">
                        {e.receipt_number || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums font-mono text-sm">
                        {formatUGX(e.amount)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {isOwner && (
                          <button
                            onClick={() => handleDeleteExpense(e.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title="Delete Expense Entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Record Operating Expense</h2>
              <button
                onClick={() => setModalOpen(false)}
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddExpense} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Charged Outlet / Entity *
                </label>
                <select
                  value={branchId}
                  onChange={e => setBranchId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900 font-medium"
                >
                  <option value="">Central / HQ Overhead</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Expense Category *
                  </label>
                  <select
                    value={category}
                    onChange={e => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900 font-medium"
                  >
                    {Object.entries(EXPENSE_CATEGORY_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Expense Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Description / Vendor Details *
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  placeholder="e.g. 500x Kraft paper takeaway bags from Owino market"
                  className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Amount (UGX) *
                  </label>
                  <input
                    type="number"
                    min="1000"
                    step="500"
                    required
                    value={amount}
                    onChange={e => setAmount(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono tabular-nums font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Voucher / Receipt Ref
                  </label>
                  <input
                    type="text"
                    value={receiptNumber}
                    onChange={e => setReceiptNumber(e.target.value)}
                    placeholder="e.g. UMEME-88219"
                    className="w-full px-3.5 py-2.5 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono text-slate-900"
                  />
                </div>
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
                  className="px-4 py-2.5 text-xs font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
                >
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
