import React, { useState } from 'react';
import { Product, Category, BranchInventory, Branch, CartItem, PaymentMethod, Sale } from '../../types';
import { db } from '../../lib/db';
import { useAuth } from '../../context/AuthContext';
import { formatUGX, formatNumber, PAYMENT_METHOD_LABELS } from '../../lib/formatters';
import { ReceiptModal } from '../common/ReceiptModal';
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  AlertCircle,
  CreditCard,
  Banknote,
  Smartphone,
  Store,
  X,
  ArrowRight,
  ChevronUp,
  ChevronDown,
  Check,
} from 'lucide-react';

interface PosTerminalProps {
  products: Product[];
  categories: Category[];
  inventory: BranchInventory[];
  currentBranch: Branch | null;
  onSaleComplete: () => void;
  onCartChange?: (count: number) => void;
}

export const PosTerminal: React.FC<PosTerminalProps> = ({
  products,
  categories,
  inventory,
  currentBranch,
  onSaleComplete,
  onCartChange,
}) => {
  const { currentUser } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [cart, setCart] = useState<CartItem[]>([]);

  // Mobile cart sheet modal state
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Checkout state
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [tenderedAmount, setTenderedAmount] = useState<number | ''>('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [saleNotes, setSaleNotes] = useState('');

  // Execution state
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);

  if (!currentBranch) {
    return (
      <div className="p-12 text-center bg-white border border-slate-200/90 rounded-2xl shadow-xs">
        <Store className="w-10 h-10 text-slate-400 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800">No Authorized Outlet Selected</h2>
        <p className="text-xs text-slate-500 mt-1">
          Please select an authorized branch to open the POS register.
        </p>
      </div>
    );
  }

  // Map product stock for current branch
  const getProductStock = (productId: string): number => {
    const inv = inventory.find(i => i.branch_id === currentBranch.id && i.product_id === productId);
    return inv ? inv.current_stock : 0;
  };

  // Filter products for catalog
  const filteredProducts = products.filter(p => {
    if (!p.is_active) return false;
    const matchesCat = selectedCategory === 'all' || p.category_id === selectedCategory;
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  // Notify parent of total cart count
  const updateParentCartCount = (newCart: CartItem[]) => {
    if (onCartChange) {
      const count = newCart.reduce((sum, item) => sum + item.quantity, 0);
      onCartChange(count);
    }
  };

  // Cart operations
  const addToCart = (product: Product) => {
    const availableStock = getProductStock(product.id);
    if (availableStock <= 0) {
      setCheckoutError(`Cannot add "${product.name}": Out of stock at ${currentBranch.name}`);
      return;
    }

    setCheckoutError('');
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      let updated: CartItem[];
      if (existing) {
        if (existing.quantity >= availableStock) {
          setCheckoutError(`Stock limit: Only ${availableStock} ${product.unit}s available.`);
          return prev;
        }
        updated = prev.map(item =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      } else {
        updated = [
          ...prev,
          {
            product,
            quantity: 1,
            unit_cost_price: product.buying_price,
            unit_selling_price: product.selling_price,
            current_stock: availableStock,
          },
        ];
      }
      updateParentCartCount(updated);
      return updated;
    });
  };

  const updateCartQty = (productId: string, newQty: number) => {
    setCheckoutError('');
    const availableStock = getProductStock(productId);
    setCart(prev => {
      let updated: CartItem[];
      if (newQty <= 0) {
        updated = prev.filter(item => item.product.id !== productId);
      } else {
        const qtyToSet = Math.min(newQty, availableStock);
        if (newQty > availableStock) {
          setCheckoutError(`Maximum available stock is ${availableStock} units.`);
        }
        updated = prev.map(item =>
          item.product.id === productId ? { ...item, quantity: qtyToSet } : item
        );
      }
      updateParentCartCount(updated);
      return updated;
    });
  };

  const clearCart = () => {
    setCart([]);
    setCheckoutError('');
    setTenderedAmount('');
    setPaymentReference('');
    setCustomerPhone('');
    setCustomerName('');
    setSaleNotes('');
    updateParentCartCount([]);
  };

  const cartTotal = cart.reduce(
    (sum, item) => sum + item.unit_selling_price * item.quantity,
    0
  );
  const totalItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const changeDue =
    paymentMethod === 'cash' && typeof tenderedAmount === 'number'
      ? Math.max(0, tenderedAmount - cartTotal)
      : 0;

  const setQuickCash = (amt: number) => {
    setTenderedAmount(amt);
  };

  // Execute Sale
  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setCheckoutError('');
    if (!currentUser) {
      setCheckoutError('Your authenticated account could not be verified. Sign in again and retry.');
      return;
    }

    // Pre-validation for cash
    if (paymentMethod === 'cash') {
      const tendered = typeof tenderedAmount === 'number' ? tenderedAmount : cartTotal;
      if (tendered < cartTotal) {
        setCheckoutError(
          `Insufficient cash tendered. Total is ${formatUGX(cartTotal)}, but entered ${formatUGX(tendered)}`
        );
        return;
      }
    }

    // MoMo Reference warning
    if (
      (paymentMethod === 'mtn_momo' || paymentMethod === 'airtel_money') &&
      !paymentReference.trim()
    ) {
      const proceedWithoutRef = window.confirm(
        `No Mobile Money transaction reference entered. Record sale anyway?`
      );
      if (!proceedWithoutRef) return;
    }

    setIsProcessing(true);
    try {
      const result = await db.executeSale({
        branchId: currentBranch.id,
        sellerId: currentUser.id,
        items: cart.map(item => ({
          productId: item.product.id,
          quantity: item.quantity,
        })),
        paymentMethod,
        paymentReference: paymentReference.trim() || undefined,
        amountTendered: typeof tenderedAmount === 'number' ? tenderedAmount : cartTotal,
        notes: saleNotes.trim() || undefined,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
      });

      // Show receipt modal
      setCompletedSale(result.sale);
      clearCart();
      setMobileCartOpen(false);
      onSaleComplete();
    } catch (err: any) {
      setCheckoutError(err.message || 'Checkout failed');
    } finally {
      setIsProcessing(false);
    }
  };

  // Render the cart contents (shared between desktop sidebar and mobile sheet)
  const renderCartContents = () => (
    <div className="flex flex-col h-full">
      {/* Cart Header */}
      <div className="flex items-center justify-between pb-3.5 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs">
            <ShoppingCart className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Order Cart</h2>
            <span className="text-[11px] text-slate-500 font-medium">{totalItemCount} items selected</span>
          </div>
        </div>
        {cart.length > 0 && (
          <button
            onClick={clearCart}
            className="text-xs text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1 cursor-pointer py-1 px-2 rounded-lg hover:bg-rose-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Cart</span>
          </button>
        )}
      </div>

      {/* Cart Items List */}
      <div className="flex-1 overflow-y-auto max-h-[260px] sm:max-h-[300px] divide-y divide-slate-100 my-2 pr-1">
        {cart.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400 space-y-2">
            <ShoppingCart className="w-10 h-10 text-slate-200 mx-auto" />
            <div className="font-semibold text-slate-600">Cart is empty</div>
            <div className="text-[11px] text-slate-400 max-w-xs mx-auto">
              Tap any snack card to add it to this customer order.
            </div>
          </div>
        ) : (
          cart.map(item => {
            const itemTotal = item.unit_selling_price * item.quantity;
            const maxStock = getProductStock(item.product.id);

            return (
              <div key={item.product.id} className="py-2.5 sm:py-3 flex items-center justify-between gap-2.5 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-900 truncate text-xs sm:text-sm">
                    {item.product.name}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums font-mono mt-0.5">
                    {formatUGX(item.unit_selling_price)} each
                  </div>
                </div>

                {/* Touch-Friendly Steppers */}
                <div className="flex items-center gap-1.5 shrink-0 bg-slate-50 border border-slate-200/80 rounded-xl p-0.5">
                  <button
                    onClick={() => updateCartQty(item.product.id, item.quantity - 1)}
                    className="w-10 h-10 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 active:bg-slate-200 flex items-center justify-center text-slate-800 transition-colors font-bold cursor-pointer touch-manipulation shadow-2xs"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-7 text-center font-extrabold tabular-nums text-slate-900 font-mono text-xs sm:text-sm">
                    {item.quantity}
                  </span>
                  <button
                    disabled={item.quantity >= maxStock}
                    onClick={() => updateCartQty(item.product.id, item.quantity + 1)}
                    className="w-10 h-10 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 active:bg-slate-200 flex items-center justify-center text-slate-800 transition-colors disabled:opacity-30 font-bold cursor-pointer touch-manipulation shadow-2xs"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-right shrink-0 w-20">
                  <div className="font-extrabold text-slate-900 tabular-nums font-mono text-xs sm:text-sm">
                    {formatUGX(itemTotal)}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Order Subtotal & Total */}
      <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs">
        <div className="flex justify-between text-slate-600 font-medium">
          <span>Items count:</span>
          <span className="tabular-nums font-bold text-slate-900">{totalItemCount} items</span>
        </div>
        <div className="flex justify-between items-baseline text-base font-extrabold text-slate-900 pt-1.5 border-t border-slate-100">
          <span className="text-xs uppercase tracking-wider text-slate-500 font-bold">Total Due:</span>
          <span className="tabular-nums font-mono text-xl text-slate-950 font-black">{formatUGX(cartTotal)}</span>
        </div>
      </div>

      {/* Payment Methods Selector with Big Touch Targets */}
      <div className="mt-3.5 pt-3 border-t border-slate-200 space-y-3">
        <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
          Payment Method
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            onClick={() => setPaymentMethod('cash')}
            className={`min-h-12 p-2.5 sm:p-3 rounded-xl border flex items-center gap-2 transition-all cursor-pointer touch-manipulation ${
              paymentMethod === 'cash'
                ? 'border-slate-900 bg-slate-900 text-white font-bold shadow-xs ring-2 ring-slate-900/10'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Banknote className="w-4 h-4 shrink-0 text-emerald-400" />
            <span className="font-bold">Cash (UGX)</span>
          </button>

          <button
            onClick={() => setPaymentMethod('mtn_momo')}
            className={`min-h-12 p-2.5 sm:p-3 rounded-xl border flex items-center gap-2 transition-all cursor-pointer touch-manipulation ${
              paymentMethod === 'mtn_momo'
                ? 'border-amber-600 bg-amber-500 text-slate-950 font-black shadow-xs ring-2 ring-amber-500/20'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0 text-amber-500" />
            <span className="font-bold">MTN MoMo</span>
          </button>

          <button
            onClick={() => setPaymentMethod('airtel_money')}
            className={`min-h-12 p-2.5 sm:p-3 rounded-xl border flex items-center gap-2 transition-all cursor-pointer touch-manipulation ${
              paymentMethod === 'airtel_money'
                ? 'border-rose-600 bg-rose-600 text-white font-bold shadow-xs ring-2 ring-rose-600/20'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0 text-rose-500" />
            <span className="font-bold">Airtel Money</span>
          </button>

          <button
            onClick={() => setPaymentMethod('card')}
            className={`min-h-12 p-2.5 sm:p-3 rounded-xl border flex items-center gap-2 transition-all cursor-pointer touch-manipulation ${
              paymentMethod === 'card'
                ? 'border-slate-900 bg-slate-900 text-white font-bold shadow-xs ring-2 ring-slate-900/10'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <CreditCard className="w-4 h-4 shrink-0 text-blue-400" />
            <span className="font-bold">Card / POS</span>
          </button>
        </div>

        {/* Method-Specific Inputs */}
        {paymentMethod === 'cash' && (
          <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
            <div className="flex items-center justify-between">
              <label className="text-slate-700 font-bold">
                Tendered Cash (UGX):
              </label>
              <span className="text-[11px] text-slate-500 font-mono">
                Exact: {formatUGX(cartTotal)}
              </span>
            </div>
            <input
              type="number"
              min={cartTotal}
              step="500"
              value={tenderedAmount}
              onChange={e => setTenderedAmount(e.target.value ? Number(e.target.value) : '')}
              placeholder={`UGX ${cartTotal}`}
              className="w-full min-h-12 px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl font-mono tabular-nums font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />

            {/* Quick Cash Ugandan Shilling Notes Pills (Touch friendly) */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setQuickCash(cartTotal)}
                className="min-h-11 px-3 py-2 bg-slate-100 active:bg-slate-200 hover:bg-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer touch-manipulation"
              >
                Exact
              </button>
              {[5000, 10000, 20000, 50000, 100000].map(amt => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setQuickCash(amt)}
                  className="min-h-11 px-3 py-2 bg-slate-100 active:bg-slate-200 hover:bg-slate-200 rounded-xl text-xs font-bold text-slate-800 cursor-pointer font-mono touch-manipulation"
                >
                  {formatUGX(amt)}
                </button>
              ))}
            </div>

            {changeDue > 0 && (
              <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center justify-between font-bold text-emerald-900 text-xs mt-2">
                <span>Change Due to Customer:</span>
                <span className="font-mono tabular-nums text-base font-black text-emerald-950">
                  {formatUGX(changeDue)}
                </span>
              </div>
            )}
          </div>
        )}

        {(paymentMethod === 'mtn_momo' || paymentMethod === 'airtel_money') && (
          <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-slate-700 font-bold mb-1">
                MoMo Transaction Reference ID:
              </label>
              <input
                type="text"
                value={paymentReference}
                onChange={e => setPaymentReference(e.target.value)}
                placeholder="e.g. MP261010.1234 or Airtel Ref"
                className="w-full min-h-12 px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-slate-700 font-bold mb-1">
                Customer Phone (Optional):
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={e => setCustomerPhone(e.target.value)}
                placeholder="0772 000 000"
                className="w-full min-h-12 px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>
        )}

        {checkoutError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{checkoutError}</span>
          </div>
        )}

        {/* Large, High-Contrast Checkout Button */}
        <button
          disabled={cart.length === 0 || isProcessing}
          onClick={handleCheckout}
          className="w-full py-4 bg-slate-950 active:bg-slate-900 hover:bg-slate-900 text-white font-extrabold text-sm rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed mt-2 shadow-md cursor-pointer flex items-center justify-center gap-2 touch-manipulation"
        >
          {isProcessing ? (
            <span>Processing Transaction...</span>
          ) : (
            <>
              <span>Charge {formatUGX(cartTotal)}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-5 pb-40 lg:pb-0">
      {/* Left Column: Snacks Catalog Grid & Search */}
      <div className="flex-1 min-w-0 space-y-3 sm:space-y-4">
        {/* Branch Context Strip (Compact on phones) */}
        <div className="flex items-center justify-between gap-2 p-2.5 sm:p-3 bg-white border border-slate-200/90 rounded-2xl shadow-xs text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <Store className="w-4 h-4 text-slate-700 shrink-0" />
            <span className="font-extrabold text-slate-900 truncate">{currentBranch.name}</span>
            <span className="text-[10px] text-amber-800 font-mono font-bold bg-amber-50 border border-amber-200/60 px-1.5 py-0.5 rounded shrink-0">
              {currentBranch.code}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 shrink-0 hidden sm:block">
            Cashier: <strong className="text-slate-900 font-bold">{currentUser?.full_name}</strong>
          </div>
        </div>

        {/* Search & Category Filter Pills */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search snacks by name or SKU..."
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

          {/* Smooth Horizontal Category Scroll */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs scrollbar-none no-scrollbar snap-x">
            <button
              onClick={() => setSelectedCategory('all')}
              className={`min-h-11 px-4 py-2 rounded-xl whitespace-nowrap transition-all font-bold cursor-pointer touch-manipulation text-xs shrink-0 snap-start ${
                selectedCategory === 'all'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              All ({products.filter(p => p.is_active).length})
            </button>
            {categories.map(cat => {
              const catCount = products.filter(p => p.is_active && p.category_id === cat.id).length;
              return (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`min-h-11 px-4 py-2 rounded-xl whitespace-nowrap transition-all font-bold cursor-pointer touch-manipulation text-xs shrink-0 snap-start ${
                    selectedCategory === cat.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {cat.name} ({catCount})
                </button>
              );
            })}
          </div>
        </div>

        {/* Product Cards Grid: Highly visual, touch-optimized cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-3.5">
          {filteredProducts.map(product => {
            const stock = getProductStock(product.id);
            const isOutOfStock = stock <= 0;
            const isLowStock = stock > 0 && stock <= product.min_stock_level;
            const inCart = cart.find(i => i.product.id === product.id);

            return (
              <button
                key={product.id}
                disabled={isOutOfStock}
                onClick={() => addToCart(product)}
                className={`min-h-36 text-left p-3 sm:p-4 rounded-2xl flex flex-col justify-between transition-all cursor-pointer group shadow-xs touch-manipulation active:scale-[0.97] relative overflow-hidden ${
                  isOutOfStock
                    ? 'border border-slate-200 opacity-55 cursor-not-allowed bg-slate-50'
                    : inCart
                    ? 'border-2 border-amber-500 bg-amber-50/20 shadow-md ring-2 ring-amber-500/20'
                    : 'border border-slate-200/90 bg-white hover:border-amber-400 hover:shadow-md'
                }`}
              >
                {/* Top indicator ribbon if in cart */}
                {inCart && (
                  <div className="absolute top-0 right-0 bg-amber-500 text-slate-950 px-2 py-0.5 rounded-bl-xl text-[10px] font-mono font-black flex items-center gap-1 shadow-2xs">
                    <span>{inCart.quantity} in cart</span>
                  </div>
                )}

                <div>
                  <div className="flex items-start justify-between gap-1 pt-1">
                    <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 line-clamp-2 leading-tight group-hover:text-amber-600 transition-colors">
                      {product.name}
                    </h3>
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-1 flex items-center gap-1.5">
                    <span>{product.sku}</span>
                    <span>·</span>
                    <span className="capitalize">{product.unit}</span>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1">
                  <div>
                    <span className="text-[9px] uppercase tracking-wider text-slate-400 font-bold block leading-none">Price</span>
                    <div className="text-xs sm:text-sm font-black text-slate-950 tabular-nums font-mono mt-0.5">
                      {formatUGX(product.selling_price)}
                    </div>
                  </div>

                  {/* Stock Badge with clear visual state */}
                  <span
                    className={`text-[10px] font-mono tabular-nums px-2 py-0.8 rounded-lg font-bold shrink-0 ${
                      isOutOfStock
                        ? 'bg-rose-100 text-rose-800'
                        : isLowStock
                        ? 'bg-amber-100 text-amber-900 font-extrabold'
                        : 'bg-emerald-100/90 text-emerald-900 font-bold'
                    }`}
                  >
                    {isOutOfStock ? '0 left' : `${stock} left`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Cart Panel (Hidden on mobile phones, shown on lg screens) */}
      <div className="hidden lg:flex w-96 bg-white border border-slate-200/90 rounded-2xl p-5 flex-col shadow-xs shrink-0 self-start sticky top-20">
        {renderCartContents()}
      </div>

      {/* MOBILE STICKY FLOATING CHECKOUT BAR (Visible only on mobile/tablet) */}
      <div className="lg:hidden fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 bg-slate-950/95 text-white border-t border-slate-800 p-2.5 sm:p-3 shadow-2xl backdrop-blur-md">
        <div className="max-w-md mx-auto flex items-center justify-between gap-3">
          <button
            onClick={() => setMobileCartOpen(!mobileCartOpen)}
            aria-expanded={mobileCartOpen}
            aria-label={`Cart: ${totalItemCount} items, ${formatUGX(cartTotal)}`}
            className="flex items-center gap-2.5 text-left min-w-0 active:scale-95 transition-transform"
          >
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-black relative shrink-0 shadow-sm">
              <ShoppingCart className="w-5 h-5" />
              {totalItemCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-950 text-amber-300 border-2 border-slate-950 text-[10px] font-mono font-black flex items-center justify-center">
                  {totalItemCount}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                {totalItemCount === 0 ? 'Cart Empty' : `${totalItemCount} item${totalItemCount > 1 ? 's' : ''}`}
              </div>
              <div className="text-base font-black font-mono text-amber-400 leading-tight">
                {formatUGX(cartTotal)}
              </div>
            </div>
          </button>

          <button
            disabled={cart.length === 0}
            onClick={() => setMobileCartOpen(true)}
            className="flex-1 py-3 px-4 bg-amber-500 active:bg-amber-400 text-slate-950 font-black text-xs rounded-xl transition-all disabled:opacity-30 disabled:cursor-not-allowed shadow-md flex items-center justify-center gap-1.5 touch-manipulation cursor-pointer"
          >
            <span>Review & Pay</span>
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* MOBILE FULL-SCREEN / BOTTOM SHEET CART MODAL */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
          {/* Backdrop */}
          <div
            onClick={() => setMobileCartOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs transition-opacity"
          />

          {/* Bottom Sheet Card */}
          <div role="dialog" aria-modal="true" aria-label="Review cart and payment" className="relative bg-white rounded-t-3xl max-h-[calc(100dvh-0.5rem)] flex flex-col p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl z-10 animate-in slide-in-from-bottom duration-200">
            {/* Grab handle */}
            <div className="w-12 h-1.5 bg-slate-300 rounded-full mx-auto mb-3 shrink-0" />

            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
              <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                Checkout Register Sheet
              </span>
              <button
                onClick={() => setMobileCartOpen(false)}
                className="min-h-11 min-w-11 p-2.5 text-slate-400 hover:text-slate-700 rounded-lg touch-manipulation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 pr-1 pb-6">
              {renderCartContents()}
            </div>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {completedSale && (
        <ReceiptModal
          sale={completedSale}
          onClose={() => setCompletedSale(null)}
        />
      )}
    </div>
  );
};
