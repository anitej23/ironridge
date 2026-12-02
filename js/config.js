// Iron Ridge site settings. Everything here is PUBLIC (anyone can read it in the browser).
// Never put a secret here: no service_role key, no Turnstile SECRET key, no email API key.
// Those live only in Supabase > Edge Functions > Secrets.
//
// Leave SUPABASE_URL and SUPABASE_ANON_KEY empty to run in DEMO MODE
// (the quote form saves nothing and the admin page shows sample data).

export const CONFIG = {
  // Supabase > Project Settings > API (or Data API)
  SUPABASE_URL: "https://ecdzcmhovcqwjiivaynt.supabase.co",      // e.g. "https://abcdxyz.supabase.co"
  SUPABASE_ANON_KEY: "sb_publishable_9mL78QnVASABgNsAIEcDTw_9K_qqFWp",  // the "anon public" or "publishable" key (safe to share)

  // Cloudflare Turnstile SITE key (public). The SECRET key goes in Supabase secrets.
  TURNSTILE_SITE_KEY: "0x4AAAAAAGb9HR219VaAVJTp",

  // Cloudflare Web Analytics token (public). Leave empty to turn analytics off.
  CF_ANALYTICS_TOKEN: "94a80cb7af484cbd9b3f23d9a3d4fb9e",

  // Google review link for the follow-up text (Google Business Profile > Ask for reviews)
  GOOGLE_REVIEW_URL: "",

  BUSINESS_NAME: "Iron Ridge Property Services",
  REFERRAL_DISCOUNT: "$15",
  PHOTO_BUCKET: "quote-photos",
  MAX_PHOTOS: 6,
  MAX_PHOTO_MB: 8,
  ADMIN_IDLE_MINUTES: 30,
};

export const isDemo = () => !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;

export const functionUrl = (name) => `${CONFIG.SUPABASE_URL.replace(/\/$/, "")}/functions/v1/${name}`;

export async function callFunction(name, payload) {
  const res = await fetch(functionUrl(name), {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: CONFIG.SUPABASE_ANON_KEY },
    body: JSON.stringify(payload),
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
