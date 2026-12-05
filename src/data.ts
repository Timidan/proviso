import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { aboveDust, type Position } from './morpho.ts';
import { judge, RULE_VERSION, type Call, type Coin, type Facts, type Rule } from './rules.ts';

// Everything the pages show, read in one go. The database is small, so each request loads it whole.

export type VaultMeta = { chain: number; address: string; name: string; curator: string; network: string; asset: string; decimals: number };
export type CapNow = { capId: string; kind: string; token: string; tokenAddress: string; absolute: string; relative: string; allocation: string; total?: string | null; logo?: string };
export type TextVersion = { hash: string; firstSeen: string; text: string };
export type Rules = { textHash: string; at: string; model: string; rules: Rule[]; dropped: unknown[]; usage: { total_tokens?: number } | null; current: boolean };
export type Outcome = { hash: string; at: string; state: 'can_take_effect' | 'took_effect' | 'withdrawn'; cap: { absolute: string; relative: string; allocation: string } | null };
export type State = 'waiting' | 'can_take_effect' | 'took_effect' | 'withdrawn';

// One verdict entry from the record, with what has happened to it since.
export type Result = {
  hash: string; prev: string; at: string; vault: { name: string; address: string }; curator: string; chain: string; chainId: number;
  verdict: 'outside' | 'within' | 'no_call'; clause: string; reason: string; statement: string; token: { symbol: string; address: string; logo?: string };
  tx: string; functions: string[]; caps: Record<string, string>; validFrom: string; textHash: string; ruleVersion: number; facts: string; model: string;
  categories?: { source: string; coinId: string | null; list: string[]; at: string; tx?: string | null; name?: string; symbol?: string; homepage?: string };
  state: State; capNow: Outcome['cap']; outcomes: Outcome[]; meta?: VaultMeta;
  superseded: boolean;                                 // a newer check of the same queued change exists
};

// One queued change: a vault's queue transaction for one token. A new rule version, facts file or category purchase
// records it again; the newest check is the current one, and older ones stay in the history.
export const changeKey = (e: { chainId: number; vault: { address: string }; tx: string; token: { address: string } }) =>
  `${e.chainId}|${e.vault.address.toLowerCase()}|${e.tx}|${e.token.address.toLowerCase()}`;

export type Snapshot = {
  entries: { hash: string; entry: any }[];            // the whole record, in chain order
  results: Result[];                                   // verdicts only, in chain order
  head: string;
  vaults: Map<string, VaultMeta>;                      // key: vkey(chain, address)
  texts: Map<string, TextVersion[]>;                   // key: vkey(chain, address), oldest first
  rules: Map<string, Rules>;                           // key: text hash, latest extraction
  byKey: Map<string, Rules>;                           // key: sha256(text hash|rule version), every extraction
  caps: Map<string, CapNow[]>;                         // key: vkey(chain, address)
  categories: Map<string, string[]>;                   // key: chain:token address, bought by the watcher
  coins: Map<string, Coin>;                            // the same records' CoinGecko id, symbol and homepage
  facts: Facts;
  run?: { at: string; vaults: number };                // last good read
};

export const vkey = (chain: number, address: string) => `${chain}|${address.toLowerCase()}`;

// Every chain the watcher tracks a vault on, by id, with Morpho's name for it. A vault is named the same way at every entry point:
// "chain" (a name or an id) and "address"; "chainId" and "vault" are the older spellings and still accepted.
export const CHAINS: Record<number, string> = { 1: 'Ethereum', 10: 'OP Mainnet', 143: 'Monad', 988: 'Stable', 999: 'HyperEVM', 4217: 'Tempo Mainnet',
  4663: 'Robinhood Chain', 5042: 'Arc', 8453: 'Base', 42161: 'Arbitrum One', 747474: 'Katana' };
// The short names people type, on every route, beside Morpho's own.
const SHORT_NAMES: Record<string, number> = { eth: 1, mainnet: 1, 'ethereum mainnet': 1, op: 10, optimism: 10, 'monad mainnet': 143, 'stable mainnet': 988,
  hyperliquid: 999, 'hyper evm': 999, tempo: 4217, robinhood: 4663, 'arc mainnet': 5042, 'base mainnet': 8453, arbitrum: 42161, arb: 42161, 'katana mainnet': 747474 };
