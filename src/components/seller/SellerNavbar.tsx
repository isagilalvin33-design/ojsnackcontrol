import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { ShoppingCart, Boxes, Clock, LogOut, ChevronDown } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';

interface SellerNavbarProps {
  activeTab: 'pos' | 'stock' | 'history';
  onSelectTab: (tab: 'pos' | 'stock' | 'history') => void;
  cartItemCount?: number;
}

export const SellerNavbar: React.FC<SellerNavbarProps> = ({
  activeTab,
  onSelectTab,
  cartItemCount = 0,
}) => {
  const {
    currentUser,
    currentBranch,
    availableBranches,
    setCurrentBranchId,
    logout,
  } = useAuth();

  return (
    <header className="bg-slate-950 text-white border-b border-slate-800/90 sticky top-0 z-40 shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2.5 sm:gap-4">
        {/* Brand & Active Branch */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
          <BrandLogo
            size="sm"
            subtitle={currentBranch ? `${currentBranch.name} (${currentBranch.code})` : 'Uganda Cashier Terminal'}
          />

          {/* Branch Pill or Dropdown */}
          {availableBranches.length > 1 && (
            <div className="relative shrink-0">
              <select
                value={currentBranch?.id || ''}
                onChange={e => setCurrentBranchId(e.target.value)}
                className="bg-slate-900 hover:bg-slate-850 border border-slate-700 text-amber-300 font-bold text-[11px] sm:text-xs rounded-xl px-2.5 sm:px-3 py-1.5 pr-6 sm:pr-7 appearance-none focus:outline-none cursor-pointer shadow-xs transition-colors"
              >
                {availableBranches.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300 absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          )}
        </div>

        {/* Desktop / Tablet Nav Tabs */}
        <nav className="hidden md:flex items-center gap-1.5 p-1 bg-slate-900/90 rounded-2xl border border-slate-800/80">
          <button
            onClick={() => onSelectTab('pos')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer relative ${
              activeTab === 'pos'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>POS Register</span>
            {cartItemCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-slate-950 text-amber-300 text-[10px] font-mono font-bold flex items-center justify-center">
                {cartItemCount}
              </span>
            )}
          </button>

          <button
            onClick={() => onSelectTab('stock')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'stock'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>Branch Stock</span>
          </button>

          <button
            onClick={() => onSelectTab('history')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'history'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Today's Sales</span>
          </button>
        </nav>

        {/* Cashier Profile Badge & Sign Out Button */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center gap-2 px-2 sm:px-3 py-1 bg-slate-900 rounded-xl border border-slate-800 text-xs">
            <div className="w-6 h-6 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center font-black text-xs shrink-0">
              {currentUser?.full_name?.charAt(0) || 'C'}
            </div>
            <div className="text-left hidden sm:block">
              <span className="font-bold text-white block leading-tight truncate max-w-[110px]">
                {currentUser?.full_name}
              </span>
              <span className="text-[10px] text-emerald-400 font-medium block leading-none mt-0.5">
                Cashier Active
              </span>
            </div>
          </div>

          <button
            onClick={logout}
            className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/80 border border-rose-800/80 text-rose-200 text-xs font-bold rounded-xl transition-colors cursor-pointer shadow-xs"
            title="Sign Out of POS Register"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* Mobile Floating App Tab Bar with ergonomic touch styling */}
      <nav aria-label="Seller navigation" className="md:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 gap-1 border-t border-slate-800/80 bg-slate-950/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-xs shadow-[0_-8px_24px_rgba(2,6,23,0.18)] backdrop-blur-md">
        <button
          onClick={() => onSelectTab('pos')}
          aria-current={activeTab === 'pos' ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-center font-bold rounded-xl transition-all relative touch-manipulation ${
            activeTab === 'pos'
              ? 'bg-amber-500 text-slate-950 shadow-xs font-black'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <span className="relative">
            <ShoppingCart className="w-5 h-5" />
            {cartItemCount > 0 && (
              <span className={`absolute -right-2 -top-2 min-w-5 rounded-full px-1 text-[10px] font-mono font-black leading-5 ${
                activeTab === 'pos' ? 'bg-slate-950 text-amber-300' : 'bg-amber-500 text-slate-950'
              }`}>
                {cartItemCount}
              </span>
            )}
          </span>
          <span className="text-[10px] leading-none">POS</span>
        </button>

        <button
          onClick={() => onSelectTab('stock')}
          aria-current={activeTab === 'stock' ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-center font-bold rounded-xl transition-all touch-manipulation ${
            activeTab === 'stock'
              ? 'bg-amber-500 text-slate-950 shadow-xs font-black'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Boxes className="w-5 h-5" />
          <span className="text-[10px] leading-none">Stock</span>
        </button>


        <button
          onClick={() => onSelectTab('history')}
          aria-current={activeTab === 'history' ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-center font-bold rounded-xl transition-all touch-manipulation ${
            activeTab === 'history'
              ? 'bg-amber-500 text-slate-950 shadow-xs font-black'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Clock className="w-5 h-5" />
          <span className="text-[10px] leading-none">Sales</span>
        </button>
      </nav>
    </header>
  );
};
