import {
  calculate, CATEGORIES, LIABILITY_KINDS, OPTIONS, KARAT_PURITY, SOURCES, STATUS_TEXT, DEFAULT_SETTINGS, formatMoney,
} from './zakat-engine.js';
import { fundraiserFrom } from './fundraiser.js';
import { pageCoinScene } from './coins.js';
import { startChat } from './chat.js';
import { renderEnd, reminderFile, END_SCREENS } from './end-screen.js';

const cfg = window.ZAKAH_CONFIG || {};
const params = new URLSearchParams(location.search);
const fundraiser = fundraiserFrom(params, cfg);
const embedded = params.get('embed') === '1';
if (embedded) document.body.classList.add('embed');
const $ = (sel, root = document) => root.querySelector(sel);

// ---------- stages: welcome -> questions -> result ----------
// One page, shown a stage at a time so phones see one job per screen.
function setStage(stage) {
  document.body.dataset.stage = stage;
  $('#welcome').classList.toggle('hidden', stage !== 'welcome');
  $('#describe').classList.toggle('hidden', stage === 'welcome');
}
$('#begin').addEventListener('click', () => {
  setStage('chat');
  window.scrollTo({ top: 0 });
  if (window.matchMedia('(hover: hover)').matches) $('#describe .chat-input').focus({ preventScroll: true });
});

const state = {
  assets: [],
  liabilities: [],
  settings: { ...DEFAULT_SETTINGS, currency: cfg.defaultCurrency || 'GBP' },
  prices: { goldPerGram: null, silverPerGram: null },
  rates: { GBP: 1 },
  priceInfo: null,
  turnstileToken: null,
};
let nextId = 1;

// ---------- prices ----------
async function loadPrices() {
  const cur = state.settings.currency;
  try {
    const res = await fetch(`/api/prices?currency=${cur}`);
    if (!res.ok) throw new Error(res.status);
    const p = await res.json();
    state.prices = { goldPerGram: p.goldPerGram, silverPerGram: p.silverPerGram };
    state.rates = p.rates;
    state.priceInfo = p;
  } catch {
    state.priceInfo = null;
  }
  $('#price-gold').value = state.prices.goldPerGram ?? '';
  $('#price-silver').value = state.prices.silverPerGram ?? '';
  const info = state.priceInfo;
  $('#price-source').textContent = info
    ? `${info.source === 'live' ? 'Live spot prices' : 'Recent prices'} as of ${new Date(info.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Spot price is the market price of pure metal. You can type your own.`
    : 'We could not load prices. Please enter today\'s gold and silver prices per gram.';
  document.querySelectorAll('.cur-code').forEach((el) => { el.textContent = cur; });
  render();
}

// Convert an amount typed in another currency into the chosen currency.
function toBase(amount, currency) {
  if (amount == null) return null;
  if (!currency || currency === state.settings.currency) return amount;
  const rate = state.rates?.[currency.toUpperCase()];
  return rate ? Math.round((amount / rate) * 100) / 100 : amount;
}

// ---------- chat ----------
// Free-text description -> rows, via the AI reader. Throws a friendly message on failure.
async function parseText(text) {
  const res = await fetch('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error === 'ai_unavailable' || !data.error ? "I couldn't read that automatically right now." : data.error);
  const assets = data.assets.map((a) => ({
    id: nextId++, ...a,
    amount: toBase(a.amount, a.currency),
    karat: a.karat && KARAT_PURITY[a.karat] ? a.karat : null,
  }));
  const liabilities = data.liabilities.map((l) => ({ id: nextId++, ...l, amount: toBase(l.amount, l.currency) }));
  state.assets.push(...assets);
  state.liabilities.push(...liabilities);
  showQuestions([], data.ignored);
  render();
  return { assets, liabilities };
}

// Conversation mode: send the whole conversation, get Claude's reply and the full picture so
// far, which replaces the rows the chat filled in before.
async function chatTurn(messages) {
  const res = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error === 'turn_limit' ? 'turn_limit' : data.error === 'busy' ? 'busy' : 'ai_unavailable');
    throw err;
  }
  state.assets.length = 0;
  state.liabilities.length = 0;
  state.assets.push(...data.assets.map((a) => ({
    id: nextId++, ...a, amount: toBase(a.amount, a.currency), karat: a.karat && KARAT_PURITY[a.karat] ? a.karat : null,
  })));
  state.liabilities.push(...data.liabilities.map((l) => ({ id: nextId++, ...l, amount: toBase(l.amount, l.currency) })));
  if (data.alreadyPaid != null) state.settings.alreadyPaid = data.alreadyPaid;
  if (data.hawl) { state.settings.hawl = data.hawl; document.querySelector(`input[name=hawl][value=${data.hawl}]`)?.click(); }
  showQuestions([], data.ignored);
  render();
  return data;
}

