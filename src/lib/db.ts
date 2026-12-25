import {
  UserProfile,
  Branch,
  BranchAssignment,
  Category,
  Product,
  BranchInventory,
  Sale,
  SaleItem,
  Expense,
  StockMovement,
  StockMovementType,
  PaymentMethod,
  ExpenseCategory,
  AuditLog,
  ArchivedRecord,
  ChartAccount,
  JournalEntry,
  GoodsReceivedNote,
  GoodsReceivedNoteItem,
} from '../types';
import {
  INITIAL_BRANCHES,
  INITIAL_PROFILES,
  INITIAL_ASSIGNMENTS,
  INITIAL_CATEGORIES,
  INITIAL_PRODUCTS,
  INITIAL_INVENTORY,
  INITIAL_SALES,
  INITIAL_EXPENSES,
  INITIAL_MOVEMENTS,
  INITIAL_AUDIT_LOGS,
} from './mockData';
import { getSupabaseClient } from './supabase';
import { generateReceiptNumber, formatUGX } from './formatters';

const STORAGE_KEY = 'snackcontrol_db_v1';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

interface DbState {
  profiles: UserProfile[];
  branches: Branch[];
  assignments: BranchAssignment[];
  categories: Category[];
  products: Product[];
  inventory: BranchInventory[];
  sales: Sale[];
  expenses: Expense[];
  movements: StockMovement[];
  auditLogs: AuditLog[];
  archivedRecords: ArchivedRecord[];
  nextReceiptSeq: number;
}

function isValidProductPrice(price: number): boolean {
  return Number.isFinite(price) && price >= 0;
}

function validateProductPrices(buyingPrice: number, sellingPrice: number): void {
  if (!isValidProductPrice(buyingPrice)) {
    throw new Error('Buying price must be a non-negative number.');
  }
  if (!isValidProductPrice(sellingPrice)) {
    throw new Error('Selling price must be a non-negative number.');
  }
}

// BroadcastChannel for cross-tab multi-user real-time synchronization
let broadcastChannel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    broadcastChannel = new BroadcastChannel('snackcontrol_sync_channel');
  } catch (e) {
    console.warn('BroadcastChannel not available, falling back to storage event', e);
  }
}

type Subscriber = () => void;
const subscribers: Set<Subscriber> = new Set();

export function subscribeToDatabase(callback: Subscriber): () => void {
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

function notifySubscribers() {
  subscribers.forEach(cb => {
    try {
      cb();
    } catch (err) {
      console.error('Subscriber error:', err);
    }
  });
}

// Handle cross-tab sync
if (typeof window !== 'undefined') {
  if (broadcastChannel) {
    broadcastChannel.onmessage = () => {
      notifySubscribers();
    };
  }
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      notifySubscribers();
    }
  });
}

function getInitialState(): DbState {
  return {
    profiles: [...INITIAL_PROFILES],
    branches: [...INITIAL_BRANCHES],
    assignments: [...INITIAL_ASSIGNMENTS],
    categories: [...INITIAL_CATEGORIES],
    products: [...INITIAL_PRODUCTS],
    inventory: [...INITIAL_INVENTORY],
    sales: [...INITIAL_SALES],
    expenses: [...INITIAL_EXPENSES],
    movements: [...INITIAL_MOVEMENTS],
    auditLogs: [...INITIAL_AUDIT_LOGS],
    archivedRecords: [],
    nextReceiptSeq: 5,
  };
}

function loadState(): DbState {
  if (typeof window === 'undefined') {
    return getInitialState();
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = getInitialState();
      saveState(initial, false);
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (!parsed.auditLogs) {
      parsed.auditLogs = [...INITIAL_AUDIT_LOGS];
    }
    if (!parsed.archivedRecords) {
      parsed.archivedRecords = [];
    }
    return parsed;
  } catch (err) {
    console.error('Failed to load local DB state:', err);
    return getInitialState();
  }
}

function saveState(state: DbState, broadcast = true): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (broadcast) {
      if (broadcastChannel) {
        broadcastChannel.postMessage({ type: 'SYNC_UPDATE', timestamp: Date.now() });
      }
      notifySubscribers();
    }
  } catch (err) {
    console.error('Failed to persist local DB state:', err);
  }
}

// Unified Database Service API
// Supabase caps each response (1000 rows by default), so read in pages.
async function fetchAll(query: any): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const { data, error } = await query.range(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
  }
}

