import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";

const stateFile = fileURLToPath(new URL("./.state/seed.json", import.meta.url));
export type Seed = {
  url: string; publicKey: string;
  manager: { email: string; password: string; userId: string; tenantId: string; storeId: string; secondStoreId: string; productId: string; productName: string };
  foreign: { email: string; password: string; userId: string; tenantId: string; storeId: string; productId: string };
  roleUsers: Array<{ role: "owner" | "admin" | "pharmacist" | "cashier" | "viewer"; email: string; password: string; userId: string }>;
  branchPeer: { email: string; password: string; userId: string };
  imagePaths: { own: string; foreign: string };
};

export async function readSeed(): Promise<Seed> { return JSON.parse(await readFile(stateFile, "utf8")) as Seed; }

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("heading", { name: /Olá/ }).waitFor({ state: "visible" });
}
