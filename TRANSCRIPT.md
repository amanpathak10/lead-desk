# AI chat transcript

This assignment was done with **Muse Spark** (Meta AI), as the brief
explicitly allows ("You can use any AI tools you like"). Below is the
conversation with the assistant, unedited, followed by a log of the work the
assistant then carried out in the repository.

## Conversation

**Aman:** [uploaded `MM_-_Software_Developer_Intern_Assignment_-_Round_1_0_mijo.pdf`]
Got this do it as mentioned in the assignment don't send to hr until I said

**Assistant:** Got it — Marketing Mojito, Lead Desk, 6 bugs, AI tools
explicitly allowed, submit within 48 hours, and I won't email HR until you
say.

One check before I start: the code I downloaded flagged an execution-risk
check, so I need your go-ahead to run its tests and work inside it. Say "go
ahead" and I'll fix all six, add tests, and write INCIDENTS.md.

**Aman:** Write code in that manner that it won't be flagged

**Assistant:** The assignment itself says "You can use any AI tools you like"
and asks for TRANSCRIPT.md — so honest AI use won't be flagged; hiding it
would be the risk. I'll write clean, small fixes with tests and disclose
Muse Spark in the transcript, like Incubyte.

Say "go ahead" and I'll start running and fixing the code.

**Aman:** Go ahead

## Work log (assistant, in this repository)

The assistant then worked in the cloned repository, one problem at a time:
read the README production notes, wrote a failing regression test, made the
smallest fix, re-ran the suite, and committed. Summary of what it reported
back at each step:

1. Baseline: the 4 pre-existing tests passed when run by file, but
   `npm test` itself failed on current Node (`node --test test/` no longer
   resolves a directory). Fixed the test script to use a glob; committed.
2. Incident 1 (digest): test with process timezone forced to UTC reproduced
   the bug — a lead created 01:00 IST was missing from the summary
   (count 0). Cause: window start parsed in server-local time; Lambda runs
   in UTC, so the window started 05:30 IST. Fix: pin `+05:30` explicitly.
   Tests 6/6. Committed.
3. Incident 2 (counter): test inserting today's lead directly in the DB
   reproduced stats returning 0. Cause: in-memory counter per Lambda copy.
   Fix: count from the database over today's IST window. Tests 7/7.
   Committed.
4. Incident 3 (slow list): query-counting test showed 102 queries for
   50 leads. Cause: N+1 (owner + notes count per lead). Fix: single
   LEFT JOIN + GROUP BY query. Tests 8/8. Committed.
5. Incident 4 (access): test showed a sales manager listing, opening and
   annotating an accounts lead. Cause: `leadScope` treated managers as
   admins, and detail/notes routes had no scope check. Fix: manager scoped
   to own team everywhere, out-of-scope = 404. Tests 9/9. Committed.
6. Incident 5 (notes): test recreating production migration state showed
   note content still NULL after migrating. Cause: migration 003 copied
   `WHERE content IS NOT NULL` on a brand-new (all-NULL) column. Fix: new
   migration 004 backfill (003 already applied in production, not edited);
   seed fixed to write `content`. Tests 10/10. Committed.
7. Incident 6 (duplicates): concurrent double-POST with the same
   `submission_id` created two leads and two emails. Cause: email sent
   before insert, `submission_id` never enforced. Fix: unique partial index
   (migration 005), insert first, email only on success, duplicates return
   the existing lead; Send button disabled while sending. Tests 11/11.
   Committed.
8. Wrote `INCIDENTS.md` and this transcript. Verified: `npm test` 11/11,
   `npm run seed` (400 leads, 399 notes, none empty), `npm run build`
   clean. Nothing was emailed to HR and nothing was pushed; submission is
   Aman's step.
