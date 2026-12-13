// Walks every path of the survey in jsdom like a respondent would, checks the
// screens, branching, the two-part hand-off, validation, stored rows and scoring.
// Run: node test/paths.js        (exit 1 on any failure)
//      node test/paths.js --strict   (also fails on the KNOWN issues listed at the end)
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { open } = require('./harness');
const SURVEY = require('../docs/questions.js');
const { score } = require('../docs/admin/score.js');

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
    const note = t.d.querySelector('.part2-note');
    screens.push({ title: h, qs: t.visibleQuestions(), progress: t.progress(), note: note ? note.textContent : null, hasBack: !!t.d.querySelector('.actions.nav .btn.ghost') });
    const before = t.heading();
    t.next();
    await t.settle();
    if (t.heading() === before && t.errors().length) throw new Error('Blocked on "' + before + '": ' + t.errors().join(','));
  }
  const rows = t.sent.length ? t.sent.map((x) => x.body) : (t.w.__submissions || []);
  const payload = rows[rows.length - 1];
  return { t, screens, rows, payload };
}

// ---------- personas ----------
const base = {
  q1: 'cto', q2: '50-200', q3: 'software',
  q4: { sales: ['uses', 'held'], finance: ['neither'], ops: ['dk'], hr: ['neither'], eng: ['uses'] },
  q5: ['cost', 'worry_ai'], q6: 'worry_ai',
  q7: { people: 'mostly', ai: 'complete' },
  q22: 'some', q23: '4-6', acc1: '1-5h', q24: 'some',
  idp1: 'separate', idp2: ['entra'], idp4: 'one', idp5: ['erp', 'sheets'], idp6: 'onprem',
  q27: ['spreadsheets'],
  q30: 'finance', q31: 'yes', name: 'Alex Test', contact: 'alex@example.com',
};
const P = {
  // Strong fit: goes on to Part 2.
  connected: Object.assign({}, base, {
    q8: 'connected', q9: ['crm', 'email'], idp8: ['builtin', 'built'], acc1: '5-20h',
    q14: 'allornone', q16: 'never',
    q19: ['refused', 'keptaway', 'delayed', 'deal'], q20: ['leak'],
    q21: 'Sales wanted the CRM bot on all client records, "every" account.\nOur CTO said no, so we limited it to two reps.',
    q27: ['spreadsheets', 'ai_bought'], q28: 'Built an internal AI proxy, about $20k a year',
    idp1: 'one', idp2: ['okta', 'other'], idp2o: 'Keycloak', idp3: 'manual', idp4: 'team', idp5: ['crm', 'db'], idp6: 'cloud', idp7: ['personal', 'keys'],
  }),
  // Fit on the paste path: all-or-nothing access and less data given to AI.
  paste: Object.assign({}, base, {
    q1: 'ceo', q2: '11-49', q3: 'accounting', q5: ['legal'],
    q8: 'paste', q17: ['contacts', 'financials'], q22: 'no',
    q19: ['lessdata'], q20: ['none'], q21: "hasn't come up",
    q31: 'later',
  }),
  // Uses AI, but no sign of pain: stops after Part 1.
  light: Object.assign({}, base, {
    q8: 'connected', q7: { people: 'complete', ai: 'complete' },
    q14: 'yes_did', q16: '0-3m',
    q19: ['none'], q20: ['none'], q22: 'most', acc1: 'lt1h', q24: 'week',
  }),
  noaiYes: Object.assign({}, base, {
    q1: 'biz', q2: '201-500', q3: 'manufacturing',
    q7: { people: 'complete', ai: 'notapp' },
    q8: 'neither', q18: 'yes', q19: ['review'], q24: 'week', q31: 'no', name: undefined, contact: undefined,
  }),
  noaiNo: Object.assign({}, base, {
    q1: 'other', q2: '1-10', q3: 'hospitality',
    q8: 'neither', q18: 'no', q31: 'no', name: undefined, contact: undefined,
  }),
  unsure: Object.assign({}, base, { q8: 'unsure', q18: 'unsure' }),
};

const T1 = { about: 'About you and your company', today: 'AI and your company data', events: 'The last 12 months', people: 'Access for people', decisions: 'A short call' };
const T2 = { teams: 'AI in each team', blockers: 'What slowed AI down, if anything', connected: 'Your connected AI tools', paste: 'Copying and pasting into AI', story: 'One recent example', signin: 'Logins and access systems', systems: 'Your systems', tracking: 'Keeping track of access' };
const PART1_ALL = [T1.about, T1.today, T1.events, T1.people, T1.decisions];
const PART1_NOAI = [T1.about, T1.today, T1.people, T1.decisions];
const COLS = ['answers', 'completed_at', 'contact', 'duration_seconds', 'fit', 'id', 'lang', 'name', 'path', 'ref', 'session_id', 'source', 'stage', 'survey_version', 'user_agent', 'wants_call'];

// Fill Part 1 and send it, ending on the first Part 2 screen (or the thank-you).
async function throughPart1(t, ans) {
  for (let i = 0; i < 6 && !t.d.querySelector('.part2-note') && !t.d.querySelector('.done'); i++) {
    fillScreen(t, ans); t.next(); await t.settle();
  }
}

