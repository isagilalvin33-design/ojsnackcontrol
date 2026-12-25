-- Allow authenticated owners and administrators to manage profiles for
-- existing Supabase Auth users without granting direct profile-table writes.
CREATE OR REPLACE FUNCTION public.manage_staff_profile(
    p_action TEXT,
    p_user_id UUID,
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
DECLARE
    v_actor_id UUID := (SELECT auth.uid());
    v_actor_role TEXT := public.current_profile_role();
    v_email TEXT;
    v_target_role TEXT;
    v_branch_ids UUID[] := COALESCE(p_branch_ids, ARRAY[]::UUID[]);
BEGIN
    IF v_actor_id IS NULL OR v_actor_role IS NULL OR v_actor_role NOT IN ('owner', 'admin') THEN
        RAISE EXCEPTION 'Only active owners and administrators can manage staff';
    END IF;
    IF p_action IS NULL OR p_action NOT IN ('create', 'update') THEN
        RAISE EXCEPTION 'Invalid staff operation';
    END IF;
    IF p_user_id IS NULL OR p_user_id = v_actor_id THEN
        RAISE EXCEPTION 'You cannot create or change your own account access';
    END IF;
    IF p_full_name IS NULL OR length(trim(p_full_name)) < 2 THEN
        RAISE EXCEPTION 'Enter a valid staff member name';
    END IF;
    IF p_role IS NULL OR p_role NOT IN ('owner', 'admin', 'seller') THEN
        RAISE EXCEPTION 'Invalid staff role';
    END IF;
    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Account status is required';
    END IF;

    IF v_actor_role = 'admin' AND p_role <> 'seller' THEN
        RAISE EXCEPTION 'Administrators can only manage seller accounts';
    END IF;
    IF v_actor_role = 'admin' AND p_action = 'create' AND p_role <> 'seller' THEN
        RAISE EXCEPTION 'Administrators can only create seller accounts';
    END IF;

    SELECT lower(u.email) INTO v_email
    FROM auth.users u
    WHERE u.id = p_user_id;
    IF v_email IS NULL THEN
        RAISE EXCEPTION 'The Supabase Auth account does not exist';
    END IF;

    SELECT p.role INTO v_target_role
    FROM public.profiles p
    WHERE p.id = p_user_id;

    IF p_action = 'create' AND v_target_role IS NOT NULL THEN
        RAISE EXCEPTION 'A staff profile already exists for this Auth account';
    END IF;
    IF p_action = 'update' AND v_target_role IS NULL THEN
        RAISE EXCEPTION 'Staff profile not found';
    END IF;
    IF v_target_role = 'owner' THEN
        RAISE EXCEPTION 'Owner accounts cannot be changed through staff management';
    END IF;
    IF v_actor_role = 'admin' AND v_target_role IS DISTINCT FROM 'seller' THEN
        RAISE EXCEPTION 'Administrators can only manage seller accounts';
    END IF;
    IF v_target_role = 'admin' AND p_role <> 'admin' AND v_actor_role <> 'owner' THEN
        RAISE EXCEPTION 'Only an owner can change an administrator role';
    END IF;

    IF p_role = 'owner' AND cardinality(v_branch_ids) > 0 THEN
        RAISE EXCEPTION 'Owner accounts do not use branch assignments';
    END IF;
    IF p_role <> 'owner' AND cardinality(v_branch_ids) = 0 THEN
        RAISE EXCEPTION 'Assign at least one branch to this account';
    END IF;
    IF cardinality(v_branch_ids) <> (
        SELECT count(DISTINCT selected.branch_id)
        FROM unnest(v_branch_ids) AS selected(branch_id)
    ) THEN
        RAISE EXCEPTION 'Duplicate branch assignments are not allowed';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM unnest(v_branch_ids) AS selected(branch_id)
        WHERE NOT EXISTS (
            SELECT 1 FROM public.branches b
            WHERE b.id = selected.branch_id AND b.is_active
        )
    ) THEN
        RAISE EXCEPTION 'Assignments must reference active branches';
    END IF;

    IF p_action = 'create' THEN
        INSERT INTO public.profiles (id, email, full_name, phone, role, is_active)
        VALUES (
            p_user_id, v_email, trim(p_full_name), nullif(trim(COALESCE(p_phone, '')), ''),
            p_role, p_is_active
        );
    ELSE
        UPDATE public.profiles
        SET email = v_email,
            full_name = trim(p_full_name),
            phone = nullif(trim(COALESCE(p_phone, '')), ''),
            role = p_role,
            is_active = p_is_active
        WHERE id = p_user_id;
    END IF;

    DELETE FROM public.branch_assignments WHERE user_id = p_user_id;
    INSERT INTO public.branch_assignments (user_id, branch_id)
    SELECT p_user_id, selected.branch_id
    FROM unnest(v_branch_ids) AS selected(branch_id);

    INSERT INTO public.audit_logs (action, category, details, performed_by, performer_name)
    SELECT
        'STAFF_' || upper(p_action),
        'admin',
        initcap(p_action) || 'd staff profile for ' || v_email,
        v_actor_id,
        p.full_name
    FROM public.profiles p
    WHERE p.id = v_actor_id;
END
$$;

REVOKE ALL ON FUNCTION public.manage_staff_profile(TEXT, UUID, TEXT, TEXT, TEXT, BOOLEAN, UUID[])
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_staff_profile(TEXT, UUID, TEXT, TEXT, TEXT, BOOLEAN, UUID[])
    TO authenticated;
