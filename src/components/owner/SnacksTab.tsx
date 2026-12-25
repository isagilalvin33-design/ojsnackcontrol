import React, { useEffect, useState } from 'react';
import { Product, Category, Branch, BranchInventory } from '../../types';
import { db } from '../../lib/db';
import { formatUGX, formatNumber } from '../../lib/formatters';
import { useAuth } from '../../context/AuthContext';
import { Plus, Search, Edit2, Filter, AlertCircle, Check, X, Cookie, Sparkles } from 'lucide-react';

interface SnacksTabProps {
  products: Product[];
  categories: Category[];
  branches: Branch[];
  inventory: BranchInventory[];
  onRefresh: () => void;
  createProductRequest?: boolean;
  onCreateProductRequestHandled?: () => void;
}

export const SnacksTab: React.FC<SnacksTabProps> = ({
  products,
  categories,
  branches,
  inventory,
  onRefresh,
  createProductRequest = false,
  onCreateProductRequestHandled,
}) => {
  const { currentUser } = useAuth();
  const availableBranches = branches.filter(branch =>
    branch.is_active && (
      currentUser?.role === 'owner' ||
      currentUser?.assigned_branch_ids?.includes(branch.id)
    )
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [buyingPrice, setBuyingPrice] = useState<number>(1000);
  const [sellingPrice, setSellingPrice] = useState<number>(2000);
  const [minStockLevel, setMinStockLevel] = useState<number>(15);
  const [unit, setUnit] = useState('piece');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setName('');
    setCategoryId(categories[0]?.id || '');
    setSku(`SNK-UG-${String(products.length + 1).padStart(3, '0')}`);
    setBarcode('');
    setBuyingPrice(1000);
    setSellingPrice(2000);
    setMinStockLevel(15);
    setUnit('piece');
    setIsActive(true);
    setSelectedBranchIds([]);
    setFormError('');
    setModalOpen(true);
  };

  useEffect(() => {
    if (!createProductRequest) return;
    openCreateModal();
    onCreateProductRequestHandled?.();
  }, [createProductRequest]);

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setName(p.name);
    setCategoryId(p.category_id);
    setSku(p.sku);
    setBarcode(p.barcode || '');
    setBuyingPrice(p.buying_price);
    setSellingPrice(p.selling_price);
    setMinStockLevel(p.min_stock_level);
    setUnit(p.unit || 'piece');
    setIsActive(p.is_active);
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sku.trim() || !categoryId) {
      setFormError('Product name, SKU, and category are required');
      return;
    }
    if (!editingProduct && selectedBranchIds.length === 0) {
      setFormError('Select at least one active branch for this product.');
      return;
    }
    if (
      !Number.isFinite(buyingPrice) ||
      buyingPrice < 0 ||
      !Number.isFinite(sellingPrice) ||
      sellingPrice < 0
    ) {
      setFormError('Buying and selling prices must be non-negative numbers.');
      return;
    }
    if (sellingPrice < buyingPrice) {
      if (!window.confirm('Notice: Selling price is less than buying price. Continue?')) {
        return;
      }
    }

    setIsSaving(true);
    setFormError('');
    try {
      if (editingProduct) {
        await db.updateProduct(editingProduct.id, {
          name: name.trim(),
          category_id: categoryId,
          sku: sku.trim().toUpperCase(),
          barcode: barcode.trim() || undefined,
          buying_price: Number(buyingPrice),
          selling_price: Number(sellingPrice),
          min_stock_level: Number(minStockLevel),
          unit,
          is_active: isActive,
        });
      } else {
        await db.createProduct({
          name: name.trim(),
          category_id: categoryId,
          sku: sku.trim().toUpperCase(),
          barcode: barcode.trim() || undefined,
          buying_price: Number(buyingPrice),
          selling_price: Number(sellingPrice),
          min_stock_level: Number(minStockLevel),
          unit,
          is_active: isActive,
        }, selectedBranchIds);
      }
      setModalOpen(false);
      onRefresh();
    } catch (err: any) {
      setFormError(err.message || 'Error saving snack');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleProductActive = async (p: Product) => {
    try {
      await db.updateProduct(p.id, { is_active: !p.is_active });
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to toggle status');
    }
  };

  // Filtered products list
  const filteredProducts = products.filter(p => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat = selectedCategory === 'all' || p.category_id === selectedCategory;
    return matchesSearch && matchesCat;
  });

  const getAvailableStock = (productId: string) => {
    const stockByBranch = branches
      .filter(branch => branch.is_active)
      .flatMap(branch => {
        const stock = inventory.find(item => item.branch_id === branch.id && item.product_id === productId);
        return stock ? [{ branchName: branch.name, quantity: stock.current_stock }] : [];
      });

    return {
      total: stockByBranch.reduce((sum, stock) => sum + stock.quantity, 0),
      branches: stockByBranch,
    };
  };

  // Calculate live margin preview for form
  const previewMargin =
    sellingPrice > 0 ? Math.round(((sellingPrice - buyingPrice) / sellingPrice) * 100) : 0;
  const previewProfit = sellingPrice - buyingPrice;

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
            Products & Snacks Catalog
          </h1>
          <p className="text-xs text-slate-500 mt-1">
                Add products to selected branches and manage their catalog details.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors shadow-xs shrink-0 cursor-pointer touch-manipulation sm:w-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search snacks by name or SKU..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full min-h-12 pl-10 pr-3.5 py-2.5 text-base sm:text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900 shadow-xs"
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

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`min-h-10 px-3 py-2 rounded-xl font-bold transition-all whitespace-nowrap cursor-pointer touch-manipulation ${
              selectedCategory === 'all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            All Items ({products.length})
          </button>
          {categories.map(c => {
            const count = products.filter(p => p.category_id === c.id).length;
            return (
              <button
                key={c.id}
                onClick={() => setSelectedCategory(c.id)}
                className={`min-h-10 px-3 py-2 rounded-xl font-bold transition-all whitespace-nowrap cursor-pointer touch-manipulation ${
                  selectedCategory === c.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {c.name} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
        <div className="divide-y divide-slate-100 sm:hidden">
          {filteredProducts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No products match this search or category.</div>
          ) : filteredProducts.map(p => {
            const category = categories.find(c => c.id === p.category_id);
            const profit = p.selling_price - p.buying_price;
            const margin = p.selling_price > 0 ? Math.round((profit / p.selling_price) * 100) : 0;
            const availableStock = getAvailableStock(p.id);
            return (
              <article key={p.id} className={`space-y-3 p-3.5 ${!p.is_active ? 'bg-slate-50 opacity-70' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-sm font-extrabold text-slate-900">{p.name}</h2>
                    <p className="mt-1 truncate font-mono text-[11px] text-slate-500">{p.sku} · {category?.name || 'Uncategorized'}</p>
                  </div>
                  <span className={`shrink-0 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                    p.is_active ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-100 text-slate-600'
                  }`}>
                    {p.is_active ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                  <div className="col-span-2 rounded-lg border border-slate-200 bg-white p-2.5">
                    <span className="block text-[10px] text-slate-500">Available stock · all branches</span>
                    <strong className="font-mono text-base font-black text-slate-900">{formatNumber(availableStock.total)} <span className="font-sans text-xs font-semibold">{p.unit}</span></strong>
                    {availableStock.branches.length > 0 && (
                      <span className="mt-1 block text-[10px] text-slate-500">
                        {availableStock.branches.map(stock => `${stock.branchName}: ${formatNumber(stock.quantity)}`).join(' · ')}
                      </span>
                    )}
                  </div>
                  <div><span className="block text-[10px] text-slate-500">Cost</span><span className="font-mono font-semibold">{formatUGX(p.buying_price)}</span></div>
                  <div className="text-right"><span className="block text-[10px] text-slate-500">Selling price</span><span className="font-mono font-bold text-slate-900">{formatUGX(p.selling_price)}</span></div>
                  <div><span className="block text-[10px] text-slate-500">Profit / {p.unit}</span><span className="font-mono font-bold text-emerald-700">{formatUGX(profit)}</span></div>
                  <div className="text-right"><span className="block text-[10px] text-slate-500">Margin · Alert at</span><span className="font-mono font-semibold">{margin}% · {p.min_stock_level} {p.unit}s</span></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => toggleProductActive(p)}
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 touch-manipulation"
                  >
                    {p.is_active ? 'Disable product' : 'Enable product'}
                  </button>
                  <button
                    onClick={() => openEditModal(p)}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white touch-manipulation"
                  >
                    <Edit2 className="h-3.5 w-3.5" /> Edit product
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Snack Item</th>
                <th className="py-3 px-3">SKU</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3 text-right">Available Stock</th>
                <th className="py-3 px-3 text-right">Buying Cost</th>
                <th className="py-3 px-3 text-right">Selling Price</th>
                <th className="py-3 px-3 text-right">Gross Profit</th>
                <th className="py-3 px-3 text-right">Margin %</th>
                <th className="py-3 px-3 text-center">Min Alert</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-slate-400 text-xs">
                    No snack products found matching your filter criteria.
                  </td>
                </tr>
              ) : (
                filteredProducts.map(p => {
                  const cat = categories.find(c => c.id === p.category_id);
                  const profit = p.selling_price - p.buying_price;
                  const margin = p.selling_price > 0 ? Math.round((profit / p.selling_price) * 100) : 0;
                  const availableStock = getAvailableStock(p.id);

                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !p.is_active ? 'opacity-60 bg-slate-50/50' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        <div>{p.name}</div>
                        <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                          Per {p.unit} {p.barcode ? `· Barcode: ${p.barcode}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono font-medium text-slate-600 text-[11px]">
                        {p.sku}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 font-medium">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px]">
                          {cat?.name || 'Snacks'}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <div className="font-mono text-sm font-black tabular-nums text-slate-900">
                          {formatNumber(availableStock.total)} <span className="font-sans text-[10px] font-semibold text-slate-500">{p.unit}</span>
                        </div>
                        {availableStock.branches.length > 0 && (
                          <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                            {availableStock.branches.map(stock => (
                              <div key={stock.branchName}>{stock.branchName}: {formatNumber(stock.quantity)}</div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-slate-600 font-mono">
                        {formatUGX(p.buying_price)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-bold text-slate-900 font-mono">
                        {formatUGX(p.selling_price)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-emerald-700 font-bold font-mono">
                        +{formatUGX(profit)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-bold font-mono">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] ${margin >= 40 ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                          {margin}%
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center tabular-nums font-mono font-bold text-slate-600">
                        {p.min_stock_level}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <button
                          onClick={() => toggleProductActive(p)}
                          className={`px-2.5 py-1 text-[10px] font-bold rounded-lg border cursor-pointer transition-colors ${
                            p.is_active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                          }`}
                        >
                          {p.is_active ? 'Active' : 'Disabled'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => openEditModal(p)}
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          title="Edit Snack Details"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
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

      {/* Add / Edit Snack Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                {editingProduct ? 'Edit Snack Details' : 'Add New Snack to Menu'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                aria-label="Close product form"
                className="min-h-11 min-w-11 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center font-bold touch-manipulation"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 overflow-y-auto p-4 sm:p-6">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
                  {formError}
                </div>
              )}

              {!editingProduct && (
                <fieldset className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <legend className="px-1 text-xs font-bold text-slate-800">Add product to branches *</legend>
                  <p className="mb-2 text-[11px] text-slate-500">The product will be available in the catalog; inventory records are initialized only for selected branches.</p>
                  <div className="max-h-32 space-y-1 overflow-y-auto">
                    {availableBranches.map(branch => (
                      <label key={branch.id} className="flex min-h-9 items-center gap-2 text-xs text-slate-800">
                        <input
                          type="checkbox"
                          checked={selectedBranchIds.includes(branch.id)}
                          onChange={() => setSelectedBranchIds(current => current.includes(branch.id)
                            ? current.filter(id => id !== branch.id)
                            : [...current, branch.id])}
                        />
                        <span className="font-semibold">{branch.name}</span>
                        <span className="ml-auto font-mono text-slate-500">{branch.code}</span>
                      </label>
                    ))}
                    {availableBranches.length === 0 && <p className="text-xs text-slate-500">No active branches are assigned to your account.</p>}
                  </div>
                </fieldset>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Snack Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Crispy Vegetable Samosa"
                  className="w-full min-h-11 px-3.5 py-2.5 text-base sm:text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Category *
                  </label>
                  <select
                    value={categoryId}
                    onChange={e => setCategoryId(e.target.value)}
                    required
                    className="w-full min-h-11 px-3.5 py-2.5 text-base sm:text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900 font-medium"
                  >
                    {categories.length === 0 && <option value="">No categories available</option>}
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Unit of Measure
                  </label>
                  <input
                    type="text"
                    value={unit}
                    onChange={e => setUnit(e.target.value)}
                    placeholder="e.g. piece, packet, bottle"
                    className="w-full min-h-11 px-3.5 py-2.5 text-base sm:text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    SKU Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={sku}
                    onChange={e => setSku(e.target.value)}
                    placeholder="SNK-SAM-001"
                    className="w-full min-h-11 px-3.5 py-2.5 text-base sm:text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 uppercase font-mono text-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Barcode (Optional)
                  </label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={e => setBarcode(e.target.value)}
                    placeholder="6161100..."
                    className="w-full min-h-11 px-3.5 py-2.5 text-base sm:text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono text-slate-900"
                  />
                </div>
              </div>

              {/* Pricing & Profit Calculation */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Buying / Cost Price (UGX) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={buyingPrice}
                      onChange={e => setBuyingPrice(Number(e.target.value))}
                      className="w-full min-h-11 px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 font-mono tabular-nums text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Selling Price (UGX) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      required
                      value={sellingPrice}
                      onChange={e => setSellingPrice(Number(e.target.value))}
                      className="w-full min-h-11 px-3 py-2 text-base sm:text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-900 font-mono tabular-nums font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200">
                  <span className="text-slate-500 font-medium">Gross Margin Live Calculator:</span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-bold text-emerald-700">
                      +{formatUGX(previewProfit)} profit
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-bold text-slate-900 px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[11px]">
                      {previewMargin}% Margin
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Minimum Stock Alert Threshold ({unit}s)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={minStockLevel}
                  onChange={e => setMinStockLevel(Number(e.target.value))}
                  className="w-full min-h-11 px-3.5 py-2.5 text-base sm:text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono tabular-nums text-slate-900"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Triggers low-stock alerts when any branch inventory reaches or drops below this count
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="activeCheck"
                  checked={isActive}
                  onChange={e => setIsActive(e.target.checked)}
                  className="w-4 h-4 rounded text-slate-900 focus:ring-slate-900 cursor-pointer"
                />
                <label htmlFor="activeCheck" className="text-xs text-slate-700 font-medium cursor-pointer">
                  Snack is active and enabled for sales across retail branches
                </label>
              </div>

              <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2.5 border-t border-slate-200 bg-white px-4 pt-4 sm:-mx-6 sm:px-6">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-11 px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer touch-manipulation"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || categories.length === 0}
                  className="min-h-11 px-4 py-2.5 text-xs font-bold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors shadow-xs cursor-pointer disabled:opacity-50 touch-manipulation"
                >
                  {isSaving ? 'Saving…' : editingProduct ? 'Save product' : 'Add product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
