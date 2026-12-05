import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { vault as readVault, queued, aboveDust, type Vault, type Cap } from './morpho.ts';
import { termsFor, confirmFor, binding, judge, say, quoted, READER, RULE_VERSION, type Rule, type Call, type Coin, type Terms } from './rules.ts';
import { decide, span, type Decision } from './decide.ts';
import { categoriesFor, placed, type Pay } from './kite.ts';

// A live check of one vault: the same steps as the watcher, run now, with each step reported.
// It writes nothing to the record; the watcher records vaults it tracks within 15 minutes.
// The only write is the terms cache, so a text is never sent to SERV twice for one rule version.

// The terms of a vault's text or of the caller's rule (termsFor in rules.ts): stored, read now with two or three model calls, or an earlier
// prompt's. A text is read only when three model calls are left, so a check never goes past its limit. null: no version has terms for it.
async function termsStep(dbPath: string, text: string, hash: string, out: LiveCheck, budget: number, what: 'text' | 'rule'): Promise<Terms | null> {
  const label = what === 'rule' ? 'Pulled out the terms of your rule' : 'Pulled out the terms', kept = `kept with this ${what}`;
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA busy_timeout=5000');
    const canRead = budget - out.modelCalls >= 3;
    const { terms, reads, failed } = await termsFor(db, text, hash, canRead);
    out.modelCalls += reads;
    // Unread is not silent: the text may name a limit, so no token is compared and the answer says why.
    if (!terms && failed) throw new Error('SERV gave fewer than two usable reads');
    if (!terms) { out.steps.push({ label, by: 'SERV', detail: `Not run: this ${what} is new and model calls are limited right now` }); return null; }
    const n = `${terms.rules.length} ${terms.rules.length === 1 ? 'term' : 'terms'}`, when = `${terms.at.slice(0, 16).replace('T', ' ')} UTC`;
    if (reads && !failed) {
      const single = terms.dropped.filter(d => d.why === 'one_read_only').length, quotes = terms.dropped.length - single;
      out.steps.push({ label, by: 'SERV', detail: `${n} that at least 2 of ${reads} reads agree on · ${READER.read}: agent, decision and script steps · ${terms.usage?.total_tokens?.toLocaleString('en-US') ?? '?'} tokens`
        + (single ? ` · ${single} given by one read only, left out` : '') });
      if (quotes) out.steps.push({ label: what === 'rule' ? 'Checked every quote is in your rule' : 'Checked every quote is in the text', by: 'Code', detail: `${quotes} dropped: quote not found word for word` });
    } else if (terms.version === RULE_VERSION) {
      out.steps.push({ label, by: 'SERV', detail: `${n}, read by ${terms.model} on ${when} and ${kept}` });
    } else {
      // Never worse than before a new prompt: the earlier prompt's terms stand until this one has read the text.
      out.steps.push({ label, by: 'SERV', detail: `${n}, read by ${terms.model} on ${when} with an earlier prompt (rule version ${terms.version}) and ${kept}. `
        + (failed ? 'SERV could not read it with the current prompt just now' : 'Not read with the current prompt yet: model calls are limited right now') });
    }
    return terms;
  } finally { db.close(); }
}

export type Step = { label: string; by: 'Code' | 'SERV' | 'Kite'; detail: string };
export type LiveResult = Call & { mine?: Call; statement: string; token: { symbol: string; address: string }; tx: string; caps: Record<string, string>;
  validFrom: string; state: 'waiting' | 'can_take_effect' };
export type LentResult = Call & { mine?: Call; token: { symbol: string; address: string }; allocation: string };
// policy: the caller's own rule, if one was sent; mine on each item is the token against it. terms is null when it could not be read.
// purchases: the CoinGecko records this check bought through Kite Passport, empty for a free check.
// permitted: collateral with a cap in effect and nothing lent. answer, message and reasons are the one answer for a depositor (decide.ts).
export type LiveCheck = { at: string; vault: Vault | null; textHash: string; pinnedAt: string | null; model: string; ruleVersion: number;
  answer: Decision['answer'] | null; message: string; reasons: string[]; wait: number | null; through: string[]; textTerms: number | null; total: string | null; unnamed: number; terms: Rule[]; shares: { within: number; outside: number; unplaced: number } | null; sharesByRule: { within: number; outside: number; unplaced: number } | null; unconfirmed: { what: 'text' | 'rule'; words: string; pending: boolean }[];
  policy: { text: string; hash: string; terms: Rule[] | null } | null; steps: Step[]; results: LiveResult[]; permitted: LentResult[]; lent: LentResult[]; modelCalls: number;
  purchases: { token: { symbol: string; address: string }; amount: string | null; network: string | null; tx: string | null }[] };

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
// The caller's rule, in plain words: trimmed, at most 400 characters, empty means none.
export const policyArg = (x: unknown): string | null => {
  if (x === undefined || x === null) return null;
  if (typeof x !== 'string') throw new Error('policy must be plain words in a string.');
  const t = x.trim();
  if (t.length > 400) throw new Error(`policy is ${t.length} characters; send at most 400.`);
  return t || null;
};

