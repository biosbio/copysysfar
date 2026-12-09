import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const cliPath = fileURLToPath(new URL("../node_modules/supabase/dist/supabase.js", import.meta.url));
const projectPath = fileURLToPath(new URL("..", import.meta.url));

export function localStatus() {
  let output;
  try {
    output = execFileSync(process.execPath, [cliPath, "status", "--output", "env"], {
      cwd: projectPath,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    throw new Error("Supabase local is unavailable. Start it with npm run db:start; local keys are intentionally omitted from this error.");
  }
  const values = {};
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    const [, key, raw] = match;
    try { values[key] = JSON.parse(raw); } catch { values[key] = raw.replace(/^['"]|['"]$/g, ""); }
  }
  const url = values.API_URL ?? values.SUPABASE_URL;
  const publicKey = values.PUBLISHABLE_KEY ?? values.ANON_KEY ?? values.SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = values.SERVICE_ROLE_KEY ?? values.SECRET_KEY;
  const jwtSecret = values.JWT_SECRET;
  if (!url || !publicKey || !serviceKey || !jwtSecret) throw new Error("Supabase status did not expose the local configuration required for isolated E2E fixtures.");
  return { url, publicKey, serviceKey, jwtSecret };
}

export function signedAal2FixtureToken(status, userId, email) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    iss: "supabase-demo", aud: "authenticated", role: "authenticated", sub: userId,
    email, aal: "aal2", session_id: randomUUID(), iat: now, exp: now + 600,
    app_metadata: { provider: "email", providers: ["email"] },
  });
  const unsigned = `${header}.${payload}`;
  const signature = createHmac("sha256", status.jwtSecret).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

export function adminClient(status = localStatus()) {
  return createClient(status.url, status.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function removeSeed(status, seed) {
  const admin = adminClient(status);
  if (seed?.storagePaths?.length) await admin.storage.from("product-images").remove(seed.storagePaths);
  if (seed?.tenantIds?.length) {
    // Sales keep restrictive historical references to products and users, so
    // remove their children before tenant cascades and Auth account deletion.
    for (const table of ["sale_items", "sale_payments", "purchase_order_items", "sales", "purchase_orders", "cash_sessions"]) {
      const { error } = await admin.from(table).delete().in("tenant_id", seed.tenantIds);
      if (error) throw new Error(`Could not clean isolated E2E ${table}: ${error.message}`);
    }
    const { error } = await admin.from("tenants").delete().in("id", seed.tenantIds);
    if (error) throw new Error(`Could not remove isolated E2E tenants: ${error.message}`);
  }
  for (const userId of seed?.userIds ?? []) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error && !error.message.toLowerCase().includes("not found")) throw new Error(`Could not remove isolated E2E user: ${error.message}`);
  }
}
