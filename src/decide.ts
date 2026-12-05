// What an agent about to deposit should do, from one live check.
// Hold: a token that is queued, has a cap in effect, or is lent against is outside the stated text. A cap in effect counts
// with nothing lent, because the vault can lend against it with no further wait.
// No call: Proviso can't vouch for the vault. It can't place a token against the text, the vault publishes no text, it lends
// through another vault Proviso doesn't read, or it can raise a cap with no wait or a wait Morpho doesn't give, so an empty queue is no assurance.
// Go ahead: none of the above.
// With the caller's own rule, a token outside it is a hold too, and the rule replaces the vault's silence as the yardstick: no call if
// the rule names no limit, a token can't be placed against it, or the text names a limit a token can't be placed against; go ahead if
// every token is within the rule and none is outside the text.
import { quoted } from './rules.ts';

type Call = { verdict: string; clause?: string; reason?: string };
type Item = { verdict: string; mine?: Call; token: { symbol: string }; clause?: string; reason?: string; validFrom?: string; state?: string; allocation?: string };
export type Decision = { answer: 'HOLD' | 'NO CALL' | 'GO AHEAD'; lines: string[]; message: string };
// textTerms: how many terms the vault's text gave; null when it has not been read (or there is none). total: the vault's assets, in loan-asset units.
// unnamed: collateral caps in effect that Morpho names no token for.
// unconfirmed: readings a go ahead would rest on that SERV's second pass did not clear (check.ts): the text or rule says more than the
// reading carries (words), or the pass has not run yet (pending).
export type Checked = { results?: Item[]; permitted?: Item[]; lent?: Item[]; textHash?: string; textTerms?: number | null; wait?: number | null; through?: string[]; unnamed?: number; unconfirmed?: { what: 'text' | 'rule'; words: string; pending?: boolean }[];
  policy?: { terms: unknown[] | null } | null; total?: string | null; vault?: { asset: { symbol: string; decimals: number } } | null };

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
export const span = (seconds: number) => seconds >= 86400 ? count(+(seconds / 86400).toFixed(1), 'day')
  : seconds >= 3600 ? count(+(seconds / 3600).toFixed(1), 'hour') : count(seconds, 'second');

