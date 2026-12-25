import React from 'react';
import { Sale } from '../../types';
import { formatUGX, formatDateTime, PAYMENT_METHOD_LABELS } from '../../lib/formatters';
import { Printer, X, CheckCircle2, Store } from 'lucide-react';
import { LOGO_PATH } from './BrandLogo';

interface ReceiptModalProps {
  sale: Sale | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ sale, onClose }) => {
  if (!sale) return null;

  const handlePrint = () => {
    window.print();
  };

  const paymentInfo = PAYMENT_METHOD_LABELS[sale.payment_method] || { label: sale.payment_method, short: sale.payment_method };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-950 text-white border-b border-slate-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            <span className="font-extrabold text-sm">Sale Completed Successfully</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="p-1.5 hover:bg-slate-850 rounded-lg text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Print Receipt"
            >
              <Printer className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-slate-850 rounded-lg text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Receipt Paper Area */}
        <div className="p-6 bg-slate-50/50 text-slate-800 font-mono text-xs select-all print:p-0">
          <div className="text-center pb-4 border-b border-dashed border-slate-300">
            <div className="flex justify-center mb-2">
              <img
                src={LOGO_PATH}
                alt="Julienne General Enterprises Logo"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-contain border border-slate-300 shadow-2xs p-0.5 bg-white"
              />
            </div>
            <div className="text-base font-black tracking-tight text-slate-900 font-sans">
              JULIENNE
            </div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-violet-900 mt-1">
              General Enterprises
            </div>
            <div className="text-xs font-bold text-slate-700 mt-0.5">
              {sale.branch_name || 'Uganda Retail Outlet'}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              Kampala, Uganda · Mobile Money & Cash Accepted
            </div>
          </div>

          <div className="py-3 border-b border-dashed border-slate-300 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Receipt No:</span>
              <span className="font-extrabold text-slate-900">{sale.receipt_number}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Date & Time:</span>
              <span>{formatDateTime(sale.created_at)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Cashier:</span>
              <span className="font-bold">{sale.seller_name || 'Staff'}</span>
            </div>
            {sale.customer_name && (
              <div className="flex justify-between">
                <span className="text-slate-500">Customer:</span>
                <span>{sale.customer_name}</span>
              </div>
            )}
          </div>

          {/* Items Table */}
          <div className="py-3 border-b border-dashed border-slate-300">
            <div className="grid grid-cols-12 font-bold text-slate-500 pb-1.5 text-[11px] uppercase tracking-wider">
              <span className="col-span-6">ITEM</span>
              <span className="col-span-2 text-right">QTY</span>
              <span className="col-span-4 text-right">PRICE (UGX)</span>
            </div>
            <div className="space-y-1.5 pt-1">
              {(sale.items || []).map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 text-slate-800">
                  <span className="col-span-6 truncate font-sans text-xs font-bold text-slate-900">
                    {item.product_name || item.product?.name || 'Snack Item'}
                  </span>
                  <span className="col-span-2 text-right tabular-nums font-bold">{item.quantity}</span>
                  <span className="col-span-4 text-right tabular-nums font-bold">
                    {formatUGX(item.subtotal).replace('UGX ', '')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div className="py-3 border-b border-dashed border-slate-300 space-y-1.5">
            <div className="flex justify-between text-sm font-black text-slate-950 pt-1">
              <span>TOTAL ORDER</span>
              <span className="tabular-nums font-mono text-base">{formatUGX(sale.total_amount)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Payment Method:</span>
              <span className="font-sans font-bold text-slate-900">{paymentInfo.label}</span>
            </div>
            {sale.payment_reference && (
              <div className="flex justify-between text-slate-500 text-[10px]">
                <span>Transaction Ref ID:</span>
                <span className="font-mono font-bold text-slate-800">{sale.payment_reference}</span>
              </div>
            )}
            {sale.amount_tendered && sale.amount_tendered > 0 && (
              <>
                <div className="flex justify-between text-slate-600">
                  <span>Amount Tendered:</span>
                  <span className="tabular-nums font-bold">{formatUGX(sale.amount_tendered)}</span>
                </div>
                <div className="flex justify-between text-slate-600 font-bold text-emerald-800">
                  <span>Change Given:</span>
                  <span className="tabular-nums font-extrabold">{formatUGX(sale.change_returned || 0)}</span>
                </div>
              </>
            )}
          </div>

          {/* Footer note */}
          <div className="pt-4 text-center text-slate-500 text-[11px] font-sans">
            <p className="font-bold text-slate-800">Thank you for supporting Julienne General Enterprises!</p>
            <p className="text-[10px] text-slate-400 mt-1">
              Fresh quality snacks for every moment
            </p>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-100/80 border-t border-slate-200">
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Receipt</span>
          </button>
          <button
            onClick={onClose}
            className="px-5 py-2.5 text-xs font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
