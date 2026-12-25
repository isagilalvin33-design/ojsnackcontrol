import React, { useState } from 'react';
import { Product, Branch, BranchInventory } from '../../types';
import { formatUGX } from '../../lib/formatters';
import { Search, AlertTriangle, X, Boxes } from 'lucide-react';

interface BranchStockTabProps {
  products: Product[];
  currentBranch: Branch | null;
  inventory: BranchInventory[];
}

export const BranchStockTab: React.FC<BranchStockTabProps> = ({
  products,
  currentBranch,
  inventory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLowStock, setFilterLowStock] = useState(false);

  if (!currentBranch) {
    return (
      <div className="p-12 text-center text-xs text-slate-500 bg-white border border-slate-200 rounded-2xl">
        Please select an authorized branch to view live stock.
      </div>
    );
  }

  const branchProducts = products
    .filter(p => p.is_active)
    .map(p => {
      const inv = inventory.find(i => i.branch_id === currentBranch.id && i.product_id === p.id);
      const stock = inv ? inv.current_stock : 0;
      return {
        product: p,
        currentStock: stock,
        isLow: stock <= p.min_stock_level,
        isOut: stock <= 0,
      };
    })
    .filter(item => {
      const matchesSearch =
        item.product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.product.sku.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesSearch) return false;
      if (filterLowStock) return item.isLow;
      return true;
    });

  const totalSKUs = products.filter(p => p.is_active).length;
  const lowCount = products.filter(p => {
    const inv = inventory.find(i => i.branch_id === currentBranch.id && i.product_id === p.id);
    return (inv ? inv.current_stock : 0) <= p.min_stock_level;
  }).length;

  return (
    <div className="space-y-3.5 sm:space-y-5 pb-16 lg:pb-0">
      {/* Branch Header & Quick KPI on mobile */}
      <div className="flex items-center justify-between p-3 sm:p-4 bg-white border border-slate-200/90 rounded-2xl shadow-xs">
        <div className="flex items-center gap-2">
          <Boxes className="w-5 h-5 text-amber-600" />
          <div>
            <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
              {currentBranch.name} Live Shelf
            </h2>
            <div className="text-[11px] text-slate-500 font-medium">
              {totalSKUs} active snack lines · {lowCount} low/out of stock
            </div>
          </div>
        </div>
      </div>

      {/* Top Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search branch snacks by name or SKU..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full min-h-12 pl-10 pr-9 py-2.5 text-base sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900 shadow-xs"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          onClick={() => setFilterLowStock(!filterLowStock)}
          className={`flex min-h-12 items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-bold rounded-xl border transition-colors cursor-pointer touch-manipulation shrink-0 ${
            filterLowStock
              ? 'bg-amber-100 text-amber-900 border-amber-300'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 shadow-xs'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
          <span>Low Stock Only ({lowCount})</span>
        </button>
      </div>

      {/* Stock Cards Grid: 1 col on small phones, 2 on tablet, 3 on desktop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {branchProducts.map(({ product, currentStock, isLow, isOut }) => (
          <div
            key={product.id}
            className={`p-4 bg-white border rounded-2xl flex flex-col justify-between shadow-xs transition-all ${
              isOut
                ? 'border-rose-200 bg-rose-50/20'
                : isLow
                ? 'border-amber-200 bg-amber-50/20'
                : 'border-slate-200/90'
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug truncate">
                    {product.name}
                  </h3>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    {product.sku}
                  </div>
                </div>

                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase font-mono shrink-0 ${
                    isOut
                      ? 'bg-rose-100 text-rose-800'
                      : isLow
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {isOut ? 'Out of stock' : isLow ? 'Low stock' : 'In stock'}
                </span>
              </div>

              <div className="mt-3.5 flex items-baseline justify-between">
                <div>
                  <div className="text-[10px] text-slate-500 font-medium">On Shelf:</div>
                  <div
                    className={`text-xl sm:text-2xl font-black font-mono tabular-nums ${
                      isOut ? 'text-rose-700' : isLow ? 'text-amber-700' : 'text-slate-900'
                    }`}
                  >
                    {currentStock}{' '}
                    <span className="text-xs font-sans font-normal text-slate-500">
                      {product.unit}s
                    </span>
                  </div>
                </div>

                <div className="text-right text-xs">
                  <div className="text-[10px] text-slate-500 font-medium">Selling Price:</div>
                  <div className="font-extrabold text-slate-900 tabular-nums font-mono">
                    {formatUGX(product.selling_price)}
                  </div>
                </div>
              </div>

              <div className="mt-2 text-[10px] text-slate-500">
                Low-stock alert at &le; <strong className="text-slate-700">{product.min_stock_level}</strong> {product.unit}s
              </div>
            </div>

          </div>
        ))}
      </div>
    </div>
  );
};
