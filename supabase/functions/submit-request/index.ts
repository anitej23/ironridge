// submit-request: the ONLY way a quote request gets into the database.
//
// 1. Checks the caller is our website (origin), the honeypot and timing traps,
//    and Cloudflare Turnstile (bot protection).
// 2. Rate limits each visitor (hashed IP) to a few requests per hour.
// 3. Validates and cleans every field, then saves with the service role key
//    (which lives only here, never in the website code).
// 4. Returns one-time signed upload links for the customer's photos.
// 5. Emails Tommy that a new request came in.
//
// Secrets (Edge Functions > Secrets): TURNSTILE_SECRET_KEY, RESEND_API_KEY,
// NOTIFY_EMAIL_TO, NOTIFY_EMAIL_FROM, ALLOWED_ORIGINS, IP_HASH_SALT, ADMIN_URL
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { clean, clientIp, corsHeaders, escapeHtml, json, originAllowed, sha256, verifyTurnstile } from "../_shared/util.ts";

const MAX_PER_HOUR = 5;
const MAX_PHOTOS = 6;
const BUCKET = "quote-photos";
const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "image/heic": "heic", "image/heif": "heif", "image/gif": "gif",
};
const SERVICES = ["junk_removal", "moving", "both"];
const AREAS = ["nova", "blacksburg"];
const SOURCES = ["friend", "google", "instagram", "facebook", "flyer", "repeat", "other"];

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  if (!originAllowed(req)) return json(req, { error: "Not allowed" }, 403);

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 20000) return json(req, { error: "Request too large" }, 413);
    body = JSON.parse(raw);
  } catch {
    return json(req, { error: "Invalid request" }, 400);
  }

  // Bot traps: a hidden field humans never fill, and a form filled in under 3 seconds.
  // Pretend success so bots learn nothing.
  const elapsed = Number(body.elapsed_ms);
  if (clean(body.website, 200) || !Number.isFinite(elapsed) || elapsed < 3000) {
    return json(req, { ok: true, uploads: [] });
  }

  const ip = clientIp(req);
  if (!(await verifyTurnstile(body.turnstile_token, ip))) {
    return json(req, { error: "Spam check failed. Please refresh the page and try again." }, 400);
  }

  // Rate limit
  const ipHash = await sha256((Deno.env.get("IP_HASH_SALT") ?? "iron-ridge") + ip);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error: countErr } = await admin.from("submission_log")
    .select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash).eq("kind", "quote").gte("created_at", since);
  if (countErr) {
    console.error(countErr);
    return json(req, { error: "Server error" }, 500);
  }
  if ((count ?? 0) >= MAX_PER_HOUR) {
    return json(req, { error: "Too many requests. Please call or text us instead." }, 429);
  }
  await admin.from("submission_log").insert({ ip_hash: ipHash, kind: "quote" });

  // Validate fields
  const row = {
    name: clean(body.name, 120),
    phone: clean(body.phone, 30),
    email: clean(body.email, 200),
    service: clean(body.service, 20),
    area: clean(body.area, 20),
    preferred_date: clean(body.preferred_date, 10),
    pickup_address: clean(body.pickup_address, 300),
    dropoff_address: clean(body.dropoff_address, 300),
    items: clean(body.items, 3000),
    access_notes: clean(body.access_notes, 2000),
    referral_source: clean(body.referral_source, 20),
    referral_code: clean(body.referral_code, 50),
  };
  const problems: string[] = [];
  if (!row.name) problems.push("name");
  if (!row.phone || row.phone.replace(/\D/g, "").length < 10) problems.push("phone");
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) problems.push("email");
  if (!row.service || !SERVICES.includes(row.service)) problems.push("service");
  if (!row.area || !AREAS.includes(row.area)) problems.push("area");
  if (row.preferred_date && !/^\d{4}-\d{2}-\d{2}$/.test(row.preferred_date)) problems.push("date");
  if (!row.pickup_address) problems.push("pickup address");
  if (!row.items) problems.push("items");
  if (row.referral_source && !SOURCES.includes(row.referral_source)) row.referral_source = "other";
  if (problems.length) return json(req, { error: `Please check: ${problems.join(", ")}.` }, 400);

  // Photos: only types and counts here; the bucket itself enforces size and type too.
  const photos = Array.isArray(body.photos) ? body.photos.slice(0, MAX_PHOTOS) : [];
  const photoTypes: string[] = [];
  for (const p of photos) {
    const type = typeof (p as { type?: unknown })?.type === "string" ? (p as { type: string }).type : "";
    if (!IMAGE_TYPES[type]) return json(req, { error: "Photos must be JPG, PNG, WEBP, HEIC or GIF." }, 400);
    photoTypes.push(type);
  }

  const { data: inserted, error: insErr } = await admin.from("requests").insert(row).select("id").single();
  if (insErr || !inserted) {
    console.error(insErr);
    return json(req, { error: "Could not save your request." }, 500);
  }

  // One-time signed upload links (expire after 2 hours), stored under the request id
  const uploads: { url: string; type: string }[] = [];
  const paths: string[] = [];
  for (let i = 0; i < photoTypes.length; i++) {
    const path = `${inserted.id}/${i + 1}-${crypto.randomUUID()}.${IMAGE_TYPES[photoTypes[i]]}`;
    const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) { console.error(error); continue; }
    uploads.push({ url: data.signedUrl, type: photoTypes[i] });
    paths.push(path);
  }
  if (paths.length) await admin.from("requests").update({ photo_paths: paths }).eq("id", inserted.id);

  await notifyOwner(row, paths.length).catch((err) => console.error("Email failed", err));

  return json(req, { ok: true, uploads });
});

async function notifyOwner(row: Record<string, string | null>, photoCount: number) {
  const key = Deno.env.get("RESEND_API_KEY");
  const to = Deno.env.get("NOTIFY_EMAIL_TO");
  if (!key || !to) return;
  const from = Deno.env.get("NOTIFY_EMAIL_FROM") ?? "Iron Ridge Website <onboarding@resend.dev>";
  const adminUrl = Deno.env.get("ADMIN_URL") ?? "";
  const label: Record<string, string> = { junk_removal: "Junk removal", moving: "Moving", both: "Junk removal + moving", nova: "Northern Virginia", blacksburg: "Blacksburg" };
  const line = (k: string, v: string | null | undefined) => v ? `<tr><td style="padding:4px 12px 4px 0;color:#666">${k}</td><td>${escapeHtml(v)}</td></tr>` : "";
  const html = `<h2 style="font-family:Arial">New quote request</h2>
<table style="font-family:Arial;font-size:14px">
${line("Name", row.name)}${line("Phone", row.phone)}${line("Email", row.email)}
${line("Service", label[row.service ?? ""] ?? row.service)}${line("Area", label[row.area ?? ""] ?? row.area)}
${line("Date wanted", row.preferred_date)}${line("Pickup", row.pickup_address)}${line("Drop off", row.dropoff_address)}
${line("Items", row.items)}${line("Access", row.access_notes)}${line("Photos", photoCount ? String(photoCount) : null)}
${line("Heard about us", row.referral_source)}${line("Referral code", row.referral_code)}
</table>
${adminUrl ? `<p style="font-family:Arial"><a href="${escapeHtml(adminUrl)}">Open the dashboard</a></p>` : ""}`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from, to: to.split(",").map((s) => s.trim()),
      subject: `New quote request: ${row.name} (${label[row.service ?? ""] ?? row.service})`,
      html,
    }),
  });
  if (!res.ok) console.error("Resend error", res.status, await res.text());
}