let chatResult = null; // the result bubble in the chat, kept up to date by render()
let chatStarted = false;
function onChatChange() {
  if (!chatStarted) return;
  render();
}

function onChatDone(el) {
  chatResult = el;
  showAfter();
  render();
}

// The full result, the editable answers, the fundraiser link and the giving scene.
let sceneStarted = false;
function showAfter() {
  setStage('result');
  $('#after').classList.remove('hidden');
  if (!embedded) $('#own-link').classList.remove('hidden');
  setupSticky();
  if (!sceneStarted && !embedded) {
    sceneStarted = true;
    $('#giving-scene').classList.remove('hidden');
    pageCoinScene({ scene: $('#giving-scene'), stage: $('#scene-giving'), messageEl: $('#giving-message'), contentWidth: 1120 });
  }
}

// The result inside the chat: amount, what it means, and the push to give.
function renderChatResult(result) {
  if (!chatResult) return;
  const m = (v) => formatMoney(v, state.settings.currency);
  const amount = result.status === 'missing_prices' ? null : result.zakahDue;
  const canGive = !$('#donate').classList.contains('hidden');
  let head;
  if (result.status === 'due') head = `<p class="res-label">Your zakah this year</p><p class="res-amount">${m(result.zakahDue)}</p>`;
  else if (result.status === 'hawl_not_complete') head = `<p class="res-label">Not due yet</p><p class="res-amount">${m(0)}</p><p>Once a full Islamic year has passed with your wealth above the nisab, it will be about <b>${m(result.zakahIfDue)}</b>.</p>`;
  else if (result.status === 'below_nisab') head = `<p class="res-label">No zakah is due</p><p class="res-amount">${m(0)}</p><p>Your net zakatable wealth (${m(result.netZakatable)}) is below the nisab (${m(result.nisab)}).</p>`;
  else head = `<p class="res-label">I need today's gold and silver prices</p><p>Add them in <a href="#settings">the settings</a> and your total will appear.</p>`;
  const sums = `<p class="res-sum">${m(result.zakatableAssets)} counted, less ${m(result.deductions)} of debts, is ${m(result.netZakatable)}. Zakah is 2.5% of that${result.alreadyPaid ? `, less the ${m(result.alreadyPaid)} you have already given` : ''}.</p>`;
  const flags = result.flags.length ? `<p class="res-flags"><b>Worth checking:</b> ${[...new Set(result.flags.map((f) => f.question))].map(esc).join(' ')}</p>` : '';
  // A zakah amount and somewhere to give it: one of the three end screens.
  const nChecks = new Set(result.flags.map((f) => f.question)).size;
  if (result.status === 'due' && canGive && amount > 0) {
    chatResult.innerHTML = renderEnd(endVariant(), {
      result, m, href: esc($('#donate-link').href),
      perYear: !fundraiser.custom && cfg.impactPerYear && state.settings.currency === 'GBP' ? cfg.impactPerYear : 0,
      confirmed: !!cfg.zakahConfirmed && !fundraiser.custom,
      charity: esc(cfg.charityName || 'the charity'), custom: !!fundraiser.custom,
      flags: nChecks ? `${nChecks} thing${nChecks > 1 ? 's' : ''}` : '',
    });
    return;
  }
  const give = canGive
    ? `<p>You can still give sadaqah to orphans in Gaza. Even a little is loved by Allah.</p><a class="btn donate-btn" href="${esc($('#donate-link').href)}" target="_blank" rel="noopener">Give sadaqah</a>`
    : '';
  chatResult.innerHTML = `${scholarLine}${head}${result.status === 'due' ? sums : ''}${flags}${give}
    ${cfg.emailEnabled ? '<div class="res-actions"><button type="button" class="btn ghost" data-open-email>Email me my breakdown</button></div>' : ''}
    <p class="res-links"><a href="#result">How each item was treated</a> · <button type="button" class="linkish" data-restart>Start again</button></p>`;
}

