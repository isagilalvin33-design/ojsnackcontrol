-- Secure Supabase Auth-backed profiles, staff administration, and branch data.
-- Apply after the existing Julienne schema has been created.

CREATE TABLE IF NOT EXISTS public.archived_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    record_type TEXT NOT NULL CHECK (record_type IN ('branch', 'user')),
    record_id TEXT NOT NULL,
    record_data JSONB NOT NULL,
    deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    deleted_by_name TEXT
);

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS phone TEXT,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.branches
    ADD COLUMN IF NOT EXISTS manager_name TEXT,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.products
    ADD COLUMN IF NOT EXISTS barcode TEXT,
    ADD COLUMN IF NOT EXISTS image_url TEXT,
    ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT 'piece',
    ADD COLUMN IF NOT EXISTS min_stock_level INT NOT NULL DEFAULT 10;

ALTER TABLE public.sales
    ADD COLUMN IF NOT EXISTS payment_reference TEXT,
    ADD COLUMN IF NOT EXISTS amount_tendered NUMERIC(14, 2),
    ADD COLUMN IF NOT EXISTS change_returned NUMERIC(14, 2),
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS customer_name TEXT,
    ADD COLUMN IF NOT EXISTS customer_phone TEXT;

ALTER TABLE public.stock_movements
    ADD COLUMN IF NOT EXISTS supplier TEXT;

ALTER TABLE public.expenses
    ADD COLUMN IF NOT EXISTS receipt_number TEXT;

ALTER TABLE public.audit_logs
    ADD COLUMN IF NOT EXISTS performer_name TEXT,
    ADD COLUMN IF NOT EXISTS branch_name TEXT;

-- Preserve existing records while aligning profile IDs for users whose email
-- already exists in Supabase Auth. Unlinked legacy profiles are deactivated.
DO $$
DECLARE
    v_fk RECORD;
    v_column TEXT;
    v_definition TEXT;
BEGIN
    CREATE TEMP TABLE _julienne_profile_id_map (
        old_id UUID PRIMARY KEY,
        new_id UUID UNIQUE NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _julienne_profile_id_map (old_id, new_id)
    SELECT p.id, u.id
    FROM public.profiles p
    JOIN auth.users u ON lower(u.email) = lower(p.email)
    WHERE p.id <> u.id
    ON CONFLICT DO NOTHING;

    CREATE TEMP TABLE _julienne_profile_fk_definitions (
        table_name REGCLASS NOT NULL,
        constraint_name TEXT NOT NULL,
        definition TEXT NOT NULL
    ) ON COMMIT DROP;

    FOR v_fk IN
        SELECT c.conrelid::REGCLASS AS table_name,
               c.conname AS constraint_name,
               c.conkey AS column_numbers,
               pg_get_constraintdef(c.oid) AS definition
        FROM pg_constraint c
        WHERE c.contype = 'f'
          AND c.confrelid = 'public.profiles'::REGCLASS
    LOOP
        IF cardinality(v_fk.column_numbers) <> 1 THEN
            RAISE EXCEPTION 'Cannot safely remap composite foreign key %.%', v_fk.table_name, v_fk.constraint_name;
        END IF;

        SELECT a.attname INTO v_column
        FROM pg_attribute a
        WHERE a.attrelid = v_fk.table_name
          AND a.attnum = v_fk.column_numbers[1];

        INSERT INTO _julienne_profile_fk_definitions
        VALUES (v_fk.table_name, v_fk.constraint_name, v_fk.definition);

        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', v_fk.table_name, v_fk.constraint_name);
        EXECUTE format(
            'UPDATE %s AS child SET %I = mapping.new_id FROM pg_temp._julienne_profile_id_map AS mapping WHERE child.%I = mapping.old_id',
            v_fk.table_name, v_column, v_column
        );
    END LOOP;

    UPDATE public.profiles AS p
    SET id = mapping.new_id
    FROM _julienne_profile_id_map AS mapping
    WHERE p.id = mapping.old_id;

    FOR v_fk IN SELECT * FROM _julienne_profile_fk_definitions
    LOOP
        EXECUTE format(
            'ALTER TABLE %s ADD CONSTRAINT %I %s',
            v_fk.table_name, v_fk.constraint_name, v_fk.definition
        );
    END LOOP;

    UPDATE public.profiles p
    SET is_active = false
    WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id);
