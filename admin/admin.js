import { CONFIG, isDemo } from "../js/config.js";
import { createClient } from "../js/vendor/supabase.min.js";

const $ = (id) => document.getElementById(id);
const STATUSES = ["new", "quoted", "booked", "completed", "lost"];
const LABELS = {
  junk_removal: "Junk removal", moving: "Moving", both: "Both",
  nova: "NoVA", blacksburg: "Blacksburg",
  friend: "Friend or family", google: "Google", instagram: "Instagram", facebook: "Facebook",
  flyer: "Flyer", repeat: "Repeat customer", other: "Other",
  website: "Website", call: "Phone call", text: "Text",
};
const label = (v) => LABELS[v] || v || "Not given";
const money = (n) => (n == null || n === "" ? "-" : `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`);
const fmtDate = (d) => (d ? new Date(d.length === 10 ? d + "T12:00:00" : d).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "-");

// Build elements safely. Customer text is ALWAYS set as text, never as HTML (prevents XSS).
function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) n.append(c instanceof Node ? c : document.createTextNode(c ?? ""));
  return n;
}

function notice(msg) {
  $("notice").textContent = msg;
  $("notice").classList.toggle("show", !!msg);
}

let supabase = null;
let rows = [];

/* ---------- Views ---------- */
const VIEWS = ["login-view", "forgot-view", "newpass-view", "dash-view"];
function show(view) {
  VIEWS.forEach((v) => { $(v).hidden = v !== view; });
  if (view !== "dash-view") $("admin-user").hidden = true;
}

/* ---------- Data layer ---------- */
async function loadRows() {
  if (isDemo()) return sampleRows();
  const { data, error } = await supabase.from("requests").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

async function saveRow(id, patch) {
  const row = rows.find((r) => r.id === id);
  if (!isDemo()) {
    const { error } = await supabase.from("requests").update(patch).eq("id", id);
    if (error) { alert("Save failed: " + error.message); throw error; }
  }
  Object.assign(row, patch);
}

async function deleteRow(r) {
  if (!isDemo()) {
    if (r.photo_paths?.length) {
      const { error: sErr } = await supabase.storage.from(CONFIG.PHOTO_BUCKET).remove(r.photo_paths);
      if (sErr) console.warn("Photo delete failed", sErr);
    }
    const { error } = await supabase.from("requests").delete().eq("id", r.id);
    if (error) { alert("Delete failed: " + error.message); return false; }
  }
  rows = rows.filter((x) => x.id !== r.id);
  return true;
}

async function photoUrls(paths) {
  if (isDemo() || !paths?.length) return [];
  const { data, error } = await supabase.storage.from(CONFIG.PHOTO_BUCKET).createSignedUrls(paths, 600);
  if (error) return [];
  return data.map((d) => d.signedUrl).filter(Boolean);
}

/* ---------- Auth ---------- */
async function init() {
  if (isDemo()) {
    $("demo-banner").hidden = false;
    $("admin-user").hidden = false;
    $("user-email").textContent = "demo mode";
    $("logout-btn").hidden = true;
    return showDashboard();
  }
  supabase = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const recovering = /type=recovery/.test(location.hash);

  supabase.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY") show("newpass-view");
    if (event === "SIGNED_OUT") show("login-view");
  });

  const { data } = await supabase.auth.getSession();
  if (recovering) return show("newpass-view");
  if (data.session) return showDashboard(data.session.user);
  show("login-view");
}

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  $("login-error").classList.remove("show");
  const { data, error } = await supabase.auth.signInWithPassword({ email: fd.get("email"), password: fd.get("password") });
  if (error) {
    $("login-error").textContent = "Login failed. Check your email and password.";
    $("login-error").classList.add("show");
    return;
  }
  e.target.reset();
  showDashboard(data.user);
});

$("forgot-btn").addEventListener("click", () => show("forgot-view"));
$("back-login").addEventListener("click", () => show("login-view"));

$("forgot-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = new FormData(e.target).get("email");
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  // Same message either way so nobody can test which emails have accounts
  notice("If that email has an owner account, a reset link is on its way. Check your inbox.");
  show("login-view");
});

$("newpass-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const pw = String(fd.get("password"));
  const err = $("newpass-error");
  err.classList.remove("show");
  if (pw.length < 12) { err.textContent = "Use at least 12 characters."; err.classList.add("show"); return; }
  if (pw !== fd.get("confirm")) { err.textContent = "The two passwords do not match."; err.classList.add("show"); return; }
  const { error } = await supabase.auth.updateUser({ password: pw });
  if (error) { err.textContent = error.message; err.classList.add("show"); return; }
  history.replaceState(null, "", location.pathname);
  notice("Password updated.");
  const { data } = await supabase.auth.getSession();
  if (data.session) showDashboard(data.session.user); else show("login-view");
});