// Which end screen: ?end=a|b|c (for previewing), then config.endScreen, then "a".
function endVariant() {
  const v = new URLSearchParams(location.search).get('end') || (isLocal ? localStorage.getItem('zakah-end') : null) || cfg.endScreen || 'a';
  return END_SCREENS[v] ? v : 'a';
}
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

// Preview switcher, only on localhost: flip between the three end screens.
if (isLocal && !embedded) {
  const bar = document.createElement('div');
  bar.className = 'preview-switch';
  bar.innerHTML = `<span>End screen</span>${Object.entries(END_SCREENS).map(([k, name]) => `<button type="button" data-end="${k}">${k.toUpperCase()} · ${name}</button>`).join('')}<button type="button" data-demo>Jump to result</button>`;
  document.body.appendChild(bar);
  const mark = () => bar.querySelectorAll('[data-end]').forEach((b) => b.classList.toggle('on', b.dataset.end === endVariant()));
  mark();
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.end) {
      localStorage.setItem('zakah-end', b.dataset.end);
      const u = new URL(location.href); u.searchParams.delete('end'); history.replaceState(null, '', u);
      mark();
      render();
    }
    if (b.hasAttribute('data-demo')) demoResult();
  });
}

// Fill in a typical set of answers and go straight to the result (localhost preview only).
function demoResult() {
  chat.restart();
  state.assets.length = 0;
  state.liabilities.length = 0;
  state.assets.push(
    { id: nextId++, category: 'cash', description: 'Cash and bank accounts', amount: 18000 },
    { id: nextId++, category: 'gold', description: 'Gold jewellery', grams: 40, karat: 22, use: 'personal_jewellery' },
    { id: nextId++, category: 'shares', description: 'Long-term shares', amount: 24000, intent: 'long_term' },
    { id: nextId++, category: 'pension', description: 'Pension pot', amount: 60000, pensionType: 'defined_contribution' },
  );
  state.liabilities.push({ id: nextId++, kind: 'due_within_12_months', description: 'Debts due within 12 months', amount: 2520 });
  state.settings.hawl = 'yes';
  document.querySelector('input[name=hawl][value=yes]')?.click();
  setStage('chat');
  chat.finish();
  window.scrollTo({ top: 0 });
}

// End screen: "Save it for later" sheet (email or a calendar reminder) and the email sheet.
const openSheet = (id) => { const d = $(id); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); };
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-later]')) openSheet('#later-sheet');
  if (e.target.closest('[data-open-email]')) {
    $('#later-sheet').close?.();
    openSheet('#email-sheet');
    setTimeout(() => $('#email').focus(), 50);
  }
  const sheet = e.target.closest('[data-close-sheet]')?.closest('dialog') || (e.target.matches('dialog.sheet') ? e.target : null);
  if (sheet) sheet.close?.();
  const at = e.target.closest('[data-remind-at]');
  if (at) {
    const r = calculate(state);
    const amount = r.status === 'due' ? formatMoney(r.zakahDue, state.settings.currency) : '';
    const { ics, date } = reminderFile(at.dataset.remindAt, { amount, url: location.origin + location.pathname + location.search });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = 'zakah-reminder.ics';
    a.click();
    $('#later-sheet').close?.();
    toast(`Reminder for ${date.toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}. Open the file to add it to your calendar.`);
  }
});

function zakahNote() {
  if (fundraiser.custom) return 'If giving zakah, check the charity accepts it.';
  return cfg.zakahConfirmed ? 'Choose "Zakat" on the donation form.' : `If you are giving it as zakah, please check with ${esc(cfg.charityName || 'the charity')} first, or give it as sadaqah.`;
}

// Copy the amount before the donation page opens.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a.give-amount, #sticky-donate');
  if (!a) return;
  const amount = a.dataset.amount;
  if (!amount || !navigator.clipboard) return;
  navigator.clipboard.writeText(amount).then(() => toast(`${formatMoney(Number(amount), state.settings.currency)} copied. Paste it as your donation amount.`)).catch(() => {});
});

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.remove('hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), 6000);
}

