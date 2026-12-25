import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { db, subscribeToDatabase } from '../../lib/db';
import { getSupabaseClient } from '../../lib/supabase';
import { Product, Category, BranchInventory, Sale, StockMovement, Branch } from '../../types';
import { SellerNavbar } from './SellerNavbar';
import { PosTerminal } from './PosTerminal';
import { BranchStockTab } from './BranchStockTab';
import { RecentSalesTab } from './RecentSalesTab';
import { Lock, LogOut } from 'lucide-react';

export const SellerLayout: React.FC = () => {
  const {
    currentUser,
    currentBranch,
    availableBranches,
    setCurrentBranchId,
    logout,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<'pos' | 'stock' | 'history'>('pos');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventory, setInventory] = useState<BranchInventory[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [cartCount, setCartCount] = useState(0);
  const supabase = getSupabaseClient();

  const loadSellerData = async () => {
    try {
      const [pList, cList, invList, sList, mList] = await Promise.all([
        db.getProducts(),
        db.getCategories(),
        db.getBranchInventory(currentBranch?.id),
        db.getSales({ branchId: currentBranch?.id }),
        db.getStockMovements(currentBranch?.id),
      ]);

      setProducts(pList);
      setCategories(cList);
      setInventory(invList);
      setSales(sList);
      setMovements(mList);
    } catch (err) {
      console.error('Failed to load seller data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSellerData();
    const unsub = subscribeToDatabase(() => {
      loadSellerData();
    });
    return unsub;
  }, [currentBranch?.id]);

  useEffect(() => {
    if (!supabase) return;

    let reloadTimeout: ReturnType<typeof setTimeout>;
    const scheduleReload = () => {
      clearTimeout(reloadTimeout);
      reloadTimeout = setTimeout(() => {
        void loadSellerData();
      }, 500);
    };

    const channel = supabase
      .channel('seller-branch-inventory')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'branch_inventory' },
        scheduleReload
      )
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Supabase seller inventory realtime subscription failed:', error || status);
        }
      });

    return () => {
      clearTimeout(reloadTimeout);
      void supabase.removeChannel(channel);
    };
  }, [supabase, currentBranch?.id]);

  // Ensure currentBranch is selected from authorized branches
  useEffect(() => {
    if (availableBranches.length > 0 && (!currentBranch || !availableBranches.some(b => b.id === currentBranch.id))) {
      setCurrentBranchId(availableBranches[0].id);
    }
  }, [availableBranches, currentBranch]);

  // If user has zero branch access
  if (currentUser?.role === 'seller' && availableBranches.length === 0) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col justify-center items-center p-4 font-sans">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900">Branch Authorization Required</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your cashier account <strong>{currentUser.email}</strong> is not assigned to any retail branch yet.
            Please request your shop owner or manager to assign your branch.
          </p>
          <div className="pt-2">
            <button
              onClick={logout}
              className="flex items-center justify-center gap-1.5 w-full py-3 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out to Login Screen</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900 antialiased selection:bg-amber-400 selection:text-slate-950">
      {/* Dedicated Seller Navigation */}
      <SellerNavbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        cartItemCount={cartCount}
      />

      <div className="flex justify-end px-3 pt-2 sm:px-6" role="status">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold ${
            supabase ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${supabase ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          {supabase ? 'Supabase connected' : 'Local-only mode'}
        </span>
      </div>

      {/* Main Seller Workspace Container: Tight padding on phones for maximum screen space */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-2.5 sm:px-6 pt-3 pb-24 sm:py-6">
        {loading ? (
          <div className="p-12 text-center text-xs text-slate-500 font-medium">
            Loading POS terminal and live branch stock...
          </div>
        ) : (
          <>
            {activeTab === 'pos' && (
              <PosTerminal
                products={products}
                categories={categories}
                inventory={inventory}
                currentBranch={currentBranch}
                onSaleComplete={loadSellerData}
                onCartChange={setCartCount}
              />
            )}

            {activeTab === 'stock' && (
              <BranchStockTab
                products={products}
                currentBranch={currentBranch}
                inventory={inventory}
              />
            )}


            {activeTab === 'history' && (
              <RecentSalesTab
                sales={sales}
                currentBranch={currentBranch}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
};
