import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type UserRole = "owner" | "admin" | "seller";

interface ManageUsersRequest {
  action: "create" | "update";
  id?: string;
  email?: string;
  full_name: string;
  phone?: string;
  role: UserRole;
  is_active: boolean;
  branch_ids: string[];
  password?: string;
}

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return respond(405, { error: "Method not allowed" });
  }

  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return respond(401, { error: "A signed-in session is required" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Supabase Edge Function secrets are not configured");
    return respond(500, { error: "User management is not configured on the server" });
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await serviceClient.auth.getUser(token);
  if (authError || !authData.user) {
    return respond(401, { error: "Your session is invalid or has expired" });
  }

  const { data: actor, error: actorError } = await serviceClient
    .from("profiles")
    .select("id, role, is_active, full_name")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (actorError) {
    console.error("Could not verify the staff manager role:", actorError.message);
    return respond(500, { error: "Could not verify your account permissions" });
  }
  if (!actor || !actor.is_active || !authData.user.email_confirmed_at) {
    return respond(403, { error: "An active, verified staff account is required" });
  }
  if (actor.role !== "owner" && actor.role !== "admin") {
    return respond(403, { error: "Only owners and administrators can manage staff" });
  }

  let payload: ManageUsersRequest;
  try {
    payload = await request.json();
  } catch {
    return respond(400, { error: "Request body must be valid JSON" });
  }

  if (
    !payload || !["create", "update"].includes(payload.action) ||
    !["owner", "admin", "seller"].includes(payload.role) ||
    typeof payload.full_name !== "string" || payload.full_name.trim().length < 2 ||
    typeof payload.is_active !== "boolean" ||
    !Array.isArray(payload.branch_ids) ||
    payload.branch_ids.some((id) => typeof id !== "string" || !isUuid(id))
  ) {
    return respond(400, { error: "Invalid staff details or branch assignments" });
  }

  const branchIds = [...new Set(payload.branch_ids)];
  if (payload.role === "owner" && branchIds.length > 0) {
    return respond(400, { error: "Owner accounts do not use branch assignments" });
  }
  if (payload.role !== "owner" && branchIds.length === 0) {
    return respond(400, { error: "Select at least one branch for this account" });
  }
  if (payload.role === "owner" && actor.role !== "owner") {
    return respond(403, { error: "Only an owner can create another owner account" });
  }
  if (payload.role === "admin" && actor.role !== "owner") {
    return respond(403, { error: "Only an owner can create or promote an administrator" });
  }

  if (branchIds.length > 0) {
    const { data: branches, error: branchesError } = await serviceClient
      .from("branches")
      .select("id")
      .in("id", branchIds)
      .eq("is_active", true);
    if (branchesError) {
      console.error("Could not verify staff branch assignments:", branchesError.message);
      return respond(500, { error: "Could not verify the selected branches" });
    }
    if ((branches?.length ?? 0) !== branchIds.length) {
      return respond(400, { error: "Assignments must use existing active branches" });
    }
  }

  let userId: string;
  let email: string;

  if (payload.action === "create") {
    email = payload.email?.trim().toLowerCase() ?? "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return respond(400, { error: "Enter a valid email address" });
    }
    if (typeof payload.password !== "string" || payload.password.length < 12) {
      return respond(400, { error: "Use a password with at least 12 characters" });
    }

    const { data: invitation, error: inviteError } = await serviceClient.auth.admin
      .inviteUserByEmail(email, {
        data: { full_name: payload.full_name.trim(), phone: payload.phone?.trim() ?? "" },
      });
    if (inviteError || !invitation.user) {
      return respond(400, { error: inviteError?.message ?? "Could not invite this account" });
    }

    userId = invitation.user.id;
    const { error: passwordError } = await serviceClient.auth.admin.updateUserById(userId, {
      password: payload.password,
    });
    if (passwordError) {
      const { error: cleanupError } = await serviceClient.auth.admin.deleteUser(userId);
      if (cleanupError) {
        console.error("Failed to remove a partially created Auth account:", cleanupError.message);
      }
      return respond(500, { error: "The invited account was created, but its password could not be set" });
    }
  } else {
    if (!payload.id || !isUuid(payload.id)) {
      return respond(400, { error: "A valid user ID is required" });
    }
    userId = payload.id;

    const { data: target, error: targetError } = await serviceClient
      .from("profiles")
      .select("id, email, role, is_active, full_name")
      .eq("id", userId)
      .maybeSingle();
    if (targetError) {
      console.error("Could not load the target staff account:", targetError.message);
      return respond(500, { error: "Could not load this staff account" });
    }
    if (!target) {
      return respond(404, { error: "Staff account not found" });
    }
    if (target.role === "owner") {
      return respond(403, { error: "Owner accounts cannot be changed through staff management" });
    }
    if (actor.role === "admin" && target.role !== "seller") {
      return respond(403, { error: "Administrators can only manage seller accounts" });
    }
    if (actor.role === "admin" && payload.role !== "seller") {
      return respond(403, { error: "Administrators can only manage seller accounts" });
    }
    if (userId === actor.id) {
      return respond(403, { error: "You cannot change your own account access" });
    }
    if (target.role === "admin" && payload.role === "seller" && actor.role !== "owner") {
      return respond(403, { error: "Only an owner can change an administrator's role" });
    }
    email = target.email;
  }

  const { error: profileError } = await serviceClient.rpc("set_staff_profile", {
    p_user_id: userId,
    p_email: email,
    p_full_name: payload.full_name.trim(),
    p_phone: payload.phone?.trim() ?? "",
    p_role: payload.role,
    p_is_active: payload.is_active,
    p_branch_ids: branchIds,
  });

  if (profileError) {
    if (payload.action === "create") {
      const { error: cleanupError } = await serviceClient.auth.admin.deleteUser(userId);
      if (cleanupError) {
        console.error("Failed to remove a partially provisioned Auth account:", cleanupError.message);
      }
    }
    console.error("Could not save the staff profile:", profileError.message);
    return respond(400, { error: profileError.message });
  }

  const actionLabel = payload.action === "create" ? "Created" : "Updated";
  const { error: auditError } = await serviceClient.from("audit_logs").insert({
    action: `STAFF_${payload.action.toUpperCase()}`,
    category: "admin",
    details: `${actionLabel} ${payload.role} account ${email}`,
    performed_by: actor.id,
    performer_name: actor.full_name,
  });
  if (auditError) {
    console.error("Staff account was saved but the audit log could not be recorded:", auditError.message);
  }

  return respond(200, {
    id: userId,
    email,
    message: payload.action === "create"
      ? "Account created. The user must confirm the invitation email before signing in."
      : "Staff account updated successfully",
  });
});
