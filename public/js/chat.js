// The chat: asks one short question at a time, explains how to find each figure, and fills
// the same rows the detailed table uses. All the rulings still come from zakat-engine.js.
//
// It works without AI. If someone types a whole description instead, it is sent to
// /api/parse (AI) and the chat then asks only the follow-up questions the engine raises.

import { formatMoney, NISAB_GRAMS, GOLD_PIECE_GRAMS } from './zakat-engine.js';

// "5k", "£5,000", "about 2.5k", "2,5k", "1.2m", "none" -> number. Anything else -> null, so
// the chat asks again instead of guessing from a stray digit in a sentence.
const FILLER = /\b(about|around|roughly|approx(?:imately)?|maybe|probably|like|circa|just|under|over|nearly|almost|only|at least|at most|or so|less than|more than|i|i'?ve|i have|have|has|got|it'?s|its|is|was|my|in|on|the|a|an|of|all|total|altogether|together|worth|pounds?|quid|gbp|usd|eur|dollars?|euros?|sterling|cash|savings|bank|accounts?|current|isa)\b/g;
export function parseMoney(text) {
  let t = String(text).toLowerCase().trim();
  if (isUnsure(t)) return null;
  if (/^(no|none|nothing|nil|zero|n\/a|nope|nah|na)\b/.test(t)) return 0;
  t = t
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2') // 2,500 -> 2500 (thousands)
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2') // 1,250,000
    .replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2') // 2,5k -> 2.5k (decimal comma)
    .replace(/[£$€~≈]/g, ' ')
    .replace(/(\d)\s*-?ish\b/g, '$1')
    .replace(FILLER, ' ')
    .replace(/[.,!?]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const m = t.match(/^(\d+(?:\.\d+)?)\s*(k|m|mil|thousand|million|grand)?$/);
  if (!m) return null;
  let n = Number(m[1]);
  const unit = m[2];
  if (unit === 'k' || unit === 'thousand' || unit === 'grand') n *= 1000;
  if (unit === 'm' || unit === 'mil' || unit === 'million') n *= 1e6;
  return Math.round(n * 100) / 100;
}

// Weight in grams: "40", "40g", "1.2kg", "2 oz", "5 tola".
export function parseGrams(text) {
  const t = String(text).toLowerCase().replace(/,/g, '').trim();
  if (isUnsure(t)) return null;
  if (/^(no|none|nothing|zero)\b/.test(t)) return 0;
  const m = t.replace(/\b(about|around|roughly|approx(?:imately)?|maybe|nearly|almost|just|under|over)\b/g, ' ').trim()
    .match(/^(\d+(?:\.\d+)?)\s*(g|gm|gms|grams?|grammes?|kg|kilos?|oz|ounces?|tolas?|tola)?\.?$/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2] || 'g';
  const f = /^k/.test(unit) ? 1000 : /^(oz|ounce)/.test(unit) ? 31.1035 : /^tola/.test(unit) ? 11.664 : 1;
  return Math.round(n * f * 100) / 100;
}

// Karat: "22", "22ct", "22k", "18 carat", or a hallmark like 916 / 750 / 375.
// Returns the karat, 0 for "not sure", or null if it wasn't understood.
const KARATS = [24, 22, 21, 18, 14, 10, 9];
const HALLMARKS = { 999: 24, 990: 24, 916: 22, 875: 21, 750: 18, 585: 14, 417: 10, 375: 9 };
export function parseKarat(text) {
  const t = String(text).toLowerCase().replace(/\s+/g, ' ').trim();
  if (t === '?' || isUnsure(t)) return 0;
  const m = t.replace(/\bgold\b/g, '').trim().match(/^(\d{1,3})\s*(ct|kt|k|c|carats?|karats?|caratt?)?\.?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (HALLMARKS[n]) return HALLMARKS[n];
  return KARATS.includes(n) ? n : null;
}

// Yes / no, strictly: anything else is asked again.
export const YES = /^(y|ya|yes|yeah|yea|yep|yup|yh|sure|i do|i have|i did|correct|some|ok|okay|definitely)\b/i;
// "half", "a third", "50", "50%", "all of it" -> percent (1-100), or null.
export function parsePercent(text) {
  const t = String(text).toLowerCase().replace(/%|percent|per cent/g, '').trim();
  if (/^(all|all of it|everything|the whole (thing|lot)|100|whole)$/.test(t)) return 100;
  if (/^(a |one )?half$/.test(t)) return 50;
  if (/^(a |one )?third$/.test(t)) return 33.3;
  if (/^(a |one )?quarter$/.test(t)) return 25;
  const m = t.match(/^(\d+(?:\.\d+)?)$/);
  const n = m ? Number(m[1]) : null;
  return n > 0 && n <= 100 ? n : null;
}

export const NO = /^(n|no|nope|nah|none|nothing|not really|not yet|i don'?t|i haven'?t|i didn'?t|dont|never)\b/i;

export const isUnsure = (t) => /(no idea|not sure|unsure|don'?t know|dunno|no clue|idk|help)/i.test(String(t));

// "2 bangles and a necklace" -> [{piece:'bangle', count:2}, {piece:'necklace', count:1}]
export function parsePieces(text) {
  const words = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, pair: 1, couple: 2, few: 3 };
  const alias = { rings: 'ring', ring: 'ring', earring: 'earrings', earrings: 'earrings', chain: 'chain', chains: 'chain', bracelet: 'bracelet', bracelets: 'bracelet', bangle: 'bangle', bangles: 'bangle', kara: 'bangle', necklace: 'necklace', necklaces: 'necklace', set: 'set', sets: 'set', coin: 'coin', coins: 'coin', sovereign: 'coin', sovereigns: 'coin' };
  const out = {};
  const re = /(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|pair|couple|few)?\s*(?:of\s+)?(?:gold\s+|small\s+|thin\s+|big\s+|heavy\s+|wedding\s+)*(rings?|earrings?|chains?|bracelets?|bangles?|kara|necklaces?|sets?|coins?|sovereigns?)\b/gi;
  for (const m of String(text).matchAll(re)) {
    const raw = (m[1] || '1').toLowerCase();
    const count = Number(raw) || words[raw] || 1;
    const piece = alias[m[2].toLowerCase()];
    out[piece] = (out[piece] || 0) + count;
  }
  return Object.entries(out).map(([piece, count]) => ({ piece, count }));
}

// The gold question's answer: weight (grams), value (money), or unclear.
// A bare number is unclear: we ask whether it's grams or pounds rather than guess.
export function goldAnswer(text) {
  const t = String(text).toLowerCase().trim();
  if (t === 'weight') return { kind: 'grams', n: null };
  if (t === 'value') return { kind: 'money', n: null };
  if (t === 'none' || isUnsure(t) || /^no\b/.test(t)) return { kind: 'pieces', n: null };
  // "22ct" / "18 carat" tells us the purity, not the weight or value.
  if (/^\d{1,2}\s*(ct|kt|carats?|karats?)(\s*gold)?$/.test(t)) return { kind: 'karat', n: parseKarat(t) };
  // "22k" on its own could be 22 karat or 22,000: ask.
  const kOnly = t.match(/^(9|10|14|18|21|22|24)\s*k(\s*gold)?$/);
  if (kOnly) return { kind: 'karatOrMoney', n: Number(kOnly[1]) };
  if (parsePieces(t).length && !/\d\s*(g|gm|grams?)\b|[£$€]/.test(t)) return { kind: 'pieces', n: null, text: t };
  if (/\d\s*(g|gm|gms|grams?|grammes?|kg|oz|tolas?)\b|\bweigh|\bgrams?\b/.test(t)) {
    if (!/\d/.test(t)) return { kind: 'grams', n: null };
    const g = parseGrams(t.replace(/\b(it'?s|it|weighs?|weight|is|of|gold)\b/g, ' ').replace(/\s+/g, ' ').trim());
    return g ? { kind: 'grams', n: g } : { kind: 'unclear', n: null };
  }
  if (/[£$€]|\bpounds?\b|\bquid\b|\bgbp\b|\d\s*k\b|\bworth\b|\bvalue\b|\bcost\b/.test(t)) {
    if (!/\d/.test(t)) return { kind: 'money', n: null };
    const n = parseMoney(t.replace(/\b(value|cost|costs)\b/g, ' '));
    return n ? { kind: 'money', n } : { kind: 'unclear', n: null };
  }
  const n = parseMoney(t);
  if (n) return { kind: 'ambiguous', n };
  return { kind: 'unclear', n: null };
}

export function startChat({ root, state, newId, onChange, onDone, parseText, chatTurn, freeText = true }) {
  const log = root.querySelector('.chat-log');
  const form = root.querySelector('.chat-form');
  const input = root.querySelector('.chat-input');
  const chipsEl = root.querySelector('.chat-chips');
  const cur = () => state.settings.currency;
  const m = (v) => formatMoney(v, cur()).replace(/\.00$/, '');
  const curName = () => ({ GBP: 'pounds', USD: 'dollars', EUR: 'euros', CAD: 'dollars', AUD: 'dollars' })[cur()] || cur();
  let handler = null; // what to do with the next typed answer
  let queue = []; // steps still to ask
  let busy = false;
  let total = 0; // steps in this run, for the progress bar
  const bar = root.querySelector('.chat-progress span');
  const progress = (f) => { if (bar) bar.style.width = `${Math.round(Math.min(Math.max(f, 0), 1) * 100)}%`; };

  // ---------- output ----------
  // Each answer starts a fresh screen: earlier messages are marked "past" (hidden on the
  // page, shown again with "Show my answers"), so only the current question is in view.
  function bubble(html, who = 'bot', extraClass = '') {
    if (who === 'me') log.querySelectorAll('.msg:not(.past)').forEach((el) => el.classList.add('past'));
    const b = document.createElement('div');
    b.className = `msg ${who} ${extraClass}`.trim();
    b.innerHTML = html;
    log.appendChild(b);
    log.scrollTop = log.scrollHeight; // scrolls the chat only, never the page
    // In a conversation the page grows, so keep the newest message in view above the input.
    if (root.classList.contains('convo')) requestAnimationFrame(() => b.scrollIntoView({ behavior: 'smooth', block: 'end' }));
    return b;
  }
  const say = (html, extra) => bubble(html, 'bot', extra);
  // A tip or a "sorry, I need a number" keeps the same question on screen.
  const reshowQuestion = () => [...log.querySelectorAll('.msg.q')].pop()?.classList.remove('past');
  const tip = (html) => { reshowQuestion(); return bubble(`<span class="tip-label">How to find it</span>${html}`, 'bot', 'tip'); };

  // A question has a short main line, optional lead-in above and details below:
  // ask({ lead, q, sub }, ...) or ask('plain question', ...).
  const qHtml = (q) => (typeof q === 'string'
    ? `<span class="q-main">${q}</span>`
    : `${q.lead ? `<span class="q-lead">${q.lead}</span>` : ''}<span class="q-main">${q.q}</span>${q.sub ? `<span class="q-sub">${q.sub}</span>` : ''}`);

  // When a typed answer isn't one we can use, keep the question up and ask again.
  function retry(msg, chips, onAnswer) {
    reshowQuestion();
    say(msg, 'nudge');
    setChips(chips, onAnswer);
    handler = onAnswer;
  }

  // chips: [{label, value?, run?}]. Typing is always allowed too; `accept` (a regex) says
  // which typed answers make sense. Anything else gets a polite "please pick one".
  function ask(q, chips = [], onAnswer, { placeholder = 'Type your answer…', numeric = false, accept = null } = {}) {
    bubble(qHtml(q), 'bot', 'q');
    const guarded = accept
      ? (text, fromChip) => {
        if (fromChip || accept.test(String(text).trim())) return onAnswer(text, fromChip);
        retry(`Sorry, I didn't follow that. Please tap one of the answers${chips.length ? ' below' : ''}.`, chips, guarded);
      }
      : onAnswer;
    setChips(chips, guarded);
    handler = guarded;
    input.placeholder = chips.length && accept ? 'Tap an answer, or type it' : placeholder;
    input.inputMode = numeric ? 'decimal' : 'text';
    if (window.matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
  }

  function setChips(chips, onAnswer) {
    chipsEl.innerHTML = '';
    chips.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chat-chip${c.primary ? ' primary' : ''}`;
      b.textContent = c.label;
      b.addEventListener('click', () => {
        if (busy) return;
        bubble(esc(c.label), 'me');
        clearChips();
        if (c.run) c.run();
        else onAnswer(c.value ?? c.label, true);
      });
      chipsEl.appendChild(b);
    });
  }
  const clearChips = () => { chipsEl.innerHTML = ''; };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy || !handler) return;
    input.value = '';
    bubble(esc(text), 'me');
    clearChips();
    handler(text, false);
  });

  const YES_NO = new RegExp(`${YES.source}|${NO.source}`, 'i');

  // Ask for an amount; "help" chip shows how to find it, "none" answers 0.
  // Very large figures get a quick "just checking", so a slip (or a stray "k") can't skew the total.
  function askAmount(q, help, then, opts = {}) {
    const { noneLabel = 'None', extraChips = [], parse = parseMoney, fmt = m, checkOver = 1e6, intercept = null,
      example = '<b>2500</b> or <b>2.5k</b>', placeholder = 'e.g. 2500 or 2.5k' } = opts;
    const onAnswer = (text, fromChip) => {
      if (help && isUnsure(text)) {
        tip(help);
        handler = onAnswer;
        return setChips(chips.filter((c) => c.label !== "I'm not sure"), onAnswer);
      }
      if (intercept && intercept(text)) return;
      const n = parse(text);
      if (n === null) return retry(`Sorry, I need a number for that, like ${example}. A rough figure is fine.`, chips, onAnswer);
      if (!fromChip && n >= checkOver) {
        return ask({ q: `Just checking: <b>${esc(fmt(n))}</b>?` }, [
          { label: "Yes, that's right", value: 'yes' }, { label: 'No, let me change it', value: 'no' },
        ], (v) => (YES.test(v) ? then(n) : askAmount(q, help, then, opts)), { accept: YES_NO });
      }
      then(n);
    };
    const chips = [
      ...(help ? [{ label: "I'm not sure", run: () => { tip(help); setChips(chips.filter((c) => c.label !== "I'm not sure"), onAnswer); handler = onAnswer; } }] : []),
      ...extraChips,
      ...(noneLabel ? [{ label: noneLabel, value: '0' }] : []),
    ];
    ask(q, chips, onAnswer, { placeholder, numeric: true });
  }

  const yesNo = (q, yes, no = next, labels = ['Yes', 'No']) =>
    ask(q, [{ label: labels[0], value: 'yes' }, { label: labels[1], value: 'no' }], (t) => (YES.test(t) ? yes() : no()), { accept: YES_NO });

  function askPercent(q, chips, then) {
    const onAnswer = (t) => {
      const p = parsePercent(t);
      if (p === null) return retry('Sorry, I need a share between 1 and 100, like <b>50</b> for half.', chips, onAnswer);
      then(p);
    };
    ask(q, chips, onAnswer, { placeholder: 'e.g. 50 (for 50%)', numeric: true });
  }

  const addAsset = (a) => { state.assets.push({ id: newId(), ...a }); onChange(); };
  const addDebt = (l) => { state.liabilities.push({ id: newId(), ...l }); onChange(); };

  function next() {
    if (total) progress((total - queue.length) / total);
    const step = queue.shift();
    if (step) step();
    else finish();
  }

  // ---------- the questions ----------
  const nisabText = () => {
    const per = state.prices?.silverPerGram;
    return per ? `about ${m(per * NISAB_GRAMS.silver)}` : 'the value of 612g of silver';
  };

  const steps = {
    cash() {
      askAmount(
        { lead: "Let's start with money.", q: 'How much do you have in cash and bank accounts?', sub: 'Add up current accounts, savings, cash ISAs, cash at home, PayPal and Wise.' },
        "Open your banking app and add up the balance of every account, as of today. Money set aside for bills or a holiday still counts. Leave out money that isn't yours, like a child's savings in their name or money you're holding for someone.",
        (n) => {
          if (!n) return next();
          addAsset({ category: 'cash', description: 'Cash and bank accounts', amount: n });
          ask({ lead: `Got it, ${m(n)}.`, q: 'Is all of that yours?' }, [
            { label: "It's all mine", value: 'all' },
            { label: 'Some is a joint account', value: 'joint' },
            { label: 'Some belongs to someone else', value: 'other' },
          ], (v) => {
            const row = state.assets[state.assets.length - 1];
            if (v === 'joint' || /joint/i.test(v)) {
              askAmount({ q: 'How much of that is in joint accounts?' }, null, (j) => {
                j = Math.min(j, row.amount);
                askPercent({ q: 'What share of the joint money is yours?', sub: 'Each owner pays zakah on their own share only.' },
                  [{ label: 'Half', value: '50' }, { label: 'A third', value: '33.3' }, { label: 'A quarter', value: '25' }], (share) => {
                    row.amount -= j;
                    addAsset({ category: 'cash', description: 'Joint account (your share)', amount: j, ownershipPercent: share });
                    next();
                  });
              }, { noneLabel: null });
            } else if (v === 'other' || /someone|not (all )?mine|other|partly/i.test(v)) {
              askAmount({ q: 'How much of it belongs to someone else?', sub: "That's their zakah, not yours." }, null, (o) => {
                row.amount = Math.max(row.amount - o, 0);
                onChange();
                next();
              }, { noneLabel: null });
            } else next();
          }, { accept: /mine|all|yes|yeah|yep|^y$|joint|someone|other|partly|some|not/i });
        },
      );
    },

    gold() {
      ask({ q: 'Do you own any gold?', sub: 'Jewellery, coins or bars.' }, [
        { label: 'No', value: 'no' },
        { label: 'Jewellery I wear', value: 'jewellery' },
        { label: 'Coins or bars', value: 'investment' },
        { label: 'Both', value: 'both' },
      ], (v) => {
        if (NO.test(v)) return next();
        const kinds = /both/i.test(v) ? ['personal_jewellery', 'investment'] : /coin|bar|invest|bullion|sovereign/i.test(v) ? ['investment'] : ['personal_jewellery'];
        queue.unshift(...kinds.map((use) => () => goldItem(use)));
        next();
      }, { accept: new RegExp(`${NO.source}|${YES.source}|jewel|wear|ring|bangle|necklace|chain|earring|coin|bar|invest|bullion|sovereign|both`, 'i') });
    },

    silver() {
      yesNo({ q: 'Any silver worth counting?', sub: 'Silver coins, bars, or a lot of silver jewellery. Most people can skip this.' }, () => {
        askAmount({ q: 'Roughly what is your silver worth?' }, 'A jeweller or a site like the Royal Mint can value it. Silver is worth far less than gold, so a rough guess is fine.', (n) => {
          if (n) addAsset({ category: 'silver', description: 'Silver', amount: n, use: 'unknown' });
          next();
        });
      });
    },

    shares() {
      yesNo({ q: 'Do you have shares, funds or a stocks and shares ISA?', sub: 'Including apps like Trading 212, Freetrade or Vanguard.' }, () => {
        askAmount({ q: 'What are they worth today?' }, 'Your investing app shows the total value on its home screen. Use that number.', (n) => {
          if (!n) return next();
          ask({ q: 'Are you holding them long term, or to sell soon?', sub: 'Long term means for growth or dividends.' }, [
            { label: 'Long term', value: 'long_term' }, { label: 'To sell soon', value: 'trading' }, { label: 'A mix', value: 'mix' },
          ], (v) => {
            if (/mix|both|some/i.test(v)) {
              askAmount({ q: 'How much of it is for selling soon?' }, null, (t) => {
                t = Math.min(t, n);
                if (t) addAsset({ category: 'shares', description: 'Shares for trading', amount: t, intent: 'trading' });
                if (n - t) addAsset({ category: 'shares', description: 'Long-term shares', amount: n - t, intent: 'long_term' });
                say('Long-term shares count at 25% of their value (the National Zakat Foundation method), trading shares in full.');
                next();
              }, { noneLabel: null });
              return;
            }
            const trading = /sell|trad|short/i.test(v);
            addAsset({ category: 'shares', description: trading ? 'Shares for trading' : 'Long-term shares', amount: n, intent: trading ? 'trading' : 'long_term' });
            if (!trading) say('Long-term shares are counted at 25% of their value, because zakah is only on the cash, stock and debts the companies hold (the National Zakat Foundation method).');
            next();
          }, { accept: /long|hold|keep|grow|divid|sell|trad|short|mix|both|some/i });
        });
      });
    },

    pension() {
      const types = [
        { label: 'A pot (workplace or SIPP)', value: 'dc' },
        { label: 'Final salary', value: 'db' },
        { label: "I don't know which", value: 'unsure' },
        { label: 'No pension', value: 'no' },
      ];
      const accept = new RegExp(`${NO.source}|pot|workplace|sipp|private|personal|dc|contribution|final|salary|db|benefit|state|know|sure|idk`, 'i');
      const onType = (v) => {
        if (v === 'unsure' || isUnsure(v) || /know/i.test(v)) {
          tip("Look at your latest pension statement or app. If it shows a <b>pot value</b> or <b>fund value</b>, it's a pot (defined contribution). If it promises a yearly income based on your salary, it's <b>final salary</b> (defined benefit). Almost all workplace pensions started since 2012 are pots. Lost track? The free <a href=\"https://www.gov.uk/find-pension-contact-details\" target=\"_blank\" rel=\"noopener\">Pension Tracing Service</a> can help.");
          return ask({ q: 'So which is yours?' }, types.filter((t) => t.value !== 'unsure'), onType, { accept });
        }
        if (v === 'no' || NO.test(v)) return next();
        if (/state/i.test(v)) {
          say('The state pension carries no zakah, because there is no pot you own.');
          return next();
        }
        if (/db|final|benefit/i.test(v)) {
          addAsset({ category: 'pension', description: 'Final salary pension', amount: 0, pensionType: 'defined_benefit' });
          say("No zakah is due on a final salary pension, because there's no pot you own. Once you get paid from it and save the money, that counts as cash.");
          return next();
        }
        askAmount({ q: 'What is your pension pot worth?', sub: "The current pot or fund value, from your provider's app or latest statement." }, 'Log in to your pension provider (your payslip names it) and use the current pot or fund value.', (n) => {
          if (!n) return next();
          addAsset({ category: 'pension', description: 'Pension pot', amount: n, pensionType: 'defined_contribution' });
          say(`I've counted 25% of it (${m(n * 0.25)}), following the National Zakat Foundation. Some scholars say nothing is due until you can access it; you can switch to that view in the settings.`);
          next();
        });
      };
      ask({ q: 'Do you have a pension?', sub: "Workplace and private pensions (SIPPs). The state pension doesn't count." }, types, onType, { accept });
    },

    crypto() {
      yesNo({ q: 'Any cryptocurrency?' }, () => {
        askAmount({ q: 'What is it worth today?', sub: `In ${esc(curName())}, at today's value.` }, 'Your exchange or wallet app shows the total value. Use today\'s value.', (n) => {
          if (n) addAsset({ category: 'crypto', description: 'Crypto', amount: n });
          next();
        });
      });
    },

    business() {
      yesNo({ q: 'Do you run a business, or own part of one?', sub: 'Including selling online or working as a sole trader.' }, () => {
        const biz = {};
        askAmount({ lead: 'Business, 1 of 5', q: 'What is your stock worth?', sub: "At the price you'd sell it for. Say none if you sell a service." }, "Count everything you hold to sell, finished or not, at today's sale price. Equipment, vans and premises you use to run the business don't count.", (stock) => {
          biz.stock = stock;
          askAmount({ lead: 'Business, 2 of 5', q: 'How much is in the business bank account?' }, null, (cash) => {
            biz.cash = cash;
            askAmount({ lead: 'Business, 3 of 5', q: 'How much do customers owe you?', sub: 'Only invoices you expect to be paid.' }, 'Unpaid invoices you expect to be paid. Leave out ones you have written off.', (owed) => {
              biz.owed = owed;
              askAmount({ lead: 'Business, 4 of 5', q: 'What does the business have to pay in the next 12 months?', sub: 'Suppliers, wages, rent and tax.' }, null, (due) => {
                biz.due = due;
                askPercent({ lead: 'Business, 5 of 5', q: 'What share of the business is yours?' }, [{ label: 'All of it', value: '100' }, { label: 'Half', value: '50' }], (share) => {
                  const own = share === 100 ? {} : { ownershipPercent: share };
                  if (biz.stock + biz.cash) addAsset({ category: 'business_stock', description: 'Business stock and cash', amount: biz.stock + biz.cash, ...own });
                  if (biz.owed) addAsset({ category: 'receivable', description: 'Money customers owe the business', amount: biz.owed, strength: 'strong', ...own });
                  if (biz.due) addDebt({ kind: 'business_due', description: 'Business bills due', amount: biz.due, ...own });
                  next();
                });
              });
            });
          });
        });
      });
    },

    owed() {
      ask({ q: 'Has anyone borrowed money from you?', sub: 'Money they still owe you.' }, [
        { label: 'No', value: 'no' }, { label: "Yes, I'll get it back", value: 'strong' }, { label: "Yes, but I doubt I'll get it back", value: 'weak' },
      ], (v) => {
        if (v === 'no' || (NO.test(v) && !/back/i.test(v))) return next();
        const strength = /doubt|weak|unlikely|probably not|won'?t/i.test(v) ? 'weak' : 'strong';
        askAmount({ q: 'How much are you owed?' }, null, (n) => {
          if (n) addAsset({ category: 'receivable', description: 'Money lent to others', amount: n, strength });
          if (strength === 'weak') say("Money you're unlikely to get back isn't counted now. When it is repaid, give zakah on it then.");
          next();
        }, { noneLabel: null });
      }, { accept: new RegExp(`${NO.source}|${YES.source}|back|doubt|unlikely|strong|weak`, 'i') });
    },

    property() {
      ask({ q: 'Do you own property other than your home?' }, [
        { label: 'No', value: 'no' }, { label: 'A rental', value: 'rental' }, { label: 'Bought to sell', value: 'resale' },
      ], (v) => {
        if (NO.test(v)) return next();
        if (/rent|let|landlord|btl|buy.to.let/i.test(v)) {
          say("No zakah on the value of a rental property, or on your own home. Rent you've saved is already in your bank balance, so it's counted there.");
          return next();
        }
        askAmount({ q: 'What would it sell for today?' }, 'Use a recent valuation, or a similar sold property on Rightmove or Zoopla.', (n) => {
          if (n) addAsset({ category: 'property', description: 'Property bought to sell', amount: n, propertyUse: 'for_resale' });
          next();
        }, { noneLabel: null, checkOver: 1e7 });
      }, { accept: new RegExp(`${NO.source}|rent|let|landlord|btl|sell|resale|flip|develop`, 'i') });
    },

    debts() {
      askAmount(
        { lead: 'Now debts, which are taken off.', q: 'What do you have to repay in the next 12 months?', sub: 'Credit cards, overdraft, personal loans, money owed to family, and bills that are due.' },
        "Add up your credit card and overdraft balances, plus the next 12 months of any loan payments. Leave out mortgages and car finance for now; that's the next question.",
        (n) => {
          if (n) addDebt({ kind: 'due_within_12_months', description: 'Debts due within 12 months', amount: n });
          ask({ q: 'Do you have a mortgage, car finance or a student loan?' }, [
            { label: 'No', value: 'no' }, { label: 'Mortgage', value: 'Mortgage' }, { label: 'Car finance', value: 'Car finance' }, { label: 'Student loan', value: 'Student loan' },
          ], (v) => {
            if (NO.test(v)) return next();
            const what = /student/i.test(v) ? 'Student loan' : /car|pcp|hp\b|lease/i.test(v) ? 'Car finance' : /mortgage|house|home/i.test(v) ? 'Mortgage' : 'Loan';
            const help = what === 'Student loan'
              ? 'UK student loan repayments come out of your pay. Your payslip shows the monthly amount; multiply it by 12. If you earn under the threshold and repay nothing, enter none.'
              : 'Take your monthly payment and multiply by 12. Leave out the interest part if your statement shows it.';
            askAmount({ q: `How much will you pay on your ${what.toLowerCase()} in the next 12 months?`, sub: 'Only the next 12 months is taken off, not the whole balance: your monthly payment × 12.' }, help, (p) => {
              if (p) addDebt({ kind: 'instalments_next_12_months', description: `${what}: next 12 months`, amount: p });
              yesNo({ q: 'Any other long-term debts?' }, () => steps.debtsMore(), next, ['Yes', 'No, that\'s all']);
            });
          }, { accept: new RegExp(`${NO.source}|mortgage|house|home|car|pcp|hp\\b|lease|student|loan|finance`, 'i') });
        },
      );
    },

    debtsMore() {
      askAmount({ q: 'What will you repay on it in the next 12 months?' }, null, (p) => {
        if (p) addDebt({ kind: 'instalments_next_12_months', description: 'Other debt: next 12 months', amount: p });
        next();
      });
    },

    paid() {
      yesNo({ q: 'Have you already given any zakah this year?', sub: 'Anything paid in advance is taken off what is left to give.' }, () => {
        askAmount({ q: 'How much have you given so far?' }, null, (n) => {
          state.settings.alreadyPaid = n;
          onChange();
          next();
        }, { noneLabel: null });
      }, next, ['Yes', 'No']);
    },

    hawl() {
      ask({ lead: 'Last question.', q: 'Has your wealth been above the nisab for a full Islamic year?', sub: `The nisab is ${nisabText()} today.` }, [
        { label: 'Yes', value: 'yes' }, { label: 'Not yet', value: 'no' }, { label: 'Not sure', value: 'unsure' },
      ], (v) => {
        const val = v === 'unsure' || isUnsure(v) ? 'unsure' : NO.test(v) ? 'no' : 'yes';
        state.settings.hawl = val;
        document.querySelector(`input[name=hawl][value=${val}]`)?.click();
        if (val === 'unsure') tip("Most people who've had savings for a while have passed a year. Zakah is due on the anniversary of the day your wealth first reached the nisab. If you can't work out the date, pick your best estimate (many people use Ramadan) and pay every year from then. Money that came in during the year is counted on that date too.");
        onChange();
        next();
      }, { accept: new RegExp(`${YES.source}|${NO.source}|sure|know|idk`, 'i') });
    },
  };

  // Gold: weight if known, value if known, otherwise estimate from pieces.
  function goldItem(use) {
    const label = use === 'investment' ? 'gold coins or bars' : 'gold jewellery';
    const description = use === 'investment' ? 'Gold coins/bars' : 'Gold jewellery';
    const assumed = use === 'investment' ? '24ct' : '22ct';
    let knownKarat = null; // set if they tell us "22ct" before the weight
    const karatChips = [
      { label: '22ct', value: '22' }, { label: '24ct', value: '24' }, { label: '21ct', value: '21' }, { label: '18ct', value: '18' }, { label: '9ct', value: '9' }, { label: 'Not sure', value: '?' },
    ];
    const afterGrams = (g) => {
      if (knownKarat) { addAsset({ category: 'gold', description, grams: g, karat: knownKarat, use }); return next(); }
      const onKarat = (k) => {
        const karat = parseKarat(k);
        if (karat === null) return retry('Sorry, I need a karat like <b>22</b> or <b>18ct</b>, or a stamp like <b>916</b>. Or tap "Not sure".', karatChips, onKarat);
        if (!karat) tip(`Look for a stamp inside the piece: <b>916</b> means 22ct, <b>750</b> is 18ct, <b>375</b> is 9ct, <b>999</b> is 24ct. Jewellery bought in South Asia or the Gulf is usually 21-22ct, and in the UK often 9ct. I've assumed ${assumed} for now.`);
        addAsset({ category: 'gold', description, grams: g, karat: karat || null, use });
        next();
      };
      ask({ q: 'What karat is it?', sub: 'Look for a stamp inside: 916 is 22ct, 750 is 18ct, 375 is 9ct.' }, karatChips, onKarat, { placeholder: 'e.g. 22 or 916' });
    };
    const withValue = (n) => {
      if (n) addAsset({ category: 'gold', description, amount: n, use });
      next();
    };
    const askGrams = () => askAmount({ q: 'How many grams, roughly?', sub: "Kitchen scales are fine. Jewellers' receipts usually show the weight." },
      'Kitchen scales are fine. Receipts from jewellers usually show the weight. Tola and ounces work too, e.g. 5 tola.',
      (g) => (g ? afterGrams(g) : next()),
      { noneLabel: null, parse: parseGrams, fmt: (g) => `${g}g`, checkOver: 2000, example: '<b>40</b> or <b>40g</b>', placeholder: 'e.g. 40g' });
    const askValue = () => askAmount({ q: 'What is it worth today?', sub: `In ${esc(curName())}. If you know the weight instead, type it with a "g", like 40g.` },
      'A jeweller can value it.', withValue, {
        noneLabel: null,
        // "40g" typed here is a weight, not money.
        intercept: (t) => { const a = goldAnswer(t); if (a.kind === 'grams' && a.n) { afterGrams(a.n); return true; } return false; },
      });
    const pieceChips = [
      { label: 'A wedding set', value: '1 set' }, { label: '2 bangles', value: '2 bangles' }, { label: 'A chain and a ring', value: 'a chain and a ring' },
    ];
    const onPieces = (t) => {
      const pieces = parsePieces(t);
      if (!pieces.length) return retry('I didn\'t catch any pieces there. Try something like <b>"2 bangles, a necklace and 3 rings"</b>.', pieceChips, onPieces);
      pieces.forEach((p) => addAsset({ category: 'gold', description: `${p.count} × ${p.piece} (estimated weight)`, piece: p.piece, count: p.count, use }));
      const grams = pieces.reduce((s, p) => s + GOLD_PIECE_GRAMS[p.piece] * p.count, 0);
      say(`I've estimated about ${grams}g from typical weights. It's only a guide, so weighing it is better if you can.`);
      next();
    };
    const askPieces = () => ask({ lead: 'No problem, I can estimate it.', q: 'What pieces do you have?', sub: 'For example "2 bangles, a necklace and 3 rings".' }, pieceChips, onPieces, { placeholder: 'e.g. 2 bangles and a necklace' });
    const choices = [
      { label: 'Weight in grams', value: 'weight' }, { label: `Value in ${curName()}`, value: 'value' }, { label: 'No idea', value: 'none' },
    ];
    const onChoice = (v) => {
      const a = goldAnswer(v);
      if (a.kind === 'grams') return a.n ? afterGrams(a.n) : askGrams();
      if (a.kind === 'money') return a.n ? withValue(a.n) : askValue();
      if (a.kind === 'pieces') return a.text ? onPieces(a.text) : askPieces();
      if (a.kind === 'karat' && a.n) {
        knownKarat = a.n;
        return ask({ lead: `Thanks, ${a.n}ct noted.`, q: 'Do you know its weight or its value?' }, choices, onChoice, { placeholder: 'e.g. 40g or £2,000' });
      }
      if (a.kind === 'karatOrMoney') {
        return ask({ q: `Did you mean <b>${a.n} karat</b>, or <b>${esc(m(a.n * 1000))}</b>?` }, [
          { label: `${a.n} karat`, value: 'karat' }, { label: m(a.n * 1000), value: 'money' },
        ], (w) => {
          if (/kar|carat|ct/i.test(w)) {
            knownKarat = a.n;
            return ask({ lead: `Thanks, ${a.n}ct noted.`, q: 'Do you know its weight or its value?' }, choices, onChoice, { placeholder: 'e.g. 40g or £2,000' });
          }
          withValue(a.n * 1000);
        }, { accept: /kar|carat|ct|money|£|pound|value|\d/i });
      }
      if (a.kind === 'ambiguous') {
        return ask({ q: `Is that <b>${esc(m(a.n))}</b> or <b>${a.n} grams</b>?` }, [
          { label: m(a.n), value: 'money' }, { label: `${a.n} grams`, value: 'grams' },
        ], (w) => (/gram|^g$/i.test(w) ? afterGrams(a.n) : withValue(a.n)), { accept: /gram|^g$|money|£|pound|value|worth|\d/i });
      }
      retry('Sorry, I didn\'t follow that. Tap an answer below, or type something like <b>40g</b> or <b>£2,000</b>.', choices, onChoice);
    };
    ask({ lead: `Your ${label}.`, q: 'Do you know its weight or its value?' }, choices, onChoice, { placeholder: 'e.g. 40g or £2,000' });
  }

  // ---------- conversation mode (AI) ----------
  // People talk it through in their own words and can ask what things mean. Each turn the
  // server returns Claude's reply and the full picture so far; the rulings stay in the engine.
  let history = []; // [{role, content}] as the server expects
  function conversation(first) {
    root.classList.add('convo');
    history = [];
    total = 0;
    progress(0);
    say("Tell me about your savings, gold, investments, pension and any debts, in your own words. Ask me anything along the way, like <i>does my car count?</i> or <i>what's a SIPP?</i>");
    const onText = (text) => sendTurn(text);
    handler = onText;
    input.placeholder = 'e.g. £5k savings, 40g of gold, a workplace pension…';
    input.inputMode = 'text';
    setChips([], onText);
    if (first) sendTurn(first);
    else if (window.matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
  }

  const short = (v) => formatMoney(v, cur()).replace(/\.00$/, '');
  function picture() {
    const parts = [
      ...state.assets.map((a) => `${esc(a.description || a.category)}${a.amount != null ? ` <b>${short(a.amount)}</b>` : Number(a.grams) > 0 ? ` <b>${a.grams}g</b>` : ' <i>amount?</i>'}`),
      ...state.liabilities.map((l) => `${esc(l.description || 'Debt')}${l.amount != null ? ` <b>−${short(l.amount)}</b>` : ' <i>amount?</i>'}`),
    ];
    return parts.length ? `<span class="tip-label">What I've got so far</span><ul>${parts.map((p) => `<li>${p}</li>`).join('')}</ul>` : '';
  }

  async function sendTurn(text) {
    busy = true;
    history.push({ role: 'user', content: text });
    const thinking = say('<span class="typing"><i></i><i></i><i></i></span>', 'thinking');
    try {
      const got = await chatTurn(history);
      thinking.remove();
      history.push({ role: 'assistant', content: got.raw });
      log.querySelectorAll('.msg.picture').forEach((el) => el.remove());
      say(esc(got.reply).replace(/\n/g, '<br>'), 'reply');
      const pic = picture();
      if (pic) say(pic, 'picture');
      const count = state.assets.length + state.liabilities.length;
      setChips(count || got.ready ? [{ label: 'Calculate my zakah', primary: got.ready, run: () => calculate(got) }] : [], (t) => sendTurn(t));
      handler = (t) => sendTurn(t);
    } catch (err) {
      thinking.remove();
      history.pop();
      if (err.message === 'turn_limit') {
        say("We've covered a lot. Let's work it out with what I have, and you can change anything after.");
        return calculate({ hawl: state.settings.hawl });
      }
      if (err.message === 'busy') {
        say("I'm a little busy right now. Please send that again in a moment.", 'nudge');
        handler = (t) => sendTurn(t);
        input.value = text;
        return;
      }
      root.classList.remove('convo');
      say("Sorry, the chat isn't available right now, so I'll ask you step by step instead.");
      stepByStep();
    } finally {
      busy = false;
    }
  }

  // Ask anything the engine still needs, then the year question if the chat didn't settle it.
  function calculate(got) {
    root.classList.remove('convo');
    clearChips();
    const hawlKnown = got && ['yes', 'no', 'unsure'].includes(got.hawl);
    queue = [...followUps(), ...(hawlKnown ? [] : [steps.hawl])];
    total = queue.length;
    next();
  }

  // ---------- AI route: one free-text description ----------
  async function describe(text) {
    busy = true;
    const thinking = say('<span class="typing"><i></i><i></i><i></i></span>', 'thinking');
    try {
      const got = await parseText(text);
      thinking.remove();
      busy = false;
      if (!got.assets.length && !got.liabilities.length) {
        say("I couldn't pick out any figures from that, so let's go step by step.");
        return stepByStep();
      }
      const lines = [...got.assets.map((a) => a.description || a.category), ...got.liabilities.map((l) => l.description || 'debt')];
      say(`Here's what I understood:<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>You can fix anything in <a href="#review">the details</a> below.`);
      // Then only the follow-up questions the engine still has.
      queue = [...followUps(), steps.paid, steps.hawl];
      total = queue.length;
      next();
    } catch (err) {
      thinking.remove();
      busy = false;
      say(`${esc(err.message || 'I could not read that right now.')} Let's go step by step instead.`);
      stepByStep();
    }
  }

  // Turn engine flags into quick questions with tappable answers.
  function followUps() {
    const qs = [];
    state.assets.forEach((a) => {
      const name = esc(a.description || a.category);
      if ((a.category === 'gold' || a.category === 'silver') && (!a.use || a.use === 'unknown')) {
        qs.push(() => ask(`Is your ${name} <b>jewellery you wear</b>, or kept as an investment?`, [{ label: 'Jewellery I wear', value: 'personal_jewellery' }, { label: 'Investment', value: 'investment' }],
          (v) => { a.use = /wear|jewel/i.test(v) ? 'personal_jewellery' : 'investment'; onChange(); next(); }));
      }
      if (a.category === 'gold' && Number(a.grams) > 0 && !a.karat) {
        qs.push(() => ask(`What karat is your ${name}?`, [22, 24, 21, 18, 9].map((k) => ({ label: `${k}ct`, value: String(k) })).concat({ label: 'Not sure', value: '?' }),
          (v) => {
            const k = parseKarat(v);
            if (k) a.karat = k;
            else tip('Look for a stamp inside: <b>916</b> = 22ct, <b>750</b> = 18ct, <b>375</b> = 9ct, <b>999</b> = 24ct. I\'ve assumed 22ct for jewellery and 24ct for coins and bars.');
            onChange();
            next();
          }));
      }
      if (a.category === 'shares' && (!a.intent || a.intent === 'unknown')) {
        qs.push(() => ask(`Your ${name}: held <b>long term</b>, or bought to <b>sell soon</b>?`, [{ label: 'Long term', value: 'long_term' }, { label: 'To sell soon', value: 'trading' }],
          (v) => { a.intent = /sell|trad/i.test(v) ? 'trading' : 'long_term'; onChange(); next(); }));
      }
      if (a.category === 'pension' && (!a.pensionType || a.pensionType === 'unknown')) {
        qs.push(() => ask(`Is your ${name} a <b>pot</b> (workplace or SIPP) or <b>final salary</b>?`, [{ label: 'A pot', value: 'defined_contribution' }, { label: 'Final salary', value: 'defined_benefit' }, { label: 'State pension', value: 'state' }],
          (v) => { a.pensionType = /final|db/i.test(v) ? 'defined_benefit' : /state/i.test(v) ? 'state' : 'defined_contribution'; onChange(); next(); }));
      }
      if (a.category === 'property' && (!a.propertyUse || a.propertyUse === 'unknown')) {
        qs.push(() => ask(`Your ${name}: is it your home, rented out, or bought to sell?`, [{ label: 'My home', value: 'own_home' }, { label: 'Rented out', value: 'rental' }, { label: 'Bought to sell', value: 'for_resale' }],
          (v) => { a.propertyUse = /home/i.test(v) ? 'own_home' : /rent/i.test(v) ? 'rental' : 'for_resale'; onChange(); next(); }));
      }
      if (a.category === 'receivable' && (!a.strength || a.strength === 'unknown')) {
        qs.push(() => ask(`Do you expect the ${name} to be repaid?`, [{ label: 'Yes', value: 'strong' }, { label: 'Probably not', value: 'weak' }],
          (v) => { a.strength = /not|no/i.test(v) ? 'weak' : 'strong'; onChange(); next(); }));
      }
      if (a.amount == null && !(Number(a.grams) > 0) && !a.piece) {
        qs.push(() => askAmount(`Roughly what is your ${name} worth?`, null, (n) => { a.amount = n; onChange(); next(); }, { noneLabel: null }));
      }
    });
    state.liabilities.forEach((l) => {
      const name = esc(l.description || 'debt');
      if (l.kind === 'unknown' || l.kind === 'long_term_total' || l.amount == null) {
        qs.push(() => askAmount(`For your ${name}: <b>how much do you have to repay in the next 12 months?</b> Only that part is taken off.`, 'For a loan or mortgage, it\'s your monthly payment times 12. For a credit card or money owed to family that\'s due now, it\'s the full amount.', (n) => {
          l.kind = 'instalments_next_12_months';
          l.amount = n;
          onChange();
          next();
        }));
      }
    });
    return qs;
  }

  // ---------- result ----------
  function finish() {
    progress(1);
    root.classList.add('done');
    handler = null;
    clearChips();
    input.placeholder = 'Want to change something? Type it, or edit the details below';
    handler = () => say('You can change any figure in <a href="#review">the details</a> below and the total updates straight away. Or <button type="button" class="linkish" data-restart>start again</button>.');
    const el = say('', 'result-msg');
    onDone(el);
    // Show the result from its top, and bring the chat into view if it has scrolled off.
    requestAnimationFrame(() => {
      log.scrollTop = el.offsetTop - 12; // .chat-log is position: relative
      const r = root.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) root.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function stepByStep() {
    queue = ['cash', 'gold', 'silver', 'shares', 'pension', 'crypto', 'business', 'owed', 'property', 'debts', 'paid', 'hawl'].map((k) => steps[k]);
    total = queue.length;
    next();
  }

  function begin() {
    log.innerHTML = '';
    queue = [];
    total = 0;
    progress(0);
    root.classList.remove('done', 'convo');
    history = [];
    state.assets.length = 0;
    state.liabilities.length = 0;
    state.settings.alreadyPaid = 0;
    onChange();
    // Without conversation mode (config.freeTextEntry false, or no AI), it's step by step only.
    if (!freeText || !chatTurn) {
      say("Assalamu alaykum. A few short questions, about two minutes. Rough numbers are fine, and if you don't know one, tap <b>I'm not sure</b>.");
      return stepByStep();
    }
    say('Assalamu alaykum. Rough numbers are fine, and you can change anything at the end.');
    ask({ q: 'How would you like to do this?', sub: 'Step by step takes about two minutes. Or chat with me: tell me everything in your own words and ask questions as you go.' }, [
      { label: 'Ask me step by step', primary: true, run: stepByStep },
      { label: 'Chat with me', run: () => conversation() },
    ], (t) => (t.length > 12 ? conversation(t) : stepByStep()));
  }

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-restart]')) { e.preventDefault(); begin(); }
  });

  begin();
  return { restart: begin, say, finish };
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
