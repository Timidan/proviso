import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { alerts } from './telegram.ts';

process.env.TELEGRAM_BOT_TOKEN = 'test';
process.env.TELEGRAM_CHAT_ID = '1';
const posts: string[] = [];
let ok = true;
globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
  if (!ok) return Response.json({ ok: false, description: 'down' }, { status: 502 });
  posts.push(JSON.parse(init.body).text); return Response.json({ ok: true });
}) as typeof fetch;

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE verdicts(hash TEXT PRIMARY KEY, prev TEXT, key TEXT UNIQUE, at TEXT, entry TEXT); CREATE TABLE vaults(chain INT, address TEXT, asset TEXT, decimals INT)');
db.prepare('INSERT INTO vaults VALUES(8453, ?, ?, 6)').run('0xv', 'USDC');
const add = (hash: string, e: object) => db.prepare('INSERT INTO verdicts VALUES(?,?,?,?,?)').run(hash, '', hash, '', JSON.stringify(e));
const change = { chainId: 8453, chain: 'Base', vault: { name: 'V', address: '0xV' }, curator: 'C', token: { symbol: 'AAA', address: '0xa' }, tx: '0xt' };
const outside = (at: string) => ({ ...change, at, verdict: 'outside', clause: 'CB-issued wrappers', caps: { IncreaseAbsoluteCap: '5000000000000' }, validFrom: '2099-01-01T00:00:00Z' });

add('old', outside('2026-11-01T00:00:00Z'));
await alerts(db, '2026-11-02T00:00:00Z');
assert.equal(posts.length, 0, 'history is seeded, not posted');

add('new', outside('2026-11-03T00:00:00Z')); // same change, recorded again: the seeded alert covers it
add('other', { ...outside('2026-11-03T00:00:00Z'), tx: '0xu' });
ok = false; await alerts(db, ''); assert.equal(posts.length, 0, 'a failure sends nothing');
ok = true; await alerts(db, ''); await alerts(db, '');
assert.equal(posts.length, 1, 'once per change');
assert.match(posts[0], /AAA is outside the stated text of V \(Base\)\.\n"CB-issued wrappers"\nQueued cap: 5,000,000 USDC\nCurator: C\nCan take effect: 1 Jan 00:00 UTC, in .*\nA queued cap is permission to lend, not an allocation\.\nhttps:\/\/proviso\.timidan\.xyz\/checks\/other$/);

add('o1', { ...change, at: '2026-11-04T00:00:00Z', kind: 'outcome', of: 'new', state: 'can_take_effect' });
add('o2', { ...change, at: '2026-11-05T00:00:00Z', kind: 'outcome', of: 'new', state: 'took_effect' });
await alerts(db, ''); await alerts(db, '');
assert.equal(posts.length, 2, 'one follow-up, none for can_take_effect');
assert.match(posts[1], /^AAA on V \(Base\): the queued cap took effect/);
console.log('telegram checks pass');
