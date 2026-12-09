import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { adminClient, localStatus, removeSeed } from "../e2e/local-supabase.mjs";

const status = localStatus();
const admin = adminClient(status);
const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const seed = { tenantIds: [], userIds: [], storagePaths: [] };
const ownerEmail = `owner-${suffix}@example.test`;
const inviteEmail = `invite-${suffix}@example.test`;
const password = `Local-Invite-${suffix}-P9!`;

async function requireResult(label, result) {
  result = await result;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  if (result.data == null) throw new Error(`${label}: no data returned.`);
  return result.data;
}

async function requireSuccess(label, result) {
  result = await result;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
}

function currentTotp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const character of secret.toUpperCase().replace(/=+$/, "")) bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const number = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return number.toString().padStart(6, "0");
}

try {
  const mailpitHealth = await fetch("http://127.0.0.1:54324/api/v1/messages");
  if (!mailpitHealth.ok) throw new Error("Local Mailpit is not available on http://127.0.0.1:54324.");
  const functionHealth = await fetch(`${status.url}/functions/v1/invite-member`, { method: "OPTIONS", headers: { Origin: "http://127.0.0.1:4173" } });
  if (!functionHealth.ok) throw new Error("Local invite-member Edge Function is not responding.");

  const tenant = await requireResult("Create invite test tenant", admin.from("tenants").insert({
    slug: `invite-e2e-${suffix}`, legal_name: "Farmabis invite E2E", display_name: "Farmabis invite E2E",
  }).select("id").single());
  seed.tenantIds.push(tenant.id);
  const store = await requireResult("Create invite test store", admin.from("stores").insert({
    tenant_id: tenant.id, code: `invite-${suffix}`, name: "Invite E2E Store",
  }).select("id").single());
  const owner = await requireResult("Create invite test owner", admin.auth.admin.createUser({
    email: ownerEmail, password, email_confirm: true, user_metadata: { display_name: "Invite E2E Owner" },
  }));
  seed.userIds.push(owner.user.id);
  await requireSuccess("Create invite test membership", admin.from("tenant_members").insert({
    tenant_id: tenant.id, user_id: owner.user.id, role: "owner", status: "active", store_id: null, display_name: "Invite E2E Owner",
  }));

  const ownerClient = createClient(status.url, status.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: signInError } = await ownerClient.auth.signInWithPassword({ email: ownerEmail, password });
  if (signInError) throw new Error(`Could not start local owner session: ${signInError.message}`);
  const { data: enrolled, error: enrollError } = await ownerClient.auth.mfa.enroll({ factorType: "totp", friendlyName: "Local invite E2E" });
  if (enrollError || !enrolled?.totp?.secret) throw new Error(`Could not enroll local TOTP for invitation test: ${enrollError?.message ?? "missing secret"}`);
  const { data: challenge, error: challengeError } = await ownerClient.auth.mfa.challenge({ factorId: enrolled.id });
  if (challengeError || !challenge?.id) throw new Error(`Could not challenge local TOTP: ${challengeError?.message ?? "missing challenge"}`);
  const { data: mfaVerified, error: verifyMfaError } = await ownerClient.auth.mfa.verify({
    factorId: enrolled.id, challengeId: challenge.id, code: currentTotp(enrolled.totp.secret),
  });
  if (verifyMfaError || !mfaVerified) throw new Error(`Could not verify local TOTP: ${verifyMfaError?.message ?? "no challenge response"}`);
  const { data: sessionState, error: sessionError } = await ownerClient.auth.getSession();
  if (sessionError || !sessionState.session?.access_token) throw new Error(`Could not read verified AAL2 session: ${sessionError?.message ?? "missing session"}`);
  const accessToken = sessionState.session.access_token;
  const response = await fetch(`${status.url}/functions/v1/invite-member`, {
    method: "POST",
    headers: {
      apikey: status.publicKey,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Origin: "http://127.0.0.1:4173",
    },
    body: JSON.stringify({ email: inviteEmail, tenant_id: tenant.id, store_id: store.id, role: "cashier" }),
  });
  const responseBody = await response.json().catch(() => ({}));
  if (!response.ok || responseBody.invited !== true) throw new Error(`Local invitation endpoint returned HTTP ${response.status}: ${responseBody.error ?? "unexpected response"}`);

  let message;
  for (let attempt = 0; attempt < 40 && !message; attempt++) {
    const messages = await (await fetch("http://127.0.0.1:54324/api/v1/messages")).json();
    message = messages.messages?.find((item) => item.To?.some((recipient) => recipient.Address?.toLowerCase() === inviteEmail));
    if (!message) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!message) throw new Error("Invite endpoint succeeded but the invitation email was not captured by Mailpit.");

  const fullMessage = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${message.ID}`)).json();
  const body = `${fullMessage.Text ?? ""}\n${fullMessage.HTML ?? ""}`;
  const link = body.match(/https?:\/\/[^\s"'<>]+/g)?.map((value) => value.replace(/&amp;/g, "&")).find((value) => value.includes("type=invite"));
  if (!link) throw new Error("Invitation email was captured but no invite verification link was found in its content.");
  const inviteUrl = new URL(link);
  const tokenHash = inviteUrl.searchParams.get("token") ?? inviteUrl.searchParams.get("token_hash");
  if (!tokenHash) throw new Error("Invitation link did not contain a verification token.");

  const invitedClient = createClient(status.url, status.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: inviteVerified, error: verifyError } = await invitedClient.auth.verifyOtp({ token_hash: tokenHash, type: "invite" });
  if (verifyError || !inviteVerified.user) throw new Error(`Could not accept the local email invite: ${verifyError?.message ?? "no user returned"}`);
  const { data: acceptedTenant, error: acceptError } = await invitedClient.rpc("accept_pending_membership");
  if (acceptError || acceptedTenant !== tenant.id) throw new Error(`Invitation confirmation did not activate the expected membership: ${acceptError?.message ?? "tenant mismatch"}`);

  const membership = await requireResult("Verify accepted membership", admin.from("tenant_members").select("role,status,store_id")
    .eq("tenant_id", tenant.id).eq("user_id", inviteVerified.user.id).single());
  if (membership.status !== "active" || membership.role !== "cashier" || membership.store_id !== store.id) {
    throw new Error("Accepted invite has an unexpected membership role, status or store.");
  }

  seed.userIds.push(inviteVerified.user.id);
  const audit = await requireResult("Verify invitation audit", admin.from("audit_logs").select("id")
    .eq("tenant_id", tenant.id).eq("actor_id", owner.user.id).eq("action", "team.member_invited").limit(1));
  if (audit.length !== 1) throw new Error("Invitation was not recorded in the tenant audit log.");
  console.log("Local invite E2E passed: AAL2 authorization, Mailpit email delivery, invite-link acceptance, active cashier membership and audit entry.");
  await invitedClient.auth.signOut();
  await ownerClient.auth.signOut();
} finally {
  // If the invitation endpoint created an auth user before a later assertion,
  // discover and include it so the synthetic identity is also removed.
  const users = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({ data: { users: [] } }));
  const invitedUser = users.data.users.find((user) => user.email?.toLowerCase() === inviteEmail);
  if (invitedUser && !seed.userIds.includes(invitedUser.id)) seed.userIds.push(invitedUser.id);
  await removeSeed(status, seed);
}
