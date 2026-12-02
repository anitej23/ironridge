# Iron Ridge Property Services website: project status (as of Dec 1, 2026)

## Context
- Virginia Tech project management class, Team 6. Final presentation ~Dec 7-8, 2026.
- We pivoted from a failed restaurant project ("AI Behind the Counter") to building a real website for
  Iron Ridge Property Services, a student-run junk removal and moving business owned by Tommy Le (our sponsor).
- Deliverables: (1) client-facing website, (2) quote request system, (3) owner admin dashboard,
  (4) referral and follow-up plan, (5) customer data security, (6) owner handoff guide. Testing evidence matters for the presentation.
- Live site: https://anitej23.github.io/ironridge/
- Admin dashboard: https://anitej23.github.io/ironridge/admin/
- Repo: github.com/anitej23/ironridge (branch main). Local copy: ~/Desktop/iron-ridge-site

## Tech stack
- Plain HTML/CSS/JS, no build step. Hosted on GitHub Pages, deployed by GitHub Actions
  (`.github/workflows/static.yml`: copies only public files to `_site`, fails the deploy if a secret key pattern
  is found, then upload-pages-artifact@v5 + deploy-pages@v5).
- Backend: Supabase (Postgres + Storage + Auth + Edge Functions).
  Project "Iron Ridge Booking platform", ref `ecdzcmhovcqwjiivaynt`, region US East 2, free plan.
  Created under Anitej's Supabase account in an Iron Ridge organization; to be transferred to Tommy later.
- Supabase JS library bundled locally (`js/vendor/supabase.min.js` v2.119.0), no CDN.
- Spam protection: Cloudflare Turnstile. Analytics: Cloudflare Web Analytics (cookie-free).
- Email alerts: Resend (free plan, sends from `onboarding@resend.dev`).
- Supabase CLI is used via `npx supabase` (Homebrew install failed due to outdated Xcode Command Line Tools).
  Commands that need login or secrets must be run in your own terminal, not via Claude Code's `!` prefix.

## What is done
### Website and features
- Pages: index, services, about, quote, feedback, privacy, thanks, 404, all with Tommy's real info
  (phone (571) 469-9034, email tommytnl10@gmail.com, NoVA + Blacksburg, services/exclusions, $100 minimum,
  cash/Zelle/Venmo, 24h replies, $15 referral).
- Quote form (`js/quote.js`) -> Edge Function `submit-request` -> one-time signed photo upload URLs -> private bucket.
- Owner dashboard (`admin/`): login, password reset, 30-min idle logout, admins-table check, 10 KPIs
  (requests, quotes sent, conversion, jobs completed + per week, revenue, expenses, profit, unpaid balances,
  on-time rate, avg feedback), requests vs jobs chart, referral sources, job tracking, "+ Add job" for
  call/text/Facebook leads, follow-up text with feedback link + $15 referral, delete request, CSV export.
- Docs: `README.md` (setup), `SECURITY.md` (threat model), `TESTING.md` (test plan), `OWNER_GUIDE.md` (for Tommy).

### Supabase setup
- Project created, `supabase/schema.sql` run (tables `requests`, `admins`, `submission_log`; RLS on;
  private `quote-photos` bucket; public has no direct table access).
- "Allow new users to sign up" turned off.
- Two auth users created and both added to `public.admins`: anitej@vt.edu and tommytnl10@gmail.com.
  Tommy's account has a random throwaway password; he will set his own via "Forgot password?".
- Auth URL config: Site URL `https://anitej23.github.io/ironridge/`; Redirect URLs include
  `https://anitej23.github.io/ironridge/admin/` and `http://127.0.0.1:5500/admin/` (local testing).
- `js/config.js` filled with public values only: Supabase URL, publishable key (`sb_publishable_...`),
  Turnstile site key, Cloudflare Web Analytics token. Committed and pushed; live site is out of demo mode.
- Edge Function secrets set via CLI: `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `NOTIFY_EMAIL_TO` (anitej@vt.edu for now),
  `ALLOWED_ORIGINS` (`https://anitej23.github.io`, `http://127.0.0.1:5500`, `http://localhost:5500`),
  `ADMIN_URL`, `IP_HASH_SALT` (random, generated with openssl).
- `submit-request` deployed with `--no-verify-jwt` and active.
- A GitHub Pages deploy failed once with a transient GitHub error ("No artifacts named github-pages");
  re-running fixed it. Not a code problem.

### Verified working (end to end)
- Live quote submission -> thank you page -> request appears in dashboard with photos -> email alert arrives.
- Owner dashboard login and data with real Supabase.

### Security tests passed (curl against live Supabase, Dec 1, 2026)
| ID | Test | Result |
|---|---|---|
| S1 | Public read of `requests` / `admins` / `submission_log` | "permission denied" (42501). PASS |
| S2 | Public direct insert into `requests` | "permission denied". PASS |
| S3 | Public list of `quote-photos`; public photo URL | Empty list; URL refused. PASS |
| S4 | Secret keys in repo files or git history (all 9 commits) | None found. PASS |
| S7 | `submit-request` without a Turnstile token | "Spam check failed". PASS |
| S8 | `submit-request` from `Origin: https://evil.example` | `{"error":"Not allowed"}`. PASS |
| (trap) | Empty / too-fast submission | Fake `{"ok":true}`, nothing saved. PASS (by design) |

