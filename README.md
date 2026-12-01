# Iron Ridge Property Services website

Customer website (home, services, about, quote form, feedback page) plus a private owner dashboard for Tommy.
Plain HTML, CSS and JavaScript on **GitHub Pages**. Data, photos and login on **Supabase**.

| Doc | What it covers |
|---|---|
| `README.md` (this file) | How it fits together and how to set it up |
| `SECURITY.md` | How customer data is protected (for the professor and Tommy) |
| `TESTING.md` | Test plan and test cases with pass/fail columns |
| `OWNER_GUIDE.md` | One page guide for Tommy |

---

## How it fits together

```
Customer's browser                 Supabase (backend)                     Tommy
──────────────────                 ──────────────────                     ─────
quote.html ──(1) form + spam token──▶ Edge Function: submit-request
                                      • checks origin, honeypot, Turnstile
                                      • rate limit 5/hour per visitor
                                      • validates every field
                                      • saves row with server-only key ──▶ Postgres "requests" table
                                      • emails Tommy ────────────────────────────────────────▶ inbox
           ◀──(2) one-time photo upload links
photos ────(3) upload straight to ───▶ private Storage bucket
                                                                            admin/ (login)
                                       Postgres + Storage ◀── Row Level Security ── reads/edits
feedback.html ──rating + secret token─▶ Edge Function: submit-feedback ──▶ saves rating
```

The public website can **never** read or write the database directly. Everything a visitor sends goes
through the two Edge Functions, which act as gatekeepers.

## What Supabase is

Supabase is a hosted backend. One free account gives us:

- **Postgres database**: stores quote requests and job records (the `requests` table).
- **Storage**: stores customer photos in a private bucket.
- **Auth**: Tommy's login, password reset emails.
- **Edge Functions**: small pieces of server code (`supabase/functions/`) that run on Supabase's servers.
  This is where secret keys live, so they never reach a browser.
- **Row Level Security (RLS)**: database rules that decide, row by row, who can see or change what.

GitHub Pages can only serve static files. Supabase is what makes the form and dashboard real.

---

## Files

| Path | Purpose |
|---|---|
| `index.html`, `services.html`, `about.html` | Public pages |
| `quote.html` + `js/quote.js` | Quote form (honeypot, Turnstile, consent, photo upload) |
| `feedback.html` + `js/feedback.js` | Customer rating page (link sent after a job) |
| `privacy.html` | Privacy policy |
| `thanks.html`, `404.html` | Confirmation and not found pages |
| `admin/` | Owner dashboard: login, password reset, KPIs, job tracking, follow up texts, CSV export |
| `js/config.js` | **The only file with settings.** Public values only |
| `js/analytics.js` | Loads Cloudflare Web Analytics if a token is set |
| `js/vendor/supabase.min.js` | Supabase library (v2.119.0) bundled locally, so the admin page loads no outside scripts |
| `supabase/schema.sql` | Creates tables, security rules and the photo bucket |
| `supabase/functions/` | The two Edge Functions |
| `.github/workflows/static.yml` | Deploys the site; publishes only website files and blocks a deploy if a secret key is found |

Anything in `[BRACKETS]` on the site is a placeholder waiting on Tommy. Search the project for `[` to find them.

---

## Setup, step by step (about 1 hour)

Use an **Iron Ridge Google account that Tommy owns** for every account below, so he keeps everything after the class.
Turn on two factor authentication for GitHub, Supabase, Cloudflare and that Google account.

### 1. Run it locally (demo mode)
Open the folder in VS Code, install the **Live Server** extension, right click `index.html` > **Open with Live Server**.
With no keys in `js/config.js` the site runs in demo mode: the form saves nothing and the dashboard shows sample data.

### 2. Create the Supabase project
1. Go to supabase.com, sign in with the Iron Ridge account, **New project**. Pick a region near Virginia (US East).
   Save the database password in a password manager.
