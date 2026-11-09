// What an agent about to deposit should do, from a check's queued changes and what the vault lends against now.
// Hold: anything queued or lent is outside the stated text. No call: Proviso can't place a queued or lent token against
// the text, so it isn't approved either. Go ahead: everything is within the text, or nothing is queued or lent.
type Item = { verdict: string; token: { symbol: string }; clause?: string; validFrom?: string; state?: string };
export type Decision = { answer: 'HOLD' | 'NO CALL' | 'GO AHEAD'; lines: string[]; message: string };

export function decide(check: { results?: Item[]; lent?: Item[] }): Decision {
  const open = (check.results ?? []).filter(r => r.state === 'waiting' || r.state === 'can_take_effect');
  const lent = check.lent ?? [];
  const all = [...open, ...lent];
  const word = (r: Item) => r.verdict === 'outside' ? 'Outside the stated text' : r.verdict === 'within' ? 'Within' : 'No call';
  const quote = (r: Item) => r.clause ? ` (“${r.clause}”)` : '';
  const symbols = (rs: Item[]) => [...new Set(rs.map(r => r.token.symbol))].join(', ');
  const lines = [...open.map(r => `Queued, ${word(r)}: ${r.token.symbol}${quote(r)}, can take effect ${r.validFrom}`),
    ...lent.map(r => `Lent now, ${word(r)}: ${r.token.symbol}${quote(r)}`)];
  const outside = all.filter(r => r.verdict === 'outside'), unplaced = all.filter(r => r.verdict === 'no_call');
  if (outside.length) return { answer: 'HOLD', lines, message: `HOLD: ${symbols(outside)} ${outside.length === 1 ? 'is' : 'are'} outside the vault's stated text.`
    + (outside.some(r => open.includes(r)) ? ' A queued cap is permission to lend, not an allocation.' : '') };
  if (unplaced.length) return { answer: 'NO CALL', lines, message: `NO CALL: Proviso can't place ${symbols(unplaced)} against the vault's stated text. Decide on ${unplaced.length === 1 ? 'it' : 'them'} yourself before depositing.` };
  return { answer: 'GO AHEAD', lines, message: all.length ? 'GO AHEAD: everything queued and lent is within the stated text.' : 'GO AHEAD: nothing is queued or lent against collateral.' };
}
