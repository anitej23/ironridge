import { CONFIG, isDemo, callFunction } from "./config.js";

const form = document.getElementById("quote-form");
const errBox = document.getElementById("form-error");
const demoMsg = document.getElementById("demo-msg");
const btn = document.getElementById("submit-btn");
const loadedAt = Date.now();
let turnstileWidget = null;

if (isDemo()) demoMsg.classList.add("show");

// Cloudflare Turnstile (bot check). Loaded only when a site key is configured.
if (!isDemo() && CONFIG.TURNSTILE_SITE_KEY) {
  window.onTurnstileLoad = () => {
    turnstileWidget = window.turnstile.render("#turnstile", { sitekey: CONFIG.TURNSTILE_SITE_KEY, theme: "dark" });
  };
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad";
  s.async = true;
  document.head.appendChild(s);
} else {
  document.getElementById("turnstile")?.remove();
}

function showError(msg) {
  errBox.textContent = msg;
  errBox.classList.add("show");
  errBox.scrollIntoView({ behavior: "smooth", block: "center" });
}

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"];

function validate(data, files) {
  const labels = { name: "name", phone: "phone", service: "service", area: "service area", pickup_address: "pickup address", items: "items" };
  const missing = Object.keys(labels).filter((f) => !String(data[f] || "").trim()).map((f) => labels[f]);
  if (missing.length) return `Please fill in: ${missing.join(", ")}.`;
  if (String(data.phone).replace(/\D/g, "").length < 10) return "Please enter a valid phone number.";
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return "Please enter a valid email.";
  if (!data.consent) return "Please agree to be contacted about your quote.";
  if (files.length > CONFIG.MAX_PHOTOS) return `Please attach ${CONFIG.MAX_PHOTOS} photos or fewer.`;
  for (const f of files) {
    const type = f.type || "";
    if (!ALLOWED_TYPES.includes(type)) return "Photos must be JPG, PNG, WEBP, HEIC or GIF.";
    if (f.size > CONFIG.MAX_PHOTO_MB * 1024 * 1024) return `Each photo must be under ${CONFIG.MAX_PHOTO_MB} MB.`;
  }
  return null;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errBox.classList.remove("show");

  const fd = new FormData(form);
  const files = fd.getAll("photos").filter((f) => f && f.size > 0);
  const data = Object.fromEntries([...fd.entries()].filter(([k]) => k !== "photos"));

  const problem = validate(data, files);
  if (problem) return showError(problem);

  if (isDemo()) {
    window.location.href = "thanks.html?demo=1";
    return;
  }

  let token = "";
  if (turnstileWidget !== null) {
    token = window.turnstile.getResponse(turnstileWidget) || "";
    if (!token) return showError("Please complete the spam check above the button.");
  }

  btn.disabled = true;
  btn.textContent = "Sending...";

  try {
    const result = await callFunction("submit-request", {
      name: data.name, phone: data.phone, email: data.email, service: data.service, area: data.area,
      preferred_date: data.preferred_date, pickup_address: data.pickup_address, dropoff_address: data.dropoff_address,
      items: data.items, access_notes: data.access_notes, referral_source: data.referral_source,
      referral_code: data.referral_code, website: data.website,
      elapsed_ms: Date.now() - loadedAt,
      turnstile_token: token,
      photos: files.map((f) => ({ type: f.type })),
    });

    // Upload photos straight to private storage with the one-time links the server gave us
    const uploads = result.uploads || [];
    let failed = 0;
    for (let i = 0; i < uploads.length; i++) {
      btn.textContent = `Uploading photo ${i + 1} of ${uploads.length}...`;
      try {
        const res = await fetch(uploads[i].url, { method: "PUT", headers: { "Content-Type": uploads[i].type }, body: files[i] });
        if (!res.ok) failed++;
      } catch { failed++; }
    }
    window.location.href = failed ? "thanks.html?photos=failed" : "thanks.html";
  } catch (err) {
    console.error(err);
    showError(`${err.message || "Something went wrong."} You can also call or text us.`);
    if (turnstileWidget !== null) window.turnstile.reset(turnstileWidget);
    btn.disabled = false;
    btn.textContent = "Send my request";
  }
});