export const db = {
  // Reset database back to default seed data
  resetToSeed(): void {
    const initial = getInitialState();
    saveState(initial, true);
  },

  // -------------------------------------------------------------
  // BRANCHES
  // -------------------------------------------------------------
  async getBranches(): Promise<Branch[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.from('branches').select('*').order('created_at', { ascending: true });
      if (error) throw error;
      return (data || []) as Branch[];
    }
    return loadState().branches;
  },

  async createBranch(branch: Omit<Branch, 'id' | 'created_at'>): Promise<Branch> {
    const supabase = getSupabaseClient();
    let newBranch: Branch;
    if (supabase) {
      const { data, error } = await supabase
        .from('branches')
        .insert([branch])
        .select('*')
        .single();
      if (error) {
        if (error.message.toLowerCase().includes('failed to fetch')) {
          throw new Error(
            'Could not reach Supabase, so the branch was not saved. Check your internet connection and Supabase configuration, then retry.'
          );
        }
        throw error;
      }
      newBranch = data as Branch;
    } else {
      newBranch = {
        ...branch,
        id: createId(),
        created_at: new Date().toISOString(),
      };
    }

    if (supabase) return newBranch;

    const state = loadState();
    state.branches.push(newBranch);

    // Initialize zero-inventory for all existing products in this new branch
    for (const prod of state.products) {
      state.inventory.push({
        id: `inv-${newBranch.id}-${prod.id}`,
        branch_id: newBranch.id,
        product_id: prod.id,
        current_stock: 0,
        updated_at: new Date().toISOString(),
      });
    }

    saveState(state);
    return newBranch;
  },

  async updateBranch(id: string, updates: Partial<Branch>): Promise<Branch> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('branches')
        .update(updates)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;
      return data as Branch;
    }

    const state = loadState();
    const idx = state.branches.findIndex(b => b.id === id);
    if (idx !== -1) {
      state.branches[idx] = { ...state.branches[idx], ...updates };
      saveState(state);
      return state.branches[idx];
    }
    throw new Error('Branch not found');
  },

  // -------------------------------------------------------------
  // USERS & SELLER ASSIGNMENTS
  // -------------------------------------------------------------
  async getProfiles(): Promise<UserProfile[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.from('profiles').select('*');
      if (error) throw error;
      const { data: asgs, error: assignmentError } = await supabase.from('branch_assignments').select('*');
      if (assignmentError) throw assignmentError;
      const assignmentsByUser = new Map<string, string[]>();
      for (const assignment of asgs || []) {
        const branchIds = assignmentsByUser.get(assignment.user_id) || [];
        branchIds.push(assignment.branch_id);
        assignmentsByUser.set(assignment.user_id, branchIds);
      }
      return ((data || []) as UserProfile[]).map(profile => ({
        ...profile,
        assigned_branch_ids: assignmentsByUser.get(profile.id) || [],
      }));
    }

    const state = loadState();
    return state.profiles.map(p => ({
      ...p,
      assigned_branch_ids: state.assignments.filter(a => a.user_id === p.id).map(a => a.branch_id),
    }));
  },

  async createSeller(
    profile: Omit<UserProfile, 'id' | 'created_at' | 'assigned_branch_ids'>,
    branchIds: string[]
  ): Promise<UserProfile> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase must be configured to create staff accounts.');
    const { data: userId, error } = await supabase.rpc('create_staff_profile_by_email', {
      p_email: profile.email.trim().toLowerCase(),
      p_full_name: profile.full_name,
      p_phone: profile.phone || '',
      p_role: profile.role,
      p_is_active: profile.is_active,
      p_branch_ids: branchIds,
    });
    if (error) throw error;
    if (typeof userId !== 'string') throw new Error('Supabase did not confirm the staff profile.');
    return {
      id: userId,
      email: profile.email.trim().toLowerCase(),
      full_name: profile.full_name,
      phone: profile.phone,
      role: profile.role,
      is_active: profile.is_active,
      created_at: new Date().toISOString(),
      assigned_branch_ids: branchIds,
    };
  },

  async updateSeller(
    id: string,
    updates: Partial<UserProfile>,
    branchIds?: string[]
  ): Promise<UserProfile> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('Supabase must be configured to update staff accounts.');
    const { data: target, error: targetError } = await supabase
      .from('profiles')
      .select('id, email, full_name, phone, role, is_active, created_at')
      .eq('id', id)
      .single();
    if (targetError) throw targetError;
    let resolvedBranchIds = branchIds;
    if (!resolvedBranchIds) {
      const { data: assignments, error: assignmentError } = await supabase
        .from('branch_assignments')
        .select('branch_id')
        .eq('user_id', id);
      if (assignmentError) throw assignmentError;
      resolvedBranchIds = (assignments || []).map(assignment => assignment.branch_id);
    }
    const { error } = await supabase.rpc('manage_staff_profile', {
      p_action: 'update',
      p_user_id: id,
      p_full_name: updates.full_name ?? target.full_name,
      p_phone: updates.phone ?? target.phone ?? '',
      p_role: updates.role ?? target.role,
      p_is_active: updates.is_active ?? target.is_active,
      p_branch_ids: resolvedBranchIds,
    });
    if (error) throw error;
    return {
      ...target,
      ...updates,
      assigned_branch_ids: resolvedBranchIds,
    } as UserProfile;
  },

  async assignSellersToBranch(branchId: string, sellerIds: string[]): Promise<void> {
    const supabase = getSupabaseClient();

    if (supabase) {
      const { error } = await supabase.rpc('assign_sellers_to_branch', {
        p_branch_id: branchId,
        p_seller_ids: sellerIds,
      });
      if (error) throw error;
      return;
    }

    const state = loadState();
    const sellerProfileIds = new Set(
      state.profiles.filter(profile => profile.role === 'seller').map(profile => profile.id)
    );
    const validSellerIds = new Set(sellerIds.filter(id => sellerProfileIds.has(id)));
    state.assignments = state.assignments.filter(assignment =>
      assignment.branch_id !== branchId ||
      !sellerProfileIds.has(assignment.user_id)
    );
    for (const userId of validSellerIds) {
      state.assignments.push({
        id: `asg-${Date.now()}-${userId}`,
        user_id: userId,
        branch_id: branchId,
        assigned_at: new Date().toISOString(),
      });
    }
    saveState(state);
  },

  // -------------------------------------------------------------
  // PRODUCTS & CATEGORIES
  // -------------------------------------------------------------
  async getCategories(): Promise<Category[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.from('categories').select('*');
      if (error) throw error;
      return (data || []) as Category[];
    }
    return loadState().categories;
  },

  async getProducts(): Promise<Product[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.from('products').select('*').order('name', { ascending: true });
      if (error) throw error;
      return (data || []) as Product[];
    }
    return loadState().products;
  },

  async createProduct(
    product: Omit<Product, 'id' | 'created_at'>,
    branchIds: string[],
    initialStock = 0,
    supplier?: string,
    notes?: string
  ): Promise<Product> {
    validateProductPrices(product.buying_price, product.selling_price);
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.rpc('create_product_for_branches', {
        p_name: product.name,
        p_category_id: product.category_id,
        p_sku: product.sku,
        p_barcode: product.barcode || null,
        p_buying_price: product.buying_price,
        p_selling_price: product.selling_price,
        p_min_stock_level: product.min_stock_level,
        p_unit: product.unit,
        p_image_url: product.image_url || null,
        p_is_active: product.is_active,
        p_branch_ids: branchIds,
        p_initial_stock: initialStock,
        p_supplier: supplier || null,
        p_notes: notes || null,
      });
      if (error) throw error;
      const { data: createdProduct, error: productError } = await supabase
        .from('products')
        .select('*')
        .eq('id', data)
        .single();
      if (productError) throw productError;
      return createdProduct as Product;
    }

    const newProduct: Product = {
      ...product,
      id: `prd-${Date.now()}`,
      created_at: new Date().toISOString(),
    };
    const state = loadState();
    state.products.push(newProduct);

    for (const branchId of branchIds) {
      state.inventory.push({
        id: `inv-${branchId}-${newProduct.id}`,
        branch_id: branchId,
        product_id: newProduct.id,
        current_stock: initialStock,
        updated_at: new Date().toISOString(),
      });
    }

    saveState(state);
    return newProduct;
  },

  async updateProduct(id: string, updates: Partial<Product>): Promise<Product> {
    if (updates.buying_price !== undefined && !isValidProductPrice(updates.buying_price)) {
      throw new Error('Buying price must be a non-negative number.');
    }
    if (updates.selling_price !== undefined && !isValidProductPrice(updates.selling_price)) {
      throw new Error('Selling price must be a non-negative number.');
    }
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('products')
        .update(updates)
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;
      return data as Product;
    }

    const state = loadState();
    const idx = state.products.findIndex(p => p.id === id);
    if (idx !== -1) {
      state.products[idx] = { ...state.products[idx], ...updates };
      saveState(state);
      return state.products[idx];
    }
    throw new Error('Product not found');
  },

  // -------------------------------------------------------------
  // INVENTORY & STOCK
  // -------------------------------------------------------------
  async getBranchInventory(branchId?: string): Promise<BranchInventory[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      let query = supabase.from('branch_inventory').select('*');
      if (branchId) query = query.eq('branch_id', branchId);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as BranchInventory[];
    }

    const state = loadState();
    if (branchId) {
      return state.inventory.filter(i => i.branch_id === branchId);
    }
    return state.inventory;
  },

  /**
   * ATOMIC STOCK RESTOCKING / RECEIVING
   * Increments inventory and appends an auditable stock movement record.
   */
  async receiveStock(params: {
    branchId: string;
    productId: string;
    quantity: number;
    recordedBy: string;
    notes?: string;
    supplier?: string;
    effectiveDate?: string;
    unitPurchaseCost?: number;
    supplierInvoiceNumber?: string;
    paymentMethod?: 'cash' | 'mtn_momo' | 'airtel_money' | 'card' | 'credit';
    paymentStatus?: 'paid' | 'partially_paid' | 'unpaid';
    outstandingAmount?: number;
    idempotencyKey?: string;
  }): Promise<{ newStock: number; movement: StockMovement }> {
    const {
      branchId, productId, quantity, recordedBy, notes, supplier,
      effectiveDate, unitPurchaseCost, supplierInvoiceNumber,
      paymentMethod, paymentStatus, outstandingAmount, idempotencyKey,
    } = params;
    if (quantity <= 0) {
      throw new Error('Received quantity must be greater than zero');
    }

    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.rpc('receive_stock', {
        p_branch_id: branchId,
        p_product_id: productId,
        p_quantity: quantity,
        p_recorded_by: recordedBy,
        p_notes: notes || 'Stock received',
        p_supplier: supplier || null,
        p_effective_date: effectiveDate || new Date().toISOString().slice(0, 10),
        p_unit_purchase_cost: unitPurchaseCost ?? null,
        p_supplier_invoice_number: supplierInvoiceNumber || null,
        p_payment_method: paymentMethod || 'cash',
        p_payment_status: paymentStatus || 'paid',
        p_outstanding_amount: outstandingAmount || 0,
        p_idempotency_key: idempotencyKey || null,
      });
      if (error) throw error;
      const result = data as { success?: boolean; new_stock?: number; movement_id?: string } | null;
      if (!result?.success || !result.movement_id || result.new_stock === undefined) {
        throw new Error('The database did not confirm the stock update.');
      }
      const { data: movement, error: movementError } = await supabase
        .from('stock_movements')
        .select('*')
        .eq('id', result.movement_id)
        .single();
      if (movementError) throw movementError;
      return { newStock: result.new_stock, movement: movement as StockMovement };
    }

    const state = loadState();
    let inv = state.inventory.find(i => i.branch_id === branchId && i.product_id === productId);
    let prevStock = 0;

    if (!inv) {
      inv = {
        id: `inv-${branchId}-${productId}`,
        branch_id: branchId,
        product_id: productId,
        current_stock: 0,
        updated_at: new Date().toISOString(),
      };
      state.inventory.push(inv);
    } else {
      prevStock = inv.current_stock;
    }

    const newStock = prevStock + quantity;
    inv.current_stock = newStock;
    inv.updated_at = new Date().toISOString();

    const product = state.products.find(p => p.id === productId);
    const branch = state.branches.find(b => b.id === branchId);
    const user = state.profiles.find(u => u.id === recordedBy);

    const movement: StockMovement = {
      id: `sm-${Date.now()}`,
      branch_id: branchId,
      product_id: productId,
      movement_type: 'restock',
      quantity_change: quantity,
      previous_stock: prevStock,
      new_stock: newStock,
      recorded_by: recordedBy,
      notes: notes || 'Stock received at branch',
      supplier: supplier || 'Central Kitchen/Supplier',
      created_at: new Date().toISOString(),
      product_name: product?.name,
      branch_name: branch?.name,
      recorded_by_name: user?.full_name,
    };

    state.movements.unshift(movement);
    state.auditLogs.unshift({
      id: `aud-${Date.now()}-restock`,
      action: 'STOCK_RESTOCKED',
      category: 'inventory',
      details: `Restocked +${quantity} ${product?.unit || 'items'} of "${product?.name}" at ${branch?.name}`,
      performed_by: recordedBy,
      performer_name: user?.full_name,
      branch_id: branchId,
      branch_name: branch?.name,
      created_at: new Date().toISOString(),
    });
    saveState(state);

    return { newStock, movement };
  },

  async recordStockCount(params: {
    branchId: string;
    productId: string;
    expectedStock: number;
    countedStock: number;
    recordedBy: string;
    reason: string;
  }): Promise<{ newStock: number; difference: number; movement: StockMovement }> {
    const { branchId, productId, expectedStock, countedStock, recordedBy, reason } = params;
    if (!Number.isInteger(expectedStock) || expectedStock < 0
      || !Number.isInteger(countedStock) || countedStock < 0) {
      throw new Error('System and physical stock counts must be non-negative whole numbers');
    }
    if (!reason.trim()) {
      throw new Error('An adjustment reason is required');
    }

    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.rpc('record_stock_count', {
        p_branch_id: branchId,
        p_product_id: productId,
        p_expected_stock: expectedStock,
        p_counted_stock: countedStock,
        p_recorded_by: recordedBy,
        p_reason: reason.trim(),
      });
      if (error) throw error;
      const result = data as {
        success?: boolean;
        new_stock?: number;
        difference?: number;
        movement_id?: string;
      } | null;
      if (!result?.success || result.new_stock === undefined
        || result.difference === undefined || !result.movement_id) {
        throw new Error('The database did not confirm the stock count.');
      }

      const { data: movement, error: movementError } = await supabase
        .from('stock_movements')
        .select('*')
        .eq('id', result.movement_id)
        .single();
      if (movementError) throw movementError;
      return {
        newStock: result.new_stock,
        difference: result.difference,
        movement: movement as StockMovement,
      };
    }

    const state = loadState();
    let inventory = state.inventory.find(
      item => item.branch_id === branchId && item.product_id === productId
    );
    const currentStock = inventory?.current_stock ?? 0;
    if (currentStock !== expectedStock) {
      throw new Error('Stock changed since this count was opened. Refresh and count again.');
    }
    if (!inventory) {
      inventory = {
        id: `inv-${branchId}-${productId}`,
        branch_id: branchId,
        product_id: productId,
        current_stock: 0,
        updated_at: new Date().toISOString(),
      };
      state.inventory.push(inventory);
    }

    const product = state.products.find(item => item.id === productId);
    const branch = state.branches.find(item => item.id === branchId);
    const user = state.profiles.find(item => item.id === recordedBy);
    const now = new Date().toISOString();
    const difference = countedStock - currentStock;
    inventory.current_stock = countedStock;
    inventory.updated_at = now;

    const movement: StockMovement = {
      id: `sm-${Date.now()}-stock-take`,
      branch_id: branchId,
      product_id: productId,
      movement_type: 'adjustment',
      quantity_change: difference,
      previous_stock: currentStock,
      new_stock: countedStock,
      recorded_by: recordedBy,
      notes: `Stock take: ${reason.trim()}`,
      created_at: now,
      product_name: product?.name,
      branch_name: branch?.name,
      recorded_by_name: user?.full_name,
    };
    state.movements.unshift(movement);
    state.auditLogs.unshift({
      id: `aud-${Date.now()}-stock-take`,
      action: 'STOCK_COUNT_RECORDED',
      category: 'inventory',
      details: `Stock count for "${product?.name || productId}" at ${branch?.name || branchId}: ${currentStock} to ${countedStock}. ${reason.trim()}`,
      performed_by: recordedBy,
      performer_name: user?.full_name,
      branch_id: branchId,
      branch_name: branch?.name,
      created_at: now,
    });
    saveState(state);
    return { newStock: countedStock, difference, movement };
  },

  // -------------------------------------------------------------
  // ATOMIC SALE EXECUTION (STRICT TRANSACTION SIMULATION & RPC)
  // -------------------------------------------------------------
  async executeSale(params: {
    branchId: string;
    sellerId: string;
    items: { productId: string; quantity: number }[];
    paymentMethod: PaymentMethod;
    paymentReference?: string;
    amountTendered?: number;
    notes?: string;
    customerName?: string;
    customerPhone?: string;
  }): Promise<{ sale: Sale; receiptNumber: string }> {
    const {
      branchId,
      sellerId,
      items,
      paymentMethod,
      paymentReference,
      amountTendered,
      notes,
      customerName,
      customerPhone,
    } = params;

    if (!items || items.length === 0) {
      throw new Error('Sale must contain at least one item');
    }

    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase.rpc('execute_sale', {
        p_branch_id: branchId,
        p_seller_id: sellerId,
        p_payment_method: paymentMethod,
        p_payment_reference: paymentReference || null,
        p_amount_tendered: amountTendered ?? null,
        p_notes: notes || null,
        p_customer_name: customerName || null,
        p_customer_phone: customerPhone || null,
        p_items: items.map(item => ({ product_id: item.productId, quantity: item.quantity })),
      });
      if (error) throw error;

      const result = data as {
        success?: boolean;
        sale_id?: string;
        receipt_number?: string;
      } | null;
      if (!result?.success || !result.sale_id || !result.receipt_number) {
        throw new Error('The database did not confirm the sale. No transaction was recorded.');
      }

      const { data: sale, error: saleError } = await supabase
        .from('sales')
        .select('*, items:sale_items(*, product:products(name))')
        .eq('id', result.sale_id)
        .single();
      if (saleError) {
        throw new Error(`Sale ${result.receipt_number} was recorded, but its receipt details could not be loaded: ${saleError.message}`);
      }
      return { sale: sale as Sale, receiptNumber: result.receipt_number };
    }

    const state = loadState();

    // 1. ATOMIC PRE-VALIDATION: Check all items have sufficient stock
    for (const item of items) {
      if (item.quantity <= 0) {
        throw new Error('Item quantity must be greater than zero');
      }
      const prod = state.products.find(p => p.id === item.productId);
      const inv = state.inventory.find(i => i.branch_id === branchId && i.product_id === item.productId);
      const available = inv ? inv.current_stock : 0;

      if (available < item.quantity) {
        const prodName = prod ? prod.name : 'Unknown Product';
        throw new Error(
          `Insufficient stock for "${prodName}". Available in this branch: ${available}, Requested: ${item.quantity}. Sale cancelled.`
        );
      }
    }

    // 2. Compute snapshots and totals
    let totalAmount = 0;
    let totalCost = 0;
    const saleId = `sale-${Date.now()}`;
    const receiptNumber = generateReceiptNumber(state.nextReceiptSeq);
    state.nextReceiptSeq += 1;

    const saleItems: SaleItem[] = [];
    const stockMovementsToLog: StockMovement[] = [];

    for (const item of items) {
      const prod = state.products.find(p => p.id === item.productId)!;
      const inv = state.inventory.find(i => i.branch_id === branchId && i.product_id === item.productId)!;

      const unitSellingPrice = prod.selling_price;
      const unitCostPrice = prod.buying_price;
      const subtotal = unitSellingPrice * item.quantity;
      const itemCost = unitCostPrice * item.quantity;

      totalAmount += subtotal;
      totalCost += itemCost;

      saleItems.push({
        id: `si-${Date.now()}-${item.productId}`,
        sale_id: saleId,
        product_id: item.productId,
        product_name: prod.name,
        quantity: item.quantity,
        unit_selling_price: unitSellingPrice,
        unit_cost_price: unitCostPrice,
        subtotal,
        item_cost: itemCost,
      });

      // Atomically decrement inventory
      const prevStock = inv.current_stock;
      inv.current_stock -= item.quantity;
      inv.updated_at = new Date().toISOString();

      // Stage movement audit
      stockMovementsToLog.push({
        id: `sm-${Date.now()}-${item.productId}`,
        branch_id: branchId,
        product_id: item.productId,
        movement_type: 'sale',
        quantity_change: -item.quantity,
        previous_stock: prevStock,
        new_stock: inv.current_stock,
        reference_id: receiptNumber,
        recorded_by: sellerId,
        notes: `POS checkout sale #${receiptNumber}`,
        created_at: new Date().toISOString(),
        product_name: prod.name,
      });
    }

    const grossProfit = totalAmount - totalCost;
    const branch = state.branches.find(b => b.id === branchId);
    const seller = state.profiles.find(u => u.id === sellerId);

    const changeReturned =
      amountTendered && amountTendered >= totalAmount ? amountTendered - totalAmount : 0;

    const newSale: Sale = {
      id: saleId,
      receipt_number: receiptNumber,
      branch_id: branchId,
      seller_id: sellerId,
      payment_method: paymentMethod,
      payment_reference: paymentReference,
      total_amount: totalAmount,
      total_cost: totalCost,
      gross_profit: grossProfit,
      amount_tendered: amountTendered,
      change_returned: changeReturned,
      notes,
      customer_name: customerName,
      customer_phone: customerPhone,
      created_at: new Date().toISOString(),
      items: saleItems,
      branch_name: branch?.name,
      seller_name: seller?.full_name,
    };

    // Commit changes atomically to state
    state.sales.unshift(newSale);
    for (const mov of stockMovementsToLog) {
      state.movements.unshift(mov);
    }
    state.auditLogs.unshift({
      id: `aud-${Date.now()}-sale`,
      action: 'SALE_COMPLETED',
      category: 'sale',
      details: `Sale #${receiptNumber} - ${items.length} items (${formatUGX(totalAmount)}) via ${paymentMethod.toUpperCase()}`,
      performed_by: sellerId,
      performer_name: seller?.full_name,
      branch_id: branchId,
      branch_name: branch?.name,
      created_at: new Date().toISOString(),
    });
    saveState(state);

    return { sale: newSale, receiptNumber };
  },

  // -------------------------------------------------------------
  // SALES QUERYING & HISTORY
  // -------------------------------------------------------------
  async getSales(filter?: {
    branchId?: string;
    startDate?: string;
    endDate?: string;
    paymentMethod?: PaymentMethod;
    sellerId?: string;
    search?: string;
  }): Promise<Sale[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      let query = supabase
        .from('sales')
        .select('*, items:sale_items(*, product:products(name))')
        .order('created_at', { ascending: false });
      if (filter?.branchId) query = query.eq('branch_id', filter.branchId);
      if (filter?.startDate) query = query.gte('created_at', filter.startDate);
      if (filter?.endDate) query = query.lte('created_at', filter.endDate);
      if (filter?.paymentMethod) query = query.eq('payment_method', filter.paymentMethod);
      if (filter?.sellerId) query = query.eq('seller_id', filter.sellerId);
      if (filter?.search) query = query.or(`receipt_number.ilike.%${filter.search}%`);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as Sale[];
    }

    const state = loadState();
    let result = [...state.sales];

    if (filter?.branchId) {
      result = result.filter(s => s.branch_id === filter.branchId);
    }
    if (filter?.startDate) {
      result = result.filter(s => s.created_at >= filter.startDate!);
    }
    if (filter?.endDate) {
      result = result.filter(s => s.created_at <= filter.endDate!);
    }

    return result;
  },

  // -------------------------------------------------------------
  // STOCK MOVEMENTS
  // -------------------------------------------------------------
  async getStockReceipts(filter?: {
    branchId?: string;
    productId?: string;
    supplier?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<any[]> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return [];
    }
    let query = supabase
      .from('stock_receipts')
      .select('*')
      .order('effective_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (filter?.branchId) query = query.eq('branch_id', filter.branchId);
    if (filter?.productId) query = query.eq('product_id', filter.productId);
    if (filter?.supplier) query = query.ilike('supplier_name', `%${filter.supplier}%`);
    if (filter?.startDate) query = query.gte('effective_date', filter.startDate);
    if (filter?.endDate) query = query.lte('effective_date', filter.endDate);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  async getStockMovements(
    branchId?: string,
    filter?: { productId?: string; movementType?: StockMovementType; startDate?: string; endDate?: string }
  ): Promise<StockMovement[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      let query = supabase.from('stock_movements').select('*').order('created_at', { ascending: false });
      if (branchId) query = query.eq('branch_id', branchId);
      if (filter?.productId) query = query.eq('product_id', filter.productId);
      if (filter?.movementType) query = query.eq('movement_type', filter.movementType);
      if (filter?.startDate) query = query.gte('effective_date', filter.startDate);
      if (filter?.endDate) query = query.lte('effective_date', filter.endDate);
      return (await fetchAll(query.order('id'))) as StockMovement[];
    }

    const state = loadState();
    if (branchId) {
      return state.movements.filter(m => m.branch_id === branchId);
    }
    return state.movements;
  },

  // -------------------------------------------------------------
  // EXPENSES
  // -------------------------------------------------------------
  async getExpenses(branchId?: string): Promise<Expense[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      let query = supabase.from('expenses').select('*').order('date', { ascending: false });
      if (branchId) query = query.or(`branch_id.eq.${branchId},branch_id.is.null`);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as Expense[];
    }

    const state = loadState();
    if (branchId) {
      return state.expenses.filter(e => !e.branch_id || e.branch_id === branchId);
    }
    return state.expenses;
  },

  async createExpense(expense: {
    branchId?: string | null;
    category: ExpenseCategory;
    description: string;
    amount: number;
    recordedBy: string;
    date: string;
    receiptNumber?: string;
  }): Promise<Expense> {
    if (expense.amount <= 0) {
      throw new Error('Expense amount must be greater than zero');
    }

    const newExpense: Expense = {
      id: `exp-${Date.now()}`,
      branch_id: expense.branchId || null,
      category: expense.category,
      description: expense.description,
      amount: expense.amount,
      recorded_by: expense.recordedBy,
      date: expense.date,
      receipt_number: expense.receiptNumber,
      created_at: new Date().toISOString(),
    };

    const supabase = getSupabaseClient();
    if (supabase) {
      const { id: _id, created_at: _createdAt, ...record } = newExpense;
      const { data, error } = await supabase.from('expenses').insert([record]).select('*').single();
      if (error) throw error;
      return data as Expense;
    }

    const state = loadState();
    const branch = state.branches.find(b => b.id === expense.branchId);
    const user = state.profiles.find(u => u.id === expense.recordedBy);
    newExpense.branch_name = branch ? branch.name : 'Central / HQ';
    newExpense.recorded_by_name = user ? user.full_name : 'Staff';

    state.expenses.unshift(newExpense);
    saveState(state);
    return newExpense;
  },

  async deleteExpense(id: string): Promise<void> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { error } = await supabase.from('expenses').delete().eq('id', id);
      if (error) throw error;
      return;
    }

    const state = loadState();
    state.expenses = state.expenses.filter(e => e.id !== id);
    saveState(state);
  },

  // -------------------------------------------------------------
  // AUDIT LOGS
  // -------------------------------------------------------------
  async getAuditLogs(branchId?: string): Promise<AuditLog[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      let query = supabase.from('audit_logs').select('*').order('created_at', { ascending: false });
      if (branchId) query = query.eq('branch_id', branchId);
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as AuditLog[];
    }

    const state = loadState();
    if (branchId) {
      return state.auditLogs.filter(a => !a.branch_id || a.branch_id === branchId);
    }
    return state.auditLogs;
  },

  // -------------------------------------------------------------
  // ACCOUNTING REPORTING
  // -------------------------------------------------------------
  async getChartOfAccounts(): Promise<ChartAccount[]> {
    const supabase = getSupabaseClient();
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('chart_of_accounts')
      .select('*')
      .order('code', { ascending: true });
    if (error) throw error;
    return (data || []) as ChartAccount[];
  },

  async getJournalEntries(filter?: { branchId?: string; startDate?: string; endDate?: string }): Promise<JournalEntry[]> {
    const supabase = getSupabaseClient();
    if (!supabase) return [];
    let query = supabase
      .from('journal_entries')
      .select('*, lines:journal_entry_lines(*, account:chart_of_accounts(*))')
      .order('effective_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (filter?.branchId) query = query.eq('branch_id', filter.branchId);
    if (filter?.startDate) query = query.gte('effective_date', filter.startDate);
    if (filter?.endDate) query = query.lte('effective_date', filter.endDate);
    return (await fetchAll(query.order('id'))) as JournalEntry[];
  },

  async getTrialBalance(filter?: { branchId?: string; startDate?: string; endDate?: string }): Promise<{
    accounts: { account: ChartAccount; debit: number; credit: number; balance: number }[];
    totalDebits: number;
    totalCredits: number;
    difference: number;
  }> {
    const supabase = getSupabaseClient();
    if (!supabase) return { accounts: [], totalDebits: 0, totalCredits: 0, difference: 0 };
    const [accounts, entries] = await Promise.all([
      this.getChartOfAccounts(),
      this.getJournalEntries(filter),
    ]);
    const totals = new Map<string, { debit: number; credit: number }>();
    for (const entry of entries) {
      for (const line of entry.lines || []) {
        const key = line.account_id;
        const current = totals.get(key) || { debit: 0, credit: 0 };
        current.debit += Number(line.debit || 0);
        current.credit += Number(line.credit || 0);
        totals.set(key, current);
      }
    }
    let totalDebits = 0;
    let totalCredits = 0;
    const rows = accounts.map(account => {
      const total = totals.get(account.id) || { debit: 0, credit: 0 };
      const opening = Number(account.opening_balance || 0);
      const debit = total.debit + (account.normal_balance === 'debit' ? opening : 0);
      const credit = total.credit + (account.normal_balance === 'credit' ? opening : 0);
      totalDebits += debit;
      totalCredits += credit;
      return { account, debit, credit, balance: debit - credit };
    });
    return { accounts: rows, totalDebits, totalCredits, difference: totalDebits - totalCredits };
  },

  async getGoodsReceivedNotes(filter?: {
    branchId?: string;
    supplier?: string;
    productId?: string;
    grnNumber?: string;
    status?: 'draft'|'posted'|'cancelled';
    paymentStatus?: 'paid'|'partially_paid'|'unpaid';
    startDate?: string;
    endDate?: string;
  }): Promise<GoodsReceivedNote[]> {
    const supabase = getSupabaseClient();
    if (!supabase) return [];
    let query = supabase
      .from('goods_received_notes')
      .select('*, items:goods_received_note_items(*, product:products(*)), branch:branches(name), recorder:profiles!goods_received_notes_recorded_by_fkey(full_name)')
      .order('effective_date', { ascending: false })
      .order('created_at', { ascending: false });
    if (filter?.branchId) query = query.eq('branch_id', filter.branchId);
    if (filter?.supplier) query = query.ilike('supplier_name', `%${filter.supplier}%`);
    if (filter?.grnNumber) query = query.ilike('grn_number', `%${filter.grnNumber}%`);
    if (filter?.status) query = query.eq('status', filter.status);
    if (filter?.paymentStatus) query = query.eq('payment_status', filter.paymentStatus);
    if (filter?.startDate) query = query.gte('effective_date', filter.startDate);
    if (filter?.endDate) query = query.lte('effective_date', filter.endDate);
    if (filter?.productId) {
      const { data: itemRows, error: itemError } = await supabase
        .from('goods_received_note_items')
        .select('grn_id')
        .eq('product_id', filter.productId);
      if (itemError) throw itemError;
      const ids = [...new Set((itemRows || []).map(row => row.grn_id))];
      if (ids.length === 0) return [];
      query = query.in('id', ids);
    }
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map((row:any)=>({
      ...row,
      branch_name: row.branch?.name,
      recorded_by_name: row.recorder?.full_name,
    })) as GoodsReceivedNote[];
  },

  async saveGoodsReceivedNote(params: {
    header: Record<string, unknown>;
    items: GoodsReceivedNoteItem[];
    grnId?: string;
    idempotencyKey?: string;
  }): Promise<{ grnId: string; grnNumber: string; status: 'draft' }> {
    const supabase = getSupabaseClient();
    if (!supabase) throw new Error('GRN operations require Supabase.');
    const { data, error } = await supabase.rpc('save_goods_received_note', {
      p_header: params.header,
      p_items: params.items.map(item=>({
        product_id:item.product_id,
        quantity_ordered:item.quantity_ordered || null,
        quantity_received:item.quantity_received,
        unit_purchase_cost:item.unit_purchase_cost,
        remarks:item.remarks || null,
      })),
      p_grn_id: params.grnId || null,
      p_idempotency_key: params.idempotencyKey || null,
    });
    if (error) throw error;
    const result=data as {success?:boolean;grn_id?:string;grn_number?:string};
    if(!result?.success||!result.grn_id||!result.grn_number) throw new Error('Supabase did not confirm the GRN save.');
    return {grnId:result.grn_id,grnNumber:result.grn_number,status:'draft'};
  },

  async postGoodsReceivedNote(grnId:string,idempotencyKey?:string): Promise<{grnId:string;grnNumber:string}> {
    const supabase=getSupabaseClient();
    if(!supabase) throw new Error('GRN posting requires Supabase.');
    const {data,error}=await supabase.rpc('post_goods_received_note',{p_grn_id:grnId,p_idempotency_key:idempotencyKey||null});
    if(error) throw error;
    const result=data as {success?:boolean;grn_id?:string;grn_number?:string};
    if(!result?.success||!result.grn_id||!result.grn_number) throw new Error('Supabase did not confirm the GRN posting.');
    return {grnId:result.grn_id,grnNumber:result.grn_number};
  },

  async deleteDraftGoodsReceivedNote(grnId:string): Promise<void> {
    const supabase=getSupabaseClient();
    if(!supabase) throw new Error('GRN operations require Supabase.');
    const {error}=await supabase.rpc('delete_draft_goods_received_note',{p_grn_id:grnId});
    if(error) throw error;
  },

  async cancelGoodsReceivedNote(grnId:string,reason:string): Promise<void> {
    const supabase=getSupabaseClient();
    if(!supabase) throw new Error('GRN operations require Supabase.');
    const {error}=await supabase.rpc('cancel_goods_received_note',{p_grn_id:grnId,p_reason:reason});
    if(error) throw error;
  },

  async getArchivedRecords(): Promise<ArchivedRecord[]> {
    const supabase = getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('archived_records')
        .select('*')
        .order('deleted_at', { ascending: false });
      if (error) throw error;
      return data as ArchivedRecord[];
    }
    return loadState().archivedRecords;
  },

  async logAudit(entry: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog> {
    const newLog: AuditLog = {
      ...entry,
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
    };

    const supabase = getSupabaseClient();
    if (supabase) {
      const { id: _id, created_at: _createdAt, ...record } = newLog;
      const { data, error } = await supabase.from('audit_logs').insert([record]).select('*').single();
      if (error) throw error;
      return data as AuditLog;
    }

    const state = loadState();
    state.auditLogs.unshift(newLog);
    if (state.auditLogs.length > 500) {
      state.auditLogs = state.auditLogs.slice(0, 500);
    }
    saveState(state);
    return newLog;
  },
};
