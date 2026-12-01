# Trade Dialer

A CRM for trades businesses that brings in leads from Meta lead ads and calls to a Twilio number, moves them through a sales pipeline, lets you call and text them from the browser, records every conversation, and shows the sales dashboard GoHighLevel doesn't have.

| Page | What it does |
| --- | --- |
| Dashboard | Ad spend, cash, ROAS, the lead → pickup → booking → show → close funnel, response speed, dial attempts, booking follow-ups, appointment outcomes, cancellation recovery and closing, filtered by date range (start and end time), campaign, ad set and ad |
| Leads | Lead list with tabs, filters, search, sorting and bulk stage moves; full lead profile with calls, recordings, SMS, notes, appointments, deal and activity history; CSV import and manual entry |
| Pipeline | Drag-and-drop board and list view across New Leads, Follow-Up, Booked, Showed, Won, Lost and Unqualified, with job values |
| Integrations | Meta Ads, Twilio and the incoming webhook: URLs to paste, connection status, last sync and errors |
| Settings | Company details, pickup and recovery rules, pipeline stage names and colours, your account, and the team |

**Stack:** Next.js 15 (App Router) for the pages and API, Supabase for the database and logins, Twilio Voice and Messaging, and the Meta Graph API.

## Set it up

You'll need accounts with Supabase, Twilio, Meta for Developers, and a host for the app (Netlify or Vercel both work). Plan on about an hour.

### 1. Supabase

1. Create a project at supabase.com (pick the London region).
2. Open **SQL Editor**, paste in `supabase/migrations/0001_init.sql` and run it. This creates the tables, security rules and default settings.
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

### 4. Meta lead ads and ad spend

1. At developers.facebook.com, create a **Business** app and add the **Webhooks** product.
2. Subscribe the **Page** object to the `leadgen` field with the callback URL `https://YOUR-APP/api/webhooks/meta` and a verify token you choose (`META_VERIFY_TOKEN`). The app secret goes into `META_APP_SECRET`.
3. In Business Settings, create a **system user** with access to your Page and ad account. Generate a token with `leads_retrieval`, `pages_show_list`, `pages_manage_metadata`, `pages_read_engagement` and `ads_read`, and put it in `META_ACCESS_TOKEN`.
4. After deploying, press **Connect Facebook Page for leads** on the Integrations page. It subscribes every Page the system user manages to the `leadgen` webhook. Then check it with Meta's Lead Ads Testing Tool.
5. Set `META_AD_ACCOUNT_ID` (looks like `act_1234567890`). On the Integrations page, press **Sync** to pull the last 30 days of spend.
6. Keep spend up to date by calling `GET https://YOUR-APP/api/cron/meta-spend` every hour with the header `Authorization: Bearer CRON_SECRET`, for example from cron-job.org or your host's scheduler.

### 5. Other lead sources (optional)

Send JSON to `POST /api/webhooks/leads` with the header `x-webhook-secret: INBOUND_WEBHOOK_SECRET`. The Integrations page shows an example body.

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
