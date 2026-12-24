# Lead Desk — incident write-ups

Six reported problems, investigated one at a time. For each: how I found it,
what caused it, and the fix. Every fix has a regression test in
`test/incidents.test.js` that failed before the fix and passes after
(`npm test` — 11 tests, all passing). The README's production notes were the
key clues: Lambda in Mumbai, several API copies running at once, a hosted
SQLite database at ~10 ms per query, a 9:00 AM IST digest scheduler, a form
embedded on client sites where people double-tap Send, and migrations
001–003 already applied in production.

A note on method: I read the production notes first, formed a hypothesis per
report, wrote a failing test that reproduced it, then made the smallest fix
that turned the test green. One commit per problem.

---

## 1. "Leads that come in late at night are missing from the next morning's summary"

**How I found it:** `server/lib/digest.js` builds the window for "yesterday"
in IST. The end of the window was pinned to IST
(`` `${ymd}T23:59:59.999+05:30` ``) but the start was not:
`` new Date(`${ymd}T00:00:00`) ``, with a comment claiming the Mumbai region
means the server clock is IST. That assumption is wrong — Lambda clocks run
in UTC regardless of region. On a UTC server the window therefore started at
00:00 UTC = **05:30 IST**, so every lead created between midnight and
05:30 IST fell outside the summary. It worked on a developer laptop set to
IST, which is why it was never caught locally. My test runs the digest for a
lead created at 01:00 IST with the process timezone forced to UTC; before
the fix the count was 0.

**Fix:** pin the start to IST explicitly —
`` new Date(`${ymd}T00:00:00+05:30`) `` — and correct the comment so nobody
reintroduces the assumption. One line.

## 2. "The Leads today counter sometimes drops back to zero on the live site"

**How I found it:** the counter was a variable in process memory
(`let leadsToday = 0` in `createApp`), incremented on each POST. The README
says Lambda runs several copies of the API and routes each request to any of
them, and idle copies are frozen and later shut down. So each copy had its
own counter, a fresh copy started at zero, and whichever copy answered
`/api/stats` decided what the dashboard showed — hence "sometimes drops to
zero". On one laptop process it always looked right. The test inserts a lead
dated today directly into the database (as another copy, or a previous
incarnation of this one, would have) and asks for stats: before the fix, 0.

**Fix:** delete the in-memory counter and count from the database:
`SELECT COUNT(*) FROM leads WHERE created_at` within today's IST window
(offset pinned explicitly, same lesson as incident 1). The database is the
only state all copies share.

## 3. "The leads list takes several seconds to load now that we have a few hundred leads"

**How I found it:** classic N+1. `GET /api/leads` fetched the leads, then
inside a `.map()` ran two more queries per lead — one for the owner's name,
one for the notes count. Locally against an in-memory database that's
invisible; in production every query is a ~10 ms network round trip, so
400 leads ≈ 800 queries ≈ 8 seconds. My test counts `db.prepare` calls for
a 50-lead list: **102 queries** before the fix.

**Fix:** one query — `LEFT JOIN users` for the owner name,
`LEFT JOIN notes` with `COUNT(notes.id)` and `GROUP BY leads.id` for the
notes count. Same response shape, constant query count (2 including the
current-user lookup) regardless of list size.

## 4. "A sales manager says she can see leads that belong to the Accounts team"

**How I found it:** `server/lib/access.js` documents the intended rules —
admin sees everything, manager sees their team, member sees their team's
assigned/unassigned leads — but the code returned `{ where: '1 = 1' }` for
`admin || manager`, giving managers admin-level visibility. Checking the
other routes, I also found `GET /api/leads/:id` and `POST /api/leads/:id/notes`
had **no scope check at all**, so any signed-in user could read or annotate
any lead by guessing its id, even after fixing the list. The test covers all
three routes as a sales manager against an accounts lead.

**Fix:** managers get `leads.team = ?`; the detail and notes routes apply
the same `leadScope` as the list and return 404 for out-of-scope leads (404
rather than 403, so the response doesn't confirm the lead exists).

## 5. "After the latest database migration, the notes on every lead show up empty"

**How I found it:** migration 003 adds a `content` column and copies the old
text across:

```sql
ALTER TABLE notes ADD COLUMN content TEXT;
UPDATE notes SET content = body WHERE content IS NOT NULL;
```

A freshly added column is `NULL` on every existing row, so
`WHERE content IS NOT NULL` matches **zero rows** — the copy never happened,
and the app (which reads `content`) shows every pre-existing note as empty.
The text was never lost; it is still in `body`. The test recreates the
production state (001–003 applied, a note with text in `body` and `NULL`
content), then runs the migration runner as a deploy would.

**Fix:** migrations 001–003 have already run in production and the runner
never re-runs a recorded migration, so editing 003 would fix nothing there.
Instead, new migration `004_notes_content_backfill.sql` runs the copy with
the condition the right way round (`WHERE content IS NULL`). I also fixed
`seed.js`, which still inserted notes with `body` only, so a freshly seeded
database had the same empty-notes symptom.

## 6. "Some people get our thank-you message twice, and their lead shows up twice in the list"

**How I found it:** the form already sends a `submission_id` (one UUID per
form load) precisely so a double-tap can be recognised — but the server
never used it: no uniqueness constraint, and the thank-you email was sent
*before* the insert. On a slow mobile connection, two taps = two requests =
two emails and two leads. The test fires two concurrent POSTs with the same
`submission_id`, plus a later retry.

**Fix:** make the submission idempotent.
Migration `005_unique_submission_id.sql` adds a unique index on
`submission_id` (partial, so seeded leads without one are unaffected). The
handler now inserts first and emails only after a successful insert; a
duplicate hits the unique constraint and returns the existing lead's id with
`duplicate: true`, sending no second email. Insert-first also means a failed
insert can no longer produce a thank-you email for a lead that doesn't exist.
As defence in depth, the form's Send button is disabled while sending — but
the server-side guarantee is the real fix, since retries and double-taps
can't be prevented client-side alone.

---

## Also fixed along the way

`npm test` itself failed on current Node (`node --test test/` no longer
resolves a directory), so the test script now uses a glob
(`node --test "test/*.test.js"`). Without this, "all tests pass with the
commands in the README" was not true on a modern Node.

## Verification

- `npm test` — 11/11 passing (4 pre-existing + 7 new regression tests;
  incident 1 has two).
- `npm run seed` — 5 users, 400 leads, 399 notes, none with empty content;
  migrations 001–005 all recorded.
- `npm run build` — frontend builds cleanly.
- Each regression test was run against the unfixed code first and failed for
  the reason described above (digest count 0 for a 1 AM lead; stats 0;
  102 queries for 50 leads; accounts lead visible to a sales manager;
  note content `NULL` after migrating; two leads/two emails for one
  submission).