export async function checkVault(address: string, chainId: number, { allowModel = true as boolean | number, dbPath = 'data/proviso.db', policy = null as string | null, pay = null as Pay | null } = {}): Promise<LiveCheck> {
  // allowModel: true, false, or how many model calls this check may make. pay: given only by the paid route, which may then buy records.
  const budget = allowModel === true ? Infinity : Number(allowModel);
  const at = new Date().toISOString();
  const out: LiveCheck = { at, vault: null, textHash: '', pinnedAt: null, model: READER.read, ruleVersion: RULE_VERSION, answer: null, message: 'No Morpho vault at this address on this chain.',
    reasons: [], wait: null, through: [], textTerms: null, total: null, unnamed: 0, terms: [], shares: null, sharesByRule: null, unconfirmed: [], policy: null, steps: [], results: [], permitted: [], lent: [], modelCalls: 0, purchases: [] };
  const v = await readVault(address, chainId);
  if (!v) { out.steps.push({ label: 'Read the vault from Morpho', by: 'Code', detail: 'No Morpho vault at this address on this chain' }); return out; }
  out.vault = v;
  const { changes, caps, wait, through, total, unnamed = 0 } = await queued(v);
  out.wait = wait; out.through = through; out.total = total ?? null; out.unnamed = unnamed;
  const now = Math.floor(Date.now() / 1000);
  out.steps.push({ label: 'Read the text and the queue from Morpho', by: 'Code', detail: `${changes.length} collateral cap ${changes.length === 1 ? 'increase' : 'increases'} queued`
    + (wait === null ? '' : wait ? ` · a cap increase waits ${span(wait)}` : ' · a cap increase takes effect with no wait')
    + (through.length ? ' · lends through another vault, which Proviso does not read' : '')
    + (unnamed ? ` · ${unnamed} collateral ${unnamed === 1 ? 'cap' : 'caps'} in effect that Morpho names no token for` : '') });

  let rules: Rule[] = [], read: Rule[] = [], unread = false;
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
        : `Not pinned before, sha256 ${out.textHash.slice(0, 12)}. The watcher pins texts of Vault V2s of $500k or more` });
    } finally { db.close(); }
    const got = await termsStep(dbPath, v.text, out.textHash, out, budget, 'text');
    // The model and prompt version are those of the terms used, which may be kept from an earlier read.
    // A term as wide as "crypto" lets everything in: the text then names no limit at all.
    if (got) { read = got.rules; rules = binding(read); out.ruleVersion = got.version; out.model = got.model; out.textTerms = rules.length; } else unread = true;
    if (rules.length) out.steps.push({ label: 'Checked every quote is in the text', by: 'Code', detail: [...new Set(rules.map(r => r.quote))].map(q => `“${q}” found word for word`).join('; ') });
  }

  // The caller's rule is read like a vault text: SERV pulls out the terms, code checks each quote, and the terms are kept under the rule's hash.
  let mine: Rule[] = [], mineRead: Rule[] = [];
  if (policy) {
    out.policy = { text: policy, hash: sha(policy), terms: null };
    const got = await termsStep(dbPath, policy, out.policy.hash, out, budget, 'rule');
    if (got) { mineRead = got.rules; mine = out.policy.terms = binding(mineRead); }
    if (mine.length) out.steps.push({ label: 'Checked every quote is in your rule', by: 'Code', detail: [...new Set(mine.map(r => r.quote))].map(q => `“${q}” found word for word`).join('; ') });
  }

  const facts = JSON.parse(readFileSync(dbPath.replace(/proviso\.db$/, 'tokens.json'), 'utf8'));
  // A free check never pays: it reads the CoinGecko record the watcher or a paid check bought, if any.
  type Stored = { coin_id: string | null; categories: string; at: string; coin: string | null; payments: string };
  const stored = (address: string) => {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try { return db.prepare('SELECT coin_id, categories, at, coin, payments FROM categories WHERE token=?').get(`${v.chainId}:${address.toLowerCase()}`) as Stored | undefined; }
    catch { return undefined; /* no categories table until the watcher's first run */ } finally { db.close(); }
  };
  const coinOf = (row?: Stored): Coin | null => {
    const c = row?.coin ? JSON.parse(row.coin) : {};
    return row?.coin_id ? { id: row.coin_id, symbol: c.symbol, homepage: c.homepage } : null;
  };
  const compare = (token: { address: string }, row?: Stored): Call =>
    !v.text.trim() ? { verdict: 'no_call', clause: '', reason: 'the vault publishes no text' }
      : unread ? { verdict: 'no_call', clause: '', reason: 'the vault’s text has not been read yet' }
      : judge(rules, v.text, token, v.chainId, facts, row && JSON.parse(row.categories), coinOf(row));
  // The same token against the caller's rule, with the same facts and bought record. Absent when no rule was sent.
  const against = (token: { address: string }, row?: Stored): { mine?: Call } => !out.policy ? {}
    : { mine: out.policy.terms === null ? { verdict: 'no_call', clause: '', reason: 'your rule has not been read yet' }
      : judge(mine, policy!, token, v.chainId, facts, row && JSON.parse(row.categories), coinOf(row), true) };
  const terms = [...rules, ...mine];
  // The record is read for a token the facts file doesn't know by address: CoinGecko's name for it, its categories, its homepage.
  const known = (address: string) => !!facts.tokens[`${v.chainId}:${address.toLowerCase()}`];
  const record = (row?: Stored) => {
    const when = row?.at.slice(0, 16).replace('T', ' ') + ' UTC', coin = row?.coin ? JSON.parse(row.coin) : {}, tx = JSON.parse(row?.payments ?? '[]')[0]?.tx;
    return !row ? 'Not bought yet: the watcher buys it through Kite Passport for vaults it tracks, and a paid check buys it on the spot' : !row.coin_id ? `Not listed on CoinGecko · looked up ${when}`
      : `CoinGecko calls it ${coin.name ?? row.coin_id} (${row.coin_id}${coin.symbol ? `, ${coin.symbol.toUpperCase()}` : ''}${coin.homepage ? `, ${coin.homepage}` : ''}) · categories: ${categoryWords(JSON.parse(row.categories), facts)}`
        + ` · bought through Kite Passport ${when}${tx ? ` · Base tx ${tx}` : ''}`;
  };
  // Morpho needs the adapter's cap, the collateral's cap and a market's cap all above zero before a V2 vault can lend. V1 has no adapter.
  // ponytail: any adapter's cap counts, since morpho.ts keeps no adapter address; a vault with a second adapter also lends through
  // another vault and gets no call anyway. Keep the MarketV1 adapter's address there to test its own cap.
  const inEffect = (c: Cap) => Number(c.absolute) > 0 && Number(c.relative) > 0;
  const adapter = v.kind === 'v1' || [...caps.values()].some(c => c.kind === 'Adapter' && inEffect(c));
  const market = (token: { address: string }) => adapter && [...caps.values()].some(m => m.kind === 'MarketV1' && inEffect(m) && m.token?.address.toLowerCase() === token.address.toLowerCase());
  const capped = [...caps.values()].filter(c => c.kind === 'Collateral' && c.token);
  // Money on a market whose collateral has no collateral cap of its own is still money lent against that token: it is compared like one.
  const orphans = [...caps.values()].filter(m => m.kind === 'MarketV1' && m.token && aboveDust(m.allocation, total) && !capped.some(c => c.token!.address.toLowerCase() === m.token!.address.toLowerCase()));
  const collateral = [...capped, ...orphans];
  const canLend = (c: Cap) => !aboveDust(c.allocation, total) && inEffect(c) && market(c.token!);

  // The paid check buys the records it is missing, so a payer's answer doesn't wait for the watcher, which only buys for vaults it tracks.
  // The same purchase as the watcher's (kite.ts), kept in the same table, for a token compared here (queued, lent, or with a cap in effect)
  // that the facts file can't place and nobody has bought, those with money lent first, largest first, then caps in effect, then queued, so the