$("logout-btn").addEventListener("click", () => logout());

async function logout(reason) {
  if (supabase) await supabase.auth.signOut();
  rows = [];
  $("rows").replaceChildren();
  if ($("detail").open) $("detail").close();
  notice(reason || "");
  show("login-view");
}

// Log out after inactivity so a forgotten open laptop does not expose customer data
let idleTimer = null;
function resetIdle() {
  if (isDemo() || $("dash-view").hidden) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => logout("Logged out after inactivity."), CONFIG.ADMIN_IDLE_MINUTES * 60 * 1000);
}
["click", "keydown", "mousemove", "touchstart", "scroll"].forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));

async function showDashboard(user) {
  if (user && !isDemo()) {
    // Confirm this login is on the owner list before showing anything
    const { data: me, error } = await supabase.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
    if (error || !me) return logout("This account does not have owner access.");
    $("admin-user").hidden = false;
    $("user-email").textContent = user.email;
  }
  show("dash-view");
  if (!isDemo()) $("admin-user").hidden = false;
  resetIdle();
  try {
    rows = await loadRows();
  } catch (err) {
    console.error(err);
    alert("Could not load requests. Please refresh.");
    rows = [];
  }
  render();
}

$("refresh-btn").addEventListener("click", async () => { rows = await loadRows(); render(); });
$("export-btn").addEventListener("click", exportCsv);
$("add-btn").addEventListener("click", () => {
  $("add-form").reset();
  $("add-error").classList.remove("show");
  $("add-dialog").showModal();
});

// Log a job that came in by phone call, text or Facebook message
$("add-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const err = $("add-error");
  err.classList.remove("show");
  const t = (k) => String(fd.get(k) || "").trim() || null;
  const n = (k) => (fd.get(k) === "" ? null : Number(fd.get(k)));
  const row = {
    channel: t("channel"), name: t("name"), phone: t("phone"), email: t("email"),
    service: t("service"), area: t("area"), preferred_date: t("preferred_date"),
    pickup_address: t("pickup_address"), dropoff_address: t("dropoff_address"),
    items: t("items"), referral_source: t("referral_source"), referral_code: t("referral_code"),
    status: t("status") || "new", quote_amount: n("quote_amount"),
  };
  if (!row.name || !row.phone || !row.service || !row.area || !row.pickup_address || !row.items) {
    err.textContent = "Fill in name, phone, service, area, pickup address and items.";
    err.classList.add("show");
    return;
  }
  if (isDemo()) {
    rows.unshift({ ...row, id: crypto.randomUUID(), created_at: new Date().toISOString(), photo_paths: [], paid: false, feedback_token: crypto.randomUUID() });
  } else {
    const { data, error } = await supabase.from("requests").insert(row).select("*").single();
    if (error) { err.textContent = "Could not save: " + error.message; err.classList.add("show"); return; }
    rows.unshift(data);
  }
  $("add-dialog").close();
  notice(`Added ${row.name}.`);
  render();
});

/* ---------- Rendering ---------- */
["range", "status-filter", "search"].forEach((id) => $(id).addEventListener("input", render));

function inRange() {
  const days = Number($("range").value);
  const cutoff = Date.now() - days * 86400000;
  return rows.filter((r) => new Date(r.created_at).getTime() >= cutoff);
}

function render() {
  const set = inRange();
  renderKpis(set);
  renderWeekly();
  renderSources(set);
  renderTable(set);
}

