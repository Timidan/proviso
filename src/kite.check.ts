import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkVault } from './check.ts';
import { RULE_VERSION } from './rules.ts';

// The paid check buys missing CoinGecko records through the same purchase as the watcher. Offline: Morpho and GeckoTerminal answer from
// the stub below, and the purchase is a stub, so nothing is paid.
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const dir = mkdtempSync(join(tmpdir(), 'proviso-kite-'));
const dbPath = join(dir, 'proviso.db');
copyFileSync('data/tokens.json', join(dir, 'tokens.json'));
const db = new DatabaseSync(dbPath);
const text = 'The vault lends only against Bitcoin wrappers.';
db.exec(`CREATE TABLE texts(hash TEXT, chain INT, vault TEXT, first_seen TEXT, text TEXT);
CREATE TABLE rules(key TEXT PRIMARY KEY, text_hash TEXT, at TEXT, model TEXT, rules TEXT, dropped TEXT, usage TEXT);
CREATE TABLE categories(token TEXT PRIMARY KEY, coin_id TEXT, categories TEXT, at TEXT, payments TEXT, coin TEXT);`);
// The terms are already kept, so no model is called.
db.prepare('INSERT INTO rules VALUES(?,?,?,?,?,?,?)').run(sha(`${sha(text)}|${RULE_VERSION}`), sha(text), '2026-11-10T00:00:00Z', 'test',
  JSON.stringify([{ quote: 'Bitcoin wrappers', kind: 'asset_class', asset_class: 'bitcoin wrappers' }]), '[]', 'null');
const rows = () => db.prepare('SELECT token FROM categories ORDER BY token').all().map((r: any) => r.token);

// Four collateral tokens the facts file doesn't know, all lent against.
const tokens = ['a', 'b', 'c', 'd'].map(x => ({ symbol: `T${x.toUpperCase()}`, address: `0x${x.repeat(40)}` }));
const vault = { name: 'Test vault', address: '0x' + '1'.repeat(40), chain: { id: 8453, network: 'Base' }, asset: { symbol: 'USDC', decimals: 6 },
  metadata: { description: text }, curators: { items: [] }, totalAssets: '1000000', adapters: { items: [{ type: 'MorphoMarketV1' }] },
  timelocks: [{ functionName: 'increaseAbsoluteCap', duration: 259200 }, { functionName: 'increaseRelativeCap', duration: 259200 }],
  caps: { items: tokens.map(t => ({ id: t.address, type: 'Collateral', absoluteCap: '1000000', relativeCap: '1000000000000000000', allocation: t.symbol === 'TD' ? '400000' : '100000',
    data: { __typename: 'CollateralCapData', collateralToken: t } })) }, pendingConfigs: { items: [] } };
let lookups = 0;
globalThis.fetch = (async (url: string) => {
  // Morpho gives each list with its count; the stub counts whatever the test has put in the list by then.
  const counted = (l: { items: unknown[] }) => ({ ...l, pageInfo: { countTotal: l.items.length } });
  if (String(url).includes('morpho')) return Response.json({ data: { vaultV2ByAddress: { ...vault, adapters: counted(vault.adapters), caps: counted(vault.caps), pendingConfigs: counted(vault.pendingConfigs) } } });
  lookups++;
  return Response.json({ data: { attributes: { coingecko_coin_id: `coin-${String(url).slice(-1)}` } } });
}) as typeof fetch;
process.env.KPASS_HOME = 'test';
let paid = 0;
const pay = async (url: string) => {
  paid++;
  return { body: { name: url, symbol: 'x', categories: ['Tokenized BTC'] }, payment: { amount: '5000', network: 'eip155:8453', tx: `0x${String(paid).repeat(64)}` } };
};

// A free check never buys.
const free = await checkVault(vault.address, 8453, { allowModel: false, dbPath });
assert.equal(lookups + paid, 0);
assert.deepEqual(rows(), []);
assert.deepEqual(free.purchases, []);

// A paid check buys at most three, stores each, shows each step and lists each purchase. TD has the most lent, so it is bought first.
const first = await checkVault(vault.address, 8453, { allowModel: false, dbPath, pay });
assert.equal(paid, 3);
assert.deepEqual(rows(), [0, 1, 3].map(i => `8453:${tokens[i].address}`));
assert.deepEqual(first.purchases.map(p => [p.token.symbol, p.amount, p.network]), [['TD', '5000', 'eip155:8453'], ['TA', '5000', 'eip155:8453'], ['TB', '5000', 'eip155:8453']]);
assert.equal(first.purchases[0].tx, '0x' + '1'.repeat(64));
const bought = first.steps.filter(s => s.by === 'Kite' && s.label.startsWith('Bought'));
assert.equal(bought.length, 3);
assert.match(bought[0].detail, /bought by this check for \$0\.005/);
assert.ok(first.answer);

// A failed purchase stores nothing, and the check still answers. The three bought before are read, not bought again.
const failing = async () => { paid++; throw new Error('kpass: refused'); };
const second = await checkVault(vault.address, 8453, { allowModel: false, dbPath, pay: failing });
assert.equal(paid, 4);
assert.equal(rows().length, 3);
assert.deepEqual(second.purchases, []);
assert.ok(second.steps.some(s => s.by === 'Kite' && /Not bought/.test(s.detail)));
assert.ok(second.answer);

// AERO with its caps in effect and nothing lent: the vault can lend against it only once the adapter's cap is above zero too.
const aero = { symbol: 'AERO', address: '0x3f5bF3EdAc59d650D8fDf9657a71F2f904A3a4Ee' }, adapterCap = { id: 'adapter', type: 'Adapter', absoluteCap: '1000000', relativeCap: '1000000000000000000', allocation: '0', data: { __typename: 'AdapterCapData' } };
vault.caps.items.push({ id: aero.address, type: 'Collateral', absoluteCap: '1000000', relativeCap: '1000000000000000000', allocation: '0', data: { __typename: 'CollateralCapData', collateralToken: aero } } as any,
  { id: 'market', type: 'MarketV1', absoluteCap: '1000000', relativeCap: '1000000000000000000', allocation: '0', data: { __typename: 'MarketV1CapData', market: { collateralAsset: aero } } } as any, adapterCap as any);
const held = await checkVault(vault.address, 8453, { allowModel: false, dbPath });
assert.equal(held.answer, 'HOLD');
// The first step counts an empty queue, so it says where the hold comes from.
assert.match(held.steps[0].detail, /the hold comes from caps already in effect, not the queue/);
adapterCap.absoluteCap = '0';
assert.deepEqual((await checkVault(vault.address, 8453, { allowModel: false, dbPath })).permitted, []);
db.close();
rmSync(dir, { recursive: true });
console.log('paid-check purchase checks pass');
