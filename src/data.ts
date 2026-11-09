import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Position } from './morpho.ts';
import { judge, RULE_VERSION, type Call, type Facts, type Rule } from './rules.ts';

// Everything the pages show, read in one go. The database is small, so each request loads it whole.

export type VaultMeta = { chain: number; address: string; name: string; curator: string; network: string; asset: string; decimals: number };
export type CapNow = { capId: string; kind: string; token: string; tokenAddress: string; absolute: string; relative: string; allocation: string; logo?: string };
export type TextVersion = { hash: string; firstSeen: string; text: string };
export type Rules = { textHash: string; at: string; model: string; rules: Rule[]; dropped: unknown[]; usage: { total_tokens?: number } | null; current: boolean };
export type Outcome = { hash: string; at: string; state: 'can_take_effect' | 'took_effect' | 'withdrawn'; cap: { absolute: string; relative: string; allocation: string } | null };
export type State = 'waiting' | 'can_take_effect' | 'took_effect' | 'withdrawn';

// One verdict entry from the record, with what has happened to it since.
export type Result = {
  hash: string; prev: string; at: string; vault: { name: string; address: string }; curator: string; chain: string; chainId: number;
  verdict: 'outside' | 'within' | 'no_call'; clause: string; reason: string; statement: string; token: { symbol: string; address: string; logo?: string };
  tx: string; functions: string[]; caps: Record<string, string>; validFrom: string; textHash: string; ruleVersion: number; facts: string; model: string;
  categories?: { source: string; coinId: string | null; list: string[]; at: string; tx?: string | null };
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
  facts: Facts;
  run?: { at: string; vaults: number };                // last good read
};

export const vkey = (chain: number, address: string) => `${chain}|${address.toLowerCase()}`;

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
      caps.set(vkey(c.chain, c.vault), [...(caps.get(vkey(c.chain, c.vault)) ?? []), { capId: c.cap_id, kind: c.kind, token: c.token, tokenAddress: c.token_address, logo: logo(c.chain, c.token_address), absolute: c.absolute, relative: c.relative, allocation: c.allocation }]);
    const categories = new Map<string, string[]>();
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='categories'").get())
      for (const c of db.prepare('SELECT token, categories FROM categories').all() as any[]) categories.set(c.token, JSON.parse(c.categories));
    const facts = JSON.parse(readFileSync(path.replace(/proviso\.db$/, 'tokens.json'), 'utf8'));
    const run = db.prepare('SELECT at, vaults FROM runs ORDER BY rowid DESC LIMIT 1').get() as Snapshot['run'];
    return { entries, results, head: entries.at(-1)?.hash ?? '', vaults, texts, rules, byKey, caps, categories, facts, run };
  } finally { db.close(); }
}

// The extraction a recorded result was decided with: its own rule version's, not a later re-read of the same text.
export const rulesOf = (s: Snapshot, r: Pick<Result, 'textHash' | 'ruleVersion'>) =>
  s.byKey.get(createHash('sha256').update(`${r.textHash}|${r.ruleVersion}`).digest('hex')) ?? s.rules.get(r.textHash);

// Each collateral cap at the last read, compared with the vault's latest text the same way as a queued change.
// It is not recorded: it changes with every read. Categories are the ones the watcher bought for queued tokens.
export type CapResult = CapNow & Call;
export function lentNow(s: Snapshot, chain: number, address: string): CapResult[] {
  const key = vkey(chain, address), text = s.texts.get(key)?.at(-1), rules = text && s.rules.get(text.hash);
  return (s.caps.get(key) ?? []).filter(c => c.kind === 'Collateral' && c.tokenAddress).map(c => ({ ...c, ...(!text ? { verdict: 'no_call', clause: '', reason: 'the vault publishes no text' }
    : !rules?.current ? { verdict: 'no_call', clause: '', reason: 'terms not read yet' }
    : judge(rules.rules, text.text, { address: c.tokenAddress }, chain, s.facts, s.categories.get(`${chain}:${c.tokenAddress.toLowerCase()}`))) } as CapResult));
}

// A wallet's vaults against what Proviso stored: the terms, what still waits, and what is lent outside them. Ones that need a look come first.
// Dust is under one unit of the vault's asset, as on the home page.
export type Holding = Position & { tracked: boolean; rules: Rule[] | null; waiting: Result[]; outside: CapResult[] };
export function holdings(s: Snapshot, held: Position[]): Holding[] {
  const out = held.map(p => {
    const key = vkey(p.vault.chainId, p.vault.address), text = s.texts.get(key)?.at(-1), rules = text && s.rules.get(text.hash);
    return { ...p, tracked: s.vaults.has(key), rules: rules?.current ? rules.rules : null,
      waiting: s.results.filter(r => !r.superseded && vkey(r.chainId, r.vault.address) === key && (r.state === 'waiting' || r.state === 'can_take_effect')),
      outside: lentNow(s, p.vault.chainId, p.vault.address).filter(c => c.verdict === 'outside' && Number(c.allocation) >= 10 ** p.vault.asset.decimals) };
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
