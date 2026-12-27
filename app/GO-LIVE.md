# Putting the planner online

`public/` is the website. `setup.sql` is its database. Your own planner, one folder up, is separate and isn't touched by any of this.

## 1. Database and sign-in (Supabase, free)

1. Create an account at supabase.com, then a new project. Pick the region nearest your testers (Mumbai for India).
2. Open **SQL Editor**, paste all of `setup.sql`, press **Run**. It ends by showing your invite code, which works for 20 people.
3. Open **Authentication > Sign In / Providers > Email** and turn **Confirm email** off. Until you do step 4 below, Supabase only sends emails to your own team.
4. Copy the project URL and the **publishable** key into `public/config.js`, and add the contact address testers can write to. Never put a secret key there.

## 2. Website (Vercel, free)

Deploy the `public` folder as a static site with no build step. Then, in Supabase, open **Authentication > URL Configuration** and set the Site URL to the address Vercel gave you.

## 3. Check it before inviting anyone

Create two accounts with two email addresses. Add a to-do and a photo in one, and make sure the other can't see them. Sign in on a phone too.

## 4. Forgotten passwords (worth doing before you invite people)

Emails to testers need your own email sender. In Supabase, open **Authentication > Emails > SMTP Settings** and enter one, such as a Gmail address with an app password. After that, "Forgot password?" works.

## 5. The two-week test

Send each friend: `https://YOUR-ADDRESS/?invite=YOUR-CODE`

In the SQL Editor:

- Who still opens it: `select * from private.test_report();`
- What they told you: `select at, body from public.feedback order by at desc;`
- More invites: `insert into private.invites values ('FRIENDS-2', 10);` (codes must be in capitals)

## Limits to know

- Supabase's free plan pauses a project after a week with no use, and keeps no automatic backups.
- It includes 500 MB of entries and 1 GB of photos. The app allows 100 photos a person.
- You can see testers' entries in the Supabase dashboard. The privacy notice says so. Don't open them unless a tester asks for help.