END
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'profiles_id_auth_users_fkey'
          AND conrelid = 'public.profiles'::REGCLASS
    ) THEN
        ALTER TABLE public.profiles
            ADD CONSTRAINT profiles_id_auth_users_fkey
            FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE NOT VALID;
    END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS branches_code_case_insensitive_idx
    ON public.branches (upper(code));
CREATE INDEX IF NOT EXISTS branch_assignments_branch_user_idx
    ON public.branch_assignments (branch_id, user_id);
CREATE INDEX IF NOT EXISTS profiles_role_active_idx
    ON public.profiles (role, is_active);

CREATE OR REPLACE FUNCTION public.profile_is_linked_to_auth(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        JOIN auth.users u ON u.id = p.id
        WHERE p.id = p_user_id
    )
$$;

CREATE OR REPLACE FUNCTION public.current_profile_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT p.role
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE p.id = (SELECT auth.uid())
      AND p.is_active
$$;

CREATE OR REPLACE FUNCTION public.can_access_branch(p_branch_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE public.current_profile_role()
        WHEN 'owner' THEN true
        WHEN 'admin' THEN EXISTS (
            SELECT 1 FROM public.branch_assignments a
            WHERE a.user_id = (SELECT auth.uid()) AND a.branch_id = p_branch_id
        )
        WHEN 'seller' THEN EXISTS (
            SELECT 1 FROM public.branch_assignments a
            JOIN public.branches b ON b.id = a.branch_id AND b.is_active
            WHERE a.user_id = (SELECT auth.uid()) AND a.branch_id = p_branch_id
        )
        ELSE false
    END
$$;

CREATE OR REPLACE FUNCTION public.is_owner_or_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(public.current_profile_role() IN ('owner', 'admin'), false)
$$;

CREATE OR REPLACE FUNCTION public.initialize_branch_inventory()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.branch_inventory (branch_id, product_id, current_stock)
    SELECT NEW.id, p.id, 0
    FROM public.products p
    ON CONFLICT (branch_id, product_id) DO NOTHING;
    RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS branches_initialize_inventory ON public.branches;
CREATE TRIGGER branches_initialize_inventory
AFTER INSERT ON public.branches
FOR EACH ROW EXECUTE FUNCTION public.initialize_branch_inventory();

CREATE OR REPLACE FUNCTION public.initialize_product_inventory()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.branch_inventory (branch_id, product_id, current_stock)
    SELECT b.id, NEW.id, 0
    FROM public.branches b
    ON CONFLICT (branch_id, product_id) DO NOTHING;
    RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS products_initialize_inventory ON public.products;
CREATE TRIGGER products_initialize_inventory
AFTER INSERT ON public.products
FOR EACH ROW EXECUTE FUNCTION public.initialize_product_inventory();

INSERT INTO public.branch_inventory (branch_id, product_id, current_stock)
SELECT b.id, p.id, 0
FROM public.branches b
CROSS JOIN public.products p
ON CONFLICT (branch_id, product_id) DO NOTHING;

CREATE SEQUENCE IF NOT EXISTS public.sale_receipt_sequence;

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
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_role TEXT := public.current_profile_role();
    v_item JSONB;
    v_product_id UUID;
    v_quantity INT;
    v_current_stock INT;
    v_selling_price NUMERIC;
    v_buying_price NUMERIC;
    v_total_amount NUMERIC := 0;
    v_total_cost NUMERIC := 0;
    v_receipt_number TEXT;
    v_sale_id UUID;
BEGIN
    IF v_role IS NULL OR p_seller_id IS DISTINCT FROM (SELECT auth.uid()) THEN
        RAISE EXCEPTION 'Not authorized to record a sale';
    END IF;
    IF v_role NOT IN ('owner', 'admin', 'seller')
       OR NOT public.can_access_branch(p_branch_id) THEN
        RAISE EXCEPTION 'Not authorized for this branch';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.branches b WHERE b.id = p_branch_id AND b.is_active) THEN
        RAISE EXCEPTION 'Sales are disabled for inactive branches';
    END IF;
    IF p_items IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Sale items must be provided as an array';
    END IF;
    IF jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'A sale must contain at least one item';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_items) AS entries(value)
        GROUP BY value->>'product_id'
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'A product may only appear once in a sale';
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := (v_item->>'product_id')::UUID;
        v_quantity := (v_item->>'quantity')::INT;
        IF v_quantity IS NULL OR v_quantity <= 0 THEN
            RAISE EXCEPTION 'Item quantity must be greater than zero';
        END IF;

        SELECT i.current_stock, p.selling_price, p.buying_price
        INTO v_current_stock, v_selling_price, v_buying_price
        FROM public.branch_inventory i
        JOIN public.products p ON p.id = i.product_id AND p.is_active
        WHERE i.branch_id = p_branch_id AND i.product_id = v_product_id
        FOR UPDATE OF i;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Product is not active or stocked at this branch';
        END IF;
        IF v_current_stock < v_quantity THEN
            RAISE EXCEPTION 'Insufficient stock. Available: %, requested: %', v_current_stock, v_quantity;
        END IF;

        v_total_amount := v_total_amount + v_selling_price * v_quantity;
        v_total_cost := v_total_cost + v_buying_price * v_quantity;
    END LOOP;

    v_receipt_number := 'UGX-REC-' || to_char(now(), 'YYYYMMDD') || '-' ||
        lpad(nextval('public.sale_receipt_sequence')::TEXT, 4, '0');

    INSERT INTO public.sales (
        receipt_number, branch_id, seller_id, payment_method, payment_reference,
        total_amount, total_cost, gross_profit, amount_tendered, change_returned,
        notes, customer_name, customer_phone
    ) VALUES (
        v_receipt_number, p_branch_id, p_seller_id, p_payment_method, p_payment_reference,
        v_total_amount, v_total_cost, v_total_amount - v_total_cost, p_amount_tendered,
        CASE WHEN p_amount_tendered >= v_total_amount THEN p_amount_tendered - v_total_amount ELSE 0 END,
        p_notes, p_customer_name, p_customer_phone
    ) RETURNING id INTO v_sale_id;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
    LOOP
        v_product_id := (v_item->>'product_id')::UUID;
        v_quantity := (v_item->>'quantity')::INT;

        SELECT current_stock INTO v_current_stock
        FROM public.branch_inventory
        WHERE branch_id = p_branch_id AND product_id = v_product_id;
        SELECT selling_price, buying_price INTO v_selling_price, v_buying_price
        FROM public.products WHERE id = v_product_id;

        INSERT INTO public.sale_items (
            sale_id, product_id, quantity, unit_selling_price, unit_cost_price, subtotal, item_cost
        ) VALUES (
            v_sale_id, v_product_id, v_quantity, v_selling_price, v_buying_price,
            v_selling_price * v_quantity, v_buying_price * v_quantity
        );

        UPDATE public.branch_inventory
        SET current_stock = current_stock - v_quantity, updated_at = now()
        WHERE branch_id = p_branch_id AND product_id = v_product_id;

        INSERT INTO public.stock_movements (
            branch_id, product_id, movement_type, quantity_change, previous_stock,
            new_stock, reference_id, recorded_by, notes
        ) VALUES (
            p_branch_id, v_product_id, 'sale', -v_quantity, v_current_stock,
            v_current_stock - v_quantity, v_receipt_number, p_seller_id, 'POS checkout sale'
        );
    END LOOP;

    INSERT INTO public.audit_logs (action, category, details, performed_by, branch_id)
    VALUES ('SALE_COMPLETED', 'sale', 'Sale ' || v_receipt_number, p_seller_id, p_branch_id);

    RETURN jsonb_build_object(
        'success', true, 'sale_id', v_sale_id, 'receipt_number', v_receipt_number,
        'total_amount', v_total_amount, 'total_cost', v_total_cost,
        'gross_profit', v_total_amount - v_total_cost
    );
