import { createClient } from "@supabase/supabase-js";
import { test, expect } from "./fixtures";
import { readSeed, signIn } from "./helpers";

test("F05-H1 — dinheiro exige sessão aberta e o fecho reconcilia o total", async ({ page, allowExpectedClientError }) => {
  const seed = await readSeed();
  await signIn(page, seed.manager.email, seed.manager.password);
  await page.goto("/app/pdv");
  await page.getByRole("button", { name: new RegExp(seed.manager.productName) }).first().click();
  await page.getByRole("radio", { name: /Dinheiro/ }).check();
  await page.getByLabel("Valor recebido (XOF)").fill("1200");
  await page.getByRole("checkbox").check();
  allowExpectedClientError();
  const rejectedCheckout = page.waitForResponse((response) => response.url().includes("/rpc/complete_sale_checked") && response.status() === 400);
  await page.getByRole("button", { name: "Confirmar recebimento e registrar venda" }).click();
  expect((await rejectedCheckout).status()).toBe(400);
  await expect(page.getByText(/An open cash session is required/)).toBeVisible();

  await page.goto("/app/caixa");
  await page.getByLabel(/Fundo inicial em dinheiro/).fill("1000");
  await page.getByRole("button", { name: "Abrir caixa" }).click();
  await expect(page.getByRole("heading", { name: "Caixa aberto" })).toBeVisible();

  await page.goto("/app/pdv");
  await page.getByRole("button", { name: new RegExp(seed.manager.productName) }).first().click();
  await page.getByRole("radio", { name: /Dinheiro/ }).check();
  await page.getByLabel("Valor recebido (XOF)").fill("1200");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Confirmar recebimento e registrar venda" }).click();
  await expect(page.getByText("Venda registrada")).toBeVisible();

  await page.goto("/app/caixa");
  await page.getByLabel(/Dinheiro contado no fecho/).fill("2200");
  await page.getByRole("button", { name: "Fechar e reconciliar caixa" }).click();
  await expect(page.getByText("Caixa fechado")).toBeVisible();

  const client = createClient(seed.url, seed.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: loginError } = await client.auth.signInWithPassword({ email: seed.manager.email, password: seed.manager.password });
  expect(loginError).toBeNull();
  const closed = await client.from("cash_sessions").select("opening_balance_xof,counted_total_xof,closed_at")
    .eq("tenant_id", seed.manager.tenantId).eq("store_id", seed.manager.storeId).not("closed_at", "is", null).single();
  expect(closed.error).toBeNull();
  expect(Number(closed.data?.opening_balance_xof)).toBe(1000);
  expect(Number(closed.data?.counted_total_xof)).toBe(2200);
  expect(closed.data?.closed_at).toBeTruthy();
  await client.auth.signOut();
});
