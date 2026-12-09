import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { test, expect } from "./fixtures";
import { readSeed, signIn } from "./helpers";

test("F04-E1 — checkout confirmado fica guardado offline e sincroniza uma única vez", async ({ page, context }) => {
  const seed = await readSeed();
  const client = createClient(seed.url, seed.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: loginError } = await client.auth.signInWithPassword({ email: seed.manager.email, password: seed.manager.password });
  expect(loginError).toBeNull();
  const before = await client.from("sales").select("id").eq("tenant_id", seed.manager.tenantId).eq("seller_id", seed.manager.userId);
  expect(before.error).toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, seed.manager.email, seed.manager.password);
  await page.goto("/app/pdv");
  await expect(page.getByRole("heading", { name: "Caixa" })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect(page.getByRole("button", { name: new RegExp(seed.manager.productName) }).first()).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Sem ligação · modo offline")).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(seed.manager.productName) }).first()).toBeVisible();
  const scan = await new AxeBuilder({ page }).analyze();
  expect(scan.violations.map(({ id, impact, description }) => ({ id, impact, description }))).toEqual([]);

  await page.getByRole("button", { name: new RegExp(seed.manager.productName) }).first().click();
  await page.getByRole("radio", { name: /Cartão/ }).check();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Confirmar recebimento e registrar venda" }).click();
  await expect(page.getByText("Venda guardada neste terminal")).toBeVisible();
  await expect(page.getByText(/Aguardando envio/)).toBeVisible();

  // A second offline reload proves the app shell, auth profile, catalog and queue survive navigation.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Caixa" })).toBeVisible();
  await expect(page.getByText(/Aguardando envio/)).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText("Nenhuma venda pendente neste terminal.")).toBeVisible({ timeout: 20_000 });
  const sales = await client.from("sales").select("id,local_operation_id").eq("tenant_id", seed.manager.tenantId).eq("seller_id", seed.manager.userId);
  expect(sales.error).toBeNull();
  expect(sales.data).toHaveLength((before.data?.length ?? 0) + 1);
  await client.auth.signOut();
});
