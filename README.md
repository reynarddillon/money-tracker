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

These need a server. Supabase gives you one for free, and it's yours alone. Setting it up takes about five minutes, once. **[Set it up, step by step](docs/cloud.md)**. The same page covers sharing a book with family, changing a password, and deleting your account.

## Android app

Most people only need the APK from [Releases](../../releases/latest). To build it yourself, follow **[Build the Android app](docs/android.md)**.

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
| `docs/` | Guides for cloud sync and for building the Android app |
| `tests/` | Tests for the maths, currencies, language, saving, sync, receipts, and files |

## Credits and license

[MIT](LICENSE). The Special Gothic typeface is under the SIL Open Font License (`fonts/OFL.txt`). Icons are from [Lucide](https://lucide.dev), ISC license. The Android app uses Capacitor (MIT license) and Google ML Kit.

Built-in rates, for when there's no internet yet: [Czech National Bank](https://www.cnb.cz/en/financial_markets/foreign_exchange_market/exchange_rate_fixing/daily.txt), 23 December 2026. For VND, TWD, SAR, and AED: [Rates By Exchange Rate API](https://www.exchangerate-api.com), 28 December 2026.
