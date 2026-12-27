# Putting the planner online

`public/` is the website. `setup.sql` is its database. Your own planner, one folder up, is separate.

## 1. Database (Supabase)

1. **SQL Editor**: paste all of `setup.sql`, press **Run**. It ends with "Database is ready".
2. Add the guest list, one line per person, in a new query:

       insert into private.testers(email) values
         ('you@gmail.com'),
         ('friend@gmail.com');

   Only these Google addresses can make an account. Add more people later the same way.
3. **Project Settings > API Keys**: copy the **publishable** key into `public/config.js`, and add the contact address testers can write to. Never put a secret key there.

## 2. Website (Vercel)

Deploy only `app/public`, with no build step. From GitHub, set **Root Directory** to `app/public`. Deploying the whole repository would put your personal planner online.

## 3. Sign in with Google

1. In Supabase, open **Authentication > Sign In / Providers > Google** and copy the callback URL.
2. In Google Cloud, create a project and open **Google Auth Platform**. Fill in the app name and your email. Audience: **External**.
3. **Clients > Create client > Web application**:
   - Authorized JavaScript origins: your Vercel address, like `https://climb-planner.vercel.app`
   - Authorized redirect URIs: the callback URL from Supabase
4. Paste the Client ID and Client Secret into Supabase, turn Google on, and save. The secret goes nowhere else.
5. In **Authentication > URL Configuration**, set **Site URL** to your Vercel address with `/` at the end, and add the same address under **Redirect URLs**.
6. In **Authentication > Sign In / Providers > Email**, turn Email off. Google is the only way in.

## 4. Check it before inviting anyone

Sign in with two Google accounts on the list. Add a to-do and a photo in one, and make sure the other can't see them. Try an account that isn't on the list: it should be turned away. Sign in on a phone too.

If a link opened inside Instagram or another app won't sign in, open it in Chrome or Safari. Google blocks sign-in inside some apps.

## 5. The two-week test

In the SQL Editor:

- Who still opens it: `select * from private.test_report();`
- What they told you: `select at, body from public.feedback order by at desc;`

Taking someone off the guest list stops a new account, but doesn't close one they already have.

## Limits to know

- Supabase's free plan pauses a project after a week with no use, and keeps no automatic backups.
- It includes 500 MB of entries and 1 GB of photos. The app allows 100 photos a person.
- You can see testers' entries in the Supabase dashboard. The privacy notice says so. Don't open them unless a tester asks for help.
