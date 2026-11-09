import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { vaults, queued, afterWait, logos, type Vault, type Change, type Cap, type AfterWait } from './morpho.ts';
import { extract, checkRules, judge, say, MODEL, RULE_VERSION, type Rule } from './rules.ts';
import { changeKey } from './data.ts';
import { alerts } from './telegram.ts';

const MIN_USD = 500_000;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const vkey = (chainId: number, address: string) => `${chainId}|${address.toLowerCase()}`;
const factsFile = readFileSync('data/tokens.json', 'utf8');
const facts = JSON.parse(factsFile);
const factsHash = sha(factsFile).slice(0, 12);

const db = new DatabaseSync('data/proviso.db');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS vaults(chain INT, address TEXT, name TEXT, curator TEXT, network TEXT, asset TEXT, decimals INT, PRIMARY KEY(chain, address));
CREATE TABLE IF NOT EXISTS runs(at TEXT, vaults INT);
CREATE TABLE IF NOT EXISTS caps(chain INT, vault TEXT, cap_id TEXT, kind TEXT, token TEXT, token_address TEXT, absolute TEXT, relative TEXT, allocation TEXT, PRIMARY KEY(chain, vault, cap_id));
CREATE TABLE IF NOT EXISTS texts(hash TEXT, chain INT, vault TEXT, first_seen TEXT, text TEXT, PRIMARY KEY(hash, chain, vault));
CREATE TABLE IF NOT EXISTS rules(key TEXT PRIMARY KEY, text_hash TEXT, at TEXT, model TEXT, rules TEXT, dropped TEXT, usage TEXT);
CREATE TABLE IF NOT EXISTS verdicts(hash TEXT PRIMARY KEY, prev TEXT, key TEXT UNIQUE, at TEXT, entry TEXT);
CREATE TABLE IF NOT EXISTS outcomes(verdict TEXT PRIMARY KEY, cap_id TEXT, state TEXT, checked TEXT, cap TEXT);
CREATE TABLE IF NOT EXISTS categories(token TEXT PRIMARY KEY, coin_id TEXT, categories TEXT, at TEXT, payments TEXT, coin TEXT);`);
// The bought CoinGecko reply is kept whole (homepage included) so the issuer-page step doesn't buy it again.
try { db.exec('ALTER TABLE categories ADD COLUMN coin TEXT'); } catch { /* already there */ }

// Append one entry to the hash-linked record, after the current head.
function append(key: string, fields: { at: string; [k: string]: unknown }) {
  const prev = (db.prepare('SELECT hash FROM verdicts ORDER BY rowid DESC LIMIT 1').get() as { hash: string } | undefined)?.hash ?? '';
  const entry = JSON.stringify({ ...fields, prev });
  const hash = sha(entry);
  db.prepare('INSERT INTO verdicts VALUES(?,?,?,?,?)').run(hash, prev, key, fields.at, entry);
  appendFileSync('data/record.jsonl', JSON.stringify({ hash, entry: JSON.parse(entry) }) + '\n');
}

let calls = 0;
// Rules for one text version: from the table, else one SERV call. A failed call stores nothing and is retried next run.
async function rulesFor(text: string, textHash: string): Promise<Rule[]> {
  const key = sha(`${textHash}|${RULE_VERSION}`);
  const row = db.prepare('SELECT rules FROM rules WHERE key=?').get(key) as { rules: string } | undefined;
  if (row) return JSON.parse(row.rules);
  calls++;
  const { raw, usage } = await extract(text);
  if (raw === null) throw new Error('SERV reply was not JSON');
  const { rules, dropped } = checkRules(raw, text);
  db.prepare('INSERT INTO rules VALUES(?,?,?,?,?,?,?)').run(key, textHash, new Date().toISOString(), MODEL, JSON.stringify(rules), JSON.stringify(dropped), JSON.stringify(usage));
  return rules;
}

// One paid GET through Kite Passport. execFile, not a shell, so the URL is never interpreted.
function pay(url: string) {
  let out: any;
  try {
    out = JSON.parse(execFileSync('kpass', ['session', 'execute', '--url', url, '--method', 'GET', '--idempotency-key', randomUUID(), '--output', 'json'],
      { encoding: 'utf8', timeout: 120_000 }));
  } catch (e: any) {
    // kpass prints its reason as JSON on stdout; the exception message only says the command failed.
    let why: any = {};
    try { why = JSON.parse(e.stdout); } catch { /* not JSON */ }
    throw new Error(`kpass: ${why.error_code ?? why.code ?? ''} ${why.error ?? e.message.split('\n')[0]}`.trim());
  }
  const body = out.x402?.parsed_response_body;
  if (!body) throw new Error(`${new URL(url).host} answered ${out.x402?.status_code ?? '?'}`);
  return { body, payment: { amount: out.payment?.amount, network: out.payment?.network, tx: out.payment?.transaction_hash } };
}

// A token's CoinGecko categories, kept once found. GeckoTerminal's free API gives the token's CoinGecko id; the categories are
// bought from x402atlas through Kite Passport. Only runs where KPASS_HOME is set (the server).
// A failed lookup or purchase stores nothing: the change is judged without categories and tried again next run.
type Categories = { coinId: string | null; list: string[]; at: string; payments: { amount?: string; network?: string; tx?: string }[] };
const GECKO_NETWORK: Record<number, string> = { 1: 'eth', 10: 'optimism', 143: 'monad', 988: 'stable', 999: 'hyperevm', 4217: 'tempo', 4663: 'robinhood',
  5042: 'arc', 8453: 'base', 42161: 'arbitrum', 747474: 'katana' };
let bought = 0;
async function categoriesFor(chainId: number, address: string): Promise<Categories | null> {
  const token = `${chainId}:${address.toLowerCase()}`;
  const row = db.prepare('SELECT coin_id, categories, at, payments FROM categories WHERE token=?').get(token) as Record<string, string> | undefined;
  if (row) return { coinId: row.coin_id, list: JSON.parse(row.categories), at: row.at, payments: JSON.parse(row.payments) };
  if (!process.env.KPASS_HOME || !GECKO_NETWORK[chainId]) return null;
  try {
    // A 404 means GeckoTerminal doesn't know the token, so it isn't listed; any other failure is retried next run.
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${GECKO_NETWORK[chainId]}/tokens/${address}`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok && r.status !== 404) throw new Error(`GeckoTerminal ${r.status}`);
    const coinId: string | null = r.ok ? (await r.json() as any).data?.attributes?.coingecko_coin_id ?? null : null;
    const coin = coinId ? pay(`https://coingecko.use.x402atlas.com/coin?id=${encodeURIComponent(coinId)}`) : null;
    const c: Categories = { coinId, list: coin?.body.categories ?? [], at: new Date().toISOString(), payments: coin ? [coin.payment] : [] };
    db.prepare('INSERT INTO categories(token, coin_id, categories, at, payments, coin) VALUES(?,?,?,?,?,?)')
      .run(token, c.coinId, JSON.stringify(c.list), c.at, JSON.stringify(c.payments), coin ? JSON.stringify(coin.body) : null);
    if (coin) bought++;
    console.log(`categories | ${token} | ${coinId ?? 'not on CoinGecko, nothing bought'} | ${c.list.join(', ')} | paid ${JSON.stringify(c.payments)}`);
    return c;
  } catch (e) {
    console.log(`categories not bought | ${token} | ${(e as Error).message.split('\n')[0]}`);
    return null;
  }
}

