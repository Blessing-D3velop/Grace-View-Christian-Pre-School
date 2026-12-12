# Graceview Christian Pre-School: dashboard setup (about 10 minutes)

## 1. Supabase (database + file storage)
1. Create a new project at supabase.com (any name, pick a region close to South Africa).
2. Open **SQL Editor > New query**, paste the whole of `graceview-supabase-setup.sql`, press **Run**.
   It creates the tables, a public `media` storage bucket (photos and videos, 50 MB per file) and
   fills everything with the content that is on the website today. Safe to run twice.
3. Go to **Project Settings > API** and copy:
   - the **Project URL** (looks like `https://abcdxyz.supabase.co`)
   - the **service_role** key (the long one that starts with `eyJ...`; if your dashboard only shows
     the new "Secret key" `sb_secret_...`, that works too).
   Keep the key private. Do not paste it into any file.

## 2. Vercel (environment variables)
In your Vercel project open **Settings > Environment Variables** and add these four
(tick Production, Preview and Development):

| Name | Value |
|---|---|
| `SUPABASE_URL` | the Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | the service_role key |
| `ADMIN_EMAIL` | the email Joyce will log in with |
| `ADMIN_PASSWORD` | a strong password |

## 3. Deploy
Copy these files into your GitHub repo (replace the old ones), commit and push. Vercel deploys by itself.
If you added the variables after a deploy, press **Redeploy** once so they are picked up.

## 4. Use it
Go to `https://www.graceviewpreschool.online/admin`, log in, and everything on the site can be edited.
Changes appear on the website within about a minute.

## Good to know
- **Videos:** up to 50 MB each (Supabase free plan limit). MP4 plays everywhere. iPhone videos can be
  large: send them through WhatsApp first (it shrinks them) or set the iPhone camera to "Most Compatible".
- **Photos** are shrunk automatically in the browser before upload to save storage.
- The 10 original gallery photos are in the dashboard too, so they can be hidden, reordered or deleted.
- The contact form now saves each enquiry in the dashboard **and** still opens WhatsApp.
- To change the admin password later: change `ADMIN_PASSWORD` in Vercel and redeploy (this also logs everyone out).