function showQuestions(questions = [], ignored = []) {
  const box = $('#questions');
  const parts = [];
  if (questions.length) parts.push(`<p><strong>A few things would make this more accurate:</strong></p><ul>${questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`);
  if (ignored.length) parts.push(`<p class="hint">Not counted, because personal-use items carry no zakah: ${ignored.map(esc).join(', ')}.</p>`);
  box.innerHTML = parts.join('');
  box.classList.toggle('hidden', !parts.length);
}

const blankAsset = () => ({ id: nextId++, category: 'cash', description: '', amount: null });
document.querySelector('#describe .chat-top [data-restart]').addEventListener('click', () => { chatResult = null; });
const blankLiability = () => ({ id: nextId++, kind: 'due_within_12_months', description: '', amount: null });
$('#add-asset').addEventListener('click', () => { state.assets.push(blankAsset()); render(); });
$('#add-liability').addEventListener('click', () => { state.liabilities.push(blankLiability()); render(); });

// Floating total while the result card is off screen.
let stickyReady = false;
function setupSticky() {
  if (stickyReady || embedded) return;
  stickyReady = true;
  const bar = $('#sticky-total');
  // Shown once the result is off screen, but never over the chat or the end screen.
  let totalSeen = true;
  let chatSeen = true;
  const update = () => bar.classList.toggle('hidden', totalSeen || chatSeen);
  new IntersectionObserver(([entry]) => {
    totalSeen = entry.isIntersecting || entry.boundingClientRect.top < 0;
    update();
  }).observe($('#result .total'));
  new IntersectionObserver(([entry]) => { chatSeen = entry.isIntersecting; update(); }).observe($('#describe')); // the end screen has its own give button
}

// ---------- settings ----------
const bindSetting = (sel, key, map = (v) => v) => $(sel).addEventListener('change', (e) => {
  state.settings[key] = map(e.target.value);
  if (key === 'currency') loadPrices(); else render();
});
bindSetting('#set-currency', 'currency');
bindSetting('#set-nisab', 'nisabMetal');
bindSetting('#set-jewellery', 'jewellery');
bindSetting('#set-debts', 'deductDebts', (v) => v === 'yes');
bindSetting('#set-year', 'yearType');
bindSetting('#set-pension', 'pensionView');
$('#set-currency').value = state.settings.currency;
$('#price-gold').addEventListener('input', (e) => { state.prices.goldPerGram = Number(e.target.value) || null; render(false); });
$('#price-silver').addEventListener('input', (e) => { state.prices.silverPerGram = Number(e.target.value) || null; render(false); });
document.querySelectorAll('input[name=hawl]').forEach((r) => r.addEventListener('change', (e) => { state.settings.hawl = e.target.value; render(false); }));

// ---------- rendering ----------
function options(map, selected) {
  return Object.entries(map).map(([v, label]) => `<option value="${v}"${v === selected ? ' selected' : ''}>${esc(typeof label === 'string' ? label : label.label)}</option>`).join('');
}

function detailFields(a) {
  const sel = (field, map, label) => `<label>${label}<select data-field="${field}">${options(map, a[field] || 'unknown')}</select></label>`;
  const pctField = `<label>Zakatable % (optional)<input type="number" min="0" max="100" step="0.1" data-field="zakatablePercent" value="${a.zakatablePercent ?? ''}" placeholder="25"></label>`;
  switch (a.category) {
    case 'gold':
      return `${sel('use', OPTIONS.metalUse, 'Kept as')}
        <label>Weight in grams (optional)<input type="number" min="0" step="0.01" data-field="grams" value="${a.grams ?? ''}"></label>
        <label>Karat<select data-field="karat">${[24, 22, 21, 18, 14, 10, 9].map((k) => `<option value="${k}"${Number(a.karat) === k ? ' selected' : ''}>${k}ct</option>`).join('')}</select></label>`;
    case 'silver':
      return `${sel('use', OPTIONS.metalUse, 'Kept as')}
        <label>Weight in grams (optional)<input type="number" min="0" step="0.01" data-field="grams" value="${a.grams ?? ''}"></label>`;
    case 'shares':
      return `${sel('intent', OPTIONS.sharesIntent, 'Held')}${a.intent === 'long_term' ? pctField : ''}`;
    case 'pension':
      return `${sel('pensionType', OPTIONS.pensionType, 'Type')}${a.pensionType === 'defined_contribution' || !a.pensionType || a.pensionType === 'unknown' ? pctField : ''}`;
    case 'property':
      return sel('propertyUse', OPTIONS.propertyUse, 'Use');
    case 'receivable':
      return sel('strength', OPTIONS.receivableStrength, 'Repayment');
    default:
      return '';
  }
}

