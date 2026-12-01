# Trade Dialer

A CRM for trades businesses that brings in leads from Meta lead ads (through Make or Zapier) and calls to a Twilio number, moves them through a sales pipeline, lets you call and text them from the browser, records every conversation, and shows the sales dashboard GoHighLevel doesn't have.

| Page | What it does |
| --- | --- |
| Dashboard | Ad spend (entered right on the tile), cash, ROAS, the lead → pickup → booking → show → close funnel, response speed, dial attempts, booking follow-ups, appointment outcomes, cancellation recovery and closing, filtered by date range (start and end time), campaign, ad set and ad |
| Leads | Lead list with tabs, filters, search, sorting and bulk stage moves; full lead profile with calls, recordings, SMS, notes, appointments, deal and activity history; CSV import and manual entry |
| Pipeline | Drag-and-drop board and list view across New Leads, Follow-Up, Booked, Showed, Won, Lost and Unqualified, with job values |
| Integrations | The lead webhook and Twilio |
| Settings | Company details, pickup and recovery rules, pipeline stage names and colours, your account, and the team |

**Stack:** Next.js 15 (App Router) for the pages and API, Supabase for the database and logins, and Twilio Voice and Messaging. Leads from Meta arrive through a webhook.

## Set it up

You'll need accounts with Supabase, Twilio, Make or Zapier, and a host for the app (Netlify or Vercel both work). Plan on about an hour.

### 1. Supabase

1. Create a project at supabase.com (pick the London region).
2. Open **SQL Editor** and run `supabase/migrations/0001_init.sql`, then `supabase/migrations/0002_grants.sql`. This creates the tables, security rules, access grants and default settings.
3. In **Project settings → API**, copy the Project URL, the `anon` key and the `service_role` key.
4. In **Authentication → URL configuration**, set the Site URL to your app's address.

### 2. Deploy the app

Import this repository into Netlify or Vercel and add the environment variables from `.env.example`. Start with `PUBLIC_APP_URL` and the three Supabase values. Then open the app and create your account. **The first person to sign up becomes the admin.** Once your team has joined, turn off new sign-ups in Supabase (**Authentication → Providers → Email**).

### 3. Twilio (calls, SMS and recordings)

1. Buy a UK number with voice and SMS. UK numbers need a regulatory bundle, which Twilio walks you through.
2. **Account → API keys**: create a Standard API key. Its SID and secret go into `TWILIO_API_KEY_SID` and `TWILIO_API_KEY_SECRET`.
3. **Voice → TwiML apps**: create an app with the Voice request URL `https://YOUR-APP/api/twilio/voice` (POST). Its SID goes into `TWILIO_TWIML_APP_SID`.
4. On your phone number, set **A call comes in** to `https://YOUR-APP/api/twilio/voice` and **A message comes in** to `https://YOUR-APP/api/twilio/sms` (both POST).
5. Add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_PHONE_NUMBER` (for example `+441171234567`).

Every call is recorded. Under UK law you need to tell people, for example in your privacy notice and with a short message at the start of calls.

### 4. Leads from Meta lead ads (and anywhere else)

Leads come in through one webhook: `POST https://YOUR-APP/api/webhooks/leads`. Authenticate with the header `x-webhook-secret: INBOUND_WEBHOOK_SECRET`, or add `?secret=INBOUND_WEBHOOK_SECRET` to the URL if your tool can't set headers.

For Facebook and Instagram lead forms, use Make (or Zapier):

1. Create a scenario with **Facebook Lead Ads → Watch New Leads**, and connect your Facebook account and Page.
2. Add **HTTP → Make a request**: URL as above, method POST, body type Raw, content type JSON.
3. Map the lead into the body, for example:
   `{"source":"meta","lead_id":"{{id}}","created_time":"{{created_time}}","name":"{{full_name}}","phone":"{{phone_number}}","email":"{{email}}","postcode":"{{post_code}}","campaign":"{{campaign_name}}","adset":"{{adset_name}}","ad":"{{ad_name}}","answers":{"Question":"{{answer}}"}}`
   Meta's own `field_data` list is accepted too. `lead_id` stops the same lead being added twice.

Any other source (a website form, Zapier) can post the same JSON. Without `"source": "meta"` the lead is shown as coming from a webhook.

### 5. Ad spend

On the Dashboard, click **Add or edit** under Ad spend and enter a date range, the campaign (plus ad set and ad if you want that detail) and the amount. The total is spread evenly over the days. Use the same names as your leads so the dashboard filters line up.

## How the dashboard counts things

- **Pickup**: an answered call lasting at least the pickup threshold (20 seconds by default, set in Settings), so voicemail doesn't count.
- **Response speed** and the **dial attempt** table cover leads you have to call out to. Inbound callers are picked up when they ring, so they're left out. Attempt *n* is eligible if attempts 1 to *n−1* were made and none was a pickup.
- **Booking follow-ups**: first contact is the pickup call. Follow-up *k* is the *k*-th outbound call after it, up to the booking. Leads moved to Lost or Unqualified drop out.
- **Bookings, shows and closes** count leads with an appointment, an attended appointment and a won deal. Appointment outcomes use each lead's latest appointment.
- **Cancellation recovery** looks at cancellations at least 28 days old (configurable). A lead counts as recovered if it rebooked within that window.
- **Cash** is the amount collected on won deals. **ROAS** is cash ÷ ad spend. Spend is matched by campaign, ad set and ad name, and pro-rated when the range starts or ends partway through a day.
- Everything is filtered by when the lead was created.

All the formulas live in `lib/metrics.ts`, and `lib/metrics.test.ts` tests them.

## Local development

```bash
npm install
npx supabase start          # needs Docker; prints local URLs and keys
cp .env.example .env.local  # fill in the local Supabase values
npm run seed:demo -- --email you@example.com --password choose-a-password   # optional sample data
npm run dev
```

`npm test` runs the metric tests. `npm run typecheck` and `npm run build` check the code.

## Data model

Eight core tables: `users`, `leads`, `calls`, `activities` (status changes, notes, SMS, follow-ups), `appointments`, `deals`, `ad_spend` and `integrations`. A one-row `settings` table holds company details and the pipeline configuration. Secrets never go in the database. The `integrations` table only records which environment variables hold them.
