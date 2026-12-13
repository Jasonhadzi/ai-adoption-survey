// Survey content: every question, its options, and the screens that group them.
// Option values are short codes; the results page scores them (admin/score.js).
(function (root) {
  const NOT_SURE = { v: 'unsure', label: 'Not sure' };

  const Q = {
    q1: {
      text: 'What is your role?',
      type: 'single',
      options: [
        { v: 'ceo', label: 'Founder, CEO or owner' },
        { v: 'cto', label: 'CTO or head of engineering' },
        { v: 'it', label: 'Head of IT or security' },
        { v: 'biz', label: 'Head of a business team (sales, accounting, operations, inventory, HR, support)' },
        { v: 'other', label: 'Other' },
      ],
    },
    q2: {
      text: 'How many people work at your company?',
      type: 'single',
      layout: 'row',
      options: [
        { v: '1-10', label: '1 to 10' },
        { v: '11-49', label: '11 to 49' },
        { v: '50-200', label: '50 to 200' },
        { v: '201-500', label: '201 to 500' },
        { v: '501-2000', label: '501 to 2,000' },
        { v: '2000+', label: 'More than 2,000' },
      ],
    },
    q3: {
      text: 'Which best describes your company?',
      type: 'select',
      options: [
        { v: 'software', label: 'Software or SaaS' },
        { v: 'fintech', label: 'Fintech, banking or insurance' },
        { v: 'hrtech', label: 'HR, recruiting or people tech' },
        { v: 'health', label: 'Healthcare or healthtech' },
        { v: 'aidata', label: 'AI data, labelling or evaluation' },
        { v: 'manufacturing', label: 'Manufacturing or industrial products' },
        { v: 'food', label: 'Food production or agriculture' },
        { v: 'logistics', label: 'Packaging, logistics or distribution' },
        { v: 'hospitality', label: 'Hotels, hospitality or restaurants' },
        { v: 'accounting', label: 'Accounting firm' },
        { v: 'consulting', label: 'Consultancy or agency' },
        { v: 'legal', label: 'Legal' },
        { v: 'realestate', label: 'Real estate or construction' },
        { v: 'retail', label: 'Retail or e-commerce' },
        { v: 'other', label: 'Other' },
      ],
    },
    q4: {
      text: 'For each team, which is true today?',
      help: '"Uses AI" means AI tools working with company information. "Held back" means the team asked for AI and wasn\'t allowed. A team can be both.',
      type: 'grid-multi',
      rows: [
        { v: 'sales', label: 'Sales and customer service' },
        { v: 'finance', label: 'Accounting and finance' },
        { v: 'ops', label: 'Inventory, purchasing or operations' },
        { v: 'hr', label: 'HR and hiring' },
        { v: 'eng', label: 'Engineering or IT' },
      ],
      cols: [
        { v: 'uses', label: 'Uses AI' },
        { v: 'held', label: 'Held back' },
        { v: 'neither', label: 'Neither, or no such team', exclusive: true },
        { v: 'dk', label: "Don't know", exclusive: true },
      ],
    },
    q5: {
      text: "In the last 12 months, what slowed or stopped your company's use of AI?",
      help: 'Tick all that apply.',
      type: 'multi',
      options: [
        { v: 'cost', label: 'Cost' },
        { v: 'quality', label: "The tools weren't good enough" },
        { v: 'nouse', label: 'No clear use for it' },
        { v: 'adoption', label: "Staff didn't take it up, or lacked the skills" },
        { v: 'leadership', label: "Leadership wasn't convinced" },
        { v: 'notime', label: 'No one had time to set it up' },
        { v: 'vendor', label: 'Worry that the AI company would keep or reuse our data' },
        { v: 'worry_staff', label: "Worry staff could use AI to see data they shouldn't" },
        { v: 'worry_ai', label: "Worry the AI itself could see or change data it shouldn't" },
        { v: 'legal', label: 'Legal or compliance rules' },
        { v: 'nothing', label: 'Nothing slowed us down', exclusive: true },
        { v: 'untried', label: "We haven't tried to use AI with company data", exclusive: true },
        { v: 'unsure', label: 'Not sure', exclusive: true },
      ],
    },
    q6: {
      text: 'Which of these mattered most?',
      type: 'single',
      // Options are the real blockers ticked in Q5 (filled in by the app).
      optionsFrom: 'q5',
    },
    q7: {
      text: 'If you had to list today who or what can see your customer data (names, contracts, prices), how complete would each list be?',
      type: 'grid-single',
      rows: [
        { v: 'people', label: 'People' },
        { v: 'ai', label: 'AI tools' },
      ],
      cols: [
        { v: 'complete', label: 'Complete' },
        { v: 'mostly', label: 'Mostly complete, a few gaps' },
        { v: 'gaps', label: 'Big gaps' },
        { v: 'cant', label: "We couldn't make one" },
        { v: 'na', label: "Not sure or doesn't apply" },
      ],
    },
    q8: {
      text: "How does AI touch your company's data today?",
      type: 'single',
      options: [
        { v: 'connected', label: 'AI tools are connected to some of our systems or data', sub: 'Even if staff also paste. For example Copilot or Gemini reading your files or email, AI built into your CRM or accounting software, or an assistant with its own login.' },
        { v: 'paste', label: 'Nothing is connected, but staff copy or paste company information into AI tools' },
        { v: 'neither', label: 'Neither' },
        NOT_SURE,
      ],
    },
    q9: {
      text: 'Which systems can your AI tools read from or act on?',
      help: 'Tick all that apply.',
      type: 'multi',
      options: [
        { v: 'email', label: 'Email and calendar' },
        { v: 'docs', label: 'Shared drives and documents' },
        { v: 'chat', label: 'Slack or Teams' },
        { v: 'crm', label: 'CRM or customer lists' },
        { v: 'erp', label: 'ERP, inventory or ordering' },
        { v: 'hr', label: 'HR or payroll' },
        { v: 'finance', label: 'Finance or accounting' },
        { v: 'support', label: 'Support or ticketing' },
        { v: 'productdb', label: 'Your own product database' },
        { v: 'code', label: 'Code repositories' },
        { v: 'unsure', label: 'Not sure', exclusive: true },
      ],
    },
    q10: {
      text: 'How many different AI tools or agents are connected?',
      help: 'Count each product or agent once, however many people use it.',
      type: 'single',
      layout: 'row',
      options: [
        { v: '1-2', label: '1 or 2' },
        { v: '3-5', label: '3 to 5' },
        { v: '6-10', label: '6 to 10' },
        { v: '10+', label: 'More than 10' },
        NOT_SURE,
      ],
    },
    q11: {
      text: 'Do any of them take actions on their own, like sending emails, updating records or placing orders?',
      type: 'single',
      layout: 'row',
      options: [
        { v: 'yes', label: 'Yes' },
        { v: 'no', label: 'No, they only read or draft' },
        NOT_SURE,
      ],
    },
    q12: {
      text: 'How many separate things had to be set up or changed so it could get in?',
      help: 'For example a new login, a new access level, or opening up a folder.',
      type: 'single',
      options: [
        { v: 'none', label: 'None; it used the access of the person who connected it' },
        { v: '1-2', label: '1 or 2' },
        { v: '3-5', label: '3 to 5' },
        { v: '6+', label: '6 or more' },
        NOT_SURE,
      ],
    },
    q13: {
      text: 'How was it decided what it could see and do?',
      help: 'Tick all that apply.',
      type: 'multi',
      options: [
        { v: 'inherited', label: 'It got the same access as the person who connected it' },
        { v: 'perapp', label: "Set in each app's own settings, one app at a time" },
        { v: 'review', label: 'A security or IT review before it went live' },
        { v: 'custom', label: 'Custom code or rules we wrote' },
        { v: 'central', label: 'One central tool or policy that covers all AI tools' },
        { v: 'unsure', label: 'Not sure', exclusive: true },
      ],
    },
    q14: {
      text: 'Could you limit it to only part of a system?',
      help: "For example, only some clients' records, or no salary columns.",
      type: 'single',
      options: [
        { v: 'yes_did', label: 'Yes, and we did' },
        { v: 'yes_didnt', label: "Yes, but we didn't" },
        { v: 'allornone', label: 'No, it was all of a system or none of it' },
        { v: 'unsure_someone', label: 'Not sure, someone here would know' },
        { v: 'unsure_doubt', label: 'Not sure, I doubt anyone here knows' },
      ],
    },
    q15: {
      text: 'Since it was first connected, has any of your AI tools been given more access than it started with?',
      type: 'single',
      layout: 'row',
      options: [
        { v: 'yes', label: 'Yes' },
        { v: 'no', label: 'No' },
        NOT_SURE,
      ],
    },
    q16: {
      text: 'When did anyone last check what your AI tools can access?',
      type: 'single',
      options: [
        { v: '0-3m', label: 'In the last 3 months' },
        { v: '3-12m', label: '3 to 12 months ago' },
        { v: '1y+', label: 'More than a year ago' },
        { v: 'never', label: 'Never, and some were connected more than 3 months ago' },
        { v: 'notyet', label: 'Not yet, all our AI tools were connected in the last 3 months' },
        NOT_SURE,
      ],
    },
    q17: {
      text: 'What kinds of company information do staff paste into AI tools?',
      help: 'Tick all that apply.',
      type: 'multi',
      optional: true,
      options: [
        { v: 'contacts', label: 'Customer names and contact details' },
        { v: 'prices', label: 'Prices, quotes and orders' },
        { v: 'financials', label: 'Financial figures' },
        { v: 'hr', label: 'Staff or HR details' },
        { v: 'contracts', label: 'Contracts' },
        { v: 'product', label: 'Product or technical details' },
        { v: 'unsure', label: 'Not sure', exclusive: true },
      ],
    },
    q18: {
      text: 'In the last 12 months, has your company tried to add, or seriously considered, an AI tool that would use company data?',
      type: 'single',
      layout: 'row',
      options: [
        { v: 'yes', label: 'Yes' },
        { v: 'no', label: 'No' },
        NOT_SURE,
      ],
    },
    q19: {
      text: 'In the last 12 months, did any of these happen?',
      help: 'Tick all that apply. If one event fits several lines, tick only the one that fits best.',
      type: 'multi',
      options: [
        { v: 'delayed', label: 'An AI rollout was delayed over what the AI could see or do' },
        { v: 'stopped', label: 'An AI project was stopped over what the AI could see or do' },
        { v: 'refused', label: 'A team asked to use an AI tool and was refused because of what it would be able to see' },
        { v: 'keptaway', label: 'We kept an AI tool away from a system because of what it would be able to see' },
        { v: 'lessdata', label: 'We gave an AI tool fewer people or less data than we wanted' },
        { v: 'review', label: "A customer's security review asked how we control AI access" },
        { v: 'deal', label: 'A customer deal was slowed or lost over how we control AI access' },
        { v: 'none', label: 'None of these', exclusive: true },
      ],
    },
    q20: {
      text: 'In the last 12 months, has an AI tool done any of these, as far as you know?',
      help: 'No details needed.',
      type: 'multi',
      options: [
        { v: 'leak', label: "Seen or shared data it shouldn't have" },
        { v: 'changed', label: "Changed or deleted data it shouldn't have" },
        { v: 'close', label: 'Came close to either' },
        { v: 'none', label: 'None that I know of', exclusive: true },
        { v: 'rns', label: "I'd rather not say", exclusive: true },
      ],
    },
    q21: {
      text: 'Think of the last time someone asked to use an AI tool with company data. What did it need access to, who decided, and what happened?',
      help: 'Two or three sentences is plenty. Write "hasn\'t come up" if so.',
      type: 'longtext',
    },
    q22: {
      text: 'Today, can you let a person see only part of a system?',
      help: 'For example, a salesperson sees only their own clients, or nobody outside finance sees salaries.',
      type: 'single',
      options: [
        { v: 'most', label: 'Yes, in most of our systems' },
        { v: 'some', label: 'Only in some systems' },
        { v: 'no', label: "No, it's all of a system or none of it" },
        { v: 'unsure_someone', label: 'Not sure, someone here would know' },
        { v: 'unsure_doubt', label: 'Not sure, I doubt anyone here knows' },
      ],
    },
    q23: {
      text: 'Think of the last person who joined or changed role in the last 2 years. In how many separate systems did their access need setting up?',
      type: 'single',
      layout: 'row',
      options: [
        { v: '1', label: '1' },
        { v: '2-3', label: '2 to 3' },
        { v: '4-6', label: '4 to 6' },
        { v: '7+', label: '7 or more' },
        { v: 'nobody', label: 'Nobody joined or changed role' },
        NOT_SURE,
      ],
    },
    q24: {
      text: 'And the last person who changed role or left in the last 2 years: what happened to their access?',
      type: 'single',
      options: [
        { v: 'week', label: 'Removed or updated within a week' },
        { v: 'slow', label: 'Removed or updated fully, but it took more than a week' },
        { v: 'some', label: 'Updated, but some old access stayed' },
        { v: 'mostly', label: 'Old access mostly stayed' },
        { v: 'nobody', label: 'Nobody changed role or left' },
        NOT_SURE,
      ],
    },
    idp8: {
      text: 'Which kinds of AI tools are connected?',
      help: 'Tick all that apply.',
      type: 'multi',
      options: [
        { v: 'builtin', label: 'AI built into software you already use (for example Copilot in Microsoft 365, Gemini in Google Workspace, AI in your CRM)' },
        { v: 'chatbot', label: 'A company chatbot account connected to your files or email (for example ChatGPT, Claude or Gemini)' },
        { v: 'built', label: 'Agents or automations your team or a contractor built (for example with the OpenAI or Anthropic API, n8n, Zapier or Make)' },
        { v: 'unsure', label: 'Not sure', exclusive: true },
      ],
    },
    idp1: {
      text: 'How do staff sign in to most of their work tools?',
      type: 'single',
      options: [
        { v: 'one', label: 'One company login that opens most tools (single sign-on)', sub: 'Most tools open with "Sign in with Microsoft" or "Sign in with Google", or through Okta or similar. Just having company email there is not enough.' },
        { v: 'some', label: 'A company login for some tools, separate passwords for the rest' },
        { v: 'separate', label: 'A separate username and password for each tool' },
        NOT_SURE,
      ],
    },
    idp2: {
      text: 'Which of these does your company use for staff accounts?',
      help: 'Tick all that apply.',
      type: 'multi',
      options: [
        { v: 'okta', label: 'Okta' },
        { v: 'entra', label: 'Microsoft Entra ID (Azure AD) or Microsoft 365 accounts' },
        { v: 'google', label: 'Google Workspace accounts' },
        { v: 'ad', label: 'Active Directory on your own servers' },
        { v: 'jumpcloud', label: 'JumpCloud' },
        { v: 'onelogin', label: 'OneLogin' },
        { v: 'ping', label: 'Ping Identity' },
        { v: 'other', label: 'Another one' },
        { v: 'none', label: 'None of these', exclusive: true },
        { v: 'unsure', label: 'Not sure', exclusive: true },
      ],
    },
    idp2o: {
      text: 'Which other one?',
      type: 'text',
      optional: true,
    },
    idp3: {
      text: "Once someone has an account in that system, how is their access inside each tool set?",
      type: 'single',
      options: [
        { v: 'auto', label: 'Their group or role in the login system sets it automatically', sub: 'Their accounts in each tool are created, changed and removed for them. This is sometimes called provisioning or SCIM.' },
        { v: 'manual', label: 'The login system only lets them in; someone sets access inside each tool by hand' },
        { v: 'mix', label: 'It depends on the tool' },
        { v: 'unsure_someone', label: 'Not sure, someone here would know' },
        { v: 'unsure_doubt', label: 'Not sure, I doubt anyone here knows' },
      ],
    },
    idp4: {
      text: 'Who looks after logins and access day to day?',
      type: 'single',
      options: [
        { v: 'team', label: 'An in-house IT or security team' },
        { v: 'one', label: 'One person, alongside their main job' },
        { v: 'outside', label: 'An outside IT provider' },
        { v: 'owner', label: 'The founder or owner' },
        { v: 'nobody', label: 'Nobody in particular' },
        NOT_SURE,
      ],
    },
    idp5: {
      text: "Where does most of your company's important data live?",
      help: 'Tick all that apply.',
      type: 'multi',
      options: [
        { v: 'crm', label: 'A CRM', sub: 'For example Salesforce, HubSpot or Pipedrive.' },
        { v: 'erp', label: 'An ERP or inventory system', sub: 'For example SAP, Microsoft Dynamics, NetSuite or Odoo.' },
        { v: 'accounting', label: 'Accounting software', sub: 'For example QuickBooks, Xero or Sage.' },
        { v: 'files', label: 'Shared files (Google Drive, SharePoint, OneDrive and similar)' },
        { v: 'email', label: 'Email and chat' },
        { v: 'db', label: 'Our own databases or a data warehouse' },
        { v: 'sheets', label: 'Spreadsheets' },
        { v: 'industry', label: 'Software made for our industry', sub: 'For example a hotel booking system or a production system.' },
        { v: 'unsure', label: 'Not sure', exclusive: true },
      ],
    },
    idp6: {
      text: 'Where do your main systems run?',
      type: 'single',
      options: [
        { v: 'cloud', label: 'Mostly in the cloud', sub: 'Online software, or your own systems on AWS, Azure or Google Cloud.' },
        { v: 'mixed', label: 'A mix of cloud and our own servers' },
        { v: 'onprem', label: 'Mostly on our own servers' },
        NOT_SURE,
      ],
    },
    idp7: {
      text: 'When your AI tools connect to company systems, which accounts do they use?',
      help: 'Tick all that apply.',
      type: 'multi',
      options: [
        { v: 'personal', label: 'The account of the person who connected them' },
        { v: 'shared', label: 'A shared or admin account' },
        { v: 'own', label: 'Their own account, set up just for them' },
        { v: 'keys', label: 'An API key or token', sub: 'A code that lets one system connect to another.' },
        { v: 'unsure', label: 'Not sure', exclusive: true },
      ],
    },
    q25: {
      text: 'In the last 2 years, the last time someone (an auditor, customer, investor or your board) asked who can see which data, how long did it take to answer?',
      type: 'single',
      options: [
        { v: 'sameday', label: 'The same day' },
        { v: 'days', label: 'A few days' },
        { v: 'week', label: 'More than a week' },
        { v: 'couldnt', label: "We couldn't fully answer" },
        { v: 'nobody', label: 'Nobody has asked' },
        NOT_SURE,
      ],
    },
    q26: {
      text: 'Is there a list of every AI tool your company uses and what data each one can reach?',
      type: 'single',
      options: [
        { v: 'current', label: "Yes, and it's up to date" },
        { v: 'outdated', label: "Yes, but it's out of date" },
        { v: 'no', label: 'No' },
        { v: 'unsure_someone', label: 'Not sure, someone here would know' },
        { v: 'unsure_doubt', label: 'Not sure, I doubt anyone here knows' },
      ],
    },
    q27: {
      text: 'In the last 12 months, what have you done to control what people or AI tools can access?',
      help: 'Tick all that apply.',
      type: 'multi',
      options: [
        { v: 'nothing_np', label: "Nothing, it's not a problem for us", exclusive: true },
        { v: 'nothing_yet', label: "Nothing yet, it's on our list", exclusive: true },
        { v: 'ai_bought', label: 'Bought or built a tool specifically to limit what AI tools can access', sub: 'Not settings in tools you already had.' },
        { v: 'ai_looked', label: 'Looked at tools for limiting AI access, or asked a vendor for finer AI settings' },
        { v: 'people_tool', label: 'Bought a separate tool to control what people can access', sub: 'For example single sign-on or an access-review tool.' },
        { v: 'settings', label: 'Changed settings in tools we already had, or wrote a policy', sub: 'For example Microsoft 365, Google Workspace or Okta.' },
        { v: 'spreadsheets', label: 'Tracked access in spreadsheets or did manual access reviews' },
        { v: 'putoff', label: 'Planned an access review or clean-up, but put it off or dropped it' },
      ],
    },
    q28: {
      text: 'What did you buy or build, and roughly what does it cost per year?',
      type: 'text',
      optional: true,
    },
    q29: {
      text: 'Who decides today what a new AI tool can access?',
      type: 'select',
      options: [
        { v: 'ceo', label: 'Founder, CEO or owner' },
        { v: 'cto', label: 'CTO or head of engineering' },
        { v: 'it', label: 'Head of IT or security' },
        { v: 'biz', label: 'Head of a business team' },
        { v: 'finance', label: 'Finance' },
        { v: 'legal', label: 'Legal or compliance' },
        { v: 'outside', label: 'An outside IT provider' },
        { v: 'nobody', label: 'Nobody in particular' },
        NOT_SURE,
      ],
    },
    q30: {
      text: "Who approved your company's last security, IT or compliance software purchase?",
      type: 'select',
      options: [
        { v: 'ceo', label: 'Founder, CEO or owner' },
        { v: 'cto', label: 'CTO or head of engineering' },
        { v: 'it', label: 'Head of IT or security' },
        { v: 'biz', label: 'Head of a business team' },
        { v: 'finance', label: 'Finance' },
        { v: 'legal', label: 'Legal or compliance' },
        { v: 'outside', label: 'An outside IT provider' },
        { v: 'none', label: "We haven't bought one" },
        NOT_SURE,
      ],
    },
    q31: {
      text: 'Would you be up for a 20-minute call about how you handle this today?',
      type: 'single',
      layout: 'row',
      options: [
        { v: 'yes', label: 'Yes' },
        { v: 'later', label: 'Maybe later' },
        { v: 'no', label: 'No thanks' },
      ],
    },
    name: {
      text: 'Your name',
      type: 'text',
      autocomplete: 'name',
    },
    contact: {
      text: 'Best way to reach you',
      help: 'Email or phone.',
      type: 'text',
      autocomplete: 'email',
    },
  };

  // Q5 options that are real blockers (feed Q6).
  const REAL_BLOCKERS = ['cost', 'quality', 'nouse', 'adoption', 'leadership', 'notime', 'vendor', 'worry_staff', 'worry_ai', 'legal'];

  const path = (a) => (a.q8 === 'connected' ? 'connected' : a.q8 === 'paste' ? 'paste' : a.q8 ? 'noai' : null);
  const realBlockers = (a) => (a.q5 || []).filter((v) => REAL_BLOCKERS.includes(v));
  const usesAI = (a) => path(a) === 'connected' || path(a) === 'paste';
  const seesPart5 = (a) => usesAI(a) || (path(a) === 'noai' && a.q18 === 'yes');
  const wantsCall = (a) => a.q31 === 'yes' || a.q31 === 'later';
  const usesSSO = (a) => a.idp1 === 'one' || a.idp1 === 'some';

  // Per-question visibility inside a screen.
  const SHOW = {
    q6: (a) => realBlockers(a).length >= 2,
    q13: (a) => a.q12 !== 'none',
    q26: (a) => usesAI(a),
    q28: (a) => (a.q27 || []).some((v) => v === 'ai_bought' || v === 'people_tool'),
    idp2o: (a) => (a.idp2 || []).includes('other'),
    idp3: (a) => usesSSO(a),
    idp7: (a) => path(a) === 'connected',
  };

  // Answers filled in automatically for questions that were skipped by design.
  function derive(a) {
    const out = {};
    const rb = realBlockers(a);
    if (rb.length === 1) out.q6 = rb[0];
    if (a.q12 === 'none') out.q13 = ['inherited'];
    return out;
  }

  const SCREENS = [
    { id: 'about', title: 'About you and your company', questions: ['q1', 'q2', 'q3'] },
    { id: 'teams', title: 'AI at your company', intro: '"AI tool" means any AI product your company uses, such as ChatGPT, Copilot or AI inside your CRM, accounting or booking software. An "agent" is an AI tool that takes actions on its own, like sending emails, updating records or placing orders.', questions: ['q4'] },
    { id: 'blockers', title: 'What slowed AI down, if anything', questions: ['q5', 'q6'] },
    { id: 'today', title: 'Where things stand', questions: ['q7', 'q8'] },
    { id: 'connected', title: 'Your connected AI tools', questions: ['q9', 'q10', 'idp8', 'q11'], show: (a) => path(a) === 'connected' },
    { id: 'recent', title: 'The most recent AI tool you connected', intro: 'Think of the last AI tool you connected to a system or data.', questions: ['q12', 'q13', 'q14'], show: (a) => path(a) === 'connected' },
    { id: 'overtime', title: 'Your AI tools over time', questions: ['q15', 'q16'], show: (a) => path(a) === 'connected' },
    { id: 'paste', title: 'Copying and pasting into AI', questions: ['q17'], show: (a) => path(a) === 'paste' },
    { id: 'noai', title: 'AI and company data', questions: ['q18'], show: (a) => path(a) === 'noai' },
    { id: 'events', title: 'The last 12 months', questions: ['q19', 'q20'], show: seesPart5 },
    { id: 'story', title: 'One recent example', questions: ['q21'], show: seesPart5 },
    { id: 'people', title: 'Access for people', questions: ['q22', 'q23', 'q24'] },
    { id: 'signin', title: 'Logins and access systems', questions: ['idp1', 'idp2', 'idp2o', 'idp3', 'idp4'] },
    { id: 'systems', title: 'Your systems', questions: ['idp5', 'idp6', 'idp7'] },
    { id: 'tracking', title: 'Keeping track of access', questions: ['q25', 'q26', 'q27', 'q28'] },
    { id: 'decisions', title: 'Last few', questions: ['q29', 'q30', 'q31', 'name', 'contact'] },
  ];

  const isRequired = (id, a) => {
    if (id === 'name' || id === 'contact') return wantsCall(a);
    return !Q[id].optional;
  };

  const api = { Q, SCREENS, SHOW, REAL_BLOCKERS, path, realBlockers, usesAI, seesPart5, wantsCall, derive, isRequired, usesSSO, VERSION: 'v13' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SURVEY = api;
})(typeof window !== 'undefined' ? window : globalThis);
