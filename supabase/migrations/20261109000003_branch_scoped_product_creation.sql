-- New products get inventory only in the branches explicitly selected by a
-- manager or in the seller's authorized branch list.
DROP TRIGGER IF EXISTS products_initialize_inventory ON public.products;
DROP FUNCTION IF EXISTS public.initialize_product_inventory();

CREATE OR REPLACE FUNCTION public.create_product_for_branches(
    p_name TEXT,
    p_category_id UUID,
    p_sku TEXT,
    p_barcode TEXT,
    p_buying_price NUMERIC,
    p_selling_price NUMERIC,
    p_min_stock_level INT,
    p_unit TEXT,
    p_image_url TEXT,
    p_is_active BOOLEAN,
    p_branch_ids UUID[],
    p_initial_stock INT DEFAULT 0,
    p_supplier TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID := (SELECT auth.uid());
    v_role TEXT := public.current_profile_role();
    v_product_id UUID;
    v_branch_id UUID;
    v_branch_ids UUID[] := COALESCE(p_branch_ids, ARRAY[]::UUID[]);
BEGIN
    IF v_user_id IS NULL OR v_role IS NULL OR v_role NOT IN ('owner', 'admin', 'seller') THEN
        RAISE EXCEPTION 'An active authenticated staff account is required to add products';
    END IF;
    IF p_name IS NULL OR length(trim(p_name)) < 1
       OR p_sku IS NULL OR length(trim(p_sku)) < 1
       OR p_unit IS NULL OR length(trim(p_unit)) < 1
       OR p_category_id IS NULL
       OR p_buying_price IS NULL OR p_buying_price < 0
       OR p_selling_price IS NULL OR p_selling_price < 0
       OR p_min_stock_level IS NULL OR p_min_stock_level < 0
       OR p_is_active IS NULL THEN
        RAISE EXCEPTION 'Required product details are missing or invalid';
    END IF;
    IF p_initial_stock IS NULL OR p_initial_stock < 0 THEN
        RAISE EXCEPTION 'Initial stock cannot be negative';
    END IF;
    IF cardinality(v_branch_ids) = 0 THEN
        RAISE EXCEPTION 'Select at least one branch for this product';
    END IF;
    IF cardinality(v_branch_ids) <> (
        SELECT count(DISTINCT selected.branch_id)
        FROM unnest(v_branch_ids) AS selected(branch_id)
    ) THEN
        RAISE EXCEPTION 'Duplicate branch selections are not allowed';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = p_category_id) THEN
        RAISE EXCEPTION 'Select an existing product category';
    END IF;

    FOREACH v_branch_id IN ARRAY v_branch_ids LOOP
        IF NOT EXISTS (
            SELECT 1 FROM public.branches b
            WHERE b.id = v_branch_id AND b.is_active
        ) OR NOT public.can_access_branch(v_branch_id) THEN
            RAISE EXCEPTION 'You are not authorized to add products to every selected branch';
        END IF;
    END LOOP;

    INSERT INTO public.products (
        name, category_id, sku, barcode, buying_price, selling_price,
        min_stock_level, unit, image_url, is_active
    ) VALUES (
        trim(p_name), p_category_id, upper(trim(p_sku)), nullif(trim(COALESCE(p_barcode, '')), ''),
        p_buying_price, p_selling_price, p_min_stock_level, trim(p_unit),
        nullif(trim(COALESCE(p_image_url, '')), ''), p_is_active
    ) RETURNING id INTO v_product_id;

    INSERT INTO public.branch_inventory (branch_id, product_id, current_stock)
    SELECT selected.branch_id, v_product_id, p_initial_stock
    FROM unnest(v_branch_ids) AS selected(branch_id);

    IF p_initial_stock > 0 THEN
        INSERT INTO public.stock_movements (
            branch_id, product_id, movement_type, quantity_change,
            previous_stock, new_stock, recorded_by, notes, supplier
        )
        SELECT selected.branch_id, v_product_id, 'restock', p_initial_stock,
               0, p_initial_stock, v_user_id,
               COALESCE(nullif(trim(p_notes), ''), 'Initial stock when product was added'),
               nullif(trim(COALESCE(p_supplier, '')), '')
        FROM unnest(v_branch_ids) AS selected(branch_id);

        INSERT INTO public.audit_logs (
            action, category, details, performed_by, performer_name, branch_id
        )
        SELECT 'PRODUCT_CREATED_AND_STOCKED', 'inventory',
               'Added product "' || trim(p_name) || '" with initial stock ' || p_initial_stock,
               v_user_id, p.full_name, selected.branch_id
        FROM unnest(v_branch_ids) AS selected(branch_id)
        JOIN public.profiles p ON p.id = v_user_id;
    END IF;

    RETURN v_product_id;
END
$$;

REVOKE ALL ON FUNCTION public.create_product_for_branches(
    TEXT, UUID, TEXT, TEXT, NUMERIC, NUMERIC, INT, TEXT, TEXT, BOOLEAN, UUID[], INT, TEXT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_product_for_branches(
    TEXT, UUID, TEXT, TEXT, NUMERIC, NUMERIC, INT, TEXT, TEXT, BOOLEAN, UUID[], INT, TEXT, TEXT
) TO authenticated;

NOTIFY pgrst, 'reload schema';
