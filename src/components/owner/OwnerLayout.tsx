import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { db, subscribeToDatabase } from '../../lib/db';
import { getSupabaseClient } from '../../lib/supabase';
import { Branch, Product, Category, BranchInventory, Sale, Expense, StockMovement, UserProfile, AuditLog, ArchivedRecord } from '../../types';
import { DatabaseSetupModal } from '../common/DatabaseSetupModal';
import { OverviewTab } from './OverviewTab';
import { BranchesTab } from './BranchesTab';
import { SnacksTab } from './SnacksTab';
import { InventoryTab } from './InventoryTab';
import { SalesHistoryTab } from './SalesHistoryTab';
import { ExpensesTab } from './ExpensesTab';
import { SellersTab } from './SellersTab';
import { ReportsTab } from './ReportsTab';
import { AuditLogsTab } from './AuditLogsTab';
import { ArchivesTab } from './ArchivesTab';
import { GoodsReceivedNotesTab } from './GoodsReceivedNotesTab';
import {
  LayoutDashboard,
  Store,
  Cookie,
  Boxes,
  Receipt,
  Wallet,
  Users,
  FileSpreadsheet,
  ShieldCheck,
  Archive,
  Database,
  LogOut,
  Menu,
  X,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';

export const OwnerLayout: React.FC = () => {
  const { currentUser, logout, refreshAuthData } = useAuth();
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [createProductRequest, setCreateProductRequest] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dbModalOpen, setDbModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventory, setInventory] = useState<BranchInventory[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [sellers, setSellers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [archivedRecords, setArchivedRecords] = useState<ArchivedRecord[]>([]);
  const [archivesError, setArchivesError] = useState('');
  const [loading, setLoading] = useState<boolean>(true);

  const supabase = getSupabaseClient();

  const loadAllData = async () => {
    setIsRefreshing(true);
    try {
      const [
        bList,
        pList,
        cList,
        invList,
        sList,
        expList,
        mList,
        profList,
        audList,
      ] = await Promise.all([
        db.getBranches(),
        db.getProducts(),
        db.getCategories(),
        db.getBranchInventory(),
        db.getSales(),
        db.getExpenses(),
        db.getStockMovements(),
        db.getProfiles(),
        db.getAuditLogs(),
      ]);

      setBranches(bList);
      setProducts(pList);
      setCategories(cList);
      setInventory(invList);
      setSales(sList);
      setExpenses(expList);
      setMovements(mList);
      setSellers(profList);
      setAuditLogs(audList);

      try {
        setArchivedRecords(await db.getArchivedRecords());
        setArchivesError('');
      } catch (err) {
        console.error('Failed to load archived records:', err);
        setArchivesError('Archive storage is unavailable. Run the SQL setup script in Database Settings to create the archived_records table.');
      }
    } catch (err) {
      console.error('Failed to load owner data:', err);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadAllData();
    const unsub = subscribeToDatabase(() => {
      loadAllData();
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!supabase) return;

    let reloadTimeout: ReturnType<typeof setTimeout>;
    const scheduleReload = () => {
      clearTimeout(reloadTimeout);
      reloadTimeout = setTimeout(() => {
        void loadAllData();
      }, 500);
    };

    const channel = supabase
      .channel('owner-sales-dashboard')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'sales' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'branches' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'branch_assignments' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'branch_inventory' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'stock_movements' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sale_items' },
        scheduleReload
      )
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Supabase sales realtime subscription failed:', error || status);
        }
      });

    return () => {
      clearTimeout(reloadTimeout);
      void supabase.removeChannel(channel);
    };
  }, [supabase]);

  // Compute low stock count for sidebar notification badge
  let lowStockAlertCount = 0;
  for (const b of branches) {
    for (const p of products) {
      if (!p.is_active) continue;
      const inv = inventory.find(i => i.branch_id === b.id && i.product_id === p.id);
      const stock = inv ? inv.current_stock : 0;
      if (stock <= p.min_stock_level) {
        lowStockAlertCount += 1;
      }
    }
  }

  interface NavItem {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    alertBadge?: string;
  }

  interface NavSection {
    title: string;
    items: NavItem[];
  }

  const navSections: NavSection[] = [
    {
      title: 'FINANCIAL INTELLIGENCE',
      items: [
        { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
        { id: 'sales', label: 'Sales Transactions', icon: Receipt, badge: `${sales.length}` },
      ],
    },
    {
      title: 'OPERATIONS & INVENTORY',
      items: [
        {
          id: 'inventory',
          label: 'Branch Inventory',
          icon: Boxes,
          alertBadge: lowStockAlertCount > 0 ? `${lowStockAlertCount} low` : undefined,
        },
        { id: 'grns', label: 'Goods Received Notes', icon: Receipt },
        { id: 'snacks', label: 'Products & Snacks', icon: Cookie, badge: `${products.length}` },
        { id: 'branches', label: 'Retail Branches', icon: Store, badge: `${branches.length}` },
      ],
    },
    {
      title: 'CONTROL & AUDIT',
      items: [
        { id: 'reports', label: 'Reports Centre', icon: FileSpreadsheet },
        { id: 'expenses', label: 'Operating Expenses', icon: Wallet },
        { id: 'sellers', label: 'Staff & Branch Access', icon: Users, badge: `${sellers.filter(s => s.role === 'seller').length}` },
        { id: 'audit', label: 'Security Audit Trail', icon: ShieldCheck },
        ...(currentUser?.role === 'owner'
          ? [{ id: 'archives', label: 'Deleted Records Archive', icon: Archive, badge: `${archivedRecords.length}` }]
          : []),
      ],
    },
  ];

  const handleTabSelect = (tabId: string) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
  };

  // Get current tab title for clean contextual breadcrumb
  const currentTabMeta = navSections
    .flatMap(s => s.items)
    .find(item => item.id === activeTab) || { label: 'Console', icon: LayoutDashboard };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row text-slate-900 font-sans">
      {/* Mobile Top Bar (Only visible on screens under 1024px to toggle sidebar) */}
      <div className="lg:hidden flex items-center justify-between px-4 py-2.5 bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-40">
        <BrandLogo size="sm" subtitle="Admin Console" />
        <button
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="min-h-11 min-w-11 p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer touch-manipulation"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Overlay Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/60 z-40 lg:hidden backdrop-blur-xs transition-opacity"
        />
      )}

      {/* THE ONLY NAVIGATION BAR: Dedicated Professional Left Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 bottom-0 z-50 w-72 bg-slate-950 text-slate-300 border-r border-slate-800/90 flex flex-col justify-between transition-transform duration-200 ease-in-out lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } h-[100dvh] shrink-0`}
      >
        {/* Sidebar Brand Header */}
        <div>
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
            <BrandLogo size="md" variant="badge" />
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Links organized by clean sections */}
          <div className="px-3.5 py-4 overflow-y-auto max-h-[calc(100dvh-250px)] space-y-5">
            {navSections.map(section => (
              <div key={section.title} className="space-y-1">
                <div className="px-3 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  {section.title}
                </div>
                <nav className="space-y-1 text-xs font-medium">
                  {section.items.map(item => {
                    const IconComponent = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleTabSelect(item.id)}
                        className={`w-full min-h-11 flex items-center justify-between px-3.5 py-2.5 rounded-xl transition-all text-left group cursor-pointer touch-manipulation ${
                          isActive
                            ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                            : 'text-slate-300 hover:text-white hover:bg-slate-900/90'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <IconComponent
                            className={`w-4 h-4 shrink-0 transition-colors ${
                              isActive ? 'text-slate-950 stroke-[2.5]' : 'text-slate-400 group-hover:text-amber-400'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </div>

                        {item.alertBadge ? (
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-500 text-white shrink-0 ml-1">
                            {item.alertBadge}
                          </span>
                        ) : item.badge ? (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0 ml-1 ${
                              isActive ? 'bg-slate-900/40 text-slate-950 font-bold' : 'bg-slate-900 text-slate-400'
                            }`}
                          >
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        </div>

        {/* Sidebar Bottom Controls: Database Status, Profile & Sign Out */}
        <div className="p-3.5 border-t border-slate-800/80 space-y-2 bg-slate-900/60">
          {/* Database Setup Button */}
          <button
            onClick={() => setDbModalOpen(true)}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-300 bg-slate-900/90 border border-slate-800 rounded-xl hover:bg-slate-850 hover:text-white transition-colors"
          >
            <div className="flex items-center gap-2">
              <Database className="w-3.5 h-3.5 text-amber-400" />
              <span>{supabase ? 'Supabase Connected' : 'Local-only mode'}</span>
            </div>
            <span className={`w-2 h-2 rounded-full ${supabase ? 'bg-emerald-400 shadow-xs shadow-emerald-400' : 'bg-amber-400'}`} />
          </button>

          {/* Current Admin User with Direct Sign Out */}
          <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                {currentUser?.full_name?.charAt(0) || 'A'}
              </div>
              <div className="min-w-0">
                <div className="font-bold text-xs text-white truncate leading-tight">
                  {currentUser?.full_name}
                </div>
                <div className="text-[10px] text-amber-300 font-mono capitalize leading-tight mt-0.5">
                  {currentUser?.role === 'owner' ? 'Master Owner' : 'Administrator'}
                </div>
              </div>
            </div>

            <button
              onClick={() => {
                void logout().catch(error => console.error('Could not sign out:', error));
              }}
              className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors shrink-0"
              title="Sign Out of Admin Console"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
        {/* Subtle Top Orientation Context Bar (No navigation links here, strictly contextual breadcrumbs & sync button) */}
        <div className="px-4 sm:px-6 lg:px-8 py-3.5 bg-white border-b border-slate-200/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-slate-500 hidden sm:inline">Julienne</span>
            <span className="text-slate-300 hidden sm:inline">/</span>
            <span className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
              <currentTabMeta.icon className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              {currentTabMeta.label}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold ${
                supabase ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
              }`}
              role="status"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${supabase ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {supabase ? 'Supabase connected' : 'Local-only mode'}
            </span>
            {/* Live refresh status indicator */}
            <button
              onClick={loadAllData}
              disabled={isRefreshing}
              className="flex min-h-11 items-center gap-1.5 px-3 py-2 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 hover:text-slate-900 rounded-lg transition-all touch-manipulation"
              title="Sync live records from database"
              aria-label={isRefreshing ? 'Syncing records' : 'Refresh dashboard data'}
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin text-amber-600' : 'text-slate-500'}`} />
              <span className="hidden sm:inline">{isRefreshing ? 'Syncing...' : 'Live Synced'}</span>
            </button>
            <span className="text-xs text-slate-400 font-mono hidden md:inline">
              Uganda (EAT)
            </span>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
          {loading ? (
            <div className="p-20 text-center space-y-3">
              <div className="w-8 h-8 border-2 border-slate-900 border-t-amber-500 rounded-full animate-spin mx-auto" />
              <div className="text-xs font-medium text-slate-500">
                Loading Julienne business database records...
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewTab
                  sales={sales}
                  branches={branches}
                  products={products}
                  inventory={inventory}
                  movements={movements}
                  expenses={expenses}
                  onNavigateTab={setActiveTab}
                  onAddProduct={() => {
                    setActiveTab('snacks');
                    setCreateProductRequest(true);
                  }}
                />
              )}
              {activeTab === 'branches' && (
                <BranchesTab
                  branches={branches}
                  sellers={sellers}
                  onRefresh={loadAllData}
                />
              )}
              {activeTab === 'snacks' && (
                <SnacksTab
                  products={products}
                  categories={categories}
                  branches={branches}
                  inventory={inventory}
                  onRefresh={loadAllData}
                  createProductRequest={createProductRequest}
                  onCreateProductRequestHandled={() => setCreateProductRequest(false)}
                />
              )}
              {activeTab === 'inventory' && (
                <InventoryTab
                  products={products}
                  branches={branches}
                  categories={categories}
                  inventory={inventory}
                  movements={movements}
                  profiles={sellers}
                  onRefresh={loadAllData}
                  onCreateGrn={() => setActiveTab('grns')}
                />
              )}
              {activeTab === 'grns' && (
                <GoodsReceivedNotesTab
                  branches={branches}
                  products={products}
                  categories={categories}
                  profiles={sellers}
                  onRefresh={loadAllData}
                />
              )}
              {activeTab === 'sales' && (
                <SalesHistoryTab
                  sales={sales}
                  branches={branches}
                />
              )}
              {activeTab === 'expenses' && (
                <ExpensesTab
                  expenses={expenses}
                  branches={branches}
                  onRefresh={loadAllData}
                />
              )}
              {activeTab === 'sellers' && (
                <SellersTab
                  sellers={sellers}
                  branches={branches}
                  onRefresh={loadAllData}
                  currentUserId={currentUser?.id}
                  currentUser={currentUser}
                />
              )}
              {activeTab === 'reports' && (
                <ReportsTab
                  sales={sales}
                  expenses={expenses}
                  branches={branches}
                  products={products}
                  inventory={inventory}
                />
              )}
              {activeTab === 'audit' && (
                <AuditLogsTab
                  auditLogs={auditLogs}
                  branches={branches}
                />
              )}
              {activeTab === 'archives' && currentUser?.role === 'owner' && (
                <ArchivesTab records={archivedRecords} error={archivesError} />
              )}
            </>
          )}
        </div>
      </main>

      <nav
        aria-label="Admin quick navigation"
        className="lg:hidden fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t border-slate-200 bg-white/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur-md"
      >
        {[
          { id: 'overview', label: 'Overview', icon: LayoutDashboard },
          { id: 'sales', label: 'Sales', icon: Receipt },
          { id: 'inventory', label: 'Inventory', icon: Boxes },
        ].map(item => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleTabSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition-colors touch-manipulation ${
                isActive ? 'bg-amber-100 text-slate-950' : 'text-slate-500 active:bg-slate-100'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setMobileMenuOpen(true)}
          aria-expanded={mobileMenuOpen}
          aria-label="Open all admin sections"
          className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition-colors touch-manipulation ${
            !['overview', 'sales', 'inventory'].includes(activeTab)
              ? 'bg-amber-100 text-slate-950'
              : 'text-slate-500 active:bg-slate-100'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Database Setup Modal */}
      <DatabaseSetupModal
        isOpen={dbModalOpen}
        onClose={() => setDbModalOpen(false)}
        onRefreshData={refreshAuthData}
      />
    </div>
  );
};
