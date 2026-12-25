-- ============================================================================
-- Julienne General Enterprises: Multi-Branch Snack Shop Management System
-- Supabase PostgreSQL Schema, RLS Policies, and Atomic Transaction Functions
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. PROFILES & ROLES
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'seller')),
    phone TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. BRANCHES
CREATE TABLE IF NOT EXISTS public.branches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    location TEXT NOT NULL,
    phone TEXT NOT NULL,
    manager_name TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. BRANCH ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.branch_assignments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(user_id, branch_id)
);

-- 4. CATEGORIES
CREATE TABLE IF NOT EXISTS public.categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    description TEXT
);

INSERT INTO public.categories (name, slug, description) VALUES
    ('Fresh Pastries & Pies', 'pastries', 'Freshly baked beef pies, samosas, mandazi'),
    ('Ugandan Warm Bites', 'street-bites', 'Hot rolexes, gonja plantain chips, fried cassava'),
    ('Packaged Snacks & Crisps', 'packaged', 'Roasted G-nuts, crunchy Daddies, potato crisps'),
    ('Chilled Drinks & Juices', 'beverages', 'Splash juice, Rwenzori water, chilled sodas'),
    ('Cakes & Sweet Confectionery', 'bakery', 'Queen cakes, half-cakes, cookies')
ON CONFLICT (slug) DO NOTHING;

-- 5. PRODUCTS (SNACKS)
CREATE TABLE IF NOT EXISTS public.products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    category_id UUID NOT NULL REFERENCES public.categories(id),
    sku TEXT UNIQUE NOT NULL,
    barcode TEXT,
    buying_price NUMERIC(14, 2) NOT NULL CHECK (buying_price >= 0),
    selling_price NUMERIC(14, 2) NOT NULL CHECK (selling_price >= 0),
    min_stock_level INT NOT NULL DEFAULT 10 CHECK (min_stock_level >= 0),
    unit TEXT NOT NULL DEFAULT 'piece',
    image_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. BRANCH INVENTORY
CREATE TABLE IF NOT EXISTS public.branch_inventory (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    current_stock INT NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(branch_id, product_id)
);

-- 7. SALES
CREATE TABLE IF NOT EXISTS public.sales (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    receipt_number TEXT UNIQUE NOT NULL,
    branch_id UUID NOT NULL REFERENCES public.branches(id),
    seller_id UUID NOT NULL REFERENCES public.profiles(id),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'mtn_momo', 'airtel_money', 'card')),
    payment_reference TEXT,
    total_amount NUMERIC(14, 2) NOT NULL CHECK (total_amount >= 0),
    total_cost NUMERIC(14, 2) NOT NULL CHECK (total_cost >= 0),
    gross_profit NUMERIC(14, 2) NOT NULL,
    amount_tendered NUMERIC(14, 2),
    change_returned NUMERIC(14, 2),
    notes TEXT,
    customer_name TEXT,
    customer_phone TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. SALE ITEMS
CREATE TABLE IF NOT EXISTS public.sale_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id),
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_selling_price NUMERIC(14, 2) NOT NULL CHECK (unit_selling_price >= 0),
    unit_cost_price NUMERIC(14, 2) NOT NULL CHECK (unit_cost_price >= 0),
    subtotal NUMERIC(14, 2) NOT NULL CHECK (subtotal >= 0),
    item_cost NUMERIC(14, 2) NOT NULL CHECK (item_cost >= 0)
);

-- 9. STOCK MOVEMENTS (AUDIT TRAIL)
CREATE TABLE IF NOT EXISTS public.stock_movements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    branch_id UUID NOT NULL REFERENCES public.branches(id),
    product_id UUID NOT NULL REFERENCES public.products(id),
    movement_type TEXT NOT NULL CHECK (movement_type IN ('sale', 'restock', 'adjustment', 'transfer_in', 'transfer_out')),
    quantity_change INT NOT NULL,
    previous_stock INT NOT NULL,
    new_stock INT NOT NULL,
    reference_id TEXT,
    recorded_by UUID NOT NULL REFERENCES public.profiles(id),
    notes TEXT,
    supplier TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. EXPENSES (OPERATING EXPENSES)
