# Money Tracker

[![tests](../../actions/workflows/tests.yml/badge.svg)](../../actions/workflows/tests.yml)

A daily money log that works offline and keeps your data on your own device. It runs in the browser and as an Android app, in English and Indonesian.

**[Try it with sample data](https://reynarddillon.github.io/money-tracker/#contoh)** | [Download for Android](../../releases/latest) | [How it's built](#how-its-built)

![Home on a laptop, a scanned receipt on a phone in dark mode, and bills and savings goals on a phone](gambar/tampilan.png)

- **Quick to use.** Type an amount and tap a category. Or write `coffee 18k`, and both fill in by themselves.
- **One number to follow.** "Safe to spend today" is worked out from your budget or balance, the bills still to come, and the days left.
- **A statement like your bank's.** Every transaction with a running balance, search, filters, and a calendar of your spending.
- **A look ahead.** Bills, savings goals, debts, cash flow, net worth, and a forecast.
- **30 currencies.** Foreign wallets, spending abroad, and live rates.
- **Your data stays yours.** No ads, no tracking, and no account needed. Export to Excel, PDF, or CSV, and import a CSV from your bank.
- **Sync and share if you want to.** Backup, several devices, and shared books for a family, on a free server of your own.
- **More on Android.** Receipt scanning, reminders, a home screen widget, and a fingerprint lock.

![The spending calendar, the settings in Indonesian, and the home screen widget in light and dark](gambar/kalender-widget.png)

## Open it

**In the browser.** Open [the app](https://reynarddillon.github.io/money-tracker/). On a phone, choose "Add to Home screen" in the browser menu. After the first visit it also opens without internet.

**Android app.** Download `Money-Tracker.apk` from [Releases](../../releases/latest) and open it. It works on Android 8 and newer, and it's the only version with receipt scanning, reminders, a home screen widget, and an app lock.

**From this folder.** Download the code and double-click `index.html`. There is nothing to install.

To host your own copy, fork this repository, then open **Settings, Pages** on GitHub and pick the `main` branch and the root folder. Any other static host works too.

## Use it

1. Press **Add** (on a laptop, the `N` key).
2. Type the amount, or tap the banknotes next to the keypad.
3. Tap the category. That saves it.

Faster still: type `coffee 18k` in the note box. The amount and category fill in by themselves. Things you buy often show up on Home under "Add again", one tap each.

**Safe to spend today** is what's left of this month's budget divided by the days left. Without a budget it uses your balance minus the bills that are coming. Tap the number to see how it was worked out.

**Scan a receipt** (Android app). Tap the frame next to the note box and point the camera at the receipt. The total, shop, date, and a suggested category fill in. Check the amount, then tap the category to save. The photo is read on the phone and deleted right after. The first time, Google's scanner may still have to download. Until then, "Take a photo instead" works.

Check the amount because no scanner is always right. On 394 real receipts from Indonesia and Malaysia it picked the right total on 393 when every letter was read correctly, and on about 9 in 10 when 3% of the letters were misread.

## Plans

- **Bills and repeats.** Rent, subscriptions, an allowance. Change "Once" to "Every month" while adding, or add them here. Each one is added on its date by itself, or waits until you press Paid.
- **Savings goals.** Set an amount, and a date if you like. You'll see how much to put aside each month, or when you'll get there at this pace.
- **Debts.** What you owe and what others owe you. Borrowing and paying back never count as income or spending.

In the Android app, **Settings, Reminders** warns you the day before a bill or debt is due and on the day itself. It can also nudge you in the evening, only on days when you haven't added anything.

## Statement

Every transaction with a running balance, for a day, a week, a month, a year, or any dates you pick. In a month, the calendar button at the top shows it day by day: the darker the square, the more you spent, and the most expensive day is red. Tap a day to see what's in it.

## Reports

- **Spending.** Where the money went in any period, with your categories ranked.
- **Cash flow.** What came in, what went out, and what was left.
- **Net worth.** Everything you have, minus what you owe, and how that changed.
- **Forecast.** Where this month is likely to end, and your balance over the next months. It's an estimate, so it's shown as a range, and it gets better with a few months of entries.

## Wallets and currencies

Add as many wallets as you like: cash, bank, e-wallet, credit card, savings, investment, or business. Savings and investments stay out of your daily limit. Business spending stays out of your own budget.

There are 30 currencies. A wallet can hold a foreign one, and you can type any purchase in one: tap the currency next to the amount. A transaction keeps the rate from the moment you added it. Foreign wallets follow the latest rate.

Rates are looked up only when you have foreign money in your book: when you open the app, then every five minutes while it's open. They come from [fxratesapi.com](https://fxratesapi.com), or else [CoinGecko](https://www.coingecko.com) or [Rates By Exchange Rate API](https://www.exchangerate-api.com). Without internet the last known rate is used. These are market rates, so your bank's will differ a little.

To change the app's own currency, open **Settings, Currency**:

- **Convert them** shows your amounts in the new currency at the rate you confirm. The originals are kept, so switching back gives the exact same numbers.
- **Keep the numbers** is for when the wrong currency was picked at the start.

## Cloud backup, sync, and sharing

These need a server. Supabase gives you one for free, and it's yours alone. Setting it up takes about five minutes, once:

1. Make a project at [supabase.com](https://supabase.com/dashboard). For Indonesia, pick the region Southeast Asia (Singapore). The app doesn't need the database password.
2. Open **SQL Editor**, paste everything from `server/skema.sql`, and press **Run**. Supabase may ask if you're sure, because the file contains `delete`. Those lines only clear out deleted books and old invite codes, so go ahead.
3. Open **Authentication, Sign In / Providers, Email** and turn off **Confirm email**. Do this before you make your first account.
4. Press **Connect** at the top of the project. Copy the project URL and the publishable key into `js/server.js`, then build the Android app. Or type them in the app, under **Settings, Set up cloud sync**.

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

## Android app

### Install the tools, once

For Arch Linux. Together they're about 700 MB to download.

1. Java and Node.js.
   ```
   sudo pacman -S --needed jdk21-openjdk nodejs npm
   ```
2. Google's command-line tools.
   ```
   mkdir -p ~/Android/Sdk/cmdline-tools && cd ~/Android/Sdk/cmdline-tools
   curl -O https://dl.google.com/android/repository/commandlinetools-linux-17093898_latest.zip
   unzip commandlinetools-linux-17093898_latest.zip && mv cmdline-tools latest
   ```
3. The Android parts. Installing them means agreeing to [Google's SDK terms](https://developer.android.com/studio/terms). A warning that `sdkmanager` is deprecated is fine.
   ```
   ~/Android/Sdk/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-37.0" "build-tools;36.0.0"
   ```

### Build and install

```
apk/bangun.sh
```

This makes `Money-Tracker.apk` in this folder, for Android 8 and newer. The first time it downloads about 700 MB, so use Wi-Fi. After that it takes a minute or two.

- **With a USB cable.** On the phone, turn on USB debugging in Developer options. Connect it and run `apk/bangun.sh --pasang`.
- **Without a cable.** Send the APK to the phone and open it. Android asks once if you allow installing from there.

After changing the app, run the same command again. The new version installs over the old one and keeps your data.

**Keep a copy of `apk/kunci/` somewhere safe.** It holds the key that signs the app. Without it a new version can't replace the installed one, and you'd have to back up, remove the app, and install it again.

During 2027 Android starts asking for a verified developer when you install an APK from outside a store. [Installing with a USB cable stays possible](https://developer.android.com/developer-verification/guides/faq) without that.

### Home screen widget and app lock

**Widget.** In the app, open **Settings, This phone, Home screen widget**. Or touch and hold the home screen and choose Widgets. It shows today's number, with Add and Scan one tap away. The number stays right for five weeks without opening the app, and it's hidden when you hide amounts or turn on the app lock. Make the widget one row high for a slim strip. Holding the app's icon also gives you Add and Scan.

**App lock.** In **Settings, This phone, App lock**. The app then opens with your fingerprint, face, or the phone's own PIN, and its contents don't show in the list of recent apps. After a minute away it locks again. There's no separate password to forget.

## Language

English and Indonesian. A new install follows the device. To change it, open **Settings, Appearance**, or pick it on the first screen. Reports, reminders, the widget, and the names of the built-in categories follow along. Names and notes you typed yourself stay as they are. In both languages you can type notes in English or Indonesian, like `kopi 18rb` or `coffee 18k`.

## Light, dark, and themes

The sun or moon button on Home switches between light and dark. The full choice is in **Settings, Appearance**: Auto follows your device, Light and Dark stay as they are.

The eight wallets below it are the themes: Leather, Saddle, Denim, Batik, Canvas, Oxblood, Blush, and Lilac. Each one works in light and dark.

## Your data and privacy

There are no ads or analytics, and you don't need an account.

Without an account, each device has its own log, and clearing browser data or removing the app also clears the log. **Settings, Back up** saves everything in one file. **Restore backup** adds that file to what's already there, on any device.

What leaves the device:

- Requests for exchange rates, with nothing about you in them.
- Your books, only if you set up cloud sync, and only to your own server.
- In the Android app, a copy for your own Google account, but only if backup is turned on in the phone's settings. [Android makes it by itself](https://developer.android.com/identity/data/autobackup) for most apps, and from Android 9 on it's encrypted with your screen lock.
- In the Android app, Google's scanner sends [usage statistics](https://developers.google.com/ml-kit/android-data-disclosure) such as the phone model and how long a scan took. [The photo and the text in it are not sent](https://developers.google.com/ml-kit/terms).

**Download report** makes an Excel file (statement, summary, and monthly totals), a PDF, or a CSV. **Import CSV** reads files from this app, other trackers, and bank statements that have a date and an amount, or debit and credit. Importing the same file twice does not create duplicates.

Opened as a page in Claude, the log is kept in the Claude account of whoever opens it and is the same on all their devices. Cloud books, live rates, and the Android features aren't available there.

## How it's built

The web app is plain HTML, CSS, and JavaScript. There is no framework, no build step, and no dependency, and the whole app is about 200 KB to download. Node.js is only needed for the tests and the Android build.

- **Amounts are stored once,** in the currency you started with. Any other currency is only a way of showing them, so switching and switching back gives the exact same numbers.
- **The logic doesn't touch the screen.** Balances, forecasts, sync, file export, and receipt reading are separate modules that run in Node.js. They have 171 tests. Run them with `node --test`.
- **Sync works offline first.** Every change is saved on the device, then sent as small rows. If two devices change the same row, the newest wins, even when a device's clock is wrong. The tests run it with several devices, lost connections, and lost replies, and can run against a real server too.
- **The database trusts nobody.** The tables sit in a private schema with row level security on. The only way in is nine functions, and each one checks who is calling.
- **Files are written by hand.** Excel and PDF export need no library.
- **Android** is the same web app inside [Capacitor](https://capacitorjs.com), with the widget and the app lock written in Java.

The code comments and most file names are in Indonesian. This is where things are:

| File | What it does |
|---|---|
| `index.html`, `gaya.css` | Page frame and styles, including the colours of every theme |
| `js/bahasa.js` | The Indonesian words |
| `js/uang.js`, `kurs.js` | Currencies: reading and writing amounts, banknotes, live rates |
| `js/inti.js`, `ramal.js` | The maths: balances, statement, periods, daily limit, goals, debts, net worth, forecast |
| `js/simpan.js` | Saving on the device or in the Claude account |
| `js/sinkron.js`, `buku.js`, `server.js` | Cloud sync, accounts, and shared books, and the address of your server |
| `js/berkas.js` | Excel, PDF, CSV, and backups |
| `js/layar.js`, `laporan.js`, `grafik.js`, `rencana.js`, `catat.js`, `atur.js` | The screens |
| `js/app.js` | Ties it together: moving between screens and buttons |
| `js/tema.js`, `alat.js`, `dompet.js`, `ikon.js`, `contoh.js` | Themes, display helpers, the wallet drawing, icons, sample data |
| `js/struk.js`, `ingat.js`, `hp.js` | Android only: reading receipts, reminders, the widget's numbers, and phone features |
| `apk/` | Turns the files above into that app, with Capacitor |
| `server/skema.sql` | The tables and rules for your Supabase project |
| `sw.js`, `manifest.webmanifest` | Lets the browser version install and open without internet |
| `tests/` | Tests for the maths, currencies, language, saving, sync, receipts, and files |

## Credits and license

[MIT](LICENSE). The Special Gothic typeface is under the SIL Open Font License (`fonts/OFL.txt`). Icons are from [Lucide](https://lucide.dev), ISC license. The Android app uses Capacitor (MIT license) and Google ML Kit.

Built-in rates, for when there's no internet yet: [Czech National Bank](https://www.cnb.cz/en/financial_markets/foreign_exchange_market/exchange_rate_fixing/daily.txt), 23 December 2026. For VND, TWD, SAR, and AED: [Rates By Exchange Rate API](https://www.exchangerate-api.com), 28 December 2026.
