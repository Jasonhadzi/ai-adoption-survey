// Walks every path of the survey in jsdom like a respondent would, checks the
// screens, branching, validation, stored payload and scoring against the v12 spec.
// Run: node test/paths.js        (exit 1 on any failure)
//      node test/paths.js --strict   (also fails on the KNOWN issues listed at the end)
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { open } = require('./harness');
const SURVEY = require('../docs/questions.js');
const { score } = require('../admin/score.js');

const STRICT = process.argv.includes('--strict');
const DB = { supabaseUrl: 'https://abc.supabase.co', supabaseAnonKey: 'eyJanon.key', table: 'responses' };
let pass = 0;
const fails = [];
const known = [];
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(name, cond, detail) {
  if (cond) pass++;
  else fails.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
}
function checkEq(name, got, want) { check(name, eq(got, want), { got, want }); }

// ---------- driving the form ----------
function fill(t, id, val) {
  const q = SURVEY.Q[id];
  if (val === undefined) return;
  if (q.type === 'single') t.pick(id, val);
  else if (q.type === 'multi') {
    // idempotent: untick what isn't wanted, tick what is (so revisiting a screen is safe)
    const box = (v) => t.d.querySelector(`#block-${id} input[value="${v}"]`);
    for (const i of t.d.querySelectorAll(`#block-${id} input:checked`)) if (!val.includes(i.value)) i.click();
    for (const v of val) { const b = box(v); if (!b) throw new Error(`No option ${v} on ${id}`); if (!b.checked) b.click(); }
  }
  else if (q.type === 'select') t.select(id, val);
  else if (q.type === 'text' || q.type === 'longtext') t.type(id, val);
  else if (q.type === 'grid-multi') for (const [r, vs] of Object.entries(val)) t.grid(id, r, ...vs);
  else if (q.type === 'grid-single') for (const [r, v] of Object.entries(val)) t.grid(id, r, v);
}

// Fill the current screen from `ans`, in on-screen order, re-reading visibility as we go.
function fillScreen(t, ans) {
  const done = new Set();
  for (let guard = 0; guard < 20; guard++) {
    const todo = t.visibleQuestions().filter((q) => !done.has(q));
    if (!todo.length) break;
    done.add(todo[0]);
    fill(t, todo[0], ans[todo[0]]);
  }
}

async function take(ans, { config = DB, url, storage, fetchStatus } = {}) {
  const t = open({ config, url, storage });
  if (fetchStatus) t.w.__fetchStatus = fetchStatus;
  t.start();
  const screens = [];
  for (let i = 0; i < 20; i++) {
    const h = t.heading();
    if (h === 'Thank you!') break;
    fillScreen(t, ans);
    screens.push({ title: h, qs: t.visibleQuestions(), progress: t.progress() });
    const before = t.heading();
    t.next();
    await t.settle();
    if (t.heading() === before && t.errors().length) throw new Error('Blocked on "' + before + '": ' + t.errors().join(','));
  }
  const payload = t.sent.length ? t.sent[t.sent.length - 1].body : t.w.__lastSubmission;
  return { t, screens, payload };
}

// ---------- personas ----------
const base = {
  q1: 'cto', q2: '50-200', q3: 'software',
  q4: { sales: ['uses', 'held'], finance: ['neither'], ops: ['dk'], hr: ['neither'], eng: ['uses'] },
  q5: ['cost', 'worry_ai'], q6: 'worry_ai',
  q7: { people: 'mostly', ai: 'complete' },
  q22: 'some', q23: '4-6', q24: 'some',
  idp1: 'separate', idp2: ['entra'], idp4: 'one', idp5: ['erp', 'sheets'], idp6: 'onprem',
  q25: 'couldnt', q27: ['spreadsheets'],
  q29: 'cto', q30: 'finance', q31: 'yes', name: 'Alex Test', contact: 'alex@example.com',
};
const P = {
  connected: Object.assign({}, base, {
    q8: 'connected', q9: ['crm', 'email'], q10: '3-5', idp8: ['builtin', 'built'], q11: 'yes',
    q12: '3-5', q13: ['perapp', 'review'], q14: 'allornone', q15: 'yes', q16: 'never',
    q19: ['refused', 'keptaway', 'delayed', 'deal'], q20: ['leak'],
    q21: 'Sales wanted the CRM bot on all client records, "every" account.\nOur CTO said no, so we limited it to two reps.',
    q26: 'no', q27: ['spreadsheets', 'ai_bought'], q28: 'Built an internal AI proxy, about $20k a year',
    idp1: 'one', idp2: ['okta', 'other'], idp2o: 'Keycloak', idp3: 'manual', idp4: 'team', idp5: ['crm', 'db'], idp6: 'cloud', idp7: ['personal', 'keys'],
  }),
  paste: Object.assign({}, base, {
    q1: 'ceo', q2: '11-49', q3: 'accounting', q5: ['legal'],
    q8: 'paste', q17: ['contacts', 'financials'],
    q19: ['none'], q20: ['none'], q21: "hasn't come up", q26: 'unsure_doubt',
    q31: 'later', q29: 'ceo',
  }),
  noaiYes: Object.assign({}, base, {
    q1: 'biz', q2: '201-500', q3: 'manufacturing', q5: ['untried'],
    q7: { people: 'complete', ai: 'na' },
    q8: 'neither', q18: 'yes', q19: ['review'], q20: ['close'], q21: 'Ops asked for an AI ordering assistant; the owner said wait.',
    q27: ['nothing_yet'], q31: 'no', name: undefined, contact: undefined,
  }),
  noaiNo: Object.assign({}, base, {
    q1: 'other', q2: '1-10', q3: 'hospitality', q5: ['nothing'],
    q4: { sales: ['neither'], finance: ['neither'], ops: ['neither'], hr: ['neither'], eng: ['neither'] },
    q8: 'neither', q18: 'no', q27: ['nothing_np'], q31: 'no', name: undefined, contact: undefined,
  }),
  unsure: Object.assign({}, base, { q8: 'unsure', q18: 'unsure', q5: ['notime'], q27: ['settings', 'people_tool'], q28: 'Okta SSO' }),
};