(async () => {
  // ===== 1. Paths through both parts =====
  const EXPECT = {
    connected: PART1_ALL.concat([T2.teams, T2.blockers, T2.connected, T2.signin, T2.systems, T2.tracking]),
    paste: PART1_ALL.concat([T2.teams, T2.blockers, T2.paste, T2.signin, T2.systems, T2.tracking]),
    light: PART1_ALL,
    noaiYes: PART1_ALL,
    noaiNo: PART1_NOAI,
    unsure: PART1_NOAI,
  };
  const P1Q = {
    connected: ['q1', 'q2', 'q3', 'q8', 'q7', 'q14', 'q16', 'q19', 'q20', 'q22', 'acc1', 'q24', 'q31', 'name', 'contact'],
    paste: ['q1', 'q2', 'q3', 'q8', 'q7', 'q19', 'q20', 'q22', 'acc1', 'q24', 'q31', 'name', 'contact'],
    noaiYes: ['q1', 'q2', 'q3', 'q8', 'q18', 'q7', 'q19', 'q22', 'acc1', 'q24', 'q31'],
    noaiNo: ['q1', 'q2', 'q3', 'q8', 'q18', 'q7', 'q22', 'acc1', 'q24', 'q31'],
  };
  P1Q.light = P1Q.connected;
  P1Q.unsure = P1Q.noaiNo.concat(['name', 'contact']);
  const P2Q = {
    connected: ['q4', 'q5', 'q6', 'q9', 'idp8', 'q23', 'idp1', 'idp2', 'idp2o', 'idp3', 'idp4', 'idp5', 'idp6', 'idp7', 'q27', 'q28', 'q30'],
    paste: ['q4', 'q5', 'q17', 'q23', 'idp1', 'idp2', 'idp4', 'idp5', 'idp6', 'q27', 'q30'],
  };
  const FIT = { connected: true, paste: true, light: false, noaiYes: false, noaiNo: false, unsure: false };
  const PATHNAME = { connected: 'connected', paste: 'paste', light: 'connected', noaiYes: 'noai', noaiNo: 'noai', unsure: 'noai' };
  const runs = {};
  for (const k of Object.keys(P)) {
    const r = await take(P[k], { url: 'https://example.github.io/survey/?src=cold&ref=jane' });
    runs[k] = r;
    checkEq(`${k}: fit rule`, SURVEY.fit(P[k]), FIT[k]);
    checkEq(`${k}: screens in order`, r.screens.map((s) => s.title), EXPECT[k]);
    const p1n = EXPECT[k].filter((x) => PART1_ALL.includes(x)).length;
    checkEq(`${k}: Part 1 questions`, r.screens.slice(0, p1n).flatMap((s) => s.qs), P1Q[k]);
    if (FIT[k]) checkEq(`${k}: Part 2 questions`, r.screens.slice(p1n).flatMap((s) => s.qs), P2Q[k]);
    check(`${k}: thank-you shown`, r.t.heading() === 'Thank you!');
    checkEq(`${k}: rows sent`, r.rows.map((x) => x.stage), FIT[k] ? ['screener', 'full'] : ['screener']);
    for (const row of r.rows) checkEq(`${k}: ${row.stage} row columns`, Object.keys(row).sort(), COLS);
    const first = r.rows[0], last = r.payload;
    check(`${k}: screener row id is the session id`, first.id === first.session_id && /^[0-9a-f-]{36}$/.test(first.id), first);
    if (FIT[k]) {
      check(`${k}: full row is a new row in the same session`, last.id !== first.id && last.session_id === first.id && /^[0-9a-f-]{36}$/.test(last.id));
      const p2 = r.screens[p1n];
      check(`${k}: Part 2 opens on questions, with the framing line on top`, p2.note && /answers are saved/.test(p2.note) && /great fit/.test(p2.note) && p2.qs.length > 0, p2);
      check(`${k}: framing line gives the minutes`, /about \d+ more minutes/.test(p2.note), p2.note);
      check(`${k}: no Back into Part 1 from the first Part 2 screen`, !p2.hasBack);
      check(`${k}: Part 1 answers repeated in the full row`, P1Q[k].every((q) => eq(first.answers[q], last.answers[q])));
      checkEq(`${k}: fit stored on both rows`, [first.fit, last.fit], [true, true]);
    } else {
      check(`${k}: no framing line anywhere`, r.screens.every((s) => !s.note));
      checkEq(`${k}: fit stored`, first.fit, false);
    }
    checkEq(`${k}: language stored`, last.lang, 'en');
    checkEq(`${k}: path`, last.path, PATHNAME[k]);
    checkEq(`${k}: source/ref`, [last.source, last.ref], ['cold', 'jane']);
    check(`${k}: duration integer`, Number.isInteger(last.duration_seconds), last.duration_seconds);
    checkEq(`${k}: wants_call`, last.wants_call, P[k].q31);
    checkEq(`${k}: version`, last.survey_version, 'v16');
    // stored answers = exactly the questions shown (+ derived q6), with the persona's values
    const shown = r.screens.flatMap((s) => s.qs);
    const want = {};
    for (const id of shown) if (P[k][id] !== undefined) want[id] = P[k][id];
    const rb = (P[k].q5 || []).filter((v) => SURVEY.REAL_BLOCKERS.includes(v));
    if (FIT[k] && rb.length === 1) want.q6 = rb[0];
    const got = Object.assign({}, last.answers);
    checkEq(`${k}: stored answers exact`, Object.keys(got).sort(), Object.keys(want).sort());
    for (const id of Object.keys(want)) {
      const g = got[id], w = want[id];
      const same = Array.isArray(w) ? eq([...g].sort(), [...w].sort()) : typeof w === 'string' ? g === w.trim() : eq(g, w);
      check(`${k}: answer ${id}`, same, { got: g, want: w });
    }
    check(`${k}: progress shown on every screen`, r.screens.every((s) => !s.progress.hidden));
  }
  checkEq('connected: Q6 on blockers screen', runs.connected.screens[6].qs, ['q5', 'q6']);
  checkEq('paste: Q6 hidden with one blocker, auto-filled', [runs.paste.screens[6].qs, runs.paste.payload.answers.q6], [['q5'], 'legal']);
  check('connected (yes): name/contact top-level on both rows', runs.connected.rows.every((x) => x.name === 'Alex Test' && x.contact === 'alex@example.com'));
  check('noai (no thanks): name and contact null', runs.noaiNo.payload.name === null && runs.noaiNo.payload.contact === null);
  checkEq('noai: Q20 (what an AI tool did) not asked without AI', 'q20' in runs.noaiYes.payload.answers, false);

  // ===== 1b. Fit rule edges =====
  {
    const f = SURVEY.fit;
    const quiet = { q8: 'neither', q18: 'no', q7: { people: 'complete', ai: 'notapp' }, q22: 'most', acc1: 'lt1h', q24: 'week', q31: 'yes' };
    check('fit: no pain, no AI -> stop', !f(quiet));
    check('fit: lots of people-access pain without AI still goes on (7+ points)', f(Object.assign({}, quiet, { q22: 'no', acc1: '20h+', q24: 'mostly' })));
    check('fit: 5 points without AI contact -> stop', !f(Object.assign({}, quiet, { q22: 'no', acc1: '20h+' })));
    check('fit: 5 points with AI pasted -> go on', f(Object.assign({}, quiet, { q8: 'paste', q22: 'no', acc1: '20h+' })));
    check('fit: a refused AI request counts as AI contact', f(Object.assign({}, quiet, { q19: ['refused'], q22: 'some', acc1: '1-5h' })));
    check('fit: said no to a call still goes on when there is pain', f(Object.assign({}, P.connected, { q31: 'no' })));
    check('fit: one hard event is enough on its own', f({ q8: 'paste', q19: ['keptaway'] }) && f({ q8: 'connected', q19: ['stopped'] }));
    check('fit: an AI tool leaking data is enough on its own', f({ q8: 'connected', q20: ['leak'] }));
    check('fit: the core B case (all-or-nothing AI access, never checked) goes on', f({ q8: 'connected', q14: 'allornone', q16: 'never', q22: 'most' }));
    check('fit: all-or-nothing access plus a year without review goes on', f({ q8: 'connected', q14: 'allornone', q16: 'never', q22: 'some' }));
    const unsureBig = { q2: '2000+', q8: 'neither', q18: 'unsure', q7: { people: 'na', ai: 'na' }, q22: 'unsure_doubt', acc1: '20h+', q24: 'week' };
    checkEq('fit: "not sure" answers count once', SURVEY.fitPoints(unsureBig), 2);
    check('fit: a large company unsure about everything does not go on', !f(unsureBig));
    checkEq('fit: hours count less at 500+ people', [SURVEY.fitPoints({ q2: '501-2000', acc1: '20h+' }), SURVEY.fitPoints({ q2: '201-500', acc1: '20h+' })], [1, 3]);
    check('fit: q19 capped at 6 points', SURVEY.fitPoints({ q19: ['stopped', 'refused', 'keptaway', 'deal'] }) === 6);
    check('fit: "Doesn\'t apply" on the AI row is not a gap', SURVEY.fitPoints({ q7: { people: 'complete', ai: 'notapp' } }) === 0 && SURVEY.fitPoints({ q7: { people: 'gaps', ai: 'na' } }) === 2);
    check('fit: a 1 to 10 person company can go on', f(Object.assign({}, P.connected, { q2: '1-10' })));
  }

  // ===== 2. Conditional logic =====
  {
    const t = open({ config: DB }); t.start();
    fill(t, 'q1', 'ceo'); fill(t, 'q2', '50-200'); fill(t, 'q3', 'legal'); t.next();
    checkEq('today: Q18 hidden until Q8 says no AI', t.visibleQuestions(), ['q8', 'q7']);
    t.pick('q8', 'neither');
    checkEq('today: Q18 shows for no AI', t.visibleQuestions(), ['q8', 'q18', 'q7']);
    t.pick('q8', 'connected');
    checkEq('today: connected AI adds the two AI access questions', t.visibleQuestions(), ['q8', 'q7', 'q14', 'q16']);
    t.pick('q14', 'yes_did'); t.pick('q16', '0-3m');
    t.grid('q7', 'people', 'complete'); t.next();
    checkEq('Q7 grid with a missing row blocks', t.errors(), ['q7']);
    check('grid error message', /each row/.test(t.d.querySelector('#block-q7 .qerror').textContent));
    check('error summary announced', t.d.getElementById('error-summary').getAttribute('role') === 'alert' && !t.d.getElementById('error-summary').hidden);
    t.grid('q7', 'ai', 'gaps'); t.next();
    check('connected: events screen next', t.heading() === T1.events, t.heading());
    t.pick('q19', 'none'); t.pick('q19', 'refused');
    checkEq('Q19 None clears when a real one is ticked', [...t.d.querySelectorAll('#block-q19 input:checked')].map((i) => i.value), ['refused']);
    t.pick('q20', 'rns'); t.pick('q20', 'close');
    checkEq('Q20 options exclusive', [...t.d.querySelectorAll('#block-q20 input:checked')].map((i) => i.value), ['close']);
    t.next();
    for (let i = 0; i < 3 && !t.d.querySelector('.part2-note'); i++) { fillScreen(t, P.connected); t.next(); await t.settle(); }
    check('reached Part 2', t.heading() === T2.teams, t.heading());
    fill(t, 'q4', base.q4);
    t.grid('q4', 'finance', 'uses'); t.grid('q4', 'ops', 'held'); t.grid('q4', 'hr', 'dk');
    t.next();
    t.pick('q5', 'cost', 'vendor', 'legal');
    checkEq('Q6 options = ticked real blockers', [...t.d.querySelectorAll('#block-q6 input')].map((i) => i.value), ['cost', 'vendor', 'legal']);
    const r6 = t.d.querySelector('#block-q6 input[value=vendor]');
    r6.focus(); r6.click();
    check('Q6: focus stays on the radio just picked (keyboard users)', t.d.activeElement && t.d.activeElement.isConnected && t.d.activeElement.value === 'vendor');
    t.pick('q5', 'vendor');
    check('Q6 answer cleared when its blocker is unticked', !JSON.parse(t.w.localStorage.getItem('aiSurvey.v16.progress')).answers.q6);
    t.pick('q5', 'nothing');
    checkEq('Q5 "Nothing" clears the rest', [...t.d.querySelectorAll('#block-q5 input:checked')].map((i) => i.value), ['nothing']);
    check('Q6 hidden after Nothing', !t.visibleQuestions().includes('q6'));
    t.pick('q5', 'unsure');
    checkEq('Q5 Not sure exclusive', [...t.d.querySelectorAll('#block-q5 input:checked')].map((i) => i.value), ['unsure']);
    t.pick('q5', 'cost'); t.next();
    const st = JSON.parse(t.w.localStorage.getItem('aiSurvey.v16.progress'));
    checkEq('Q4 grid exclusives', st.answers.q4, { sales: ['uses', 'held'], finance: ['uses'], ops: ['held'], hr: ['dk'], eng: ['uses'] });
    checkEq('connected tools screen', t.visibleQuestions(), ['q9', 'idp8']);
    t.pick('q9', 'unsure'); t.pick('q9', 'crm');
    checkEq('Q9 Not sure is exclusive', [...t.d.querySelectorAll('#block-q9 input:checked')].map((i) => i.value), ['crm']);
    t.pick('idp8', 'unsure'); t.pick('idp8', 'chatbot');
    checkEq('AI kinds: Not sure is exclusive', [...t.d.querySelectorAll('#block-idp8 input:checked')].map((i) => i.value), ['chatbot']);
    t.next();
    check('connected tools screen: no hidden requirement', t.errors().length === 0 && t.heading() === T2.signin, t.errors());
  }

  // ===== 3. Changing your mind =====
  {
    const t = open({ config: DB }); t.start();
    const a = Object.assign({}, P.connected);
    fillScreen(t, a); t.next(); fillScreen(t, a); t.next();
    check('changing mind: on events', t.heading() === T1.events, t.heading());
    fillScreen(t, a); t.back();
    check('back reaches the AI screen', t.heading() === T1.today, t.heading());
    t.pick('q8', 'paste'); t.next();
    check('paste still sees events', t.heading() === T1.events);
    check('connected -> paste: the events answers are kept', t.d.querySelector('#block-q19 input[value=refused]').checked && t.d.querySelector('#block-q20 input[value=leak]').checked);
    await throughPart1(t, P.paste);
    check('paste with connected events is still a fit', t.heading() === T2.teams, t.heading());
    for (let i = 0; i < 10 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, t.heading() === T2.story ? a : P.paste); t.next(); await t.settle(); }
    const p = t.sent[t.sent.length - 1].body;
    const stale = ['q9', 'idp8', 'q14', 'q16', 'idp7'].filter((q) => q in p.answers);
    checkEq('connected -> paste: no connected-only answers stored', stale, []);
    checkEq('connected -> paste: path', p.path, 'paste');
  }
  {
    // Q18 yes then back to no: event answers dropped
    const a = Object.assign({}, P.noaiYes);
    const t = open({ config: DB }); t.start();
    fillScreen(t, a); t.next(); fillScreen(t, a); t.next();
    check('Q18 yes shows events', t.heading() === T1.events, t.heading());
    fillScreen(t, a); t.back();
    t.pick('q18', 'no'); t.next();
    check('Q18 no skips to people', t.heading() === T1.people, t.heading());
    for (let i = 0; i < 4 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, a); t.next(); await t.settle(); }
    const ans = t.sent[0].body.answers;
    checkEq('Q18 yes -> no: event answers dropped', ['q19', 'q20'].filter((q) => q in ans), []);
  }
  {
    // Q27 bought -> unticked: stale Q28 dropped
    const t = open({ config: DB }); t.start();
    await throughPart1(t, P.paste);
    for (let i = 0; i < 8 && t.heading() !== T2.tracking; i++) { fillScreen(t, P.paste); t.next(); }
    check('on tracking screen', t.heading() === T2.tracking, t.heading());
    t.pick('q27', 'ai_bought');
    check('Q28 appears after a purchase', t.visibleQuestions().includes('q28'));
    t.type('q28', 'Some tool 5k'); t.pick('q27', 'nothing_yet');
    check('Q28 hides when Nothing yet', !t.visibleQuestions().includes('q28'));
    fillScreen(t, Object.assign({}, P.paste, { q27: ['nothing_yet'] })); t.next(); await t.settle();
    check('stale Q28 not stored', !('q28' in t.sent[1].body.answers), t.sent[1].body.answers.q28);
  }

  // ===== 4. Validation =====
  {
    const t = open({ config: DB }); t.start();
    t.next();
    checkEq('empty first screen blocks all three', t.errors(), ['q1', 'q2', 'q3']);
    check('message clear', t.d.getElementById('error-summary').textContent === '3 questions still need an answer.');
    fillScreen(t, P.paste); t.next(); fillScreen(t, P.paste); t.next();
    t.next(); checkEq('Q19/Q20 required', t.errors(), ['q19', 'q20']);
    fillScreen(t, P.paste); t.next(); fillScreen(t, P.paste); t.next();
    check('last Part 1 screen', t.heading() === T1.decisions, t.heading());
    t.next(); checkEq('Q31 required', t.errors(), ['q31']);
    t.pick('q31', 'no');
    checkEq('No thanks hides name and contact', t.visibleQuestions(), ['q31']);
    t.pick('q31', 'later'); t.next();
    checkEq('Maybe later requires name and contact', t.errors(), ['name', 'contact']);
    check('optional tag removed when required', t.d.querySelector('[data-opt="name"]').textContent === '');
    check('Part 1 ends with a send button', t.d.getElementById('next').textContent === 'Send my answers');
    fillScreen(t, P.paste); t.next(); await t.settle();
    fillScreen(t, P.paste); t.next(); fillScreen(t, P.paste); t.next();
    check('paste screen', t.heading() === T2.paste, t.heading());
    t.next();
    check('Q17 optional: can continue empty', t.heading() === T2.signin, t.heading());
  }

  // ===== 5. Storage =====
  {
    const t = open({ config: DB }); t.w.__fetchStatus = [503, 201, 503, 201]; t.start();
    for (let i = 0; i < 4; i++) { fillScreen(t, P.connected); t.next(); await t.settle(); }
    check('on last Part 1 screen', t.heading() === T1.decisions, t.heading());
    fillScreen(t, P.connected); t.next(); await t.settle();
    check('failure: stays on form', t.heading() === T1.decisions);
    check('failure: retry button', t.d.getElementById('next').textContent === 'Try sending again' && !t.d.getElementById('next').disabled);
    check('failure: message', /couldn't be sent/.test(t.d.getElementById('error-summary').textContent));
    check('failure: progress kept', !!t.w.localStorage.getItem('aiSurvey.v16.progress'));
    t.next(); await t.settle();
    check('retry: Part 1 saved, Part 2 opens', t.sent.length === 2 && t.heading() === T2.teams, t.heading());
    check('retry: same id', t.sent[0].body.id === t.sent[1].body.id);
    check('done flag set once Part 1 is saved', !!t.w.localStorage.getItem('aiSurvey.v16.submitted'));
    const req = t.sent[1];
    checkEq('request url', req.url, 'https://abc.supabase.co/rest/v1/responses');
    checkEq('request headers', req.init.headers, { 'Content-Type': 'application/json', apikey: 'eyJanon.key', Prefer: 'return=minimal', Authorization: 'Bearer eyJanon.key' });

    // Leaving in the middle of Part 2: Part 1 is already saved; coming back resumes Part 2.
    fillScreen(t, P.connected); t.next();
    const storage = { 'aiSurvey.v16.progress': t.w.localStorage.getItem('aiSurvey.v16.progress'), 'aiSurvey.v16.submitted': 'x' };
    const t3 = open({ config: DB, storage, url: 'https://example.github.io/survey/?src=cold&ref=x&lang=el' });
    t3.start();
    const st3 = JSON.parse(t3.w.localStorage.getItem('aiSurvey.v16.progress'));
    checkEq('drop-out: a new link mid Part 2 keeps the first source and language', [st3.source, st3.ref || null, t3.d.documentElement.lang], ['friends', null, 'en']);
    const t2 = open({ config: DB, storage });
    check('drop-out: welcome first, Part 1 saved, Continue only (no second Part 1 row)', !!t2.d.querySelector('.welcome') && t2.d.querySelectorAll('.welcome .actions .btn').length === 1 && /already saved\. About \d+ minutes left/.test(t2.d.querySelector('.welcome .lead').textContent) && t2.progress().hidden, t2.d.querySelector('.welcome') && t2.d.querySelector('.welcome').textContent);
    t2.start();
    check('drop-out: resumes inside Part 2', t2.heading() === T2.blockers, t2.heading());
    t2.back();
    check('drop-out: can go back within Part 2', t2.heading() === T2.teams, t2.heading());
    check('drop-out: still no way back into Part 1', !t2.d.querySelector('.actions.nav .btn.ghost'));
    for (let i = 0; i < 10 && t2.heading() !== 'Thank you!'; i++) { fillScreen(t2, P.connected); t2.next(); await t2.settle(); }
    // t2 has its own fetch log; first send fails (503), retry
    if (t2.heading() !== 'Thank you!') { t2.next(); await t2.settle(); }
    const full = t2.sent[t2.sent.length - 1].body;
    checkEq('drop-out: full row tied to the saved Part 1 row', [full.stage, full.session_id], ['full', t.sent[0].body.id]);
    check('progress cleared after the full send', !t2.w.localStorage.getItem('aiSurvey.v16.progress'));
  }
  {
    // Phone back button on the first Part 2 screen stays in Part 2.
    const t = open({ config: DB }); t.start();
    await throughPart1(t, P.connected);
    t.w.dispatchEvent(new t.w.PopStateEvent('popstate', { state: { p: 1, s: 4 } }));
    check('popstate into Part 1 is ignored', t.heading() === T2.teams, t.heading());
  }
  {
    const t = open({ config: Object.assign({}, DB, { supabaseAnonKey: 'sb_publishable_abc' }) }); t.start();
    await throughPart1(t, P.light);
    checkEq('publishable key: apikey only', t.sent[0] && t.sent[0].init.headers, { 'Content-Type': 'application/json', apikey: 'sb_publishable_abc', Prefer: 'return=minimal' });
  }
  {
    const t = open({ config: DB }); t.w.__fetchStatus = [409]; t.start();
    await throughPart1(t, P.light);
    check('409 (already saved) counts as success', t.heading() === 'Thank you!');
  }
  {
    // honeypot
    const t = open({ config: DB }); t.start();
    for (let i = 0; i < 4; i++) { fillScreen(t, P.connected); t.next(); }
    const hp = t.d.querySelector('input.hp');
    check('honeypot present, hidden from AT and tab order', hp && hp.getAttribute('aria-hidden') === 'true' && hp.getAttribute('tabindex') === '-1');
    hp.value = 'http://spam'; hp.dispatchEvent(new t.w.Event('input'));
    fillScreen(t, P.connected); t.next(); await t.settle();
    check('honeypot: nothing sent, no Part 2, thank-you shown', t.sent.length === 0 && t.heading() === 'Thank you!');
  }
  {
    // test mode
    const t = open();
    check('test mode: welcome says so', /Test mode/.test(t.d.querySelector('.welcome').textContent));
    t.start();
    for (let i = 0; i < 14 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, P.connected); t.next(); await t.settle(); }
    const list = t.localResponses();
    checkEq('test mode: both rows stored locally, nothing fetched', [list.map((x) => x.stage), t.sent.length], [['screener', 'full'], 0]);
    check('test mode: thank-you says browser only', /browser only/.test(t.d.querySelector('.done').textContent));
    checkEq('test mode: same shape as DB payload', Object.keys(list[1]).sort(), COLS);
  }
  {
    // resume after reload in Part 1
    const t1 = open({ config: DB, url: 'https://x.github.io/s/?src=friends' }); t1.start();
    fillScreen(t1, P.connected); t1.next();
    t1.pick('q8', 'connected');
    const storage = { 'aiSurvey.v16.progress': t1.w.localStorage.getItem('aiSurvey.v16.progress') };
    const t2 = open({ config: DB, url: 'https://x.github.io/s/', storage });
    check('resume: welcome offers Continue', /Continue/.test(t2.d.querySelector('.welcome .btn.primary').textContent));
    t2.start();
    check('resume: lands on the same screen', t2.heading() === T1.today, t2.heading());
    check('resume: answer restored', t2.d.querySelector('#block-q8 input[value=connected]').checked);
    await throughPart1(t2, P.connected);
    const p = t2.sent[0].body;
    check('resume: same id and source kept', p.id === JSON.parse(storage['aiSurvey.v16.progress']).id && p.source === 'friends', [p.source]);
  }
  {
    // supabase.sql vs payload
    const sql = fs.readFileSync(path.join(__dirname, '..', 'setup', 'supabase.sql'), 'utf8');
    const cols = [...sql.matchAll(/^\s{2}([a-z_]+)\s+(uuid|timestamptz|text|jsonb|integer|boolean)/gm)].map((m) => m[1]);
    checkEq('sql columns = payload columns + created_at', cols.filter((c) => c !== 'created_at').sort(), COLS);
    check('sql: adds the new columns to an existing table', ['session_id', 'stage', 'fit'].every((c) => new RegExp(`add column if not exists ${c} `).test(sql)));
    check('sql: accepts the current version', new RegExp("'" + SURVEY.VERSION + "'").test(sql), SURVEY.VERSION);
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
    // Problem: idp3 manual 2, Q14 allornone+Q22 some 3, Q16 never 3, Q23 4-6 2, acc1 5-20h 2, Q24 some 2, Q27 spreadsheets 2 = 16
    checkEq('connected problem / bar', [c.problem, c.problemBar], [16, 8]);
    // Profile: cto 2, 50-200 3, teams sales+eng 2, two kinds of AI tool 1, Q30 finance != cto 0 = 8
    checkEq('connected profile', c.profile, 8);
    checkEq('connected visibility', [c.visibilityCount, c.lowVisibility], [1, false]);
    checkEq('connected gaps', [c.gapAI, c.gapPeople], [true, true]);
    // A-AI: idp3 manual, q16 never, 2 kinds = 3; A-gen: q23 4-6, q24 some, spreadsheets, acc1 5-20h = 4; B: personal account, allornone+limits, refused, keptaway = 4
    checkEq('connected A/B', [c.aAI, c.aGen, c.b, c.label], [3, 4, 4, 'Both']);
    checkEq('connected decision', [c.decision, c.strongest], ['Interview now', true]);
    const c2 = s('connected', { q21Score: 0, spendNamed: false });
    checkEq('connected, story 0 + spend not named', [c2.behaviour, c2.decision, c2.strongest], [15, 'Interview now', false]);
    // The Part 1 row alone already ranks this person
    const c1 = score(runs.connected.rows[0].answers, {});
    checkEq('connected, Part 1 row only', [c1.behaviour, c1.decision], [13, 'Interview now']);
  }
  {
    const p = s('paste', { q21Score: 0 });
    checkEq('paste behaviour', p.behaviour, 2);
    // Problem: q22 no 2, q23 4-6 2, acc1 1-5h 1, q24 some 2, q27 spreadsheets 2 = 9
    checkEq('paste problem / bar', [p.problem, p.problemBar], [9, 5]);
    checkEq('paste profile', p.profile, 6);
    checkEq('paste gaps', [p.gapAI, p.gapPeople], [false, true]);
    checkEq('paste label/decision', [p.label, p.decision], ['not readable', 'Maybe']);
  }
  {
    const n = s('noaiYes', {});
    checkEq('noaiYes behaviour', n.behaviour, 2);
    checkEq('noaiYes decision (No thanks wins)', n.decision, 'No invite');
    checkEq('noaiYes problem', n.problem, 1);
    checkEq('noaiYes gaps (no AI -> none)', [n.gapAI, n.gapPeople], [false, false]);
    const nn = s('noaiNo', {});
    checkEq('noaiNo', [nn.behaviour, nn.profile, nn.decision], [0, 0, 'No invite']);
    const nn2 = score(Object.assign({}, runs.noaiNo.payload.answers, { q31: 'yes' }), {});
    checkEq('noaiNo with yes: no AI contact -> Not now', nn2.decision, 'Not now');
    // Hypothesis A: no AI yet, but heavy access pain.
    const aPain = { q1: 'biz', q2: '50-200', q3: 'manufacturing', q8: 'neither', q18: 'no', q7: { people: 'gaps', ai: 'notapp' }, q22: 'no', acc1: '20h+', q24: 'mostly', q23: '7+', idp3: 'manual', q27: ['spreadsheets'], q31: 'yes', q21: 'x' };
    const ap = score(aPain, {});
    check('A pain without AI reaches Maybe', ap.problem >= ap.problemBar && ap.decision === 'Maybe', [ap.problem, ap.problemBar, ap.decision]);
    const ap4 = score(aPain, { q21Score: 4 });
    check('A pain plus a strong story reaches Interview now', ap4.problem >= ap4.problemBar + 3 && ap4.decision === 'Interview now', [ap4.problem, ap4.decision]);
    checkEq('unsure: no AI contact, little pain -> Not now', s('unsure', {}).decision, 'Not now');
    checkEq('light: uses AI, no pain -> Not now', s('light', {}).decision, 'Not now');
  }
  {
    const big = Object.assign({}, runs.connected.payload.answers, { q2: '2000+' });
    checkEq('over 2,000 people -> Maybe', score(big, { q21Score: 4, spendNamed: true }).decision, 'Maybe');
    const tiny = score(Object.assign({}, runs.connected.payload.answers, { q2: '1-10' }), { q21Score: 4, spendNamed: true });
    checkEq('1 to 10 people with real pain -> Interview now', [tiny.decision, tiny.why.includes('1-10 people')], ['Interview now', true]);
    const noProof = Object.assign({}, runs.connected.payload.answers, { q20: ['close'], q27: ['spreadsheets'] });
    const np = score(noProof, { q21Score: 1 });
    checkEq('B>=7 without proof -> Maybe', [np.behaviour, np.decision], [9 + 3 + 1, 'Maybe']);
    check('11-49 flagged as own group', score(Object.assign({}, runs.connected.payload.answers, { q2: '11-49' }), { q21Score: 4 }).why.includes('11-49 people'));
    checkEq('Q20 cap 4', score({ q8: 'connected', q20: ['leak', 'changed', 'close'] }, {}).behaviour, 4);
    const vague = Object.assign({}, runs.connected.payload.answers, { q28: 'not sure' });
    check('Q28 "not sure" is not auto-counted as named AI spend', score(vague, { q21Score: 0 }).behaviour === 9 + 4 + 2);
  }

  // ===== 6b. Results page =====
  {
    const html = fs.readFileSync(path.join(__dirname, '..', 'docs', 'admin', 'index.html'), 'utf8');
    const inline = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://x.github.io/s/admin/', runScripts: 'outside-only' });
    const w = dom.window;
    w.eval(fs.readFileSync(path.join(__dirname, '..', 'docs', 'questions.js'), 'utf8'));
    w.eval(fs.readFileSync(path.join(__dirname, '..', 'docs', 'admin', 'score.js'), 'utf8'));
    w.eval(inline);
    const cols = ['id', 'created_at', 'survey_version', 'path', 'source', 'ref', 'name', 'contact', 'wants_call', 'lang', 'session_id', 'stage', 'fit', 'answers', 'duration_seconds', 'user_agent', 'completed_at'];
    const cell = (v) => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const rowsIn = Object.values(runs).flatMap((r) => r.rows);
    const people = Object.keys(runs).length;
    // an older v14 row (no session_id or stage) still loads
    const old = Object.assign({}, runs.connected.payload, { id: '11111111-1111-4111-8111-111111111111', session_id: null, stage: null, fit: null, survey_version: 'v14' });
    const lines = [cols.join(',')].concat(rowsIn.map((p) => cols.map((c) => cell(p[c])).join(',')),
      [cols.map((c) => (c === 'answers' ? '"' + JSON.stringify(old.answers, null, 1).replace(/"/g, '""') + '"' : cell(old[c]))).join(',')]);
    const loadCSV = async (text) => {
      const input = w.document.getElementById('file');
      Object.defineProperty(input, 'files', { configurable: true, value: [{ name: 'responses_rows.csv', text: async () => text }] });
      input.dispatchEvent(new w.Event('change'));
      await new Promise((r) => setTimeout(r, 20));
      return w.document.getElementById('count').textContent;
    };
    checkEq('admin: Part 1 and Part 2 rows merge into one per person', await loadCSV(lines.join('\r\n') + '\r\n'), `${people + 1} people, 3 answered both parts`);
    const stories = [...w.document.querySelectorAll('.story')].map((n) => n.textContent);
    check('admin: opens on the overview, and the old-stories tab stays hidden with no stories', stories.length === 0 && w.document.querySelector('[data-tab=stories]').hidden && w.document.querySelector('[data-tab=results]').getAttribute('aria-selected') === 'true', stories);
    w.document.querySelector('[data-tab=results]').click();
    checkEq('admin: one card per person', w.document.querySelectorAll('.person').length, people + 1);
    const ov = w.document.getElementById('view').textContent;
    check('admin: overview shows both ideas with a verdict and sample size', /Idea A: too many rules/.test(ov) && /Idea B: no fine-grained control/.test(ov) && /(Supported|Mixed|Not yet)/.test(ov) && /\d+ of \d+ (person shows|people show) it/.test(ov), ov.slice(0, 600));
    check('admin: cards sorted call now, maybe, not now, said no', (() => { const o = { 'Call now': 0, Maybe: 1, 'Not now': 2, 'Said no to a call': 3 }; const v = [...w.document.querySelectorAll('.person .pill:first-child')].map((n) => o[n.textContent]); return v.every((x, i) => i === 0 || x >= v[i - 1]); })());
    check('admin: each card has a why line, a plug-in line and a call line', [...w.document.querySelectorAll('.person')].every((c) => /Leans toward|Shows both|Little sign/.test(c.textContent) && /How we'd plug in:/.test(c.textContent) && /Call:/.test(c.textContent)));
    check('admin: plug-in line reads the sign-in answers', /SSO for most tools via Okta and Keycloak; access inside tools set by hand/.test(ov), ov.slice(0, 3000));
    check('admin: a first interview question is suggested', /First question to ask:/.test(ov));
    check('admin: raw answers sit behind a tap, in plain words', w.document.querySelectorAll('.person details dl.answers').length === people + 1 && /What is your role\?/.test(ov));
    check('admin: no stale story label', !/story not scored/.test(ov));
    w.document.querySelector('[data-tab=summary]').click();
    const sum = w.document.getElementById('view').textContent;
    check('admin: all numbers has how far people got, sign-in, systems and language', /How far people got/.test(sum) && /How staff sign in/.test(sum) && /Okta/.test(sum) && /Where systems run/.test(sum) && /Language/.test(sum));
    // Someone who left during Part 2: only the screener row exists, marked as a fit.
    const leftRow = Object.assign({}, runs.connected.rows[0], { id: '22222222-2222-4222-8222-222222222222', session_id: '22222222-2222-4222-8222-222222222222' });
    checkEq('admin: a fit who left during Part 2 is shown', await loadCSV([cols.join(','), cols.map((c) => cell(leftRow[c])).join(',')].join('\n')), '1 people, 0 answered both parts');
    w.document.querySelector('[data-tab=results]').click();
    check('admin: left during Part 2 label', /left during Part 2/.test(w.document.getElementById('view').textContent));
    check('admin: a Part 1 only card explains that sign-in is unknown', /did not reach/.test(w.document.querySelector('.person').textContent));
    check('admin: CSV with a UTF-8 BOM (Excel re-save) still loads', (await loadCSV('﻿' + lines.join('\n'))) === `${people + 1} people, 3 answered both parts`);
  }

  // ===== 7. Experience checks =====
  {
    for (const k of Object.keys(runs)) {
      for (const part of [1, 2]) {
        const sc = runs[k].screens.filter((x, i) => (part === 1 ? i < 5 && PART1_ALL.includes(x.title) : !PART1_ALL.includes(x.title)));
        const pcts = sc.map((x) => { const m = x.progress.step.match(/Step (\d+) of (\d+)/); return (m[1] - 1) / m[2]; });
        check(`${k}: Part ${part} progress increases between screens`, pcts.every((p, i) => i === 0 || p > pcts[i - 1]), sc.map((x) => x.progress.step));
      }
    }
    const t = open({ config: DB }); t.start();
    fillScreen(t, P.noaiYes); t.next();
    const before = t.d.getElementById('progress-fill').style.width;
    t.pick('q8', 'neither');
    const mid = t.d.getElementById('progress-fill').style.width;
    t.pick('q18', 'yes');
    const after = t.d.getElementById('progress-fill').style.width;
    check('progress bar does not shrink on the no-AI path', parseInt(mid) >= parseInt(before) && parseInt(after) >= parseInt(mid), { before, mid, after });
    const welcome = open({ config: DB }).d.querySelector('.welcome').textContent;
    check('welcome promises about 5 minutes', /About 5 minutes/.test(welcome), welcome);
    const first = runs.connected.screens[0].progress.time;
    check('Part 1 time estimate on the first screen is about 5 minutes', /About [45] min/.test(first), first);
    const p2c = runs.connected.screens[5].note.match(/about (\d+) more minutes/)[1];
    const p2p = runs.paste.screens[5].note.match(/about (\d+) more minutes/)[1];
    check('Part 2 framing: about 5 minutes on the connected path', Number(p2c) === 5, p2c);
    check('Part 2 framing: about 4 to 5 minutes on the paste path', p2p >= 4 && p2p <= 5, p2p);
    checkEq('Part 2 bar agrees with the framing line', runs.connected.screens[5].progress.time, `About ${p2c} min left`);
    const t2 = open({ config: DB });
    check('main region is not aria-live (screen readers re-read whole screens)', !t2.d.getElementById('app').hasAttribute('aria-live'));
    check('definitions of "AI tool" and "agent" shown in Part 1', /takes actions on its own/i.test(SURVEY.SCREENS.find((x) => x.id === 'today').intro));
    const words = fs.readFileSync(path.join(__dirname, '..', 'docs', 'questions.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'docs', 'i18n.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'docs', 'app.js'), 'utf8');
    check('no long dashes in anything people see', !/\u2014/.test(words));
  }

  // ===== 8. Greek version =====
  {
    const I18N = require('../docs/i18n.js');
    const EL = I18N.Q.el;
    const GREEK = /[Ͱ-Ͽἀ-῿]/;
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
    for (const id of Object.keys(EL)) if (!SURVEY.Q[id]) gaps.push(id + ' (no such question)');
    for (const sc of SURVEY.SCREENS) {
      const tr = I18N.SCREENS.el[sc.id];
      if (!tr || !tr.title) gaps.push('screen ' + sc.id);
      else if (sc.intro && !tr.intro) gaps.push('screen ' + sc.id + '.intro');
    }
    for (const id of Object.keys(I18N.SCREENS.el)) if (!SURVEY.SCREENS.some((x) => x.id === id)) gaps.push('screen ' + id + ' (no such screen)');
    for (const k of Object.keys(I18N.UI.en)) if (!(k in I18N.UI.el)) gaps.push('ui.' + k);
    checkEq('Greek covers every question, option, screen and button', gaps, []);
    const noGreek = Object.entries(EL).filter(([, tr]) => !GREEK.test(tr.text)).map(([id]) => id);
    checkEq('every Greek question text is in Greek', noGreek, []);

    const t = open({ config: DB, url: 'https://example.github.io/survey/?src=f1&lang=el' });
    check('lang=el: welcome in Greek', GREEK.test(t.d.querySelector('.welcome h1').textContent));
    check('lang=el: page language set', t.d.documentElement.lang === 'el');
    check('lang=el: switch offers English', t.d.querySelector('.welcome .lang-switch').textContent === 'English');
    check('lang=el: welcome says about 6 minutes', /Περίπου 6 λεπτά/.test(t.d.querySelector('.welcome').textContent));
    t.start();
    const titles = [], latinOnly = [];
    let framing = null;
    for (let i = 0; i < 20 && !t.d.querySelector('.done'); i++) {
      titles.push(t.heading());
      const note = t.d.querySelector('.part2-note');
      if (note) framing = note.textContent;
      for (const n of t.d.querySelectorAll('#app h2, #app .qtext, #app .help, #app .intro, #app .btn, #app .part2-note p')) if (n.textContent.trim() && !GREEK.test(n.textContent)) latinOnly.push(n.textContent.trim());
      check('lang=el: progress in Greek on ' + t.heading(), /^Βήμα \d+ από \d+$/.test(t.progress().step) && /λεπτ/.test(t.progress().time), t.progress());
      fillScreen(t, P.connected); t.next(); await t.settle();
    }
    checkEq('lang=el: same screens as English, in Greek', titles, runs.connected.screens.map((x) => I18N.SCREENS.el[SURVEY.SCREENS.find((sc) => sc.title === x.title).id].title));
    check('lang=el: framing line in Greek with minutes', framing && /αποθηκεύτηκαν/.test(framing) && /περίπου \d+ λεπτά/.test(framing), framing);
    checkEq('lang=el: no English-only headings, questions or buttons', latinOnly, []);
    check('lang=el: thank-you in Greek', t.d.querySelector('.done h1').textContent === 'Σας ευχαριστώ!');
    const pe = t.sent[t.sent.length - 1].body;
    checkEq('lang=el: both rows sent', t.sent.map((x) => [x.body.stage, x.body.lang]), [['screener', 'el'], ['full', 'el']]);
    checkEq('lang=el: same answer codes as the English run', JSON.stringify(Object.keys(pe.answers).sort().map((k) => [k, pe.answers[k]])), JSON.stringify(Object.keys(runs.connected.payload.answers).sort().map((k) => [k, runs.connected.payload.answers[k]])));
    checkEq('lang=el: same score as English', SCORING.score(pe.answers, {}).decision, SCORING.score(runs.connected.payload.answers, {}).decision);
    checkEq('lang=el: source tag kept', pe.source, 'f1');
  }
  {
    const g = open({ config: DB, languages: ['el-GR', 'en'] });
    check('Greek phone opens in Greek', g.d.documentElement.lang === 'el' && /Ξεκινήστε/.test(g.d.querySelector('.welcome .btn.primary').textContent));
    const e = open({ config: DB, languages: ['en-US'] });
    check('English phone opens in English', e.d.documentElement.lang === 'en');
    const l = open({ config: DB, languages: ['el-GR'], url: 'https://example.github.io/survey/?lang=en' });
    check('?lang=en link wins over a Greek phone', l.d.documentElement.lang === 'en');
  }
  {
    const t = open({ config: DB }); t.start();
    fillScreen(t, P.connected); t.next();
    t.pick('q8', 'connected');
    t.click('#lang-top');
    check('switch: heading now Greek', t.heading() === 'Το AI και τα δεδομένα της εταιρείας σας', t.heading());
    check('switch: ticked answer still ticked', t.d.querySelector('#block-q8 input[value="connected"]').checked);
    check('switch: top button now offers English', t.d.getElementById('lang-top').textContent === 'English');
    t.back();
    check('switch: earlier answers kept', t.d.querySelector('#block-q1 input[value="cto"]').checked);
    t.click('#lang-top');
    check('switch back: English again', t.heading() === T1.about);
    t.click('#lang-top');
    const saved = JSON.parse(t.w.localStorage.getItem('aiSurvey.v16.progress'));
    checkEq('switch: language remembered on this device', saved.lang, 'el');
  }

  // ===== 9. Sign-in branch (Part 2) =====
  {
    const t = open({ config: DB }); t.start();
    const a = Object.assign({}, P.connected);
    await throughPart1(t, a);
    for (let i = 0; i < 10 && t.heading() !== T2.signin; i++) { fillScreen(t, a); t.next(); }
    checkEq('sign-in: everyone sees how staff sign in, which systems, and who runs them', t.visibleQuestions(), ['q23', 'idp1', 'idp2', 'idp4']);
    t.pick('idp1', 'one');
    checkEq('sign-in: SSO shows how access is set', t.visibleQuestions(), ['q23', 'idp1', 'idp2', 'idp3', 'idp4']);
    t.pick('idp2', 'other');
    checkEq('sign-in: "Another one" asks which', t.visibleQuestions(), ['q23', 'idp1', 'idp2', 'idp2o', 'idp3', 'idp4']);
    check('sign-in: "Which other one?" is optional', t.d.querySelector('[data-opt="idp2o"]').textContent === ' (optional)');
    t.pick('idp2', 'unsure');
    checkEq('sign-in: Not sure clears the others', [...t.d.querySelectorAll('#block-idp2 input:checked')].map((i) => i.value), ['unsure']);
    t.pick('idp3', 'auto'); t.pick('idp1', 'separate');
    checkEq('sign-in: separate passwords hide how access is set', t.visibleQuestions(), ['q23', 'idp1', 'idp2', 'idp4']);
    t.pick('idp2', 'entra'); t.pick('idp2', 'none');
    checkEq('sign-in: None of these clears the others', [...t.d.querySelectorAll('#block-idp2 input:checked')].map((i) => i.value), ['none']);
    t.pick('q23', '2-3'); t.pick('idp4', 'outside'); t.next();
    checkEq('systems: AI accounts asked on the connected path', t.visibleQuestions(), ['idp5', 'idp6', 'idp7']);
    for (let i = 0; i < 4 && t.heading() !== 'Thank you!'; i++) { fillScreen(t, a); t.next(); await t.settle(); }
    const ans = t.sent[1].body.answers;
    checkEq('sign-in: hidden follow-ups not stored', ['idp2o', 'idp3'].filter((q) => q in ans), []);
    checkEq('sign-in: stored values', [ans.idp1, ans.idp2, ans.idp4], ['separate', ['none'], 'outside']);
  }

  // ---------- report ----------
  console.log(`${pass} checks passed, ${fails.length} failed, ${known.length} known issues.`);
  for (const f of fails) console.log('FAIL  ' + f);
  for (const k of known) console.log('KNOWN ' + k);
  process.exit(fails.length || (STRICT && known.length) ? 1 : 0);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