export const chainOf = (x: unknown): number | undefined => {
  const s = String(x ?? '').trim().toLowerCase().replace(/\s+/g, ' '), id = Number(s);
  return CHAINS[id] && s ? id : (Object.hasOwn(SHORT_NAMES, s) ? SHORT_NAMES[s] : Number(Object.entries(CHAINS).find(([, name]) => name.toLowerCase() === s)?.[0]) || undefined);
};
export const TARGET_ERROR = `Send "chain": ${Object.entries(CHAINS).map(([id, name]) => `${name.toLowerCase()} or ${id}`).join(', ')}; and "address": the vault's full 0x address (40 hex characters).`;
// Checked before anything reaches Morpho or a payment is asked for, so a wrong argument fails at once and says what is expected.
export function target(args: any): { address: string; chainId: number } {
  const address = String(args?.address ?? args?.vault ?? ''), chainId = chainOf(args?.chain ?? args?.chainId);
  if (!chainId || !/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error(TARGET_ERROR);
  return { address, chainId };
}

export function load(path = 'data/proviso.db'): Snapshot {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const all = db.prepare('SELECT hash, entry FROM verdicts ORDER BY rowid').all() as { hash: string; entry: string }[];
    const entries = all.map(r => ({ hash: r.hash, entry: JSON.parse(r.entry) }));
    const states = new Map((db.prepare('SELECT verdict, state, cap FROM outcomes').all() as any[]).map(o => [o.verdict, { state: o.state as State, cap: JSON.parse(o.cap ?? 'null') }]));
    const vaults = new Map((db.prepare('SELECT * FROM vaults').all() as any[]).map(v => [vkey(v.chain, v.address), v as VaultMeta]));
    const outcomes = new Map<string, Outcome[]>();
    for (const { hash, entry: e } of entries) if (e.kind === 'outcome')
      outcomes.set(e.of, [...(outcomes.get(e.of) ?? []), { hash, at: e.at, state: e.state, cap: e.cap }]);
    // Token logos the watcher found on Morpho, keyed chain:address.
    const logos = new Map<string, string>();
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='logos'").get())
      for (const l of db.prepare("SELECT token, url FROM logos WHERE url <> ''").all() as any[]) logos.set(l.token, l.url);
    const logo = (chain: number, address?: string) => address ? logos.get(`${chain}:${address.toLowerCase()}`) : undefined;
    const checks = entries.filter(r => r.entry.kind !== 'outcome');
    const newest = new Map(checks.map(({ hash, entry }) => [changeKey(entry), hash]));
    const results: Result[] = checks.map(({ hash, entry: e }) => {
      const s = states.get(hash);
      return { ...e, token: { ...e.token, logo: logo(e.chainId, e.token?.address) }, hash, state: s?.state ?? (Date.parse(e.validFrom) > Date.now() ? 'waiting' : 'can_take_effect'), capNow: s?.cap ?? null,
        outcomes: outcomes.get(hash) ?? [], meta: vaults.get(vkey(e.chainId, e.vault.address)), superseded: newest.get(changeKey(e)) !== hash };
    });
    const texts = new Map<string, TextVersion[]>();
    for (const t of db.prepare('SELECT hash, chain, vault, first_seen, text FROM texts ORDER BY first_seen').all() as any[])
      texts.set(vkey(t.chain, t.vault), [...(texts.get(vkey(t.chain, t.vault)) ?? []), { hash: t.hash, firstSeen: t.first_seen, text: t.text }]);
    const rules = new Map<string, Rules>(), byKey = new Map<string, Rules>();
    for (const r of db.prepare('SELECT key, text_hash, at, model, rules, dropped, usage FROM rules ORDER BY at').all() as any[]) {
      const x = { textHash: r.text_hash, at: r.at, model: r.model, rules: JSON.parse(r.rules), dropped: JSON.parse(r.dropped ?? '[]'), usage: JSON.parse(r.usage ?? 'null'),
        current: r.key === createHash('sha256').update(`${r.text_hash}|${RULE_VERSION}`).digest('hex') };
      rules.set(r.text_hash, x); byKey.set(r.key, x);
    }
    const caps = new Map<string, CapNow[]>();
    const hasCaps = db.prepare("SELECT 1 FROM sqlite_master WHERE name='caps'").get();
    if (hasCaps) for (const c of db.prepare('SELECT * FROM caps').all() as any[])
      caps.set(vkey(c.chain, c.vault), [...(caps.get(vkey(c.chain, c.vault)) ?? []), { capId: c.cap_id, kind: c.kind, token: c.token, tokenAddress: c.token_address, logo: logo(c.chain, c.token_address), absolute: c.absolute, relative: c.relative, allocation: c.allocation, total: c.total }]);
    const categories = new Map<string, string[]>(), coins = new Map<string, Coin>();
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='categories'").get())
      for (const c of db.prepare('SELECT token, coin_id, categories, coin FROM categories').all() as any[]) {
        categories.set(c.token, JSON.parse(c.categories));
        const coin = JSON.parse(c.coin ?? '{}');
        if (c.coin_id) coins.set(c.token, { id: c.coin_id, symbol: coin.symbol, homepage: coin.homepage });
      }
    const facts = JSON.parse(readFileSync(path.replace(/proviso\.db$/, 'tokens.json'), 'utf8'));
    const run = db.prepare('SELECT at, vaults FROM runs ORDER BY rowid DESC LIMIT 1').get() as Snapshot['run'];
    return { entries, results, head: entries.at(-1)?.hash ?? '', vaults, texts, rules, byKey, caps, categories, coins, facts, run };
  } finally { db.close(); }
}

