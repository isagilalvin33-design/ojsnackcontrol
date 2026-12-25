import React, { useState } from 'react';
import { Sale, Branch } from '../../types';
import { formatUGX, formatTime, PAYMENT_METHOD_LABELS } from '../../lib/formatters';
import { ReceiptModal } from '../common/ReceiptModal';
import { Eye, Banknote, Smartphone, Receipt } from 'lucide-react';

interface RecentSalesTabProps {
  sales: Sale[];
  currentBranch: Branch | null;
}

export const RecentSalesTab: React.FC<RecentSalesTabProps> = ({ sales, currentBranch }) => {
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  if (!currentBranch) {
    return (
      <div className="p-12 text-center text-xs text-slate-500 bg-white border border-slate-200 rounded-2xl">
        Please select an authorized branch to view transactions.
      </div>
    );
  }

  // Filter for this branch
  const branchSales = sales.filter(s => s.branch_id === currentBranch.id);

  // Filter today's sales
  const today = new Date();
  const todaySales = branchSales.filter(s => {
    const d = new Date(s.created_at);
    return (
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear()
    );
  });

  const todayTotalRevenue = todaySales.reduce((sum, s) => sum + Number(s.total_amount), 0);
  const todayCash = todaySales
    .filter(s => s.payment_method === 'cash')
    .reduce((sum, s) => sum + Number(s.total_amount), 0);
  const todayMomo = todaySales
    .filter(s => s.payment_method === 'mtn_momo')
    .reduce((sum, s) => sum + Number(s.total_amount), 0);
  const todayAirtel = todaySales
    .filter(s => s.payment_method === 'airtel_money')
    .reduce((sum, s) => sum + Number(s.total_amount), 0);

  return (
    <div className="space-y-4 sm:space-y-6 pb-16 lg:pb-0">
      {/* Today's Cashier Summary Strip: 2x2 grid on mobile phones */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="p-3.5 sm:p-5 bg-white border border-slate-200/90 rounded-2xl shadow-xs">
          <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
            Today's Total
          </div>
          <div className="text-lg sm:text-2xl font-black text-slate-900 mt-1 sm:mt-2 tabular-nums font-mono leading-tight">
            {formatUGX(todayTotalRevenue)}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 font-medium mt-0.5">
            {todaySales.length} orders
          </div>
        </div>

        <div className="p-3.5 sm:p-5 bg-white border border-slate-200/90 rounded-2xl shadow-xs">
          <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
            <Banknote className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">Cash Notes</span>
          </div>
          <div className="text-lg sm:text-2xl font-black text-slate-900 mt-1 sm:mt-2 tabular-nums font-mono leading-tight">
            {formatUGX(todayCash)}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 font-medium mt-0.5">Physical UGX</div>
        </div>

        <div className="p-3.5 sm:p-5 bg-white border border-slate-200/90 rounded-2xl shadow-xs">
          <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-amber-700 uppercase tracking-wider truncate">
            <Smartphone className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="truncate">MTN MoMo</span>
          </div>
          <div className="text-lg sm:text-2xl font-black text-slate-900 mt-1 sm:mt-2 tabular-nums font-mono leading-tight">
            {formatUGX(todayMomo)}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 font-medium mt-0.5">MoMo receipts</div>
        </div>

        <div className="p-3.5 sm:p-5 bg-white border border-slate-200/90 rounded-2xl shadow-xs">
          <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-bold text-rose-700 uppercase tracking-wider truncate">
            <Smartphone className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span className="truncate">Airtel Money</span>
          </div>
          <div className="text-lg sm:text-2xl font-black text-slate-900 mt-1 sm:mt-2 tabular-nums font-mono leading-tight">
            {formatUGX(todayAirtel)}
          </div>
          <div className="text-[10px] sm:text-xs text-slate-500 font-medium mt-0.5">Airtel receipts</div>
        </div>
      </div>

      {/* Transactions Section: Card list on mobile phones, Table on desktop */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
              Today's Orders Ledger
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Live orders rung up at {currentBranch.name}
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">
            {todaySales.length} orders
          </span>
        </div>

        {/* MOBILE CARD VIEW (Phones < 640px) */}
        <div className="sm:hidden divide-y divide-slate-100">
          {todaySales.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs px-4">
              No sales recorded yet today. Ring up your first order in the Register tab!
            </div>
          ) : (
            todaySales.map(sale => {
              const payLabel = PAYMENT_METHOD_LABELS[sale.payment_method] || {
                label: sale.payment_method,
                short: sale.payment_method,
              };
              const itemsSummary = (sale.items || [])
                .map(i => `${i.product_name || i.product?.name || 'Snack'} (${i.quantity}x)`)
                .join(', ');

              return (
                <div
                  key={sale.id}
                  onClick={() => setSelectedSale(sale)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedSale(sale);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`View receipt ${sale.receipt_number}, ${formatUGX(sale.total_amount)}`}
                  className="min-h-20 p-3.5 hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500 transition-colors flex items-center justify-between gap-3 cursor-pointer touch-manipulation"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-extrabold text-xs text-slate-900">
                        {sale.receipt_number}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {formatTime(sale.created_at)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 truncate mt-0.5">
                      {itemsSummary || 'Snack Items'}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                        {payLabel.short}
                      </span>
                      {sale.payment_reference && (
                        <span className="text-[10px] font-mono text-slate-400 truncate max-w-[120px]">
                          {sale.payment_reference}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 flex items-center gap-2">
                    <div>
                      <div className="font-black text-slate-900 tabular-nums font-mono text-sm">
                        {formatUGX(sale.total_amount)}
                      </div>
                      <span className="text-[10px] text-amber-700 font-bold block">
                        View Receipt &rarr;
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* DESKTOP / TABLET TABLE VIEW (Screens >= 640px) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Receipt #</th>
                <th className="py-3 px-3">Time</th>
                <th className="py-3 px-3">Cashier</th>
                <th className="py-3 px-3">Payment</th>
                <th className="py-3 px-4">Items Summary</th>
                <th className="py-3 px-4 text-right">Total Amount</th>
                <th className="py-3 px-4 text-center">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {todaySales.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 text-xs">
                    No sales recorded at this branch yet today. Ring up your first order in the POS Register!
                  </td>
                </tr>
              ) : (
                todaySales.map(sale => {
                  const payLabel = PAYMENT_METHOD_LABELS[sale.payment_method] || {
                    label: sale.payment_method,
                    short: sale.payment_method,
                  };
                  const itemsSummary = (sale.items || [])
                    .map(i => `${i.product_name || i.product?.name || 'Snack'} (${i.quantity}x)`)
                    .join(', ');

                  return (
                    <tr key={sale.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                        {sale.receipt_number}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 font-mono text-[11px]">
                        {formatTime(sale.created_at)}
                      </td>
                      <td className="py-3.5 px-3 text-slate-800 font-medium">
                        {sale.seller_name || 'Cashier'}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="font-bold text-slate-900">{payLabel.short}</span>
                        {sale.payment_reference && (
                          <div className="text-[10px] font-mono text-slate-400">
                            {sale.payment_reference}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 truncate max-w-xs font-medium">
                        {itemsSummary || 'Snack Items'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-slate-900 tabular-nums font-mono text-sm">
                        {formatUGX(sale.total_amount)}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          onClick={() => setSelectedSale(sale)}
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
      {selectedSale && (
        <ReceiptModal
          sale={selectedSale}
          onClose={() => setSelectedSale(null)}
        />
      )}
    </div>
  );
};
