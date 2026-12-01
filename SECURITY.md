# Security overview

How the Iron Ridge website protects customer information. Written for the project team, our professor and Tommy.

## What we protect
Quote requests contain **personal information**: names, phone numbers, emails, home addresses and photos of the inside of
people's homes. Our goals:

1. Nobody but Tommy can see that information.
2. Strangers and bots cannot fill the system with junk or abuse it.
3. No secret key is ever exposed.
4. We collect only what we need and can delete it on request.

## Threats and how each one is handled

| Threat | What could happen | Control |
|---|---|---|
| Someone reads customer data | Data leak of names, addresses, photos | Postgres **Row Level Security**: only accounts in the `admins` table can read. The public role has **no** table privileges at all. Photos sit in a **private** bucket and are shown to Tommy through links that expire after 10 minutes |
| Someone writes directly to the database | Fake or harmful records | Public direct inserts are **disabled**. The only way in is the `submit-request` Edge Function, which validates every field (type, length, allowed values) |
| Spam bots flood the form | Junk requests, storage costs, missed real leads | Four layers: hidden **honeypot** field, **time trap** (forms sent in under 3 seconds are dropped), **Cloudflare Turnstile** verified on the server, and a **rate limit** of 5 requests per hour per visitor |
| Malicious file uploads | Malware, huge files | Uploads only through **one-time signed links** issued after the checks pass. The bucket only accepts image types up to 8 MB, enforced by Supabase |
| Cross-site scripting (XSS) | A customer types code into the form that runs in Tommy's dashboard | Dashboard builds every value as **plain text** (`textContent`), never as HTML. Emails escape all values. A **Content Security Policy** on every page blocks scripts from unknown sources |
| Stolen or guessed admin password | Full data access | Sign ups disabled, admin list in the database, 12+ character passwords, password reset by email, Supabase's built in login rate limiting, **auto logout after 30 minutes idle** |
| Secret key leaked in the code | Attacker bypasses all rules | Secret keys (service role, Turnstile secret, email key) exist **only** in Supabase Edge Function secrets. The website only holds public keys. The deploy workflow **fails** if a secret key pattern appears in the site files. GitHub secret scanning is on for public repos |
| Third party script tampered with | Malicious code in our pages | The Supabase library is **bundled into the repo** (pinned v2.119.0) instead of loaded from a CDN. The only outside scripts are Cloudflare Turnstile and Cloudflare analytics, both allowed by name in the CSP |
| Abuse of the feedback page | Fake ratings | Each job has a random secret **feedback token** in its link. One rating per job, rate limited, token removed from the address bar after loading |
| Exported data misused | Spreadsheet formula injection | CSV export prefixes values starting with `= + - @` so spreadsheets do not run them |
| Data kept forever | Unneeded exposure | Privacy policy states the retention period. Tommy can delete a request and its photos from the dashboard. Rate limit logs store **hashed** IPs only and can be purged after 7 days |
| Eavesdropping | Data read in transit | HTTPS everywhere (GitHub Pages and Supabase), `upgrade-insecure-requests` in the CSP |

## Keys: public vs secret

| Key | Where it lives | Safe to be public? |
|---|---|---|
| Supabase URL + anon/publishable key | `js/config.js` | **Yes.** It only grants what RLS allows, which for the public is nothing |
| Turnstile site key | `js/config.js` | **Yes** |
| Cloudflare analytics token | `js/config.js` | **Yes** |
| Supabase service role / secret key | Supabase only (automatic inside Edge Functions) | **Never** |
| Turnstile secret key, Resend API key, IP hash salt | Supabase Edge Function secrets | **Never** |

## Account security checklist (do these)
- [ ] All accounts (Google, GitHub, Supabase, Cloudflare, Resend, domain registrar) owned by an Iron Ridge account Tommy controls
- [ ] Two factor authentication on every one of those accounts
- [ ] Supabase "Allow new users to sign up" is **off**
- [ ] Tommy's password is 12+ characters and stored in a password manager
- [ ] Team members removed from Supabase and GitHub after hand off
- [ ] `ALLOWED_ORIGINS` contains only the real site addresses (no localhost) after testing
- [ ] Ran the security tests in `TESTING.md` (section S)

## Known limits (honest list)
- GitHub Pages cannot send custom HTTP security headers, so the CSP is set with a `<meta>` tag. That covers scripts but
  not clickjacking (`frame-ancestors`). The admin page has nothing a framed attacker could use without Tommy's password.
  Moving the site behind Cloudflare later would allow full headers.
- Supabase's free plan has no automatic backups. Tommy can use **Export CSV** monthly, or upgrade to Pro for daily backups.
- Multi factor login for the dashboard is supported by Supabase but not built yet. It is the next upgrade if the business grows.
