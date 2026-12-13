# AI adoption survey

A small static survey site in English and Greek: grouped screens, branching, a progress bar, saved progress, and a private results page that scores the answers. No build step and no framework.

## How it works: two parts

- **Part 1 (about 5 minutes in English, 6 in Greek; everyone).** Role, company size and industry, how AI touches company data, how complete their list of who can see customer data is, and, for connected AI tools, whether the last one could be limited to part of a system and when anyone last checked what those tools can reach. Then what happened with AI and access in the last 12 months, access for people (partial access, hours spent, what happened when someone left), and whether they'd take a call. Pressing Send saves Part 1 as its own row.
- **Who goes on.** The site scores the Part 1 answers. People who show real pain with access go straight into Part 2, whether or not they want a call. Everyone else sees the thank-you page right away.
  - Goes on at once with one serious event in the last 12 months (an AI project stopped, a request refused, data kept away from AI, a lost deal) or an AI tool that saw or changed data it shouldn't have.
  - Otherwise points: smaller events (delayed, less data or a security review, 2 each, 6 at most), an AI tool that came close (2), the last AI tool could only get all of a system or none (3), nobody has checked AI access in over a year (1 or 2), gaps in their list of who can see customer data (1 per row, 2 at most), no partial access for people (2, or 1 for some), hours spent on access last month (1 to 3, at most 1 for companies over 500 people), old access left behind (1 or 2), and "not sure" answers (1 in total).
  - Goes on with 5 points and some contact between AI and company data, or with 7 points either way. The rule is `fit()` in `docs/questions.js`.
- **Part 2 (about 5 minutes, a bit longer in Greek; good fits only).** There is no "do you want to continue" step. The first Part 2 screen opens with a short line ("your answers are saved... you're a great fit to help me understand how companies really handle access and permissions, about N more minutes") and the questions are right under it. Part 2 covers AI by team, what slowed AI down, the kinds of connected AI tools, how staff sign in and which account systems they use, where systems and data live, and what they've done about access so far. It is sent as a second row with all the answers from both parts.
- If someone leaves during Part 2, their Part 1 row is already saved. Coming back on the same device shows a short welcome ("your first answers are already saved, about N minutes left") with a Continue button, then picks up where they stopped. There is no Start over in Part 2, so the same person never makes a second Part 1 row. In Part 1 the welcome offers both Continue and Start over, for shared computers. The source and language of the first visit are kept.

- `docs/`: the survey people fill in. This is the only folder GitHub Pages serves.
  - `index.html`, `styles.css`, `app.js`: the page and its logic
  - `questions.js`: every question, option and screen in English, plus the branching rules
  - `i18n.js`: the Greek version of every question and all button and message text
  - `config.js`: where the database address and public key go
- `docs/admin/`: the results page, at https://jasonhadzi.github.io/ai-adoption-survey/admin/ . It holds no data or keys: the CSV you pick is read inside your own browser and never uploaded. You can also open `docs/admin/index.html` from the repo folder.
- `setup/supabase.sql`: creates the table and the insert-only rule
- `test/`: a headless walkthrough of every path (`npm install && npm test`)

## Set up the free database (about 5 minutes)

1. Create a free project at supabase.com.
2. Open **SQL Editor**, paste `setup/supabase.sql`, and press **Run**. This makes a `responses` table that the public key can only add to. It can't read, change or delete anything.
3. Open **Project Settings > API Keys**. Copy the **Project URL** and the public key (either the `anon` key or the newer `sb_publishable_...` key, both work) into `docs/config.js`. Never use the secret or `service_role` key here.
4. Commit and push.

**Already ran the SQL for an earlier version?** Run `setup/supabase.sql` again. It is safe to run more than once. It adds the `session_id`, `stage` and `fit` columns that the two-part survey needs and accepts the current version (v15). Without it, new responses are refused.

Until `docs/config.js` is filled in, the site runs in test mode: responses are kept only in the browser that filled them in, and a yellow note says so.

## Put it online with GitHub Pages

1. Make the repository public (GitHub Pages on a free account needs a public repository), or use a paid plan. Nothing private is in the repo: the public key can only add rows.
2. **Settings > Pages**: Source "Deploy from a branch", branch `main`, folder `/docs`.
3. The site appears at `https://<your-username>.github.io/ai-adoption-survey/`.
4. Fill it in once yourself, then check that a row appears in Supabase **Table editor > responses** (two rows, `screener` and `full`, if your answers took you into Part 2). Delete those rows afterwards.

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
2. Open the results page (link above) and load the CSV. It keeps one entry per person: the Part 2 row where there is one, otherwise the Part 1 row. English and Greek rows read the same, because answers are stored as codes.
3. **Overview** (opens first) answers two questions:
   - *Do the two ideas hold?* Idea A (too many rules in too many places) and idea B (no fine-grained control for AI, so worry blocks agents) each get a verdict: Supported (half or more of the people who answered show it), Mixed (a quarter to a half), or Not yet (fewer, or under 5 people so far). A person "shows" an idea when 2 or more of their answers point to it. Under each verdict is every signal with its count, plus how sure people feel about who can access what, hours spent on access, and how their sign-in is set up.
   - *Who to call next?* One card per person, sorted Call now, Maybe, Not now, Said no. Each card says which idea their answers lean to and why, in plain words; their role, size and industry; how an access layer would plug in (sign-in, identity system, how access is set, kinds of AI and the accounts they use); whether they want a call and how to reach them; and a first interview question about a real past event, picked from their strongest signal. "All answers" opens everything they said. Tick the box there when their answer about what they bought names real AI-access spend.
   Companies of 1 to 10 people can reach "Call now" when they show real pain; only companies over 2,000 people are held at "Maybe". Since v16 there is no story question, so anyone with AI contact reaches "Call now" only with an AI incident or named AI-access spend.
4. **All numbers**: every count in one table per question. Download the scored CSV if you want it in a sheet.
5. An "Old stories" tab appears only when older responses (before v16) include the removed story question.

Your story scores and ticks are kept in that browser only.

The scoring follows the scoring key in the questionnaire doc. Cutoffs are a starting point; change them in `docs/admin/score.js` after the first 10 responses.

## Change a question

Edit `docs/questions.js` (each screen has `part: 1` or `part: 2`), and the Greek text for the same question in `docs/i18n.js` (the tests fail if a Greek version is missing). Keep option values (`v`) stable once responses come in, because the results page scores by them. If you change the meaning of a question, bump `VERSION` so old and new responses can be told apart, and update the version in the insert rule in `setup/supabase.sql` (run it again), or new responses will be refused.

Run `npm test` after any change.
