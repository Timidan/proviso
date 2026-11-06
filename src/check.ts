import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { vault as readVault, queued, type Vault } from './morpho.ts';
import { extract, checkRules, judge, say, MODEL, RULE_VERSION, type Rule, type Call } from './rules.ts';

// A live check of one vault: the same steps as the watcher, run now, with each step reported.
// It writes nothing to the record; the watcher records vaults it tracks within 15 minutes.
// The only write is the terms cache, so a text is never sent to SERV twice.

export type Step = { label: string; by: 'Code' | 'SERV' | 'Kite'; detail: string };
export type LiveResult = Call & { statement: string; token: { symbol: string; address: string }; tx: string; caps: Record<string, string>;
  validFrom: string; state: 'waiting' | 'can_take_effect' };
export type LentResult = Call & { token: { symbol: string; address: string }; allocation: string };
export type LiveCheck = { at: string; vault: Vault | null; textHash: string; pinnedAt: string | null; model: string; ruleVersion: number;
  steps: Step[]; results: LiveResult[]; lent: LentResult[]; modelCalls: number };

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export async function checkVault(address: string, chainId: number, { allowModel = true, dbPath = 'data/proviso.db' } = {}): Promise<LiveCheck> {
  const at = new Date().toISOString();
  const out: LiveCheck = { at, vault: null, textHash: '', pinnedAt: null, model: MODEL, ruleVersion: RULE_VERSION, steps: [], results: [], lent: [], modelCalls: 0 };
  const v = await readVault(address, chainId);
  if (!v) { out.steps.push({ label: 'Read the vault from Morpho', by: 'Code', detail: 'No Morpho Vault V2 at this address on this chain' }); return out; }
  out.vault = v;
  const { changes, caps } = await queued(v);
  const now = Math.floor(Date.now() / 1000);
  out.steps.push({ label: 'Read the text and the queue from Morpho', by: 'Code', detail: `${changes.length} collateral cap ${changes.length === 1 ? 'increase' : 'increases'} queued` });

  let rules: Rule[] = [];
  if (!v.text.trim()) {
    out.steps.push({ label: 'Read the vault’s text', by: 'Code', detail: 'The vault publishes no text, so there is nothing to compare against' });
  } else {
    out.textHash = sha(v.text);
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout=5000');
      const pinned = db.prepare('SELECT first_seen FROM texts WHERE hash=? AND chain=? AND lower(vault)=?').get(out.textHash, chainId, v.address.toLowerCase()) as { first_seen: string } | undefined;
      out.pinnedAt = pinned?.first_seen ?? null;
      out.steps.push({ label: 'Pinned the text', by: 'Code', detail: pinned ? `Unchanged since ${pinned.first_seen.slice(0, 16).replace('T', ' ')} UTC, sha256 ${out.textHash.slice(0, 12)}`
        : `Not pinned before, sha256 ${out.textHash.slice(0, 12)}. The watcher pins texts of vaults of $500k or more` });
      const key = sha(`${out.textHash}|${RULE_VERSION}`);
      const stored = db.prepare('SELECT rules, dropped FROM rules WHERE key=?').get(key) as { rules: string; dropped: string } | undefined;
      if (stored) {
        rules = JSON.parse(stored.rules);
        out.steps.push({ label: 'Pulled out the terms', by: 'SERV', detail: `${rules.length} ${rules.length === 1 ? 'term' : 'terms'} from stored terms, no model call` });
      } else if (allowModel) {
        out.modelCalls++;
        const { raw, usage } = await extract(v.text);
        if (raw === null) throw new Error('SERV reply was not JSON');
        const checked = checkRules(raw, v.text);
        rules = checked.rules;
        db.prepare('INSERT OR IGNORE INTO rules VALUES(?,?,?,?,?,?,?)').run(key, out.textHash, at, MODEL, JSON.stringify(rules), JSON.stringify(checked.dropped), JSON.stringify(usage));
        out.steps.push({ label: 'Pulled out the terms', by: 'SERV', detail: `${rules.length} ${rules.length === 1 ? 'term' : 'terms'}, ${MODEL} with Shadow Agent and the prompt guard, ${(usage as any)?.total_tokens ?? '?'} tokens` });
        if (checked.dropped.length) out.steps.push({ label: 'Checked every quote is in the text', by: 'Code', detail: `${checked.dropped.length} dropped: quote not found word for word` });
      } else {
        out.steps.push({ label: 'Pulled out the terms', by: 'SERV', detail: 'Not run: this text is new and model calls are limited right now' });
      }
    } finally { db.close(); }
    if (rules.length) out.steps.push({ label: 'Checked every quote is in the text', by: 'Code', detail: rules.map(r => `“${r.quote}” found word for word`).join('; ') });
  }

  const facts = JSON.parse(readFileSync(dbPath.replace(/proviso\.db$/, 'tokens.json'), 'utf8'));
  // A live check never pays: it reads the categories the watcher bought, if any.
  const stored = (address: string) => {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try { return db.prepare('SELECT coin_id, categories, at FROM categories WHERE token=?').get(`${v.chainId}:${address.toLowerCase()}`) as { coin_id: string | null; categories: string; at: string } | undefined; }
    catch { return undefined; /* no categories table until the watcher's first run */ } finally { db.close(); }
  };
  const compare = (token: { address: string }, categories?: string[]): Call =>
    v.text.trim() ? judge(rules, v.text, token, v.chainId, facts, categories) : { verdict: 'no_call', clause: '', reason: 'the vault publishes no text' };
  const classTerm = rules.some(r => r.kind === 'asset_class');
  for (const c of changes.sort((a, b) => a.validAt - b.validAt)) {
    const cats = classTerm ? stored(c.token.address) : undefined;
    if (classTerm) {
      const when = cats?.at.slice(0, 16).replace('T', ' ') + ' UTC';
      out.steps.push({ label: `Read ${c.token.symbol}’s CoinGecko categories`, by: 'Kite', detail: !cats ? 'Not bought yet: the watcher buys them through Kite Passport for vaults it tracks'
        : cats.coin_id ? `${JSON.parse(cats.categories).join(', ') || 'No categories'} · bought through Kite Passport ${when}` : `Not listed on CoinGecko · looked up ${when}` });
    }
    const call = compare(c.token, cats && JSON.parse(cats.categories));
    out.results.push({ ...call, statement: say(call, c.token.symbol), token: c.token, tx: c.tx, caps: c.caps,
      validFrom: new Date(c.validAt * 1000).toISOString(), state: c.validAt > now ? 'waiting' : 'can_take_effect' });
    out.steps.push({ label: `Compared ${c.token.symbol}`, by: 'Code', detail: call.clause ? `${call.reason}: “${call.clause}”` : call.reason });
  }

  // What the vault lends against now, compared the same way.
  for (const c of caps.values()) if (c.kind === 'Collateral' && c.token && Number(c.allocation) > 0) {
    const cats = stored(c.token.address);
    out.lent.push({ ...compare(c.token, cats && JSON.parse(cats.categories)), token: c.token, allocation: c.allocation });
  }
  const count = (verdict: string) => out.lent.filter(l => l.verdict === verdict).length;
  out.steps.push({ label: 'Compared what it lends against now', by: 'Code', detail: out.lent.length
    ? `${out.lent.length} collateral ${out.lent.length === 1 ? 'token' : 'tokens'} with money lent: ${count('outside')} outside, ${count('within')} within, ${count('no_call')} no call`
    : 'Nothing lent against collateral' });
  return out;
}