END
$$;

CREATE OR REPLACE FUNCTION public.receive_stock(
    p_branch_id UUID,
    p_product_id UUID,
    p_quantity INT,
    p_recorded_by UUID,
    p_notes TEXT,
    p_supplier TEXT
)
RETURNS JSONB
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_previous_stock INT;
    v_new_stock INT;
    v_movement_id UUID;
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0
       OR p_recorded_by IS DISTINCT FROM (SELECT auth.uid())
       OR public.current_profile_role() NOT IN ('owner', 'admin', 'seller')
       OR NOT public.can_access_branch(p_branch_id)
       OR NOT EXISTS (SELECT 1 FROM public.branches b WHERE b.id = p_branch_id AND b.is_active)
       OR NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = p_product_id AND p.is_active) THEN
        RAISE EXCEPTION 'Not authorized to receive stock for this branch';
    END IF;

    INSERT INTO public.branch_inventory (branch_id, product_id, current_stock)
    VALUES (p_branch_id, p_product_id, 0)
    ON CONFLICT (branch_id, product_id) DO NOTHING;

    SELECT current_stock INTO v_previous_stock
    FROM public.branch_inventory
    WHERE branch_id = p_branch_id AND product_id = p_product_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Product is not stocked at this branch';
    END IF;

    v_new_stock := v_previous_stock + p_quantity;
    UPDATE public.branch_inventory
    SET current_stock = v_new_stock, updated_at = now()
    WHERE branch_id = p_branch_id AND product_id = p_product_id;

    INSERT INTO public.stock_movements (
        branch_id, product_id, movement_type, quantity_change, previous_stock,
        new_stock, recorded_by, notes, supplier
    ) VALUES (
        p_branch_id, p_product_id, 'restock', p_quantity, v_previous_stock,
        v_new_stock, p_recorded_by, p_notes, p_supplier
    ) RETURNING id INTO v_movement_id;

    RETURN jsonb_build_object(
        'success', true, 'previous_stock', v_previous_stock,
        'new_stock', v_new_stock, 'movement_id', v_movement_id
    );
