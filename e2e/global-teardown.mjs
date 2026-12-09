import { readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { localStatus, removeSeed } from "./local-supabase.mjs";

const statePath = fileURLToPath(new URL("./.state/seed.json", import.meta.url));

export default async function globalTeardown() {
  let seed;
  try { seed = JSON.parse(await readFile(statePath, "utf8")); }
  catch { return; }
  await removeSeed(localStatus(), seed);
  await rm(statePath, { force: true });
  console.log("Removed isolated synthetic E2E tenants, users and image fixtures.");
}
