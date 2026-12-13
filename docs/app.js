/* Survey app: renders grouped screens, applies branching, saves progress
   in the browser, and sends responses to the database.
   Part 1 is a short screener that everyone sends. If the answers show a good fit,
   Part 2 opens straight away (no extra button) and is sent as a second, fuller row. */
(function () {
  const S = window.SURVEY;
  const I = window.SURVEY_I18N;
  const CFG = window.SURVEY_CONFIG || {};
  const STORE_KEY = 'aiSurvey.' + S.VERSION + '.progress';
  const DONE_KEY = 'aiSurvey.' + S.VERSION + '.submitted';
  const LOCAL_RESPONSES = 'aiSurvey.localResponses';
  const app = document.getElementById('app');
  const top = document.getElementById('top');

  const params = new URLSearchParams(location.search);
  const source = (params.get('src') || params.get('source') || '').slice(0, 40);
  const ref = (params.get('ref') || '').slice(0, 80);
  const demoMode = !(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const linkLang = I.LANGS.includes(params.get('lang')) ? params.get('lang') : null;

  let state = load() || fresh();
  // Someone coming back to saved answers sees the welcome first, with
  // Continue and Start over, in case it's a shared computer.
  let showWelcome = state.screen >= 0;
  let lang = pickLang();

  // A ?lang= link wins, then the language picked earlier, then the browser's language.
  // In Part 2 the saved language wins, so both parts of one person match.
  function pickLang() {
    if (state.part === 2 && I.LANGS.includes(state.lang)) return state.lang;
    if (linkLang) return linkLang;
    if (I.LANGS.includes(state.lang)) return state.lang;
    const prefs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']);
    return prefs.some((l) => /^el\b/i.test(l)) ? 'el' : 'en';
  }
  const T = () => I.UI[lang];

  // The question as it reads in the current language (codes stay the same).
  function LQ(id) {
    const q = S.Q[id];
    const tr = lang !== 'en' && I.Q[lang] && I.Q[lang][id];
    if (!tr) return q;
    const optFor = (o, src) => {
      const t = src && src[o.v];
      if (t === undefined) return o;
      return Object.assign({}, o, typeof t === 'string' ? { label: t, sub: undefined } : t);
    };
    const out = Object.assign({}, q, { text: tr.text || q.text, help: q.help ? (tr.help || q.help) : undefined });
    if (q.options) out.options = q.options.map((o) => optFor(o, tr.options));
    if (q.rows) out.rows = q.rows.map((o) => optFor(o, tr.rows));
    if (q.cols) out.cols = q.cols.map((o) => optFor(o, tr.cols));
    return out;
  }
  function LS(sc) {
    const tr = lang !== 'en' && I.SCREENS[lang] && I.SCREENS[lang][sc.id];
    return tr ? { title: tr.title || sc.title, intro: sc.intro ? (tr.intro || sc.intro) : undefined } : sc;
  }
  function applyLang() {
    document.documentElement.lang = lang;
    document.title = T().docTitle;
    const bar = top.querySelector('.progress');
    if (bar) bar.setAttribute('aria-label', T().progress);
    const sw = document.getElementById('lang-top');
    if (sw) { sw.textContent = T().switchTo; sw.setAttribute("aria-label", T().switchLabel); sw.setAttribute("lang", lang === "el" ? "en" : "el"); }
  }
  function switchLang() {
    lang = lang === 'el' ? 'en' : 'el';
    state.lang = lang;
    save();
    applyLang();
    render();
    const sw = app.querySelector('.lang-switch') || document.getElementById('lang-top');
    if (sw && !sw.hidden) sw.focus({ preventScroll: true });
  }
  function langButton(cls, id) {
    return el('button', { class: 'lang-switch ' + (cls || ''), id, type: 'button', lang: lang === 'el' ? 'en' : 'el', 'aria-label': T().switchLabel, onclick: switchLang, text: T().switchTo });
  }

  function fresh() {
    return {
      id: newId(),
      answers: {},
      screen: -1, // -1 = welcome
      part: 1,
      p2id: null, // id of the Part 2 row; state.id is the Part 1 row and the session
      startedAt: null,
      screenTimes: {},
      source,
      ref,
      lang: linkLang || undefined,
    };
  }
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s && s.answers) {
        // A new link with its own source wins over an old saved one,
        // but not once Part 1 is sent: both rows keep the first source.
        if (s.part !== 2) {
          if (source) s.source = source;
          if (ref) s.ref = ref;
        }
        if (s.part !== 2) s.part = 1;
        return s;
      }
    } catch (e) { /* ignore */ }
    return null;
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  // ---------- branching ----------
  const a = () => state.answers;
  const shown = (sc) => !sc.show || sc.show(a());
  const visibleScreens = () => S.SCREENS.filter((sc) => sc.part === state.part && shown(sc));
  const qVisible = (id) => !S.SHOW[id] || S.SHOW[id](a());
  const visibleQs = (sc) => sc.questions.filter(qVisible);

  function isAnswered(id) {
    const q = S.Q[id];
    const v = a()[id];
    if (q.type === 'multi') return Array.isArray(v) && v.length > 0;
    if (q.type === 'grid-multi') return q.rows.every((r) => v && Array.isArray(v[r.v]) && v[r.v].length > 0);
    if (q.type === 'grid-single') return q.rows.every((r) => v && v[r.v]);
    if (q.type === 'text' || q.type === 'longtext') return typeof v === 'string' && v.trim().length > 0;
    return v !== undefined && v !== null && v !== '';
  }

  // Drop answers to questions or screens that the current path no longer shows.
  function prunedAnswers() {
    const out = {};
    for (const sc of S.SCREENS.filter(shown)) {
      for (const id of visibleQs(sc)) {
        const v = a()[id];
        const val = typeof v === 'string' ? v.trim() : v;
        if (val === undefined || val === null || val === '' || (Array.isArray(val) && !val.length)) continue;
        out[id] = val;
      }
    }
    return Object.assign(out, S.derive(out));
  }

  // ---------- rendering helpers ----------
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k.nodeType ? k : document.createTextNode(k));
    return n;
  }

  // Until Q8 says how AI is used, size the progress bar for the longest path,
  // so it only ever jumps forward. Each part has its own bar.
  function progressScreens() {
    const assumed = Object.assign({}, a());
    if (!assumed.q8) assumed.q8 = 'connected';
    if (S.path(assumed) === 'noai' && !assumed.q18) assumed.q18 = 'yes';
    return S.SCREENS.filter((sc) => sc.part === state.part && (!sc.show || sc.show(assumed)));
  }
  // Follow-ups on screens not reached yet are counted too, since most people see them.
  // Greek text is longer, so it takes a little longer to read.
  // Until Q8 is answered, the estimate assumes the longest path, like the bar.
  function secondsLeft(screens, fromIdx) {
    const assumed = Object.assign({}, a());
    if (!assumed.q8) assumed.q8 = 'connected';
    // Part 2 is mostly quick taps, and a real run took about 5 minutes, so it is paced faster.
    const pace = state.part === 2 ? 0.7 : 1;
    return pace * (lang === 'el' ? 1.4 : 1.15) * screens.slice(fromIdx).reduce((n, sc, i) => n + sc.questions
      .filter((q) => !S.SHOW[q] || S.SHOW[q](assumed) || (i > 0 && S.LIKELY_FOLLOWUPS.includes(q)))
      .reduce((m, q) => m + S.secondsFor(q), 0), 0);
  }
  const minutes = (secs) => Math.max(1, Math.round(secs / 60));

  function setProgress(idx) {
    const screens = progressScreens();
    top.hidden = idx < 0 || idx >= screens.length;
    if (top.hidden) return;
    const pct = Math.round((idx / screens.length) * 100);
    document.getElementById('progress-fill').style.width = Math.max(pct, 3) + '%';
    top.querySelector('.progress').setAttribute('aria-valuenow', String(pct));
    document.getElementById('progress-step').textContent = T().step(idx + 1, screens.length);
    document.getElementById('progress-time').textContent = T().minsLeft(minutes(secondsLeft(screens, idx)));
  }

  // ---------- screens ----------
  function render() {
    const screens = visibleScreens();
    if (state.screen >= screens.length) state.screen = screens.length - 1;
    setProgress(showWelcome ? -1 : state.screen);
    app.replaceChildren();
    if (state.screen < 0 || showWelcome) return renderWelcome();
    renderScreen(screens[state.screen]);
  }

  function renderWelcome() {
    const already = localStorage.getItem(DONE_KEY);
    const resumed = Object.keys(a()).length > 0;
    if (state.part === 2) {
      // Part 1 is already sent: no Start over, which would make a second Part 1 row.
      app.append(el('section', { class: 'card welcome' },
        el('div', { class: 'lang-row' }, langButton()),
        el('h1', { text: T().title }),
        el('p', { class: 'lead', text: T().resumeP2(minutes(secondsLeft(visibleScreens(), Math.max(state.screen, 0)))) }),
        el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: start, text: T().resume })),
        demoMode ? el('p', { class: 'demo', text: T().demoStart }) : null,
      ));
      return;
    }
    app.append(
      el('section', { class: 'card welcome' },
        el('div', { class: 'lang-row' }, langButton()),
        el('h1', { text: T().title }),
        el('p', { class: 'lead', text: T().lead }),
        el('p', { text: T().honest }),
        el('ul', { class: 'facts' },
          el('li', { text: T().fact1 }),
        ),
        already && !resumed ? el('p', { class: 'note', text: T().already }) : null,
        el('div', { class: 'actions' },
          el('button', { class: 'btn primary', type: 'button', onclick: start, text: resumed ? T().resume : T().start }),
          resumed ? el('button', { class: 'btn link', type: 'button', onclick: restart, text: T().restart }) : null,
        ),
        demoMode ? el('p', { class: 'demo', text: T().demoStart }) : null,
      ),
    );
  }

  function start() {
    showWelcome = false;
    state.lang = lang;
    if (!state.startedAt) state.startedAt = new Date().toISOString();
    state.screen = Math.max(state.screen, 0);
    save();
    pushHistory();
    go();
  }
  function restart() {
    showWelcome = false;
    state = fresh();
    state.lang = lang;
    state.startedAt = new Date().toISOString();
    state.screen = 0;
    save();
    go();
  }
  function pushHistory() {
    try { history.pushState({ p: state.part, s: state.screen }, ''); } catch (e) { /* ignore */ }
  }
  function go() {
    render();
    window.scrollTo(0, 0);
    const h = app.querySelector('h2');
    if (h) h.focus({ preventScroll: true });
  }

  function renderScreen(sc) {
    state.screenTimes[sc.id] = state.screenTimes[sc.id] || Date.now();
    const form = el('form', { class: 'card screen', novalidate: true, onsubmit: (e) => { e.preventDefault(); next(); } });
    const ls = LS(sc);
    // First screen of Part 2: say the answers are saved and why there are a few more questions.
    const opening = state.part === 2 && state.screen === 0;
    if (opening) {
      const mins = minutes(secondsLeft(visibleScreens(), 0));
      form.append(el('div', { class: 'part2-note', role: 'status' },
        el('p', { class: 'saved', text: T().part2Saved }),
        el('p', { text: T().part2Fit(mins) })));
    }
    form.append(el('h2', { tabindex: '-1', text: ls.title }));
    if (ls.intro) form.append(el('p', { class: 'intro', text: ls.intro }));
    // Honeypot: hidden from people, bots tend to fill it.
    if (sc.id === 'decisions') form.append(el('input', { class: 'hp', type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true', oninput: (e) => { state.hp = e.target.value; } }));
    for (const id of sc.questions) form.append(questionBlock(id));
    const screens = visibleScreens();
    const last = state.screen === screens.length - 1;
    form.append(
      el('div', { class: 'error-summary', id: 'error-summary', role: 'alert', hidden: true }),
      el('div', { class: 'actions nav' },
        // Part 1 is already sent, so Part 2 has no way back into it.
        opening ? el('span') : el('button', { class: 'btn ghost', type: 'button', onclick: back, text: T().back }),
        el('button', { class: 'btn primary', type: 'submit', id: 'next', text: last ? T().send : T().next }),
      ),
    );
    app.append(form);
    refreshConditionals(form);
  }

  function questionBlock(id) {
    const q = LQ(id);
    const block = el('fieldset', { class: 'q q-' + q.type, 'data-q': id, id: 'block-' + id });
    const legendId = 'lg-' + id;
    block.setAttribute('aria-describedby', (q.help ? 'help-' + id + ' ' : '') + 'err-' + id);
    block.append(el('legend', { id: legendId }, el('span', { class: 'qtext', text: q.text }), el('span', { class: 'opt-tag', 'data-opt': id })));
    if (q.help) block.append(el('p', { class: 'help', id: 'help-' + id, text: q.help }));
    block.append(el('div', { class: 'qbody' }));
    fillBody(id, block.querySelector('.qbody'));
    block.append(el('p', { class: 'qerror', id: 'err-' + id, text: T().answerThis, hidden: true }));
    return block;
  }

  function optionList(id) {
    const q = LQ(id);
    if (q.optionsFrom === 'q5') {
      const src = LQ('q5').options;
      return S.realBlockers(a()).map((v) => src.find((o) => o.v === v));
    }
    return q.options;
  }

  function fillBody(id, body) {
    const q = LQ(id);
    const v = a()[id];
    body.replaceChildren();
    const name = 'f-' + id;
    if (q.type === 'single' || q.type === 'multi') {
      const list = el('div', { class: 'opts' + (q.layout === 'row' ? ' row' : '') });
      for (const o of optionList(id)) {
        const checked = q.type === 'single' ? v === o.v : Array.isArray(v) && v.includes(o.v);
        const input = el('input', { type: q.type === 'single' ? 'radio' : 'checkbox', name, value: o.v, checked });
        input.addEventListener('change', () => onChoice(id, o, input.checked));
        list.append(el('label', { class: 'opt' + (o.exclusive ? ' excl' : '') }, input, el('span', { class: 'mark' }), el('span', { class: 'olabel' }, o.label, o.sub ? el('small', { text: o.sub }) : null)));
      }
      body.append(list);
    } else if (q.type === 'select') {
      const sel = el('select', { name, 'aria-labelledby': 'lg-' + id },
        el('option', { value: '', text: T().chooseOne, disabled: true, selected: !v }),
        ...q.options.map((o) => el('option', { value: o.v, text: o.label, selected: v === o.v })));
      sel.addEventListener('change', () => { a()[id] = sel.value; changed(id); });
      body.append(sel);
    } else if (q.type === 'grid-multi' || q.type === 'grid-single') {
      const multi = q.type === 'grid-multi';
      for (const r of q.rows) {
        const rv = (v && v[r.v]) || (multi ? [] : null);
        const row = el('div', { class: 'grow', role: 'group', 'aria-label': r.label },
          el('div', { class: 'grow-label', text: r.label }));
        const chips = el('div', { class: 'chips' });
        for (const c of q.cols) {
          const checked = multi ? rv.includes(c.v) : rv === c.v;
          const input = el('input', { type: multi ? 'checkbox' : 'radio', name: name + '-' + r.v, value: c.v, checked });
          input.addEventListener('change', () => onGrid(id, r.v, c, input.checked));
          chips.append(el('label', { class: 'chip' + (c.exclusive ? ' excl' : '') }, input, el('span', { text: c.label })));
        }
        row.append(chips);
        body.append(row);
      }
    } else if (q.type === 'text') {
      const input = el('input', { type: 'text', name, value: v || '', maxlength: 300, autocomplete: q.autocomplete || 'off', 'aria-labelledby': 'lg-' + id });
      input.addEventListener('input', () => { a()[id] = input.value; changed(id, true); });
      body.append(input);
    } else if (q.type === 'longtext') {
      const ta = el('textarea', { name, rows: 4, maxlength: 2000, 'aria-labelledby': 'lg-' + id });
      ta.value = v || '';
      ta.addEventListener('input', () => { a()[id] = ta.value; changed(id, true); });
      body.append(ta);
    }
  }

  function onChoice(id, o, checked) {
    const q = S.Q[id];
    if (q.type === 'single') {
      a()[id] = o.v;
    } else {
      let cur = Array.isArray(a()[id]) ? a()[id].slice() : [];
      if (checked) {
        if (o.exclusive) cur = [o.v];
        else cur = cur.filter((x) => !(q.options.find((p) => p.v === x) || {}).exclusive).concat(o.v);
      } else cur = cur.filter((x) => x !== o.v);
      a()[id] = cur;
      // keep the boxes on screen in step with the exclusive rule
      const block = document.getElementById('block-' + id);
      block.querySelectorAll('input').forEach((i) => { i.checked = cur.includes(i.value); });
    }
    changed(id);
    if (q.type === 'single') nudgeToNext(id);
  }

  function onGrid(id, row, c, checked) {
    const q = S.Q[id];
    const cur = Object.assign({}, a()[id] || {});
    if (q.type === 'grid-single') cur[row] = c.v;
    else {
      let rv = Array.isArray(cur[row]) ? cur[row].slice() : [];
      if (checked) {
        if (c.exclusive) rv = [c.v];
        else rv = rv.filter((x) => !(q.cols.find((p) => p.v === x) || {}).exclusive).concat(c.v);
      } else rv = rv.filter((x) => x !== c.v);
      cur[row] = rv;
      document.querySelectorAll(`#block-${id} input[name="f-${id}-${row}"]`).forEach((i) => { i.checked = rv.includes(i.value); });
    }
    a()[id] = cur;
    changed(id);
  }

  function changed(id, quiet) {
    const block = document.getElementById('block-' + id);
    if (block && isAnswered(id)) {
      block.classList.remove('invalid');
      block.querySelector('.qerror').hidden = true;
      block.querySelectorAll('[aria-invalid]').forEach((f) => f.removeAttribute('aria-invalid'));
    }
    if (!quiet) refreshConditionals(app);
    else setProgress(state.screen);
    save();
  }

  // Show or hide follow-up questions on the current screen, and keep Q6's options in step with Q5.
  function refreshConditionals(root) {
    for (const block of root.querySelectorAll('[data-q]')) {
      const id = block.dataset.q;
      const show = qVisible(id);
      block.hidden = !show;
      if (id === 'q6') {
        const opts = S.realBlockers(a());
        if (a().q6 && !opts.includes(a().q6)) delete a().q6;
        const onScreen = [...block.querySelectorAll('input')].map((i) => i.value).join('|');
        // Rebuild only when the choices change, so focus stays put while answering.
        if (onScreen !== opts.join('|')) fillBody('q6', block.querySelector('.qbody'));
      }
      const tag = block.querySelector('.opt-tag');
      tag.textContent = S.isRequired(id, a()) ? '' : T().optional;
    }
    const screens = visibleScreens();
    const btn = document.getElementById('next');
    if (btn && !btn.disabled) btn.textContent = state.screen === screens.length - 1 ? T().send : T().next;
    setProgress(showWelcome ? -1 : state.screen);
  }

  function nudgeToNext(id) {
    const blocks = [...app.querySelectorAll('[data-q]')].filter((b) => !b.hidden);
    const i = blocks.findIndex((b) => b.dataset.q === id);
    const nextBlock = blocks[i + 1];
    if (!nextBlock || isAnswered(nextBlock.dataset.q) || typeof nextBlock.getBoundingClientRect !== 'function') return;
    const r = nextBlock.getBoundingClientRect();
    if (r.top > window.innerHeight * 0.8 && nextBlock.scrollIntoView) {
      setTimeout(() => nextBlock.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    }
  }

  function validate() {
    const sc = visibleScreens()[state.screen];
    const missing = [];
    for (const id of visibleQs(sc)) {
      const block = document.getElementById('block-' + id);
      const bad = S.isRequired(id, a()) && !isAnswered(id);
      block.classList.toggle('invalid', bad);
      block.querySelectorAll('input,select,textarea').forEach((f) => { if (bad) f.setAttribute('aria-invalid', 'true'); else f.removeAttribute('aria-invalid'); });
      const err = block.querySelector('.qerror');
      err.hidden = !bad;
      if (bad) {
        const q = S.Q[id];
        err.textContent = q.type.startsWith('grid') ? T().answerRows : T().answerThis;
        missing.push(block);
      }
    }
    const sum = document.getElementById('error-summary');
    if (missing.length) {
      sum.hidden = false;
      sum.textContent = T().missing(missing.length);
      if (missing[0].scrollIntoView) missing[0].scrollIntoView({ behavior: 'smooth', block: 'start' });
      const f = missing[0].querySelector('input,select,textarea');
      if (f) f.focus({ preventScroll: true });
      return false;
    }
    sum.hidden = true;
    return true;
  }

  function next() {
    if (!validate()) return;
    const screens = visibleScreens();
    if (state.screen >= screens.length - 1) return submit();
    state.screen += 1;
    save();
    pushHistory();
    go();
  }
  function back() {
    // Step the browser's history back too, so the phone's back button stays in step.
    try {
      if (history.state && history.state.s === state.screen && (history.state.p || 1) === state.part) { ignoreNextPop += 1; history.back(); }
    } catch (e) { /* ignore */ }
    state.screen -= 1;
    save();
    go();
  }

  // ---------- submit ----------
  function buildPayload(stage) {
    const answers = prunedAnswers();
    const now = new Date();
    return {
      id: stage === 'full' ? state.p2id : state.id,
      session_id: state.id,
      stage,
      fit: S.fit(answers),
      survey_version: S.VERSION,
      path: S.path(answers),
      source: state.source || null,
      ref: state.ref || null,
      name: answers.name || null,
      contact: answers.contact || null,
      wants_call: answers.q31 || null,
      lang,
      answers,
      duration_seconds: state.startedAt ? Math.round((now - new Date(state.startedAt)) / 1000) : null,
      user_agent: navigator.userAgent.slice(0, 300),
      completed_at: now.toISOString(),
    };
  }

  async function submit() {
    const btn = document.getElementById('next');
    btn.disabled = true;
    btn.textContent = T().sending;
    const stage = state.part === 2 ? 'full' : 'screener';
    const payload = buildPayload(stage);
    if (state.hp) { finish(payload); return; } // quietly drop bot submissions
    try {
      if (demoMode) {
        const list = JSON.parse(localStorage.getItem(LOCAL_RESPONSES) || '[]');
        if (!list.some((r) => r.id === payload.id)) list.push(payload);
        localStorage.setItem(LOCAL_RESPONSES, JSON.stringify(list));
      } else {
        const res = await fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/' + (CFG.table || 'responses'), {
          method: 'POST',
          headers: Object.assign({
            'Content-Type': 'application/json',
            apikey: CFG.supabaseAnonKey,
            Prefer: 'return=minimal',
          // Older "anon" keys are JWTs (start with eyJ) and also go in Authorization.
          // Newer "sb_publishable_" keys must not, so they go in apikey only.
          }, /^eyJ/.test(CFG.supabaseAnonKey) ? { Authorization: 'Bearer ' + CFG.supabaseAnonKey } : {}),
          body: JSON.stringify(payload),
        });
        // 409 means this exact response was already saved (a double tap), which is fine.
        if (!res.ok && res.status !== 409) throw new Error('Server said ' + res.status);
      }
      sent(payload);
      if (stage === 'screener' && payload.fit) startPart2();
      else finish(payload);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = T().retry;
      const sum = document.getElementById('error-summary');
      sum.hidden = false;
      sum.textContent = T().sendFailed;
    }
  }

  function sent(payload) {
    try { localStorage.setItem(DONE_KEY, payload.completed_at); } catch (e) { /* ignore */ }
    window.__lastSubmission = payload;
    (window.__submissions = window.__submissions || []).push(payload);
  }

  // Straight into Part 2: no question about whether to go on.
  function startPart2() {
    state.part = 2;
    state.screen = 0;
    state.p2id = state.p2id || newId();
    save();
    pushHistory();
    go();
  }

  function finish(payload) {
    try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
    state = fresh();
    state.lang = lang;
    top.hidden = true;
    const call = payload.answers.q31;
    app.replaceChildren(
      el('section', { class: 'card done' },
        el('div', { class: 'tick', 'aria-hidden': 'true' }),
        el('h1', { tabindex: '-1', text: T().thanks }),
        el('p', { class: 'lead', text: T().sent }),
        el('p', { text: call === 'yes' ? T().thanksYes : call === 'later' ? T().thanksLater : T().thanksNo }),
        demoMode ? el('p', { class: 'demo', text: T().demoDone }) : null,
      ),
    );
    window.scrollTo(0, 0);
    const h = app.querySelector('h1');
    if (h) h.focus({ preventScroll: true });
  }

  // The phone's back button steps back through screens instead of leaving the page.
  let ignoreNextPop = 0;
  window.addEventListener('popstate', (e) => {
    if (ignoreNextPop > 0) { ignoreNextPop -= 1; return; }
    if (!app.querySelector('form.screen') && !app.querySelector('.welcome')) return;
    const target = e.state && typeof e.state.s === 'number' ? e.state.s : -1;
    const targetPart = (e.state && e.state.p) || 1;
    if (state.part === 2 && targetPart !== 2) { pushHistory(); return; } // Part 1 is already sent
    if (target < state.screen) { state.screen = Math.max(target, -1); save(); go(); }
  });
  const topSwitch = langButton('top-switch', 'lang-top');
  const meta = top.querySelector('.progress-meta');
  if (meta) meta.append(topSwitch);
  applyLang();
  render();
})();
