# Zakah Assistant

A Ramadan lead generator for Wahaj's LaunchGood fundraiser for orphans in Gaza, run with Sabeel in partnership with Muslims in Need. People describe their wealth in plain words ("£5k savings, some gold and a pension"), check what the AI understood, see their zakah with every rule explained, and can have the breakdown emailed to them. A separate, unticked box lets them join a Ramadan mailing list. A donate button links to the fundraiser.

## How it works

```
public/                 static site (no build step)
  index.html, app.js    the page
  learn.html            "Learn more": every rule, where scholars differ, where gifts go
  js/zakat-engine.js    every Shariah rule, in one reviewable file (also used by the email function)
  config.js             fundraiser link, names, goal: edit this
netlify/functions/
  parse.mjs             /api/parse  : Claude turns the description into rows (extraction only)
  prices.mjs            /api/prices : live gold/silver spot prices and FX (free, keyless sources)
  email.mjs             /api/email  : sends the breakdown via Brevo; adds to list only with consent
test/                   engine tests: npm test
```

The AI never decides a ruling. It only fills in the table; the person checks and edits it; `zakat-engine.js` applies fixed rules. If the AI is down or no key is set, people can still fill the table by hand.

## Shariah rules applied

| Item | Treatment | Source |
|---|---|---|
| Nisab | 612.36g silver (default, NZF recommendation) or 87.48g gold, at live prices | NZF |
| Rate | 2.5% per lunar year (2.577% if a solar year is used) | |
| Hawl | Asked directly; if not complete, shows "not due yet" | NZF |
| Cash, bank, savings, cash ISA | 100% | NZF |
| Gold/silver investment (coins, bars) | 100% of pure metal content | All schools |
| Gold/silver jewellery worn | Counted by default (Hanafi, cautious); setting to exempt (Maliki, Shafi'i, Hanbali) | NZF |
| Shares held long term | 25% of market value (NZF proxy) or the person's own %; unknown intent counted at 100% until answered | NZF |
| Shares for trading | 100% | NZF |
| Defined-contribution pension | 25% of pot (NZF view: due even before access), or own %; note that scholars differ | NZF |
| Defined-benefit / state pension | 0% | NZF |
| Business stock and cash | 100% at sale value | NZF |
| Money owed to you | 100% if likely repaid; 0% if doubtful (pay when received) | NZF |
| Crypto | 100% of value on zakah date, with a note on the minority view | NZF |
| Property | Only if bought to resell; home and rental value 0% | NZF |
| Debts | Due within 12 months, or next 12 months of long-term instalments without interest; never a whole mortgage. Setting for the Shafi'i view (no deduction) | NZF |
| Personal items | Not counted (AI lists them as ignored) | |

Every result includes a disclaimer to consult a scholar, a note on the eight eligible recipient groups (Qur'an 9:60) and links to the sources. **Please have a scholar or your imam review `zakat-engine.js` and the page text before launch.**

Charity eligibility: the fundraiser (https://www.launchgood.com/v4/campaign/wahaj_c7__sabeel_fundraising_for_gaza_orphans) goes to Muslims in Need (charity no. 1158317) for orphans in Gaza, but as of 23 Nov 2026 the page says nothing about zakah. Orphans who are poor are eligible recipients, so the page and email tell zakah-payers to confirm with Muslims in Need first, or give as sadaqah. Once MiN confirms gifts via this page are ring-fenced as zakah, set `zakahConfirmed: true` in `config.js` and `FUNDRAISER_ZAKAH_CONFIRMED=true`.

## Set up (about 30 minutes)

1. **Fundraiser link:** put your fundraising page URL in `public/config.js` (`fundraiserUrl`) and in the `FUNDRAISER_URL` env var. Make sure the page lets donors choose Zakat.
2. **Netlify:** connect this GitHub repo at https://app.netlify.com ("Add new site" → "Import from Git"). No build settings needed; `netlify.toml` covers it.
3. **Claude API key:** create one at https://console.anthropic.com, add it as `ANTHROPIC_API_KEY`, and set a monthly spend limit there.
4. **Brevo:** create a free account, verify your sender address (or domain), create a list called "Ramadan 2027", and set `BREVO_API_KEY`, `SENDER_EMAIL`, `BREVO_LIST_ID`. For double opt-in (recommended), create a DOI template in Brevo and set `BREVO_DOI_TEMPLATE_ID`.
5. Set `SITE_URL` and `ORGANISER_NAME`, and your `privacyEmail` in `config.js`. Redeploy.
6. Optional: Cloudflare Turnstile keys to block bots from the email form.

All variables are listed in `.env.example`.

## Run locally

```
npm install
cp .env.example .env   # fill in what you have
node --env-file-if-exists=.env scripts/dev-server.mjs
# open http://localhost:8888
npm test
```

## Hosting and email options

| | Recommended | Alternatives |
|---|---|---|
| Hosting | **Netlify** free tier (static + functions, deploys from GitHub) | Vercel (move functions to `/api`), Cloudflare Pages + Functions |
| Email | **Brevo** free (300/day, transactional + lists + double opt-in, EU-based) | MailerLite (great newsletters, transactional is paid), Resend + a list tool, Mailchimp (pricier) |
| AI | Claude via the Anthropic API | none needed: manual entry still works |

## Design (December 2026)

Mobile first, in a "Night" theme: deep green-black, ivory text, gold for actions and for the
zakah amount (Instrument Serif headings, Inter text). The page works in three stages, one job per
screen on a phone:

1. **Welcome**: what it is, the scholar seal, the "verified by" line, **Begin** and **Learn more**.
2. **Questions**: one question at a time, with a progress bar, "I'm not sure" tips and big tap
   targets at the bottom of the screen. "Show my answers" brings back the whole conversation.
3. **Result**: the amount and what it can do for orphans, then the full breakdown, the editable
   answers, the email form and the giving scene.

On wider screens the welcome gets the hands photo beside it, and the result and answers sit side
by side. Everything from the old "About" section, plus the rules table above, is on
`public/learn.html` ("Learn more").

Placeholders in `config.js`, ready to fill in:

- `scholarReview`: the seal reads "Scholar review in progress" until `approved: true`, then shows
  the scholar's name. It never claims an approval that hasn't been given.
- `verifiedBy`: `{ name, logo, url }`. Until a name is set, the line reads "Follows National Zakat
  Foundation guidance".
- `freeTextEntry`: "Chat with me" (conversation mode, `netlify/functions/chat.mjs`). People describe
  everything in their own words and ask questions as they go; Claude gathers the facts and the
  engine applies the rules. Off until `ANTHROPIC_API_KEY` is set on Netlify; if the AI is
  unavailable it falls back to step by step. `CLAUDE_MODEL` switches the model.
- `emailEnabled`: shows the "Email me my breakdown" buttons. Off until Brevo is set up.
- `endScreen`: the result screen, `'a'` Receipt (live), `'b'` Statement or `'c'` Impact. Each shows
  one headline, one line, one Give button, one note and "Not ready? Save it for later" (email or a
  calendar reminder). On localhost a switcher at the bottom flips between them, and
  "Jump to result" fills in sample answers. Locally, emails are previewed at `/__email-preview`
  instead of being sent.

## The chat (added 23 Nov 2026)

`public/js/chat.js` asks one question at a time (cash, gold, silver, shares, pension, crypto,
business, money owed, property, debts, zakah already given, hawl), with an "I'm not sure" tip on
each figure. It works without AI. If someone types a whole description, it goes to `/api/parse`,
and the chat then asks only the follow-up questions the engine needs. The detailed table below
the chat stays as the editable "details" view. All rulings still come from `zakat-engine.js`.

New engine options: `ownershipPercent` on any row (joint accounts, part-owned businesses, money
held for others), gold estimated from pieces (`piece`, `count`) when the weight is unknown,
assumed karat (22ct jewellery, 24ct coins) with a flag, `business_due` debts, `personalUse`
items, settings `alreadyPaid` and `pensionView` (`nzf` or `on_access`).

## Hands photo

`public/img/hands.jpg` is Pexels photo 7592365 by Varun Kumar Gaba (Pexels licence: free for
commercial use, no attribution required), cropped to the hand. Source:
https://www.pexels.com/photo/7592365/. `scripts/fetch-hands.mjs` only downloads a fallback
photo if that file is ever missing. The coin face is `public/img/coin.webp`, cut from Pexels photo
1350463 by Hasan Albari (same free licence). `handsLanding` in `config.js` is the coin's landing spot.

## Short personal links

`?link=` sends the donate buttons to any fundraiser on the allowed sites. A LaunchGood page only
needs its path: `https://gazadonocalc.netlify.app/?link=v4/campaign/my_fundraiser&n=Aisha`.
A full link also works (`?link=https://www.justgiving.com/page/x`), and `http://` is upgraded to
https. Links to other sites are refused. `n` (name) and `t` (cause) are optional. `?f=` still works.

## Young Givers Hub (demo, added 14 Dec 2026)

`public/hub/index.html` is a self-contained, clickable demo of a fundraising hub for kids aged 7 to 16: milestone journey, prizes, wins wall, leaderboard, clans and a Sabeelites area. It is served at `/hub/` on the same site. All people, schools and totals in it are sample data, nothing is saved, and it uses none of the functions above. Making it real needs logins, a database, sign-ups from the parents' form, and an hourly read of each kid's LaunchGood total.
