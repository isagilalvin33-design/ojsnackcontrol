export type UserRole = 'owner' | 'admin' | 'seller';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  phone?: string;
  is_active: boolean;
  created_at: string;
  // Computed or joined branch IDs that this user is assigned to
  assigned_branch_ids?: string[];
}

export interface AuditLog {
  id: string;
  action: string;
  category: 'auth' | 'sale' | 'inventory' | 'admin' | 'expense';
  details: string;
  performed_by: string;
  performer_name?: string;
  branch_id?: string | null;
  branch_name?: string;
  created_at: string;
}

export interface ArchivedRecord {
  id: string;
  record_type: 'branch' | 'user';
  record_id: string;
  record_data: Branch | UserProfile;
  deleted_at: string;
  deleted_by?: string | null;
  deleted_by_name?: string | null;
}

export interface Branch {
  id: string;
  name: string;
  code: string; // e.g. KLA-01, WND-02
  location: string; // e.g. Wandegeya, Kampala Central, Nakawa
  phone: string;
  is_active: boolean;
  created_at: string;
  manager_name?: string;
}

export interface BranchAssignment {
  id: string;
  user_id: string;
  branch_id: string;
  assigned_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
}

export interface Product {
  id: string;
  name: string;
  category_id: string;
  sku: string;
  barcode?: string;
  buying_price: number; // in UGX
  selling_price: number; // in UGX
  min_stock_level: number;
  is_active: boolean;
  image_url?: string;
  unit: string; // e.g. "piece", "packet", "bottle", "plate"
  created_at: string;
}

export interface BranchInventory {
  id: string;
  branch_id: string;
  product_id: string;
  current_stock: number;
  updated_at: string;
}

export type PaymentMethod = 'cash' | 'mtn_momo' | 'airtel_money' | 'card';

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string;
  product_name?: string;
  product?: { name: string } | null;
  quantity: number;
  unit_selling_price: number; // UGX snapshot
  unit_cost_price: number; // UGX snapshot
  subtotal: number; // quantity * unit_selling_price
  item_cost: number; // quantity * unit_cost_price
}

export interface Sale {
  id: string;
  receipt_number: string;
  branch_id: string;
  seller_id: string;
  payment_method: PaymentMethod;
  payment_reference?: string; // e.g. MTN MoMo TID or Airtel ref
  total_amount: number; // Total revenue in UGX
  total_cost: number; // Total COGS in UGX
  gross_profit: number; // total_amount - total_cost
  amount_tendered?: number;
  change_returned?: number;
  notes?: string;
  customer_name?: string;
  customer_phone?: string;
  created_at: string;
  items?: SaleItem[];
  branch_name?: string;
  seller_name?: string;
}

export type StockMovementType = 'sale' | 'restock' | 'adjustment' | 'transfer_in' | 'transfer_out';

export interface StockMovement {
  id: string;
  branch_id: string;
  product_id: string;
  movement_type: StockMovementType;
  quantity_change: number; // negative for sale, positive for restock
  previous_stock: number;
  new_stock: number;
  reference_id?: string; // sale_id or receipt/batch id
  recorded_by: string; // user id
  notes?: string;
  supplier?: string;
  created_at: string;
  effective_date?: string;
  supplier_invoice_number?: string;
  unit_purchase_cost?: number;
  total_purchase_cost?: number;
  payment_method?: string;
  payment_status?: 'paid' | 'partially_paid' | 'unpaid';
  outstanding_amount?: number;
  product_name?: string;
  branch_name?: string;
  recorded_by_name?: string;
}

export interface ChartAccount {
  id: string;
  code: string;
  name: string;
  account_category: 'asset' | 'liability' | 'equity' | 'income' | 'cost_of_sales' | 'operating_expense';
  parent_id?: string | null;
  description?: string | null;
  opening_balance: number;
  normal_balance: 'debit' | 'credit';
  is_active: boolean;
  created_at: string;
}

export interface JournalEntryLine {
  id: string;
  account_id: string;
  description?: string | null;
  debit: number;
  credit: number;
  branch_id?: string | null;
  account?: ChartAccount;
}

export interface JournalEntry {
  id: string;
  journal_number: string;
  transaction_reference: string;
  effective_date: string;
  created_at: string;
  source_type: string;
  source_id?: string | null;
  branch_id?: string | null;
  description: string;
  recorded_by: string;
  status: 'posted' | 'reversed';
  reversed_by_entry_id?: string | null;
  lines?: JournalEntryLine[];
}

export interface GoodsReceivedNoteItem {
  id?: string;
  grn_id?: string;
  product_id: string;
  quantity_ordered?: number | null;
  quantity_received: number;
  unit_purchase_cost: number;
  total_purchase_cost?: number;
  unit?: string;
  remarks?: string | null;
  product?: Product;
}

export interface GoodsReceivedNote {
  id: string;
  grn_number: string;
  branch_id: string;
  supplier_name: string;
  supplier_contact?: string | null;
  supplier_invoice_number?: string | null;
  delivery_reference?: string | null;
  effective_date: string;
  created_at: string;
  updated_at: string;
  recorded_by: string;
  authorized_by?: string | null;
  payment_status: 'paid' | 'partially_paid' | 'unpaid';
  payment_method: 'cash' | 'mtn_momo' | 'airtel_money' | 'bank_transfer' | 'card' | 'credit';
  total_purchase_value: number;
  amount_paid: number;
  outstanding_balance: number;
  total_quantity_ordered: number;
  total_quantity_received: number;
  notes?: string | null;
  status: 'draft' | 'posted' | 'cancelled';
  posted_at?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  items?: GoodsReceivedNoteItem[];
  branch_name?: string;
  recorded_by_name?: string;
}

export type ExpenseCategory = 
  | 'rent'
  | 'utilities' // electricity/Umeme, water/NWSC
  | 'packaging' // bags, serviettes, takeaway boxes
  | 'transport' // boda boda, taxi, fuel
  | 'gas_cooking' // LPG cylinders, charcoal
  | 'staff_meals'
  | 'licensing' // KCCA trade license, URA
  | 'maintenance' // fridge repair, shop cleaning
  | 'other';

export interface Expense {
  id: string;
  branch_id?: string | null; // null if company-wide
  category: ExpenseCategory;
  description: string;
  amount: number; // in UGX
  recorded_by: string;
  date: string;
  receipt_number?: string;
  created_at: string;
  branch_name?: string;
  recorded_by_name?: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  unit_selling_price: number;
  unit_cost_price: number;
  current_stock: number;
}