// 1. Pin every text we see, once per version.
const all = await vaults(MIN_USD);
const seen = new Date().toISOString();
let pinned = 0;
for (const v of all) {
  db.prepare('INSERT OR REPLACE INTO vaults VALUES(?,?,?,?,?,?,?)').run(v.chainId, v.address.toLowerCase(), v.name, v.curator, v.chain, v.asset.symbol, v.asset.decimals);
  const hash = sha(v.text);
  if (db.prepare('INSERT OR IGNORE INTO texts VALUES(?,?,?,?,?)').run(hash, v.chainId, v.address, seen, v.text).changes) {
    appendFileSync('data/texts.jsonl', JSON.stringify({ hash, chainId: v.chainId, vault: v.address, name: v.name, firstSeen: seen, text: v.text }) + '\n');
    pinned++;
  }
}

// 2. Read every queue, four at a time: the vaults with a text, and any vault already in the record.
const targets = new Map<string, { address: string; chainId: number; name?: string }>(all.map(v => [vkey(v.chainId, v.address), v]));
for (const { entry } of db.prepare('SELECT entry FROM verdicts').all() as { entry: string }[]) {
  const e = JSON.parse(entry);
  if (!targets.has(vkey(e.chainId, e.vault.address))) targets.set(vkey(e.chainId, e.vault.address), { address: e.vault.address, chainId: e.chainId, name: e.vault.name });
}
const list = [...targets.values()];
const queues = new Map<string, { changes: Change[]; caps: Map<string, Cap> }>();
for (let i = 0; i < list.length; i += 4) {
  await Promise.all(list.slice(i, i + 4).map(async v => {
    try { queues.set(vkey(v.chainId, v.address), await queued(v)); }
    catch (e) { console.log(`queue unreadable | ${v.name ?? v.address} | ${(e as Error).message}`); }
  }));
}
// Token logos for the pages, once per token: collateral in any cap read this run, and every recorded token. Empty means none.
db.exec('CREATE TABLE IF NOT EXISTS logos(token TEXT PRIMARY KEY, url TEXT)');
{
  const tokens = new Map<string, string>();
  for (const [k, q] of queues) for (const c of q.caps.values()) if (c.token?.address) tokens.set(`${k.split('|')[0]}:${c.token.address.toLowerCase()}`, c.token.address);
  for (const { entry } of db.prepare('SELECT entry FROM verdicts').all() as { entry: string }[]) { const e = JSON.parse(entry); if (e.token?.address) tokens.set(`${e.chainId}:${e.token.address.toLowerCase()}`, e.token.address); }
  const unseen = [...tokens].filter(([key]) => !db.prepare('SELECT 1 FROM logos WHERE token=?').get(key));
  if (unseen.length) try {
    const found = await logos(unseen.map(([, a]) => a));
    for (const [key] of unseen) db.prepare('INSERT OR REPLACE INTO logos VALUES(?,?)').run(key, found.get(key) ?? '');
  } catch (e) { console.log(`logos not read | ${(e as Error).message.split('\n')[0]}`); }
}

