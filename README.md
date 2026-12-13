# AI adoption survey

A small static survey site: grouped screens, branching, a progress bar, saved progress, and a private results page that scores the answers. No build step and no framework.

- `docs/`: the survey people fill in. This is the only folder GitHub Pages serves.
  - `index.html`, `styles.css`, `app.js`: the page and its logic
  - `questions.js`: every question, option and screen, plus the branching rules
  - `config.js`: where the database address and public key go
- `admin/`: the results page. Open `admin/index.html` from your own computer; it is not on the public site.
- `setup/supabase.sql`: creates the table and the insert-only rule
- `test/`: a headless walkthrough of every path (`npm install && npm test`)

## Set up the free database (about 5 minutes)

1. Create a free project at supabase.com.
2. Open **SQL Editor**, paste `setup/supabase.sql`, and press **Run**. This makes a `responses` table that the public key can only add to. It can't read, change or delete anything.
3. Open **Project Settings > API Keys**. Copy the **Project URL** and the public key (either the `anon` key or the newer `sb_publishable_...` key, both work) into `docs/config.js`. Never use the secret or `service_role` key here.
4. Commit and push.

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

## Read the results

1. In Supabase, open **Table editor > responses > Export > Export to CSV**.
2. Open `admin/index.html` on your own computer and load the CSV.
3. Tab 1: score each Q21 story first, before seeing anything else about the person.
4. Tab 2: everyone with their decision (Interview now, Maybe, Not now, No invite), subtotals, A or B label, visibility flag and confidence gap. Tick "Q28 names real AI-access spend" where it does.
5. Tab 3: totals across everyone. Download the scored CSV if you want it in a sheet.

Your story scores and ticks are kept in that browser only.

The scoring follows the scoring key in the questionnaire doc. Cutoffs are a starting point; change them in `admin/score.js` after the first 10 responses.

## Change a question

Edit `docs/questions.js`. Keep option values (`v`) stable once responses come in, because the results page scores by them. If you change the meaning of a question, bump `VERSION` so old and new responses can be told apart, and update the version in the insert rule in `setup/supabase.sql` (run it again), or new responses will be refused.

Run `npm test` after any change.
