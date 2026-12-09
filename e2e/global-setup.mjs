import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { localStatus, adminClient, removeSeed } from "./local-supabase.mjs";

const statePath = fileURLToPath(new URL("./.state/seed.json", import.meta.url));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lZsAAAAASUVORK5CYII=", "base64");

async function must(label, pendingResult) {
  const result = await pendingResult;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data;
}

export default async function globalSetup() {
  const status = localStatus();
  const admin = adminClient(status);
  const anonymous = createClient(status.url, status.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  // A previous interrupted run may have left its synthetic seed behind.
  try {
    const previous = JSON.parse(await readFile(statePath, "utf8"));
    await removeSeed(status, previous);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const suffix = randomUUID().replaceAll("-", "").slice(0, 10);
  const seed = { url: status.url, publicKey: status.publicKey, suffix, tenantIds: [], userIds: [], storagePaths: [] };

  try {
    const tenantA = await must("Create tenant A", admin.from("tenants").insert({ slug: `e2e-a-${suffix}`, legal_name: "Farmabis E2E A", display_name: "Farmabis E2E A" }).select("id").single());
    seed.tenantIds.push(tenantA.id);
    const tenantB = await must("Create tenant B", admin.from("tenants").insert({ slug: `e2e-b-${suffix}`, legal_name: "Farmabis E2E B", display_name: "Farmabis E2E B" }).select("id").single());
    seed.tenantIds.push(tenantB.id);
    await must("Create branding A", admin.from("tenant_branding").insert({ tenant_id: tenantA.id }));
    await must("Create branding B", admin.from("tenant_branding").insert({ tenant_id: tenantB.id }));

    const [storeA, storeA2, storeB] = await Promise.all([
      must("Create store A1", admin.from("stores").insert({ tenant_id: tenantA.id, code: `a1-${suffix}`, name: "Loja E2E A1" }).select("id").single()),
      must("Create store A2", admin.from("stores").insert({ tenant_id: tenantA.id, code: `a2-${suffix}`, name: "Loja E2E A2" }).select("id").single()),
      must("Create store B1", admin.from("stores").insert({ tenant_id: tenantB.id, code: `b1-${suffix}`, name: "Loja E2E B1" }).select("id").single()),
    ]);

    const managerEmail = `manager-${suffix}@example.test`;
    const foreignEmail = `foreign-${suffix}@example.test`;
    const password = `Local-E2E-${suffix}-P9!`;
    const manager = await must("Create tenant A test user", admin.auth.admin.createUser({ email: managerEmail, password, email_confirm: true, user_metadata: { display_name: "E2E Manager" } }));
    seed.userIds.push(manager.user.id);
    const foreign = await must("Create tenant B test user", admin.auth.admin.createUser({ email: foreignEmail, password, email_confirm: true, user_metadata: { display_name: "E2E Foreign" } }));
    seed.userIds.push(foreign.user.id);
    await must("Create tenant A membership", admin.from("tenant_members").insert({ tenant_id: tenantA.id, user_id: manager.user.id, role: "manager", status: "active", store_id: storeA.id, display_name: "E2E Manager" }));
    await must("Create tenant B membership", admin.from("tenant_members").insert({ tenant_id: tenantB.id, user_id: foreign.user.id, role: "manager", status: "active", store_id: storeB.id, display_name: "E2E Foreign" }));

    seed.roleUsers = [];
    for (const role of ["owner", "admin", "pharmacist", "cashier", "viewer"]) {
      const email = `${role}-${suffix}@example.test`;
      const created = await must(`Create tenant A ${role} user`, admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: `E2E ${role}` } }));
      seed.userIds.push(created.user.id);
      await must(`Create tenant A ${role} membership`, admin.from("tenant_members").insert({
        tenant_id: tenantA.id, user_id: created.user.id, role, status: "active",
        store_id: role === "owner" ? null : storeA.id, display_name: `E2E ${role}`,
      }));
      seed.roleUsers.push({ role, email, password, userId: created.user.id });
    }
    const branchPeerEmail = `branch-peer-${suffix}@example.test`;
    const branchPeer = await must("Create second branch cashier", admin.auth.admin.createUser({ email: branchPeerEmail, password, email_confirm: true, user_metadata: { display_name: "E2E Branch Peer" } }));
    seed.userIds.push(branchPeer.user.id);
    await must("Create second branch cashier membership", admin.from("tenant_members").insert({
      tenant_id: tenantA.id, user_id: branchPeer.user.id, role: "cashier", status: "active", store_id: storeA2.id, display_name: "E2E Branch Peer",
    }));
    seed.branchPeer = { email: branchPeerEmail, password, userId: branchPeer.user.id };

    const productA = await must("Create tenant A product", admin.from("products").insert({ tenant_id: tenantA.id, sku: `E2E-A-${suffix}`, barcode: `E2EA${suffix}`, name: "Produto de teste E2E", sale_price_xof: 1200 }).select("id").single());
    const productB = await must("Create tenant B product", admin.from("products").insert({ tenant_id: tenantB.id, sku: `E2E-B-${suffix}`, barcode: `E2EB${suffix}`, name: "Produto privado E2E", sale_price_xof: 900 }).select("id").single());
    await must("Create stock A1", admin.from("inventory_balances").insert({ tenant_id: tenantA.id, store_id: storeA.id, product_id: productA.id, on_hand: 8 }));
    await must("Create stock A2", admin.from("inventory_balances").insert({ tenant_id: tenantA.id, store_id: storeA2.id, product_id: productA.id, on_hand: 11 }));
    await must("Create stock B1", admin.from("inventory_balances").insert({ tenant_id: tenantB.id, store_id: storeB.id, product_id: productB.id, on_hand: 6 }));

    const pathA = `${tenantA.id}/e2e-${suffix}.png`;
    const pathB = `${tenantB.id}/e2e-${suffix}.png`;
    await must("Upload tenant A image fixture", admin.storage.from("product-images").upload(pathA, png, { contentType: "image/png" }));
    seed.storagePaths.push(pathA);
    await must("Upload tenant B image fixture", admin.storage.from("product-images").upload(pathB, png, { contentType: "image/png" }));
    seed.storagePaths.push(pathB);
    seed.manager = { email: managerEmail, password, userId: manager.user.id, tenantId: tenantA.id, storeId: storeA.id, secondStoreId: storeA2.id, productId: productA.id, productName: "Produto de teste E2E" };
    seed.foreign = { email: foreignEmail, password, userId: foreign.user.id, tenantId: tenantB.id, storeId: storeB.id, productId: productB.id };
    seed.imagePaths = { own: pathA, foreign: pathB };

    await mkdir(new URL("./.state/", import.meta.url), { recursive: true });
    await writeFile(statePath, JSON.stringify(seed), { mode: 0o600 });
    // Validate both fixture passwords without exposing their tokens or local keys.
    for (const identity of [seed.manager, seed.foreign, ...seed.roleUsers, seed.branchPeer]) {
      const client = createClient(status.url, status.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await client.auth.signInWithPassword({ email: identity.email, password: identity.password });
      if (error) throw new Error(`Fixture sign-in failed for ${identity.email}: ${error.message}`);
      await client.auth.signOut();
    }
    console.log("Created isolated, synthetic local E2E tenants and users.");
  } catch (error) {
    await removeSeed(status, seed).catch(() => undefined);
    throw error;
  }
}
