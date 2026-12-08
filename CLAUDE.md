# Backyard Chess Club website

Source for https://www.backyardchessclub.com, a kids' chess club in the Orlando area.
The owner is Coach Kiani (kwalker@backyardchessclub.com). This file is the handoff from
the chats where the site was built, so read it before changing anything.

## The owner's rules (follow every time)

- **Ask before any visible change.** Headings, wording, layout, colours, new sections on existing
  pages: describe the change and get a yes first. Behind-the-scenes work (SEO tags, structured
  data, sitemap, speed, API code, bug fixes that don't change how a page looks) is fine without asking.
- Say "your child", never "your kid".
- Never put a comma before "and" (no Oxford comma, no comma before "and" joining clauses).
- Labels, titles and stat captions fit on one clean line. Don't cram extra detail in.
- In multi-sentence text on the site, put each sentence on its own line.
- Any card with a single destination is clickable anywhere on the card, site-wide.
- Clicking a nav tab lands the page scrolled past the top header.
- Keep replies short, confident and plain. Kiani often talks by voice from his phone.

## This repo is PUBLIC

Anyone can read it. Never commit family names, emails, phone numbers, host addresses, kids'
details, keys or anything from Stripe, QuickBooks or the database. Private data is read at
request time by the API using environment variables set in Vercel. Club addresses are only shared
with families after a free-lesson request or registration (host privacy).

## How the site works

- Plain static HTML pages, one folder per route (`index.html`, `clubs/`, `faq/`, `register/`,
  `shop/`, `leaderboard/`, `our-story/`, `results/`, `free-lesson/`, `thank-you/`).
  Page content and scripts live in each page's HTML; `assets/` holds JS, CSS and images.
  `tools/export.py` was a one-time migration script from the old design files. Edit the HTML directly.
- `api/` holds Vercel serverless functions (Node, no npm dependencies):
  - `checkout.js`: Stripe Checkout for the shop, Winter registration and camp. Prices come from
    `api/_catalog.json` and `api/_pricing.js`, never from the browser.
  - `coach.js`: coaches portal at `/coach` (emailed sign-in links, cookie `byc_coach`).
    Owner-only actions check the owner email.
  - `admin.js`: owner-only command centre at `/admin` (see below).
  - `account.js`, `free-lesson.js`, `track.js`, `standings.js`, `suite-check.js`, `popular.js`, `search-log.js`.
  - Files starting with `_` are shared helpers, not routes. `_db.js` talks to Neon Postgres over
    HTTP and creates tables on first use (`migrate()`).
- Emails and free-lesson rows go through a Google Apps Script web app (`FREE_LESSON_HOOK`).
- Site stats are first-party (`site_events` table). No cookies for visitors.
- Environment variables (set in Vercel, never in code): `DATABASE_URL`, `STRIPE_SECRET_KEY`,
  `FREE_LESSON_HOOK`, `FREE_LESSON_KEY`, `ADMIN_EMAILS` and a few roster settings.

## Owner command centre (`/admin`)

Private page for Kiani only. Sign-in is an emailed one-time link sent only to the owner email.
It shows students against the 700 goal, Stripe revenue, families to win back or check in with
(with a one-tap personal email draft from info@ in Gmail), clubs, website traffic and team items.
Family data comes live from Stripe and is cached in the `settings` table for 10 minutes.

## Publishing

- Pushing to `main` deploys to the live site on Vercel (team "Backyard Chess",
  project `backyard-chess-site`). Any other branch gets a preview URL instead.
- A GitHub Action (`.github/workflows/lichess.yml`) commits `assets/lichess-live.json` to `main`
  every hour. Always pull before pushing, or the push will be rejected.
- Before going live: test locally (`npx serve .` for pages; API code can be tested with
  PGlite through `_db._setTestDb`), check the page on a phone-width screen and check there's no
  sideways scrolling.
- Vercel can roll back to the previous version in seconds if something breaks.

## Brand

- Dark background `#07060A`, gold accent `#FFC83D` (hover `#FFE08A`), white text.
- Brand colours to keep: `#FFFFFF`, `#B5B5B5`, `#E1CCBE`, `#757263`, `#000000`.
- Fonts: Urbanist (headings) and Plus Jakarta Sans (body), from Google Fonts.

## Business facts the site depends on

- Weekly clubs in Winter Park (Mon), Audubon Park (Tue), Baldwin Park (Thu, two groups:
  Fischer and Magnus), Windermere (Thu) and Dr. Phillips (Sun). Groups are named after players.
- A session is $450 per child, with $55 off for each class missed. Sibling discount
  (5% 2nd child, 15% 3rd and up) applies to lessons only, never to club items or Suites.
- The first club day is free. Summer camp weeks are listed on `/register/camp`.
- The weekly in-person Swiss is called "tournament games", not "ladder".
- Contact: info@backyardchessclub.com and (407) 223-4466.

## Open items

- Branch `admin-command-centre` holds the `/admin` command centre. It is tested and built on a
  Vercel preview, and is waiting for Kiani's OK to merge into `main`.
- Consider making this GitHub repo private. Vercel Pro keeps deploying from a private repo.
