// The last screen: the moment someone sees their zakah. One job: give it.
// Every option shows at most: a headline, one supporting line, one button, one short note and
// one quiet link. Email and reminders sit behind "Not ready? Save it for later" (a sheet).
//
//   a  "Receipt"   : the amount first, like a calm receipt.
//   b  "Statement" : one sentence, "Your zakah this year is £X."
//   c  "Impact"    : what it does first ("2 orphans cared for, for a year"), amount second.
//
// config.js `endScreen` picks the live one; ?end=a|b|c (or the localhost switcher) overrides it.

export const END_SCREENS = { a: 'Receipt', b: 'Statement', c: 'Impact' };

// ctx: { result, m, href, perYear, confirmed, charity, custom, flags }
export function renderEnd(variant, ctx) {
  return (({ a: receipt, b: statement, c: impactFirst })[variant] || receipt)(ctx);
}

function orphanYears(amount, per) {
  return { full: Math.floor(amount / per), months: Math.floor(((amount % per) / per) * 12) };
}
// "sponsor 2 orphans in Gaza for a year" / "give an orphan in Gaza 6 months of care"
function impactPhrase(amount, per) {
  const { full, months } = orphanYears(amount, per);
  if (full) return `sponsor ${full === 1 ? 'an orphan' : `${full} orphans`} in Gaza for a year`;
  return `give an orphan in Gaza ${Math.max(months, 1)} month${months > 1 ? 's' : ''} of care`;
}

const give = (ctx, label) =>
  `<a class="btn donate-btn big give-amount" href="${ctx.href}" target="_blank" rel="noopener" data-amount="${ctx.result.zakahDue.toFixed(2)}" data-give>${label}</a>`;
// One short line, only while gifts aren't confirmed as zakah.
const note = (ctx) => (ctx.confirmed ? '' : `<p class="end-note">${ctx.custom ? 'Giving it as zakah? Check the charity accepts zakah.' : `Giving it as zakah? Check with ${ctx.charity} first.`}</p>`);
const later = '<button type="button" class="end-later" data-later>Not ready? Save it for later</button>';
const check = (ctx) => (ctx.flags ? `<a class="end-check" href="#result">${ctx.flags} worth checking</a>` : '');

// ---------- A: Receipt ----------
function receipt(ctx) {
  const { result, m, perYear } = ctx;
  return `<div class="end end-a">
    <p class="end-label">Your zakah this year</p>
    <p class="end-amount">${m(result.zakahDue)}</p>
    ${perYear ? `<p class="end-line">Enough to ${impactPhrase(result.zakahDue, perYear)}.</p>` : ''}
    ${check(ctx)}
    ${give(ctx, 'Give it now')}
    ${note(ctx)}
    ${later}
  </div>`;
}

// ---------- B: Statement ----------
function statement(ctx) {
  const { result, m, perYear } = ctx;
  return `<div class="end end-b">
    <h2 class="end-sentence">Your zakah this year is <span>${m(result.zakahDue)}</span>.</h2>
    ${perYear ? `<p class="end-line">That would ${impactPhrase(result.zakahDue, perYear)}.</p>` : ''}
    ${check(ctx)}
    ${give(ctx, `Give ${m(result.zakahDue)}`)}
    ${note(ctx)}
    ${later}
  </div>`;
}

// ---------- C: Impact ----------
function impactFirst(ctx) {
  const { result, m, perYear } = ctx;
  if (!perYear) return statement(ctx); // no impact figure for this fundraiser or currency
  const { full, months } = orphanYears(result.zakahDue, perYear);
  const headline = full
    ? `${full === 1 ? 'One orphan' : `${full} orphans`} in Gaza, cared for a whole year.`
    : `${Math.max(months, 1)} month${months > 1 ? 's' : ''} of care for an orphan in Gaza.`;
  return `<div class="end end-c">
    <h2 class="end-sentence">${headline}</h2>
    <p class="end-line">That's what your zakah of <b>${m(result.zakahDue)}</b> can do.</p>
    ${check(ctx)}
    ${give(ctx, `Give ${m(result.zakahDue)}`)}
    ${note(ctx)}
    ${later}
  </div>`;
}

// ---------- reminders: a calendar file, nothing stored on our side ----------
export function reminderFile(when, { amount, url }) {
  const d = new Date();
  if (when === 'tonight') { d.setHours(21, 0, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); }
  if (when === 'friday') { d.setDate(d.getDate() + (((5 - d.getDay()) + 7) % 7 || 7)); d.setHours(14, 0, 0, 0); }
  if (when === 'week') { d.setDate(d.getDate() + 7); d.setHours(19, 0, 0, 0); }
  const end = new Date(d.getTime() + 15 * 60000);
  const fmt = (x) => x.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zakah Assistant//EN', 'BEGIN:VEVENT',
    `UID:${Date.now()}@zakah-assistant`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(d)}`, `DTEND:${fmt(end)}`,
    `SUMMARY:Give my zakah${amount ? ` (${amount})` : ''}`,
    `DESCRIPTION:Your zakah is worked out. Give it here: ${url}`,
    `URL:${url}`,
    'BEGIN:VALARM', 'TRIGGER:-PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Give my zakah', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  return { ics, date: d };
}