function renderLists(result) {
  const list = $('#asset-list');
  list.innerHTML = '';
  result.assets.forEach((row) => {
    const node = $('#asset-tpl').content.firstElementChild.cloneNode(true);
    const a = state.assets.find((x) => x.id === row.id);
    $('.f-category', node).innerHTML = options(CATEGORIES, a.category);
    $('.f-description', node).value = a.description || '';
    $('.f-description', node).placeholder = CATEGORIES[a.category].hint;
    const amount = $('.f-amount', node);
    amount.value = a.amount ?? '';
    if ((a.category === 'gold' || a.category === 'silver') && Number(a.grams) > 0) {
      amount.value = '';
      amount.placeholder = `${row.result.value.toLocaleString("en-GB", { maximumFractionDigits: 0 })} from grams`;
      amount.disabled = true;
    }
    $('.item-detail', node).innerHTML = detailFields(a);
    const z = row.result;
    $('.item-note', node).innerHTML = `<strong>${formatMoney(z.zakatable, state.settings.currency)} counted.</strong> ${esc(z.note)}${z.flag ? ` <span class="flag">${esc(z.flag)}</span>` : ''}`;
    if (a.amount == null && !(Number(a.grams) > 0)) node.classList.add('missing');

    $('.f-category', node).addEventListener('change', (e) => { a.category = e.target.value; render(); });
    $('.f-description', node).addEventListener('input', (e) => { a.description = e.target.value; });
    amount.addEventListener('change', (e) => { a.amount = e.target.value === '' ? null : Number(e.target.value); render(); });
    node.querySelectorAll('[data-field]').forEach((el) => el.addEventListener('change', (e) => {
      const f = el.dataset.field;
      a[f] = ['grams', 'karat', 'zakatablePercent'].includes(f) ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value;
      render();
    }));
    $('.remove', node).addEventListener('click', () => { state.assets = state.assets.filter((x) => x.id !== a.id); render(); });
    list.appendChild(node);
  });

  const llist = $('#liability-list');
  llist.innerHTML = '';
  result.liabilities.forEach((row) => {
    const node = $('#liability-tpl').content.firstElementChild.cloneNode(true);
    const l = state.liabilities.find((x) => x.id === row.id);
    $('.f-kind', node).innerHTML = options(LIABILITY_KINDS, l.kind);
    $('.f-description', node).value = l.description || '';
    $('.f-description', node).placeholder = LIABILITY_KINDS[l.kind].hint;
    $('.f-amount', node).value = l.amount ?? '';
    $('.item-note', node).innerHTML = `<strong>${formatMoney(row.result.deductible, state.settings.currency)} deducted.</strong> ${esc(row.result.note)}${row.result.flag ? ` <span class="flag">${esc(row.result.flag)}</span>` : ''}`;
    $('.f-kind', node).addEventListener('change', (e) => { l.kind = e.target.value; render(); });
    $('.f-description', node).addEventListener('input', (e) => { l.description = e.target.value; });
    $('.f-amount', node).addEventListener('change', (e) => { l.amount = e.target.value === '' ? null : Number(e.target.value); render(); });
    $('.remove', node).addEventListener('click', () => { state.liabilities = state.liabilities.filter((x) => x.id !== l.id); render(); });
    llist.appendChild(node);
  });
}

