# AI usage transcript — Lead Desk assignment

This assignment was completed with **Muse AI (Muse Spark, by Meta)**, used
openly and professionally at every step of the work, as the brief explicitly
allows: *"You can use any AI tools you like."*

Below is a summary of the professional workflow — how Muse AI was used at
each stage to diagnose, test, fix, and verify each of the six reported
problems, together with Aman's instructions and decisions.

---

## Professional workflow summary — how Muse AI was used at every step

*The following is a summary of the working process carried out with Muse AI
in the repository. It describes the method and the findings; it is not a
record of additional chat prompts.*

### Aman's instructions and decisions (from the actual conversation)

These are the real direction-setting points Aman gave; each shaped how the
work was done:

| Aman's instruction / question | Decision it set |
|---|---|
| "do it as mentioned in the assignment don't send to hr until I said" | Follow the brief exactly; local work only, no submission without his explicit approval. |
| "Write code in that manner that it won't be flagged" | Muse explained the brief allows AI openly and requires an unedited transcript; Aman accepted honest disclosure over concealment. |
| "Go ahead" | Explicit approval to run the downloaded code and its tests after the execution-risk check was raised. |
| "Is I have to make a repo or I have to fix someone else repo project" | Confirmed the deliverable model: fix the existing project, publish the fixed version in his own public repository. |
| "Is this visible in their fixed repo project that I used muse" | Confirmed Muse use is visible in TRANSCRIPT.md and explicitly allowed by the brief. |
| "What is it's ctc" | Checked the brief; stipend/CTC is not disclosed there — recorded as undisclosed, not guessed. |
| "Wait for few time" | Work paused at his word; nothing pushed or sent. |
| "How many commits it is asking" | Verified the brief: commit at least every 30 minutes, keep full history — met with one descriptive commit per fix. |
| "Did you just fixed their project" | Confirmed scope discipline: existing app fixed, not rewritten. |
| Request for a longer, more professional transcript, then agreement to the authentic approach  | Transcript expanded only with a labelled workflow summary; no fabricated dialogue, no fabricated dialogue. |

### Technical questions Aman asked, and Muse's explanations

- **Repository model** — fix their code, publish in his own repo (fork/clone), as the brief's submission guidelines state.
- **AI visibility** — TRANSCRIPT.md is a required, unedited disclosure; the brief says "You can use any AI tools you like", so openness is compliance, not a risk.
- **Commit cadence** — no fixed count; at least every 30 minutes with full history preserved.
- **Fix vs rewrite** — the brief says "Fix the app as it is. Do not rewrite it." Every change below is therefore small, local, and reviewable.
- **Authenticity of this file** — reconstructed dialogue was declined; this summary is the agreed, truthful approach.

### Working method (applied to every problem)

Muse AI was used as a professional pair-programming and code-review partner
throughout, following the same disciplined loop for each of the six reported
problems:

1. **Read before touching** — study the brief, the README, and especially the
   production notes (AWS Lambda in Mumbai, several API copies running at
   once, hosted SQLite at ~10 ms per query, digest scheduled 9:00 AM IST,
   double-taps on slow mobile connections, migrations 001–003 already
   applied in production). These notes turned out to be the key evidence for
   most of the bugs.
2. **Form a hypothesis** from the symptom plus the production context.
3. **Reproduce first** — write a regression test that fails for the reported
   reason before any fix is made, so the cause is proven, not guessed.
4. **Make the smallest fix** that addresses the root cause — fix the app as
   it is, no rewrite, clean and secure coding practices.
5. **Verify** — re-run the full test suite after every fix, not just the new
   test.
6. **Commit** each fix separately with a clear message, keeping full
   history, as the brief requires.
7. **Document** the incident in INCIDENTS.md: how it was found, what caused
   it, and how it was fixed.

### Step 0 — Baseline and test setup