// The extraction a recorded result was decided with: its own rule version's, not a later re-read of the same text.
export const rulesOf = (s: Snapshot, r: Pick<Result, 'textHash' | 'ruleVersion'>) =>
  s.byKey.get(createHash('sha256').update(`${r.textHash}|${r.ruleVersion}`).digest('hex')) ?? s.rules.get(r.textHash);

// Each collateral cap at the last read, compared with the vault's latest text the same way as a queued change.
// It is not recorded: it changes with every read. Categories are the ones the watcher bought for queued tokens.
// The newest terms stored for the text are used, an earlier rule version's until the current one has read it: "not read yet" means no version has.
export type CapResult = CapNow & Call;
export function lentNow(s: Snapshot, chain: number, address: string): CapResult[] {
  const key = vkey(chain, address), text = s.texts.get(key)?.at(-1), rules = text && s.rules.get(text.hash);
  return (s.caps.get(key) ?? []).filter(c => c.kind === 'Collateral' && c.tokenAddress).map(c => ({ ...c, ...(!text ? { verdict: 'no_call', clause: '', reason: 'the vault publishes no text' }
    : !rules ? { verdict: 'no_call', clause: '', reason: 'terms not read yet' }
    : judge(rules.rules, text.text, { address: c.tokenAddress, symbol: c.token }, chain, s.facts, s.categories.get(`${chain}:${c.tokenAddress.toLowerCase()}`), s.coins.get(`${chain}:${c.tokenAddress.toLowerCase()}`))) } as CapResult));
}

// Money lent against collateral outside a vault's own text at the last read, the most money first.
export const lentOutsideNow = (s: Snapshot) => [...s.vaults.values()].flatMap(v => lentNow(s, v.chain, v.address).filter(c => c.verdict === 'outside' && aboveDust(c.allocation, c.total)).map(c => ({ v, c })))
  .sort((a, b) => Number(b.c.allocation) / 10 ** b.v.decimals - Number(a.c.allocation) / 10 ** a.v.decimals);

