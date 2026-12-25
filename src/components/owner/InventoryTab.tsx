import React, { useState } from 'react';
import { Product, Branch, BranchInventory, StockMovement, Category, UserProfile } from '../../types';
import { db } from '../../lib/db';
import { useAuth } from '../../context/AuthContext';
import { formatUGX, formatNumber, formatDateTime } from '../../lib/formatters';
import { exportInventoryToCsv } from '../../lib/exportCsv';
import { Search, Download, PlusCircle, AlertTriangle, X, CheckCircle2, ClipboardCheck } from 'lucide-react';

interface InventoryTabProps {
  products: Product[];
  branches: Branch[];
  categories: Category[];
  inventory: BranchInventory[];
  movements: StockMovement[];
  profiles: UserProfile[];
  onRefresh: () => void | Promise<void>;
  onCreateGrn?: () => void;
}

export const InventoryTab: React.FC<InventoryTabProps> = ({
  products,
  branches,
  categories,
  inventory,
  movements,
  profiles,
  onRefresh,
  onCreateGrn,
}) => {
  const { currentUser, availableBranches } = useAuth();
  const restockBranches = branches.filter(branch =>
    branch.is_active &&
    (currentUser?.role === 'owner' || availableBranches.some(availableBranch => availableBranch.id === branch.id))
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [selectedStockTakeBranchId, setSelectedStockTakeBranchId] = useState<string>(branches[0]?.id || 'all');
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'in' | 'low' | 'out'>('all');
  const [activeSubView, setActiveSubView] = useState<'stocktaking' | 'matrix' | 'movements'>('stocktaking');
  const [stockTakeProduct, setStockTakeProduct] = useState<Product | null>(null);
  const [stockTakeBranchId, setStockTakeBranchId] = useState('');
  const [stockTakeSystemQuantity, setStockTakeSystemQuantity] = useState(0);
  const [physicalCount, setPhysicalCount] = useState('');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [stockTakeStatus, setStockTakeStatus] = useState<{ text: string; error?: boolean } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const openStockTake = (product: Product, branchId: string, systemQuantity: number) => {
    setStockTakeProduct(product);
    setStockTakeBranchId(branchId);
    setStockTakeSystemQuantity(systemQuantity);
    setPhysicalCount(String(systemQuantity));
    setAdjustmentReason('');
    setStockTakeStatus(null);
  };

  const handleStockTakeSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const countedStock = Number(physicalCount);
    if (!stockTakeProduct || !Number.isInteger(countedStock) || countedStock < 0) {
      setStockTakeStatus({ text: 'Enter a whole-number physical count of zero or more.', error: true });
      return;
    }
    if (!adjustmentReason.trim()) {
      setStockTakeStatus({ text: 'Enter a reason for the stock count or difference.', error: true });
      return;
    }
    if (!currentUser) {
      setStockTakeStatus({ text: 'Your authenticated account could not be verified. Sign in again and retry.', error: true });
      return;
    }

    setIsSubmitting(true);
    setStockTakeStatus(null);
    try {
      const result = await db.recordStockCount({
        branchId: stockTakeBranchId,
        productId: stockTakeProduct.id,
        expectedStock: stockTakeSystemQuantity,
        countedStock,
        recordedBy: currentUser.id,
        reason: adjustmentReason,
      });
      setStockTakeStatus({
        text: `Count saved. Difference: ${result.difference > 0 ? '+' : ''}${result.difference} ${stockTakeProduct.unit}.`,
      });
      await onRefresh();
      setStockTakeProduct(null);
    } catch (error) {
      setStockTakeStatus({
        text: error instanceof Error ? error.message : 'Could not save this stock count.',
        error: true,
      });
      await onRefresh();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    exportInventoryToCsv(products, inventory, branches);
  };

  // Filter products
  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.sku.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;

    if (showLowStockOnly) {
      // Check if ANY branch has low stock for this product
      return branches.some(b => {
        const inv = inventory.find(i => i.branch_id === b.id && i.product_id === p.id);
        const stock = inv ? inv.current_stock : 0;
        return stock <= p.min_stock_level;
      });
    }

    return true;
  });

  const stockTakeRows = products
    .filter(product => product.name.toLowerCase().includes(searchQuery.toLowerCase())
      || product.sku.toLowerCase().includes(searchQuery.toLowerCase()))
    .filter(product => selectedCategoryId === 'all' || product.category_id === selectedCategoryId)
    .flatMap(product => branches
      .filter(branch => selectedStockTakeBranchId === 'all' || branch.id === selectedStockTakeBranchId)
      .map(branch => {
        const branchInventory = inventory.find(
          item => item.branch_id === branch.id && item.product_id === product.id
        );
        const quantity = branchInventory?.current_stock ?? 0;
        const status = quantity === 0 ? 'out' as const : quantity <= product.min_stock_level ? 'low' as const : 'in' as const;
        return { product, branch, branchInventory, quantity, status };
      }))
    .filter(row => stockStatusFilter === 'all' || row.status === stockStatusFilter);

  const stockTakeCounts = stockTakeRows.reduce(
    (counts, row) => {
      counts[row.status] += 1;
      return counts;
    },
    { in: 0, low: 0, out: 0 }
  );

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Multi-Branch Inventory & Stock Ledger
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Monitor real-time shelf stock quantities separately across every branch in Uganda
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-200/80 rounded-xl text-xs font-bold">
            <button
              onClick={() => setActiveSubView('stocktaking')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeSubView === 'stocktaking' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Stock Taking
            </button>
            <button
              onClick={() => setActiveSubView('matrix')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeSubView === 'matrix' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Stock Matrix
            </button>
            <button
              onClick={() => setActiveSubView('movements')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeSubView === 'movements' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Audit Trail
            </button>
          </div>

          <button
            onClick={() => onCreateGrn?.()}
            disabled={restockBranches.length === 0 || !onCreateGrn}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl transition-colors shadow-xs cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            title="Restock inventory (create a goods received note)"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Restock</span>
          </button>

          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
            title="Download CSV Inventory Report"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {activeSubView === 'stocktaking' ? (
        <section className="space-y-4">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-800">In Stock</div>
              <div className="mt-1 text-xl font-black tabular-nums text-emerald-900">{formatNumber(stockTakeCounts.in)}</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Low Stock</div>
              <div className="mt-1 text-xl font-black tabular-nums text-amber-900">{formatNumber(stockTakeCounts.low)}</div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-rose-800">Out of Stock</div>
              <div className="mt-1 text-xl font-black tabular-nums text-rose-900">{formatNumber(stockTakeCounts.out)}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-[11px] font-bold text-slate-600">
              Search products
              <div className="relative mt-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  placeholder="Name or product code"
                  value={searchQuery}
                  onChange={event => setSearchQuery(event.target.value)}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900"
                />
              </div>
            </label>
            <label className="text-[11px] font-bold text-slate-600">
              Category
              <select value={selectedCategoryId} onChange={event => setSelectedCategoryId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900">
                <option value="all">All categories</option>
                {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <label className="text-[11px] font-bold text-slate-600">
              Branch
              <select value={selectedStockTakeBranchId} onChange={event => setSelectedStockTakeBranchId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900">
                <option value="all">All branches</option>
                {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </label>
            <label className="text-[11px] font-bold text-slate-600">
              Stock status
              <select value={stockStatusFilter} onChange={event => setStockStatusFilter(event.target.value as typeof stockStatusFilter)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900">
                <option value="all">All statuses</option>
                <option value="in">In stock</option>
                <option value="low">Low stock</option>
                <option value="out">Out of stock</option>
              </select>
            </label>
          </div>

          {stockTakeStatus && !stockTakeProduct && (
            <div className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${stockTakeStatus.error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} role="status">
              {stockTakeStatus.text}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Available Stock by Product</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">Counts use each product’s configured selling unit. Minimum alert is separate from available quantity.</p>
              </div>
              <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold tabular-nums text-slate-700">{stockTakeRows.length} records</span>
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-3 py-3">Code</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3 text-right">Available Quantity</th>
                    <th className="px-3 py-3 text-right">Minimum Level</th>
                    <th className="px-3 py-3">Stock Status</th>
                    <th className="px-3 py-3">Last Updated</th>
                    <th className="px-4 py-3 text-right">Stock Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockTakeRows.map(({ product, branch, branchInventory, quantity, status }) => (
                    <tr key={`${branch.id}-${product.id}`} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {product.name}
                        {selectedStockTakeBranchId === 'all' && <div className="mt-0.5 text-[10px] font-medium text-slate-500">{branch.name}</div>}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600">{product.sku}</td>
                      <td className="px-3 py-3 text-slate-600">{categories.find(category => category.id === product.category_id)?.name || 'Uncategorized'}</td>
                      <td className="px-3 py-3 text-right font-mono text-sm font-black tabular-nums text-slate-900">{formatNumber(quantity)} <span className="font-sans text-[10px] font-medium text-slate-500">{product.unit}</span></td>
                      <td className="px-3 py-3 text-right font-mono font-bold tabular-nums text-slate-600">{formatNumber(product.min_stock_level)} <span className="font-sans text-[10px] font-medium">{product.unit}</span></td>
                      <td className="px-3 py-3">
                        <span className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase ${status === 'out' ? 'bg-rose-100 text-rose-800' : status === 'low' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}>
                          {status === 'out' ? 'Out of stock' : status === 'low' ? 'Low stock' : 'In stock'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-[11px] text-slate-600">{branchInventory?.updated_at ? formatDateTime(branchInventory.updated_at) : 'Not recorded'}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-2">
                          <button onClick={() => openStockTake(product, branch.id, quantity)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-[11px] font-bold text-white hover:bg-slate-700">
                            <ClipboardCheck className="h-3.5 w-3.5" /> Count
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 md:hidden">
              {stockTakeRows.map(({ product, branch, branchInventory, quantity, status }) => (
                <article key={`${branch.id}-${product.id}`} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-extrabold text-slate-900">{product.name}</h3>
                      <p className="mt-0.5 text-[10px] text-slate-500">{product.sku} · {categories.find(category => category.id === product.category_id)?.name || 'Uncategorized'} · {branch.name}</p>
                    </div>
                    <span className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-bold uppercase ${status === 'out' ? 'bg-rose-100 text-rose-800' : status === 'low' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}>
                      {status === 'out' ? 'Out' : status === 'low' ? 'Low' : 'In stock'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                    <div><span className="block text-[10px] text-slate-500">Available quantity</span><strong className="font-mono text-base">{formatNumber(quantity)} {product.unit}</strong></div>
                    <div><span className="block text-[10px] text-slate-500">Minimum alert</span><strong className="font-mono">{formatNumber(product.min_stock_level)} {product.unit}</strong></div>
                    <div className="col-span-2 text-[10px] text-slate-500">Last updated: {branchInventory?.updated_at ? formatDateTime(branchInventory.updated_at) : 'Not recorded'}</div>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <button onClick={() => openStockTake(product, branch.id, quantity)} className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">
                      <ClipboardCheck className="h-4 w-4" /> Enter physical count
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {stockTakeRows.length === 0 && <div className="p-10 text-center text-xs text-slate-500">No products match these filters.</div>}
          </div>
        </section>
      ) : activeSubView === 'matrix' ? (
        <>
          {/* Controls Bar */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search snack by name or SKU..."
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

            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setShowLowStockOnly(!showLowStockOnly)}
                className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                  showLowStockOnly
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 shadow-xs'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Low Stock Only</span>
              </button>

              <select
                value={selectedBranchId}
                onChange={e => setSelectedBranchId(e.target.value)}
                className="px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-xs cursor-pointer"
              >
                <option value="all">Show All Branches Matrix</option>
                {branches.map(b => (
                  <option key={b.id} value={b.id}>
                    Focus: {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Branch-by-Branch Matrix Table */}
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Snack Item</th>
                    <th className="py-3 px-3">SKU</th>
                    <th className="py-3 px-3 text-center">Alert Min</th>
                    {/* Separate column for each branch */}
                    {branches
                      .filter(b => selectedBranchId === 'all' || b.id === selectedBranchId)
                      .map(b => (
                        <th key={b.id} className="py-3 px-4 text-center">
                          <div>{b.name}</div>
                          <div className="text-[10px] text-slate-400 font-normal font-mono">{b.code}</div>
                        </th>
                      ))}
                    <th className="py-3 px-4 text-center font-bold text-slate-900">Total Stock</th>
                    <th className="py-3 px-4 text-right">Stock Valuation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map(p => {
                    let totalStock = 0;
                    const visibleBranches = branches.filter(
                      b => selectedBranchId === 'all' || b.id === selectedBranchId
                    );

                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          <div>{p.name}</div>
                          <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                            Cost: {formatUGX(p.buying_price)} · Sell: {formatUGX(p.selling_price)}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-mono text-slate-600 text-[11px] font-medium">{p.sku}</td>
                        <td className="py-3.5 px-3 text-center tabular-nums font-mono text-slate-500 font-bold">
                          {p.min_stock_level}
                        </td>

                        {/* Individual Branch Stock Quantities */}
                        {visibleBranches.map(b => {
                          const inv = inventory.find(i => i.branch_id === b.id && i.product_id === p.id);
                          const stock = inv ? inv.current_stock : 0;
                          totalStock += stock;
                          const isLow = stock <= p.min_stock_level;

                          return (
                            <td key={b.id} className="py-3.5 px-4 text-center">
                              <span
                                className={`inline-block px-3 py-1 rounded-lg font-mono tabular-nums font-bold text-xs ${
                                  stock <= 0
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : isLow
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-slate-100 text-slate-800'
                                }`}
                              >
                                {stock}
                              </span>
                            </td>
                          );
                        })}

                        <td className="py-3.5 px-4 text-center tabular-nums font-mono font-bold text-slate-900 text-sm">
                          {totalStock} {p.unit}s
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-slate-700 font-mono font-bold">
                          {formatUGX(totalStock * p.buying_price)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Stock Movement Audit Log */
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Auditable Stock Movement Ledger</h2>
              <p className="text-xs text-slate-500 mt-0.5">Every cashier sale deduction and incoming batch intake is permanently recorded</p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums font-mono font-bold">{movements.length} records</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-3">Branch</th>
                  <th className="py-3 px-4">Snack Product</th>
                  <th className="py-3 px-3 text-center">Type</th>
                  <th className="py-3 px-3 text-right">Change</th>
                  <th className="py-3 px-3 text-right">Previous</th>
                  <th className="py-3 px-3 text-right">New Stock</th>
                  <th className="py-3 px-3">Updated By</th>
                  <th className="py-3 px-4">Notes / Supplier / Ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {movements.map(m => {
                  const isSale = m.movement_type === 'sale';
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                        {formatDateTime(m.created_at)}
                      </td>
                      <td className="py-3.5 px-3 font-sans text-slate-800 font-bold">
                        {m.branch_name || m.branch_id}
                      </td>
                      <td className="py-3.5 px-4 font-sans text-slate-900 font-bold">
                        {m.product_name || m.product_id}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${
                            isSale
                              ? 'bg-slate-100 text-slate-700'
                              : m.movement_type === 'adjustment'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {m.movement_type}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-bold tabular-nums ${
                          m.quantity_change > 0 ? 'text-emerald-700' : 'text-slate-700'
                        }`}
                      >
                        {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                      </td>
                      <td className="py-3.5 px-3 text-right text-slate-500 tabular-nums">
                        {m.previous_stock}
                      </td>
                      <td className="py-3.5 px-3 text-right font-bold text-slate-900 tabular-nums">
                        {m.new_stock}
                      </td>
                      <td className="py-3.5 px-3 font-sans text-slate-700">
                        {m.recorded_by_name || profiles.find(profile => profile.id === m.recorded_by)?.full_name || m.recorded_by}
                      </td>
                      <td className="py-3.5 px-4 font-sans text-xs text-slate-600">
                        {m.reference_id && <span className="font-mono text-slate-900 font-bold mr-1.5">{m.reference_id}</span>}
                        {m.supplier && <span className="text-slate-500 mr-1.5">[{m.supplier}]</span>}
                        {m.notes}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {stockTakeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Record Physical Count</h2>
                <p className="mt-0.5 text-xs text-slate-500">{stockTakeProduct.name} · {branches.find(branch => branch.id === stockTakeBranchId)?.name}</p>
              </div>
              <button type="button" onClick={() => setStockTakeProduct(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close stock count form">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleStockTakeSubmit} className="space-y-4 p-5">
              {stockTakeStatus && stockTakeProduct && (
                <div className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${stockTakeStatus.error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} role="alert">
                  {stockTakeStatus.text}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <span className="block text-[10px] font-bold uppercase text-slate-500">System Quantity</span>
                  <strong className="mt-1 block font-mono text-lg text-slate-900">{stockTakeSystemQuantity} {stockTakeProduct.unit}</strong>
                </div>
                <label className="rounded-xl bg-amber-50 p-3">
                  <span className="block text-[10px] font-bold uppercase text-amber-800">Physical Count</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    value={physicalCount}
                    onChange={event => setPhysicalCount(event.target.value)}
                    className="mt-1 block min-h-8 w-full bg-transparent font-mono text-lg font-bold text-slate-900 outline-none"
                  />
                  <span className="text-[10px] text-slate-500">{stockTakeProduct.unit}</span>
                </label>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
                <span className="font-bold text-slate-600">Difference (physical − system)</span>
                <strong className={`font-mono text-sm ${(Number(physicalCount || 0) - stockTakeSystemQuantity) < 0 ? 'text-rose-700' : (Number(physicalCount || 0) - stockTakeSystemQuantity) > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                  {(Number(physicalCount || 0) - stockTakeSystemQuantity) > 0 ? '+' : ''}{Number(physicalCount || 0) - stockTakeSystemQuantity} {stockTakeProduct.unit}
                </strong>
              </div>
              <label className="block text-xs font-bold text-slate-700">
                Adjustment Reason
                <textarea
                  required
                  rows={3}
                  value={adjustmentReason}
                  onChange={event => setAdjustmentReason(event.target.value)}
                  placeholder="Explain the difference (e.g. damaged, expired, missing, recount)"
                  className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal text-slate-900"
                />
              </label>
              <p className="text-[10px] text-slate-500">Recorded by {currentUser?.full_name || currentUser?.email || 'current user'} · {formatDateTime(new Date().toISOString())}</p>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button type="button" onClick={() => setStockTakeProduct(null)} className="min-h-10 rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="min-h-10 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {isSubmitting ? 'Saving count…' : 'Save Stock Count'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
