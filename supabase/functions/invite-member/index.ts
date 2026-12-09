import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const headersFor = (origin: string | null) => {
  const allowed = (Deno.env.get("APP_ALLOWED_ORIGINS") ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  const headers: Record<string, string> = { "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Vary": "Origin" };
  if (origin && allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
};

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  const corsHeaders = headersFor(origin);
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (request.method !== "POST") return json(405, { error: "Method not allowed" });
  if (origin && !corsHeaders["Access-Control-Allow-Origin"]) return json(403, { error: "Origin not allowed" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const appUrl = Deno.env.get("APP_URL");
  const authorization = request.headers.get("authorization");
  if (!supabaseUrl || !anonKey || !serviceKey || !appUrl) return json(503, { error: "Invitation service is not configured" });
  const bearerMatch = authorization?.match(/^Bearer\s+(\S+)$/i);
  if (!bearerMatch) return json(401, { error: "A valid session is required" });
  const accessToken = bearerMatch[1];

  let stage = "parse-request";
  try {
    const payload = await request.json();
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    const tenantId = typeof payload.tenant_id === "string" ? payload.tenant_id : "";
    const storeId = typeof payload.store_id === "string" ? payload.store_id : "";
    const role = payload.role;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !tenantId || !storeId || !["admin", "manager", "pharmacist", "cashier", "viewer"].includes(role)) {
      return json(400, { error: "A valid email, store and assignable role are required" });
    }

    stage = "verify-actor";
    const authClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
    const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    stage = "get-actor-user";
    const { data: userResult, error: userError } = await authClient.auth.getUser(accessToken);
    stage = "get-actor-claims";
    const { data: claimsResult, error: claimsError } = await authClient.auth.getClaims(accessToken);
    const actor = userResult.user;
    if (userError || claimsError || !actor) return json(401, { error: "A valid session is required" });
    if (claimsResult.claims?.aal !== "aal2") return json(403, { error: "Verify your administrator MFA before inviting a member" });

    stage = "authorize-store";
    const { data: platformAdmin } = await authClient.rpc("is_platform_admin");
    const [{ data: tenantOwner }, { data: storeAdmin }] = await Promise.all([
      authClient.rpc("has_tenant_role", { target_tenant: tenantId, allowed: ["owner"] }),
      authClient.rpc("has_store_role", { target_tenant: tenantId, target_store: storeId, allowed: ["admin"] }),
    ]);
    if (!platformAdmin && !tenantOwner && !storeAdmin) return json(403, { error: "Administrator for this store required" });

    stage = "load-tenant";
    const [{ data: tenant }, { data: store }] = await Promise.all([
      adminClient.from("tenants").select("id,status,display_name").eq("id", tenantId).maybeSingle(),
      adminClient.from("stores").select("id,is_active").eq("id", storeId).eq("tenant_id", tenantId).maybeSingle(),
    ]);
    if (!tenant || tenant.status !== "active" || !store?.is_active) return json(404, { error: "Active pharmacy and store not found" });

    stage = "send-invitation-email";
    const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
      redirectTo: new URL("/login", appUrl).toString(),
      data: { display_name: email.split("@")[0] },
    });
    if (inviteError || !invited.user) return json(409, { error: "Could not send invitation. The email may already have an account; link existing accounts from the team screen." });

    stage = "create-invited-membership";
    const { error: membershipError } = await adminClient.from("tenant_members").insert({
      tenant_id: tenantId, user_id: invited.user.id, role, status: "invited", store_id: storeId, display_name: email.split("@")[0],
    });
    if (membershipError) {
      await adminClient.auth.admin.deleteUser(invited.user.id);
      return json(500, { error: "Invitation could not be attached to the pharmacy" });
    }
    stage = "audit-invitation";
    await adminClient.from("audit_logs").insert({
      tenant_id: tenantId, actor_id: actor.id, action: "team.member_invited", entity_type: "tenant_member", entity_id: invited.user.id,
      after_data: { role, store_id: storeId },
    });
    return json(200, { invited: true });
  } catch (error) {
    console.error(`[invite-member] request failed at ${stage}: ${error instanceof Error ? error.name : "unknown error"}`);
    return json(400, { error: "Invalid invitation request" });
  }
});