END
$$;

CREATE OR REPLACE FUNCTION public.set_staff_profile(
    p_user_id UUID,
    p_email TEXT,
    p_full_name TEXT,
    p_phone TEXT,
    p_role TEXT,
    p_is_active BOOLEAN,
    p_branch_ids UUID[]
)
RETURNS VOID
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
        RAISE EXCEPTION 'The Auth user does not exist';
    END IF;
    IF p_role NOT IN ('owner', 'admin', 'seller') THEN
        RAISE EXCEPTION 'Invalid account role';
    END IF;
    IF p_role IN ('admin', 'seller') AND COALESCE(cardinality(p_branch_ids), 0) = 0 THEN
        RAISE EXCEPTION 'Administrators and sellers require at least one branch assignment';
    END IF;
    IF EXISTS (
        SELECT 1 FROM unnest(COALESCE(p_branch_ids, ARRAY[]::UUID[])) AS branch_id
        WHERE NOT EXISTS (
            SELECT 1 FROM public.branches b WHERE b.id = branch_id AND b.is_active
        )
    ) THEN
        RAISE EXCEPTION 'Assignments must reference active branches';
    END IF;

    INSERT INTO public.profiles (id, email, full_name, phone, role, is_active)
    VALUES (p_user_id, lower(trim(p_email)), trim(p_full_name), nullif(trim(p_phone), ''), p_role, p_is_active)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = EXCLUDED.full_name,
        phone = EXCLUDED.phone,
        role = EXCLUDED.role,
        is_active = EXCLUDED.is_active;

    DELETE FROM public.branch_assignments WHERE user_id = p_user_id;
    INSERT INTO public.branch_assignments (user_id, branch_id)
    SELECT p_user_id, branch_id
    FROM unnest(COALESCE(p_branch_ids, ARRAY[]::UUID[])) AS branch_id
    ON CONFLICT (user_id, branch_id) DO NOTHING;
END
$$;

CREATE OR REPLACE FUNCTION public.assign_sellers_to_branch(
    p_branch_id UUID,
    p_seller_ids UUID[]
)
RETURNS VOID
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF public.current_profile_role() NOT IN ('owner', 'admin')
       OR NOT EXISTS (SELECT 1 FROM public.branches b WHERE b.id = p_branch_id AND b.is_active) THEN
        RAISE EXCEPTION 'Not authorized to assign sellers to this branch';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p_seller_ids, ARRAY[]::UUID[])) AS selected(user_id)
        LEFT JOIN public.profiles p ON p.id = selected.user_id
        WHERE p.id IS NULL OR p.role <> 'seller' OR NOT p.is_active
    ) THEN
        RAISE EXCEPTION 'Only active seller accounts can be assigned through branch management';
    END IF;
    DELETE FROM public.branch_assignments a
    USING public.profiles p
    WHERE a.branch_id = p_branch_id
      AND p.id = a.user_id
      AND p.role = 'seller'
      AND NOT (a.user_id = ANY(COALESCE(p_seller_ids, ARRAY[]::UUID[])));

    INSERT INTO public.branch_assignments (user_id, branch_id)
    SELECT selected.user_id, p_branch_id
    FROM unnest(COALESCE(p_seller_ids, ARRAY[]::UUID[])) AS selected(user_id)
    ON CONFLICT (user_id, branch_id) DO NOTHING;
