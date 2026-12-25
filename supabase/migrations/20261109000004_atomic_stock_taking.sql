CREATE OR REPLACE FUNCTION public.record_stock_count(
    p_branch_id UUID,
    p_product_id UUID,
    p_expected_stock INT,
    p_counted_stock INT,
    p_recorded_by UUID,
    p_reason TEXT
)
RETURNS JSONB
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_previous_stock INT;
    v_difference INT;
    v_movement_id UUID;
BEGIN
    IF p_recorded_by IS DISTINCT FROM (SELECT auth.uid())
       OR public.current_profile_role() NOT IN ('owner', 'admin')
       OR NOT public.can_access_branch(p_branch_id) THEN
        RAISE EXCEPTION 'Not authorized to record a stock count for this branch';
    END IF;
    IF p_expected_stock IS NULL OR p_counted_stock IS NULL OR p_counted_stock < 0
       OR p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
        RAISE EXCEPTION 'A non-negative physical count and adjustment reason are required';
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
    IF v_previous_stock <> p_expected_stock THEN
        RAISE EXCEPTION 'Stock changed since this count was opened. Refresh and count again.';
    END IF;

    v_difference := p_counted_stock - v_previous_stock;

    UPDATE public.branch_inventory
    SET current_stock = p_counted_stock, updated_at = now()
    WHERE branch_id = p_branch_id AND product_id = p_product_id;

    INSERT INTO public.stock_movements (
        branch_id, product_id, movement_type, quantity_change, previous_stock,
        new_stock, recorded_by, notes
    ) VALUES (
        p_branch_id, p_product_id, 'adjustment', v_difference, v_previous_stock,
        p_counted_stock, p_recorded_by, 'Stock take: ' || trim(p_reason)
    ) RETURNING id INTO v_movement_id;

    RETURN jsonb_build_object(
        'success', true, 'previous_stock', v_previous_stock,
        'new_stock', p_counted_stock, 'difference', v_difference,
        'movement_id', v_movement_id
    );
END
$$;

REVOKE ALL ON FUNCTION public.record_stock_count(UUID, UUID, INT, INT, UUID, TEXT)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_stock_count(UUID, UUID, INT, INT, UUID, TEXT)
    TO authenticated;

NOTIFY pgrst, 'reload schema';