function render(rebuildLists = true) {
  const result = calculate(state);
  const m = (v) => formatMoney(v, state.settings.currency);
  if (rebuildLists) renderLists(result);

  $('#status-text').textContent = STATUS_TEXT[result.status];
  $('#result').dataset.status = result.status;
  $('#sticky-amount').textContent = result.status === 'missing_prices' ? '–' : m(result.zakahDue);
  const sticky = $('#sticky-donate');
  if (sticky) {
    sticky.dataset.amount = result.zakahDue > 0 ? result.zakahDue.toFixed(2) : '';
    sticky.textContent = result.zakahDue > 0 ? `Give ${m(result.zakahDue).replace('.00', '')}` : 'Give now';
  }
  renderChatResult(result);
  const sym = { GBP: '£', USD: '$', EUR: '€', CAD: '$', AUD: '$' }[state.settings.currency] || '';
  document.querySelectorAll('.cur-symbol').forEach((el) => { el.textContent = sym; });
  $('#zakah-amount').textContent = result.status === 'missing_prices' ? '–' : m(result.zakahDue);
  let extra = '';
  if (result.status === 'hawl_not_complete') extra = `When a full lunar year has passed with your wealth above the nisab, your zakah would be about ${m(result.zakahIfDue)}.`;
  if (result.status === 'due' && state.settings.hawl === 'unsure') extra = 'You said you are not sure about your zakah date. If you cannot work it out, scholars advise picking your best estimate and paying from then on.';
  if (result.status === 'below_nisab' && state.settings.nisabMetal === 'gold') extra = 'Using the silver nisab gives a lower threshold, which many scholars recommend as safer.';
  $('#status-extra').textContent = extra;
  $('#sum-assets').textContent = m(result.zakatableAssets);
  $('#sum-debts').textContent = `-${m(result.deductions)}`;
  $('#sum-net').textContent = m(result.netZakatable);
  $('#sum-nisab').textContent = result.nisab == null ? 'enter prices' : m(result.nisab);
  $('#nisab-metal').textContent = `${state.settings.nisabMetal}, ${result.nisabGrams}g`;

  const flags = $('#flags');
  flags.innerHTML = result.flags.length ? `<p><strong>Worth checking:</strong></p><ul>${result.flags.map((f) => `<li>${esc(f.question)}</li>`).join('')}</ul>` : '';
  flags.classList.toggle('hidden', !result.flags.length);

  const used = new Set(result.assets.flatMap((a) => a.result.sources));
  used.add('nzfNisab');
  $('#breakdown').innerHTML = `<ol>${result.assets.map((a) => `<li><strong>${esc(a.description || CATEGORIES[a.category].label)}</strong>: ${m(a.result.value)} → ${m(a.result.zakatable)} counted (${Math.round(a.result.fraction * 1000) / 10}%). ${esc(a.result.note)}</li>`).join('')}
    ${result.liabilities.map((l) => `<li><strong>${esc(l.description || LIABILITY_KINDS[l.kind].label)}</strong>: ${m(l.result.deductible)} deducted. ${esc(l.result.note)}</li>`).join('')}</ol>
    <p class="fineprint">Sources: ${[...used].map((k) => `<a href="${SOURCES[k].url}" target="_blank" rel="noopener">${esc(SOURCES[k].title)}</a>`).join('; ')}.</p>`;
}

