# ghostlight.

Diana's private roleplay ledger: muses, partners, their characters, relationships, plots, tales and their threads, all linked to each other. Styled after the hearthandhaunt tumblr theme.

Live at **https://thesweetsage.github.io/ghostlight/** once GitHub Pages is switched on (below).

## What's in it

- **i. dashboard**: a **replies due** calendar (each reply you owe shows as the character's round face on the day it's due; hover for the tale, thread and partner, click to open; overdue ones sit on today with a pink ring), your to-do list, replies you owe, tales waiting on partners, partners, muses and wanted plots.
- **reply pace and dates**: set "reply within" (same day, 1, 2, 3, 5 or 7 days) on a partner; a tale follows it unless you pick another pace on the tale. A reply is due the day they replied plus that pace; replies that arrive late at night count from the next day (the hour is in settings). "Reply by" on a tale (or a partner with no tale) sets your own date as soon as you pick it; it wins over the pace and clears when you reply (or with "clear date").
- **to-dos**: anything you need to do besides replying (a character sheet, a playlist, an OOC message). Link one to a partner, thread or muse if you like, and give it a due date if you want; it then shows on that partner's or thread's page too, and overdue ones turn pink. Ticked ones move to a "done" list you can show or clear.
- **ii. muses**: full profiles (stats, personality, biography, verses and AUs, HCs, playlists, mood board, writing samples) and each muse's relationships.
- **character sheets**: my muses and partners' characters share the same sheet: stats, personality, likes & dislikes, fears & habits, strengths & flaws, goals & secrets, biography, custom sections (each with its own title, text and optional pictures, e.g. a superhero persona; one-per-line text shows as bullet points, and short sections sit side by side), verses, HCs, playlists, mood board and writing samples. On a partner's character only what's filled in shows.
- **downloading a sheet**: every muse's and partner character's page has **download sheet: excel / word / pdf**. Excel is the same sheet as the template, filled in (edit it or send it on, then re-import); Word is a laid-out character sheet; PDF opens your browser's print window (choose Save as PDF).
- **Excel sheets**: **download blank sheet** (muses page or a partner's page) gives an Excel file with every field. Fill it in, then **import a muse sheet** (muses page), **import their character sheet** (partner page) or **update from a sheet** (on a muse's or character's own page, which updates that one directly) brings it in. If the name already exists you choose to update it or add a new one; updating keeps the pictures and anything the sheet leaves empty. Pictures are added in the app.
- **iii. partners**: tumblr handle (links to their blog) and discord handle (with a copy button), where you write now, stage, whose turn it is, their characters and your tales with them, **about them** (quick facts like pronouns, age, timezone, job and pets, plus free notes), preferences, OOC notes and their to-dos.
- **partners in bulk**: on the partners page, **blank partners sheet** gives an Excel file (one row per partner: name, tumblr, discord, where you write now, stage, whose turn, unsure fit, about them, preferences). **import partners** adds everyone new; anyone already there (same name or handle) only gets the details they're missing, never overwritten.
- **whose turn it is** is shared between a partner and their open tales: "I replied" / "they replied" (or adding a post to one of a tale's threads) on either one updates both, and the dashboard counts replies per partner.
- **relationships**: one of your muses opposite one of a partner's characters, in an AU, with its own playlist, mood board and HCs.
- **iv. plots**: the idea, genre and tropes, and who you're writing it with.
- **v. tales**: a tale is one whole story for a pairing (an AU of the same pair is its own tale). It has the partner, pairing, plot, stage (getting to know → plotting → character creation → starter → active → on hiatus → finished), whose turn it is, a description and a running "so far" summary. Tales are listed grouped by pairing.
- **threads**: each scene of a tale, from start to end, is a thread inside it (i., ii., iii. …), with its own name and short description. Open one to see its posts.
- **posts, word for word** (inside each thread): paste each post (yours and theirs) into the thread. They show as a timeline with the first line of each; click one to read it in full. *Italics*, **bold**, __underline__, ~~strike~~ and > quotes from Discord show as formatting. **read it all** shows the whole thread as one document, and it downloads as Word (.docx) or PDF; a tale page also downloads the whole tale, every thread in order (the PDF button opens your browser's print window: choose **Save as PDF**).
- **vi. settings**: Google Drive sync and backups.

Spotify and YouTube links play on the page. Mood board pictures are uploaded from your device.

## Where your data lives

Nothing you write is stored in this repository. Ghostlight saves in your browser as you go, and Drive sync copies it into a hidden app folder in your Google Drive so every device stays in step (the newest copy wins). Only the site's code is on GitHub.

## Switching on GitHub Pages (once)

1. In this repo on GitHub, open **Settings › Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**, branch **main**, folder **/ (root)**, and save.
3. After a minute or two the site is at https://thesweetsage.github.io/ghostlight/.

To install it like an app: open the site in Chrome on your phone or tablet and choose **Add to Home screen** / **Install app**.

## Setting up Google Drive sync (once, about 10 minutes)

Google needs a free "client ID" before a website can save to your Drive.

1. Go to https://console.cloud.google.com/ and create a new project called **Ghostlight**.
2. Open **APIs & Services › Library**, search for **Google Drive API** and click **Enable**.
3. Open **Google Auth Platform** (also shown as **OAuth consent screen**) and click **Get started**:
   - App name: `Ghostlight`, user support email: your Gmail.
   - Audience: **External**.
   - Contact email: your Gmail. Agree and create.
4. Still in Google Auth Platform, open **Audience** and, under **Test users**, add your own Gmail address.
5. Open **Clients › Create client**:
   - Application type: **Web application**, name: `Ghostlight`.
   - Under **Authorized JavaScript origins**, add `https://thesweetsage.github.io`.
   - Click **Create** and copy the **Client ID** (it ends in `.apps.googleusercontent.com`).
6. Open Ghostlight, go to **vi. settings**, paste the client ID and click **connect google drive**. Pick your account and allow access to Ghostlight's own app folder.

Do step 6 on each device. Google may show an "unverified app" notice because the app is only for you; click **Continue**.

Sign-ins last about an hour. After that, the sidebar says "tap to reconnect drive", and your next click reconnects it.

## Backups

**vi. settings › download backup** saves everything you've written as one `.json` file. **load a backup** brings one back. Pictures aren't in that file; they stay in the browser and in Drive.

## Files

- `index.html`: the page shell and sidebar.
- `css/style.css`: the look (colours `#121212`, `#ccc`, `#791613`; fonts Nightingale, Great Vibes, Roboto Condensed, Lobster, Carlito).
- `js/app.js`: pages, editor and actions.
- `js/store.js`: saving in the browser (IndexedDB), including pictures.
- `js/sync.js`: Google Drive sync.
- `js/seed.js`: the starting data (Evelyn, Pip, the plots wanted, the partners).
- `js/transcript.js`: thread posts, Discord formatting, and the Word and PDF downloads.
- `js/vendor/docx.js`: the docx library (MIT licence) that makes the Word files.
- `js/musesheet.js` and `js/vendor/exceljs.js` (ExcelJS, MIT licence): the character sheet template, filled sheets and import.
- `js/sheetdoc.js`: the Word character sheet.
- `fonts/nightingale.ttf`: Nightingale by Francis Studio, free for personal use.


## The writing desk and Claude

Every tale has a **writing desk** (✎ on the tale page): plan your reply while reading theirs, get an outline from Claude, write, have Claude check it, then copy it for Discord and save it to the thread. New posts also get canon suggestions for the tale's **book of canon**.

Claude works through your own Claude account, using a small connector you host for free on Cloudflare. The code is in `connector/worker.js`.

### One-time setup (about 10 minutes)

1. **Make a Cloudflare account** at dash.cloudflare.com (free).
2. **Create the database:** Storage & Databases → D1 → Create database → name it `ghostlight`.
3. **Create the worker:** Workers & Pages → Create → Start with Hello World → name it `ghostlight` → Deploy. Then Edit code, delete everything, paste the whole of `connector/worker.js`, and Deploy.
4. **Connect the database:** in the worker, Settings → Bindings → Add → D1 database. Variable name `DB`, database `ghostlight`. Save.
5. **Add the key:** Settings → Variables and Secrets → Add → type Secret, name `GHOSTLIGHT_KEY`, value: a long random password (at least 24 characters; a password manager can make one). Save and deploy.
6. **Tell Ghostlight:** Settings → claude connector. Address: your worker's address (shown at the top of the worker page, like `https://ghostlight.yourname.workers.dev`). Key: the same password. Save, then press *test it*.
7. **Tell Claude:** Ghostlight now shows the connector link. In Claude: Settings → Connectors → Add custom connector, name it Ghostlight, paste the link, Add.

### Using it

Press a Claude button on the desk (outline, check, or *ask claude to draft it* on a voice card), then in any Claude chat say **"check my ghostlight desk"**. Claude picks up everything waiting and sends the answers back; the desk updates by itself. Canon suggestions from new posts wait on the tale page until you add or skip them.

Keep the connector link private: anyone with it can read the jobs waiting on your desk.
