# Owner guide (for Tommy)

## Every day
1. You get an email for every new quote request.
2. Go to **yoursite/admin/** and log in.
3. Click **Open** on the request to see details and photos. Text or call the customer with a quote.
4. Fill in **Quote ($)** and set status to **Quoted**. When they say yes, set **Booked** and the **Job date**.

## After a job
1. Open the request, set status **Completed**, enter **Final price** and **Job expenses**, tick **Arrived on time** and **Paid**. Save.
2. Under **Follow up**, tap **Text customer**. It opens your messages app with a thank you note and their feedback link.
3. Their rating shows up on the request and in **Avg feedback**.

## The numbers at the top
- **Quote requests**: how many people asked for a quote in the chosen range.
- **Request to job**: what share of requests turned into booked or completed jobs.
- **Revenue**: total final price of completed jobs (and profit after expenses if you enter them).
- **On time rate** and **Avg feedback**: how well jobs went.
- **How customers found us**: which marketing is working.

## Keep it safe
- Never share your password. Use a password manager. Turn on two factor login for the Iron Ridge Google, GitHub and Supabase accounts.
- Log out on shared computers. The dashboard logs you out after 30 minutes of no activity anyway.
- If a customer asks you to delete their info, open their request and use **Delete this request and its photos**.
- Once a month, click **Export CSV** and save the file somewhere private as a backup.
- Never paste any key into the website code except the ones already in `js/config.js`. If someone asks for your Supabase secret key, say no.

## If something breaks
- **Forgot password**: click "Forgot password?" on the login page.
- **Dashboard will not load after a quiet week**: the free Supabase plan pauses. Log in to supabase.com and click **Restore project**.
- **No new request emails**: check spam, then check Resend at resend.com.