// A wallet's vaults against what Proviso stored: the terms, what still waits, and what is lent outside them. Ones that need a look come first.
// Dust is left out by the check's rule (aboveDust in morpho.ts), against the vault's total assets at the last read.
export type Holding = Position & { tracked: boolean; rules: Rule[] | null; waiting: Result[]; outside: CapResult[] };
export function holdings(s: Snapshot, held: Position[]): Holding[] {
  const out = held.map(p => {
    const key = vkey(p.vault.chainId, p.vault.address), text = s.texts.get(key)?.at(-1), rules = text && s.rules.get(text.hash);
    return { ...p, tracked: s.vaults.has(key), rules: rules ? rules.rules : null,
      waiting: s.results.filter(r => !r.superseded && vkey(r.chainId, r.vault.address) === key && (r.state === 'waiting' || r.state === 'can_take_effect')),
      outside: lentNow(s, p.vault.chainId, p.vault.address).filter(c => c.verdict === 'outside' && aboveDust(c.allocation, c.total)) };
  });
  const need = (h: Holding) => h.waiting.length + h.outside.length > 0;
  return out.sort((a, b) => Number(need(b)) - Number(need(a)) || (b.usd ?? 0) - (a.usd ?? 0));
}

// Look-alike letters folded to Latin, so "K3" finds "К3" (Cyrillic К) and the reverse.
const LOOKALIKE: Record<string, string> = { 'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'α': 'a', 'ο': 'o', 'ρ': 'p', 'κ': 'k', 'ν': 'v', 'τ': 't' };
export const fold = (s: string) => [...s.normalize('NFKC').toLowerCase()].map(c => LOOKALIKE[c] ?? c).join('').replace(/\s+/g, ' ').trim();

// Vaults whose name or address matches the query, best match first.
export function search(snap: Snapshot, q: string): VaultMeta[] {
  const f = fold(q);
  if (!f) return [];
  const all = [...snap.vaults.values()];
  if (/^0x[0-9a-f]{40}$/.test(f)) return all.filter(v => v.address.toLowerCase() === f);
  return all.filter(v => fold(v.name).includes(f)).sort((a, b) => Number(fold(b.name).startsWith(f)) - Number(fold(a.name).startsWith(f)) || a.name.length - b.name.length);
}

// Public numbers for GET /api/stats, counted from the database as it stands. Paid checks are not stored, so they are not counted.
// Free use ends here (the owner's decision, 11 Nov 2026). From this moment a live check asked by an agent through the MCP tools is
// paid at POST /api/check; the check on the web page stays free for people.
export const FREE_UNTIL = '2026-11-25T00:00:00Z';
// PROVISO_NOW moves the clock for the date comparison only, so the check scripts and a local server can test both sides of the date.
export const freeNow = () => (process.env.PROVISO_NOW ? Date.parse(process.env.PROVISO_NOW) : Date.now()) < Date.parse(FREE_UNTIL);

// lentOutsideNow comes from the last read, not the record: a judge can set each line beside Morpho's own page for that vault.
export function stats(path = 'data/proviso.db', s?: Snapshot) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const one = (sql: string) => db.prepare(sql).get() as any, all = (sql: string) => db.prepare(sql).all() as any[];
    const last = one('SELECT at, vaults FROM runs ORDER BY rowid DESC LIMIT 1'), runs = one('SELECT count(*) n, min(at) first FROM runs');
    const byResult = Object.fromEntries(all("SELECT json_extract(entry, '$.verdict') v, count(*) n FROM verdicts WHERE json_extract(entry, '$.kind') IS NOT 'outcome' GROUP BY v").map(r => [r.v, r.n]));
    const paid = all("SELECT json_extract(p.value, '$.amount') amount, json_extract(p.value, '$.network') network, json_extract(p.value, '$.tx') tx FROM categories, json_each(categories.payments) p");
    // Holds at the last read, with no rule: money lent outside a vault's text (lentOutsideNow), and limits in effect for tokens outside
    // it with nothing lent. The same test as a live check: the collateral's, a market's and the adapter's limit all above zero.
    const live = (c: { absolute: string; relative: string }) => Number(c.absolute) > 0 && Number(c.relative) > 0;
    const limitsOutsideNow = !s ? [] : [...s.vaults.values()].flatMap(v => { const caps = s.caps.get(vkey(v.chain, v.address)) ?? [];
      return lentNow(s, v.chain, v.address).filter(c => c.verdict === 'outside' && !aboveDust(c.allocation, c.total) && live(c) && caps.some(a => a.kind === 'Adapter' && live(a))
        && caps.some(m => m.kind === 'MarketV1' && live(m) && m.tokenAddress?.toLowerCase() === c.tokenAddress.toLowerCase()))
        .map(c => ({ vault: v.name, network: v.network, address: v.address, collateral: c.token, lent: 0, statedTerm: c.clause })); });
    const passed = db.prepare("SELECT 1 FROM sqlite_master WHERE name='confirms'").get() ? one('SELECT count(*) n, coalesce(sum(safe), 0) clear FROM confirms') : { n: 0, clear: 0 };
    return {
      limitsOutsideNow, secondPass: { readingsChecked: passed.n, clear: passed.clear, saysMore: passed.n - passed.clear },
      lentOutsideNow: s ? lentOutsideNow(s).map(({ v, c }) => ({ vault: v.name, network: v.network, address: v.address, collateral: c.token, lent: Math.round(Number(c.allocation) / 10 ** v.decimals), asset: v.asset,
        percentOfVault: c.total ? +(Number(c.allocation) / Number(c.total) * 100).toFixed(1) : null, statedTerm: c.clause })) : [],
      lastRun: last ? { at: last.at, vaultsRead: last.vaults } : null, runs: runs.n, firstRun: runs.first,
      record: { entries: one('SELECT count(*) n FROM verdicts').n, results: { outside: byResult.outside ?? 0, within: byResult.within ?? 0, noCall: byResult.no_call ?? 0 },
        head: one('SELECT hash FROM verdicts ORDER BY rowid DESC LIMIT 1')?.hash ?? '' },
      servExtractions: { count: one('SELECT count(*) n FROM rules').n, byModel: Object.fromEntries(all('SELECT model, count(*) n FROM rules GROUP BY model').map(r => [r.model, r.n])),
        totalTokens: one("SELECT coalesce(sum(json_extract(usage, '$.total_tokens')), 0) n FROM rules").n },
      kitePurchases: { count: paid.length, paidUsdc: paid.reduce((t, p) => t + Number(p.amount ?? 0), 0) / 1e6, settlements: paid.map(p => ({ network: p.network, tx: p.tx })) },
    };
  } finally { db.close(); }
}

