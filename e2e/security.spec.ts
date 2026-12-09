import { createClient } from "@supabase/supabase-js";
import { test, expect } from "./fixtures";
import { readSeed } from "./helpers";
import { localStatus, signedAal2FixtureToken } from "./local-supabase.mjs";

test("F02-N1 — isolamento RLS para todos os papéis e escopo de administradores de filial", async () => {
  const seed = await readSeed();
  const identities = [
    { role: "manager", ...seed.manager },
    ...seed.roleUsers,
  ];

  for (const identity of identities) {
    let client;
    if (identity.role === "owner" || identity.role === "admin") {
      const aal1Client = createClient(seed.url, seed.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: loginError } = await aal1Client.auth.signInWithPassword({ email: identity.email, password: identity.password });
      expect(loginError, `${identity.role}: fixture sign-in`).toBeNull();
      const aal1Stock = await aal1Client.from("inventory_balances").select("on_hand")
        .eq("tenant_id", seed.manager.tenantId).eq("store_id", seed.manager.storeId);
      expect(aal1Stock.error, `${identity.role}: AAL1 query`).toBeNull();
      expect(aal1Stock.data, `${identity.role}: admin data requires verified MFA/AAL2`).toEqual([]);
      await aal1Client.auth.signOut();

      // A locally signed AAL2 claim exercises the database policy branch;
      // actual Auth MFA enrollment and SMTP remain staging checks.
      const status = localStatus();
      const accessToken = signedAal2FixtureToken(status, identity.userId, identity.email);
      client = createClient(seed.url, seed.publicKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
      });
    } else {
      client = createClient(seed.url, seed.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: loginError } = await client.auth.signInWithPassword({ email: identity.email, password: identity.password });
      expect(loginError, `${identity.role}: fixture sign-in`).toBeNull();
    }

    const foreignProducts = await client.from("products").select("id").eq("tenant_id", seed.foreign.tenantId);
    expect(foreignProducts.error, `${identity.role}: foreign product query`).toBeNull();
    expect(foreignProducts.data, `${identity.role}: cannot read another tenant's products`).toEqual([]);

    const foreignStores = await client.from("stores").select("id").eq("tenant_id", seed.foreign.tenantId);
    expect(foreignStores.error, `${identity.role}: foreign store query`).toBeNull();
    expect(foreignStores.data, `${identity.role}: cannot read another tenant's stores`).toEqual([]);

    const foreignMembers = await client.from("tenant_members").select("user_id").eq("tenant_id", seed.foreign.tenantId);
    expect(foreignMembers.error, `${identity.role}: foreign membership query`).toBeNull();
    expect(foreignMembers.data, `${identity.role}: cannot enumerate another tenant's members`).toEqual([]);

    const ownBranchStock = await client.from("inventory_balances").select("on_hand")
      .eq("tenant_id", seed.manager.tenantId).eq("store_id", seed.manager.storeId);
    expect(ownBranchStock.error, `${identity.role}: own branch stock query`).toBeNull();
    expect(ownBranchStock.data?.length, `${identity.role}: stock read follows role`).toBe(identity.role === "viewer" ? 0 : 1);

    const otherBranchStock = await client.from("inventory_balances").select("on_hand")
      .eq("tenant_id", seed.manager.tenantId).eq("store_id", seed.manager.secondStoreId);
    expect(otherBranchStock.error, `${identity.role}: other branch stock query`).toBeNull();
    expect(otherBranchStock.data?.length, `${identity.role}: only tenant owner may span branches`).toBe(identity.role === "owner" ? 1 : 0);

    const forgedProduct = await client.from("products").insert({ tenant_id: seed.foreign.tenantId, name: `Forbidden ${identity.role}`, sale_price_xof: 100 }).select();
    expect(forgedProduct.error, `${identity.role}: forged cross-tenant write is denied`).not.toBeNull();

    const foreignDashboard = await client.rpc("get_dashboard_summary", { target_tenant: seed.foreign.tenantId, target_store: seed.foreign.storeId });
    expect(foreignDashboard.error, `${identity.role}: foreign dashboard is denied`).not.toBeNull();

    const directCheckout = await client.rpc("complete_sale", {
      target_tenant: seed.manager.tenantId, target_store: seed.manager.storeId, terminal_id: `e2e-security-${identity.role}`,
      operation_id: crypto.randomUUID(), cart_items: [], payment_method: "card", cash_received_xof: null, payment_confirmed: true,
    });
    expect(directCheckout.error, `${identity.role}: legacy checkout is denied`).not.toBeNull();

    const checkedForeignCheckout = await client.rpc("complete_sale_checked", {
      target_tenant: seed.foreign.tenantId, target_store: seed.foreign.storeId, terminal_id: `e2e-security-${identity.role}`,
      operation_id: crypto.randomUUID(), cart_items: [], payment_method: "card", cash_received_xof: null, payment_confirmed: true,
    });
    expect(checkedForeignCheckout.error, `${identity.role}: checked checkout cannot cross tenants`).not.toBeNull();

    const ownImage = await client.storage.from("product-images").download(seed.imagePaths.own);
    expect(ownImage.error, `${identity.role}: tenant member may read its own image`).toBeNull();
    const foreignImage = await client.storage.from("product-images").download(seed.imagePaths.foreign);
    expect(foreignImage.error, `${identity.role}: cannot read another tenant's image`).not.toBeNull();

    if (identity.role === "admin") {
      const otherBranchMember = await client.from("tenant_members").select("user_id")
        .eq("tenant_id", seed.manager.tenantId).eq("user_id", seed.branchPeer.userId);
      expect(otherBranchMember.error).toBeNull();
      expect(otherBranchMember.data, "Branch admin cannot enumerate members in another store").toEqual([]);

      const crossBranchStatus = await client.rpc("set_tenant_member_status", {
        target_tenant: seed.manager.tenantId, target_user: seed.branchPeer.userId, new_status: "suspended", change_reason: "Cross-branch denial test",
      });
      expect(crossBranchStatus.error, "Branch admin cannot suspend a member in another store").not.toBeNull();

      const crossBranchAccess = await client.rpc("set_tenant_member_access", {
        target_tenant: seed.manager.tenantId, target_store: seed.manager.secondStoreId, target_user: seed.branchPeer.userId,
        new_role: "viewer", change_reason: "Cross-branch denial test",
      });
      expect(crossBranchAccess.error, "Branch admin cannot change access in another store").not.toBeNull();
    }

    await client.auth.signOut();
  }
});