function renderKpis(set) {
  const won = set.filter((r) => ["booked", "completed"].includes(r.status));
  const done = set.filter((r) => r.status === "completed");
  const revenue = done.reduce((s, r) => s + Number(r.final_price || 0), 0);
  const costs = done.reduce((s, r) => s + Number(r.expenses || 0), 0);
  const onTimeKnown = done.filter((r) => r.on_time !== null && r.on_time !== undefined);
  const onTime = onTimeKnown.filter((r) => r.on_time).length;
  const fb = set.filter((r) => r.feedback_score);
  const avgFb = fb.length ? fb.reduce((s, r) => s + Number(r.feedback_score), 0) / fb.length : null;
  // Unpaid balances look at ALL completed jobs, not just the selected range, so nothing is missed
  const unpaidJobs = rows.filter((r) => r.status === "completed" && !r.paid);
  const unpaidTotal = unpaidJobs.reduce((s, r) => s + Number(r.final_price || r.quote_amount || 0), 0);
  const quoted = set.filter((r) => r.quote_amount != null);
  const weeks = Math.max(1, Math.min(Number($("range").value), 365) / 7);

  const kpis = [
    ["Quote requests", set.length, `${set.filter((r) => r.status === "new").length} still need a quote`],
    ["Quotes sent", quoted.length, quoted.length ? `Avg quote ${money(quoted.reduce((s, r) => s + Number(r.quote_amount), 0) / quoted.length)}` : "None yet"],
    ["Conversion", set.length ? `${Math.round((won.length / set.length) * 100)}%` : "-", `${won.length} requests booked or done`],
    ["Jobs completed", done.length, `${(done.length / weeks).toFixed(1)} per week`],
    ["Revenue", money(revenue), done.length ? `Avg ${money(revenue / done.length)} per job` : "No completed jobs"],
    ["Expenses", money(costs), "Entered on each job"],
    ["Profit", money(revenue - costs), revenue ? `${Math.round(((revenue - costs) / revenue) * 100)}% margin` : "Revenue minus expenses"],
    ["Unpaid balances", money(unpaidTotal), unpaidJobs.length ? `${unpaidJobs.length} completed jobs not paid` : "Everything paid", unpaidJobs.length ? "warn" : ""],
    ["On time rate", onTimeKnown.length ? `${Math.round((onTime / onTimeKnown.length) * 100)}%` : "-", `${onTimeKnown.length} jobs tracked`],
    ["Avg feedback", avgFb ? `${avgFb.toFixed(1)} / 5` : "-", `${fb.length} responses`],
  ];
  $("kpis").replaceChildren(...kpis.map(([l, v, s, tone]) =>
    el("div", { class: `kpi ${tone || ""}` }, el("div", { class: "kpi-label" }, l), el("div", { class: "kpi-value" }, String(v)), el("div", { class: "kpi-sub" }, s))
  ));
}

// Requests (outlined) and completed jobs (filled) for each of the last 8 weeks
function renderWeekly() {
  const weeks = 8;
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - start.getDay());
  const jobDate = (r) => new Date(r.job_date ? r.job_date + "T12:00:00" : r.updated_at || r.created_at);
  const buckets = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const s = new Date(start); s.setDate(s.getDate() - i * 7);
    const e = new Date(s); e.setDate(e.getDate() + 7);
    const inWeek = (t) => t >= s && t < e;
    buckets.push({
      s,
      req: rows.filter((r) => inWeek(new Date(r.created_at))).length,
      jobs: rows.filter((r) => r.status === "completed" && inWeek(jobDate(r))).length,
    });
  }
  const max = Math.max(1, ...buckets.map((b) => Math.max(b.req, b.jobs)));
  $("weekly").replaceChildren(...buckets.map((b) =>
    el("div", { class: "bar", title: `Week of ${fmtDate(b.s.toISOString())}: ${b.req} requests, ${b.jobs} jobs done` },
      el("div", { class: "bar-pair" },
        el("div", { class: "bar-col" }, el("div", { class: "bar-val" }, String(b.req)), el("div", { class: "bar-fill outline", style: `height:${(b.req / max) * 120}px` })),
        el("div", { class: "bar-col" }, el("div", { class: "bar-val" }, String(b.jobs)), el("div", { class: "bar-fill", style: `height:${(b.jobs / max) * 120}px` }))),
      el("div", { class: "bar-label" }, fmtDate(b.s.toISOString())))
  ));
}

function renderSources(set) {
  const counts = {};
  set.forEach((r) => { const k = r.referral_source || "unknown"; counts[k] = (counts[k] || 0) + 1; });
  const list = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...list.map(([, c]) => c));
  $("sources").replaceChildren(...(list.length ? list.map(([k, c]) =>
    el("div", { class: "hbar" },
      el("span", {}, k === "unknown" ? "Not given" : label(k)),
      el("div", { class: "hbar-track" }, el("div", { class: "hbar-fill", style: `width:${(c / max) * 100}%` })),
      el("span", { class: "hbar-val" }, String(c)))
  ) : [el("p", { class: "muted" }, "No data yet.")]));
}