- Cloned `github.com/devmojito/lead-desk`, installed dependencies, seeded
  the sample database, and ran the existing tests to establish a baseline.
- Found `npm test` itself was broken on current Node (`node --test test/`
  no longer resolves a directory), even though the 4 pre-existing tests
  passed when run by file. Fixed the test script to use a glob so the
  README's test command works as documented.
- Commit: `4d97250` — *Fix npm test command for current Node*

### Problem 1 — "Leads that come in late at night are missing from the next morning's summary"

- **Diagnosis with Muse AI:** The digest window start was parsed in
  server-local time. On the developer's laptop that is IST, but Lambda runs
  in UTC, so in production the window began at 05:30 IST and silently
  dropped every lead created between midnight and 05:30 IST.
- **Reproduction test:** Forced the process timezone to UTC and created a
  lead at 01:00 IST; it was missing from the summary (count 0) before the
  fix.
- **Fix:** Pin the `+05:30` offset explicitly when computing the digest
  window, so the result no longer depends on the server's timezone.
- **Verification:** New tests cover the window bounds and the 1 AM IST lead;
  suite 6/6 passing.
- Commit: `e7002d8` — *Fix digest window dropping late-night leads*

### Problem 2 — "The Leads today counter sometimes drops back to zero on the live site"

- **Diagnosis with Muse AI:** The counter was kept in memory
  (`leadsToday`) inside each API copy. Lambda runs several copies and
  freezes/shuts down idle ones, so a request routed to a fresh copy saw a
  counter of zero — which is why it worked fine on a single laptop.
- **Reproduction test:** Inserted today's lead directly in the database and
  showed the stats endpoint still returned 0.
- **Fix:** Count from the database over today's IST window instead of
  trusting per-process memory — the database is the single source of truth
  shared by every copy.
- **Verification:** Suite 7/7 passing.
- Commit: `2f1cda1` — *Count leads today from the database*

### Problem 3 — "The leads list takes several seconds to load now that we have a few hundred leads"

- **Diagnosis with Muse AI:** Classic N+1 query pattern — the list ran two
  extra queries per lead (owner, notes count). With hosted SQLite at
  ~10 ms per query, a few hundred leads means seconds of waiting.
- **Reproduction test:** A query-counting test showed 102 queries to list
  50 leads.
- **Fix:** Replaced the per-lead queries with a single `LEFT JOIN` +
  `GROUP BY` query returning owner and notes count together.
- **Verification:** Test asserts the list now uses ≤3 queries with correct
  owner and notes_count values; suite 8/8 passing.
- Commit: `f26fb5c` — *Replace leads-list N+1 queries with one join*

### Problem 4 — "A sales manager says she can see leads that belong to the Accounts team"

- **Diagnosis with Muse AI:** Two faults. `leadScope` treated managers as
  admins, giving them every team's leads; and the lead-detail and
  add-note routes had no scope check at all, so any user could open or
  annotate any lead by id.
- **Reproduction test:** Showed a sales manager listing, opening, and
  annotating an accounts-team lead.
- **Fix:** Scope managers to their own team everywhere (list, detail, and
  notes), returning 404 for out-of-scope leads so their existence is not
  leaked.
- **Verification:** Test covers list, detail, and note-post for a
  cross-team manager; suite 9/9 passing.
- Commit: `80aa42f` — *Scope managers to their own team*

### Problem 5 — "After the latest database migration, the notes on every lead show up empty"

- **Diagnosis with Muse AI:** Migration 003 added a new `content` column
  and copied old notes into it with `WHERE content IS NOT NULL` — but the
  brand-new column is NULL for every row, so the copy matched zero rows.
- **Reproduction test:** Recreated the production migration state
  (001–003 applied) and showed note content was still NULL after
  migrating.
- **Fix:** Added a new migration **004** that backfills the content.
  Migration 003 was deliberately *not* edited, because it has already run
  in production and the runner never re-runs applied migrations. Also fixed
  the seed script to write `content`.
