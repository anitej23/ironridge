// submit-feedback: saves a customer's 1 to 5 rating after a job.
// The link Tommy sends contains the request id plus a secret feedback token,
// so only that customer can rate that job, and only once.

import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { clean, clientIp, corsHeaders, json, originAllowed, sha256 } from "../_shared/util.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    if (raw.length > 5000) return json(req, { error: "Request too large" }, 413);
    body = JSON.parse(raw);
  } catch {
    return json(req, { error: "Invalid request" }, 400);
  }

  // Rate limit guessing: 20 attempts per hour per visitor
  const ipHash = await sha256((Deno.env.get("IP_HASH_SALT") ?? "iron-ridge") + clientIp(req));
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await admin.from("submission_log").select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash).eq("kind", "feedback").gte("created_at", since);
  if ((count ?? 0) >= 20) return json(req, { error: "Too many attempts. Try again later." }, 429);
  await admin.from("submission_log").insert({ ip_hash: ipHash, kind: "feedback" });

  const id = clean(body.id, 40);
  const token = clean(body.token, 40);
  const score = Number(body.score);
  const comment = clean(body.comment, 2000);
  if (!id || !token || !UUID.test(id) || !UUID.test(token)) return json(req, { error: "This feedback link is not valid." }, 400);
  if (!Number.isInteger(score) || score < 1 || score > 5) return json(req, { error: "Please pick a rating from 1 to 5." }, 400);

  const { data: row, error } = await admin.from("requests")
    .select("id, feedback_at").eq("id", id).eq("feedback_token", token).maybeSingle();
  if (error) { console.error(error); return json(req, { error: "Server error" }, 500); }
  if (!row) return json(req, { error: "This feedback link is not valid." }, 404);
  if (row.feedback_at) return json(req, { error: "Thanks! Feedback for this job was already received." }, 409);

  const { error: upErr } = await admin.from("requests")
    .update({ feedback_score: score, feedback_comment: comment, feedback_at: new Date().toISOString() })
    .eq("id", id).eq("feedback_token", token).is("feedback_at", null);
  if (upErr) { console.error(upErr); return json(req, { error: "Server error" }, 500); }

  return json(req, { ok: true });
});
