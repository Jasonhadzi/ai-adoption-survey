// Scoring key, as written in the questionnaire doc. Works in the browser and in Node.
(function (root) {
  const has = (arr, ...vals) => Array.isArray(arr) && vals.some((v) => arr.includes(v));
  const DOUBT = 'unsure_doubt';

  function pathOf(a) {
    return a.q8 === 'connected' ? 'connected' : a.q8 === 'paste' ? 'paste' : 'noai';
  }

  // q21Score: 0, 1 or 4 from the hand rubric; null if not scored yet.
  // spendNamed: true/false from reading Q28; null means "guess from Q28 length".
  function score(a, opts) {
    opts = opts || {};
    const path = pathOf(a);
    const q21 = typeof opts.q21Score === 'number' ? opts.q21Score : null;
    // Only counts once you've read Q28 and ticked it on the results page.
    const spendNamed = !!opts.spendNamed;

    // ---- Behaviour (max 21)
    let q19 = 0;
    for (const v of a.q19 || []) {
      if (['stopped', 'refused', 'keptaway', 'deal'].includes(v)) q19 += 3;
      else if (['delayed', 'lessdata', 'review'].includes(v)) q19 += 2;
    }
    q19 = Math.min(q19, 9);
    let q20 = 0;
    if (has(a.q20, 'leak', 'changed')) q20 = 4;
    else if (has(a.q20, 'close')) q20 = 3;
    let q27b = 0;
    if (has(a.q27, 'ai_bought') && spendNamed) q27b = 4;
    else if (has(a.q27, 'ai_bought', 'ai_looked')) q27b = 2;
    const behaviour = q19 + q20 + q27b + (q21 || 0);

    // ---- Problem
    let problem = 0;
    problem += { manual: 2, mix: 1 }[a.idp3] || 0;
    const q22Limits = a.q22 === 'most' || a.q22 === 'some';
    if (a.q22 === 'no') problem += 2;
    if (a.q14 === 'allornone') problem += q22Limits ? 3 : 1;
    problem += { never: 3, '1y+': 2, '3-12m': 1 }[a.q16] || 0;
    problem += { '7+': 3, '4-6': 2, '2-3': 1 }[a.q23] || 0;
    // Hours grow with headcount, so big companies get at most 1 point (as in fit()).
    problem += Math.min({ '20h+': 3, '5-20h': 2, '1-5h': 1 }[a.acc1] || 0, ['501-2000', '2000+'].includes(a.q2) ? 1 : 3);
    problem += { mostly: 3, some: 2, slow: 2 }[a.q24] || 0;
    if (has(a.q27, 'spreadsheets')) problem += 2;
    if (has(a.q27, 'putoff')) problem += 1;
    if (has(a.q27, 'people_tool', 'settings')) problem += 1;
    const problemBar = path === 'connected' ? 8 : 5;

    // ---- Profile (max 10)
    let profile = 0;
    if (['ceo', 'cto', 'it'].includes(a.q1)) profile += 2;
    profile += { '50-200': 3, '201-500': 3, '11-49': 2, '501-2000': 2 }[a.q2] || 0;
    const teams = Object.values(a.q4 || {}).filter((r) => has(r, 'uses', 'held')).length;
    profile += Math.min(teams, 2);
    const aiKinds = (a.idp8 || []).filter((v) => v !== 'unsure').length;
    if (aiKinds >= 2) profile += 1;
    const decidesMatch = a.q1 && a.q1 !== 'other' && a.q30 === a.q1;
    if (decidesMatch) profile += 2;

    // ---- Visibility flag
    let vis = 0;
    if (a.q14 === DOUBT) vis++;
    if (a.q22 === DOUBT) vis++;
    if (a.idp3 === DOUBT) vis++;
    if (a.q16 === 'never') vis++;
    vis += ['people', 'ai'].filter((r) => a.q7 && (a.q7[r] === 'na' || a.q7[r] === 'cant')).length;
    const lowVisibility = vis >= 2;

    // ---- Confidence gap (AI users only)
    const confident = (row) => a.q7 && (a.q7[row] === 'complete' || a.q7[row] === 'mostly');
    let gapAI = false, gapPeople = false;
    if (path !== 'noai') {
      gapAI = confident('ai') && (a.q14 === DOUBT || a.q16 === 'never' || has(a.q20, 'leak', 'changed'));
      gapPeople = confident('people') && (a.q22 === DOUBT || a.q24 === 'some' || a.q24 === 'mostly');
    }

    // ---- A or B (connected only)
    let label = 'not readable', aAI = null, aGen = null, b = null;
    if (path === 'connected') {
      // A: too many rules in too many places. B: no way to limit AI to part of a system.
      aAI = (a.idp3 === 'manual' || a.idp3 === 'mix' ? 1 : 0) + (a.q16 === '1y+' || a.q16 === 'never' ? 1 : 0) + (aiKinds >= 2 ? 1 : 0);
      aGen = (a.q23 === '4-6' || a.q23 === '7+' ? 1 : 0) + (a.q24 === 'some' || a.q24 === 'mostly' ? 1 : 0)
        + (has(a.q27, 'spreadsheets') ? 1 : 0) + (has(a.q27, 'putoff') ? 1 : 0)
        + (a.acc1 === '5-20h' || a.acc1 === '20h+' ? 1 : 0);
      b = (has(a.idp7, 'personal', 'shared') ? 1 : 0) + (a.q14 === 'allornone' && q22Limits ? 1 : 0)
        + (has(a.q19, 'refused') ? 1 : 0) + (has(a.q19, 'stopped', 'keptaway', 'lessdata') ? 1 : 0);
      if (aAI >= 2 && b >= 2) label = 'Both';
      else if (aAI >= 2 && b <= 1) label = 'A-led';
      else if (b >= 2 && aAI <= 1) label = 'B-led';
      else label = 'Neither';
    }

    // ---- Decision
    const incident = has(a.q20, 'leak', 'changed');
    const proof = q21 === 4 || incident || (has(a.q27, 'ai_bought') && spendNamed);
    const meetsRule3 = behaviour >= 7 && proof;
    // Companies of 1 to 10 people can be interviewed when they show real pain.
    const sizeOut = a.q2 === '2000+';
    const aiContact = path !== 'noai' || a.q18 === 'yes'
      || has(a.q19, 'delayed', 'stopped', 'refused', 'keptaway', 'lessdata', 'review', 'deal')
      || Object.values(a.q4 || {}).some((r) => has(r, 'held'))
      || has(a.q5, 'worry_staff', 'worry_ai', 'legal');
    const sawStory = !!a.q21 || path !== 'noai' || a.q18 === 'yes';
    let decision, why = [];
    if (a.q31 === 'no') { decision = 'No invite'; why.push('said no thanks'); }
    // Hypothesis A route: lots of access pain plus a strong story, even without AI events.
    // The story question (Q21) was removed in v16. Older rows that answered it still need a
    // strong story. People with no AI contact never saw it and go on the points alone.
    // Anyone else now needs rule 3's proof (an incident or named AI spend).
    else if ((meetsRule3 || (problem >= problemBar + 3 && (q21 === 4 || !sawStory))) && !sizeOut) {
      decision = 'Interview now';
      if (!meetsRule3) why.push('strong access pain and story');
      if (a.q2 === '11-49' || a.q2 === '1-10') why.push(a.q2 + ' people');
    } else {
      const moved = (meetsRule3 && sizeOut) || (behaviour >= 7 && !proof);
      if (meetsRule3 && sizeOut) why.push('over 2,000 people');
      if (behaviour >= 7 && !proof) why.push('no proof point yet');
      const maybe = moved || behaviour >= 3 || problem >= problemBar || lowVisibility;
      // No AI yet but real access pain still earns a Maybe (hypothesis A).
      decision = maybe && (aiContact || problem >= problemBar) ? 'Maybe' : 'Not now';
    }
    const serious = has(a.q19, 'stopped', 'refused', 'keptaway', 'deal') || incident;
    const strongCount = (serious ? 1 : 0) + (q21 === 4 ? 1 : 0) + (has(a.q27, 'ai_bought') && spendNamed ? 1 : 0);
    const strongest = decision === 'Interview now' && strongCount >= 2;
    if (q21 === null && a.q21) why.push('story not scored yet');
    if (has(a.q27, 'ai_bought') && opts.spendNamed == null) why.push('Q28 not judged yet');

    return {
      path, behaviour, problem, problemBar, profile, lowVisibility, visibilityCount: vis,
      gapAI, gapPeople, aAI, aGen, b, label, proof, decision, strongest, why,
      wantsCall: a.q31 || null,
    };
  }

  const api = { score, pathOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SCORING = api;
})(typeof window !== 'undefined' ? window : globalThis);
