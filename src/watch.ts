import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { vaults, queued, afterWait, logos, type Vault, type Change, type Cap, type AfterWait, type Queue } from './morpho.ts';
import { termsFor, storedTerms, confirmFor, binding, judge, say, RULE_VERSION, type Rule, type Terms } from './rules.ts';
import { changeKey } from './data.ts';
import { alerts } from './telegram.ts';
import { categoriesFor as recordFor, placed as isPlaced, GECKO_NETWORK } from './kite.ts';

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
CREATE TABLE IF NOT EXISTS caps(chain INT, vault TEXT, cap_id TEXT, kind TEXT, token TEXT, token_address TEXT, absolute TEXT, relative TEXT, allocation TEXT, total TEXT, PRIMARY KEY(chain, vault, cap_id));
CREATE TABLE IF NOT EXISTS texts(hash TEXT, chain INT, vault TEXT, first_seen TEXT, text TEXT, PRIMARY KEY(hash, chain, vault));
CREATE TABLE IF NOT EXISTS rules(key TEXT PRIMARY KEY, text_hash TEXT, at TEXT, model TEXT, rules TEXT, dropped TEXT, usage TEXT);
CREATE TABLE IF NOT EXISTS verdicts(hash TEXT PRIMARY KEY, prev TEXT, key TEXT UNIQUE, at TEXT, entry TEXT);
CREATE TABLE IF NOT EXISTS outcomes(verdict TEXT PRIMARY KEY, cap_id TEXT, state TEXT, checked TEXT, cap TEXT);
CREATE TABLE IF NOT EXISTS categories(token TEXT PRIMARY KEY, coin_id TEXT, categories TEXT, at TEXT, payments TEXT, coin TEXT);`);
// The bought CoinGecko reply is kept whole (homepage included) so the issuer-page step doesn't buy it again.
try { db.exec('ALTER TABLE categories ADD COLUMN coin TEXT'); } catch { /* already there */ }
// The vault's total assets beside its caps, so the pages leave out dust by the same rule as the check (aboveDust in morpho.ts).
try { db.exec('ALTER TABLE caps ADD COLUMN total TEXT'); } catch { /* already there */ }

// Append one entry to the hash-linked record, after the current head.
function append(key: string, fields: { at: string; [k: string]: unknown }) {
  const prev = (db.prepare('SELECT hash FROM verdicts ORDER BY rowid DESC LIMIT 1').get() as { hash: string } | undefined)?.hash ?? '';
  const entry = JSON.stringify({ ...fields, prev });
  const hash = sha(entry);
  db.prepare('INSERT INTO verdicts VALUES(?,?,?,?,?)').run(hash, prev, key, fields.at, entry);
  appendFileSync('data/record.jsonl', JSON.stringify({ hash, entry: JSON.parse(entry) }) + '\n');
}

// Terms for one text version (termsFor in rules.ts): this rule version's, else two or three SERV reads, else an earlier version's.
// A text whose reads fail stores nothing, isn't read again this run, keeps its earlier terms and is retried next run.
// ponytail: at most TEXTS_PER_RUN texts read a run. On 11 Nov a text took 7 seconds at the median and 28 at the 90th percentile, with
// 2.1 reads on average, so 8 texts take 1 to 4 minutes of a 15-minute cycle; 150 texts after a new rule version take 19 runs, near 5 hours.
const TEXTS_PER_RUN = 8;
let calls = 0, read = 0;
const failed = new Set<string>();
async function termsOf(text: string, textHash: string): Promise<Terms> {
  const canRead = !!text.trim() && read < TEXTS_PER_RUN && !failed.has(textHash) && storedTerms(db, textHash)?.version !== RULE_VERSION;
  if (canRead) read++;
  const t = await termsFor(db, text, textHash, canRead);
  calls += t.reads;
  if (t.failed) failed.add(textHash);
  if (!t.terms) throw new Error(t.failed ? 'SERV gave fewer than two usable reads' : 'terms not read yet: reads for this run used up');
  return t.terms;
}

let bought = 0;
const placed = (rules: Rule[], chainId: number, address: string) => isPlaced(facts, rules, chainId, address);
// A token's CoinGecko record, bought once through Kite Passport (kite.ts). A failed lookup or purchase stores nothing: the change is judged
// without categories and tried again next run.
async function categoriesFor(chainId: number, address: string, buy = true) {
  const c = await recordFor(db, chainId, address, { buy });
  if (c?.bought) bought++;
  return c;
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
const queues = new Map<string, Queue>();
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
  for (const [id, c] of q.caps) db.prepare('INSERT INTO caps(chain, vault, cap_id, kind, token, token_address, absolute, relative, allocation, total) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(Number(chain), vault, id, c.kind ?? '', c.token?.symbol ?? '', c.token?.address ?? '', c.absolute, c.relative, c.allocation, q.total ?? null);
}
db.exec('COMMIT');

const now = Math.floor(Date.now() / 1000);
const waiting: { v: Vault; c: Change }[] = [];
for (const v of all) for (const c of queues.get(vkey(v.chainId, v.address))?.changes ?? []) if (c.validAt > now) waiting.push({ v, c });
waiting.sort((a, b) => a.c.validAt - b.c.validAt);

// 3. One verdict per queued collateral change still inside its wait, recorded once per text and rule version.
// A change judged with an earlier version's terms is recorded under that version, so the current version's terms record it again once read.
let wrote = 0, known = 0;
const unread = new Set<string>();
for (const { v, c } of waiting) {
  const textHash = sha(v.text);
  if (unread.has(textHash)) continue;
  try {
    const terms = await termsOf(v.text, textHash), rules = terms.rules;
    // A record is bought when the text names a term the facts file can't place the token against. It joins the key, so a later
    // purchase records a new verdict.
    const cats = rules.length ? await categoriesFor(v.chainId, c.token.address, !placed(rules, v.chainId, c.token.address)) : null;
    const parts = [textHash, v.chainId, v.address.toLowerCase(), c.tx, c.token.address.toLowerCase(), terms.version, factsHash];
    if (cats) parts.push(sha(JSON.stringify([cats.list, cats.coinId, cats.symbol, cats.homepage])).slice(0, 12));
    const key = sha(parts.join('|'));
    if (db.prepare('SELECT 1 FROM verdicts WHERE key=?').get(key)) { known++; continue; }
    const call = judge(rules, v.text, c.token, v.chainId, facts, cats?.list, cats && { id: cats.coinId, symbol: cats.symbol, homepage: cats.homepage });
    append(key, { at: new Date().toISOString(), vault: { name: v.name, address: v.address }, curator: v.curator, chain: v.chain, chainId: v.chainId,
      verdict: call.verdict, clause: call.clause, reason: call.reason, statement: say(call, c.token.symbol),
      token: c.token, tx: c.tx, functions: c.functions, caps: c.caps, validFrom: new Date(c.validAt * 1000).toISOString(),
      textHash, ruleVersion: terms.version, facts: factsHash, model: terms.model,
      ...(cats ? { categories: { source: cats.coinId ? 'CoinGecko, bought through Kite Passport' : 'Not listed on CoinGecko', coinId: cats.coinId, list: cats.list, at: cats.at,
        tx: cats.payments[0]?.tx ?? null, ...(cats.name ? { name: cats.name, symbol: cats.symbol, homepage: cats.homepage } : {}) } } : {}) });
    wrote++;
    console.log(`${call.verdict} | ${v.name} | ${c.token.symbol} | valid ${new Date(c.validAt * 1000).toISOString()} | ${c.tx} | ${call.clause || call.reason}`);
  } catch (e) {
    unread.add(textHash);
    console.log(`no verdict | ${v.name} | ${c.token.symbol} | ${(e as Error).message}`);
  }
}

// 3b. Terms for every vault lending against collateral, so the pages can compare what it lends against now, within the run's reads.
// Vaults in the record, or whose stored terms put collateral lent or with a cap in effect outside, are read first; then the largest (vaults() is
// largest first). ponytail: "outside" here skips check.ts's dust and market-cap tests, so a few vaults move up that the check wouldn't hold.
const inRecord = new Set((db.prepare('SELECT entry FROM verdicts').all() as { entry: string }[]).map(r => { const e = JSON.parse(r.entry); return vkey(e.chainId, e.vault.address); }));
const holds = (v: Vault) => {
  const rules = storedTerms(db, sha(v.text))?.rules ?? [];
  return rules.length > 0 && [...(queues.get(vkey(v.chainId, v.address))?.caps.values() ?? [])].some(c => {
    if (c.kind !== 'Collateral' || !c.token || !(Number(c.allocation) > 0 || (Number(c.absolute) > 0 && Number(c.relative) > 0))) return false;
    const row = db.prepare('SELECT coin_id, categories, coin FROM categories WHERE token=?').get(`${v.chainId}:${c.token.address.toLowerCase()}`) as { coin_id: string | null; categories: string; coin: string | null } | undefined;
    const coin = row?.coin_id ? { id: row.coin_id, ...JSON.parse(row.coin ?? '{}') } : null;
    return judge(rules, v.text, c.token, v.chainId, facts, row && JSON.parse(row.categories), coin).verdict === 'outside';
  });
};
const first = new Set(all.filter(v => inRecord.has(vkey(v.chainId, v.address)) || holds(v)));
for (const v of [...all].sort((a, b) => Number(first.has(b)) - Number(first.has(a)))) {
  if (read >= TEXTS_PER_RUN) break;
  const textHash = sha(v.text);
  if (!v.text.trim() || failed.has(textHash) || storedTerms(db, textHash)?.version === RULE_VERSION) continue;
  if (![...(queues.get(vkey(v.chainId, v.address))?.caps.values() ?? [])].some(c => c.kind === 'Collateral' && Number(c.allocation) > 0)) continue;
  try { await termsOf(v.text, textHash); }
  catch (e) { console.log(`no terms | ${v.name} | ${(e as Error).message}`); }
}

// 3c. The record for collateral a vault lends against now or has a cap in effect for, when its text names a term and the facts file
// doesn't place the token. Bought once per token, like a queued token's.
// ponytail: at most 20 lookups a run, so the first runs work through the backlog (about 80 tokens) a few minutes at a time.
let looked = 0;
for (const v of all) {
  if (looked >= 20) break;
  const rules: Rule[] = storedTerms(db, sha(v.text))?.rules ?? [];
  if (!GECKO_NETWORK[v.chainId] || !rules.length) continue;
  for (const c of queues.get(vkey(v.chainId, v.address))?.caps.values() ?? []) {
    const token = c.token?.address?.toLowerCase();
    // ponytail: a cap in effect here skips check.ts's market-cap test, so a few more tokens are bought than strictly needed.
    if (c.kind !== 'Collateral' || !(Number(c.allocation) > 0 || (Number(c.absolute) > 0 && Number(c.relative) > 0)) || !token || placed(rules, v.chainId, token)) continue;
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
// 5. The second pass a go ahead needs (confirmFor in rules.ts), made ahead of time for tracked vaults whose text gives a term, so a
// visitor's check doesn't wait for it. Texts with no term get theirs when a check with a rule first needs it.
// ponytail: CONFIRMS_PER_RUN texts a run, two to four SERV calls each, so about 70 texts take a few hours after a new rule version.
const CONFIRMS_PER_RUN = 6;
let confirmed = 0;
for (const v of all) {
  if (confirmed >= CONFIRMS_PER_RUN) break;
  const hash = sha(v.text), terms = storedTerms(db, hash);
  if (!terms?.rules.length || !binding(terms.rules).length) continue;
  const c = await confirmFor(db, v.text, hash, terms.rules, true).catch(() => ({ confirmed: undefined, reads: 0 }));
  if (!c.reads) continue;
  confirmed++; calls += c.reads;
  console.log(`second pass | ${v.name} | ${!c.confirmed ? 'no two answers agreed' : c.confirmed.safe ? 'clear' : `the text says more: ${c.confirmed.words}`}`);
}
// Vaults read means read: a vault whose queue Morpho didn't return this run isn't counted.
db.prepare('INSERT INTO runs VALUES(?,?)').run(seen, all.filter(v => queues.has(vkey(v.chainId, v.address))).length);
await alerts(db, seen);
console.log(`vaults ${all.length}, new texts ${pinned}, queued changes ${waiting.length}, already recorded ${known}, new verdicts ${wrote}, after the wait ${moved}, texts read ${read}, SERV calls ${calls}, categories bought ${bought}`);
