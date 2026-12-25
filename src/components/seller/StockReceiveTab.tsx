import React, { useState } from 'react';
import { Product, Branch, BranchInventory, StockMovement, Category } from '../../types';
import { db } from '../../lib/db';
import { useAuth } from '../../context/AuthContext';
import { formatUGX, formatDateTime } from '../../lib/formatters';
import { CheckCircle2, AlertCircle, History, PackagePlus, Plus, X } from 'lucide-react';

interface StockReceiveTabProps {
  products: Product[];
  categories: Category[];
  currentBranch: Branch | null;
  inventory: BranchInventory[];
  movements: StockMovement[];
  onRefresh: () => void;
}

export const StockReceiveTab: React.FC<StockReceiveTabProps> = ({
  products,
  categories,
  currentBranch,
  inventory,
  movements,
  onRefresh,
}) => {
  const { currentUser } = useAuth();
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');
  const [quantity, setQuantity] = useState<number>(30);
  const [supplier, setSupplier] = useState('Central Bakery Kitchen, Kawempe');
  const [notes, setNotes] = useState('Morning batch intake');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [newProductName, setNewProductName] = useState('');
  const [newProductSku, setNewProductSku] = useState('');
  const [newProductCategoryId, setNewProductCategoryId] = useState('');
  const [newProductBuyingPrice, setNewProductBuyingPrice] = useState(1000);
  const [newProductSellingPrice, setNewProductSellingPrice] = useState(2000);
  const [newProductUnit, setNewProductUnit] = useState('piece');
  const [newProductMinStock, setNewProductMinStock] = useState(10);

  if (!currentBranch) {
    return (
      <div className="p-12 text-center text-xs text-slate-500 bg-white border border-slate-200 rounded-2xl">
        Please select an authorized branch to receive stock.
      </div>
    );
  }

  const selectedProduct = products.find(p => p.id === selectedProductId) || products[0];
  const currentInv = inventory.find(
    i => i.branch_id === currentBranch.id && i.product_id === selectedProductId
  );
  const currentStock = currentInv ? currentInv.current_stock : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || quantity <= 0) {
      setStatusMessage({ text: 'Please enter a valid quantity greater than zero', error: true });
      return;
    }
    if (!currentUser) {
      setStatusMessage({ text: 'Your authenticated account could not be verified. Sign in again and retry.', error: true });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await db.receiveStock({
        branchId: currentBranch.id,
        productId: selectedProduct.id,
        quantity: Number(quantity),
        recordedBy: currentUser.id,
        supplier: supplier.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      setStatusMessage({
        text: `Received ${quantity} ${selectedProduct.unit}s of "${selectedProduct.name}". New branch stock: ${res.newStock} units.`,
      });
      setQuantity(30);
      onRefresh();
    } catch (err: any) {
      setStatusMessage({ text: err.message || 'Stock receive failed', error: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateProduct = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentUser || !newProductName.trim() || !newProductSku.trim() || !newProductCategoryId) {
      setStatusMessage({ text: 'Enter the product details and choose a category.', error: true });
      return;
    }
    if (
      quantity <= 0 ||
      !Number.isFinite(newProductBuyingPrice) ||
      newProductBuyingPrice < 0 ||
      !Number.isFinite(newProductSellingPrice) ||
      newProductSellingPrice < 0 ||
      newProductMinStock < 0
    ) {
      setStatusMessage({ text: 'Enter valid non-negative prices, minimum stock, and an initial quantity greater than zero.', error: true });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      const product = await db.createProduct({
        name: newProductName.trim(),
        category_id: newProductCategoryId,
        sku: newProductSku.trim().toUpperCase(),
        buying_price: Number(newProductBuyingPrice),
        selling_price: Number(newProductSellingPrice),
        min_stock_level: Number(newProductMinStock),
        unit: newProductUnit.trim() || 'piece',
        is_active: true,
      }, [currentBranch.id], Number(quantity), supplier.trim() || undefined, notes.trim() || undefined);
      setSelectedProductId(product.id);
      setStatusMessage({
        text: `Added "${product.name}" to ${currentBranch.name} with ${quantity} ${product.unit}(s) in stock.`,
      });
      setNewProductName('');
      setNewProductSku('');
      setNewProductCategoryId('');
      setAddProductOpen(false);
      onRefresh();
    } catch (error) {
      setStatusMessage({ text: error instanceof Error ? error.message : 'Could not add product to this branch.', error: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter recent intakes for this branch
  const branchIntakes = movements
    .filter(m => m.branch_id === currentBranch.id && m.movement_type === 'restock')
    .slice(0, 10);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pb-16 lg:pb-0">
      <div className="lg:col-span-12 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">New product for {currentBranch.name}</h2>
            <p className="mt-1 text-[11px] text-slate-500">Sellers can add products and initial stock only to their currently assigned branch.</p>
          </div>
          <button type="button" onClick={() => setAddProductOpen(open => !open)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white">
            {addProductOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {addProductOpen ? 'Cancel' : 'Add product'}
          </button>
        </div>
        {addProductOpen && (
          <form onSubmit={handleCreateProduct} className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-bold text-slate-700">Product name
              <input required value={newProductName} onChange={event => setNewProductName(event.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-normal text-slate-900" />
            </label>
            <label className="text-xs font-bold text-slate-700">SKU
              <input required value={newProductSku} onChange={event => setNewProductSku(event.target.value)} placeholder="e.g. SNK-001" className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-normal text-slate-900" />
            </label>
            <label className="text-xs font-bold text-slate-700">Category
              <select required value={newProductCategoryId} onChange={event => setNewProductCategoryId(event.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900">
                <option value="">Select category</option>
                {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-700">Unit
              <input required value={newProductUnit} onChange={event => setNewProductUnit(event.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-normal text-slate-900" />
            </label>
            <label className="text-xs font-bold text-slate-700">Buying price (UGX)
              <input required type="number" min="0" step="1" value={newProductBuyingPrice} onChange={event => setNewProductBuyingPrice(Number(event.target.value))} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-normal text-slate-900" />
            </label>
            <label className="text-xs font-bold text-slate-700">Selling price (UGX)
              <input required type="number" min="0" step="1" value={newProductSellingPrice} onChange={event => setNewProductSellingPrice(Number(event.target.value))} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-normal text-slate-900" />
            </label>
            <label className="text-xs font-bold text-slate-700">Low-stock alert
              <input required type="number" min="0" step="1" value={newProductMinStock} onChange={event => setNewProductMinStock(Number(event.target.value))} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-normal text-slate-900" />
            </label>
            <label className="text-xs font-bold text-slate-700">Initial quantity
              <input required type="number" min="1" step="1" value={quantity} onChange={event => setQuantity(Number(event.target.value))} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-normal text-slate-900" />
            </label>
            <div className="flex items-end sm:col-span-2 lg:col-span-4">
              <button type="submit" disabled={isSubmitting || categories.length === 0} className="min-h-11 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 disabled:opacity-50">
                {isSubmitting ? 'Adding product…' : `Add product and ${quantity} units to ${currentBranch.name}`}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Restock Intake Form (7 Cols on desktop, 1 col on mobile) */}
      <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs">
        <div className="pb-3 border-b border-slate-200 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold shrink-0">
            <PackagePlus className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight">
              Stock Intake Form
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Record arrived batches at {currentBranch.name}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5 text-xs">
          {statusMessage && (
            <div
              className={`p-3 rounded-xl flex items-start gap-2 font-medium ${
                statusMessage.error
                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              }`}
            >
              {statusMessage.error ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              )}
              <span className="leading-relaxed">{statusMessage.text}</span>
            </div>
          )}

          <div>
            <label className="block text-slate-700 font-bold mb-1">
              Select Snack Item *
            </label>
            <select
              value={selectedProductId}
              onChange={e => setSelectedProductId(e.target.value)}
              className="w-full min-h-12 px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-bold text-slate-900 bg-white"
            >
              {products
                .filter(p => p.is_active)
                .map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
            </select>
          </div>

          {/* Current Stock Snapshot Card */}
          {selectedProduct && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] text-slate-500 font-medium block">Current Shelf Stock:</span>
                <span className="text-sm font-black text-slate-900 tabular-nums font-mono">
                  {currentStock} {selectedProduct.unit}s
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-500 font-medium block">Cost per {selectedProduct.unit}:</span>
                <span className="text-xs font-bold text-slate-800 font-mono">
                  {formatUGX(selectedProduct.buying_price)}
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-slate-700 font-bold mb-1">
                Qty Received *
              </label>
              <input
                type="number"
                min="1"
                required
                value={quantity}
                onChange={e => setQuantity(Number(e.target.value))}
                className="w-full min-h-12 px-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono tabular-nums font-black text-slate-900"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">
                New Stock Total
              </label>
              <div className="min-h-12 px-3 py-2.5 text-sm bg-emerald-50 border border-emerald-200 rounded-xl font-mono font-black text-emerald-900 flex items-center">
                {currentStock + Number(quantity)} {selectedProduct?.unit}s
              </div>
            </div>
          </div>

          <div>
            <label className="block text-slate-700 font-bold mb-1">
              Supplier / Kitchen Source
            </label>
            <input
              type="text"
              value={supplier}
              onChange={e => setSupplier(e.target.value)}
              placeholder="e.g. Central Bakery Kitchen"
              className="w-full min-h-12 px-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900"
            />
          </div>

          <div>
            <label className="block text-slate-700 font-bold mb-1">
              Voucher / Delivery Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="e.g. Fresh batch, count verified"
              className="w-full min-h-12 px-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-900"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 px-4 text-xs font-black text-white bg-slate-950 active:bg-slate-900 hover:bg-slate-900 rounded-xl transition-colors disabled:opacity-50 cursor-pointer shadow-md touch-manipulation"
            >
              {isSubmitting ? 'Recording Batch...' : 'Confirm Stock Intake & Update Inventory'}
            </button>
          </div>
        </form>
      </div>

      {/* Recent Intakes Audit (5 Cols) */}
      <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-1.5">
            <History className="w-4 h-4 text-slate-700" />
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">Recent Intakes</h3>
          </div>
          <span className="text-[10px] text-slate-500 font-mono font-bold bg-slate-100 px-2 py-0.5 rounded-md">
            {branchIntakes.length} recorded
          </span>
        </div>

        <div className="mt-3 flex-1 overflow-y-auto space-y-2 max-h-[360px] sm:max-h-[480px]">
          {branchIntakes.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No recent restock records for this outlet yet.
            </div>
          ) : (
            branchIntakes.map(m => (
              <div
                key={m.id}
                className="p-3 border border-slate-100 bg-slate-50 rounded-xl text-xs space-y-0.5"
              >
                <div className="flex items-start justify-between">
                  <span className="font-bold text-slate-900">{m.product_name}</span>
                  <span className="font-mono font-black text-emerald-700 tabular-nums">
                    +{m.quantity_change}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500">
                  {formatDateTime(m.created_at)} · {m.supplier || 'Supplier'}
                </div>
                <div className="text-[10px] text-slate-400 font-mono">
                  Shelf: {m.previous_stock} &rarr; {m.new_stock} units
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