// Each vault's caps as read this run, for the vault pages. A vault no longer read keeps none.
db.exec('BEGIN');
for (const c of db.prepare('SELECT DISTINCT chain, vault FROM caps').all() as { chain: number; vault: string }[])
  if (!targets.has(vkey(c.chain, c.vault))) db.prepare('DELETE FROM caps WHERE chain=? AND vault=?').run(c.chain, c.vault);
for (const [k, q] of queues) {
  const [chain, vault] = k.split('|');
  db.prepare('DELETE FROM caps WHERE chain=? AND vault=?').run(Number(chain), vault);
  for (const [id, c] of q.caps) db.prepare('INSERT INTO caps VALUES(?,?,?,?,?,?,?,?,?)')
    .run(Number(chain), vault, id, c.kind ?? '', c.token?.symbol ?? '', c.token?.address ?? '', c.absolute, c.relative, c.allocation);
}
db.exec('COMMIT');

const now = Math.floor(Date.now() / 1000);
const waiting: { v: Vault; c: Change }[] = [];
for (const v of all) for (const c of queues.get(vkey(v.chainId, v.address))?.changes ?? []) if (c.validAt > now) waiting.push({ v, c });
waiting.sort((a, b) => a.c.validAt - b.c.validAt);

// 3. One verdict per queued collateral change still inside its wait, recorded once per text and rule version.
let wrote = 0, known = 0;
const failed = new Set<string>();
for (const { v, c } of waiting) {
  const textHash = sha(v.text);
  if (failed.has(textHash)) continue;
  try {
    const rules = await rulesFor(v.text, textHash);
    // Categories are bought only when the text names an asset class. They join the key, so a later purchase records a new verdict.
    const cats = rules.some(r => r.kind === 'asset_class') ? await categoriesFor(v.chainId, c.token.address) : null;
    const parts = [textHash, v.chainId, v.address.toLowerCase(), c.tx, c.token.address.toLowerCase(), RULE_VERSION, factsHash];
    if (cats) parts.push(sha(JSON.stringify(cats.list)).slice(0, 12));
    const key = sha(parts.join('|'));
    if (db.prepare('SELECT 1 FROM verdicts WHERE key=?').get(key)) { known++; continue; }
    const call = judge(rules, v.text, c.token, v.chainId, facts, cats?.list);
    append(key, { at: new Date().toISOString(), vault: { name: v.name, address: v.address }, curator: v.curator, chain: v.chain, chainId: v.chainId,
      verdict: call.verdict, clause: call.clause, reason: call.reason, statement: say(call, c.token.symbol),
      token: c.token, tx: c.tx, functions: c.functions, caps: c.caps, validFrom: new Date(c.validAt * 1000).toISOString(),
      textHash, ruleVersion: RULE_VERSION, facts: factsHash, model: MODEL,
      ...(cats ? { categories: { source: cats.coinId ? 'CoinGecko, bought through Kite Passport' : 'Not listed on CoinGecko', coinId: cats.coinId, list: cats.list, at: cats.at,
        tx: cats.payments[0]?.tx ?? null } } : {}) });
    wrote++;
    console.log(`${call.verdict} | ${v.name} | ${c.token.symbol} | valid ${new Date(c.validAt * 1000).toISOString()} | ${c.tx} | ${call.clause || call.reason}`);
  } catch (e) {
    failed.add(textHash);
    console.log(`no verdict | ${v.name} | ${c.token.symbol} | ${(e as Error).message}`);
  }
}

