import React, { useState } from 'react';
import { AuditLog, Branch } from '../../types';
import { formatDateTime } from '../../lib/formatters';
import { ShieldCheck, Search, Filter, History, User, Store, X } from 'lucide-react';

interface AuditLogsTabProps {
  auditLogs: AuditLog[];
  branches: Branch[];
}

export const AuditLogsTab: React.FC<AuditLogsTabProps> = ({ auditLogs, branches }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');

  const filteredLogs = auditLogs.filter(log => {
    const matchesCat = selectedCategory === 'all' || log.category === selectedCategory;
    const matchesBranch =
      selectedBranchId === 'all' ||
      (log.branch_id && log.branch_id === selectedBranchId) ||
      (!log.branch_id && selectedBranchId === 'central');

    const q = searchQuery.toLowerCase();
    const matchesSearch =
      log.action.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      (log.performer_name && log.performer_name.toLowerCase().includes(q)) ||
      (log.branch_name && log.branch_name.toLowerCase().includes(q));

    return matchesCat && matchesBranch && matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            System Security & Audit Trail
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Immutable log of user authentications, cashier checkout transactions, stock restocks, and administrative events
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 font-mono font-bold bg-slate-100 px-2.5 py-1 rounded-lg">
            {filteredLogs.length} audit entries
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search audit actions, users, or receipt details..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900 shadow-xs"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div>
          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-xs cursor-pointer"
          >
            <option value="all">All Action Categories</option>
            <option value="auth">Authentication & Logins</option>
            <option value="sale">Cashier Sales & Checkouts</option>
            <option value="inventory">Inventory & Restocks</option>
            <option value="expense">Operating Expenses</option>
            <option value="admin">Admin & Permissions</option>
          </select>
        </div>

        <div>
          <select
            value={selectedBranchId}
            onChange={e => setSelectedBranchId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-xs cursor-pointer"
          >
            <option value="all">All Locations</option>
            <option value="central">Central / HQ Overhead</option>
            {branches.map(b => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-3">Action Type</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Performed By</th>
                <th className="py-3 px-3">Branch Location</th>
                <th className="py-3 px-4">Action Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 text-xs">
                    No audit records found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map(log => {
                  let badgeColor = 'bg-slate-100 text-slate-700';
                  if (log.category === 'auth') badgeColor = 'bg-blue-50 text-blue-700 border border-blue-200';
                  if (log.category === 'sale') badgeColor = 'bg-emerald-50 text-emerald-800 border border-emerald-200';
                  if (log.category === 'inventory') badgeColor = 'bg-amber-50 text-amber-800 border border-amber-200';
                  if (log.category === 'expense') badgeColor = 'bg-purple-50 text-purple-700 border border-purple-200';

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 text-slate-600 font-mono text-[11px] whitespace-nowrap">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold text-slate-900 text-[11px]">
                        {log.action}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${badgeColor}`}>
                          {log.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-slate-900 font-bold">
                        {log.performer_name || log.performed_by}
                      </td>
                      <td className="py-3.5 px-3 text-slate-700 font-medium">
                        {log.branch_name || 'Central / All'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 leading-relaxed">
                        {log.details}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
