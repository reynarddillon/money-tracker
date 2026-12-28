# Cloud backup, sync, and sharing

These need a server. Supabase gives you one for free, and it's yours alone. Setting it up takes about five minutes, once:

1. Make a project at [supabase.com](https://supabase.com/dashboard). For Indonesia, pick the region Southeast Asia (Singapore). The app doesn't need the database password.
2. Open **SQL Editor**, paste everything from [`server/skema.sql`](../server/skema.sql), and press **Run**. Supabase may ask if you're sure, because the file contains `delete`. Those lines only clear out deleted books and old invite codes, so go ahead.
3. Open **Authentication, Sign In / Providers, Email** and turn off **Confirm email**. Do this before you make your first account.
4. Press **Connect** at the top of the project. Copy the project URL and the publishable key into [`js/server.js`](../js/server.js), then build the Android app. Or type them in the app, under **Settings, Set up cloud sync**.

The URL and the publishable key may be seen by others. Your password and the rules in `server/skema.sql` protect your data. Never use the secret key (`sb_secret_…`) here.

Then create an account in **Settings, Cloud and sharing**, and sign in with it on your other devices. From then on every change is backed up a moment after you make it. Other devices that have the app open show it within about 15 seconds. Without internet everything keeps working, and changes are sent later. If two devices change the same transaction, the newest change wins.

**Share with family.** Choose **New book, Shared**. A book has its own wallets, transactions, and plans. The invite code works for two days. The others choose **New book, Join** and type it. Up to 20 people can use one book, and each transaction shows who added it.

Good to know:

- Supabase pauses a free project that is hardly used for a week. It emails you first. Your devices keep working, and you can wake the project up at supabase.com for up to a year.
- When everyone has an account, turn off **Allow new users to sign up** on the same page as in step 3.
- There is no password reset by email. Change it on a device that is still signed in, or run this in the SQL Editor:
  ```sql
  update auth.users set encrypted_password = extensions.crypt('new password', extensions.gen_salt('bf')) where email = 'you@example.com';
  ```
- To delete your account, open **Settings**, tap your email, then **Delete account**. Its backup is deleted too. Shared books stay for the others in them.
- After updating the app, run `server/skema.sql` again. It keeps your data.
- If you publish your own copy, leave `js/server.js` empty. With your URL and key in it, anyone who finds the page can make an account on your server.
