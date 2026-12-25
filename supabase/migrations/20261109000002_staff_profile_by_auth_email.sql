-- Let an owner or administrator attach staff details to an existing Auth user
-- without exposing auth.users or requiring the manage-users Edge Function.
CREATE OR REPLACE FUNCTION public.create_staff_profile_by_email(
    p_email TEXT,
    p_full_name TEXT,
    p_phone TEXT,
    p_role TEXT,
    p_is_active BOOLEAN,
    p_branch_ids UUID[]
)
RETURNS UUID
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
BEGIN
    IF p_email IS NULL OR length(trim(p_email)) = 0 THEN
        RAISE EXCEPTION 'Enter the email of an existing Supabase Auth account';
    END IF;

    SELECT u.id INTO v_user_id
    FROM auth.users u
    WHERE lower(u.email) = lower(trim(p_email))
    LIMIT 1;

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Create this login in Supabase Authentication → Users first';
    END IF;

    PERFORM public.manage_staff_profile(
        'create',
        v_user_id,
        p_full_name,
        p_phone,
        p_role,
        p_is_active,
        p_branch_ids
    );

    RETURN v_user_id;
END
$$;

REVOKE ALL ON FUNCTION public.create_staff_profile_by_email(TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID[])
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_staff_profile_by_email(TEXT, TEXT, TEXT, TEXT, BOOLEAN, UUID[])
    TO authenticated;

NOTIFY pgrst, 'reload schema';