// 3b. Terms for every vault lending against collateral, so the pages can compare what it lends against now.
// ponytail: at most 20 new texts a run, so the first run after a new rule version doesn't hold up the 15-minute cycle.
let termed = 0;
for (const v of all) {
  if (termed >= 20) break;
  const textHash = sha(v.text);
  if (failed.has(textHash) || db.prepare('SELECT 1 FROM rules WHERE key=?').get(sha(`${textHash}|${RULE_VERSION}`))) continue;
  if (![...(queues.get(vkey(v.chainId, v.address))?.caps.values() ?? [])].some(c => c.kind === 'Collateral' && Number(c.allocation) > 0)) continue;
  try { await rulesFor(v.text, textHash); termed++; }
  catch (e) { failed.add(textHash); console.log(`no terms | ${v.name} | ${(e as Error).message}`); }
}

// 3c. Categories for collateral a vault lends against now, when its text names an asset class and the facts file doesn't give the
// token's class. Bought once per token, like a queued token's.
// ponytail: at most 20 lookups a run, so the first runs work through the backlog (about 80 tokens) a few minutes at a time.
let looked = 0;
for (const v of all) {
  if (looked >= 20) break;
  const row = db.prepare('SELECT rules FROM rules WHERE key=?').get(sha(`${sha(v.text)}|${RULE_VERSION}`)) as { rules: string } | undefined;
  if (!GECKO_NETWORK[v.chainId] || !row || !(JSON.parse(row.rules) as Rule[]).some(r => r.kind === 'asset_class')) continue;
  for (const c of queues.get(vkey(v.chainId, v.address))?.caps.values() ?? []) {
    const token = c.token?.address?.toLowerCase();
    if (c.kind !== 'Collateral' || !(Number(c.allocation) > 0) || !token || facts.tokens[`${v.chainId}:${token}`]?.class) continue;
    if (db.prepare('SELECT 1 FROM categories WHERE token=?').get(`${v.chainId}:${token}`) || looked >= 20) continue;
    looked++;
    await categoriesFor(v.chainId, token);
    await new Promise(r => setTimeout(r, 6000)); // GeckoTerminal's free API answered 429 to half the lookups at 3 s apart
  }
}

// 4. What happened after the wait. Waiting is implied by the verdict; each later state is added to the record once.
// Only the newest check of each queued change is followed, so a change recorded again doesn't get its outcome twice.
let moved = 0;
const recorded = (db.prepare('SELECT hash, entry FROM verdicts ORDER BY rowid').all() as { hash: string; entry: string }[]).map(r => ({ hash: r.hash, e: JSON.parse(r.entry) }));
const newest = new Map(recorded.filter(r => r.e.kind !== 'outcome').map(r => [changeKey(r.e), r.hash]));
for (const r of recorded) {
  const e = r.e;
  if (e.kind === 'outcome' || newest.get(changeKey(e)) !== r.hash) continue;
  const last = db.prepare('SELECT cap_id, state FROM outcomes WHERE verdict=?').get(r.hash) as { cap_id: string; state: AfterWait } | undefined;
  if (last?.state === 'took_effect' || last?.state === 'withdrawn') continue;
  const q = queues.get(vkey(e.chainId, e.vault.address));
  if (!q) continue;
  const pending = q.changes.find(c => c.tx === e.tx && c.token.address.toLowerCase() === e.token.address.toLowerCase());
  const capId = pending?.capId ?? last?.cap_id;
  if (!capId) { console.log(`after the wait unknown | ${e.vault.name} | ${e.token.symbol} | left the queue before its cap was seen`); continue; }
  const cap = q.caps.get(capId);
  const state = afterWait(pending, cap, e.caps, now);
  const key = sha(`${r.hash}|${state}`);
  if (state !== 'waiting' && !db.prepare('SELECT 1 FROM verdicts WHERE key=?').get(key)) {
    append(key, { at: new Date().toISOString(), kind: 'outcome', of: r.hash, vault: e.vault, curator: e.curator, chain: e.chain, chainId: e.chainId,
      token: e.token, tx: e.tx, validFrom: e.validFrom, state, cap: cap ?? null });
    moved++;
    console.log(`${state} | ${e.vault.name} | ${e.token.symbol} | ${cap ? `cap ${cap.absolute}, lent ${cap.allocation}` : 'no cap'}`);
  }
  db.prepare('INSERT INTO outcomes VALUES(?,?,?,?,?) ON CONFLICT(verdict) DO UPDATE SET cap_id=excluded.cap_id, state=excluded.state, checked=excluded.checked, cap=excluded.cap')
    .run(r.hash, capId, state, new Date().toISOString(), JSON.stringify(cap ?? null));
}
db.prepare('INSERT INTO runs VALUES(?,?)').run(seen, all.length);
await alerts(db, seen);
console.log(`vaults ${all.length}, new texts ${pinned}, queued changes ${waiting.length}, already recorded ${known}, new verdicts ${wrote}, after the wait ${moved}, SERV calls ${calls}, categories bought ${bought}`);