END
$$;

-- Drop every existing policy on the application tables, including legacy
-- anonymous-demo policies. New policies below are the only access rules.
DO $$
DECLARE
    v_policy RECORD;
BEGIN
    FOR v_policy IN
        SELECT schemaname, tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = ANY (ARRAY[
              'profiles', 'branches', 'branch_assignments', 'categories',
              'products', 'branch_inventory', 'sales', 'sale_items',
              'stock_movements', 'expenses', 'audit_logs', 'archived_records'
          ])
    LOOP
        EXECUTE format('DROP POLICY %I ON %I.%I', v_policy.policyname, v_policy.schemaname, v_policy.tablename);
    END LOOP;
END
$$;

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

CREATE POLICY profiles_read_authorized
ON public.profiles FOR SELECT TO authenticated
USING (
    public.profile_is_linked_to_auth(id)
    AND (
        public.current_profile_role() = 'owner'
        OR id = (SELECT auth.uid())
        OR (public.current_profile_role() = 'admin' AND role = 'seller')
    )
);

CREATE POLICY branches_read_authorized
ON public.branches FOR SELECT TO authenticated
USING (
    public.current_profile_role() IN ('owner', 'admin')
    OR (is_active AND public.can_access_branch(id))
);

CREATE POLICY branches_insert_managers
ON public.branches FOR INSERT TO authenticated
WITH CHECK (public.current_profile_role() IN ('owner', 'admin'));

CREATE POLICY branches_update_managers
ON public.branches FOR UPDATE TO authenticated
USING (public.current_profile_role() IN ('owner', 'admin'))
WITH CHECK (public.current_profile_role() IN ('owner', 'admin'));

CREATE POLICY branch_assignments_read_authorized
ON public.branch_assignments FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR public.current_profile_role() = 'owner'
    OR (public.current_profile_role() = 'admin' AND public.profile_is_linked_to_auth(user_id)
        AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = user_id AND p.role = 'seller'))
);

CREATE POLICY branch_assignments_insert_managers
ON public.branch_assignments FOR INSERT TO authenticated
WITH CHECK (
    (public.current_profile_role() = 'owner'
        OR (public.current_profile_role() = 'admin'
            AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = user_id AND p.role = 'seller')))
    AND EXISTS (SELECT 1 FROM public.branches b WHERE b.id = branch_id AND b.is_active)
);

CREATE POLICY branch_assignments_delete_managers
ON public.branch_assignments FOR DELETE TO authenticated
USING (
    public.current_profile_role() = 'owner'
    OR (public.current_profile_role() = 'admin'
        AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = user_id AND p.role = 'seller'))
);

CREATE POLICY categories_read_authenticated
ON public.categories FOR SELECT TO authenticated
USING (public.current_profile_role() IN ('owner', 'admin', 'seller'));

CREATE POLICY categories_manage_managers
ON public.categories FOR ALL TO authenticated
USING (public.current_profile_role() IN ('owner', 'admin'))
WITH CHECK (public.current_profile_role() IN ('owner', 'admin'));

CREATE POLICY products_read_authenticated
ON public.products FOR SELECT TO authenticated
USING (
    public.current_profile_role() IN ('owner', 'admin')
    OR (public.current_profile_role() = 'seller' AND is_active)
);

CREATE POLICY products_manage_managers
ON public.products FOR ALL TO authenticated
USING (public.current_profile_role() IN ('owner', 'admin'))
WITH CHECK (public.current_profile_role() IN ('owner', 'admin'));

CREATE POLICY inventory_read_authorized
ON public.branch_inventory FOR SELECT TO authenticated
USING (public.can_access_branch(branch_id));