// ---------- donate ----------
function setupDonate() {
  const link = $('#donate-link');
  const marketing = $('#marketing').closest('label');
  if (fundraiser.custom) {
    // Someone else's personal link: their donate page, generic wording, no mailing list.
    const who = fundraiser.name ? esc(fundraiser.name) : 'this fundraiser';
    const cause = fundraiser.cause ? esc(fundraiser.cause) : null;
    $('#hosted-by').textContent = `Shared by ${fundraiser.name || 'a fundraiser'}${fundraiser.cause ? ` for ${fundraiser.cause}` : ''}`;
    $('#hosted-by').classList.remove('hidden');
    $('#donate-title').textContent = fundraiser.cause ? `Support ${fundraiser.cause}` : `Support ${fundraiser.name ? `${fundraiser.name}'s` : 'this'} fundraiser`;
    $('#donate-text').innerHTML = `This calculator was shared by ${who}${cause ? `, who is raising money for ${cause}` : ''}. <strong>If you are giving zakah</strong>, check on the donation page that the charity accepts zakah and keeps it separate, or give your gift as sadaqah.`;
    link.href = fundraiser.url;
    link.textContent = fundraiser.name ? `Give with ${fundraiser.name}` : 'Go to the fundraiser';
    marketing.remove();
    return;
  }
  const charity = `${esc(cfg.charityName || 'Muslims in Need')} (registered charity ${esc(cfg.charityNumber || '1158317')})`;
  $('#donate-text').innerHTML = cfg.zakahConfirmed
    ? `This fundraiser sends every gift to ${charity} to support orphans in Gaza, and it accepts zakah. Orphans in need are among the people zakah can be given to. When you donate, make sure your gift is marked as <strong>Zakat</strong> so it is kept separate.`
    : `This fundraiser sends every gift to ${charity} to support orphans in Gaza. Orphans who are poor are among the people zakah can be given to, but the fundraiser page doesn't yet say whether gifts are kept separate as zakah. <strong>If you are giving zakah</strong>, please confirm with ${esc(cfg.charityName || 'Muslims in Need')} first, or give it as sadaqah here.`;
  document.querySelectorAll('.organiser').forEach((el) => { el.textContent = cfg.organiserName || 'the organiser'; });
  if (!cfg.fundraiserUrl) { $('#donate').classList.add('hidden'); marketing.remove(); return; }
  link.href = cfg.fundraiserUrl;
  link.textContent = cfg.organiserName ? `Give to Gaza orphans with ${cfg.organiserName}` : 'Give to Gaza orphans';
  if (cfg.fundraiserGoal && cfg.fundraiserRaised != null) {
    const pctDone = Math.min(100, Math.round((cfg.fundraiserRaised / cfg.fundraiserGoal) * 100));
    $('#goal .bar span').style.width = `${pctDone}%`;
    $('#goal p').textContent = `${formatMoney(cfg.fundraiserRaised, 'GBP').replace('.00', '')} raised of ${formatMoney(cfg.fundraiserGoal, 'GBP').replace('.00', '')}`;
    $('#goal').classList.remove('hidden');
  }
}

// In an iframe, tell the host page our height so it can size the frame (see share.html).
function setupEmbed() {
  if (!embedded || window.parent === window) return;
  const send = () => window.parent.postMessage({ type: 'zakah-assistant:height', height: document.documentElement.scrollHeight }, '*');
  new ResizeObserver(send).observe(document.body);
  send();
}

// ---------- email ----------
function setupTurnstile() {
  if (!cfg.turnstileSiteKey) return;
  window.onTurnstileLoad = () => window.turnstile.render('#turnstile', { sitekey: cfg.turnstileSiteKey, callback: (t) => { state.turnstileToken = t; } });
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad';
  s.async = true;
  document.head.appendChild(s);
}

