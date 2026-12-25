-- One-time bootstrap for the first owner after applying the secure migration.
-- First create and verify this person in Supabase Dashboard > Authentication > Users.
-- Replace both values below before running this script in SQL Editor.

DO $$
DECLARE
    v_email TEXT := lower(trim('owner@example.com'));
    v_full_name TEXT := trim('Julienne Owner');
    v_user auth.users%ROWTYPE;
BEGIN
    IF v_email = 'owner@example.com' OR v_full_name = 'Julienne Owner' THEN
        RAISE EXCEPTION 'Replace the owner email and full name placeholders before running this script';
    END IF;

    SELECT * INTO v_user
    FROM auth.users
    WHERE lower(email) = v_email;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Create the owner Auth user before running this script';
    END IF;
    IF v_user.email_confirmed_at IS NULL THEN
        RAISE EXCEPTION 'Verify the owner email before running this script';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.profiles
        WHERE role = 'owner' AND id <> v_user.id AND is_active
    ) THEN
        RAISE EXCEPTION 'An active owner already exists; use owner staff management instead';
    END IF;

    INSERT INTO public.profiles (id, email, full_name, role, is_active)
    VALUES (v_user.id, v_email, v_full_name, 'owner', true)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = EXCLUDED.full_name,
        role = 'owner',
        is_active = true;

    DELETE FROM public.branch_assignments WHERE user_id = v_user.id;
END
$$;
