'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const {
  createDatabase,
  createServer,
  parseDecimalToCents,
  parseExchangeRate,
  splitEqually,
  calculateSettlements,
  rateLimit
} = require('./server');

test('money parsing uses integer cents and accepts the Spanish decimal separator', () => {
  assert.equal(parseDecimalToCents('4500,50', 'Importe'), 450050);
  assert.equal(parseDecimalToCents('0.01', 'Importe'), 1);
  assert.equal(parseExchangeRate('1200,5'), 1200500000);
  assert.throws(() => parseDecimalToCents('0', 'Importe'), { code: 'INVALID_AMOUNT' });
  assert.throws(() => parseDecimalToCents('10.999', 'Importe'), { code: 'INVALID_AMOUNT' });
  assert.throws(() => parseExchangeRate('-1', 'Cotización'), { code: 'INVALID_EXCHANGE_RATE' });
});

test('database migration upgrades legacy trip invitation codes and member ownership', (t) => {
  const dbPath = path.join(os.tmpdir(), `tripsplitter-migration-${crypto.randomUUID()}.sqlite`);
  t.after(() => {
    for (const file of [dbPath, `${dbPath}-shm`, `${dbPath}-wal`]) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });
  const legacyDb = new DatabaseSync(dbPath);
  legacyDb.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      token_version INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE trips (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      currency TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE members (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id),
      name TEXT NOT NULL,
      user_id TEXT REFERENCES users(id),
      created_at TEXT NOT NULL,
      UNIQUE (trip_id, name)
    );
    INSERT INTO users (id, display_name, email, password_salt, password_hash, created_at)
      VALUES
        ('legacy-owner', 'Dueño anterior', 'owner@example.test', 'salt', 'hash', '2026-01-01'),
        ('later-member', 'Integrante posterior', 'later@example.test', 'salt', 'hash', '2026-01-02');
    INSERT INTO trips (id, name, currency, created_at)
      VALUES ('legacy-trip', 'Viaje anterior', 'ARS', '2026-01-01');
    INSERT INTO members (id, trip_id, name, user_id, created_at)
      VALUES
        ('legacy-member', 'legacy-trip', 'Dueño anterior', 'legacy-owner', '2026-01-01'),
        ('later-member', 'legacy-trip', 'Integrante posterior', 'later-member', '2026-01-02');
  `);
  legacyDb.close();

  const db = createDatabase(dbPath);
  const trip = db.prepare('SELECT invite_code FROM trips WHERE id = ?').get('legacy-trip');
  const tripColumns = db.prepare('PRAGMA table_info(trips)').all();
  const memberColumns = db.prepare('PRAGMA table_info(members)').all();
  assert.match(trip.invite_code, /^[A-F0-9]{32}$/);
  assert.ok(tripColumns.some((column) => column.name === 'created_by_user_id'));
  assert.equal(
    db.prepare('SELECT created_by_user_id FROM trips WHERE id = ?').get('legacy-trip').created_by_user_id,
    'legacy-owner'
  );
  assert.ok(memberColumns.some((column) => column.name === 'user_id'));
  assert.equal(db.prepare('SELECT user_id FROM members WHERE id = ?').get('legacy-member').user_id, 'legacy-owner');
  db.close();
});

test('equal split assigns remaining cents deterministically to the payer', () => {
  assert.deepEqual(
    splitEqually(1001, ['a', 'b', 'c'], 'b'),
    [
      { memberId: 'a', amountCents: 333 },
      { memberId: 'b', amountCents: 335 },
      { memberId: 'c', amountCents: 333 }
    ]
  );
  assert.deepEqual(
    splitEqually(5, ['a', 'b', 'c'], 'outside'),
    [
      { memberId: 'a', amountCents: 3 },
      { memberId: 'b', amountCents: 1 },
      { memberId: 'c', amountCents: 1 }
    ]
  );
});

test('rate limit rejects requests beyond a per-window quota', () => {
  const store = new Map();
  rateLimit(store, 'user:ip', 2, 60 * 1000);
  rateLimit(store, 'user:ip', 2, 60 * 1000);
  assert.throws(() => rateLimit(store, 'user:ip', 2, 60 * 1000), { code: 'RATE_LIMITED' });
});

test('settlement plan preserves the exact net balance', () => {
  const plan = calculateSettlements([
    { id: 'a', name: 'A', net_cents: 1000 },
    { id: 'b', name: 'B', net_cents: -400 },
    { id: 'c', name: 'C', net_cents: -600 }
  ]);
  assert.equal(plan.length, 2);
  assert.equal(plan.reduce((sum, item) => sum + item.amount_cents, 0), 1000);
  assert.deepEqual(plan.map((item) => [item.from_id, item.to_id, item.amount_cents]), [
    ['b', 'a', 400],
    ['c', 'a', 600]
  ]);
});

test('authenticated API isolates trips, revokes sessions, and derives the payer from the JWT', async (t) => {
  const db = createDatabase(':memory:');
  const server = createServer({ db, jwtSecret: Buffer.from('test-secret-with-more-than-thirty-two-bytes') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    db.close();
  });

  async function request(route, { method = 'GET', body, token } = {}) {
    const response = await fetch(`${baseUrl}${route}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { response, data: await response.json() };
  }

  const unauthenticated = await request('/api/trips');
  assert.equal(unauthenticated.response.status, 401);
  const invalidToken = await request('/api/trips', { token: 'not.a.valid.token' });
  assert.equal(invalidToken.response.status, 401);

  const anaAccount = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Ana', email: 'ana@example.test', password: 'a-very-long-test-password' }
  });
  assert.equal(anaAccount.response.status, 201);
  const brunoAccount = await request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Bruno', email: 'bruno@example.test', password: 'another-long-test-password' }
  });
  assert.equal(brunoAccount.response.status, 201);
  const anaToken = anaAccount.data.token;
  const brunoToken = brunoAccount.data.token;

  const failedLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'ana@example.test', password: 'wrong-password' }
  });
  assert.equal(failedLogin.response.status, 401);
  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'ana@example.test', password: 'a-very-long-test-password' }
  });
  assert.equal(login.response.status, 200);

  const tooSmallTrip = await request('/api/trips', {
    method: 'POST',
    token: anaToken,
    body: { name: 'Viaje', currency: 'ARS', members: ['Ana'] }
  });
  assert.equal(tooSmallTrip.response.status, 400);
  const createdTrip = await request('/api/trips', {
    method: 'POST',
    token: anaToken,
    body: { name: 'Viaje compartido', currency: 'ARS', members: ['Bruno'] }
  });
  assert.equal(createdTrip.response.status, 201);
  const tripId = createdTrip.data.trip.id;
  const anaMemberId = createdTrip.data.current_member_id;
  assert.equal(createdTrip.data.members.length, 2);
  assert.equal(createdTrip.data.members.filter((member) => member.id === anaMemberId).length, 1);
  assert.equal(createdTrip.data.trip.can_delete, 1);
  assert.match(createdTrip.data.trip.invite_code, /^[A-F0-9]{32}$/);

  const brunoTripsBeforeJoin = await request('/api/trips', { token: brunoToken });
  assert.deepEqual(brunoTripsBeforeJoin.data.trips, []);
  const crossTripAccess = await request(`/api/trips/${tripId}`, { token: brunoToken });
  assert.equal(crossTripAccess.response.status, 404);
  const joined = await request('/api/trips/join', {
    method: 'POST',
    token: brunoToken,
    body: { invite_code: createdTrip.data.trip.invite_code }
  });
  assert.equal(joined.response.status, 200);
  assert.equal(joined.data.trip.can_delete, 0);
  const brunoMemberId = joined.data.current_member_id;
  assert.notEqual(brunoMemberId, anaMemberId);

  const invalidAllocation = await request(`/api/trips/${tripId}/expenses`, {
    method: 'POST',
    token: brunoToken,
    body: {
      concept: 'Prueba inválida',
      amount: '0.05',
      currency: 'ARS',
      payer_id: anaMemberId,
      participant_ids: [anaMemberId, brunoMemberId],
      split_mode: 'manual',
      shares: [
        { member_id: anaMemberId, amount: '0.02' },
        { member_id: brunoMemberId, amount: '0.02' }
      ]
    }
  });
  assert.equal(invalidAllocation.response.status, 400);

  const createdExpense = await request(`/api/trips/${tripId}/expenses`, {
    method: 'POST',
    token: brunoToken,
    body: {
      concept: 'Café de prueba',
      amount: '0,05',
      currency: 'ARS',
      payer_id: anaMemberId,
      participant_ids: [anaMemberId, brunoMemberId],
      split_mode: 'equal'
    }
  });
  assert.equal(createdExpense.response.status, 201);
  const updated = createdExpense.data;
  assert.equal(updated.expenses.length, 1);
  assert.equal(updated.expenses[0].payer_id, brunoMemberId);
  assert.equal(updated.expenses[0].payer_name, 'Bruno');
  assert.equal(updated.expenses[0].shares.reduce((sum, share) => sum + share.amount_cents, 0), 5);
  assert.equal(updated.members.reduce((sum, member) => sum + member.net_cents, 0), 0);

  const foreignExpense = await request(`/api/trips/${tripId}/expenses`, {
    method: 'POST',
    token: brunoToken,
    body: {
      concept: 'Entrada en dólares',
      amount: '2,50',
      currency: 'USD',
      exchange_rate: '1200,00',
      payer_id: anaMemberId,
      participant_ids: [anaMemberId, brunoMemberId],
      split_mode: 'manual',
      shares: [
        { member_id: anaMemberId, amount: '3000,00' },
        { member_id: brunoMemberId, amount: '0,00' }
      ]
    }
  });
  assert.equal(foreignExpense.response.status, 201);
  assert.equal(foreignExpense.data.expenses[0].original_amount_cents, 250);
  assert.equal(foreignExpense.data.expenses[0].amount_cents, 300000);
  assert.equal(foreignExpense.data.members.reduce((sum, member) => sum + member.net_cents, 0), 0);

  const parallelExpenses = await Promise.all(Array.from({ length: 5 }, (_, index) =>
    request(`/api/trips/${tripId}/expenses`, {
      method: 'POST',
      token: brunoToken,
      body: {
        concept: `Concurrente ${index + 1}`,
        amount: '1,01',
        currency: 'ARS',
        participant_ids: [anaMemberId, brunoMemberId],
        split_mode: 'equal'
      }
    })
  ));
  assert.ok(parallelExpenses.every((result) => result.response.status === 201));
  const concurrentOverview = await request(`/api/trips/${tripId}`, { token: brunoToken });
  assert.equal(concurrentOverview.data.expenses.length, 7);
  assert.equal(concurrentOverview.data.members.reduce((sum, member) => sum + member.net_cents, 0), 0);
  assert.ok(concurrentOverview.data.expenses.every((expense) =>
    expense.shares.reduce((sum, share) => sum + share.amount_cents, 0) === expense.amount_cents
  ));

  const aiResponse = await request('/api/ai/parse-expense', {
    method: 'POST',
    token: brunoToken,
    body: { text: 'Gasté 4500 pesos en combustible' }
  });
  assert.equal(aiResponse.response.status, 503);
  assert.equal(aiResponse.data.fallback_manual, true);

  const forbiddenDelete = await request(`/api/trips/${tripId}`, {
    method: 'DELETE',
    token: brunoToken
  });
  assert.equal(forbiddenDelete.response.status, 403);
  const preservedTrip = await request(`/api/trips/${tripId}`, { token: anaToken });
  assert.equal(preservedTrip.response.status, 200);

  const deletedTrip = await request(`/api/trips/${tripId}`, {
    method: 'DELETE',
    token: anaToken
  });
  assert.equal(deletedTrip.response.status, 200);
  assert.deepEqual(deletedTrip.data, { status: 'deleted' });
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM trips WHERE id = ?').get(tripId).count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM members WHERE trip_id = ?').get(tripId).count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM expenses WHERE trip_id = ?').get(tripId).count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM expense_shares').get().count, 0);
  const removedTripAccess = await request(`/api/trips/${tripId}`, { token: anaToken });
  assert.equal(removedTripAccess.response.status, 404);

  const logout = await request('/api/auth/logout', { method: 'POST', token: anaToken });
  assert.equal(logout.response.status, 200);
  const revoked = await request('/api/trips', { token: anaToken });
  assert.equal(revoked.response.status, 401);
});
