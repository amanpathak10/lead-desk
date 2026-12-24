import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startTestServer, addUser } from './helpers.js';
import { openDb, migrate } from '../server/db.js';
import { digestWindow } from '../server/lib/digest.js';

async function withServer(opts, fn) {
  const t = await startTestServer(opts);
  try { return await fn(t); } finally { await t.close(); }
}

// 1. Late-night leads missing from the morning summary.
test('digest window starts at IST midnight, whatever the server timezone', () => {
  // Scheduler runs 9:00 AM IST on 24 Dec 2026 = 03:30 UTC.
  const { ymd, start, end } = digestWindow(new Date('2026-12-24T03:30:00Z'));
  assert.equal(ymd, '2026-12-23');
  assert.equal(start.toISOString(), '2026-12-22T18:30:00.000Z'); // 23 Dec 00:00 IST
  assert.equal(end.toISOString(), '2026-12-23T18:29:59.999Z'); // 23 Dec 23:59:59.999 IST
});

test('digest includes a lead that arrived at 1 AM IST', async () => {
  await withServer({ clock: () => new Date('2026-12-24T03:30:00Z') }, async (t) => {
  t.db.prepare(
    "INSERT INTO leads (name, email, message, team, created_at) VALUES ('Night Owl', 'owl@mail.example', 'Hi', 'sales', '2026-12-22T19:30:00.000Z')",
  ).run(); // 23 Dec 01:00 IST
  const res = await t.request('/api/internal/digest', { method: 'POST' });
  assert.equal(res.body.count, 1);
  });
});

// 2. "Leads today" counter drops to zero on the live site.
test('leads-today count comes from the database, not process memory', async () => {
  // 24 Dec 2026, 10:00 IST. A lead already in the DB (created by another
  // Lambda copy, or before this copy restarted) must still be counted.
  await withServer({ clock: () => new Date('2026-12-24T04:30:00Z') }, async (t) => {
    const insert = t.db.prepare(
      "INSERT INTO leads (name, email, message, team, created_at) VALUES (?, 'a@mail.example', 'Hi', 'sales', ?)",
    );
    insert.run('Early Today', '2026-12-23T19:00:00.000Z'); // 24 Dec 00:30 IST
    insert.run('Yesterday', '2026-12-23T18:00:00.000Z'); // 23 Dec 23:30 IST
    const res = await t.request('/api/stats');
    assert.equal(res.body.leadsToday, 1);
  });
});

// 3. Leads list takes seconds with a few hundred leads.
test('leads list uses a constant number of queries, not one per lead', async () => {
  await withServer({}, async (t) => {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
    addUser(t.db, { id: 2, role: 'manager', team: 'sales' });
    const insertLead = t.db.prepare(
      "INSERT INTO leads (name, email, message, team, owner_id) VALUES (?, 'a@mail.example', 'Hi', 'sales', 2)",
    );
    const insertNote = t.db.prepare(
      "INSERT INTO notes (lead_id, author_id, body, content) VALUES (?, 2, 'n', 'n')",
    );
    for (let i = 0; i < 50; i++) {
      const { lastInsertRowid } = insertLead.run(`Lead ${i}`);
      insertNote.run(lastInsertRowid);
      insertNote.run(lastInsertRowid);
    }
    // Each query is a ~10ms network round trip in production, so count them.
    let queries = 0;
    const original = t.db.prepare.bind(t.db);
    t.db.prepare = (...args) => { queries += 1; return original(...args); };
    const res = await t.request('/api/leads', { userId: 1 });
    t.db.prepare = original;
    assert.equal(res.body.length, 50);
    assert.equal(res.body[0].owner_name, 'User 2');
    assert.equal(res.body[0].notes_count, 2);
    assert.ok(queries <= 3, `expected <=3 queries, got ${queries}`);
  });
});

// 4. A sales manager can see Accounts-team leads.
test('manager sees only their own team, in list and detail', async () => {
  await withServer({}, async (t) => {
    addUser(t.db, { id: 2, role: 'manager', team: 'sales' });
    addUser(t.db, { id: 3, role: 'manager', team: 'accounts' });
    const insert = t.db.prepare(
      "INSERT INTO leads (name, email, message, team) VALUES (?, 'a@mail.example', 'Hi', ?)",
    );
    insert.run('Sales Lead', 'sales');
    const accountsId = Number(insert.run('Accounts Lead', 'accounts').lastInsertRowid);

    const list = await t.request('/api/leads', { userId: 2 });
    assert.deepEqual(list.body.map((l) => l.name), ['Sales Lead']);

    const detail = await t.request(`/api/leads/${accountsId}`, { userId: 2 });
    assert.equal(detail.status, 404);

    const note = await t.request(`/api/leads/${accountsId}/notes`, {
      method: 'POST', userId: 2, body: { text: 'should not land' },
    });
    assert.equal(note.status, 404);
  });
});

// 5. Notes show up empty after the latest migration.
test('notes written before migration 003 keep their text after migrating', () => {
  const db = openDb(':memory:');
  // Recreate production state: migrations 001-003 already applied.
  db.exec('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  for (const file of ['001_init.sql', '002_notes.sql', '003_notes_content.sql']) {
    db.exec(readFileSync(new URL(`../server/migrations/${file}`, import.meta.url), 'utf8'));
    db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(file, '2026-01-01');
  }
  db.prepare("INSERT INTO users (id, name, email, role, team) VALUES (1, 'A', 'a@test.example', 'admin', 'sales')").run();
  db.prepare("INSERT INTO leads (id, name, email, message, team) VALUES (1, 'L', 'l@mail.example', 'Hi', 'sales')").run();
  // A note that existed before 003: text in body, content still NULL.
  db.prepare("INSERT INTO notes (lead_id, author_id, body) VALUES (1, 1, 'Called, waiting on a reply.')").run();

  migrate(db); // applies any newer migrations, as in production

  const note = db.prepare('SELECT content FROM notes WHERE lead_id = 1').get();
  assert.equal(note.content, 'Called, waiting on a reply.');
  db.close();
});

// 6. Thank-you message twice, and the lead appears twice.
test('double-tap with the same submission_id creates one lead and one email', async () => {
  await withServer({}, async (t) => {
    const body = {
      name: 'Double Tap', email: 'tap@mail.example', message: 'Hi',
      submission_id: 'same-submission-id',
    };
    const [a, b] = await Promise.all([
      t.request('/api/leads', { method: 'POST', body }),
      t.request('/api/leads', { method: 'POST', body }),
    ]);
    assert.equal(a.body.id, b.body.id);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);

    // A later retry of the same submission is also a no-op.
    const retry = await t.request('/api/leads', { method: 'POST', body });
    assert.equal(retry.body.id, a.body.id);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  });
});