const ord = (qs) => qs.filter((q) => /^q\d+$/.test(q)).map((q) => +q.slice(1));
const sorted = (a) => a.every((x, i) => i === 0 || a[i - 1] < x);

(async () => {
  // ===== 1. Paths =====
  const EXPECT = {
    connected: ['About you and your company', 'AI at your company', 'What slowed AI down, if anything', 'Where things stand', 'Your connected AI tools', 'The most recent AI tool you connected', 'Your AI tools over time', 'The last 12 months', 'One recent example', 'Access for people', 'Logins and access systems', 'Your systems', 'Keeping track of access', 'Last few'],
    paste: ['About you and your company', 'AI at your company', 'What slowed AI down, if anything', 'Where things stand', 'Copying and pasting into AI', 'The last 12 months', 'One recent example', 'Access for people', 'Logins and access systems', 'Your systems', 'Keeping track of access', 'Last few'],
    noaiYes: ['About you and your company', 'AI at your company', 'What slowed AI down, if anything', 'Where things stand', 'AI and company data', 'The last 12 months', 'One recent example', 'Access for people', 'Logins and access systems', 'Your systems', 'Keeping track of access', 'Last few'],
    noaiNo: ['About you and your company', 'AI at your company', 'What slowed AI down, if anything', 'Where things stand', 'AI and company data', 'Access for people', 'Logins and access systems', 'Your systems', 'Keeping track of access', 'Last few'],
  };
  EXPECT.unsure = EXPECT.noaiNo;
  const QSET = {
    connected: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31],
    paste: [1, 2, 3, 4, 5, 7, 8, 17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 29, 30, 31],
    noaiYes: [1, 2, 3, 4, 5, 7, 8, 18, 19, 20, 21, 22, 23, 24, 25, 27, 29, 30, 31],
    noaiNo: [1, 2, 3, 4, 5, 7, 8, 18, 22, 23, 24, 25, 27, 29, 30, 31],
    unsure: [1, 2, 3, 4, 5, 7, 8, 18, 22, 23, 24, 25, 27, 28, 29, 30, 31],
  };
  const IDP_ALL = ['idp8', 'idp1', 'idp2', 'idp2o', 'idp3', 'idp4', 'idp5', 'idp6', 'idp7'];
  const IDP_BASIC = ['idp1', 'idp2', 'idp4', 'idp5', 'idp6'];
  const IDPSET = { connected: IDP_ALL, paste: IDP_BASIC, noaiYes: IDP_BASIC, noaiNo: IDP_BASIC, unsure: IDP_BASIC };
  const PATHNAME = { connected: 'connected', paste: 'paste', noaiYes: 'noai', noaiNo: 'noai', unsure: 'noai' };
  const runs = {};
  for (const k of Object.keys(P)) {
    const r = await take(P[k], { url: 'https://example.github.io/survey/?src=cold&ref=jane' });
    runs[k] = r;
    checkEq(`${k}: screens in order`, r.screens.map((s) => s.title), EXPECT[k]);
    const shown = ord(r.screens.flatMap((s) => s.qs));
    checkEq(`${k}: questions shown`, shown, QSET[k]);
    check(`${k}: questions in spec order`, sorted(shown), shown);
    check(`${k}: one response sent`, r.t.sent.length === 1, r.t.sent.length);
    check(`${k}: thank-you shown`, r.t.heading() === 'Thank you!');
    const p = r.payload;
    checkEq(`${k}: payload columns`, Object.keys(p).sort(), ['answers', 'completed_at', 'contact', 'duration_seconds', 'id', 'lang', 'name', 'path', 'ref', 'source', 'survey_version', 'user_agent', 'wants_call']);
    checkEq(`${k}: language stored`, p.lang, 'en');
    checkEq(`${k}: sign-in questions shown`, r.screens.flatMap((s) => s.qs).filter((q) => q.startsWith('idp')), IDPSET[k]);
    checkEq(`${k}: path`, p.path, PATHNAME[k]);
    checkEq(`${k}: source/ref`, [p.source, p.ref], ['cold', 'jane']);
    check(`${k}: id is a uuid`, /^[0-9a-f-]{36}$/.test(p.id), p.id);
    check(`${k}: duration integer`, Number.isInteger(p.duration_seconds), p.duration_seconds);
    checkEq(`${k}: wants_call`, p.wants_call, P[k].q31);
    // stored answers = exactly the questions shown (+ derived q6/q13), with the persona's values
    const want = {};
    for (const n of QSET[k]) { const id = 'q' + n; if (P[k][id] !== undefined) want[id] = P[k][id]; }
    for (const id of IDPSET[k]) want[id] = P[k][id];
    if (P[k].name) { want.name = P[k].name; want.contact = P[k].contact; }
    const rb = (P[k].q5 || []).filter((v) => SURVEY.REAL_BLOCKERS.includes(v));
    if (rb.length === 1) want.q6 = rb[0];
    if (rb.length === 0) delete want.q6;
    const got = Object.assign({}, p.answers);
    checkEq(`${k}: stored answers exact`, Object.keys(got).sort(), Object.keys(want).sort());
    for (const id of Object.keys(want)) {
      const g = got[id], w = want[id];
      const same = Array.isArray(w) ? eq([...g].sort(), [...w].sort()) : typeof w === 'string' ? g === w.trim() : eq(g, w);
      check(`${k}: answer ${id}`, same, { got: g, want: w });
    }
    const r2 = r.screens.map((s) => s.progress.step);
    check(`${k}: progress shown on every screen`, r.screens.every((s) => !s.progress.hidden), r2);
  }
  // Q6 is only on screen when 2+ real blockers
  checkEq('connected: Q6 on blockers screen', runs.connected.screens[2].qs, ['q5', 'q6']);
  checkEq('paste: Q6 hidden with one blocker, auto-filled', [runs.paste.screens[2].qs, runs.paste.payload.answers.q6], [['q5'], 'legal']);
  check('noai: no Q6 when only an exclusive Q5 option', runs.noaiNo.payload.answers.q6 === undefined);
  // name/contact
  check('connected (yes): name/contact top-level', runs.connected.payload.name === 'Alex Test' && runs.connected.payload.contact === 'alex@example.com');
  check('noai (no thanks): name optional, null', runs.noaiNo.payload.name === null && runs.noaiNo.payload.contact === null);

  // ===== 2. Conditional logic =====
  {
    const t = open({ config: DB }); t.start();
    fill(t, 'q1', 'ceo'); fill(t, 'q2', '50-200'); fill(t, 'q3', 'legal'); t.next();
    fill(t, 'q4', base.q4);
    // grid exclusives
    t.grid('q4', 'finance', 'uses'); // finance had 'neither' -> now only uses
    t.grid('q4', 'ops', 'held');
    t.grid('q4', 'hr', 'dk');
    t.next();
    t.pick('q5', 'cost', 'vendor', 'legal');
    checkEq('Q6 options = ticked real blockers', [...t.d.querySelectorAll('#block-q6 input')].map((i) => i.value), ['cost', 'vendor', 'legal']);
    const r6 = t.d.querySelector('#block-q6 input[value=vendor]');
    r6.focus(); r6.click();
    check('Q6: focus stays on the radio just picked (keyboard users)', t.d.activeElement && t.d.activeElement.isConnected && t.d.activeElement.value === 'vendor', t.d.activeElement && t.d.activeElement.tagName);
    t.pick('q5', 'vendor'); // untick the chosen one
    check('Q6 answer cleared when its blocker is unticked', !JSON.parse(t.w.localStorage.getItem('aiSurvey.v13.progress')).answers.q6);
    t.pick('q5', 'nothing');
    checkEq('Q5 "Nothing" clears the rest', [...t.d.querySelectorAll('#block-q5 input:checked')].map((i) => i.value), ['nothing']);
    check('Q6 hidden after Nothing', !t.visibleQuestions().includes('q6'));
    t.pick('q5', 'cost');
    checkEq('Q5 a real option clears Nothing', [...t.d.querySelectorAll('#block-q5 input:checked')].map((i) => i.value), ['cost']);
    t.pick('q5', 'unsure');
    checkEq('Q5 Not sure exclusive', [...t.d.querySelectorAll('#block-q5 input:checked')].map((i) => i.value), ['unsure']);
    t.pick('q5', 'cost'); t.next();
    const st = JSON.parse(t.w.localStorage.getItem('aiSurvey.v13.progress'));
    checkEq('Q4 grid exclusives', st.answers.q4, { sales: ['uses', 'held'], finance: ['uses'], ops: ['held'], hr: ['dk'], eng: ['uses'] });
    // Q7 grid needs both rows
    t.grid('q7', 'people', 'complete'); t.pick('q8', 'connected'); t.next();
    checkEq('Q7 grid with a missing row blocks', t.errors(), ['q7']);
    check('grid error message', /each row/.test(t.d.querySelector('#block-q7 .qerror').textContent));
    check('error summary announced', t.d.getElementById('error-summary').getAttribute('role') === 'alert' && !t.d.getElementById('error-summary').hidden);
    t.grid('q7', 'ai', 'gaps'); t.next();
    t.pick('q9', 'unsure'); t.pick('q9', 'crm');
    checkEq('Q9 Not sure is exclusive', [...t.d.querySelectorAll('#block-q9 input:checked')].map((i) => i.value), ['crm']);
    t.pick('q10', '1-2'); t.pick('idp8', 'unsure'); t.pick('idp8', 'chatbot');
    checkEq('AI kinds: Not sure is exclusive', [...t.d.querySelectorAll('#block-idp8 input:checked')].map((i) => i.value), ['chatbot']);
    t.pick('q11', 'no'); t.next();
    t.pick('q12', 'none');
    check('Q13 hidden when Q12 = None', !t.visibleQuestions().includes('q13'));
    t.pick('q12', '1-2');
    check('Q13 back when Q12 changes', t.visibleQuestions().includes('q13'));
    t.pick('q14', 'yes_did'); t.next();
    checkEq('Q13 required when shown', t.errors(), ['q13']);
    t.pick('q12', 'none'); t.next();
    check('Q13 not required when hidden', t.errors().length === 0, t.errors());
  }

  // ===== 3. Changing your mind =====
  {
    const t = open({ config: DB }); t.start();
    const a = Object.assign({}, P.connected);
    for (let i = 0; i < 8; i++) { fillScreen(t, a); t.next(); } // through 'events', now on 'story'
    check('changing mind: reached story screen', t.heading() === 'One recent example', t.heading());
    // go back to 'today' and switch to paste
    for (let i = 0; i < 5; i++) t.back();
    check('back reaches Where things stand', t.heading() === 'Where things stand', t.heading());
    t.pick('q8', 'paste'); t.next();
    check('switch to paste -> paste screen', t.heading() === 'Copying and pasting into AI', t.heading());
    const b = Object.assign({}, P.paste, { q31: 'later' });
    for (let i = 0; i < 14 && t.heading() !== 'Thank you!'; i++) {
      if (t.heading() === 'The last 12 months') { /* keep the earlier answers */ } else if (t.heading() === 'One recent example') fillScreen(t, a); else fillScreen(t, b);
      t.next(); await t.settle();
    }
    const p = t.sent[0].body;
    const stale = ['q9', 'q10', 'idp8', 'q11', 'q12', 'q13', 'q14', 'q15', 'q16'].filter((q) => q in p.answers);
    checkEq('connected -> paste: no stale Part 3 answers stored', stale, []);
    checkEq('connected -> paste: path', p.path, 'paste');
    check('connected -> paste: kept Part 5 answers', eq(p.answers.q19, P.connected.q19));
  }
  {
    // connected with Q12 None, then switch Q12 to 6+: Q13 must be asked and the derived 'inherited' must go
    const a = Object.assign({}, P.connected, { q12: 'none', q13: undefined });
    const t = open({ config: DB }); t.start();
    for (let i = 0; i < 6; i++) { fillScreen(t, a); t.next(); } // now on 'overtime'
    t.back(); t.pick('q12', '6+'); t.next();
    checkEq('Q12 None -> 6+: Q13 now required', t.errors(), ['q13']);
    t.pick('q13', 'central'); t.next();
    for (let i = 0; i < 10 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, a); t.next(); await t.settle(); }
    checkEq('Q12 None -> 6+: stored Q13 is the real answer', t.sent[0].body.answers.q13, ['central']);
  }
  {
    // Q18 yes then back to no: Part 5 answers dropped
    const a = Object.assign({}, P.noaiYes);
    const t = open({ config: DB }); t.start();
    for (let i = 0; i < 7; i++) { fillScreen(t, a); t.next(); } // through story
    for (let i = 0; i < 3; i++) t.back();
    check('back to Q18 screen', t.heading() === 'AI and company data', t.heading());
    t.pick('q18', 'no'); t.next();
    check('Q18 no skips to people', t.heading() === 'Access for people', t.heading());
    for (let i = 0; i < 7 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, a); t.next(); await t.settle(); }
    const ans = t.sent[0].body.answers;
    checkEq('Q18 yes -> no: Part 5 answers dropped', ['q19', 'q20', 'q21'].filter((q) => q in ans), []);
  }
  {
    // Q27 bought -> unticked: stale Q28 dropped
    const t = open({ config: DB }); t.start();
    const a = Object.assign({}, P.paste);
    for (let i = 0; i < 10; i++) { fillScreen(t, a); t.next(); } // on tracking
    check('on tracking screen', t.heading() === 'Keeping track of access', t.heading());
    t.pick('q25', 'days'); t.pick('q26', 'no'); t.pick('q27', 'ai_bought');
    check('Q28 appears after a purchase', t.visibleQuestions().includes('q28'));
    t.type('q28', 'Some tool 5k'); t.pick('q27', 'nothing_yet');
    check('Q28 hides when Nothing yet', !t.visibleQuestions().includes('q28'));
    t.next();
    for (let i = 0; i < 3 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, a); t.next(); await t.settle(); }
    check('stale Q28 not stored', !('q28' in t.sent[0].body.answers), t.sent[0].body.answers.q28);
  }

  // ===== 4. Validation =====
  {
    const t = open({ config: DB }); t.start();
    t.next();
    checkEq('empty first screen blocks all three', t.errors(), ['q1', 'q2', 'q3']);
    check('message clear', t.d.getElementById('error-summary').textContent === '3 questions still need an answer.');
    fillScreen(t, P.paste); t.next(); fillScreen(t, P.paste); t.next(); fillScreen(t, P.paste); t.next(); fillScreen(t, P.paste); t.next();
    check('paste screen', t.heading() === 'Copying and pasting into AI');
    t.next();
    check('Q17 optional: can continue empty', t.heading() === 'The last 12 months', t.heading());
    t.next(); checkEq('Q19/Q20 required', t.errors(), ['q19', 'q20']);
    fillScreen(t, P.paste); t.next();
    t.type('q21', '   '); t.next(); checkEq('Q21 whitespace does not count', t.errors(), ['q21']);
    for (let i = 0; i < 5; i++) { fillScreen(t, P.paste); t.next(); }
    t.pick('q31', 'no'); t.next(); await t.settle();
    checkEq('Q29/Q30 required, name not required on No thanks', t.errors(), ['q29', 'q30']);
    t.pick('q31', 'later'); t.select('q29', 'ceo'); t.select('q30', 'none'); t.next();
    checkEq('Maybe later requires name and contact', t.errors(), ['name', 'contact']);
    check('optional tag removed when required', t.d.querySelector('[data-opt="name"]').textContent === '');
  }

  // ===== 5. Storage =====
  {
    const t = open({ config: DB }); t.w.__fetchStatus = [503, 201]; t.start();
    for (let i = 0; i < 11; i++) { fillScreen(t, P.paste); t.next(); await t.settle(); }
    check('on last screen', t.heading() === 'Last few', t.heading());
    fillScreen(t, P.paste); t.next(); await t.settle();
    check('failure: stays on form', t.heading() === 'Last few');
    check('failure: retry button', t.d.getElementById('next').textContent === 'Try sending again' && !t.d.getElementById('next').disabled);
    check('failure: message', /couldn't be sent/.test(t.d.getElementById('error-summary').textContent));
    check('failure: progress kept', !!t.w.localStorage.getItem('aiSurvey.v13.progress'));
    t.next(); await t.settle();
    check('retry: sent and thanked', t.sent.length === 2 && t.heading() === 'Thank you!');
    check('retry: same id', t.sent[0].body.id === t.sent[1].body.id);
    const req = t.sent[1];
    checkEq('request url', req.url, 'https://abc.supabase.co/rest/v1/responses');
    checkEq('request headers', req.init.headers, { 'Content-Type': 'application/json', apikey: 'eyJanon.key', Prefer: 'return=minimal', Authorization: 'Bearer eyJanon.key' });
    check('progress cleared after send', !t.w.localStorage.getItem('aiSurvey.v13.progress'));
    check('done flag set', !!t.w.localStorage.getItem('aiSurvey.v13.submitted'));
  }
  {
    const t = open({ config: Object.assign({}, DB, { supabaseAnonKey: 'sb_publishable_abc' }) }); t.start();
    for (let i = 0; i < 11; i++) { fillScreen(t, P.paste); t.next(); await t.settle(); }
    fillScreen(t, P.paste); t.next(); await t.settle();
    checkEq('publishable key: apikey only', t.sent[0] && t.sent[0].init.headers, { 'Content-Type': 'application/json', apikey: 'sb_publishable_abc', Prefer: 'return=minimal' });
  }
  {
    const t = open({ config: DB }); t.w.__fetchStatus = [409]; t.start();
    for (let i = 0; i < 12; i++) { fillScreen(t, P.paste); t.next(); await t.settle(); }
    check('409 (already saved) counts as success', t.heading() === 'Thank you!');
  }
  {
    // honeypot
    const t = open({ config: DB }); t.start();
    for (let i = 0; i < 11; i++) { fillScreen(t, P.paste); t.next(); }
    const hp = t.d.querySelector('input.hp');
    check('honeypot present, hidden from AT and tab order', hp && hp.getAttribute('aria-hidden') === 'true' && hp.getAttribute('tabindex') === '-1');
    hp.value = 'http://spam'; hp.dispatchEvent(new t.w.Event('input'));
    fillScreen(t, P.paste); t.next(); await t.settle();
    check('honeypot: nothing sent, thank-you shown', t.sent.length === 0 && t.heading() === 'Thank you!');
  }
  {
    // test mode
    const t = open(); // real config.js (empty) = test mode
    check('test mode: welcome says so', /Test mode/.test(t.d.querySelector('.welcome').textContent));
    t.start();
    for (let i = 0; i < 14 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, P.connected); t.next(); await t.settle(); }
    const list = t.localResponses();
    check('test mode: stored locally, nothing fetched', list.length === 1 && t.sent.length === 0);
    check('test mode: thank-you says browser only', /browser only/.test(t.d.querySelector('.done').textContent));
    checkEq('test mode: same shape as DB payload', Object.keys(list[0]).sort(), Object.keys(runs.connected.payload).sort());
  }
  {
    // resume after reload
    const t1 = open({ config: DB, url: 'https://x.github.io/s/?src=friends' }); t1.start();
    for (let i = 0; i < 4; i++) { fillScreen(t1, P.connected); t1.next(); }
    t1.pick('q9', 'crm');
    const storage = { 'aiSurvey.v13.progress': t1.w.localStorage.getItem('aiSurvey.v13.progress') };
    const t2 = open({ config: DB, url: 'https://x.github.io/s/', storage });
    check('resume: lands on the same screen', t2.heading() === 'Your connected AI tools', t2.heading());
    check('resume: answer restored', t2.d.querySelector('#block-q9 input[value=crm]').checked);
    for (let i = 0; i < 14 && t2.heading() !== 'Thank you!'; i++) { fillScreen(t2, P.connected); t2.next(); await t2.settle(); }
    const p = t2.sent[0].body;
    check('resume: same id and source kept', p.id === JSON.parse(storage['aiSurvey.v13.progress']).id && p.source === 'friends', [p.source]);
    checkEq('resume: Q9 not doubled', [...p.answers.q9].sort(), ['crm', 'email']);
  }
  {
    // supabase.sql vs payload
    const sql = fs.readFileSync(path.join(__dirname, '..', 'setup', 'supabase.sql'), 'utf8');
    const cols = [...sql.matchAll(/^\s{2}([a-z_]+)\s+(uuid|timestamptz|text|jsonb|integer)/gm)].map((m) => m[1]);
    checkEq('sql columns = payload columns + created_at', cols.filter((c) => c !== 'created_at').sort(), Object.keys(runs.connected.payload).sort());
    check('sql: RLS on', /enable row level security/.test(sql));
    check('sql: anon insert only', /revoke all on public\.responses from anon/.test(sql) && /grant insert on public\.responses to anon/.test(sql) && !/for select/.test(sql));
    const p = runs.connected.payload;
    check('payload fits short_fields', (p.source || '').length <= 40 && (p.ref || '').length <= 80 && p.user_agent.length <= 300);
  }

  // ===== 6. Scoring =====
  const s = (k, o) => score(runs[k].payload.answers, o);
  {
    const c = s('connected', { q21Score: 4, spendNamed: true });
    // Behaviour: Q19 refused3+keptaway3+delayed2+deal3=11 -> cap 9; Q20 leak 4; Q27 ai_bought named 4; Q21 4 = 21
    checkEq('connected behaviour', c.behaviour, 21);
    // Problem: Q12 3-5 2, Q13 perapp 2, Q14 allornone+Q22 some 3, Q15 2, Q16 never 3, Q23 4-6 2, Q24 some 2, Q25 couldnt 3, Q26 no 2, Q27 spreadsheets 2 = 23
    checkEq('connected problem', c.problem, 23);
    // Profile: cto 2, 50-200 3, teams sales+eng 2, 3-5 tools 1, q29 cto = q1 2 = 10
    checkEq('connected profile', c.profile, 10);
    // vis: q16 never, q25 couldnt, q26 no (connected) = 3
    checkEq('connected visibility', [c.visibilityCount, c.lowVisibility], [3, true]);
    // gaps: ai complete + q26 no/q16 never; people mostly + q24 some
    checkEq('connected gaps', [c.gapAI, c.gapPeople], [true, true]);
    // A-AI: perapp, q15 yes, q16 never = 3; A-gen: q23 4-6, q24 some, spreadsheets = 3; B: q14 allornone+limits, refused, keptaway = 3
    checkEq('connected A/B', [c.aAI, c.aGen, c.b, c.label], [3, 3, 3, 'Both']);
    checkEq('connected decision', [c.decision, c.strongest], ['Interview now', true]);
    const c2 = s('connected', { q21Score: 0, spendNamed: false });
    // Behaviour 9+4+2+0 = 15; proof via Q20 leak -> still interview; strongest needs 2 -> serious only = 1
    checkEq('connected, story 0 + spend not named', [c2.behaviour, c2.decision, c2.strongest], [15, 'Interview now', false]);
  }
  {
    const p = s('paste', { q21Score: 0 });
    checkEq('paste behaviour', p.behaviour, 0);
    // Problem: q23 4-6 2, q24 some 2, q25 couldnt 3, q26 doubt 0, q27 spreadsheets 2 = 9
    checkEq('paste problem / bar', [p.problem, p.problemBar], [9, 5]);
    // Profile: ceo 2, 11-49 2, teams 2, q29 ceo match 2 = 8
    checkEq('paste profile', p.profile, 8);
    // vis: q26 doubt 1, q25 couldnt 1 = 2 -> low
    checkEq('paste visibility', [p.visibilityCount, p.lowVisibility], [2, true]);
    checkEq('paste gaps', [p.gapAI, p.gapPeople], [true, true]);
    checkEq('paste label/decision', [p.label, p.decision], ['not readable', 'Maybe']);
  }
  {
    const n = s('noaiYes', { q21Score: 1 });
    // Behaviour: review 2 + close 3 + story 1 = 6
    checkEq('noaiYes behaviour', n.behaviour, 6);
    checkEq('noaiYes decision (No thanks wins)', n.decision, 'No invite');
    // Problem: q23 2 + q24 2 + q25 3 = 7 (nothing_yet 0)
    checkEq('noaiYes problem', n.problem, 7);
    // Profile: biz 0, 201-500 3, teams 2 = 5; q29 cto != biz
    checkEq('noaiYes profile', n.profile, 5);
    checkEq('noaiYes gaps (no AI -> none)', [n.gapAI, n.gapPeople], [false, false]);
    const nn = s('noaiNo', {});
    checkEq('noaiNo', [nn.behaviour, nn.profile, nn.decision], [0, 0, 'No invite']);
    // same answers but Q31 yes: problem 7 >= 5 but needs AI contact; Q4 none held, Q5 nothing, Q18 no -> Not now
    const nn2 = score(Object.assign({}, runs.noaiNo.payload.answers, { q31: 'yes' }), {});
    checkEq('noaiNo with yes: no AI contact -> Not now', nn2.decision, 'Not now');
    const u = s('unsure', {});
    // Q27 people_tool + settings: 1 once; held back sales -> AI contact
    checkEq('unsure: q27 general access once', u.problem, 2 + 2 + 3 + 1);
    checkEq('unsure: Maybe via held-back team', u.decision, 'Maybe');
  }
  {
    // Decision-rule edge cases straight on the scorer
    const big = Object.assign({}, runs.connected.payload.answers, { q2: '2000+' });
    checkEq('rule 2: size out -> Maybe', score(big, { q21Score: 4, spendNamed: true }).decision, 'Maybe');
    const noProof = Object.assign({}, runs.connected.payload.answers, { q20: ['close'], q27: ['spreadsheets'] });
    const np = score(noProof, { q21Score: 1 });
    checkEq('rule 3: B>=7 without proof -> Maybe', [np.behaviour, np.decision], [9 + 3 + 1, 'Maybe']);
    const small = Object.assign({}, runs.connected.payload.answers, { q2: '11-49' });
    check('11-49 flagged as own group', score(small, { q21Score: 4 }).why.includes('11-49 group'));
    const q20cap = score({ q8: 'connected', q20: ['leak', 'changed', 'close'] }, {});
    checkEq('Q20 cap 4', q20cap.behaviour, 4);
    // Unscored Q28 must not count as named spend on its own (it is a hand judgement)
    const vague = Object.assign({}, runs.connected.payload.answers, { q28: 'not sure' });
    check('Q28 "not sure" is not auto-counted as named AI spend', score(vague, { q21Score: 0 }).behaviour === 9 + 4 + 2, score(vague, { q21Score: 0 }).behaviour);
  }

  // ===== 6b. Admin CSV parsing =====
  {
    const html = fs.readFileSync(path.join(__dirname, '..', 'admin', 'index.html'), 'utf8');
    const inline = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://x.github.io/s/admin/', runScripts: 'outside-only' });
    const w = dom.window;
    w.eval(fs.readFileSync(path.join(__dirname, '..', 'docs', 'questions.js'), 'utf8'));
    w.eval(fs.readFileSync(path.join(__dirname, '..', 'admin', 'score.js'), 'utf8'));
    w.eval(inline);
    const cols = ['id', 'created_at', 'survey_version', 'path', 'source', 'ref', 'name', 'contact', 'wants_call', 'lang', 'answers', 'duration_seconds', 'user_agent', 'completed_at'];
    const cell = (v) => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const rowsIn = Object.values(runs).map((r) => r.payload);
    // one row whose JSON holds a literal newline too (pretty JSON), as some exports do
    const pretty = Object.assign({}, runs.connected.payload, { id: '11111111-1111-4111-8111-111111111111' });
    const lines = [cols.join(',')].concat(rowsIn.map((p) => cols.map((c) => cell(p[c])).join(',')),
      [cols.map((c) => (c === 'answers' ? '"' + JSON.stringify(pretty.answers, null, 1).replace(/"/g, '""') + '"' : cell(pretty[c]))).join(',')]);
    const loadCSV = async (text) => {
      const input = w.document.getElementById('file');
      Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'responses_rows.csv', text: async () => text }] });
      input.dispatchEvent(new w.Event('change'));
      await new Promise((r) => setTimeout(r, 20));
      return w.document.getElementById('count').textContent;
    };
    checkEq('admin: CSV with JSON answers parsed', await loadCSV(lines.join('\r\n') + '\r\n'), (rowsIn.length + 1) + ' responses');
    const stories = [...w.document.querySelectorAll('.story')].map((n) => n.textContent);
    check('admin: Q21 with quotes, commas and newline intact', stories.includes(P.connected.q21.trim()), stories);
    w.document.querySelector('[data-tab=results]').click();
    check('admin: results table rendered', w.document.querySelectorAll('tbody tr').length === rowsIn.length + 1);
    const tableText = w.document.querySelector('table').textContent;
    check('admin: sign-in summary shown', /SSO for most tools; Okta, Keycloak; access set by hand in each app/.test(tableText), tableText.slice(0, 400));
    check('admin: systems summary shown', /A CRM, Our own databases or a data warehouse; Mostly in the cloud; AI kinds: built into software, home-built agents; AI uses: .*An API key or token; Run by: An in-house IT or security team/.test(tableText), tableText.slice(0, 600));
    w.document.querySelector('[data-tab=summary]').click();
    const sum = w.document.getElementById('view').textContent;
    check('admin: summary has sign-in, systems and language', /How staff sign in/.test(sum) && /Okta/.test(sum) && /Where systems run/.test(sum) && /Language/.test(sum), sum.slice(-600));
    check('admin: CSV with a UTF-8 BOM (Excel re-save) still loads', (await loadCSV('﻿' + lines.join('\n'))) === (rowsIn.length + 1) + ' responses');
  }

  // ===== 7. Experience checks =====
  {
    // progress never jumps backwards along a path (no-AI + Q18 yes is the risky one)
    for (const k of Object.keys(runs)) {
      const pcts = runs[k].screens.map((x) => { const m = x.progress.step.match(/Step (\d+) of (\d+)/); return (m[1] - 1) / m[2]; });
      check(`${k}: progress percent increases between screens`, pcts.every((p, i) => i === 0 || p > pcts[i - 1]), runs[k].screens.map((x) => x.progress.step));
    }
    const t = open({ config: DB }); t.start();
    for (let i = 0; i < 4; i++) { fillScreen(t, P.noaiYes); t.next(); }
    const before = t.d.getElementById('progress-fill').style.width;
    t.pick('q18', 'yes');
    const after = t.d.getElementById('progress-fill').style.width;
    check('progress bar does not shrink when Q18 = Yes', parseInt(after) >= parseInt(before), { before, after });
    // time estimate vs spec's 12 minutes
    const first = runs.connected.screens[0].progress.time;
    check('first-screen time estimate matches the ~14 min the invite promises', /1[3-5] min/.test(first), first);
    const t2 = open({ config: DB });
    check('main region is not aria-live (screen readers re-read whole screens)', !t2.d.getElementById('app').hasAttribute('aria-live'));
    check('spec definitions of "AI tool" and "agent" are shown somewhere', /takes actions on its own/i.test(fs.readFileSync(path.join(__dirname, '..', 'docs', 'questions.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'docs', 'app.js'), 'utf8')));
  }

  // ===== 8. Greek version =====
  {
    const I18N = require('../docs/i18n.js');
    const EL = I18N.Q.el;
    const GREEK = /[Ͱ-Ͽἀ-῿]/;
    // Every question, option, row, column, screen and interface string has a Greek version.
    const gaps = [];
    for (const [id, q] of Object.entries(SURVEY.Q)) {
      const tr = EL[id];
      if (!tr || !tr.text) { gaps.push(id + '.text'); continue; }
      if (q.help && !tr.help) gaps.push(id + '.help');
      for (const key of ['options', 'rows', 'cols']) for (const o of q[key] || []) {
        const t = tr[key] && tr[key][o.v];
        if (t === undefined) gaps.push(`${id}.${key}.${o.v}`);
        else if (o.sub && !(typeof t === 'object' && t.sub)) gaps.push(`${id}.${key}.${o.v}.sub`);
      }
      for (const key of ['options', 'rows', 'cols']) for (const v of Object.keys((tr && tr[key]) || {})) if (!(q[key] || []).some((o) => String(o.v) === v)) gaps.push(`${id}.${key}.${v} (no such code)`);
    }
    for (const sc of SURVEY.SCREENS) {
      const tr = I18N.SCREENS.el[sc.id];
      if (!tr || !tr.title) gaps.push('screen ' + sc.id);
      else if (sc.intro && !tr.intro) gaps.push('screen ' + sc.id + '.intro');
    }
    for (const k of Object.keys(I18N.UI.en)) if (!(k in I18N.UI.el)) gaps.push('ui.' + k);
    checkEq('Greek covers every question, option, screen and button', gaps, []);
    const noGreek = Object.entries(EL).filter(([, tr]) => !GREEK.test(tr.text)).map(([id]) => id);
    checkEq('every Greek question text is in Greek', noGreek, []);

    // Taking the whole connected path in Greek from a ?lang=el link.
    const t = open({ config: DB, url: 'https://example.github.io/survey/?src=f1&lang=el' });
    check('lang=el: welcome in Greek', GREEK.test(t.d.querySelector('.welcome h1').textContent), t.d.querySelector('.welcome h1').textContent);
    check('lang=el: page language set', t.d.documentElement.lang === 'el');
    check('lang=el: switch offers English', t.d.querySelector('.welcome .lang-switch').textContent === 'English');
    t.start();
    const titles = [], latinOnly = [];
    for (let i = 0; i < 20 && !t.d.querySelector('.done'); i++) {
      titles.push(t.heading());
      for (const n of t.d.querySelectorAll('#app h2, #app .qtext, #app .help, #app .intro, #app .btn')) if (n.textContent.trim() && !GREEK.test(n.textContent)) latinOnly.push(n.textContent.trim());
      check('lang=el: progress in Greek on ' + t.heading(), /^Βήμα \d+ από \d+$/.test(t.progress().step) && /λεπτ/.test(t.progress().time), t.progress());
      fillScreen(t, P.connected); t.next(); await t.settle();
    }
    checkEq('lang=el: same screens as English, in Greek', titles, SURVEY.SCREENS.filter((sc) => runs.connected.screens.some((x) => x.title === sc.title)).map((sc) => I18N.SCREENS.el[sc.id].title));
    checkEq('lang=el: no English-only headings, questions or buttons', latinOnly, []);
    check('lang=el: thank-you in Greek', t.d.querySelector('.done h1').textContent === 'Σας ευχαριστώ!');
    const pe = t.sent[0].body;
    checkEq('lang=el: language stored', pe.lang, 'el');
    checkEq('lang=el: same answer codes as the English run', JSON.stringify(Object.keys(pe.answers).sort().map((k) => [k, k === 'q21' ? pe.answers[k] : pe.answers[k]])), JSON.stringify(Object.keys(runs.connected.payload.answers).sort().map((k) => [k, runs.connected.payload.answers[k]])));
    checkEq('lang=el: same score as English', SCORING.score(pe.answers, {}).decision, SCORING.score(runs.connected.payload.answers, {}).decision);
    checkEq('lang=el: source tag kept', pe.source, 'f1');
  }
  {
    // A phone set to Greek opens in Greek; one set to English opens in English.
    const g = open({ config: DB, languages: ['el-GR', 'en'] });
    check('Greek phone opens in Greek', g.d.documentElement.lang === 'el' && /Ξεκινήστε/.test(g.d.querySelector('.welcome .btn.primary').textContent));
    const e = open({ config: DB, languages: ['en-US'] });
    check('English phone opens in English', e.d.documentElement.lang === 'en');
    const l = open({ config: DB, languages: ['el-GR'], url: 'https://example.github.io/survey/?lang=en' });
    check('?lang=en link wins over a Greek phone', l.d.documentElement.lang === 'en');
  }
  {
    // Switching language mid-way keeps answers and changes the words.
    const t = open({ config: DB }); t.start();
    fillScreen(t, P.connected); t.next();
    t.grid('q4', 'sales', 'uses');
    t.click('#lang-top');
    check('switch: heading now Greek', t.heading() === 'Το AI στην εταιρεία σας', t.heading());
    check('switch: ticked answer still ticked', t.d.querySelector('#block-q4 input[name="f-q4-sales"][value="uses"]').checked);
    check('switch: top button now offers English', t.d.getElementById('lang-top').textContent === 'English');
    t.back();
    check('switch: earlier answers kept', t.d.querySelector('#block-q1 input[value="cto"]').checked);
    t.click('#lang-top');
    check('switch back: English again', t.heading() === 'About you and your company');
    t.click('#lang-top');
    const saved = JSON.parse(t.w.localStorage.getItem('aiSurvey.v13.progress'));
    checkEq('switch: language remembered on this device', saved.lang, 'el');
  }

  // ===== 9. Sign-in branch =====
  {
    const t = open({ config: DB }); t.start();
    const a = Object.assign({}, P.connected);
    for (let i = 0; i < 20 && t.heading() !== 'Logins and access systems'; i++) { fillScreen(t, a); t.next(); }
    checkEq('sign-in: everyone sees how staff sign in, which systems, and who runs them', t.visibleQuestions(), ['idp1', 'idp2', 'idp4']);
    t.pick('idp1', 'one');
    checkEq('sign-in: SSO shows which systems and how access is set', t.visibleQuestions(), ['idp1', 'idp2', 'idp3', 'idp4']);
    t.pick('idp2', 'other');
    checkEq('sign-in: "Another one" asks which', t.visibleQuestions(), ['idp1', 'idp2', 'idp2o', 'idp3', 'idp4']);
    check('sign-in: "Which other one?" is optional', t.d.querySelector('[data-opt="idp2o"]').textContent === ' (optional)');
    t.pick('idp2', 'unsure');
    checkEq('sign-in: Not sure clears the others', [...t.d.querySelectorAll('#block-idp2 input:checked')].map((i) => i.value), ['unsure']);
    t.pick('idp3', 'auto'); t.pick('idp1', 'separate');
    checkEq('sign-in: separate passwords hide how access is set', t.visibleQuestions(), ['idp1', 'idp2', 'idp4']);
    t.pick('idp2', 'entra'); t.pick('idp2', 'none');
    checkEq('sign-in: None of these clears the others', [...t.d.querySelectorAll('#block-idp2 input:checked')].map((i) => i.value), ['none']);
    t.pick('idp4', 'outside'); t.next();
    checkEq('systems: AI accounts asked on the connected path', t.visibleQuestions(), ['idp5', 'idp6', 'idp7']);
    for (let i = 0; i < 6 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, a); t.next(); await t.settle(); }
    const ans = t.sent[0].body.answers;
    checkEq('sign-in: hidden follow-ups not stored', ['idp2o', 'idp3'].filter((q) => q in ans), []);
    checkEq('sign-in: stored values', [ans.idp1, ans.idp2, ans.idp4], ['separate', ['none'], 'outside']);
  }

  // ---------- report ----------
  console.log(`${pass} checks passed, ${fails.length} failed, ${known.length} known issues.`);
  for (const f of fails) console.log('FAIL  ' + f);
  for (const k of known) console.log('KNOWN ' + k);
  process.exit(fails.length || (STRICT && known.length) ? 1 : 0);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