export function decide(check: Checked): Decision {
  const open = (check.results ?? []).filter(r => r.state === 'waiting' || r.state === 'can_take_effect');
  const permitted = check.permitted ?? [], lent = check.lent ?? [];
  const all = [...open, ...permitted, ...lent];
  const word = (r: Item) => r.verdict === 'outside' ? 'Outside the stated text' : r.verdict === 'within' ? 'Within' : 'No call';
  const quote = (r: Item) => r.clause ? ` (${quoted(r.clause)})` : '';
  const symbols = (rs: Item[]) => [...new Set(rs.map(r => r.token.symbol))].join(', ');
  const policy = check.policy;
  const yours = (r: Item) => r.mine?.verdict === 'outside' ? 'outside your rule' : r.mine?.verdict === 'within' ? 'within your rule' : 'no call against your rule';
  // One line per token. With a rule it carries both results, so "no call" against a silent text never reads as a second answer.
  const theirs = (r: Item) => r.verdict === 'outside' ? `outside the vault's text${quote(r)}` : r.verdict === 'within' ? `within the vault's text${quote(r)}`
    : r.reason === 'the vault publishes no text' ? 'the vault publishes no text' : r.reason === 'no categorical term in the text' ? 'the vault\'s text names no limit Proviso can test' : 'the vault\'s text can\'t be checked for it';
  const pair = (r: Item, where: string, text: string) => policy
    ? [`${where}: ${r.token.symbol}, ${yours(r)}${r.mine?.clause ? ` (${quoted(r.mine.clause)})` : ''}; ${theirs(r)}`] : [text];
  const lines = [...open.flatMap(r => pair(r, 'Queued', `Queued, ${word(r)}: ${r.token.symbol}${quote(r)}, ${r.state === 'can_take_effect' ? 'has been able to take effect since' : 'can take effect'} ${r.validFrom}`)),
    ...permitted.flatMap(r => pair(r, 'Cap in effect, nothing lent yet', `Cap in effect, nothing lent yet, ${word(r)}: ${r.token.symbol}${quote(r)}`)),
    ...lent.flatMap(r => pair(r, 'Lent now', `Lent now, ${word(r)}: ${r.token.symbol}${quote(r)}`))];
  if (check.wait) lines.push(`A cap increase waits ${span(check.wait)} before it can take effect.`);

  // The most money first, so the message leads with the largest exposure.
  const byMoney = (rs: Item[]) => [...rs].sort((a, b) => Number(b.allocation ?? 0) - Number(a.allocation ?? 0));
  const outside = byMoney(all.filter(r => r.verdict === 'outside')), unplaced = all.filter(r => r.verdict === 'no_call');
  const outsideMine = byMoney(all.filter(r => r.mine?.verdict === 'outside'));
  // A share of the vault, when Morpho gives a total the amounts fit inside.
  const part = (rs: Item[]) => rs.reduce((t, r) => t + Number(r.allocation ?? 0), 0) / Number(check.total) * 100;
  const pct = (p: number) => `${p < 0.1 ? 'under 0.1' : p < 10 ? +p.toFixed(1) : Math.round(p)}%`;
  const sized = (p: number) => Number.isFinite(p) && p > 0 && p <= 100.5;
  if (outside.length || outsideMine.length) {
    const held = [...new Set([...outside, ...outsideMine])], ready = held.filter(r => permitted.includes(r));
    const is = (rs: Item[]) => `${symbols(rs)} ${rs.length === 1 ? 'is' : 'are'}`;
    const clauses = [...new Set(outsideMine.map(r => r.mine!.clause).filter(Boolean))].map(c => quoted(c!)).join(', ');
    // How much is lent against what is held, and its share of the vault: a hold on money lent is not the same as one on a cap nobody has used.
    const at = byMoney(held.filter(r => lent.includes(r))), sum = at.reduce((t, r) => t + Number(r.allocation ?? 0), 0);
    const money = !at.length ? '' : !check.vault || !sum ? ` Money is lent against ${symbols(at)} now.`
      : ` ${Math.round(sum / 10 ** check.vault.asset.decimals).toLocaleString('en-US')} ${check.vault.asset.symbol}${sized(part(at)) ? ` (${pct(part(at))} of the vault)` : ''} is lent against ${symbols(at)} now.`;
    // What the hold does not cover: money lent against tokens Proviso could place neither way.
    const cant = byMoney(lent.filter(r => !held.includes(r) && (policy ? r.mine?.verdict === 'no_call' : r.verdict === 'no_call')));
    const capsCant = permitted.filter(r => !held.includes(r) && (policy ? r.mine?.verdict === 'no_call' : r.verdict === 'no_call'));
    return { answer: 'HOLD', lines, message: `HOLD:${outside.length ? ` ${is(outside)} outside the vault's stated text.` : ''}`
      + (outsideMine.length ? ` ${is(outsideMine)} outside your rule${clauses ? ` (${clauses})` : ''}.` : '') + money
      + (ready.length ? ` The vault can lend against ${symbols(ready)} now, with no further wait.` : '')
      + (at.length ? '' : ` Nothing is lent against ${held.length === 1 ? 'it' : 'them'} yet.`)
      + (cant.length && sized(part(cant)) && part(cant) >= 0.1 ? ` Proviso can't place ${symbols(cant)} either way (${pct(part(cant))} of the vault).` : '')
      + (capsCant.length ? ` It can't place ${symbols(capsCant)} either, which the vault may lend against now.` : '')
      + (held.some(r => open.includes(r)) ? ' A queued cap is permission to lend, not an allocation.' : '') };
  }
  // Two in three tracked vaults publish a text with no categorical term. That is the text's silence, not a token Proviso can't place.
  // Silent and unread are facts about the text, so they hold with nothing queued, in effect or lent too: an empty vault is not a go ahead
  // on a text nobody read.
  const silent = check.textTerms === 0 || (unplaced.length > 0 && unplaced.every(r => r.reason === 'no categorical term in the text'));
  const unread = (check.textTerms === null && !!check.textHash) || unplaced.some(r => r.reason === 'the vault’s text has not been read yet');
  // With a rule, a token missing its place against the rule is no call too, including one with no result against it at all.
  const unplacedMine = all.filter(r => r.mine?.verdict !== 'within');
  // With a rule, only the text's silence, or no text at all, stops mattering. A term the text does name, that a token can't be
  // tested against, is still a limit Proviso can't vouch for.
  const untested = unplaced.filter(r => r.reason !== 'no categorical term in the text' && r.reason !== 'the vault publishes no text');
  const why = [
    // With a rule, the vault's silence no longer decides, but a text not yet read may still name a limit.
    policy ? (unread ? 'The vault\'s text has not been read yet. Check again in a few minutes.'
      : untested.length ? `The vault's own text names a limit Proviso can't check ${symbols(untested)} against.` : '')
      : check.textHash === '' ? 'The vault publishes no text to compare against.'
      : unread ? 'The vault\'s text has not been read yet. Check again in a few minutes.'
      : silent ? 'The vault\'s text names no limit on its collateral that Proviso can test, so there is nothing to hold it to.'
      : unplaced.length ? `Proviso can't place ${symbols(byMoney(unplaced))} against the vault's stated text${sized(part(unplaced.filter(r => lent.includes(r)))) && part(unplaced.filter(r => lent.includes(r))) >= 0.1 ? ` (${pct(part(unplaced.filter(r => lent.includes(r))))} of the vault is lent against ${unplaced.filter(r => lent.includes(r)).length === 1 ? 'it' : 'them'})` : ''}.` : '',
    !policy ? '' : policy.terms === null ? 'Your rule has not been read yet: model calls are limited right now. Try again in a few minutes.'
      : !policy.terms.length ? 'Your rule names no limit Proviso can check.'
      : unplacedMine.length ? `Proviso can't place ${symbols(unplacedMine)} against your rule.` : '',
    check.through?.length ? 'It lends through another vault, which Proviso does not read.' : '',
    check.unnamed ? 'Morpho names no token for a collateral cap in effect, so Proviso can\'t read everything this vault may lend against.' : '',
    ...(check.unconfirmed ?? []).map(u => { const whose = u.what === 'rule' ? 'your rule' : 'the vault\'s text';
      return u.pending ? `Proviso's reading of ${whose} has not had its second check yet. Check again in a few minutes.`
        : `${whose[0].toUpperCase()}${whose.slice(1)} says more than Proviso read from it${u.words ? ` (${quoted(u.words)})` : ''}, so it can't vouch that every token is allowed.`; }),
    check.wait === 0 ? 'It can raise a collateral cap with no wait, so an empty queue is no assurance.'
      : check.wait == null ? 'Morpho does not say how long a cap increase waits, so an empty queue is no assurance.' : '',
  ].filter(Boolean);
  if (why.length) return { answer: 'NO CALL', lines, message: `NO CALL: ${why.join(' ')} Decide for yourself before depositing.` };
  // A go ahead says what it covers: an agent reading only the message must not take it for a view on the loans themselves.
  const covers = ' It checks only that the collateral matches the words, not loan-to-value limits, oracles, liquidity, or the vault\'s other roles and timelocks.';
  // With a rule, a text that names no limit can't put a token outside, so the message doesn't claim it found none outside.
  const textSilent = all.every(r => r.verdict !== 'within');
  if (policy) return { answer: 'GO AHEAD', lines, message: (!all.length ? 'GO AHEAD: nothing is queued, in effect or lent against collateral.'
    : textSilent ? 'GO AHEAD: everything queued, in effect and lent is within your rule. The vault\'s own text names no limit Proviso can test.'
    : 'GO AHEAD: everything queued, in effect and lent is within your rule, and none of it is outside the vault\'s stated text.') + covers };
  return { answer: 'GO AHEAD', lines, message: (all.length ? 'GO AHEAD: everything queued, in effect and lent is within the stated text.'
    : 'GO AHEAD: nothing is queued, in effect or lent against collateral.') + covers };
}