CREATE TABLE IF NOT EXISTS public.expenses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
    category TEXT NOT NULL CHECK (category IN ('rent', 'utilities', 'packaging', 'transport', 'gas_cooking', 'staff_meals', 'licensing', 'maintenance', 'other')),
    description TEXT NOT NULL,
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    recorded_by UUID NOT NULL REFERENCES public.profiles(id),
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    receipt_number TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. AUDIT LOGS (SYSTEM SECURITY & COMPLIANCE)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    action TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('auth', 'sale', 'inventory', 'admin', 'expense')),
    details TEXT NOT NULL,
    performed_by UUID NOT NULL REFERENCES public.profiles(id),
    performer_name TEXT,
    branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
    branch_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.archived_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    record_type TEXT NOT NULL CHECK (record_type IN ('branch', 'user')),
    record_id TEXT NOT NULL,
    record_data JSONB NOT NULL,
    deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    deleted_by_name TEXT
);

-- INDEXES FOR FAST QUERYING
CREATE INDEX IF NOT EXISTS idx_sales_branch_date ON public.sales(branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_seller ON public.sales(seller_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_branch_inventory_branch ON public.branch_inventory(branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_branch ON public.stock_movements(branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_branch_date ON public.expenses(branch_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_date ON public.audit_logs(created_at DESC);

-- Enable live dashboard updates when a seller records a sale.
DO $$
DECLARE
    v_table TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        FOREACH v_table IN ARRAY ARRAY['sales', 'branch_inventory', 'stock_movements', 'sale_items']
        LOOP
            IF NOT EXISTS (
                SELECT 1
                FROM pg_publication_tables
                WHERE pubname = 'supabase_realtime'
                  AND schemaname = 'public'
                  AND tablename = v_table
            ) THEN
                EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
            END IF;
        END LOOP;
    END IF;
END
$$;

-- ============================================================================
-- ATOMIC STORED PROCEDURE: EXECUTE SALE
-- Atomically checks stock, locks rows, inserts sale + items, updates inventory, logs audit
-- ============================================================================
CREATE OR REPLACE FUNCTION public.execute_sale(
    p_branch_id UUID,
    p_seller_id UUID,
    p_payment_method TEXT,
    p_payment_reference TEXT,
    p_amount_tendered NUMERIC,
    p_notes TEXT,
    p_customer_name TEXT,
    p_customer_phone TEXT,
    p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_receipt_number TEXT;
    v_sale_id UUID;
    v_total_amount NUMERIC := 0;
    v_total_cost NUMERIC := 0;
    v_gross_profit NUMERIC := 0;
    v_item JSONB;
    v_product_id UUID;
    v_quantity INT;
    v_current_stock INT;
    v_selling_price NUMERIC;
    v_buying_price NUMERIC;
    v_item_subtotal NUMERIC;
    v_item_cost NUMERIC;
    v_today_code TEXT;
    v_seq_num INT;
BEGIN
    -- 1. Generate unique receipt number format: UGX-REC-YYYYMMDD-XXXX
    v_today_code := to_char(now(), 'YYYYMMDD');
    SELECT COUNT(*) + 1 INTO v_seq_num FROM public.sales WHERE to_char(created_at, 'YYYYMMDD') = v_today_code;
    v_receipt_number := 'UGX-REC-' || v_today_code || '-' || lpad(v_seq_num::TEXT, 4, '0');

    -- 2. Validate and calculate amounts while locking inventory rows
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := (v_item->>'product_id')::UUID;
        v_quantity := (v_item->>'quantity')::INT;

        IF v_quantity <= 0 THEN
            RAISE EXCEPTION 'Item quantity must be greater than zero for product %', v_product_id;
        END IF;

        -- Lock inventory row for this branch and product
        SELECT current_stock INTO v_current_stock
        FROM public.branch_inventory
        WHERE branch_id = p_branch_id AND product_id = v_product_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Product % is not stocked in branch %', v_product_id, p_branch_id;
        END IF;

        IF v_current_stock < v_quantity THEN
            RAISE EXCEPTION 'Insufficient stock for product. Available: %, Requested: %', v_current_stock, v_quantity;
        END IF;

        -- Fetch price snapshot from products catalog
        SELECT selling_price, buying_price INTO v_selling_price, v_buying_price
        FROM public.products
        WHERE id = v_product_id;

        v_item_subtotal := v_selling_price * v_quantity;
        v_item_cost := v_buying_price * v_quantity;

        v_total_amount := v_total_amount + v_item_subtotal;
        v_total_cost := v_total_cost + v_item_cost;
    END LOOP;

    v_gross_profit := v_total_amount - v_total_cost;

    -- 3. Insert Sale Header
    INSERT INTO public.sales (
        receipt_number,
        branch_id,
        seller_id,
        payment_method,
        payment_reference,
        total_amount,
        total_cost,
        gross_profit,
        amount_tendered,
        change_returned,
        notes,
        customer_name,
        customer_phone
    ) VALUES (
        v_receipt_number,
        p_branch_id,
        p_seller_id,
        p_payment_method,
        p_payment_reference,
        v_total_amount,
        v_total_cost,
        v_gross_profit,
        p_amount_tendered,
        CASE WHEN p_amount_tendered IS NOT NULL AND p_amount_tendered >= v_total_amount 
             THEN p_amount_tendered - v_total_amount ELSE 0 END,
        p_notes,
        p_customer_name,
        p_customer_phone
    ) RETURNING id INTO v_sale_id;

    -- 4. Insert Items, Deduct Stock, Log Movement
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := (v_item->>'product_id')::UUID;
        v_quantity := (v_item->>'quantity')::INT;

        SELECT selling_price, buying_price INTO v_selling_price, v_buying_price
        FROM public.products WHERE id = v_product_id;

        SELECT current_stock INTO v_current_stock
        FROM public.branch_inventory
        WHERE branch_id = p_branch_id AND product_id = v_product_id;

        -- Insert sale item
        INSERT INTO public.sale_items (
            sale_id,
            product_id,
            quantity,
            unit_selling_price,
            unit_cost_price,
            subtotal,
            item_cost
        ) VALUES (
            v_sale_id,
            v_product_id,
            v_quantity,
            v_selling_price,
            v_buying_price,
            v_selling_price * v_quantity,
            v_buying_price * v_quantity
        );

        -- Deduct inventory
        UPDATE public.branch_inventory
        SET current_stock = current_stock - v_quantity,
            updated_at = now()
        WHERE branch_id = p_branch_id AND product_id = v_product_id;

        -- Log Stock Movement
        INSERT INTO public.stock_movements (
            branch_id,
            product_id,
            movement_type,
            quantity_change,
            previous_stock,
            new_stock,
            reference_id,
            recorded_by,
            notes
        ) VALUES (
            p_branch_id,
            v_product_id,
            'sale',
            -v_quantity,
            v_current_stock,
            v_current_stock - v_quantity,
            v_receipt_number,
            p_seller_id,
            'POS checkout sale'
        );
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'sale_id', v_sale_id,
        'receipt_number', v_receipt_number,
        'total_amount', v_total_amount,
        'total_cost', v_total_cost,
        'gross_profit', v_gross_profit
    );
END;
$$;

-- ============================================================================
-- ATOMIC STORED PROCEDURE: RECEIVE / RESTOCK INVENTORY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.receive_stock(
    p_branch_id UUID,
    p_product_id UUID,
    p_quantity INT,
    p_recorded_by UUID,
    p_notes TEXT,
    p_supplier TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_prev_stock INT := 0;
    v_new_stock INT := 0;
BEGIN
    IF p_quantity <= 0 THEN
        RAISE EXCEPTION 'Received quantity must be positive';
    END IF;

    -- Ensure record exists in branch_inventory
    INSERT INTO public.branch_inventory (branch_id, product_id, current_stock)
    VALUES (p_branch_id, p_product_id, 0)
    ON CONFLICT (branch_id, product_id) DO NOTHING;

    -- Lock and get previous stock
    SELECT current_stock INTO v_prev_stock
    FROM public.branch_inventory
    WHERE branch_id = p_branch_id AND product_id = p_product_id
    FOR UPDATE;

    v_new_stock := v_prev_stock + p_quantity;

    -- Update stock
    UPDATE public.branch_inventory
    SET current_stock = v_new_stock,
        updated_at = now()
    WHERE branch_id = p_branch_id AND product_id = p_product_id;

    -- Log movement
    INSERT INTO public.stock_movements (
        branch_id,
        product_id,
        movement_type,
        quantity_change,
        previous_stock,
        new_stock,
        recorded_by,
        notes,
        supplier
    ) VALUES (
        p_branch_id,
        p_product_id,
        'restock',
        p_quantity,
        v_prev_stock,
        v_new_stock,
        p_recorded_by,
        p_notes,
        p_supplier
    );

    RETURN jsonb_build_object(
        'success', true,
        'branch_id', p_branch_id,
        'product_id', p_product_id,
        'previous_stock', v_prev_stock,
        'new_stock', v_new_stock
    );
END;
$$;

-- ============================================================================
-- RLS stays enabled with no policies until the versioned secure migration
-- installs role- and branch-scoped policies.
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archived_records ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON FUNCTION public.execute_sale(UUID, UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.receive_stock(UUID, UUID, INT, UUID, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;
