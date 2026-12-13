// Loads the survey in jsdom and lets a script "take" it like a person would.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..', 'docs');

function open({ config, url = 'https://example.github.io/survey/?src=friends', storage, languages } = {}) {
  const raw = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scripts = [...raw.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1].split('?')[0]);
  const html = raw.replace(/<script src="[^"]+"><\/script>/g, '');
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  const sent = [];
  w.fetch = async (u, init) => {
    sent.push({ url: u, init, body: JSON.parse(init.body) });
    const status = (w.__fetchStatus || [])[sent.length - 1] || 201;
    return { ok: status < 300, status };
  };
  w.scrollTo = () => {};
  if (languages) {
    Object.defineProperty(w.navigator, 'languages', { get: () => languages });
    Object.defineProperty(w.navigator, 'language', { get: () => languages[0] });
  }
  // Load the page's own scripts, in the page's own order.
  for (const src of scripts) {
    // Tests never use the real database: no config means test mode.
    if (src === 'config.js') w.eval(`window.SURVEY_CONFIG = ${JSON.stringify(config || { supabaseUrl: '', supabaseAnonKey: '', table: 'responses' })};`);
    else w.eval(fs.readFileSync(path.join(ROOT, src), 'utf8'));
  }
  const d = w.document;

  const api = {
    w, d, sent,
    heading: () => (d.querySelector('#app h2, #app h1') || {}).textContent,
    visibleQuestions: () => [...d.querySelectorAll('[data-q]')].filter((b) => !b.hidden).map((b) => b.dataset.q),
    progress: () => ({ step: d.getElementById('progress-step').textContent, time: d.getElementById('progress-time').textContent, hidden: d.getElementById('top').hidden }),
    click: (sel) => { const n = d.querySelector(sel); if (!n) throw new Error('No element ' + sel); n.click(); },
    start: () => api.click('.welcome .btn.primary'),
    // Pick option(s) by value for single/multi questions.
    pick: (q, ...vals) => {
      for (const v of vals) {
        const input = d.querySelector(`#block-${q} input[value="${v}"]`);
        if (!input) throw new Error(`No option ${v} on ${q}`);
        input.click();
      }
    },
    grid: (q, row, ...vals) => {
      for (const v of vals) {
        const input = d.querySelector(`#block-${q} input[name="f-${q}-${row}"][value="${v}"]`);
        if (!input) throw new Error(`No grid cell ${q}.${row}.${v}`);
        input.click();
      }
    },
    select: (q, v) => { const s = d.querySelector(`#block-${q} select`); s.value = v; s.dispatchEvent(new w.Event('change')); },
    type: (q, text) => { const t = d.querySelector(`#block-${q} input[type=text], #block-${q} textarea`); t.value = text; t.dispatchEvent(new w.Event('input')); },
    next: () => api.click('#next'),
    back: () => api.click('.actions.nav .btn.ghost'),
    errors: () => [...d.querySelectorAll('fieldset.invalid')].map((b) => b.dataset.q),
    settle: () => new Promise((r) => setTimeout(r, 20)),
    localResponses: () => JSON.parse(w.localStorage.getItem('aiSurvey.localResponses') || '[]'),
  };
  return api;
}

module.exports = { open };
