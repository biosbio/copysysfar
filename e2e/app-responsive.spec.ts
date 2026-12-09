import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";
import { readSeed, signIn } from "./helpers";

const routes = [
  ["/app", /Olá/], ["/app/loja", /Lojas|Minha loja/], ["/app/produtos", "Produtos"],
  ["/app/pdv", "Caixa"], ["/app/vendas", "Vendas"], ["/app/relatorios", "Relatórios"],
  ["/app/compras", "Compras e fornecedores"], ["/app/caixa", "Abertura e fecho de caixa"], ["/app/perfil", "Meu perfil"],
] as const;

test("F03-E1 — telas autenticadas sem overflow e com rótulos acessíveis em tablet e telemóvel", async ({ page }) => {
  const seed = await readSeed();
  await signIn(page, seed.manager.email, seed.manager.password);
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [route, heading] of routes) {
      await page.goto(route);
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `${route} overflows at ${width}px`).toBe(false);
      const scan = await new AxeBuilder({ page }).analyze();
      expect(scan.violations.map(({ id, impact, description }) => ({ id, impact, description })), `${route} at ${width}px`).toEqual([]);
    }
  }
});
