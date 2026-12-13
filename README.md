# AI adoption survey

A small static survey site in English and Greek: grouped screens, branching, a progress bar, saved progress, and a private results page that scores the answers. No build step and no framework. It takes about 15 minutes for companies already using AI and about 10 for the rest.

- `docs/`: the survey people fill in. This is the only folder GitHub Pages serves.
  - `index.html`, `styles.css`, `app.js`: the page and its logic
  - `questions.js`: every question, option and screen in English, plus the branching rules
  - `i18n.js`: the Greek version of every question and all button and message text
  - `config.js`: where the database address and public key go
- `admin/`: the results page. Open `admin/index.html` from your own computer; it is not on the public site.
- `setup/supabase.sql`: creates the table and the insert-only rule
- `test/`: a headless walkthrough of every path (`npm install && npm test`)

## Set up the free database (about 5 minutes)

1. Create a free project at supabase.com.
2. Open **SQL Editor**, paste `setup/supabase.sql`, and press **Run**. This makes a `responses` table that the public key can only add to. It can't read, change or delete anything.
3. Open **Project Settings > API Keys**. Copy the **Project URL** and the public key (either the `anon` key or the newer `sb_publishable_...` key, both work) into `docs/config.js`. Never use the secret or `service_role` key here.
4. Commit and push.

**Already ran the SQL for an earlier version?** Run `setup/supabase.sql` again. It is safe to run more than once, and it adds the `lang` column and accepts the current version (v14). Without it, new responses are refused.

Until `docs/config.js` is filled in, the site runs in test mode: responses are kept only in the browser that filled them in, and a yellow note says so.

## Put it online with GitHub Pages

1. Make the repository public (GitHub Pages on a free account needs a public repository), or use a paid plan. Nothing private is in the repo: the public key can only add rows.
2. **Settings > Pages**: Source "Deploy from a branch", branch `main`, folder `/docs`.
3. The site appears at `https://<your-username>.github.io/ai-adoption-survey/`.
4. Fill it in once yourself, then check that a row appears in Supabase **Table editor > responses**. Delete that row afterwards.

## Links for different audiences

Add `?src=` to the link so you can tell groups apart in the results. People can see the link, so use neutral codes and keep the key to yourself:

- `.../ai-adoption-survey/?src=f1` (friends)
- `.../ai-adoption-survey/?src=c1` (cold outreach)
- `.../ai-adoption-survey/?src=c1&ref=a7` (`ref` is a free label, such as a code for who it was sent to)

## Greek or English

The survey opens in Greek on phones and computers set to Greek, and in English otherwise. Anyone can switch with the button at the top. To choose for them, add `lang`:

- `.../ai-adoption-survey/?src=f1&lang=el` (Greek)
- `.../ai-adoption-survey/?src=f1&lang=en` (English)

Answers are stored with the same codes in both languages, so scoring is the same. Each response records which language it was filled in (`lang` column).

## Read the results

1. In Supabase, open **Table editor > responses > Export > Export to CSV**.
2. Open `admin/index.html` on your own computer and load the CSV.
3. Tab 1: score each Q21 story first, before seeing anything else about the person.
4. Tab 2: everyone with their decision (Interview now, Maybe, Not now, No invite), subtotals, A or B label, visibility flag and confidence gap. Tick "Q28 names real AI-access spend" where it does.
5. Tab 3: totals across everyone, including how staff sign in, which account systems they use (Okta, Microsoft 365, Google Workspace and others), how access inside each tool is set, where data lives, where systems run, what kinds of AI tools are connected and which accounts they use, and the language split. These sign-in and systems questions are not scored; they are there to judge how an access layer would fit with each company's setup. Download the scored CSV if you want it in a sheet.

Your story scores and ticks are kept in that browser only.

The scoring follows the scoring key in the questionnaire doc. Cutoffs are a starting point; change them in `admin/score.js` after the first 10 responses.

## Change a question

Edit `docs/questions.js`, and the Greek text for the same question in `docs/i18n.js` (the tests fail if a Greek version is missing). Keep option values (`v`) stable once responses come in, because the results page scores by them. If you change the meaning of a question, bump `VERSION` so old and new responses can be told apart, and update the version in the insert rule in `setup/supabase.sql` (run it again), or new responses will be refused.

Run `npm test` after any change.