// The downloadable record is read here too, so page routes never open data files.
export function recordFile() { return readFileSync('data/record.jsonl'); }

// The record stores the deadline, not the queue transaction's time. Two read-only
// RPC calls recover its block timestamp. Failure leaves a named unavailable state.
const RPC: Record<number, string> = { 8453: 'https://mainnet.base.org', 1: 'https://ethereum-rpc.publicnode.com', 747474: 'https://rpc.katana.network' };
const txTimes = new Map<string, { at: number; value: string | null }>();
export async function queuedTime(chain: number, tx: string): Promise<string | null> {
  if (!RPC[chain] || !/^0x[0-9a-f]{64}$/i.test(tx)) return null;
  const key = `${chain}|${tx}`, cached = txTimes.get(key);
  if (cached && (cached.value || Date.now() - cached.at < 60_000)) return cached.value;
  let value: string | null = null;
  try {
    const rpc = async (method: string, params: unknown[]) => {
      const response = await fetch(RPC[chain], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error('RPC unavailable');
      return (await response.json() as { result?: any }).result;
    };
    const transaction = await rpc('eth_getTransactionByHash', [tx]);
    if (transaction?.blockNumber) {
      const block = await rpc('eth_getBlockByNumber', [transaction.blockNumber, false]);
      if (/^0x[0-9a-f]+$/i.test(block?.timestamp)) value = new Date(Number(BigInt(block.timestamp)) * 1000).toISOString();
    }
  } catch { /* A missing timestamp never prevents reading the recorded check. */ }
  txTimes.set(key, { at: Date.now(), value });
  return value;
}