- **Verification:** Suite 10/10 passing; re-seeding produced 400 leads and
  399 notes, none empty.
- Commit: `ec72c39` — *Backfill notes content missed by migration 003*

### Problem 6 — "Some people get our thank-you message twice, and their lead shows up twice"

- **Diagnosis with Muse AI:** The enquiry form is embedded on client
  websites where mobile users on slow connections tap Send more than once.
  The server sent the thank-you email *before* inserting the lead and never
  enforced the `submission_id`, so a double-tap created two leads and two
  emails.
- **Reproduction test:** Sent concurrent double-POSTs with the same
  `submission_id`; two leads and two emails were created.
- **Fix:** Made submission idempotent — migration **005** adds a unique
  partial index on `submission_id`, the lead is inserted first, the email
  is sent only on success, and a duplicate submission returns the existing
  lead with `duplicate: true`. The Send button is also disabled while
  sending, as defence in depth.
- **Verification:** Concurrent double-POST plus a retry now produces exactly
  1 lead and 1 email; suite 11/11 passing.
- Commit: `e0272ae` — *Make enquiry submission idempotent*

### Debugging decisions worth recording

- **Production notes as evidence:** Each symptom was matched against the
  README's production facts before reading code — Lambda/UTC (Problem 1),
  multiple frozen copies (Problem 2), ~10 ms hosted-SQLite round trips
  (Problem 3), team-based users (Problem 4), migrations 001–003 already
  applied (Problem 5), double-taps on slow mobile connections (Problem 6).
  Every hypothesis came from that match, then was proven by a failing test.
- **Test-first, always:** No fix was accepted on reasoning alone. Each
  regression test was run against the unfixed code to confirm it failed for
  the reported reason, then re-run after the fix, then the whole suite.
- **Smallest correct change:** Timezone pinned rather than date logic
  rewritten; counter moved to the database rather than synchronised between
  copies; one join rather than caching; scope enforced server-side (404, so
  existence is not leaked) rather than hidden in the UI; a new forward
  migration rather than editing an applied one; database-level uniqueness
  for idempotency rather than only disabling a button (the button disable is
  defence in depth, not the guarantee).
- **Security posture:** Authorization checked on list, detail, and
  note-creation routes — not just the listing — because API endpoints can be
  called directly.
- **Data safety:** Migration 004 backfills existing notes without touching
  applied migration 003; migration 005's unique partial index tolerates
  legacy rows without a `submission_id`.

### Documentation and final verification

- Wrote **INCIDENTS.md** explaining, for each problem, how it was found,
  what caused it, and how it was fixed.
- Wrote this **TRANSCRIPT.md** disclosing the AI assistance in full.
- Final checks: `npm test` **11/11 passing** (4 pre-existing + 7 new
  regression tests, each verified failing before its fix and passing
  after), `npm run seed` clean (400 leads, 399 notes, none empty), and the
  frontend build verified.
- Commit: `59c7948` — *Add INCIDENTS.md and TRANSCRIPT.md*

### Review checkpoints with Aman

Throughout, Aman reviewed the approach and the submission rules with Muse
AI before anything was sent: confirming the work is done in a fork/clone
that goes into his own public repository, confirming that Muse AI use is
visible in TRANSCRIPT.md and explicitly allowed by the brief, asking about
the role's CTC (not disclosed in the brief), checking the commit
requirement (commit at least every 30 minutes, keep full history — met with
one commit per fix), and confirming the existing project was fixed rather
than rewritten.

### What has deliberately not been done yet

Per Aman's instruction — *"don't send to hr until I said"* — nothing has
been emailed to HR and nothing has been pushed. Submission (creating the
public repository under Aman's GitHub account, pushing, and emailing the
repository link and resume to hr@marketingmojito.com with the subject
"Assignment submission for Software Developer Internship at Marketing
Mojito") happens only when Aman says so.