CREATE POLICY sales_read_authorized
ON public.sales FOR SELECT TO authenticated
USING (
    public.can_access_branch(branch_id)
    AND (
        public.current_profile_role() IN ('owner', 'admin')
        OR seller_id = (SELECT auth.uid())
    )
);

CREATE POLICY sale_items_read_authorized
ON public.sale_items FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.sales s
        WHERE s.id = sale_id
          AND public.can_access_branch(s.branch_id)
          AND (
              public.current_profile_role() IN ('owner', 'admin')
              OR s.seller_id = (SELECT auth.uid())
          )
    )
);

CREATE POLICY stock_movements_read_authorized
ON public.stock_movements FOR SELECT TO authenticated
USING (
    public.can_access_branch(branch_id)
    AND (
        public.current_profile_role() IN ('owner', 'admin')
        OR recorded_by = (SELECT auth.uid())
    )
);

CREATE POLICY expenses_read_managers
ON public.expenses FOR SELECT TO authenticated
USING (
    public.current_profile_role() = 'owner'
    OR (public.current_profile_role() = 'admin'
        AND (branch_id IS NULL OR public.can_access_branch(branch_id)))
);

CREATE POLICY expenses_insert_managers
ON public.expenses FOR INSERT TO authenticated
WITH CHECK (
    recorded_by = (SELECT auth.uid())
    AND (
        public.current_profile_role() = 'owner'
        OR (public.current_profile_role() = 'admin'
            AND (branch_id IS NULL OR public.can_access_branch(branch_id)))
    )
);

CREATE POLICY expenses_delete_managers
ON public.expenses FOR DELETE TO authenticated
USING (public.current_profile_role() = 'owner');

CREATE POLICY audit_logs_read_managers
ON public.audit_logs FOR SELECT TO authenticated
USING (
    public.current_profile_role() = 'owner'
    OR (public.current_profile_role() = 'admin'
        AND (
            performed_by = (SELECT auth.uid())
            OR (branch_id IS NOT NULL AND public.can_access_branch(branch_id))
        ))
);

CREATE POLICY audit_logs_insert_self
ON public.audit_logs FOR INSERT TO authenticated
WITH CHECK (
    performed_by = (SELECT auth.uid())
    AND (branch_id IS NULL OR public.can_access_branch(branch_id))
);

CREATE POLICY archived_records_read_owner
ON public.archived_records FOR SELECT TO authenticated
USING (public.current_profile_role() = 'owner');

REVOKE ALL ON TABLE public.profiles, public.branches, public.branch_assignments,
    public.categories, public.products, public.branch_inventory, public.sales,
    public.sale_items, public.stock_movements, public.expenses, public.audit_logs,
    public.archived_records FROM anon, authenticated;

GRANT SELECT ON TABLE public.profiles, public.branches, public.branch_assignments,
    public.categories, public.products, public.branch_inventory, public.sales,
    public.sale_items, public.stock_movements, public.expenses, public.audit_logs,
    public.archived_records TO authenticated;
GRANT INSERT, UPDATE ON public.branches TO authenticated;
GRANT INSERT, DELETE ON public.branch_assignments TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.categories, public.products TO authenticated;
GRANT INSERT ON public.expenses, public.audit_logs TO authenticated;
GRANT DELETE ON public.expenses TO authenticated;

REVOKE ALL ON FUNCTION public.profile_is_linked_to_auth(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_profile_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_branch(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_owner_or_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_is_linked_to_auth(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_profile_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_branch(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_owner_or_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.execute_sale(UUID, UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.receive_stock(UUID, UUID, INT, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.execute_sale(UUID, UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.receive_stock(UUID, UUID, INT, UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.set_staff_profile(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_staff_profile(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID[]) TO service_role;
REVOKE ALL ON FUNCTION public.assign_sellers_to_branch(UUID, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_sellers_to_branch(UUID, UUID[]) TO authenticated;

DO $$
DECLARE
    v_table TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        FOREACH v_table IN ARRAY ARRAY['branches', 'profiles', 'branch_assignments', 'sales', 'branch_inventory', 'stock_movements', 'sale_items']
        LOOP
            IF NOT EXISTS (
                SELECT 1 FROM pg_publication_tables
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