function renderTable(set) {
  const status = $("status-filter").value;
  const q = $("search").value.trim().toLowerCase();
  const list = set.filter((r) => (!status || r.status === status) &&
    (!q || [r.name, r.phone, r.pickup_address, r.email].some((v) => String(v || "").toLowerCase().includes(q))));

  $("empty").hidden = list.length > 0;
  $("rows").replaceChildren(...list.map((r) => {
    const sel = el("select", { class: "input", "aria-label": `Status for ${r.name}`,
      onchange: (e) => saveRow(r.id, { status: e.target.value }).then(render) },
      ...STATUSES.map((s) => el("option", { value: s, selected: r.status === s }, s[0].toUpperCase() + s.slice(1))));
    return el("tr", {},
      el("td", {}, fmtDate(r.created_at)),
      el("td", {}, el("div", {}, r.name), el("div", { class: "muted", style: "font-size:13px" }, `${r.phone}${r.channel && r.channel !== "website" ? ` · via ${label(r.channel)}` : ""}`)),
      el("td", {}, label(r.service)),
      el("td", {}, label(r.area)),
      el("td", {}, fmtDate(r.preferred_date)),
      el("td", {}, sel),
      el("td", {}, money(r.quote_amount)),
      el("td", {}, money(r.final_price)),
      el("td", {}, el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: () => openDetail(r) }, "Open")));
  }));
}

/* ---------- Follow up (feedback + referral) ---------- */
function feedbackLink(r) {
  const u = new URL("../feedback.html", location.href);
  u.searchParams.set("id", r.id);
  u.searchParams.set("t", r.feedback_token || "");
  return u.toString();
}

function followUpText(r) {
  const first = String(r.name || "").split(" ")[0];
  return `Hi ${first}, thanks for choosing ${CONFIG.BUSINESS_NAME}! How did we do? It takes 10 seconds: ${feedbackLink(r)}` +
    ` Know someone who needs a hand? When a friend books with your name as the referral code, you get ${CONFIG.REFERRAL_DISCOUNT} off your next job.`;
}

function followUpBox(r) {
  const text = followUpText(r);
  const digits = String(r.phone || "").replace(/[^\d+]/g, "");
  const copy = async (value, btn) => {
    try { await navigator.clipboard.writeText(value); btn.textContent = "Copied"; }
    catch { prompt("Copy this:", value); }
  };
  const copyLinkBtn = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, "Copy feedback link");
  copyLinkBtn.addEventListener("click", () => copy(feedbackLink(r), copyLinkBtn));
  const copyMsgBtn = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, "Copy message");
  copyMsgBtn.addEventListener("click", () => copy(text, copyMsgBtn));
  return el("div", { class: "followup" },
    el("p", {}, r.feedback_at ? "Feedback already received for this job." : "After the job is done, send this to the customer:"),
    el("p", { style: "color:var(--text-2)" }, text),
    el("div", { class: "btn-row" },
      digits ? el("a", { class: "btn btn-primary btn-sm", href: `sms:${digits}?&body=${encodeURIComponent(text)}` }, "Text customer") : "",
      copyMsgBtn, copyLinkBtn));
}

