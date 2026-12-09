import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";

test.describe("F01 — páginas públicas e acesso responsivos", () => {
  for (const width of [360, 390, 768, 1280]) {
    test(`F01-E${width} — landing sem overflow e acessibilidade em ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `Unexpected horizontal overflow at ${width}px`).toBe(false);
      const scan = await new AxeBuilder({ page }).analyze();
      expect(scan.violations.map(({ id, impact, description }) => ({ id, impact, description }))).toEqual([]);
    });
  }

  test("F01-H1 — acesso mostra formulário com rótulos acessíveis", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Entre na sua conta" })).toBeVisible();
    await expect(page.getByLabel("E-mail")).toBeVisible();
    await expect(page.getByLabel("Senha")).toBeVisible();
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations.map(({ id, impact, description }) => ({ id, impact, description }))).toEqual([]);
  });
});
