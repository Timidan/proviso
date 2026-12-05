import assert from 'node:assert';
import { decide } from './decide.ts';

const within = { verdict: 'within', token: { symbol: 'cbBTC' }, clause: 'CB-issued wrappers' };
const aero = { verdict: 'outside', token: { symbol: 'AERO' }, clause: 'CB-issued wrappers' };
const text = { textHash: 'abc', wait: 259200, through: [] };

// K3 on 10 Nov 2026: AERO's cap took effect on 5 Nov with nothing lent. The vault can lend against it with no wait, so it is still a hold.
const k3 = decide({ ...text, lent: [within], permitted: [aero] });
assert.equal(k3.answer, 'HOLD');
assert.match(k3.message, /can lend against AERO now/);
// The same vault without that cap.
assert.equal(decide({ ...text, lent: [within] }).answer, 'GO AHEAD');
// Splits Earn USDC: no wait on cap increases, so an empty queue is no assurance.
assert.equal(decide({ ...text, wait: 0 }).answer, 'NO CALL');
// Gauntlet USDT Prime: everything sits in another vault, which Proviso does not read.
assert.equal(decide({ ...text, through: ['MetaMorpho'] }).answer, 'NO CALL');
// A text with no categorical term: the answer says so, and doesn't read as a token Proviso failed to place.
assert.match(decide({ ...text, lent: [{ verdict: 'no_call', token: { symbol: 'WBTC' }, reason: 'no categorical term in the text' }] }).message, /names no limit/);
// No text and nothing to compare.
assert.equal(decide({ textHash: '', wait: 259200, through: [] }).answer, 'NO CALL');
// The caller's rule: AERO is within the vault's text but outside "Bitcoin wrappers", so it is a hold, and the message quotes the rule.
const rule = { policy: { terms: [{}] } }, btc = { verdict: 'within', clause: 'Bitcoin wrappers' };
const mine = decide({ ...text, ...rule, lent: [{ ...within, mine: btc }, { ...within, token: { symbol: 'AERO' }, mine: { verdict: 'outside', clause: 'Bitcoin wrappers' } }] });
assert.equal(mine.answer, 'HOLD');
assert.match(mine.message, /AERO is outside your rule \(“Bitcoin wrappers”\)/);
// A text that names no limit no longer forces no call when every token is within the rule.
const silentText = { verdict: 'no_call', token: { symbol: 'cbBTC' }, reason: 'no categorical term in the text', mine: btc };
assert.equal(decide({ ...text, ...rule, lent: [silentText] }).answer, 'GO AHEAD');
// A rule with no term Proviso can check.
assert.match(decide({ ...text, policy: { terms: [] }, lent: [silentText] }).message, /Your rule names no limit/);
// A rule doesn't hide a limit the vault's text names: cbBTC is within the rule but can't be tested against "only private credit".
const untested = { verdict: 'no_call', token: { symbol: 'cbBTC' }, reason: 'a quoted term cannot be tested against the facts file', mine: btc };
assert.match(decide({ ...text, ...rule, lent: [untested] }).message, /^NO CALL: The vault's own text names a limit Proviso can't check cbBTC against/);
// Yearn OG USDC on Ethereum, 11 Nov 2026: a collateral cap in effect that Morpho names no token for is no go ahead.
assert.match(decide({ ...text, lent: [within], unnamed: 1 }).message, /^NO CALL: Morpho names no token/);
// A go ahead that SERV's second pass does not clear is a no call, and says which words the reading left out.
assert.match(decide({ ...text, lent: [within], unconfirmed: [{ what: 'text', words: 'they must be staked ETH' }] }).message, /^NO CALL: The vault's text says more than Proviso read from it \(“they must be staked ETH”\)/);
assert.match(decide({ ...text, ...rule, lent: [silentText], unconfirmed: [{ what: 'rule', words: '', pending: true }] }).message, /your rule has not had its second check yet/);
// A wait Morpho doesn't give is no assurance either.
assert.equal(decide({ ...text, wait: null, lent: [within] }).answer, 'NO CALL');
// 11 Nov 2026. A go ahead says what it covers, and with a rule over a silent text it doesn't claim nothing is outside that text.
const go = decide({ ...text, ...rule, lent: [silentText] }).message;
assert.equal(go, 'GO AHEAD: everything queued, in effect and lent is within your rule. The vault\'s own text names no limit Proviso can test. It checks only that the collateral matches the words, not loan-to-value limits, oracles, liquidity, or the vault\'s other roles and timelocks.');
// An empty vault is no go ahead on a text that names no limit, or that nobody has read yet.
assert.match(decide({ ...text, textTerms: 0 }).message, /^NO CALL: The vault's text names no limit/);
assert.match(decide({ ...text, textTerms: null }).message, /^NO CALL: The vault's text has not been read yet/);
// Gauntlet USDC RWA on 11 Nov: a hold says how much is lent against the token, and its share of the vault. K3's says nothing is lent yet.
const usdc = { vault: { asset: { symbol: 'USDC', decimals: 6 } }, total: '4594798994900' };
assert.match(decide({ ...text, ...usdc, lent: [{ verdict: 'outside', token: { symbol: 'cbBTC' }, allocation: '1864305210000' }] }).message, /1,864,305 USDC \(41% of the vault\) is lent against cbBTC now\./);
assert.match(k3.message, /Nothing is lent against it yet\./);
// A hold also says how much is lent against tokens Proviso could place neither way, and leads with the most money.
assert.match(decide({ ...text, ...usdc, lent: [{ verdict: 'outside', token: { symbol: 'A' }, allocation: '100000000000' }, { verdict: 'outside', token: { symbol: 'cbBTC' }, allocation: '1864305210000' },
  { verdict: 'no_call', token: { symbol: 'PT-reUSD' }, allocation: '1838110000000' }] }).message, /^HOLD: cbBTC, A are outside .* Proviso can't place PT-reUSD either way \(40% of the vault\)\./);
// Several terms show each in its own quotes, joined by "or".
assert.match(decide({ ...text, ...rule, lent: [{ ...within, mine: { verdict: 'outside', clause: 'Bitcoin wrappers | staked ETH' } }] }).message, /\(“Bitcoin wrappers” or “staked ETH”\)/);
console.log('answer checks pass');