/* ---------- Detail dialog ---------- */
async function openDetail(r) {
  const dl = el("dl", { class: "detail-grid" },
    ...[
      ["Phone", r.phone], ["Email", r.email], ["Service", label(r.service)], ["Area", label(r.area)],
      ["Date wanted", fmtDate(r.preferred_date)], ["Received", new Date(r.created_at).toLocaleString()],
      ["Pickup", r.pickup_address], ["Drop off", r.dropoff_address],
      ["Items", r.items], ["Access notes", r.access_notes],
      ["Came in by", label(r.channel || "website")],
      ["Heard about us", label(r.referral_source)], ["Referral code", r.referral_code],
      ["Customer rating", r.feedback_score ? `${r.feedback_score} / 5` : null], ["Customer comment", r.feedback_comment],
    ].map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v || "-"))));

  const num = (name, v, lab) => el("label", { class: "field" }, lab, el("input", { class: "input", type: "number", step: "1", min: "0", name, value: v ?? "" }));
  const editForm = el("form", { class: "detail-edit" },
    el("label", { class: "field" }, "Status", el("select", { class: "input", name: "status" },
      ...STATUSES.map((s) => el("option", { value: s, selected: r.status === s }, s)))),
    el("label", { class: "field" }, "Job date", el("input", { class: "input", type: "date", name: "job_date", value: r.job_date || "" })),
    num("quote_amount", r.quote_amount, "Quote ($)"),
    num("final_price", r.final_price, "Final price ($)"),
    num("expenses", r.expenses, "Job expenses ($)"),
    el("label", { class: "check" }, el("input", { type: "checkbox", name: "on_time", checked: !!r.on_time }), "Arrived on time"),
    el("label", { class: "check" }, el("input", { type: "checkbox", name: "paid", checked: !!r.paid }), "Paid"),
    el("label", { class: "field", style: "grid-column:1/-1" }, "Notes (only you can see these)", el("textarea", { class: "input", name: "notes", rows: "3", maxlength: "5000" }, r.notes || "")),
    el("div", { class: "save-note", id: "save-note", style: "grid-column:1/-1" }),
    el("button", { class: "btn btn-primary", type: "submit", style: "grid-column:1/-1" }, "Save changes"));

  editForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(editForm);
    const n = (k) => (fd.get(k) === "" ? null : Number(fd.get(k)));
    await saveRow(r.id, {
      status: fd.get("status"), job_date: fd.get("job_date") || null,
      quote_amount: n("quote_amount"), final_price: n("final_price"), expenses: n("expenses"),
      on_time: fd.get("on_time") === "on", paid: fd.get("paid") === "on",
      notes: fd.get("notes") || null,
    });
    $("save-note").textContent = "Saved.";
    render();
  });

  const photos = el("div", { class: "photos" });
  const urls = await photoUrls(r.photo_paths);
  if (urls.length) urls.forEach((u) => photos.append(el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, el("img", { src: u, alt: "Customer photo" }))));
  else photos.append(el("p", { class: "muted" }, r.photo_paths?.length ? `${r.photo_paths.length} photos (connect Supabase to view)` : "No photos"));

  const delBtn = el("button", { class: "btn btn-ghost btn-sm danger", type: "button" }, "Delete this request and its photos");
  delBtn.addEventListener("click", async () => {
    if (!confirm(`Permanently delete ${r.name}'s request and photos? This cannot be undone.`)) return;
    if (await deleteRow(r)) { $("detail").close(); render(); notice("Request deleted."); }
  });

  $("detail-body").replaceChildren(
    el("h2", { id: "detail-name", style: "font-size:36px;margin:0" }, r.name),
    dl, el("h3", { style: "font-size:22px" }, "Photos"), photos,
    el("h3", { style: "font-size:22px;margin-top:20px" }, "Job tracking"), editForm,
    el("h3", { style: "font-size:22px;margin-top:20px" }, "Follow up"), followUpBox(r),
    el("div", { style: "margin-top:24px" }, delBtn));
  $("detail").showModal();
}

/* ---------- CSV export ---------- */
function exportCsv() {
  const cols = ["created_at", "channel", "name", "phone", "email", "service", "area", "preferred_date", "pickup_address", "dropoff_address",
    "items", "status", "quote_amount", "final_price", "expenses", "job_date", "on_time", "paid", "referral_source", "referral_code",
    "feedback_score", "feedback_comment"];
  // Prefix cells that start with = + - @ so spreadsheets do not run them as formulas
  const cell = (v) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [cols.join(","), ...inRange().map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
  const a = el("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: `iron-ridge-requests-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
}

/* ---------- Sample data for demo mode (clearly fake) ---------- */
function sampleRows() {
  const out = [];
  const services = ["junk_removal", "moving", "junk_removal", "moving", "both"];
  const sources = ["friend", "instagram", "google", "friend", "flyer", "repeat", null];
  const statuses = ["completed", "completed", "booked", "quoted", "new", "lost", "completed"];
  let seed = 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 26; i++) {
    const created = new Date(Date.now() - Math.floor(rnd() * 56) * 86400000);
    const status = statuses[Math.floor(rnd() * statuses.length)];
    const quote = status === "new" ? null : 100 + Math.round(rnd() * 30) * 10;
    const fbScore = status === "completed" && rnd() > 0.3 ? 4 + Math.round(rnd()) : null;
    out.push({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, created_at: created.toISOString(),
      name: `Sample Customer ${i + 1}`, phone: "(000) 000-0000", email: null,
      service: services[i % services.length], area: rnd() > 0.5 ? "nova" : "blacksburg",
      preferred_date: new Date(created.getTime() + 5 * 86400000).toISOString().slice(0, 10),
      pickup_address: "[Sample address]", dropoff_address: null,
      items: "Sample item list", access_notes: null,
      referral_source: sources[Math.floor(rnd() * sources.length)], referral_code: null,
      photo_paths: [], status, quote_amount: quote,
      final_price: status === "completed" ? quote : null,
      job_date: null, on_time: status === "completed" ? rnd() > 0.15 : null,
      paid: status === "completed" ? rnd() > 0.1 : false,
      expenses: status === "completed" ? 20 + Math.round(rnd() * 6) * 5 : null, notes: null,
      channel: ["website", "website", "text", "call", "facebook"][i % 5],
      feedback_token: "00000000-0000-4000-8000-000000000000",
      feedback_score: fbScore, feedback_comment: null, feedback_at: fbScore ? created.toISOString() : null,
    });
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

init();