$('#email-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#email-status');
  const email = $('#email').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { status.textContent = 'Please enter a valid email address.'; return; }
  const btn = $('#email-btn');
  btn.disabled = true;
  status.textContent = 'Sending…';
  try {
    const res = await fetch('/api/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email,
        firstName: $('#first-name').value.trim(),
        website: $('#website').value,
        marketingConsent: !!$('#marketing')?.checked,
        fundraiser: fundraiser.custom ? { f: fundraiser.url, n: fundraiser.name, t: fundraiser.cause } : null,
        turnstileToken: state.turnstileToken,
        assets: state.assets,
        liabilities: state.liabilities,
        settings: state.settings,
        prices: state.prices,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'We could not send the email. Please try again.');
    showThanks(data);
    status.textContent = data.doubleOptIn
      ? 'Sent. Check your inbox, and click the confirmation link to join the Ramadan list.'
      : data.subscribed ? 'Sent, and you are on the Ramadan list. JazakAllahu khayran.' : 'Sent. Check your inbox.';
    if (data.preview) { status.innerHTML = 'Local preview: the email was not sent. <a href="/__email-preview" target="_blank">Open the email</a>.'; $('#thanks').append(status); }
  } catch (err) {
    status.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function showThanks(data) {
  const donate = $('#donate-link');
  const thanks = $('#thanks');
  if (data.doubleOptIn) $('#thanks-text').textContent = 'Check your inbox, and click the link to confirm you want Ramadan updates. One last step: turn your zakah into help today.';
  if ($('#donate').classList.contains('hidden')) $('#thanks-link').remove();
  else {
    $('#thanks-link').href = donate.href;
    $('#thanks-link').textContent = donate.textContent;
  }
  const share = new URL(location.href);
  share.searchParams.delete('embed');
  share.hash = '';
  $('#thanks-share').href = `https://wa.me/?text=${encodeURIComponent(`Work out your zakah in a minute by describing your savings in your own words: ${share}`)}`;
  $('#thanks-share').target = '_blank';
  $('#email-form').classList.add('hidden');
  thanks.classList.remove('hidden');
  thanks.focus({ preventScroll: true });
  thanks.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Every donate button on the page points to the same place as the main one.
function mirrorDonate() {
  const main = $('#donate-link');
  const off = $('#donate').classList.contains('hidden');
  ['#sticky-donate'].forEach((sel) => {
    const el = $(sel);
    if (!el) return;
    if (off) { el.remove(); return; }
    el.href = main.href;
  });
}

function setupCoins() {
  // The final section mirrors the donate button above (yours, or the fundraiser's on a personal link).
  const donate = $('#donate-link');
  const sceneBtn = $('#scene-donate');
  if ($('#donate').classList.contains('hidden')) sceneBtn.remove();
  else {
    sceneBtn.href = donate.href;
    sceneBtn.textContent = donate.textContent;
  }
  if (fundraiser.custom && fundraiser.cause) $('#scene-title').textContent = `Let your zakah reach those in need: ${fundraiser.cause}`;
  if (embedded) $('#giving-scene').remove();
}

// Scholar seal: "review in progress" until config.scholarReview.approved is set, then the
// scholar's name. It never claims an approval that hasn't been given.
function setupScholarBadge() {
  const r = cfg.scholarReview;
  if (!r?.approved) return;
  const text = `Reviewed and approved by ${r.name ? esc(r.name) : 'a qualified scholar'}${r.date ? `, ${esc(r.date)}` : ''}`;
  const badge = $('#scholar-badge');
  badge.querySelector('.scholar-text').innerHTML = text;
  badge.classList.add('approved');
  scholarLine = `<p class="res-scholar"><span aria-hidden="true">✓</span> ${text}</p>`;
}
let scholarLine = '';

// "Verified by" line: shows the organisation (and its logo) once config.verifiedBy is filled in.
function setupVerified() {
  const v = cfg.verifiedBy;
  if (!v?.name) return;
  const el = $('#verified');
  const logo = v.logo ? `<img class="verified-logo" src="${esc(v.logo)}" alt="" height="20">` : '';
  const name = v.url ? `<a href="${esc(v.url)}" target="_blank" rel="noopener">${esc(v.name)}</a>` : esc(v.name);
  el.innerHTML = `${logo}<span class="verified-text">Verified by <strong>${name}</strong></span>`;
  el.classList.add('is-verified');
}

// Typing everything in one message is switched off for now (config.freeTextEntry).
if (!cfg.freeTextEntry) $('#describe .chat-ai-note').remove();
$('#describe [data-show-all]').addEventListener('click', (e) => {
  const on = $('#describe .chat-log').classList.toggle('show-all');
  e.currentTarget.setAttribute('aria-pressed', String(on));
  e.currentTarget.textContent = on ? 'Hide my answers' : 'Show my answers';
});

// Until email is set up, hide every email button; "Save it for later" offers reminders only.
if (!cfg.emailEnabled) {
  document.querySelectorAll('[data-open-email]').forEach((el) => el.remove());
  $('#later-sheet .later-or').textContent = 'Remind me to give';
}
setupScholarBadge();
setupVerified();
setupDonate();
mirrorDonate();
setupCoins();
const chat = startChat({
  root: $('#describe'),
  state,
  newId: () => nextId++,
  onChange: onChatChange,
  onDone: onChatDone,
  parseText,
  chatTurn,
  freeText: !!cfg.freeTextEntry,
});
chatStarted = true;
if (embedded) setStage('chat');
// "Begin" on the Learn more page links to index.html#start: go straight to the questions.
if (location.hash === '#start') { setStage('chat'); history.replaceState(null, '', location.pathname + location.search); }
// Keep a personal fundraiser link (?link=...) when moving to and from Learn more.
if (location.search) document.querySelectorAll('a[href^="learn.html"]').forEach((a) => { a.href = 'learn.html' + location.search; });
setupEmbed();
setupTurnstile();
loadPrices();