2. **SQL Editor > New query**, paste all of `supabase/schema.sql`, **Run**.
3. **Authentication > Sign In / Providers > Email**: turn **off** "Allow new users to sign up".
4. **Authentication > Users > Add user > Create new user**: Tommy's email and a strong password (12+ characters). Tick auto confirm.
5. Back in the SQL Editor, run (with his real email):
   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'tommytnl10@gmail.com';
   ```
6. **Authentication > URL Configuration**:
   - Site URL: `https://anitej23.github.io/ironridge/`
   - Redirect URLs: add `https://anitej23.github.io/ironridge/admin/` (and later the custom domain version).
7. **Project Settings > API keys**: copy the **Project URL** and the **anon / publishable** key into `js/config.js`.
   Do **not** copy the `service_role` / secret key anywhere.

### 3. Turn on spam protection (Cloudflare Turnstile, free)
1. dash.cloudflare.com > **Turnstile > Add widget**. Hostnames: `anitej23.github.io` (and later the custom domain), plus `localhost` for testing. Mode: Managed.
2. Put the **Site Key** in `js/config.js` > `TURNSTILE_SITE_KEY`.
3. Keep the **Secret Key** for step 5. It must never go in the website code.

### 4. New request emails (Resend, free tier)
1. resend.com, sign up, **API Keys > Create**. Keep the key for step 5.
2. Until a domain is verified in Resend, emails can only go to the email you signed up with, from `onboarding@resend.dev`.
   That is fine for Tommy. After the custom domain is live, verify it in Resend and set `NOTIFY_EMAIL_FROM` to e.g. `Iron Ridge <quotes@yourdomain.com>`.

### 5. Deploy the Edge Functions
Install the Supabase CLI (Mac: `brew install supabase/tap/supabase`, or use `npx supabase` with Node). In this folder:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF        # the id in your Supabase URL

supabase secrets set \
  TURNSTILE_SECRET_KEY="paste Turnstile secret" \
  RESEND_API_KEY="paste Resend key" \
  NOTIFY_EMAIL_TO="tommytnl10@gmail.com" \
  ALLOWED_ORIGINS="https://anitej23.github.io,http://127.0.0.1:5500" \
  ADMIN_URL="https://anitej23.github.io/ironridge/admin/" \
  IP_HASH_SALT="any long random text"

supabase functions deploy submit-request --no-verify-jwt
supabase functions deploy submit-feedback --no-verify-jwt
```

`--no-verify-jwt` is correct here: these are public endpoints protected by origin checks, Turnstile,
rate limits and validation instead of a login. Remove `http://127.0.0.1:5500` from `ALLOWED_ORIGINS` after local testing.

### 6. Analytics (Cloudflare Web Analytics, free, no cookies)
Cloudflare dashboard > **Analytics & Logs > Web Analytics > Add a site** > enter the site address > copy the **token**
from the snippet into `js/config.js` > `CF_ANALYTICS_TOKEN`.

### 7. Push and test
```bash
git add .
git commit -m "Connect Supabase, spam protection, analytics"
git push
```
Then work through `TESTING.md`.

---

## Going live on a custom domain

1. Tommy buys the domain (Cloudflare Registrar, Namecheap, etc.) in his own account.
2. GitHub repo > **Settings > Pages > Custom domain**, enter it, add the DNS records GitHub shows, tick **Enforce HTTPS**.
3. Update the old address `anitej23.github.io/ironridge` to the new domain in:
   - `sitemap.xml`, `robots.txt`, the `og:image` lines in the page heads, the link in `404.html` (change `/ironridge/` to `/`)
   - Supabase **URL Configuration** (Site URL and Redirect URLs)
   - Supabase secrets `ALLOWED_ORIGINS` and `ADMIN_URL` (`supabase secrets set ...`, then redeploy both functions)
   - Turnstile widget hostnames, Cloudflare Web Analytics site
4. Google: create a **Google Business Profile** (biggest source of local leads), then add the site to **Google Search Console** and submit `sitemap.xml`.
   Put the profile's review link in `js/config.js` > `GOOGLE_REVIEW_URL`.

## Costs
Everything above is $0 on free tiers. Only the domain costs money (about $10 to $20 a year).
Free Supabase projects pause after about a week with no activity; any visit to the dashboard or a new request keeps it awake.
If Iron Ridge grows, Supabase Pro ($25/month) removes the pause and adds daily backups.
