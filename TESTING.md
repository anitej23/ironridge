# Test plan

Run on the live GitHub Pages site after Supabase is connected. Record results in a shared sheet with:
**ID, tester, date, device/browser, pass or fail, notes, fix**. Fix failures during the buffer week, then re-test.

Devices: iPhone (Safari), Android (Chrome), laptop (Chrome and Safari).

## F. Functional

| ID | Test | Expected |
|---|---|---|
| F1 | Every page loads, menu works on a phone | No broken links or images, menu opens and closes |
| F2 | Submit the quote form empty | Message lists the missing required fields, nothing is sent |
| F3 | Phone with fewer than 10 digits | "Please enter a valid phone number" |
| F4 | Leave consent box unchecked | Asks you to agree before sending |
| F5 | Attach 7 photos, or one over 8 MB, or a PDF | Clear error, nothing is sent |
| F6 | Valid request with 3 photos | Thank you page. Request appears in dashboard with all fields and 3 viewable photos |
| F7 | Tommy receives the new request email | Email arrives within a minute with the details and a dashboard link |
| F8 | Change status in the table, reload | New status is kept |
| F9 | Open request, enter quote, final price, expenses, on time, paid, save, reload | All values kept. KPI cards update (revenue, on time rate, request to job) |
| F10 | Date range and status filters, search by name | List and numbers change correctly |
| F11 | Export CSV | File opens in Excel or Sheets with the right rows |
| F12 | Copy feedback link, open it, rate 5 with a comment | Thank you screen with Google review button. Rating and comment show in dashboard, Avg feedback updates |
| F13 | Open the same feedback link again and submit | "Feedback for this job was already received" |
| F14 | Delete a test request | Row and its photos are gone |
| F15 | Forgot password flow | Reset email arrives, link opens the "choose a new password" screen, new password works |
| F16 | Leave the dashboard idle 30 minutes | Logged out automatically |

## U. Usability (at least 5 people who have not seen the site)

Task: "You have an old couch and two mattresses to get rid of. Request a quote on your phone."

| ID | Measure | Target |
|---|---|---|
| U1 | Time from homepage to thank you page | Under 3 minutes |
| U2 | Completed without help | 5 of 5 |
| U3 | Ease rating (1 to 5) | Average 4 or higher |
| U4 | Where did they hesitate or get confused? | Notes, fix the top issues |
| U5 | Tommy: find a new request, update it to completed and paid, send the follow up text | Done without help in under 2 minutes |

## S. Security

| ID | Test | How | Expected |
|---|---|---|---|
| S1 | Public cannot read requests | In a private browser window, open DevTools console on the site and run the snippet below | Empty result or permission error, **no customer data** |
| S2 | Public cannot insert directly | Same snippet, insert part | Permission error |
| S3 | Public cannot list or open photos | Try the photo snippet below | Error or empty list |
| S4 | No secret keys in the site | Search the repo for `service_role`, `sb_secret_`, the Turnstile secret, the Resend key | Only appear in docs as words, never real values |
| S5 | Spam: honeypot | Fill the hidden `website` field with DevTools, submit | Thank you page shows but **no row is created** |
| S6 | Spam: rate limit | Submit 6 valid requests within an hour from one device | 6th is refused with "Too many requests" |
| S7 | Spam: no Turnstile token | Remove the widget with DevTools and submit | "Please complete the spam check" or "Spam check failed" |
| S8 | Wrong origin | `curl -X POST <SUPABASE_URL>/functions/v1/submit-request -H "Origin: https://evil.example" -d '{}'` | `{"error":"Not allowed"}` |
| S9 | XSS | Submit a request with name `<img src=x onerror=alert(1)>` | Dashboard shows the text literally, **no popup** |
| S10 | Non admin login | Create a second Supabase user not in `admins`, log in to the dashboard | "This account does not have owner access", no data shown |
| S11 | Sign ups disabled | Supabase > Authentication settings | "Allow new users to sign up" is off |
| S12 | Expired photo links | Copy a photo link from the dashboard, open it after 15 minutes | Link no longer works |

Snippet for S1 to S3 (paste in the browser console on any page of the site, fill in the two values from `js/config.js`):

```js
const { createClient } = await import("./js/vendor/supabase.min.js");
const sb = createClient("SUPABASE_URL", "ANON_KEY");
console.log("S1 read:", await sb.from("requests").select("*"));
console.log("S2 insert:", await sb.from("requests").insert({ name: "x", phone: "5555555555", service: "moving", area: "nova", pickup_address: "x", items: "x" }));
console.log("S3 photos:", await sb.storage.from("quote-photos").list());
```

## P. Pilot jobs (with Tommy)

Run [X] real or simulated jobs end to end: request on the site > quote > booked > completed > paid > feedback link sent > rating received.

| ID | Measure | Target |
|---|---|---|
| P1 | Every pilot job has a complete record (quote, final price, on time, paid) | 100% |
| P2 | Customer feedback received | At least half of jobs |
| P3 | Tommy's rating of the dashboard for running his business (1 to 5) | 4 or higher |
