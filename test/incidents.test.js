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
