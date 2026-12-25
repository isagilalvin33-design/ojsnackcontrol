import React, { useState } from 'react';
import { Sale, Branch } from '../../types';
import { formatUGX, formatDateTime, PAYMENT_METHOD_LABELS } from '../../lib/formatters';
import { exportSalesToCsv } from '../../lib/exportCsv';
import { ReceiptModal } from '../common/ReceiptModal';
import { Search, Download, Eye, Calendar, Filter, X } from 'lucide-react';

interface SalesHistoryTabProps {
  sales: Sale[];
  branches: Branch[];
}

export const SalesHistoryTab: React.FC<SalesHistoryTabProps> = ({ sales, branches }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>('all');
  const [activeReceiptSale, setActiveReceiptSale] = useState<Sale | null>(null);

  // Map branches
  const branchesMap = branches.reduce((acc, b) => {
    acc[b.id] = b.name;
    return acc;
  }, {} as Record<string, string>);

  // Filter sales
  const filteredSales = sales.filter(s => {
    const matchesBranch = selectedBranchId === 'all' || s.branch_id === selectedBranchId;
    const matchesPayment = selectedPaymentMethod === 'all' || s.payment_method === selectedPaymentMethod;

    const query = searchQuery.toLowerCase();
    const matchesSearch =
      s.receipt_number.toLowerCase().includes(query) ||
      (s.customer_name && s.customer_name.toLowerCase().includes(query)) ||
      (s.seller_name && s.seller_name.toLowerCase().includes(query)) ||
      (s.payment_reference && s.payment_reference.toLowerCase().includes(query));

    return matchesBranch && matchesPayment && matchesSearch;
  });

  const totalFilteredRevenue = filteredSales.reduce((sum, s) => sum + Number(s.total_amount), 0);
  const totalFilteredCost = filteredSales.reduce((sum, s) => sum + Number(s.total_cost), 0);
  const totalFilteredProfit = filteredSales.reduce((sum, s) => sum + Number(s.gross_profit), 0);

  const handleExportCsv = () => {
    exportSalesToCsv(filteredSales, branchesMap);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Sales Transactions Ledger
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Audit customer snack orders, cashier assignments, cost snapshots, payment methods, and printable receipts
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          className="flex min-h-11 items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors shadow-xs shrink-0 cursor-pointer touch-manipulation"
        >
          <Download className="w-4 h-4" />
          <span>Export Sales CSV</span>
        </button>
      </div>

      {/* Filter and Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by receipt #, cashier, or MoMo reference..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full min-h-12 pl-10 pr-10 py-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900 shadow-xs"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-1 top-1/2 -translate-y-1/2 min-h-10 min-w-10 flex items-center justify-center text-slate-400 hover:text-slate-600 touch-manipulation"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div>
          <select
            value={selectedBranchId}
            onChange={e => setSelectedBranchId(e.target.value)}
            className="w-full min-h-12 px-3.5 py-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-xl text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-xs cursor-pointer"
          >
            <option value="all">All Branches ({sales.length} orders)</option>
            {branches.map(b => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <select
            value={selectedPaymentMethod}
            onChange={e => setSelectedPaymentMethod(e.target.value)}
            className="w-full min-h-12 px-3.5 py-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-xl text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-xs cursor-pointer"
          >
            <option value="all">All Payment Methods</option>
            <option value="cash">Cash (UGX)</option>
            <option value="mtn_momo">MTN Mobile Money</option>
            <option value="airtel_money">Airtel Money</option>
            <option value="card">POS Card</option>
          </select>
        </div>
      </div>

      {/* Metrics mini banner */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center justify-between gap-3 sm:gap-4 p-3 sm:p-4 bg-white border border-slate-200/90 rounded-2xl text-xs shadow-xs">
        <div className="text-slate-600 font-medium">
          Showing <span className="font-extrabold text-slate-900 tabular-nums">{filteredSales.length}</span> recorded orders
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-6 font-mono w-full sm:w-auto">
          <div>
            <span className="text-slate-500 font-sans mr-1.5 text-xs">Filtered Revenue:</span>
            <span className="font-extrabold text-slate-900">{formatUGX(totalFilteredRevenue)}</span>
          </div>
          <div>
            <span className="text-slate-500 font-sans mr-1.5 text-xs">Gross Profit:</span>
            <span className="font-extrabold text-emerald-700">{formatUGX(totalFilteredProfit)}</span>
          </div>
        </div>
      </div>

      {/* Sales Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="sm:hidden divide-y divide-slate-100">
          {filteredSales.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No sales records found matching your filters.
            </div>
          ) : (
            filteredSales.map(s => {
              const payLabel = PAYMENT_METHOD_LABELS[s.payment_method] || {
                label: s.payment_method,
                short: s.payment_method,
              };
              const branchName = branchesMap[s.branch_id] || s.branch_name || 'Unknown branch';
              return (
                <article key={s.id} className="p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-extrabold text-slate-900">
                        {s.receipt_number}
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        {formatDateTime(s.created_at)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-sm font-black text-slate-900">
                        {formatUGX(s.total_amount)}
                      </div>
                      <span className="text-[10px] font-bold text-slate-600">
                        {payLabel.short}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 border-y border-slate-100 py-2.5 text-xs">
                    <div className="min-w-0">
                      <span className="block text-[10px] text-slate-500">Branch</span>
                      <span className="block truncate font-semibold text-slate-800">{branchName}</span>
                    </div>
                    <div className="min-w-0 text-right">
                      <span className="block text-[10px] text-slate-500">Cashier</span>
                      <span className="block truncate font-semibold text-slate-800">{s.seller_name || 'Cashier'}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-500">Cost (COGS)</span>
                      <span className="font-mono text-slate-700">{formatUGX(s.total_cost)}</span>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] text-slate-500">Gross profit</span>
                      <span className="font-mono font-bold text-emerald-700">{formatUGX(s.gross_profit)}</span>
                    </div>
                  </div>

                  {s.payment_reference && (
                    <div className="truncate text-[10px] text-slate-500">
                      Payment reference: <span className="font-mono text-slate-700">{s.payment_reference}</span>
                    </div>
                  )}
                  <button
                    onClick={() => setActiveReceiptSale(s)}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-200 active:bg-slate-300 touch-manipulation"
                  >
                    <Eye className="w-4 h-4" />
                    View / Print Receipt
                  </button>
                </article>
              );
            })
          )}
        </div>

        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Receipt #</th>
                <th className="py-3 px-3">Date & Time</th>
                <th className="py-3 px-3">Branch Location</th>
                <th className="py-3 px-3">Cashier</th>
                <th className="py-3 px-3">Payment</th>
                <th className="py-3 px-3 text-right">Revenue</th>
                <th className="py-3 px-3 text-right">Cost (COGS)</th>
                <th className="py-3 px-3 text-right">Gross Profit</th>
                <th className="py-3 px-4 text-center">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400 text-xs">
                    No sales records found matching your filters.
                  </td>
                </tr>
              ) : (
                filteredSales.map(s => {
                  const payLabel = PAYMENT_METHOD_LABELS[s.payment_method] || { label: s.payment_method, short: s.payment_method };
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                        {s.receipt_number}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 font-medium font-mono text-[11px]">
                        {formatDateTime(s.created_at)}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-slate-800">
                        {branchesMap[s.branch_id] || s.branch_name || s.branch_id}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 font-medium">
                        {s.seller_name || 'Cashier'}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="font-bold text-slate-800">{payLabel.short}</span>
                        {s.payment_reference && (
                          <div className="text-[10px] font-mono text-slate-400 font-medium">
                            Ref: {s.payment_reference}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-bold text-slate-900 tabular-nums font-mono">
                        {formatUGX(s.total_amount)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-slate-600 tabular-nums font-mono">
                        {formatUGX(s.total_cost)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-bold text-emerald-700 tabular-nums font-mono">
                        +{formatUGX(s.gross_profit)}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          onClick={() => setActiveReceiptSale(s)}
                          className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          title="View / Print Receipt"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Receipt Modal */}
      {activeReceiptSale && (
        <ReceiptModal
          sale={activeReceiptSale}
          onClose={() => setActiveReceiptSale(null)}
        />
      )}
    </div>
  );
};
