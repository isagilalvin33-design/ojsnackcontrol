import React, { useState } from 'react';
import { Sale, Branch, Product, BranchInventory, Expense, StockMovement } from '../../types';
import { StatCard } from '../common/StatCard';
import { formatUGX, formatNumber, formatDateTime } from '../../lib/formatters';
import {
  AlertTriangle,
  TrendingUp,
  ArrowUpRight,
  Store,
  Package,
  Banknote,
  Receipt,
  Wallet,
  Sparkles,
  ArrowRight,
  PlusCircle,
  FileSpreadsheet,
} from 'lucide-react';

interface OverviewTabProps {
  sales: Sale[];
  branches: Branch[];
  products: Product[];
  inventory: BranchInventory[];
  movements: StockMovement[];
  expenses: Expense[];
  onNavigateTab: (tab: string) => void;
  onAddProduct: () => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  sales,
  branches,
  products,
  inventory,
  movements,
  expenses,
  onNavigateTab,
  onAddProduct,
}) => {
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');

  // Filter sales based on selected date and branch
  const now = new Date();
  const filteredSales = sales.filter(s => {
    if (selectedBranchId !== 'all' && s.branch_id !== selectedBranchId) return false;

    const saleDate = new Date(s.created_at);
    if (dateFilter === 'today') {
      return (
        saleDate.getDate() === now.getDate() &&
        saleDate.getMonth() === now.getMonth() &&
        saleDate.getFullYear() === now.getFullYear()
      );
    }
    if (dateFilter === 'week') {
      const diffTime = Math.abs(now.getTime() - saleDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays <= 7;
    }
    if (dateFilter === 'month') {
      return (
        saleDate.getMonth() === now.getMonth() &&
        saleDate.getFullYear() === now.getFullYear()
      );
    }
    return true;
  });

  const filteredExpenses = expenses.filter(e => {
    if (selectedBranchId !== 'all' && e.branch_id && e.branch_id !== selectedBranchId) return false;
    const expDate = new Date(e.date);
    if (dateFilter === 'today') {
      return (
        expDate.getDate() === now.getDate() &&
        expDate.getMonth() === now.getMonth() &&
        expDate.getFullYear() === now.getFullYear()
      );
    }
    if (dateFilter === 'week') {
      const diffTime = Math.abs(now.getTime() - expDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays <= 7;
    }
    if (dateFilter === 'month') {
      return (
        expDate.getMonth() === now.getMonth() &&
        expDate.getFullYear() === now.getFullYear()
      );
    }
    return true;
  });

  // Calculate Key Financial Metrics
  const totalRevenue = filteredSales.reduce((sum, s) => sum + Number(s.total_amount), 0);
  const totalCogs = filteredSales.reduce((sum, s) => sum + Number(s.total_cost), 0);
  const grossProfit = totalRevenue - totalCogs;
  const grossMarginPct = totalRevenue > 0 ? Math.round((grossProfit / totalRevenue) * 100) : 0;
  const totalExpenses = filteredExpenses.reduce((sum, e) => sum + Number(e.amount), 0);
  const netProfit = grossProfit - totalExpenses;
  const netMarginPct = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0;

  const activeProducts = products.filter(product => product.is_active);
  const activeBranches = branches.filter(branch => branch.is_active);
  const inventoryBranches = selectedBranchId === 'all'
    ? activeBranches
    : activeBranches.filter(branch => branch.id === selectedBranchId);
  const inventorySummary = inventoryBranches.flatMap(branch => activeProducts.map(product => {
    const stock = inventory.find(item => item.branch_id === branch.id && item.product_id === product.id)?.current_stock ?? 0;
    return { stock, minimum: product.min_stock_level };
  })).reduce(
    (summary, row) => {
      if (row.stock === 0) summary.out += 1;
      else if (row.stock <= row.minimum) summary.low += 1;
      else summary.in += 1;
      return summary;
    },
    { in: 0, low: 0, out: 0 }
  );
  const recentMovements = movements
    .filter(movement => selectedBranchId === 'all' || movement.branch_id === selectedBranchId)
    .slice(0, 5);

  // Identify Low Stock Alerts
  const lowStockItems: {
    product: Product;
    branch: Branch;
    currentStock: number;
  }[] = [];

  for (const b of branches) {
    for (const p of products) {
      if (!p.is_active) continue;
      const inv = inventory.find(i => i.branch_id === b.id && i.product_id === p.id);
      const stock = inv ? inv.current_stock : 0;
      if (stock <= p.min_stock_level) {
        lowStockItems.push({
          product: p,
          branch: b,
          currentStock: stock,
        });
      }
    }
  }

  // Branch Performance Table Data
  const branchPerformances = branches.map(b => {
    const bSales = filteredSales.filter(s => s.branch_id === b.id);
    const bRev = bSales.reduce((sum, s) => sum + Number(s.total_amount), 0);
    const bCost = bSales.reduce((sum, s) => sum + Number(s.total_cost), 0);
    const bGross = bRev - bCost;
    const bExp = filteredExpenses.filter(e => e.branch_id === b.id).reduce((sum, e) => sum + Number(e.amount), 0);
    const bMargin = bRev > 0 ? Math.round((bGross / bRev) * 100) : 0;

    return {
      branch: b,
      txCount: bSales.length,
      revenue: bRev,
      cogs: bCost,
      grossProfit: bGross,
      margin: bMargin,
      expenses: bExp,
      netProfit: bGross - bExp,
    };
  });

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Filter & Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Executive Financial Overview
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time multi-branch revenues, ingredient cost snapshots, and net operating margins in Uganda Shillings (UGX)
          </p>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5">
          {/* Branch Filter */}
          <select
            value={selectedBranchId}
            onChange={e => setSelectedBranchId(e.target.value)}
            className="min-h-11 w-full sm:w-auto px-3.5 py-2 text-base sm:text-xs bg-white border border-slate-300 rounded-xl text-slate-800 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-xs cursor-pointer"
          >
            <option value="all">All Branches ({branches.length})</option>
            {branches.map(b => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>

          {/* Date Segmented Control */}
          <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            {(['all', 'today', 'week', 'month'] as const).map(period => (
              <button
                key={period}
                onClick={() => setDateFilter(period)}
                className={`min-h-10 px-3 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer touch-manipulation ${
                  dateFilter === period
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {period === 'all'
                  ? 'All Time'
                  : period === 'today'
                  ? 'Today'
                  : period === 'week'
                  ? '7 Days'
                  : 'This Month'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Products &amp; Snacks</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Add every item you sell, set its cost and selling price, and manage it in your catalog.
              <span className="font-bold text-slate-800"> {products.length} products listed.</span>
            </p>
          </div>
        </div>
        <button
          onClick={onAddProduct}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-slate-800 touch-manipulation sm:w-auto"
        >
          <PlusCircle className="h-4 w-4 text-amber-400" />
          Add a product
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Live Inventory</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Counts reflect active product and branch inventory records.</p>
          </div>
          <button onClick={() => onNavigateTab('inventory')} className="text-xs font-bold text-amber-700 hover:text-amber-800">Open Stock Taking →</button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3"><span className="block text-[10px] font-bold uppercase text-slate-500">Active Products</span><strong className="mt-1 block font-mono text-lg text-slate-900">{formatNumber(activeProducts.length)}</strong></div>
          <div className="rounded-xl bg-emerald-50 p-3"><span className="block text-[10px] font-bold uppercase text-emerald-800">In Stock</span><strong className="mt-1 block font-mono text-lg text-emerald-900">{formatNumber(inventorySummary.in)}</strong></div>
          <div className="rounded-xl bg-amber-50 p-3"><span className="block text-[10px] font-bold uppercase text-amber-800">Low Stock</span><strong className="mt-1 block font-mono text-lg text-amber-900">{formatNumber(inventorySummary.low)}</strong></div>
          <div className="rounded-xl bg-rose-50 p-3"><span className="block text-[10px] font-bold uppercase text-rose-800">Out of Stock</span><strong className="mt-1 block font-mono text-lg text-rose-900">{formatNumber(inventorySummary.out)}</strong></div>
        </div>
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Recent Stock Movements</h3>
          {recentMovements.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No stock movements have been recorded.</p>
          ) : (
            <div className="mt-2 divide-y divide-slate-100">
              {recentMovements.map(movement => {
                const product = products.find(item => item.id === movement.product_id);
                const branch = branches.find(item => item.id === movement.branch_id);
                return (
                  <div key={movement.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-800">{movement.product_name || product?.name || 'Product'} <span className="font-normal text-slate-500">· {branch?.name || movement.branch_name || 'Branch'} · {movement.movement_type.replace('_', ' ')}</span></p>
                      <p className="mt-0.5 text-[10px] text-slate-500">{formatDateTime(movement.created_at)}</p>
                    </div>
                    <strong className={`shrink-0 font-mono tabular-nums ${movement.quantity_change > 0 ? 'text-emerald-700' : movement.quantity_change < 0 ? 'text-rose-700' : 'text-slate-600'}`}>
                      {movement.quantity_change > 0 ? '+' : ''}{movement.quantity_change} {product?.unit || ''}
                    </strong>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* KPI Stat Cards Grid with Icons */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
        <StatCard
          label="Total Revenue"
          value={formatUGX(totalRevenue)}
          subtext={`${filteredSales.length} snack orders`}
          trend={`${formatNumber(filteredSales.length)} tx`}
          trendPositive={true}
          icon={Banknote}
          variant="accent"
        />
        <StatCard
          label="Cost of Goods (COGS)"
          value={formatUGX(totalCogs)}
          subtext="Actual recorded item costs"
          icon={Receipt}
          variant="default"
        />
        <StatCard
          label="Gross Profit"
          value={formatUGX(grossProfit)}
          subtext={`${grossMarginPct}% gross margin`}
          trend={`${grossMarginPct}%`}
          trendPositive={grossMarginPct >= 40}
          icon={TrendingUp}
          variant="success"
        />
        <StatCard
          label="Operating Expenses"
          value={formatUGX(totalExpenses)}
          subtext={`${filteredExpenses.length} rent & utilities vouchers`}
          icon={Wallet}
          variant="default"
        />
        <StatCard
          label="Estimated Net Profit"
          value={formatUGX(netProfit)}
          subtext={`${netMarginPct}% net margin`}
          trend={netProfit >= 0 ? '+ Net Profit' : '- Net Loss'}
          trendPositive={netProfit >= 0}
          icon={Sparkles}
          variant={netProfit >= 0 ? 'success' : 'alert'}
        />
      </div>

      {/* Executive P&L Financial Flow Strip */}
      <div className="p-3 sm:p-5 bg-white border border-slate-200/90 rounded-2xl shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Income Statement Waterfall (Uganda Retail Operations)
          </div>
          <button
            onClick={() => onNavigateTab('reports')}
            className="text-xs font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1"
          >
            <span>Full Statement of Operations</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3 items-center text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200/60 rounded-xl">
            <span className="text-slate-500 text-[10px] uppercase font-bold block">1. Gross Revenue</span>
            <span className="font-extrabold text-slate-900 text-sm tabular-nums font-mono mt-1 block">
              {formatUGX(totalRevenue)}
            </span>
          </div>

          <div className="p-3 bg-rose-50/50 border border-rose-100 rounded-xl">
            <span className="text-rose-600 text-[10px] uppercase font-bold block">2. Less: COGS</span>
            <span className="font-bold text-rose-700 text-sm tabular-nums font-mono mt-1 block">
              -{formatUGX(totalCogs)}
            </span>
          </div>

          <div className="p-3 bg-amber-50/60 border border-amber-200/70 rounded-xl">
            <span className="text-amber-800 text-[10px] uppercase font-bold block">3. Gross Margin ({grossMarginPct}%)</span>
            <span className="font-extrabold text-amber-900 text-sm tabular-nums font-mono mt-1 block">
              ={formatUGX(grossProfit)}
            </span>
          </div>

          <div className="p-3 bg-rose-50/50 border border-rose-100 rounded-xl">
            <span className="text-rose-600 text-[10px] uppercase font-bold block">4. Less: Operating Expenses</span>
            <span className="font-bold text-rose-700 text-sm tabular-nums font-mono mt-1 block">
              -{formatUGX(totalExpenses)}
            </span>
          </div>

          <div className={`p-3 rounded-xl border ${netProfit >= 0 ? 'bg-emerald-50/80 border-emerald-300' : 'bg-rose-50 border-rose-200'}`}>
            <span className={`text-[10px] uppercase font-bold block ${netProfit >= 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
              5. Estimated Net Profit
            </span>
            <span className={`font-black text-sm tabular-nums font-mono mt-1 block ${netProfit >= 0 ? 'text-emerald-950' : 'text-rose-950'}`}>
              {formatUGX(netProfit)}
            </span>
          </div>
        </div>
      </div>

      {/* Main Grid: Branch Comparison Table & Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Branch Comparison Table (2 Cols) */}
        <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-2xl p-3 sm:p-6 shadow-xs">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Branch Location Performance Matrix</h2>
              <p className="text-xs text-slate-500 mt-0.5">Live metrics across Kampala, Wandegeya, Nakawa, and Ntinda</p>
            </div>
            <button
              onClick={() => onNavigateTab('branches')}
              className="text-xs font-bold text-slate-700 hover:text-slate-950 flex items-center gap-1 group cursor-pointer"
            >
              <span>Manage Branches</span>
              <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </button>
          </div>

          <div className="hidden lg:block overflow-x-auto mt-4">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-bold">
                  <th className="py-2.5 pr-3">Branch Location</th>
                  <th className="py-2.5 px-3 text-right">Orders</th>
                  <th className="py-2.5 px-3 text-right">Revenue (UGX)</th>
                  <th className="py-2.5 px-3 text-right">COGS (UGX)</th>
                  <th className="py-2.5 px-3 text-right">Gross Profit</th>
                  <th className="py-2.5 px-3 text-right">Margin</th>
                  <th className="py-2.5 pl-3 text-right">Net Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchPerformances.map(bp => (
                  <tr key={bp.branch.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 pr-3 font-bold text-slate-900">
                      <div>{bp.branch.name}</div>
                      <div className="text-[10px] text-slate-500 font-mono font-normal">
                        {bp.branch.code} · {bp.branch.location}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-slate-700 font-medium font-mono">
                      {bp.txCount}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-slate-900 font-bold font-mono">
                      {formatUGX(bp.revenue)}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-slate-600 font-mono">
                      {formatUGX(bp.cogs)}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums text-emerald-700 font-bold font-mono">
                      {formatUGX(bp.grossProfit)}
                    </td>
                    <td className="py-3.5 px-3 text-right tabular-nums font-bold font-mono">
                      <span className={`px-2 py-0.5 rounded text-[10px] ${bp.margin >= 40 ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                        {bp.margin}%
                      </span>
                    </td>
                    <td className="py-3.5 pl-3 text-right tabular-nums font-extrabold text-slate-900 font-mono">
                      {formatUGX(bp.netProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lg:hidden mt-3 space-y-2.5">
            {branchPerformances.map(bp => (
              <article key={bp.branch.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-900">{bp.branch.name}</h3>
                    <p className="mt-0.5 truncate text-[10px] text-slate-500">
                      {bp.branch.code} · {bp.branch.location}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-white px-2 py-1 text-[10px] font-bold text-slate-600">
                    {bp.txCount} orders
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-200 pt-2.5 text-xs">
                  <div>
                    <span className="block text-[10px] text-slate-500">Revenue</span>
                    <span className="font-mono font-bold text-slate-900">{formatUGX(bp.revenue)}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-slate-500">Gross profit · {bp.margin}%</span>
                    <span className="font-mono font-bold text-emerald-700">{formatUGX(bp.grossProfit)}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-500">COGS</span>
                    <span className="font-mono text-slate-700">{formatUGX(bp.cogs)}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-slate-500">Net profit</span>
                    <span className="font-mono font-extrabold text-slate-900">{formatUGX(bp.netProfit)}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* Low Stock Watchlist (1 Col) */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <h2 className="text-sm font-bold text-slate-900">Low Stock Watchlist</h2>
              </div>
              <span className="text-xs font-bold text-rose-700 font-mono bg-rose-50 px-2 py-0.5 rounded-md">
                {lowStockItems.length} alerts
              </span>
            </div>

            <div className="mt-3.5 space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {lowStockItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  All snacks are adequately stocked across branches.
                </div>
              ) : (
                lowStockItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 border border-amber-200/80 bg-amber-50/40 rounded-xl flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">
                        {item.product.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.branch.name} · Min: {item.product.min_stock_level} {item.product.unit}s
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-rose-700 tabular-nums font-mono text-sm">
                        {item.currentStock} left
                      </div>
                      <button
                        onClick={() => onNavigateTab('grns')}
                        className="text-[11px] text-amber-700 font-bold hover:underline cursor-pointer"
                      >
                        Create GRN
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 mt-4">
            <button
              onClick={() => onNavigateTab('inventory')}
              className="w-full py-2.5 text-xs font-bold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors text-center cursor-pointer"
            >
              Open Complete Inventory Ledger
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