## Not done yet (blockers before real customers)
1. **`submit-feedback` Edge Function is not deployed** (returns "Requested function was not found").
   The customer feedback link from the follow-up text is broken until this is run:
   `npx supabase functions deploy submit-feedback --no-verify-jwt`
2. **Rotate the Resend API key.** It was accidentally pasted in a chat. Delete it in Resend, create a new key,
   and set it with `npx supabase secrets set RESEND_API_KEY="NEW_KEY"` (in your own terminal, never in chat or files).
3. **Uncommitted change:** `.gitignore` now ignores `supabase/.temp/` (CLI scratch files that were accidentally
   committed; not secret) and those files are removed from tracking. Needs commit + push.
4. **Delete test quote requests** from the dashboard before real use.
5. **After local testing:** remove localhost from `ALLOWED_ORIGINS`
   (`npx supabase secrets set ALLOWED_ORIGINS="https://anitej23.github.io"`) and remove
   `http://127.0.0.1:5500/admin/` from Supabase Redirect URLs.
6. **Email alerts go to anitej@vt.edu** (Resend free plan only sends to the signup email).
   Move them to Tommy (his own Resend account, or verify a custom domain in Resend).

## Testing still to run (`TESTING.md`)
Record per test: ID, tester, date, device/browser, pass/fail, notes, fix.
Devices: iPhone Safari, Android Chrome, laptop Chrome + Safari.

- **Functional:** F1 (all pages + mobile menu), F2-F5 (form validation: empty, bad phone, consent, 7 photos / >8 MB / PDF),
  F8-F11 (status, quote/final price/expenses/on-time/paid, filters/search, CSV export),
  F12-F13 (feedback link + duplicate; needs `submit-feedback` deployed), F14 (delete), F15 (password reset), F16 (idle logout).
- **Security:** S5 (honeypot), S6 (6th submit in an hour -> "Too many requests"), S9 (XSS name
  `<img src=x onerror=alert(1)>` shows as text, no popup), S10 (non-admin user gets "no owner access"),
  S11 (screenshot of signups off), S12 (photo link dead after 15 min).
- **Usability:** U1-U4 with 5 people who haven't seen the site (task: request a quote for a couch + 2 mattresses
  on a phone; under 3 min, 5/5 unassisted, ease >= 4/5). U5: Tommy updates a request and sends the follow-up in < 2 min.
- **Pilot jobs with Tommy:** P1 complete records 100%, P2 feedback from at least half, P3 Tommy rates dashboard >= 4/5.
  `TESTING.md` still says "Run [X] jobs"; pick the number.

## Waiting on Tommy
- Confirm business details the site currently states as fact: 24h response time, 2-3 day booking notice,
  $15 referral, junk/moving exclusions, Christiansburg coverage, 2-year data retention (`privacy.html`),
  travel fees, deposit/cancellation policy, social links, photos, logo/colors (he suggested forest green;
  site uses an orange "Heavy Duty" theme), domain (ironridgehauling.com or ironridgepropertyservices.com, unchecked).
- Set his own dashboard password via "Forgot password?" on the admin login.

## Handoff to Tommy (before end of class)
- Invite Tommy to the Supabase organization as Owner, then remove team members.
- Move email alerts to him (`NOTIFY_EMAIL_TO` + his Resend key, or a verified domain).
- Transfer/confirm ownership of Cloudflare (Turnstile + Analytics), Resend, the GitHub repo, and the domain.
- 2FA on every account; his password in a password manager.
- Replace the `OWNER_GUIDE.md` placeholder "yoursite/admin/" with the real address.
- Go through the `SECURITY.md` account checklist.

## Later
- Custom domain (README "Going live on a custom domain" checklist: `sitemap.xml`, `robots.txt`, `og:image` tags,
  `404.html` link, Supabase URL config, `ALLOWED_ORIGINS` + `ADMIN_URL` secrets then redeploy both functions,
  Turnstile hostnames, Cloudflare Analytics site, Resend domain verification + `NOTIFY_EMAIL_FROM`).
- Google Business Profile, then put its review link in `js/config.js` `GOOGLE_REVIEW_URL`; Google Search Console + sitemap.
- Real photos and reviews from Tommy.
- Possible upgrades: Supabase Pro for backups and no pausing, MFA for the dashboard.

## Current status in one line
The live site is working on real data (quotes, photos, email alerts, dashboard) and its core security is verified.
Treat it as a soft launch: fix blockers 1-6, finish testing, and get Tommy's confirmations before promoting it publicly.

## Rules for working on this project
- Never put the Supabase secret/service_role key, Turnstile secret key, Resend key or IP salt in any file or chat.
  They only go in Supabase Edge Function secrets.
- `js/config.js` holds public values only. Keep RLS on, `textContent` (never `innerHTML`) for customer data, and the CSP meta tags.
- Never commit real customer data or CSV exports.
- Ask before committing or pushing; use `git commit -m "..."`.
