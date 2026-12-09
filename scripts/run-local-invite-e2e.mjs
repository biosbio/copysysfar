import { spawn, execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { localStatus } from "../e2e/local-supabase.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const config = await readFile(new URL("../supabase/config.toml", import.meta.url), "utf8");
const projectId = config.match(/^project_id\s*=\s*"([a-z0-9-]+)"/m)?.[1];
if (!projectId) throw new Error("Could not read the local Supabase project_id from supabase/config.toml.");

const status = localStatus();
const networkName = `supabase_network_${projectId}`;
const mailpitName = `supabase_inbucket_${projectId}`;
const edgeRuntimeName = `supabase_edge_runtime_${projectId}`;
const envPath = fileURLToPath(new URL("../e2e/.state/invite.env", import.meta.url));
const cliPath = fileURLToPath(new URL("../node_modules/supabase/dist/supabase.js", import.meta.url));
const appUrl = "http://127.0.0.1:4173";
let mailpitStartedHere = false;
let edgeRuntimeStartedHere = false;
let functionServer;

function docker(args) {
  return execFileSync("docker", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true }).trim();
}

async function functionIsReady() {
  try {
    const response = await fetch(`${status.url}/functions/v1/invite-member`, { method: "OPTIONS", headers: { Origin: appUrl }, signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch { return false; }
}

async function mailpitIsReady() {
  try { return (await fetch("http://127.0.0.1:54324/api/v1/messages", { signal: AbortSignal.timeout(1500) })).ok; }
  catch { return false; }
}

try {
  await mkdir(new URL("../e2e/.state/", import.meta.url), { recursive: true });
  await writeFile(envPath, `APP_URL=${appUrl}\nAPP_ALLOWED_ORIGINS=${appUrl},http://localhost:5173\n`, { mode: 0o600 });

  let mailpitRunning = false;
  try { mailpitRunning = docker(["inspect", "--format", "{{.State.Running}}", mailpitName]) === "true"; }
  catch {
    docker(["run", "--detach", "--name", mailpitName, "--network", networkName, "--network-alias", mailpitName,
      "--publish", "54324:8025", "--publish", "54325:1025", "public.ecr.aws/supabase/mailpit:v1.31.3"]);
    mailpitStartedHere = true;
    mailpitRunning = true;
  }
  if (!mailpitRunning) {
    docker(["start", mailpitName]);
    mailpitStartedHere = true;
  }
  if (!(await mailpitIsReady())) throw new Error("Mailpit did not become ready on port 54324.");

  if (!(await functionIsReady())) {
    try { edgeRuntimeStartedHere = docker(["inspect", "--format", "{{.State.Running}}", edgeRuntimeName]) !== "true"; }
    catch { edgeRuntimeStartedHere = true; }
    functionServer = spawn(process.execPath, [cliPath, "functions", "serve", "invite-member", "--env-file", envPath], {
      cwd: root, stdio: "ignore", windowsHide: true,
    });
    let ready = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      if (functionServer.exitCode !== null) throw new Error("Supabase Edge Function server exited before becoming ready.");
      if (await functionIsReady()) { ready = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!ready) throw new Error("Local invite-member Edge Function did not become ready within 60 seconds.");
  }

  await import("./test-local-invite.mjs");
} finally {
  if (functionServer && functionServer.exitCode === null) functionServer.kill();
  if (edgeRuntimeStartedHere) {
    try { docker(["stop", edgeRuntimeName]); } catch { /* runtime may already have stopped */ }
    try { docker(["rm", edgeRuntimeName]); } catch { /* best-effort cleanup for this isolated test service */ }
  }
  if (mailpitStartedHere) {
    try { docker(["stop", mailpitName]); } catch { /* container may already have stopped */ }
    try { docker(["rm", mailpitName]); } catch { /* best-effort cleanup for this isolated test service */ }
  }
  await rm(envPath, { force: true });
}