// three bought are the ones most likely to decide the answer. Only where Kite Passport is set up. At most three a check, and none started after
  // 30 seconds, so the reply comes inside the payment's 120-second window. A failed one stores nothing and the token is judged without it.
  if (pay && terms.length && process.env.KPASS_HOME) {
    const compared = [...collateral.filter(c => aboveDust(c.allocation, total)).sort((a, b) => Number(b.allocation) - Number(a.allocation)),
      ...collateral.filter(canLend)].map(c => c.token!).concat(changes.map(c => c.token));
    const missing = compared.filter((t, i) => compared.findIndex(x => x.address.toLowerCase() === t.address.toLowerCase()) === i && !placed(facts, terms, v.chainId, t.address) && !stored(t.address));
    const started = Date.now(), db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout=5000');
      for (const t of missing.slice(0, 3)) {
        if (Date.now() - started > 30_000) break;
        const c = await categoriesFor(db, v.chainId, t.address, { pay });
        const p = c?.payments[0];
        if (c?.bought) out.purchases.push({ token: t, amount: p?.amount ?? null, network: p?.network ?? null, tx: p?.tx ?? null });
        out.steps.push({ label: c?.bought ? `Bought ${t.symbol}’s CoinGecko record` : `Looked up ${t.symbol} on CoinGecko`, by: 'Kite',
          detail: !c ? 'Not bought: the lookup or the purchase failed, so it is judged without a record. Nothing was stored'
            : c.bought ? `${record(stored(t.address))} · bought by this check${p?.amount ? ` for $${Number(p.amount) / 1e6}` : ''}` : `${record(stored(t.address))} · by this check, nothing bought` });
      }
    } finally { db.close(); }
  }

  for (const c of changes.sort((a, b) => a.validAt - b.validAt)) {
    const row = stored(c.token.address);
    if (terms.length && (!known(c.token.address) || terms.some(r => r.kind === 'asset_class')))
      out.steps.push({ label: `Read ${c.token.symbol}’s CoinGecko record`, by: 'Kite', detail: record(row) });
    const call = compare(c.token, row);
    out.results.push({ ...call, ...against(c.token, row), statement: say(call, c.token.symbol), token: c.token, tx: c.tx, caps: c.caps,
      validFrom: new Date(c.validAt * 1000).toISOString(), state: c.validAt > now ? 'waiting' : 'can_take_effect' });
    out.steps.push({ label: `Compared ${c.token.symbol}`, by: 'Code', detail: call.clause ? `${call.reason}: ${quoted(call.clause)}` : call.reason });
  }

  // What the vault lends against now, compared the same way.
  // Dust (morpho.ts) is not lending; such a cap counts only if it is still in effect, like any cap with nothing lent.
  // Anything above it counts as lent, whatever its cap is now.
  for (const c of collateral) if (aboveDust(c.allocation, total)) {
    const row = stored(c.token!.address);
    out.lent.push({ ...compare(c.token!, row), ...against(c.token!, row), token: c.token!, allocation: c.allocation });
  }
  // A cap in effect with nothing lent is compared too: the vault can lend against it with no further wait.
  for (const c of collateral.filter(canLend)) {
    const row = stored(c.token!.address);
    out.permitted.push({ ...compare(c.token!, row), ...against(c.token!, row), token: c.token!, allocation: c.allocation });
  }
  // Collateral placed by a bought record rather than by the facts file's address list says so.
  for (const l of [...out.lent, ...out.permitted]) {
    const row = stored(l.token.address);
    const fact = facts.tokens[`${v.chainId}:${l.token.address.toLowerCase()}`];
    if ((l.verdict !== 'no_call' || (l.mine && l.mine.verdict !== 'no_call')) && row?.coin_id && (!fact || (!fact.class && terms.some(r => r.kind === 'asset_class'))))
      out.steps.push({ label: `Read ${l.token.symbol}’s CoinGecko record`, by: 'Kite', detail: record(row) });
  }
  // With a rule, both tallies, each named, so the step can't read as the answer when the rule decides it.
  const tally = (list: LentResult[], what: string) => {
    const count = (verdict: string, of: (l: LentResult) => Call | undefined) => list.filter(l => of(l)?.verdict === verdict).length;
    const counts = (of: (l: LentResult) => Call | undefined) => `${count('outside', of)} outside, ${count('within', of)} within, ${count('no_call', of)} no call`;
    return `${list.length} collateral ${list.length === 1 ? 'token' : 'tokens'} ${what}: ${out.policy ? `against the vault’s text ${counts(l => l)}; against your rule ${counts(l => l.mine)}` : counts(l => l)}`;
  };
  // Dust is left out, and the step says so: "every collateral" has this one exception.
  // Only what is left out altogether: dust on a cap still in effect is compared below as a cap in effect.
  const dust = collateral.filter(c => Number(c.allocation) > 0 && !aboveDust(c.allocation, total) && !canLend(c)).map(c => c.token!.symbol);
  out.steps.push({ label: 'Compared what it lends against now', by: 'Code', detail: (out.lent.length ? tally(out.lent, 'with money lent') : 'Nothing lent against collateral')
    + (dust.length ? ` · left out as dust, under 0.001% of the vault: ${[...new Set(dust)].join(', ')}` : '') });
  out.steps.push({ label: 'Compared caps in effect with nothing lent', by: 'Code', detail: out.permitted.length ? tally(out.permitted, 'it can lend against with no further wait') : 'None' });
  // Where the money sits against the vault's own text, as shares of the vault: what is lent within it, outside it, and against tokens
  // Proviso can't place. Left out when Morpho gives no total or the amounts don't fit inside it.
  out.terms = rules;
  const sharesOf = (of: (l: LentResult) => string | undefined) => {
    const part = (verdict: string) => out.lent.filter(l => of(l) === verdict).reduce((t, l) => t + Number(l.allocation), 0) / Number(total) * 100;
    const sum = part('within') + part('outside') + part('no_call');
    return total && Number.isFinite(sum) && sum <= 100.5 ? { within: +part('within').toFixed(1), outside: +part('outside').toFixed(1), unplaced: +part('no_call').toFixed(1) } : null;
  };
  out.shares = sharesOf(l => l.verdict);
  // With a rule, the same shares against the rule, so the numbers and the message can't disagree.
  if (out.policy) out.sharesByRule = sharesOf(l => l.mine?.verdict);
  let d = decide(out);
  // A go ahead rests on the reading of the vault's text, and of the rule if one was sent. Each must clear SERV's second pass first
  // (confirmFor in rules.ts): would the reading accept collateral the text does not allow? A hold or a no call needs no second pass.
  if (d.answer === 'GO AHEAD') {
    const need: ['text' | 'rule', string, string, Rule[]][] = [];
    // The second pass sees every term SERV read, a catch-all one included, since that is what makes such a text no limit at all.
    if (v.text.trim()) need.push(['text', v.text, out.textHash, read]);
    if (out.policy?.terms) need.push(['rule', policy!, out.policy.hash, mineRead]);
    for (const [what, text, hash, terms] of need) {
      const db = new DatabaseSync(dbPath);
      try {
        db.exec('PRAGMA busy_timeout=5000');
        const { confirmed, reads } = await confirmFor(db, text, hash, terms, budget - out.modelCalls >= 4);
        out.modelCalls += reads;
        out.steps.push({ label: what === 'rule' ? 'Asked whether the reading of your rule leaves anything out' : 'Asked whether the reading of the text leaves anything out', by: 'SERV',
          detail: !confirmed ? (reads ? `No two of ${reads} answers agreed, so the reading is not confirmed` : 'Not asked yet: model calls are limited right now')
            : `${confirmed.safe ? 'Nothing that would let other collateral in' : `Yes${confirmed.words ? `: “${confirmed.words}”` : ''}`} · two answers agree · ${confirmed.model}, ${confirmed.at.slice(0, 16).replace('T', ' ')} UTC` });
        if (!confirmed?.safe) out.unconfirmed.push({ what, words: confirmed?.words ?? '', pending: !confirmed });
      } finally { db.close(); }
    }
    if (out.unconfirmed.length) d = decide(out);
    // The answer says the second pass was made, so an agent reading only the message knows what the go ahead rests on.
    else if (need.length) d = { ...d, message: d.message.replace(' It checks only', ' SERV’s second pass found nothing the reading leaves out. It checks only') };
  }
  out.answer = d.answer; out.message = d.message; out.reasons = d.lines;
  // The first step counts only the queue. When the hold comes from caps in effect or money lent, it says so, so the two don't seem to disagree.
  const held = (l: LentResult) => l.verdict === 'outside' || l.mine?.verdict === 'outside';
  const from = [out.permitted.some(held) && 'caps already in effect', out.lent.some(held) && 'money already lent'].filter(Boolean).join(' and ');
  if (d.answer === 'HOLD' && from) out.steps[0].detail += ` · the hold comes from ${from}${changes.length ? '' : ', not the queue'}`;
  return out;
}

// CoinGecko files a token under many categories. Those the facts file maps to a class come first, then a few more, then how many are left.
export function categoryWords(list: string[], facts: { classes: Record<string, { categories: string[] }> }) {
  const mapped = new Set(Object.values(facts.classes).flatMap(c => c.categories));
  const shown = [...list.filter(c => mapped.has(c)), ...list.filter(c => !mapped.has(c)).slice(0, 4)];
  return list.length ? `${shown.join(', ')}${list.length > shown.length ? ` and ${list.length - shown.length} more` : ''}` : 'none';
}
